import React, { useCallback, useEffect, useMemo, useState } from "react";
import { PaginationBar } from "../../components/PaginationBar";
import { apiFetch } from "../../lib/api";
import { NavTarget } from "../../shell/moduleRegistry";
import { SEVERITY_META, summarizeEvalTrace } from "./auditTypes";
import { EvalTraceChecklist } from "./EvalTraceChecklist";

const TRACE_KEY_LABEL: Record<string, string> = {
  code_type: "贯标类别",
  insur_code: "国家医保码",
  dept_code: "科室编码",
  doctor_id: "医生编码",
  conflict_source: "冲突来源",
  open_finding_id: "关联存量拦截ID",
  origin_scene: "来源场景",
  origin_severity: "原拦截级别",
  unit_price: "单价",
  qty: "数量",
  expected_amount: "理论金额",
  actual_amount: "实传金额",
  diff_amount: "差额",
  diff: "差额",
  detail_sum: "明细总额",
  his_total_amount: "HIS申报总额",
  tolerance: "允许容差",
  already_uploaded_txn_id: "已上传2301流水号",
  line_amount: "明细金额",
  item_idx: "明细行号",
};

const SEV_FALLBACK_LABEL: Record<string, string> = {
  block: "硬阻断",
  violation: "硬阻断",
  self_pay: "转自费",
  warn: "警示",
  info: "提示",
};

interface QueueCounts {
  all: number;
  blocked: number;
  missing_code: number;
  conflict: number;
  ready: number;
  unchecked: number;
}

interface QueueItem {
  encounter_id: number;
  visit_no: string;
  patient_name_masked?: string | null;
  dept_code?: string | null;
  dept_name?: string | null;
  primary_diag_code?: string | null;
  primary_diag_name?: string | null;
  encounter_status: string;
  total_amount: string;
  gate_state: "blocked" | "missing_code" | "conflict" | "ready" | "unchecked";
  open_blocking_count: number;
  missing_code_count: number;
  conflict_count: number;
  last_decision?: string | null;
  last_checked_at?: string | null;
  latest_2301_status?: string | null;
}

interface QueueResponse {
  counts: QueueCounts;
  total: number;
  items: QueueItem[];
}

interface GateCheckCard {
  gate_key: string;
  title: string;
  status: "pass" | "warn" | "block" | "self_pay" | "skip" | string;
  detail: string;
}

interface UploadItemRow {
  item_code: string;
  item_name: string;
  insur_code?: string | null;
  order_no?: string | null;
  qty: string;
  unit_price?: string;
  total_amount: string;
  reason?: string;
  reason_label?: string;
}

interface MissingCodeRow {
  code_type: "101" | "A01" | "B01" | string;
  code_type_label: string;
  target_code: string;
  target_name: string;
  reason: string;
}

interface PayAdjustRow {
  item_code: string;
  item_name: string;
  rule_code: string;
  rule_name: string;
  adjust_type: string;
  pay_type?: string | null;
  pay_rate?: string | null;
  limit_price?: string | null;
  message: string;
}

interface FindingRow {
  rule_code: string;
  rule_name: string;
  severity: string;
  item_code: string;
  item_name: string;
  violation_amount: string;
  deduct_amount?: string;
  operator_name?: string | null;
  rule_memo: string;
  insur_memo?: string | null;
  eval_trace?: Record<string, unknown>;
}

interface PreUploadReport {
  encounter: {
    id: number;
    visit_no: string;
    patient_name_masked?: string | null;
    dept_code?: string | null;
    dept_name?: string | null;
    primary_diag_code?: string | null;
    primary_diag_name?: string | null;
    status: string;
    total_amount: string;
  };
  latest_2301_txn?: { id: number; status: string; total_amount: string; created_at?: string | null } | null;
  no_insur_count: number;
  audit: {
    decision: string;
    latency_ms: number;
    rule_hit_count: number;
    blocking_items: string[];
    findings: FindingRow[];
    diagnostics?: {
      raw_decision?: string;
      shadow_applied?: boolean;
      shadow_only_pass?: boolean;
    };
  };
  upload_summary: {
    can_upload: boolean;
    raw_can_upload?: boolean;
    skip_empty_upload?: boolean;
    uploadable_count: number;
    uploadable_amount: string;
    excluded_count: number;
    excluded_amount: string;
    blocking_count: number;
    missing_code_count: number;
    pass_token?: string | null;
    gate_checks: GateCheckCard[];
    uploadable_items: UploadItemRow[];
    excluded_items: UploadItemRow[];
    missing_codes: MissingCodeRow[];
    pay_adjustments: PayAdjustRow[];
  };
}

interface NoInsurItemRow {
  id: number;
  item_code: string;
  item_name?: string | null;
  reason?: string | null;
}

interface DeptOption {
  dept_code: string;
  dept_name: string;
  count: number;
}

