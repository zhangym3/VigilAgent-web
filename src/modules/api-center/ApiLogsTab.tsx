import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Clock,
  Copy,
  Cpu,
  Download,
  Filter,
  Globe,
  Landmark,
  Radar,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  X
} from "lucide-react";
import { PaginationBar } from "../../components/PaginationBar";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import { formatLocalDateTime, formatLocalTime } from "../../lib/datetime";
import { ApiLogDetailDrawer, QuickFilterPatch } from "./ApiLogDetailDrawer";
import {
  ApiCategoryMeta,
  ApiLogDetail,
  ApiLogRow,
  ApiLogSource,
  ApiLogSummary,
  ApiLogTimelineBucket,
  ApiLogsResp,
  EXPOSURE_LABEL,
  MultiSourceLogsResp,
  RuleChainBundle,
  methodBadgeStyle
} from "./apiCenterTypes";

const SOURCE_TABS: Array<{ id: ApiLogSource; label: string; icon: React.ReactNode }> = [
  { id: "http", label: "HTTP 全量调用", icon: <Globe size={14} /> },
  { id: "audit_run", label: "事前/审核流水", icon: <ShieldAlert size={14} /> },
  { id: "insur_txn", label: "国家医保交易", icon: <Landmark size={14} /> },
  { id: "llm", label: "AI 模型出站", icon: <Cpu size={14} /> },
  { id: "patrol", label: "巡检与调度", icon: <Radar size={14} /> }
];

const PATROL_EVENT_LABEL: Record<string, { label: string; pillCls: string }> = {
  "patrol.incremental_done": { label: "增量巡检", pillCls: "va-pill-blue" },
  "patrol.full_done": { label: "全院兜底", pillCls: "va-pill-blue" },
  "patrol.single_done": { label: "单患者巡检", pillCls: "va-pill-blue" },
  "patrol.retry_done": { label: "失败队列重试", pillCls: "va-pill-amber" },
  "patrol.compensate_2302_done": { label: "2302撤销补偿", pillCls: "va-pill-amber" },
  "patrol.retry_writebacks_done": { label: "HIS回写补偿", pillCls: "va-pill-amber" },
  "patrol.health_alert": { label: "巡检健康告警", pillCls: "va-pill-red" },
  "catalog.sync_done": { label: "目录增量同步", pillCls: "va-pill-emerald" }
};

function httpStatusPillClass(status: number, isSuccess?: boolean): string {
  if (status >= 500) return "va-pill-red";
  if (status >= 400) return "va-pill-amber";
  if (status >= 300) return "va-pill-blue";
  if (status >= 200 || isSuccess) return "va-pill-emerald";
  return "va-pill-slate";
}

function decisionPillClass(val: string): string {
  const s = val.toLowerCase();
  if (s === "pass" || s === "allow" || s === "ok" || s === "success" || s === "succeeded") return "va-pill-emerald";
  if (s === "block" || s === "reject" || s === "hard_block" || s === "deny" || s === "error" || s === "failed") return "va-pill-red";
  if (s === "warn" || s === "review" || s === "warning" || s === "pending") return "va-pill-amber";
  return "va-pill-slate";
}

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function downloadFile(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportRowsAsCsv(source: ApiLogSource, rows: Array<Record<string, unknown>>) {
  if (rows.length === 0) return;
  const cols =
    source === "http"
      ? ["id", "created_at", "method", "raw_path", "endpoint_key", "category_code", "exposure_level", "http_status", "biz_code", "is_success", "latency_ms", "is_slow", "visit_no", "fn_code", "trace_id", "actor_id", "actor_name", "client_ip", "error_message"]
      : Object.keys(rows[0]).filter((k) => k !== "summary");
  const header = cols.map(escapeCsvCell).join(",");
  const lines = rows.map((r) => cols.map((c) => escapeCsvCell(r[c])).join(","));
  const csv = "\uFEFF" + [header, ...lines].join("\r\n");
  downloadFile(csv, `api-logs-${source}-${Date.now()}.csv`, "text/csv;charset=utf-8");
}

function exportRowsAsJson(source: ApiLogSource, rows: Array<Record<string, unknown>>) {
  downloadFile(JSON.stringify(rows, null, 2), `api-logs-${source}-${Date.now()}.json`, "application/json;charset=utf-8");
}

const EXPOSURE_SHORT: Record<string, string> = {
  external: "L1",
  business: "L2",
  ops: "L3"
};

export const ApiLogsTab: React.FC<{
  categories: ApiCategoryMeta[];
  initialEndpointKey: string;
  initialOnlyFailed: boolean;
  onReplayToDebugger?: (log: ApiLogDetail) => void;
}> = ({ categories, initialEndpointKey, initialOnlyFailed, onReplayToDebugger }) => {
  const [source, setSource] = useState<ApiLogSource>("http");
  const [hours, setHours] = useState<number | null>(24);
  const [categoryCode, setCategoryCode] = useState("");
  const [exposureLevel, setExposureLevel] = useState("");
  const [methodFilter, setMethodFilter] = useState("");
  const [httpStatusInput, setHttpStatusInput] = useState("");
  const [endpointKey, setEndpointKey] = useState(initialEndpointKey);
  const [statusGroup, setStatusGroup] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(initialOnlyFailed);
  const [onlySlow, setOnlySlow] = useState(false);
  const [visitNo, setVisitNo] = useState("");
  const [fnCode, setFnCode] = useState("");
  const [traceId, setTraceId] = useState("");
  const [keywordDraft, setKeywordDraft] = useState("");
  const [keyword, setKeyword] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(Boolean(initialEndpointKey));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const [httpRows, setHttpRows] = useState<ApiLogRow[]>([]);
  const [httpSummary, setHttpSummary] = useState<ApiLogSummary | null>(null);
  const [httpTimeline, setHttpTimeline] = useState<ApiLogTimelineBucket[]>([]);
  const [multiRows, setMultiRows] = useState<Array<Record<string, unknown>>>([]);
  const [multiSummary, setMultiSummary] = useState<Record<string, unknown> | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);
  const [autoRefreshSec, setAutoRefreshSec] = useState(0);

  // Drawer state
  const [selectedHttpId, setSelectedHttpId] = useState<number | null>(null);
  const [httpDetail, setHttpDetail] = useState<ApiLogDetail | null>(null);
  const [httpDetailLoading, setHttpDetailLoading] = useState(false);
  const [selectedMultiRow, setSelectedMultiRow] = useState<Record<string, unknown> | null>(null);
  const [auditRunChain, setAuditRunChain] = useState<RuleChainBundle | null>(null);
  const [auditRunChainLoading, setAuditRunChainLoading] = useState(false);
  const chainSeqRef = useRef(0);

  // Purge modal state
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeRetainDays, setPurgeRetainDays] = useState(30);
  const [purging, setPurging] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const reqSeqRef = useRef(0);

  const notify = useCallback((text: string, err?: boolean) => {
    setToast({ text, err });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3200);
  }, []);

  // Sync cross-tab navigation context
  useEffect(() => {
    setSource("http");
    setEndpointKey(initialEndpointKey);
    setOnlyFailed(initialOnlyFailed);
    if (initialEndpointKey) setShowAdvanced(true);
    setPage(1);
    setSelectedHttpId(null);
    setHttpDetail(null);
    setSelectedMultiRow(null);
  }, [initialEndpointKey, initialOnlyFailed]);

  // 300ms debounce for keyword search
  useEffect(() => {
    const t = window.setTimeout(() => {
      setKeyword(keywordDraft.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(t);
  }, [keywordDraft]);

  const categoryLabelMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of categories) m[c.code] = c.label;
    return m;
  }, [categories]);

  const loadLogs = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    try {
      if (source === "http") {
        const qs = new URLSearchParams();
        qs.set("hours", String(hours ?? 24));
        qs.set("page", String(page));
        qs.set("page_size", String(pageSize));
        if (categoryCode) qs.set("category_code", categoryCode);
        if (exposureLevel) qs.set("exposure_level", exposureLevel);
        if (methodFilter) qs.set("method", methodFilter);
        if (endpointKey.trim()) qs.set("endpoint_key", endpointKey.trim());
        if (statusGroup) qs.set("status_group", statusGroup);
        const exactStatus = Number(httpStatusInput.trim());
        if (httpStatusInput.trim() && Number.isInteger(exactStatus) && exactStatus >= 100 && exactStatus <= 599) {
          qs.set("http_status", String(exactStatus));
        }
        if (onlyFailed) qs.set("only_failed", "true");
        if (onlySlow) qs.set("only_slow", "true");
        if (visitNo.trim()) qs.set("visit_no", visitNo.trim());
        if (fnCode.trim()) qs.set("fn_code", fnCode.trim());
        if (traceId.trim()) qs.set("trace_id", traceId.trim());
        if (keyword) qs.set("keyword", keyword);

        const res = await apiFetch<ApiLogsResp>(`/api/v1/api-center/logs?${qs.toString()}`);
        if (seq !== reqSeqRef.current) return;
        const rows = Array.isArray(res.items) ? res.items : [];
        setHttpRows(rows);
        setTotal(Number(res.total || 0));
        setHttpSummary(res.summary || null);
        setHttpTimeline(Array.isArray(res.timeline) ? res.timeline : []);
      } else {
        const qs = new URLSearchParams();
        qs.set("page", String(page));
        qs.set("page_size", String(pageSize));
        if (hours !== null) qs.set("hours", String(hours));
        if (onlyFailed) qs.set("only_failed", "true");
        if (keyword) qs.set("keyword", keyword);

        const res = await apiFetch<MultiSourceLogsResp>(
          `/api/v1/api-center/logs/multi-source/${source}?${qs.toString()}`
        );
        if (seq !== reqSeqRef.current) return;
        setMultiRows(Array.isArray(res.items) ? res.items : []);
        setTotal(Number(res.total || 0));
        setMultiSummary(res.summary || null);
      }
      setLastUpdatedAt(new Date());
    } catch {
      if (seq !== reqSeqRef.current) return;
      setHttpRows([]);
      setMultiRows([]);
      setHttpSummary(null);
      setHttpTimeline([]);
      setMultiSummary(null);
      setTotal(0);
      notify("加载调用日志失败，请稍后重试", true);
    } finally {
      if (seq === reqSeqRef.current) {
        setLoading(false);
      }
    }
  }, [
    source,
    hours,
    page,
    pageSize,
    categoryCode,
    exposureLevel,
    methodFilter,
    endpointKey,
    statusGroup,
    httpStatusInput,
    onlyFailed,
    onlySlow,
    visitNo,
    fnCode,
    traceId,
    keyword,
    notify
  ]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  // Auto-refresh interval (paused while purge modal is open)
  useEffect(() => {
    if (autoRefreshSec <= 0 || purgeOpen) return;
    const id = window.setInterval(() => {
      void loadLogs();
    }, autoRefreshSec * 1000);
    return () => window.clearInterval(id);
  }, [autoRefreshSec, purgeOpen, loadLogs]);

  const openHttpLogDetail = useCallback(async (logId: number) => {
    setSelectedHttpId(logId);
    setHttpDetailLoading(true);
    try {
      const det = await apiFetch<ApiLogDetail>(`/api/v1/api-center/logs/${logId}`);
      setHttpDetail(det);
    } catch {
      notify(`加载日志详情 #${logId} 失败`, true);
      setHttpDetail(null);
      setSelectedHttpId(null);
    } finally {
      setHttpDetailLoading(false);
    }
  }, [notify]);

  const openAuditRunDetail = useCallback(async (row: Record<string, unknown>) => {
    setSelectedMultiRow(row);
    const runId = Number(row.id);
    if (!Number.isInteger(runId) || runId <= 0) {
      setAuditRunChain(null);
      return;
    }
    const seq = ++chainSeqRef.current;
    setAuditRunChainLoading(true);
    setAuditRunChain(null);
    try {
      const chain = await apiFetch<RuleChainBundle>(`/api/v1/api-center/logs/audit-runs/${runId}/chain`);
      if (seq === chainSeqRef.current) setAuditRunChain(chain);
    } catch {
      if (seq === chainSeqRef.current) setAuditRunChain(null);
    } finally {
      if (seq === chainSeqRef.current) setAuditRunChainLoading(false);
    }
  }, []);

  const switchSource = (next: ApiLogSource) => {
    setSource(next);
    setPage(1);
    if (next === "http" && hours === null) setHours(24);
    setSelectedHttpId(null);
    setHttpDetail(null);
    setSelectedMultiRow(null);
    setAuditRunChain(null);
    setAuditRunChainLoading(false);
  };

  const handleQuickFilter = (patch: QuickFilterPatch) => {
    if (patch.switchToHttp) {
      setSource("http");
      if (hours === null) setHours(24);
    }
    if (patch.traceId !== undefined) {
      setTraceId(patch.traceId);
      setShowAdvanced(true);
    }
    if (patch.visitNo !== undefined) {
      setVisitNo(patch.visitNo);
      setShowAdvanced(true);
    }
    if (patch.fnCode !== undefined) {
      setFnCode(patch.fnCode);
      setShowAdvanced(true);
    }
    if (patch.endpointKey !== undefined) {
      setEndpointKey(patch.endpointKey);
      setShowAdvanced(true);
    }
    setPage(1);
    setSelectedHttpId(null);
    setHttpDetail(null);
    setSelectedMultiRow(null);
  };

  const resetFilters = () => {
    setHours(24);
    setCategoryCode("");
    setExposureLevel("");
    setMethodFilter("");
    setHttpStatusInput("");
    setEndpointKey("");
    setStatusGroup("");
    setOnlyFailed(false);
    setOnlySlow(false);
    setVisitNo("");
    setFnCode("");
    setTraceId("");
    setKeywordDraft("");
    setKeyword("");
    setPage(1);
  };

  const handlePurge = async () => {
    setPurging(true);
    try {
      const res = await apiFetch<{ deleted: number; retain_days: number }>("/api/v1/api-center/logs/purge", {
        method: "POST",
        body: JSON.stringify({ retain_days: purgeRetainDays })
      });
      setPurgeOpen(false);
      notify(`已清理 ${res.retain_days} 天前的 HTTP 调用日志共 ${res.deleted} 条`);
      setPage(1);
      void loadLogs();
    } catch (e) {
      notify(e instanceof Error ? e.message : "清理过期日志失败", true);
    } finally {
      setPurging(false);
    }
  };

  const handleCopyInline = async (e: React.MouseEvent, text: string, label: string) => {
    e.stopPropagation();
    const ok = await copyToClipboard(text);
    notify(ok ? `已复制${label}` : `复制${label}失败`, !ok);
  };

  // Fallback HTTP summary if server omits it
  const effectiveHttpSummary = useMemo<ApiLogSummary>(() => {
    if (httpSummary) return httpSummary;
    const tot = httpRows.length;
    const succ = httpRows.filter((r) => r.is_success).length;
    const s2 = httpRows.filter((r) => r.http_status >= 200 && r.http_status < 300).length;
    const s4 = httpRows.filter((r) => r.http_status >= 400 && r.http_status < 500).length;
    const s5 = httpRows.filter((r) => r.http_status >= 500).length;
    const slow = httpRows.filter((r) => r.is_slow).length;
    const maxMs = httpRows.reduce((acc, r) => Math.max(acc, r.latency_ms), 0);
    const avgMs = tot > 0 ? Math.floor(httpRows.reduce((acc, r) => acc + r.latency_ms, 0) / tot) : 0;
    const sorted = [...httpRows.map((r) => r.latency_ms)].sort((a, b) => a - b);
    const p95Ms = tot > 0 ? sorted[Math.min(tot - 1, Math.floor((tot * 95 + 99) / 100) - 1)] : 0;
    return {
      total,
      success_count: succ,
      failed_count: tot - succ,
      status_2xx: s2,
      status_4xx: s4,
      status_5xx: s5,
      slow_count: slow,
      success_rate: tot > 0 ? ((succ * 100) / tot).toFixed(1) : "100.0",
      avg_ms: avgMs,
      p95_ms: p95Ms,
      max_ms: maxMs
    };
  }, [httpSummary, httpRows, total]);

  const maxHttpRowLatency = useMemo(
    () => Math.max(100, ...httpRows.map((r) => r.latency_ms || 0)),
    [httpRows]
  );

  const maxMultiRowLatency = useMemo(() => {
    const field = source === "patrol" ? "duration_ms" : "latency_ms";
    return Math.max(100, ...multiRows.map((r) => Number(r[field] || 0)));
  }, [multiRows, source]);

  const maxTimelineTotal = useMemo(
    () => Math.max(1, ...httpTimeline.map((b) => b.total)),
    [httpTimeline]
  );

  // Active filter count & chips
  const advancedFilterCount = useMemo(() => {
    let n = 0;
    if (categoryCode) n += 1;
    if (exposureLevel) n += 1;
    if (methodFilter) n += 1;
    if (httpStatusInput.trim()) n += 1;
    if (visitNo.trim()) n += 1;
    if (fnCode.trim()) n += 1;
    if (traceId.trim()) n += 1;
    if (endpointKey.trim()) n += 1;
    return n;
  }, [categoryCode, exposureLevel, methodFilter, httpStatusInput, visitNo, fnCode, traceId, endpointKey]);

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; clear: () => void }> = [];
    if (source === "http") {
      if (categoryCode) chips.push({ key: "cat", label: `分类: ${categoryLabelMap[categoryCode] || categoryCode}`, clear: () => { setCategoryCode(""); setPage(1); } });
      if (exposureLevel) chips.push({ key: "exp", label: `层级: ${EXPOSURE_LABEL[exposureLevel] || exposureLevel}`, clear: () => { setExposureLevel(""); setPage(1); } });
      if (methodFilter) chips.push({ key: "method", label: `方法: ${methodFilter}`, clear: () => { setMethodFilter(""); setPage(1); } });
      if (statusGroup) chips.push({ key: "sg", label: `状态组: ${statusGroup}`, clear: () => { setStatusGroup(""); setPage(1); } });
      if (httpStatusInput.trim()) chips.push({ key: "sc", label: `状态码: ${httpStatusInput.trim()}`, clear: () => { setHttpStatusInput(""); setPage(1); } });
      if (visitNo.trim()) chips.push({ key: "vn", label: `就诊号: ${visitNo.trim()}`, clear: () => { setVisitNo(""); setPage(1); } });
      if (fnCode.trim()) chips.push({ key: "fn", label: `FNCode: ${fnCode.trim()}`, clear: () => { setFnCode(""); setPage(1); } });
      if (traceId.trim()) chips.push({ key: "tid", label: `TraceID: ${traceId.trim()}`, clear: () => { setTraceId(""); setPage(1); } });
      if (endpointKey.trim()) chips.push({ key: "ep", label: `接口: ${endpointKey.trim()}`, clear: () => { setEndpointKey(""); setPage(1); } });
      if (onlySlow) chips.push({ key: "slow", label: "仅看慢请求", clear: () => { setOnlySlow(false); setPage(1); } });
    }
    if (onlyFailed) chips.push({ key: "fail", label: "仅看失败/异常", clear: () => { setOnlyFailed(false); setPage(1); } });
    if (keyword) chips.push({ key: "kw", label: `关键词: ${keyword}`, clear: () => { setKeywordDraft(""); setKeyword(""); setPage(1); } });
    return chips;
  }, [source, categoryCode, categoryLabelMap, exposureLevel, methodFilter, statusGroup, httpStatusInput, visitNo, fnCode, traceId, endpointKey, onlySlow, onlyFailed, keyword]);

  const hasAnyFilter = activeChips.length > 0 || (source === "http" ? hours !== 24 : hours !== 24);

  // Drawer prev/next index tracking
  const currentIndex = useMemo(() => {
    if (source === "http") {
      if (selectedHttpId === null) return -1;
      return httpRows.findIndex((r) => r.id === selectedHttpId);
    }
    if (!selectedMultiRow) return -1;
    return multiRows.findIndex((r) => r.id === selectedMultiRow.id);
  }, [source, selectedHttpId, httpRows, selectedMultiRow, multiRows]);

  const handlePrev = () => {
    if (currentIndex <= 0) return;
    if (source === "http") {
      void openHttpLogDetail(httpRows[currentIndex - 1].id);
    } else if (source === "audit_run") {
      void openAuditRunDetail(multiRows[currentIndex - 1]);
    } else {
      setSelectedMultiRow(multiRows[currentIndex - 1]);
    }
  };

  const handleNext = () => {
    const len = source === "http" ? httpRows.length : multiRows.length;
    if (currentIndex < 0 || currentIndex >= len - 1) return;
    if (source === "http") {
      void openHttpLogDetail(httpRows[currentIndex + 1].id);
    } else if (source === "audit_run") {
      void openAuditRunDetail(multiRows[currentIndex + 1]);
    } else {
      setSelectedMultiRow(multiRows[currentIndex + 1]);
    }
  };

  const currentExportRows = useMemo(
    () => (source === "http" ? (httpRows as unknown as Array<Record<string, unknown>>) : multiRows),
    [source, httpRows, multiRows]
  );

  const renderLatencyCell = (ms: number, maxMs: number, isSlow?: boolean) => {
    const pct = Math.min(100, Math.max(4, Math.round((ms / Math.max(1, maxMs)) * 100)));
    const barColor = isSlow || ms >= 500 ? "#D97706" : ms >= 250 ? "#0284C7" : "#10B981";
    return (
      <div style={{ textAlign: "right" }}>
        <div className="tabular" style={{ fontWeight: 700, fontSize: 12.5, color: isSlow ? "#D97706" : "#0F172A" }}>
          {ms} ms
        </div>
        <div className="va-apilog-lat-track">
          <div className="va-apilog-lat-fill" style={{ width: `${pct}%`, background: barColor }} />
        </div>
      </div>
    );
  };

  const renderKpiStrip = () => {
    if (source === "http") {
      const s = effectiveHttpSummary;
      const rateNum = Number(s.success_rate);
      const rateColor = rateNum >= 99 ? "#059669" : rateNum >= 95 ? "#D97706" : "#DC2626";
      return (
        <div className="va-apilog-kpi-grid">
          <div className="va-apilog-kpi-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#64748B" }}>
              <span>窗口期匹配总量</span>
              <Activity size={15} color="#0F766E" />
            </div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0F172A" }}>
              {s.total.toLocaleString("zh-CN")}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11 }}>
              <button
                type="button"
                onClick={() => { setStatusGroup(statusGroup === "2xx" ? "" : "2xx"); setPage(1); }}
                style={{ border: 0, padding: "1px 6px", borderRadius: 999, cursor: "pointer", background: statusGroup === "2xx" ? "#059669" : "#ECFDF5", color: statusGroup === "2xx" ? "#FFFFFF" : "#047857", fontWeight: 600 }}
              >
                2xx: {s.status_2xx}
              </button>
              <button
                type="button"
                onClick={() => { setStatusGroup(statusGroup === "4xx" ? "" : "4xx"); setPage(1); }}
                style={{ border: 0, padding: "1px 6px", borderRadius: 999, cursor: "pointer", background: statusGroup === "4xx" ? "#D97706" : "#FFFBEB", color: statusGroup === "4xx" ? "#FFFFFF" : "#B45309", fontWeight: 600 }}
              >
                4xx: {s.status_4xx}
              </button>
              <button
                type="button"
                onClick={() => { setStatusGroup(statusGroup === "5xx" ? "" : "5xx"); setPage(1); }}
                style={{ border: 0, padding: "1px 6px", borderRadius: 999, cursor: "pointer", background: statusGroup === "5xx" ? "#DC2626" : "#FEF2F2", color: statusGroup === "5xx" ? "#FFFFFF" : "#B91C1C", fontWeight: 600 }}
              >
                5xx: {s.status_5xx}
              </button>
            </div>
          </div>

          <div className="va-apilog-kpi-card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#64748B" }}>
              <span>调用成功率</span>
              <ShieldCheck size={15} color={rateColor} />
            </div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: rateColor }}>
              {s.success_rate}%
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>
              成功 <strong style={{ color: "#0F172A" }}>{s.success_count}</strong> / 总计 {s.total}
            </div>
          </div>

          <button
            type="button"
            className={`va-apilog-kpi-card clickable ${onlyFailed ? "active-filter-err" : ""}`}
            onClick={() => { setOnlyFailed((v) => !v); setPage(1); }}
            title="点击快速筛选失败/异常请求"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#64748B" }}>
              <span>异常与拦截</span>
              <AlertTriangle size={15} color={s.failed_count > 0 ? "#DC2626" : "#94A3B8"} />
            </div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: s.failed_count > 0 ? "#DC2626" : "#0F172A" }}>
              {s.failed_count.toLocaleString("zh-CN")}
            </div>
            <div style={{ fontSize: 11.5, color: onlyFailed ? "#B91C1C" : "#64748B" }}>
              {onlyFailed ? "已筛选仅看失败（点击取消）" : "点击筛选仅看失败请求"}
            </div>
          </button>

          <button
            type="button"
            className={`va-apilog-kpi-card clickable ${onlySlow ? "active-filter" : ""}`}
            onClick={() => { setOnlySlow((v) => !v); setPage(1); }}
            title="点击快速筛选慢请求"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#64748B" }}>
              <span>响应延迟 (P95)</span>
              <Clock size={15} color={s.slow_count > 0 ? "#D97706" : "#0F766E"} />
            </div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0F172A" }}>
              {s.p95_ms} <span style={{ fontSize: 13, fontWeight: 600, color: "#64748B" }}>ms</span>
            </div>
            <div style={{ fontSize: 11.5, color: onlySlow ? "#0F766E" : "#64748B" }}>
              均值 {s.avg_ms}ms · 峰值 {s.max_ms}ms ·{" "}
              <strong style={{ color: s.slow_count > 0 ? "#D97706" : "#64748B" }}>慢 {s.slow_count}</strong>
            </div>
          </button>
        </div>
      );
    }

    const sm = multiSummary || {};
    if (source === "audit_run") {
      return (
        <div className="va-apilog-kpi-grid">
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>审核流水总数</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.total ?? total)}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>通过 {String(sm.pass_count ?? 0)} 条</div>
          </div>
          <button type="button" className={`va-apilog-kpi-card clickable ${onlyFailed ? "active-filter-err" : ""}`} onClick={() => { setOnlyFailed((v) => !v); setPage(1); }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>命中规则流水</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: Number(sm.hit_count || 0) > 0 ? "#D97706" : "#0F172A" }}>{String(sm.hit_count ?? 0)}</div>
            <div style={{ fontSize: 11.5, color: onlyFailed ? "#B91C1C" : "#64748B" }}>{onlyFailed ? "已筛选非通过/命中（点击取消）" : "点击筛选非通过或命中记录"}</div>
          </button>
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>阻断拦截数</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: Number(sm.block_count || 0) > 0 ? "#DC2626" : "#0F172A" }}>{String(sm.block_count ?? 0)}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>block / reject / deny</div>
          </div>
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>引擎耗时 (P95)</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.p95_ms ?? 0)} <span style={{ fontSize: 13, fontWeight: 600, color: "#64748B" }}>ms</span></div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>平均 {String(sm.avg_ms ?? 0)} ms</div>
          </div>
        </div>
      );
    }

    if (source === "insur_txn") {
      return (
        <div className="va-apilog-kpi-grid">
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>医保交易总数</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.total ?? total)}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>当前筛选范围</div>
          </div>
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>交易成功</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#059669" }}>{String(sm.ok_count ?? 0)}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>SM4 国标校验完成</div>
          </div>
          <button type="button" className={`va-apilog-kpi-card clickable ${onlyFailed ? "active-filter-err" : ""}`} onClick={() => { setOnlyFailed((v) => !v); setPage(1); }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>失败交易</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: Number(sm.failed_count || 0) > 0 ? "#DC2626" : "#0F172A" }}>{String(sm.failed_count ?? 0)}</div>
            <div style={{ fontSize: 11.5, color: onlyFailed ? "#B91C1C" : "#64748B" }}>{onlyFailed ? "已筛选仅看失败（点击取消）" : "点击筛选异常交易"}</div>
          </button>
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>累计交易金额</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0F766E" }}>¥{String(sm.total_amount ?? "0.00")}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>Decimal 精确汇总</div>
          </div>
        </div>
      );
    }

    if (source === "llm") {
      return (
        <div className="va-apilog-kpi-grid">
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>AI 出站调用数</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.total ?? total)}</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>成功 {String(sm.ok_count ?? 0)} 条</div>
          </div>
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>PII 脱敏覆盖率</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#059669" }}>{String(sm.deid_rate ?? "100.0")}%</div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>已脱敏 {String(sm.deid_count ?? 0)} 次</div>
          </div>
          <button type="button" className={`va-apilog-kpi-card clickable ${onlyFailed ? "active-filter-err" : ""}`} onClick={() => { setOnlyFailed((v) => !v); setPage(1); }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>异常 / Tokens 消耗</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: Number(sm.failed_count || 0) > 0 ? "#DC2626" : "#0F172A" }}>
              {String(sm.failed_count ?? 0)} <span style={{ fontSize: 12, fontWeight: 600, color: "#64748B" }}>/ {Number(sm.total_tokens || 0).toLocaleString("zh-CN")} tok</span>
            </div>
            <div style={{ fontSize: 11.5, color: onlyFailed ? "#B91C1C" : "#64748B" }}>{onlyFailed ? "已筛选仅看失败（点击取消）" : "点击筛选失败出站"}</div>
          </button>
          <div className="va-apilog-kpi-card">
            <div style={{ fontSize: 12, color: "#64748B" }}>模型延迟 (P95)</div>
            <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.p95_ms ?? 0)} <span style={{ fontSize: 13, fontWeight: 600, color: "#64748B" }}>ms</span></div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>平均 {String(sm.avg_ms ?? 0)} ms</div>
          </div>
        </div>
      );
    }

    // patrol
    return (
      <div className="va-apilog-kpi-grid">
        <div className="va-apilog-kpi-card">
          <div style={{ fontSize: 12, color: "#64748B" }}>调度任务总数</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.total ?? total)}</div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>累计扫描 {String(sm.total_scanned ?? 0)} 份</div>
        </div>
        <div className="va-apilog-kpi-card">
          <div style={{ fontSize: 12, color: "#64748B" }}>发现疑点 / 销账</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0F766E" }}>
            {String(sm.total_findings ?? 0)} <span style={{ fontSize: 13, fontWeight: 600, color: "#64748B" }}>/ {String(sm.total_written_off ?? 0)}</span>
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>自动巡检与补偿汇总</div>
        </div>
        <button type="button" className={`va-apilog-kpi-card clickable ${onlyFailed ? "active-filter-err" : ""}`} onClick={() => { setOnlyFailed((v) => !v); setPage(1); }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>异常 / 含错批次</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: Number(sm.failed_runs || 0) > 0 ? "#DC2626" : "#0F172A" }}>{String(sm.failed_runs ?? 0)}</div>
          <div style={{ fontSize: 11.5, color: onlyFailed ? "#B91C1C" : "#64748B" }}>{onlyFailed ? "已筛选异常批次（点击取消）" : "点击筛选含错任务"}</div>
        </button>
        <div className="va-apilog-kpi-card">
          <div style={{ fontSize: 12, color: "#64748B" }}>平均任务耗时</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800 }}>{String(sm.avg_duration_ms ?? 0)} <span style={{ fontSize: 13, fontWeight: 600, color: "#64748B" }}>ms</span></div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>单批执行均值</div>
        </div>
      </div>
    );
  };

  const renderEmptyState = (colSpan: number, label: string) => (
    <tr>
      <td colSpan={colSpan} style={{ padding: "40px 20px", textAlign: "center", color: "#64748B" }}>
        <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
          <Search size={24} color="#CBD5E1" />
          <div style={{ fontSize: 13, fontWeight: 600, color: "#475569" }}>{label}</div>
          {activeChips.length > 0 && (
            <button type="button" className="va-btn va-btn-sm" onClick={resetFilters}>
              <RotateCcw size={12} /> 重置筛选条件
            </button>
          )}
        </div>
      </td>
    </tr>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Source Tabs & Live Ops Toolbar */}
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10, padding: "12px 16px" }}>
        <div className="va-apilog-header">
          <div className="va-apilog-source-tabs">
            {SOURCE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={`va-apilog-source-tab ${source === tab.id ? "active" : ""}`}
                onClick={() => switchSource(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#64748B" }}>
              {autoRefreshSec > 0 && <span className="va-apilog-live-dot" />}
              <select
                className="input"
                style={{ height: 28, width: 92, fontSize: 11.5, padding: "0 6px" }}
                value={autoRefreshSec}
                onChange={(e) => setAutoRefreshSec(Number(e.target.value))}
                title="自动刷新频率"
              >
                <option value={0}>自动: 关</option>
                <option value={5}>每 5s</option>
                <option value={15}>每 15s</option>
                <option value={30}>每 30s</option>
              </select>
              {lastUpdatedAt && (
                <span className="tabular" style={{ whiteSpace: "nowrap" }}>
                  更新于 {formatLocalTime(lastUpdatedAt)}
                </span>
              )}
            </div>

            <button
              type="button"
              className="va-btn va-btn-sm"
              disabled={currentExportRows.length === 0}
              onClick={() => { exportRowsAsCsv(source, currentExportRows); notify(`已导出 ${currentExportRows.length} 条 CSV`); }}
              title="导出当前页为 CSV（UTF-8 BOM）"
            >
              <Download size={12} /> CSV
            </button>
            <button
              type="button"
              className="va-btn va-btn-sm"
              disabled={currentExportRows.length === 0}
              onClick={() => { exportRowsAsJson(source, currentExportRows); notify(`已导出 ${currentExportRows.length} 条 JSON`); }}
              title="导出当前页为 JSON"
            >
              <Download size={12} /> JSON
            </button>

            <PermGuard perm="api_center:endpoint:config">
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ color: "#B91C1C", borderColor: "#FECACA" }}
                onClick={() => setPurgeOpen(true)}
                title="清理过期 HTTP 调用日志"
              >
                <Trash2 size={12} /> 清理过期
              </button>
            </PermGuard>

            <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void loadLogs()} disabled={loading}>
              <RefreshCw size={12} className={loading ? "va-apilog-spin" : ""} /> 刷新
            </button>
          </div>
        </div>

        {toast && (
          <div
            style={{
              padding: "7px 12px",
              borderRadius: 8,
              fontSize: 12,
              fontWeight: 600,
              background: toast.err ? "#FEF2F2" : "#ECFDF5",
              color: toast.err ? "#B91C1C" : "#047857",
              border: `1px solid ${toast.err ? "#FECACA" : "#A7F3D0"}`
            }}
          >
            {toast.text}
          </div>
        )}
      </div>

      {/* KPI Strip */}
      {renderKpiStrip()}

      {/* Mini Traffic & Error Histogram (HTTP) */}
      {source === "http" && httpTimeline.length > 0 && (
        <div className="va-card" style={{ padding: "10px 16px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>时序流量与异常分布</span>
            <div style={{ display: "flex", gap: 10, fontSize: 11, color: "#64748B" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: "#0F766E" }} /> 正常
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: "#F59E0B" }} /> 慢请求
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <span style={{ width: 8, height: 8, borderRadius: 2, background: "#DC2626" }} /> 异常
              </span>
            </div>
          </div>
          <div className="va-apilog-hist-bar">
            {httpTimeline.map((pt) => {
              const totalPct = Math.max(10, Math.round((pt.total / maxTimelineTotal) * 100));
              const okCount = Math.max(0, pt.total - pt.errors - pt.slow);
              const errH = pt.total > 0 ? Math.round((pt.errors / pt.total) * 100) : 0;
              const slowH = pt.total > 0 ? Math.round((Math.min(pt.slow, pt.total - pt.errors) / pt.total) * 100) : 0;
              const okH = Math.max(0, 100 - errH - slowH);
              return (
                <div
                  key={pt.bucket}
                  className="va-apilog-hist-col"
                  title={`${pt.bucket}\n总计: ${pt.total} | 正常: ${okCount} | 慢请求: ${pt.slow} | 异常: ${pt.errors}`}
                >
                  <div className="va-apilog-hist-stack" style={{ height: `${totalPct}%` }}>
                    {errH > 0 && <div style={{ height: `${errH}%`, background: "#DC2626" }} />}
                    {slowH > 0 && <div style={{ height: `${slowH}%`, background: "#F59E0B" }} />}
                    {okH > 0 && <div style={{ height: `${okH}%`, background: "#0F766E" }} />}
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10, color: "#94A3B8", marginTop: 3 }}>
            <span>{httpTimeline[0]?.bucket}</span>
            <span>共 {httpTimeline.length} 个时间桶</span>
            <span>{httpTimeline[httpTimeline.length - 1]?.bucket}</span>
          </div>
        </div>
      )}

      {/* Two-Tier Filter Bar */}
      <div className="va-card" style={{ padding: "11px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
        <div className="va-apilog-filter-bar">
          {/* Time Range */}
          <div className="va-seg">
            {(source === "http"
              ? [
                  { v: 1, label: "1h" },
                  { v: 24, label: "24h" },
                  { v: 168, label: "7d" },
                  { v: 720, label: "30d" }
                ]
              : [
                  { v: 1, label: "1h" },
                  { v: 24, label: "24h" },
                  { v: 168, label: "7d" },
                  { v: 720, label: "30d" },
                  { v: null, label: "全部" }
                ]
            ).map((opt) => (
              <button
                key={opt.label}
                type="button"
                className={`va-seg-btn ${hours === opt.v ? "active" : ""}`}
                onClick={() => { setHours(opt.v); setPage(1); }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div style={{ position: "relative", flex: "1 1 220px", maxWidth: 320 }}>
            <Search size={13} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
            <input
              className="input"
              style={{ width: "100%", height: 32, paddingLeft: 28, paddingRight: keywordDraft ? 26 : 10, fontSize: 12 }}
              placeholder={source === "http" ? "搜索路径 / 错误码 / IP / 调用人 / TraceID..." : "输入关键词筛选..."}
              value={keywordDraft}
              onChange={(e) => setKeywordDraft(e.target.value)}
            />
            {keywordDraft && (
              <button
                type="button"
                onClick={() => { setKeywordDraft(""); setKeyword(""); setPage(1); }}
                style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", border: 0, background: "transparent", cursor: "pointer", color: "#94A3B8", padding: 2, display: "flex" }}
                title="清除搜索词"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {/* Status Group Segmented Toggle (HTTP) */}
          {source === "http" && (
            <div className="va-seg">
              {[
                { v: "", label: "全部状态" },
                { v: "2xx", label: "2xx" },
                { v: "4xx", label: "4xx" },
                { v: "5xx", label: "5xx" }
              ].map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  className={`va-seg-btn ${statusGroup === opt.v ? "active-white" : ""}`}
                  onClick={() => { setStatusGroup(opt.v); setPage(1); }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Quick Toggle Pills */}
          <button
            type="button"
            className="va-btn va-btn-sm"
            style={{
              height: 30,
              borderColor: onlyFailed ? "#FCA5A5" : undefined,
              background: onlyFailed ? "#FEF2F2" : undefined,
              color: onlyFailed ? "#B91C1C" : undefined
            }}
            onClick={() => { setOnlyFailed((v) => !v); setPage(1); }}
          >
            <AlertTriangle size={12} /> 仅失败
          </button>

          {source === "http" && (
            <>
              <button
                type="button"
                className="va-btn va-btn-sm"
                title="一键仅看 HIS 适配网关（HISPost* / FeeHisInterface）调用日志"
                style={{
                  height: 30,
                  borderColor: categoryCode === "his_compat" ? "#5EEAD4" : undefined,
                  background: categoryCode === "his_compat" ? "#F0FDFA" : undefined,
                  color: categoryCode === "his_compat" ? "#0F766E" : undefined,
                  fontWeight: categoryCode === "his_compat" ? 600 : undefined
                }}
                onClick={() => {
                  setCategoryCode((prev) => (prev === "his_compat" ? "" : "his_compat"));
                  setPage(1);
                }}
              >
                <ShieldCheck size={12} /> HIS 适配网关
              </button>

              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{
                  height: 30,
                  borderColor: onlySlow ? "#FCD34D" : undefined,
                  background: onlySlow ? "#FFFBEB" : undefined,
                  color: onlySlow ? "#B45309" : undefined
                }}
                onClick={() => { setOnlySlow((v) => !v); setPage(1); }}
              >
                <Clock size={12} /> 仅慢请求
              </button>

              <button
                type="button"
                className={`va-btn va-btn-sm ${showAdvanced ? "va-btn-soft" : ""}`}
                style={{ height: 30 }}
                onClick={() => setShowAdvanced((v) => !v)}
              >
                <SlidersHorizontal size={12} /> 高级筛选
                {advancedFilterCount > 0 && (
                  <span className="va-pill va-pill-dark" style={{ fontSize: 10, padding: "0 5px", marginLeft: 2 }}>
                    {advancedFilterCount}
                  </span>
                )}
              </button>
            </>
          )}

          {hasAnyFilter && (
            <button type="button" className="va-btn va-btn-sm" style={{ height: 30 }} onClick={resetFilters}>
              <RotateCcw size={12} /> 重置
            </button>
          )}
        </div>

        {/* Tier 2 Collapsible Advanced Filters (HTTP) */}
        {source === "http" && showAdvanced && (
          <div className="va-apilog-adv-grid">
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              业务分类
              <select className="input" style={{ height: 30, fontSize: 12 }} value={categoryCode} onChange={(e) => { setCategoryCode(e.target.value); setPage(1); }}>
                <option value="">全部分类</option>
                {categories.map((c) => (
                  <option key={c.code} value={c.code}>{c.label}</option>
                ))}
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              暴露层级
              <select className="input" style={{ height: 30, fontSize: 12 }} value={exposureLevel} onChange={(e) => { setExposureLevel(e.target.value); setPage(1); }}>
                <option value="">全部层级</option>
                <option value="external">L1 外部集成</option>
                <option value="business">L2 业务 API</option>
                <option value="ops">L3 运维探针</option>
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              请求方法
              <select className="input" style={{ height: 30, fontSize: 12 }} value={methodFilter} onChange={(e) => { setMethodFilter(e.target.value); setPage(1); }}>
                <option value="">全部方法</option>
                <option value="GET">GET</option>
                <option value="POST">POST</option>
                <option value="PUT">PUT</option>
                <option value="PATCH">PATCH</option>
                <option value="DELETE">DELETE</option>
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              精确 HTTP 状态码
              <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="如 403 / 500" value={httpStatusInput} onChange={(e) => { setHttpStatusInput(e.target.value.replace(/[^\d]/g, "").slice(0, 3)); setPage(1); }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              就诊号 (visit_no)
              <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="如 ZY20260001" value={visitNo} onChange={(e) => { setVisitNo(e.target.value); setPage(1); }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              FNCode
              <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="如 1020" value={fnCode} onChange={(e) => { setFnCode(e.target.value); setPage(1); }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              TraceID
              <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="全链路追踪 ID" value={traceId} onChange={(e) => { setTraceId(e.target.value); setPage(1); }} />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11, color: "#64748B" }}>
              接口标识 (endpoint_key)
              <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="POST /api/..." value={endpointKey} onChange={(e) => { setEndpointKey(e.target.value); setPage(1); }} />
            </label>
          </div>
        )}

        {/* Active Filter Chips */}
        {activeChips.length > 0 && (
          <div className="va-apilog-chips">
            <span style={{ fontSize: 11, color: "#64748B", display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Filter size={11} /> 已应用筛选：
            </span>
            {activeChips.map((chip) => (
              <span key={chip.key} className="va-pill va-pill-slate" style={{ fontSize: 11, padding: "2px 8px", gap: 5 }}>
                {chip.label}
                <button
                  type="button"
                  onClick={chip.clear}
                  style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "#64748B", display: "flex" }}
                  title="移除该筛选条件"
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={resetFilters}
              style={{ border: 0, background: "transparent", color: "#0F766E", fontSize: 11.5, fontWeight: 600, cursor: "pointer", padding: "0 4px" }}
            >
              清空全部
            </button>
          </div>
        )}
      </div>

      {/* Main Data Table Card */}
      <div className="va-card" style={{ padding: 0, overflow: "hidden" }}>
        {loading && <div className="va-apilog-progress" />}
        <div style={{ overflowX: "auto" }}>
          {source === "http" ? (
            <table className="va-table">
              <thead>
                <tr>
                  <th style={{ width: 122 }}>时间</th>
                  <th style={{ width: 68 }}>方法</th>
                  <th>接口路径 / Trace / 异常摘要</th>
                  <th>业务锚点</th>
                  <th style={{ width: 145 }}>状态 / 业务码</th>
                  <th style={{ textAlign: "right", width: 96 }}>耗时</th>
                  <th style={{ width: 150 }}>调用方 / IP</th>
                </tr>
              </thead>
              <tbody>
                {httpRows.map((row) => {
                  const ms = methodBadgeStyle(row.method);
                  const isSelected = selectedHttpId === row.id;
                  const rowCls = [
                    "va-apilog-row",
                    !row.is_success ? "row-error" : row.is_slow ? "row-warn" : "",
                    isSelected ? "row-selected" : ""
                  ]
                    .filter(Boolean)
                    .join(" ");
                  return (
                    <tr key={row.id} className={rowCls} onClick={() => void openHttpLogDetail(row.id)}>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>
                        {formatLocalDateTime(row.created_at, { includeYear: false })}
                      </td>
                      <td>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, fontWeight: 800, padding: "2px 6px", borderRadius: 5, background: ms.bg, color: ms.color }}>
                          {row.method}
                        </span>
                      </td>
                      <td style={{ minWidth: 260, maxWidth: 420 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span className="va-pill va-pill-slate" style={{ fontSize: 9.5, padding: "0 5px", flexShrink: 0 }}>
                            {EXPOSURE_SHORT[row.exposure_level] || "L2"}
                          </span>
                          <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: "#0F172A", fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={row.raw_path}>
                            {row.raw_path}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 2, fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 210 }}>
                            trace: {row.trace_id || "—"}
                          </span>
                          {row.trace_id && (
                            <button
                              type="button"
                              onClick={(e) => void handleCopyInline(e, row.trace_id, "TraceID")}
                              style={{ border: 0, background: "transparent", cursor: "pointer", padding: 1, color: "#94A3B8", display: "inline-flex" }}
                              title="复制 TraceID"
                            >
                              <Copy size={10} />
                            </button>
                          )}
                        </div>
                        {row.error_message && (
                          <div style={{ fontSize: 11, color: "#DC2626", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 380 }} title={row.error_message}>
                            {row.error_message}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 11 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, alignItems: "center" }}>
                          {row.visit_no ? (
                            <button
                              type="button"
                              className="va-pill va-pill-blue"
                              style={{ fontSize: 10.5, padding: "1px 6px", cursor: "pointer" }}
                              title="点击按此就诊号筛选"
                              onClick={(e) => { e.stopPropagation(); setVisitNo(row.visit_no); setShowAdvanced(true); setPage(1); }}
                            >
                              {row.visit_no}
                            </button>
                          ) : null}
                          {row.fn_code ? (
                            <button
                              type="button"
                              className="va-pill va-pill-slate"
                              style={{ fontSize: 10.5, padding: "1px 6px", cursor: "pointer" }}
                              title="点击按此 FNCode 筛选"
                              onClick={(e) => { e.stopPropagation(); setFnCode(row.fn_code); setShowAdvanced(true); setPage(1); }}
                            >
                              FN{row.fn_code}
                            </button>
                          ) : null}
                          {categoryLabelMap[row.category_code] && (
                            <span style={{ fontSize: 10.5, color: "#64748B" }}>
                              {categoryLabelMap[row.category_code]}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                            <span className={`va-pill ${httpStatusPillClass(row.http_status, row.is_success)}`} style={{ fontSize: 11, padding: "1px 7px" }}>
                              {row.http_status}
                            </span>
                            {row.biz_code && (
                              <span style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                                {row.biz_code}
                              </span>
                            )}
                          </div>
                          {row.audit_decision && (
                            <span className={`va-pill ${decisionPillClass(row.audit_decision)}`} style={{ fontSize: 10, padding: "0 6px" }}>
                              {["block", "hard_block", "reject", "deny"].includes(row.audit_decision.toLowerCase())
                                ? "硬阻断"
                                : ["warn", "warning", "review"].includes(row.audit_decision.toLowerCase())
                                  ? "警告"
                                  : ["pass", "allow", "ok"].includes(row.audit_decision.toLowerCase())
                                    ? "通过"
                                    : row.audit_decision}
                              {row.rule_hit_count != null ? ` · 命中 ${row.rule_hit_count} 条` : ""}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>{renderLatencyCell(row.latency_ms, maxHttpRowLatency, row.is_slow)}</td>
                      <td style={{ fontSize: 11.5, color: "#475569" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          {String(row.actor_id || "").startsWith("app:") && (
                            <span className="va-pill va-pill-emerald" style={{ fontSize: 9.5, padding: "0 4px" }}>系统</span>
                          )}
                          <span style={{ fontWeight: 600, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 115 }}>
                            {row.actor_name || row.actor_id || "—"}
                          </span>
                        </div>
                        <div style={{ fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>
                          {row.client_ip || "—"}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && httpRows.length === 0 && renderEmptyState(7, "暂无匹配的 HTTP 调用日志")}
              </tbody>
            </table>
          ) : source === "audit_run" ? (
            <table className="va-table">
              <thead>
                <tr>
                  <th style={{ width: 72 }}>ID</th>
                  <th style={{ width: 150 }}>时间</th>
                  <th>就诊 ID</th>
                  <th>审核场景</th>
                  <th>判定结论</th>
                  <th style={{ textAlign: "right" }}>命中规则</th>
                  <th style={{ textAlign: "right", width: 100 }}>耗时</th>
                </tr>
              </thead>
              <tbody>
                {multiRows.map((r) => {
                  const dec = String(r.decision || "");
                  const isBad = !["pass", "allow", "ok"].includes(dec.toLowerCase());
                  const isSelected = selectedMultiRow?.id === r.id;
                  return (
                    <tr
                      key={String(r.id)}
                      className={`va-apilog-row ${isBad ? "row-error" : ""} ${isSelected ? "row-selected" : ""}`}
                      onClick={() => void openAuditRunDetail(r)}
                    >
                      <td className="tabular">#{String(r.id)}</td>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>{formatLocalDateTime(r.created_at as string | null | undefined)}</td>
                      <td className="tabular">{String(r.encounter_id ?? "—")}</td>
                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>{String(r.scene || "")}</td>
                      <td><span className={`va-pill ${decisionPillClass(dec)}`} style={{ fontSize: 11 }}>{dec || "—"}</span></td>
                      <td className="tabular" style={{ textAlign: "right", fontWeight: Number(r.rule_hit_count || 0) > 0 ? 700 : 400, color: Number(r.rule_hit_count || 0) > 0 ? "#D97706" : undefined }}>
                        {String(r.rule_hit_count ?? 0)}
                      </td>
                      <td>{renderLatencyCell(Number(r.latency_ms || 0), maxMultiRowLatency)}</td>
                    </tr>
                  );
                })}
                {!loading && multiRows.length === 0 && renderEmptyState(7, "暂无匹配的审核运行流水")}
              </tbody>
            </table>
          ) : source === "insur_txn" ? (
            <table className="va-table">
              <thead>
                <tr>
                  <th style={{ width: 72 }}>ID</th>
                  <th style={{ width: 150 }}>时间</th>
                  <th>交易码</th>
                  <th>状态</th>
                  <th style={{ textAlign: "right" }}>金额</th>
                  <th>脱敏请求 / 异常摘要</th>
                </tr>
              </thead>
              <tbody>
                {multiRows.map((r) => {
                  const st = String(r.status || "");
                  const isOk = ["ok", "success", "succeeded"].includes(st.toLowerCase());
                  const isSelected = selectedMultiRow?.id === r.id;
                  const errMsg = String(r.error_message || "");
                  return (
                    <tr
                      key={String(r.id)}
                      className={`va-apilog-row ${!isOk ? "row-error" : ""} ${isSelected ? "row-selected" : ""}`}
                      onClick={() => setSelectedMultiRow(r)}
                    >
                      <td className="tabular">#{String(r.id)}</td>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>{formatLocalDateTime(r.created_at as string | null | undefined)}</td>
                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{String(r.txn_code || "")}</td>
                      <td><span className={`va-pill ${decisionPillClass(st)}`} style={{ fontSize: 11 }}>{st || "—"}</span></td>
                      <td className="tabular" style={{ textAlign: "right", fontWeight: 600 }}>¥{String(r.total_amount ?? "0.00")}</td>
                      <td style={{ maxWidth: 380 }}>
                        <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#475569", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {String(r.request_preview || "—")}
                        </div>
                        {errMsg && (
                          <div style={{ fontSize: 11, color: "#DC2626", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {errMsg}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {!loading && multiRows.length === 0 && renderEmptyState(6, "暂无匹配的国家医保交易日志")}
              </tbody>
            </table>
          ) : source === "patrol" ? (
            <table className="va-table">
              <thead>
                <tr>
                  <th style={{ width: 72 }}>ID</th>
                  <th style={{ width: 150 }}>时间</th>
                  <th>任务类型 / 异常摘要</th>
                  <th>模式</th>
                  <th>扫描 / 实审 / 命中 / 销账 / 失败</th>
                  <th>执行者</th>
                  <th style={{ textAlign: "right", width: 100 }}>耗时</th>
                </tr>
              </thead>
              <tbody>
                {multiRows.map((r) => {
                  const evType = String(r.event_type || "");
                  const meta = PATROL_EVENT_LABEL[evType] || { label: evType || "巡检任务", pillCls: "va-pill-slate" };
                  const visitNoStr = String(r.visit_no || "");
                  const skipped = String(r.skipped_reason || "");
                  const errMsg = String(r.error_message || "");
                  const hasFail = Number(r.failed || 0) > 0 || Number(r.sql_error_count || 0) > 0 || Boolean(errMsg);
                  const isSelected = selectedMultiRow?.id === r.id;
                  return (
                    <tr
                      key={String(r.id)}
                      className={`va-apilog-row ${hasFail ? "row-error" : ""} ${isSelected ? "row-selected" : ""}`}
                      onClick={() => setSelectedMultiRow(r)}
                    >
                      <td className="tabular">#{String(r.id)}</td>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>
                        {formatLocalDateTime(r.created_at as string | null | undefined)}
                      </td>
                      <td>
                        <span className={`va-pill ${meta.pillCls}`} style={{ fontSize: 11 }}>{meta.label}</span>
                        {visitNoStr && (
                          <div style={{ fontSize: 11, color: "#475569", marginTop: 2, fontFamily: "ui-monospace, monospace" }}>住院号: {visitNoStr}</div>
                        )}
                        {skipped && (
                          <div style={{ fontSize: 11, color: "#D97706", marginTop: 2 }}>跳过: {skipped}</div>
                        )}
                        {errMsg && (
                          <div style={{ fontSize: 11, color: "#DC2626", marginTop: 2, maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={errMsg}>
                            异常: {errMsg}
                          </div>
                        )}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        <span className={`va-pill ${r.dry_run ? "va-pill-slate" : "va-pill-emerald"}`} style={{ fontSize: 10.5 }}>
                          {r.dry_run ? "演练" : "实跑"}
                        </span>
                      </td>
                      <td className="tabular" style={{ fontSize: 12, color: "#334155" }}>
                        <div style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
                          <span className="va-pill va-pill-slate" style={{ fontSize: 10, padding: "1px 5px" }}>扫 {String(r.scanned ?? 0)}</span>
                          <span className="va-pill va-pill-blue" style={{ fontSize: 10, padding: "1px 5px" }}>审 {String(r.checked_encounters ?? 0)}</span>
                          <span className="va-pill va-pill-amber" style={{ fontSize: 10, padding: "1px 5px" }}>中 {String(r.total_findings ?? 0)}</span>
                          <span className="va-pill va-pill-emerald" style={{ fontSize: 10, padding: "1px 5px" }}>销 {String(r.written_off_count ?? 0)}</span>
                          <span className={`va-pill ${Number(r.failed || 0) > 0 ? "va-pill-red" : "va-pill-slate"}`} style={{ fontSize: 10, padding: "1px 5px" }}>
                            败 {String(r.failed ?? 0)}
                          </span>
                        </div>
                      </td>
                      <td style={{ fontSize: 11.5, color: "#475569" }}>
                        <div style={{ fontWeight: 600, color: "#0F172A" }}>{String(r.actor_name || r.actor_id || "—")}</div>
                        <div style={{ fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{evType}</div>
                      </td>
                      <td>{renderLatencyCell(Number(r.duration_ms || 0), maxMultiRowLatency)}</td>
                    </tr>
                  );
                })}
                {!loading && multiRows.length === 0 && renderEmptyState(7, "暂无匹配的巡检与调度任务日志")}
              </tbody>
            </table>
          ) : (
            <table className="va-table">
              <thead>
                <tr>
                  <th style={{ width: 72 }}>ID</th>
                  <th style={{ width: 150 }}>时间</th>
                  <th>场景</th>
                  <th>模型</th>
                  <th>脱敏 / 状态</th>
                  <th style={{ textAlign: "right" }}>Tokens</th>
                  <th style={{ textAlign: "right", width: 100 }}>耗时</th>
                </tr>
              </thead>
              <tbody>
                {multiRows.map((r) => {
                  const st = String(r.status || "");
                  const isOk = ["ok", "success", "succeeded"].includes(st.toLowerCase());
                  const errMsg = String(r.error_message || "");
                  const isSelected = selectedMultiRow?.id === r.id;
                  return (
                    <tr
                      key={String(r.id)}
                      className={`va-apilog-row ${!isOk ? "row-error" : ""} ${isSelected ? "row-selected" : ""}`}
                      onClick={() => setSelectedMultiRow(r)}
                    >
                      <td className="tabular">#{String(r.id)}</td>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>{formatLocalDateTime(r.created_at as string | null | undefined)}</td>
                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>
                        <div>{String(r.scene_code || "")}</div>
                        {errMsg && <div style={{ fontSize: 10.5, color: "#DC2626", fontWeight: 400 }}>{errMsg}</div>}
                      </td>
                      <td style={{ fontSize: 12 }}>{String(r.model_name || "")}</td>
                      <td>
                        <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                          <span className={`va-pill ${r.deid_applied ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            {r.deid_applied ? "已脱敏" : "直连"}
                          </span>
                          <span className={`va-pill ${decisionPillClass(st)}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            {st || "—"}
                          </span>
                        </div>
                      </td>
                      <td className="tabular" style={{ textAlign: "right" }}>
                        {Number(r.prompt_tokens || 0) + Number(r.completion_tokens || 0)}
                      </td>
                      <td>{renderLatencyCell(Number(r.latency_ms || 0), maxMultiRowLatency)}</td>
                    </tr>
                  );
                })}
                {!loading && multiRows.length === 0 && renderEmptyState(7, "暂无匹配的 AI 模型出站日志")}
              </tbody>
            </table>
          )}
        </div>

        <div style={{ padding: "2px 14px 10px" }}>
          <PaginationBar
            total={total}
            page={page}
            pageSize={pageSize}
            pageSizeOptions={[20, 25, 50, 100]}
            onPageChange={setPage}
            onPageSizeChange={(next) => { setPageSize(next); setPage(1); }}
          />
        </div>
      </div>

      {/* Unified Detail Drawer for All 5 Sources */}
      <ApiLogDetailDrawer
        source={source}
        httpDetail={httpDetail}
        httpLoading={httpDetailLoading}
        multiRow={selectedMultiRow}
        auditRunChain={auditRunChain}
        auditRunChainLoading={auditRunChainLoading}
        categories={categories}
        currentIndex={currentIndex}
        totalInPage={source === "http" ? httpRows.length : multiRows.length}
        onPrev={handlePrev}
        onNext={handleNext}
        onClose={() => {
          setSelectedHttpId(null);
          setHttpDetail(null);
          setSelectedMultiRow(null);
          setAuditRunChain(null);
          setAuditRunChainLoading(false);
        }}
        onReplayToDebugger={onReplayToDebugger}
        onQuickFilter={handleQuickFilter}
        onNotify={notify}
      />

      {/* Purge Expired HTTP Logs Confirmation Modal */}
      {purgeOpen && (
        <div className="modal-backdrop" onClick={() => !purging && setPurgeOpen(false)}>
          <div
            className="va-card"
            style={{ width: 420, maxWidth: "94vw", padding: 20, display: "flex", flexDirection: "column", gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", display: "flex", alignItems: "center", gap: 7 }}>
                <Trash2 size={16} color="#DC2626" /> 清理过期调用日志
              </div>
              <button type="button" className="va-icon-btn" onClick={() => !purging && setPurgeOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <div style={{ fontSize: 12.5, color: "#475569", lineHeight: 1.6 }}>
              仅删除 <code>event_type = api_call</code> 的 HTTP 调用日志，不会影响业务审核、医保交易或巡检审计记录。删除后不可恢复。
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12, fontWeight: 600, color: "#334155" }}>
              保留最近天数
              <select
                className="input"
                value={purgeRetainDays}
                onChange={(e) => setPurgeRetainDays(Number(e.target.value))}
                disabled={purging}
              >
                <option value={7}>保留近 7 天（清理更早日志）</option>
                <option value={15}>保留近 15 天（清理更早日志）</option>
                <option value={30}>保留近 30 天（清理更早日志）</option>
                <option value={90}>保留近 90 天（清理更早日志）</option>
              </select>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" disabled={purging} onClick={() => setPurgeOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ background: "#DC2626", borderColor: "#DC2626", color: "#FFFFFF" }}
                disabled={purging}
                onClick={() => void handlePurge()}
              >
                {purging ? "清理中..." : "确认清理"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