const STATE_META: Record<string, { label: string; cls: string }> = {
  blocked: { label: "阻断中", cls: "va-pill-rose" },
  missing_code: { label: "贯标缺失", cls: "va-pill-amber" },
  conflict: { label: "自费冲突", cls: "va-pill-rose" },
  ready: { label: "就绪可传", cls: "va-pill-emerald" },
  unchecked: { label: "待校验", cls: "va-pill-slate" }
};

const GATE_BADGE: Record<string, { label: string; color: string; bg: string; border: string }> = {
  pass: { label: "通过", color: "#047857", bg: "#ECFDF5", border: "#A7F3D0" },
  warn: { label: "警示", color: "#B45309", bg: "#FFFBEB", border: "#FDE68A" },
  block: { label: "阻断", color: "#B91C1C", bg: "#FEF2F2", border: "#FECACA" },
  self_pay: { label: "转自费", color: "#B45309", bg: "#FFFBEB", border: "#FDE68A" },
  skip: { label: "未启用", color: "#64748B", bg: "#F8FAFC", border: "#E2E8F0" }
};

const EMPTY_COUNTS: QueueCounts = { all: 0, blocked: 0, missing_code: 0, conflict: 0, ready: 0, unchecked: 0 };

export const PreUploadCenterTab: React.FC<{
  focusEncounterId?: number;
  initialDeptCode?: string;
  onNavigate: (target: NavTarget) => void;
}> = ({ focusEncounterId, initialDeptCode, onNavigate }) => {
  const [statusFilter, setStatusFilter] = useState<"all" | "blocked" | "missing_code" | "conflict" | "ready" | "unchecked">("all");
  const [deptFilter, setDeptFilter] = useState(initialDeptCode || "");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const [counts, setCounts] = useState<QueueCounts>(EMPTY_COUNTS);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [queueLoading, setQueueLoading] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(focusEncounterId ?? null);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [report, setReport] = useState<PreUploadReport | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<"gates" | "items" | "missing" | "adjust">("gates");
  const [missingTypeFilter, setMissingTypeFilter] = useState<"all" | "101" | "A01" | "B01">("all");
  const [expandedFindingKeys, setExpandedFindingKeys] = useState<Set<string>>(new Set());

  const toggleFindingTrace = (key: string) => {
    setExpandedFindingKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const [batchBusy, setBatchBusy] = useState(false);
  const [depts, setDepts] = useState<DeptOption[]>([]);
  const [hisPullOpen, setHisPullOpen] = useState(false);
  const [hisPullVisitNo, setHisPullVisitNo] = useState("");
  const [hisPullIfaceType, setHisPullIfaceType] = useState<"10" | "40">("10");
  const [hisPullBusy, setHisPullBusy] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [noInsurItems, setNoInsurItems] = useState<NoInsurItemRow[]>([]);
  const [newNiCode, setNewNiCode] = useState("");
  const [newNiName, setNewNiName] = useState("");
  const [newNiReason, setNewNiReason] = useState("");
  const [notice, setNotice] = useState<{ msg: string; isErr?: boolean } | null>(null);

  const notify = useCallback((msg: string, isErr?: boolean) => {
    setNotice({ msg, isErr });
    window.setTimeout(() => setNotice((cur) => (cur?.msg === msg ? null : cur)), 3800);
  }, []);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    try {
      const qs = new URLSearchParams({
        status_filter: statusFilter,
        limit: String(pageSize),
        offset: String((page - 1) * pageSize)
      });
      if (deptFilter.trim()) qs.set("dept_code", deptFilter.trim());
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      const res = await apiFetch<QueueResponse>(`/api/v1/audit/pre-upload/queue?${qs.toString()}`);
      setCounts(res.counts || EMPTY_COUNTS);
      setTotal(res.total || 0);
      setItems(Array.isArray(res.items) ? res.items : []);
      if (res.items.length > 0) {
        setSelectedId((cur) => (cur && res.items.some((x) => x.encounter_id === cur) ? cur : res.items[0].encounter_id));
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载上传前队列失败", true);
    } finally {
      setQueueLoading(false);
    }
  }, [statusFilter, deptFilter, keyword, page, notify]);

  const loadReport = useCallback(
    async (encId: number, refresh = false) => {
      setReportLoading(true);
      try {
        const res = await apiFetch<PreUploadReport>(
          `/api/v1/audit/pre-upload/encounters/${encId}/report?refresh=${refresh ? "true" : "false"}`
        );
        setReport(res);
        if (refresh) {
          notify(`已完成病例 #${encId} 上传前重检`);
          void loadQueue();
        }
      } catch (e) {
        notify(e instanceof Error ? e.message : "加载上传前体检报告失败", true);
      } finally {
        setReportLoading(false);
      }
    },
    [loadQueue, notify]
  );

  const loadNoInsur = useCallback(async () => {
    try {
      const rows = await apiFetch<NoInsurItemRow[]>("/api/v1/insur/no-insur-items");
      setNoInsurItems(Array.isArray(rows) ? rows : []);
    } catch {
      setNoInsurItems([]);
    }
  }, []);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    void apiFetch<DeptOption[]>("/api/v1/audit/depts?scope=all")
      .then((rows) => setDepts(Array.isArray(rows) ? rows : []))
      .catch(() => setDepts([]));
  }, []);

  const runHisPullPreUpload = async () => {
    const vno = hisPullVisitNo.trim();
    if (!vno) {
      notify("请输入住院号 / 就诊号", true);
      return;
    }
    setHisPullBusy(true);
    try {
      const res = await apiFetch<{
        encounter_id?: number | null;
        can_upload?: boolean;
        uploadable_count?: number;
        excluded_count?: number;
        blocking_count?: number;
      }>("/api/v1/audit/pre-upload/pull-his", {
        method: "POST",
        body: JSON.stringify({
          visit_no: vno,
          interface_type: hisPullIfaceType,
        })
      });
      setHisPullOpen(false);
      setHisPullVisitNo("");
      notify(
        `已完成「${vno}」拉取预检：${res.can_upload ? "允许上传" : "阻断上传"} · 可传 ${res.uploadable_count ?? 0} / 剔除 ${res.excluded_count ?? 0} / 阻断 ${res.blocking_count ?? 0}`
      );
      await loadQueue();
      if (res.encounter_id) {
        setSelectedId(res.encounter_id);
        await loadReport(res.encounter_id, false);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "拉取 HIS 病例预检失败", true);
    } finally {
      setHisPullBusy(false);
    }
  };

  useEffect(() => {
    setExpandedFindingKeys(new Set());
    if (selectedId !== null) {
      void loadReport(selectedId, false);
    }
  }, [selectedId, loadReport]);

  useEffect(() => {
    if (drawerOpen) {
      void loadNoInsur();
    }
  }, [drawerOpen, loadNoInsur]);

  const runBatchCheck = async () => {
    const targets = checkedIds.length > 0 ? checkedIds : items.map((x) => x.encounter_id);
    if (targets.length === 0) {
      notify("当前队列无可预检病例", true);
      return;
    }
    setBatchBusy(true);
    try {
      const res = await apiFetch<{
        total: number;
        ready_count: number;
        blocked_count: number;
        missing_code_count: number;
      }>("/api/v1/audit/pre-upload/batch", {
        method: "POST",
        body: JSON.stringify({ encounter_ids: targets, dry_run: false })
      });
      notify(
        `批量预检完成：共 ${res.total} 例 · 就绪 ${res.ready_count} · 阻断 ${res.blocked_count} · 缺贯标 ${res.missing_code_count}`
      );
      setCheckedIds([]);
      await loadQueue();
      if (selectedId !== null) await loadReport(selectedId, false);
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量预检失败", true);
    } finally {
      setBatchBusy(false);
    }
  };

  const addNoInsurItem = async (code: string, name: string, reason: string) => {
    const cleanCode = code.trim();
    if (!cleanCode) {
      notify("请输入项目编码", true);
      return;
    }
    try {
      await apiFetch("/api/v1/insur/no-insur-items", {
        method: "POST",
        body: JSON.stringify({
          item_code: cleanCode,
          item_name: name.trim() || null,
          reason: reason.trim() || "上传前校验人工加入不上传白名单"
        })
      });
      notify(`已将「${cleanCode}」加入 2301 不上传白名单`);
      setNewNiCode("");
      setNewNiName("");
      setNewNiReason("");
      await loadNoInsur();
      if (selectedId !== null) await loadReport(selectedId, true);
    } catch (e) {
      notify(e instanceof Error ? e.message : "添加不上传白名单失败", true);
    }
  };

  const removeNoInsurItem = async (id: number) => {
    try {
      await apiFetch(`/api/v1/insur/no-insur-items/${id}`, { method: "DELETE" });
      notify("已移除不上传白名单项");
      await loadNoInsur();
      if (selectedId !== null) await loadReport(selectedId, false);
    } catch (e) {
      notify(e instanceof Error ? e.message : "移除失败", true);
    }
  };

  const toggleCheck = (id: number) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const filteredMissing = useMemo(() => {
    const rows = report?.upload_summary?.missing_codes || [];
    if (missingTypeFilter === "all") return rows;
    return rows.filter((r) => r.code_type === missingTypeFilter);
  }, [report, missingTypeFilter]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Top KPI & Action Bar */}
      <div
        className="card"
        style={{
          padding: "12px 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12
        }}
      >
        <div style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap" }}>
          {[
            { label: "待校验病例", val: counts.all, color: "#0F172A" },
            { label: "硬拦截阻断", val: counts.blocked + counts.conflict, color: "#DC2626" },
            { label: "贯标缺失(101/A01/B01)", val: counts.missing_code, color: "#D97706" },
            { label: "就绪可上传", val: counts.ready, color: "#059669" }
          ].map((k) => (
            <div key={k.label} style={{ display: "flex", flexDirection: "column", minWidth: 92 }}>
              <span style={{ fontSize: 11.5, color: "#64748B" }}>{k.label}</span>
              <strong className="tabular" style={{ fontSize: 20, color: k.color, lineHeight: 1.25 }}>
                {k.val}
              </strong>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm" onClick={() => setHisPullOpen(true)}>
            拉取 HIS 病例预检
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setDrawerOpen(true)}>
            不上传白名单{report ? ` (${report.no_insur_count})` : ""}
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onNavigate({ tab: "api_center", subTab: "debugger" })}
          >
            接口联调 (HISPostInsurCheck)
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={batchBusy}
            onClick={() => void runBatchCheck()}
          >
            {batchBusy ? "预检中..." : checkedIds.length > 0 ? `批量预检 (${checkedIds.length})` : "批量预检当前页"}
          </button>
        </div>
      </div>

      {notice && (
        <div
          className="card"
          style={{
            padding: "8px 14px",
            fontSize: 12.5,
            background: notice.isErr ? "#FEF2F2" : "#F0FDF4",
            borderColor: notice.isErr ? "#FECACA" : "#BBF7D0",
            color: notice.isErr ? "#991B1B" : "#166534"
          }}
        >
          {notice.msg}
        </div>
      )}

      {/* Main Split View: Queue + Diagnostic Report */}
      <div style={{ display: "grid", gridTemplateColumns: "330px minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
        {/* Left Queue */}
        <div className="card" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
          <div style={{ padding: "10px 12px", borderBottom: "1px solid #EEF2F6", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {(
                [
                  ["all", `全部 ${counts.all}`],
                  ["blocked", `阻断 ${counts.blocked}`],
                  ["missing_code", `缺码 ${counts.missing_code}`],
                  ["conflict", `冲突 ${counts.conflict}`],
                  ["ready", `就绪 ${counts.ready}`],
                  ["unchecked", `未检 ${counts.unchecked}`]
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className={`btn btn-sm ${statusFilter === k ? "btn-primary" : ""}`}
                  style={{ fontSize: 11, padding: "2px 7px" }}
                  onClick={() => {
                    setStatusFilter(k);
                    setPage(1);
                  }}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="input"
                style={{ flex: 1, height: 28, fontSize: 12 }}
                placeholder="搜住院号 / 姓名 / 诊断..."
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
              />
              <select
                className="input"
                style={{ width: 112, height: 28, fontSize: 12 }}
                value={deptFilter}
                onChange={(e) => {
                  setDeptFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">全部科室</option>
                {depts.map((d) => (
                  <option key={d.dept_code} value={d.dept_code}>
                    {d.dept_name || d.dept_code}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div style={{ maxHeight: 560, overflowY: "auto" }}>
            {queueLoading && items.length === 0 && (
              <div style={{ padding: 24, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>加载中...</div>
            )}
            {!queueLoading && items.length === 0 && (
              <div style={{ padding: 24, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>暂无符合条件的病例</div>
            )}
            {items.map((it) => {
              const sm = STATE_META[it.gate_state] || STATE_META.unchecked;
              const isActive = selectedId === it.encounter_id;
              return (
                <div
                  key={it.encounter_id}
                  onClick={() => setSelectedId(it.encounter_id)}
                  style={{
                    padding: "10px 12px",
                    cursor: "pointer",
                    borderBottom: "1px solid #F1F5F9",
                    background: isActive ? "#EFF6FF" : "#FFFFFF",
                    borderLeft: isActive ? "3px solid #2563EB" : "3px solid transparent",
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start"
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checkedIds.includes(it.encounter_id)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={() => toggleCheck(it.encounter_id)}
                    style={{ marginTop: 3 }}
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <strong style={{ fontSize: 13, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {it.patient_name_masked || it.visit_no}
                      </strong>
                      <span className={`va-pill ${sm.cls}`} style={{ fontSize: 10.5, padding: "1px 6px", flexShrink: 0 }}>
                        {sm.label}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2, display: "flex", justifyContent: "space-between" }}>
                      <span style={{ fontFamily: "ui-monospace, monospace" }}>{it.visit_no}</span>
                      <span>{it.dept_name || it.dept_code || "—"}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 3, display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <span className="tabular">¥{it.total_amount}</span>
                      {it.open_blocking_count > 0 && <span style={{ color: "#DC2626" }}>阻断 {it.open_blocking_count}</span>}
                      {it.missing_code_count > 0 && <span style={{ color: "#D97706" }}>缺码 {it.missing_code_count}</span>}
                      {it.conflict_count > 0 && <span style={{ color: "#DC2626" }}>冲突 {it.conflict_count}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ padding: "8px 10px", borderTop: "1px solid #EEF2F6" }}>
            <PaginationBar total={total} page={page} pageSize={pageSize} onPageChange={setPage} />
          </div>
        </div>

        {/* Right Diagnostic Workspace */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          {!report && !reportLoading && (
            <div className="card" style={{ padding: 48, textAlign: "center", color: "#64748B", fontSize: 13 }}>
              请从左侧队列选择一例患者查看上传前 7 维硬门禁体检报告
            </div>
          )}
          {reportLoading && !report && (
            <div className="card" style={{ padding: 48, textAlign: "center", color: "#64748B", fontSize: 13 }}>
              正在执行 7 维硬门禁与规则校验...
            </div>
          )}
          {report && (
            <>
              {/* Header Banner */}
              <div className="card" style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 15 }}>
                      {report.encounter.patient_name_masked || "患者"} · {report.encounter.visit_no}
                    </strong>
                    <span
                      className={`va-pill ${report.upload_summary.can_upload ? "va-pill-emerald" : "va-pill-rose"}`}
                      style={{ fontSize: 11.5 }}
                    >
                      {report.upload_summary.can_upload ? "允许上传 2301" : "阻断上传 2301"}
                    </span>
                    {report.audit.diagnostics?.shadow_applied && (
                      <span className="va-pill va-pill-amber" style={{ fontSize: 11 }}>
                        观察模式放行（真实：{report.audit.diagnostics.raw_decision}）
                      </span>
                    )}
                    {report.upload_summary.pass_token && (
                      <span style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#047857", background: "#ECFDF5", padding: "2px 6px", borderRadius: 4 }}>
                        凭证 {report.upload_summary.pass_token}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: "#64748B", marginTop: 4 }}>
                    科室：{report.encounter.dept_name || report.encounter.dept_code || "—"} · 主诊断：
                    {report.encounter.primary_diag_code || "—"} {report.encounter.primary_diag_name || ""} · 耗时{" "}
                    <span className="tabular">{report.audit.latency_ms}ms</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onNavigate({ tab: "audit", subTab: "workbench", entityId: report.encounter.id })}
                  >
                    去审签工作台处置
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={reportLoading}
                    onClick={() => void loadReport(report.encounter.id, true)}
                  >
                    {reportLoading ? "重检中..." : "立即重检并留痕"}
                  </button>
                </div>
              </div>

              {/* Financial Summary Strip */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
                {[
                  { label: "拟上传明细金额", val: `¥${report.upload_summary.uploadable_amount}`, sub: `${report.upload_summary.uploadable_count} 条可上传`, color: "#059669" },
                  { label: "自动剔除金额", val: `¥${report.upload_summary.excluded_amount}`, sub: `${report.upload_summary.excluded_count} 条退费/自费/白名单`, color: "#64748B" },
                  { label: "硬拦截阻断项", val: `${report.upload_summary.blocking_count} 项`, sub: `规则总命中 ${report.audit.rule_hit_count} 条`, color: report.upload_summary.blocking_count > 0 ? "#DC2626" : "#0F172A" },
                  { label: "三要素贯标缺失", val: `${report.upload_summary.missing_code_count} 项`, sub: report.latest_2301_txn ? `最近2301：${report.latest_2301_txn.status}` : "尚未发起2301", color: report.upload_summary.missing_code_count > 0 ? "#D97706" : "#0F172A" }
                ].map((c) => (
                  <div key={c.label} className="card" style={{ padding: "10px 14px" }}>
                    <div style={{ fontSize: 11.5, color: "#64748B" }}>{c.label}</div>
                    <div className="tabular" style={{ fontSize: 18, fontWeight: 700, color: c.color, marginTop: 2 }}>{c.val}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{c.sub}</div>
                  </div>
                ))}
              </div>

              {/* Detail Sub-tabs */}
              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ padding: "10px 14px", borderBottom: "1px solid #EEF2F6", display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {(
                    [
                      ["gates", `门禁总览与拦截 (${report.audit.findings.length})`],
                      ["items", `可上传 / 待剔除 (${report.upload_summary.uploadable_count}/${report.upload_summary.excluded_count})`],
                      ["missing", `三要素贯标缺失 (${report.upload_summary.missing_code_count})`],
                      ["adjust", `支付属性调整 (${report.upload_summary.pay_adjustments.length})`]
                    ] as const
                  ).map(([k, lbl]) => (
                    <button
                      key={k}
                      type="button"
                      className={`btn btn-sm ${detailTab === k ? "btn-primary" : ""}`}
                      onClick={() => setDetailTab(k)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                {detailTab === "gates" && (
                  <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 14 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 8 }}>
                      {(report.upload_summary.gate_checks || []).map((g) => {
                        const gb = GATE_BADGE[g.status] || GATE_BADGE.skip;
                        return (
                          <div
                            key={g.gate_key}
                            style={{
                              padding: "9px 12px",
                              borderRadius: 8,
                              border: `1px solid ${gb.border}`,
                              background: gb.bg
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                              <strong style={{ fontSize: 12.5, color: "#0F172A" }}>{g.title}</strong>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: gb.color }}>{gb.label}</span>
                            </div>
                            <div style={{ fontSize: 11.5, color: "#475569", marginTop: 4 }}>{g.detail}</div>
                          </div>
                        );
                      })}
                    </div>

                    <div style={{ overflowX: "auto" }}>
                      <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                        <thead>
                          <tr>
                            <th>级别</th>
                            <th>规则码</th>
                            <th>项目</th>
                            <th>涉及金额</th>
                            <th>阻断 / 提示原因</th>
                          </tr>
                        </thead>
                        <tbody>
                          {report.audit.findings.map((f, idx) => {
                            const fKey = `${f.rule_code}-${f.item_code}-${idx}`;
                            const sevLabel =
                              SEVERITY_META[f.severity]?.label ||
                              SEV_FALLBACK_LABEL[f.severity] ||
                              f.severity;
                            const et =
                              f.eval_trace && typeof f.eval_trace === "object"
                                ? f.eval_trace
                                : null;
                            const hasTraceObj = Boolean(et && Object.keys(et).length > 0);
                            const hasDetail = hasTraceObj || Boolean(f.insur_memo);
                            const isExp = expandedFindingKeys.has(fKey);
                            const structuredEntries = et
                              ? Object.entries(et).filter(
                                  ([k, v]) =>
                                    k in TRACE_KEY_LABEL &&
                                    v !== null &&
                                    v !== undefined &&
                                    String(v).trim() !== ""
                                )
                              : [];
                            const hasAstTrace = Boolean(
                              et && "trace" in et && et.trace && typeof et.trace === "object"
                            );
                            const astSummary =
                              hasAstTrace && et
                                ? summarizeEvalTrace(et, f.rule_memo, false)
                                : null;
                            return (
                              <React.Fragment key={fKey}>
                                <tr>
                                  <td>
                                    <span
                                      className={`va-pill ${
                                        f.severity === "block" ||
                                        f.severity === "violation" ||
                                        f.severity === "self_pay"
                                          ? "va-pill-rose"
                                          : "va-pill-amber"
                                      }`}
                                      style={{ fontSize: 10.5, whiteSpace: "nowrap" }}
                                    >
                                      {sevLabel}
                                    </span>
                                  </td>
                                  <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}>{f.rule_code}</td>
                                  <td>
                                    <div style={{ fontWeight: 600 }}>{f.item_name || f.item_code}</div>
                                    <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{f.item_code}</div>
                                  </td>
                                  <td className="tabular">¥{f.violation_amount}</td>
                                  <td style={{ color: "#334155", lineHeight: 1.4 }}>
                                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                                      <span>{f.rule_memo}</span>
                                      {hasDetail && (
                                        <button
                                          type="button"
                                          onClick={() => toggleFindingTrace(fKey)}
                                          style={{
                                            border: 0,
                                            background: "transparent",
                                            padding: 0,
                                            color: "#2563EB",
                                            fontSize: 11.5,
                                            fontWeight: 600,
                                            cursor: "pointer",
                                            whiteSpace: "nowrap",
                                            flexShrink: 0,
                                          }}
                                        >
                                          {isExp ? "收起 ▲" : "判定轨迹 ▾"}
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                                {hasDetail && isExp && (
                                  <tr style={{ background: "#F8FAFC" }}>
                                    <td colSpan={5} style={{ padding: "10px 14px" }}>
                                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                        {structuredEntries.length > 0 && (
                                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                            {structuredEntries.map(([k, v]) => (
                                              <span
                                                key={k}
                                                style={{
                                                  display: "inline-flex",
                                                  alignItems: "center",
                                                  gap: 4,
                                                  padding: "2px 8px",
                                                  borderRadius: 6,
                                                  background: "#FFFFFF",
                                                  border: "1px solid #E2E8F0",
                                                  fontSize: 11.5,
                                                  color: "#334155",
                                                }}
                                              >
                                                <span style={{ color: "#64748B" }}>{TRACE_KEY_LABEL[k]}：</span>
                                                <strong className="tabular" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                                                  {String(v)}
                                                </strong>
                                              </span>
                                            ))}
                                          </div>
                                        )}
                                        {astSummary && astSummary.checks.length > 0 && (
                                          <EvalTraceChecklist checks={astSummary.checks} compact />
                                        )}
                                        {f.insur_memo && (
                                          <div
                                            style={{
                                              padding: "7px 10px",
                                              borderRadius: 7,
                                              background: "#EFF6FF",
                                              border: "1px solid #BFDBFE",
                                              fontSize: 11.5,
                                              color: "#1E3A8A",
                                              lineHeight: 1.5,
                                              whiteSpace: "pre-wrap",
                                            }}
                                          >
                                            <strong>医保 / 物价说明：</strong>
                                            {f.insur_memo}
                                          </div>
                                        )}
                                        {hasTraceObj && (
                                          <details
                                            style={{
                                              background: "#FFFFFF",
                                              border: "1px solid #E2E8F0",
                                              borderRadius: 6,
                                              padding: "6px 9px",
                                            }}
                                          >
                                            <summary style={{ cursor: "pointer", fontSize: 11.5, fontWeight: 600, color: "#475569" }}>
                                              查看原始 eval_trace JSON
                                            </summary>
                                            <pre
                                              style={{
                                                marginTop: 6,
                                                fontSize: 11,
                                                whiteSpace: "pre-wrap",
                                                wordBreak: "break-word",
                                                color: "#334155",
                                                maxHeight: 220,
                                                overflowY: "auto",
                                              }}
                                            >
                                              {JSON.stringify(et, null, 2)}
                                            </pre>
                                          </details>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                          {report.audit.findings.length === 0 && (
                            <tr>
                              <td colSpan={5} style={{ textAlign: "center", padding: 26, color: "#059669" }}>
                                7 维硬门禁与确定性规则全部通过，可直接进入 2301 医保上传
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {detailTab === "items" && (
                  <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 14 }}>
                    <div>
                      <strong style={{ fontSize: 13 }}>拟上传医保明细（{report.upload_summary.uploadable_count}）</strong>
                      <div style={{ overflowX: "auto", marginTop: 6 }}>
                        <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                          <thead>
                            <tr>
                              <th>院内码</th>
                              <th>项目名称</th>
                              <th>国家医保码</th>
                              <th>数量</th>
                              <th>金额</th>
                              <th style={{ textAlign: "right" }}>操作</th>
                            </tr>
                          </thead>
                          <tbody>
                            {report.upload_summary.uploadable_items.map((u, idx) => (
                              <tr key={`${u.item_code}-${idx}`}>
                                <td style={{ fontFamily: "ui-monospace, monospace" }}>{u.item_code}</td>
                                <td>{u.item_name}</td>
                                <td style={{ fontFamily: "ui-monospace, monospace", color: "#047857" }}>{u.insur_code || "—"}</td>
                                <td className="tabular">{u.qty}</td>
                                <td className="tabular">¥{u.total_amount}</td>
                                <td style={{ textAlign: "right" }}>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ fontSize: 11, padding: "2px 8px" }}
                                    onClick={() => void addNoInsurItem(u.item_code, u.item_name, "上传前核对转不上传")}
                                  >
                                    加入白名单
                                  </button>
                                </td>
                              </tr>
                            ))}
                            {report.upload_summary.uploadable_items.length === 0 && (
                              <tr><td colSpan={6} style={{ textAlign: "center", padding: 18, color: "#64748B" }}>无拟上传医保项</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    <div>
                      <strong style={{ fontSize: 13 }}>自动剔除明细（{report.upload_summary.excluded_count}）</strong>
                      <div style={{ overflowX: "auto", marginTop: 6 }}>
                        <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                          <thead>
                            <tr>
                              <th>院内码</th>
                              <th>项目名称</th>
                              <th>剔除原因</th>
                              <th>数量</th>
                              <th>金额</th>
                            </tr>
                          </thead>
                          <tbody>
                            {report.upload_summary.excluded_items.map((ex, idx) => (
                              <tr key={`${ex.item_code}-${idx}`}>
                                <td style={{ fontFamily: "ui-monospace, monospace" }}>{ex.item_code}</td>
                                <td>{ex.item_name}</td>
                                <td><span className="va-pill va-pill-slate" style={{ fontSize: 10.5 }}>{ex.reason_label || ex.reason}</span></td>
                                <td className="tabular">{ex.qty}</td>
                                <td className="tabular">¥{ex.total_amount}</td>
                              </tr>
                            ))}
                            {report.upload_summary.excluded_items.length === 0 && (
                              <tr><td colSpan={5} style={{ textAlign: "center", padding: 18, color: "#64748B" }}>无自动剔除项</td></tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                )}

                {detailTab === "missing" && (
                  <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      {(["all", "101", "A01", "B01"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          className={`btn btn-sm ${missingTypeFilter === t ? "btn-primary" : ""}`}
                          onClick={() => setMissingTypeFilter(t)}
                        >
                          {t === "all" ? "全部" : t === "101" ? "101 项目贯标" : t === "A01" ? "A01 科室贯标" : "B01 医生贯标"}
                        </button>
                      ))}
                    </div>
                    <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th>类型</th>
                          <th>编码</th>
                          <th>名称</th>
                          <th>缺失说明</th>
                          <th style={{ textAlign: "right" }}>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredMissing.map((m, idx) => (
                          <tr key={`${m.code_type}-${m.target_code}-${idx}`}>
                            <td><span className="va-pill va-pill-amber" style={{ fontSize: 10.5 }}>{m.code_type} · {m.code_type_label}</span></td>
                            <td style={{ fontFamily: "ui-monospace, monospace" }}>{m.target_code}</td>
                            <td>{m.target_name}</td>
                            <td>{m.reason}</td>
                            <td style={{ textAlign: "right" }}>
                              {m.code_type === "101" && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ fontSize: 11, padding: "2px 8px" }}
                                  onClick={() => onNavigate({ tab: "catalog", subTab: "map", keyword: m.target_code })}
                                >
                                  去贯标对码
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                        {filteredMissing.length === 0 && (
                          <tr><td colSpan={5} style={{ textAlign: "center", padding: 20, color: "#059669" }}>当前分类无贯标缺失项</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}

                {detailTab === "adjust" && (
                  <div style={{ padding: 14 }}>
                    <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th>项目</th>
                          <th>规则</th>
                          <th>调整类型</th>
                          <th>支付方式 / 比例 / 限价</th>
                          <th>说明</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.upload_summary.pay_adjustments.map((pa, idx) => (
                          <tr key={`${pa.rule_code}-${pa.item_code}-${idx}`}>
                            <td>
                              <div style={{ fontWeight: 600 }}>{pa.item_name || pa.item_code}</div>
                              <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{pa.item_code}</div>
                            </td>
                            <td style={{ fontFamily: "ui-monospace, monospace" }}>{pa.rule_code}</td>
                            <td>{pa.adjust_type}</td>
                            <td className="tabular">
                              {[pa.pay_type ? `方式:${pa.pay_type}` : "", pa.pay_rate ? `比例:${pa.pay_rate}` : "", pa.limit_price ? `限价:¥${pa.limit_price}` : ""]
                                .filter(Boolean)
                                .join(" · ") || "—"}
                            </td>
                            <td>{pa.message}</td>
                          </tr>
                        ))}
                        {report.upload_summary.pay_adjustments.length === 0 && (
                          <tr><td colSpan={5} style={{ textAlign: "center", padding: 20, color: "#64748B" }}>无支付属性调整建议</td></tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pull HIS Encounter Modal */}
      {hisPullOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.35)",
            zIndex: 85,
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}
          onClick={() => setHisPullOpen(false)}
        >
          <div
            className="card"
            style={{ width: 420, maxWidth: "92vw", padding: 18, display: "flex", flexDirection: "column", gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <strong style={{ fontSize: 15 }}>拉取 HIS 病例执行上传前预检</strong>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                通过 HISPostInsurCheck (FNCode=2301) 拉取最新费用明细并执行 7 维硬门禁
              </div>
            </div>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>住院号 / 就诊号</span>
              <input
                className="input"
                placeholder="请输入住院号，如 ZY2026120001"
                value={hisPullVisitNo}
                onChange={(e) => setHisPullVisitNo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void runHisPullPreUpload();
                }}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>接口通道模式（InterfaceType）</span>
              <select
                className="input"
                value={hisPullIfaceType}
                onChange={(e) => setHisPullIfaceType(e.target.value as "10" | "40")}
              >
                <option value="10">10 · 常规全量校验（规则 + 专项算子）</option>
                <option value="40">40 · 精简上传通道（仅绑定与接口规则）</option>
              </select>
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setHisPullOpen(false)}>取消</button>
              <button type="button" className="btn btn-sm btn-primary" disabled={hisPullBusy} onClick={() => void runHisPullPreUpload()}>
                {hisPullBusy ? "拉取预检中..." : "立即拉取预检"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NoInsurItem Whitelist Slide Drawer */}
      {drawerOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.35)",
            zIndex: 80,
            display: "flex",
            justifyContent: "flex-end"
          }}
          onClick={() => setDrawerOpen(false)}
        >
          <div
            style={{
              width: 460,
              maxWidth: "95vw",
              height: "100%",
              background: "#FFFFFF",
              boxShadow: "-8px 0 28px rgba(15,23,42,0.16)",
              display: "flex",
              flexDirection: "column"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "14px 18px", borderBottom: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ fontSize: 15 }}>2301 不上传编码白名单</strong>
                <div style={{ fontSize: 11.5, color: "#64748B" }}>命中项目在上传前自动剔除且免检贯标码（复用 NoInsurItem）</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setDrawerOpen(false)}>关闭</button>
            </div>
            <div style={{ padding: "12px 18px", borderBottom: "1px solid #EEF2F6", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="项目编码 (必填)" value={newNiCode} onChange={(e) => setNewNiCode(e.target.value)} />
                <input className="input" style={{ height: 30, fontSize: 12 }} placeholder="项目名称" value={newNiName} onChange={(e) => setNewNiName(e.target.value)} />
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input className="input" style={{ flex: 1, height: 30, fontSize: 12 }} placeholder="不上传原因" value={newNiReason} onChange={(e) => setNewNiReason(e.target.value)} />
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void addNoInsurItem(newNiCode, newNiName, newNiReason)}>
                  新增
                </button>
              </div>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: "10px 18px" }}>
              <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                <thead>
                  <tr>
                    <th>编码</th>
                    <th>名称 / 原因</th>
                    <th style={{ textAlign: "right" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {noInsurItems.map((ni) => (
                    <tr key={ni.id}>
                      <td style={{ fontFamily: "ui-monospace, monospace" }}>{ni.item_code}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{ni.item_name || "—"}</div>
                        <div style={{ fontSize: 11, color: "#64748B" }}>{ni.reason || ""}</div>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button type="button" className="btn btn-sm" style={{ color: "#DC2626", borderColor: "#FECACA", fontSize: 11 }} onClick={() => void removeNoInsurItem(ni.id)}>
                          移除
                        </button>
                      </td>
                    </tr>
                  ))}
                  {noInsurItems.length === 0 && (
                    <tr><td colSpan={3} style={{ textAlign: "center", padding: 24, color: "#64748B" }}>暂无白名单项</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
