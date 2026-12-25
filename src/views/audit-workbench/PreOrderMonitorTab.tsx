import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ChevronDown,
  ChevronRight,
  Clock,
  Database,
  RefreshCw,
  RotateCcw,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import { DeptCodePicker, formatDeptLabel, useOrgDeptOptions } from "../../components/DeptCodePicker";
import { formatLocalDateTime } from "../../lib/datetime";
import { apiFetch, getHostContext } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { PreOrderManualPassResponse, PreOrderReverifyResponse } from "./auditTypes";
import { PreOrderRunDetailDrawer } from "./PreOrderRunDetailDrawer";
import { WorkflowActionModal } from "./WorkflowActionModal";

interface MonitorFinding {
  id: number;
  rule_id: number | null;
  rule_code?: string | null;
  rule_name?: string | null;
  item_code: string | null;
  item_name: string | null;
  severity: string;
  rule_memo: string | null;
  violation_amount: string;
  deduct_amount?: string;
  created_at?: string | null;
  is_written_off?: boolean;
  is_self_pay?: boolean;
  handle_method?: string | null;
  handle_method_label?: string | null;
  handled_at?: string | null;
  handled_by?: string | null;
  writeoff_reason?: string | null;
  verify_result?: string | null;
  last_verified_at?: string | null;
  his_live?: boolean | null;
  manual_pass?: {
    reason?: string | null;
    actor_name?: string | null;
    passed_at?: string | null;
    grant_clearance?: boolean;
    mark_self_pay?: boolean;
    reverted_from_self_pay?: boolean;
  } | null;
  his_popup_confirm?: {
    busi_no?: string | null;
    actor_id?: string | null;
    actor_name?: string | null;
    self_pay?: boolean;
    reason?: string | null;
    confirmed_at?: string | null;
  } | null;
  interception_reason?: string | null;
}

interface MonitorRun {
  id: number;
  busi_no?: string | null;
  created_at: string | null;
  encounter_id: number;
  encounter_status: string | null;
  visit_no: string;
  visit_type: string | null;
  dept_code: string | null;
  dept_name: string | null;
  patient_name_masked: string | null;
  decision: string;
  rule_hit_count: number;
  latency_ms: number;
  open_finding_count?: number;
  written_off_count?: number;
  handle_status?: "none" | "open" | "partial" | "his_reverified_pass" | "manual_passed" | "handled" | string;
  findings: MonitorFinding[];
}

const AUDITOR_ROLE_SET = new Set([
  "auditor",
  "insur_auditor",
  "insur_admin",
  "sys_admin",
  "admin",
  "super_admin",
  "director",
  "operator",
  "system",
]);

const HANDLE_STATUS_META: Record<string, { label: string; cls: string }> = {
  open: { label: "待处理", cls: "pill-amber" },
  partial: { label: "部分已处理", cls: "pill-blue" },
  his_reverified_pass: { label: "HIS重验通过", cls: "pill-green" },
  manual_passed: { label: "登记通过", cls: "pill-green" },
  manual_self_pay: { label: "登记·转自费", cls: "pill-purple" },
  handled: { label: "已处理", cls: "pill-green" },
  none: { label: "无拦截", cls: "pill" },
};

interface PreOrderMonitorResp {
  hours: number;
  policy: {
    shadow_only_pass: boolean;
    cold_fetch_budget_ms: number;
    enable_his_cold_fetch: boolean;
    enable_pre_order_clearances: boolean;
    dept_overrides: Array<{
      dept_code: string;
      shadow_only_pass: boolean | null;
      self_pay_patient_mode?: string | null;
    }>;
  };
  realtime: {
    total_requests: number;
    stage_samples: number;
    decisions: Record<string, number>;
    avg_latency_ms: number;
    p50_ms: number;
    p95_ms: number;
    p99_ms: number;
    stage_avg_ms: Record<string, number>;
    cache_hits: Record<string, number>;
    cache_hit_rates_pct: Record<string, number>;
    degraded_count: number;
    degraded_rate_pct: number;
    shadow_hits: number;
    sink_depth: number;
    sink_dropped_total: number;
    his_circuits: Record<string, number>;
  };
  pipeline_health?: {
    worker_ai_alive: boolean;
    worker_ai_last_seen: string | null;
    worker_ai_managed: boolean;
    redis_queue_ok: boolean;
    queue_pre_order_log_depth: number;
    sink_pending_local: number;
    his_calls_in_window: number;
    last_his_call_at: string | null;
    last_his_client_ip: string | null;
    last_his_path: string | null;
    last_his_http_status: number | null;
    latest_persisted_run_at: string | null;
    warnings: string[];
  };
  persisted_summary: {
    total_runs: number;
    hit_runs: number;
    hit_rate_pct: number;
    decisions: Record<string, number>;
    avg_latency_ms: number;
    max_latency_ms: number;
    top_rules: Array<{
      rule_id: number | null;
      rule_code: string;
      rule_name: string;
      hit_count: number;
      total_amount: string;
    }>;
    top_depts: Array<{
      dept_code: string;
      dept_name: string;
      run_count: number;
      hit_count: number;
    }>;
  };
  recent_runs: MonitorRun[];
}

const DECISION_META: Record<string, { label: string; cls: string }> = {
  block: { label: "硬阻断", cls: "pill-red" },
  self_pay: { label: "转自费", cls: "pill-amber" },
  confirm: { label: "医生确认", cls: "pill-amber" },
  warn: { label: "软预警", cls: "pill-blue" },
  pass: { label: "放行", cls: "pill-green" },
};

const STAGE_META: Array<{ key: string; label: string; color: string }> = [
  { key: "cache", label: "Stage 1 · 缓存读取 (db6)", color: "#0284C7" },
  { key: "cold_fetch", label: "Stage 2 · HIS 预算冷拉", color: "#D97706" },
  { key: "indicator", label: "Stage 4 · 快指标解析", color: "#7C3AED" },
  { key: "eval", label: "Stage 5 · L1 引擎求值", color: "#059669" },
  { key: "sink", label: "Stage 6 · 异步队列入队", color: "#475569" },
];

const fmtTs = (raw?: string | null): string => formatLocalDateTime(raw);

export const PreOrderMonitorTab: React.FC<{
  onNavigate: (target: NavTarget) => void;
}> = ({ onNavigate }) => {
  const auth = useAuth();
  const effectiveRoles = useMemo(() => {
    const raw = auth.user
      ? [...(auth.user.roles || []), auth.user.primary_role]
      : [getHostContext().actorRole || "operator"];
    return Array.from(new Set(raw.map((r) => (r || "").trim().toLowerCase()).filter(Boolean)));
  }, [auth.user]);
  const isAuditor = useMemo(
    () =>
      effectiveRoles.some((r) => AUDITOR_ROLE_SET.has(r)) ||
      auth.hasAnyPerm("audit:appeal:approve", "audit:special:manage"),
    [effectiveRoles, auth]
  );

  const { byCodeMap: deptByCode } = useOrgDeptOptions();
  const [hours, setHours] = useState<number>(24);
  const [decision, setDecision] = useState<string>("all");
  const [handleStatus, setHandleStatus] = useState<"all" | "open" | "handled">("all");
  const [deptCode, setDeptCode] = useState<string>("");
  const [keyword, setKeyword] = useState<string>("");
  const [appliedKw, setAppliedKw] = useState<string>("");
  const [rankTab, setRankTab] = useState<"rules" | "depts">("rules");
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [data, setData] = useState<PreOrderMonitorResp | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [startingWorker, setStartingWorker] = useState<boolean>(false);
  const [busyKey, setBusyKey] = useState<string>("");
  const [toast, setToast] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [detailTarget, setDetailTarget] = useState<{ runId: number; findingId?: number } | null>(null);
  const [detailRefreshKey, setDetailRefreshKey] = useState<number>(0);

  // Manual pass modal state
  const [passModal, setPassModal] = useState<{
    encounterId: number;
    auditRunId?: number;
    findingIds?: number[];
    label: string;
    itemCount: number;
  } | null>(null);
  const [passReason, setPassReason] = useState<string>("");
  const [passMarkSelfPay, setPassMarkSelfPay] = useState<boolean>(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams();
      qs.set("hours", String(hours));
      qs.set("limit", "50");
      if (decision && decision !== "all") qs.set("decision", decision);
      if (handleStatus && handleStatus !== "all") qs.set("handle_status", handleStatus);
      if (deptCode.trim()) qs.set("dept_code", deptCode.trim());
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());
      const res = await apiFetch<PreOrderMonitorResp>(`/api/v1/audit/pre-order/monitor?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载事前拦截监控数据失败");
    } finally {
      setLoading(false);
    }
  }, [hours, decision, handleStatus, deptCode, appliedKw]);

  const handleReverify = async (opts: {
    encounterId: number;
    auditRunId?: number;
    findingIds?: number[];
    key: string;
  }) => {
    setBusyKey(opts.key);
    setErr("");
    setToast("");
    try {
      const res = await apiFetch<PreOrderReverifyResponse>(
        `/api/v1/audit/encounters/${opts.encounterId}/pre-order/reverify`,
        {
          method: "POST",
          body: JSON.stringify({
            finding_ids: opts.findingIds || null,
            audit_run_id: opts.findingIds ? null : opts.auditRunId || null,
          }),
        }
      );
      const fs = res.his_fetch_summary || {};
      const fetchHint = res.his_live
        ? `HIS实时抓取：诊断${fs.diag_count ?? 0}条 / 病历${fs.emr_doc_count ?? 0}份 / 费用${fs.charge_count ?? 0}笔`
        : "HIS未连接，已使用本地数据校验";
      const msg = `${res.message} · ${fetchHint}`;
      if (res.outcome === "still_violating") setErr(msg);
      else setToast(msg);
      await loadData();
      setDetailRefreshKey((k) => k + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "从 HIS 抓取重新校验失败");
    } finally {
      setBusyKey("");
    }
  };

  const openManualPass = (opts: {
    encounterId: number;
    auditRunId?: number;
    findingIds?: number[];
    label: string;
    itemCount: number;
  }) => {
    setPassReason("");
    setPassMarkSelfPay(false);
    setPassModal(opts);
  };

  const submitManualPass = async () => {
    if (!passModal) return;
    setBusyKey("manual_pass");
    setErr("");
    setToast("");
    try {
      const res = await apiFetch<PreOrderManualPassResponse>(
        `/api/v1/audit/encounters/${passModal.encounterId}/pre-order/manual-pass`,
        {
          method: "POST",
          body: JSON.stringify({
            finding_ids: passModal.findingIds || null,
            audit_run_id: passModal.findingIds ? null : passModal.auditRunId || null,
            reason: passReason.trim() || null,
            mark_self_pay: passMarkSelfPay,
          }),
        }
      );
      setPassModal(null);
      setToast(res.message);
      await loadData();
      setDetailRefreshKey((k) => k + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "登记通过失败");
    } finally {
      setBusyKey("");
    }
  };

  const handleRevokePass = async (encounterId: number, findingId: number, key: string) => {
    setBusyKey(key);
    setErr("");
    setToast("");
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/v1/audit/encounters/${encounterId}/pre-order/revoke-pass`,
        {
          method: "POST",
          body: JSON.stringify({
            finding_ids: [findingId],
            reason: "事前监控台撤消登记通过",
          }),
        }
      );
      setToast(res.message);
      await loadData();
      setDetailRefreshKey((k) => k + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "撤消登记通过失败");
    } finally {
      setBusyKey("");
    }
  };

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const toggleExpand = (id: number) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleStartWorkerAi = async () => {
    setStartingWorker(true);
    setErr("");
    try {
      await apiFetch("/api/v1/patrol/workers/worker_ai/start", { method: "POST" });
      await new Promise((r) => setTimeout(r, 800));
      await loadData();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "启动 worker_ai 失败");
    } finally {
      setStartingWorker(false);
    }
  };

  const pol = data?.policy;
  const rt = data?.realtime;
  const ph = data?.pipeline_health;
  const ps = data?.persisted_summary;
  const stageMax = Math.max(
    1,
    ...STAGE_META.map((s) => Number(rt?.stage_avg_ms?.[s.key] || 0))
  );
  const openCircuits = Object.entries(rt?.his_circuits || {}).filter(([, st]) => st !== 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "12px 0" }}>
      {/* Top Control Bar */}
      <div
        className="card"
        style={{
          padding: "12px 16px",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Activity size={17} color="#2563EB" />
            <strong style={{ fontSize: 15 }}>事前开单实时拦截监控</strong>
            {pol && (
              <>
                <span className={`pill ${pol.shadow_only_pass ? "pill-amber" : "pill-green"}`} style={{ fontSize: 11 }}>
                  {pol.shadow_only_pass ? "全局观察模式（影子放行）" : "全局正式拦截模式"}
                </span>
                <span className="pill" style={{ fontSize: 11, background: "#F1F5F9", color: "#334155" }}>
                  冷拉预算 {pol.cold_fetch_budget_ms} ms
                </span>
                {pol.dept_overrides.length > 0 && (
                  <span className="pill pill-blue" style={{ fontSize: 11 }}>
                    含 {pol.dept_overrides.length} 个科室灰度覆盖
                  </span>
                )}
              </>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate({ tab: "audit", subTab: "settings" })}
            >
              <Settings2 size={13} /> 策略设置
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={loading}
              onClick={() => void loadData()}
            >
              <RefreshCw size={13} /> {loading ? "刷新中..." : "刷新"}
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div className="rs-seg-group" style={{ display: "inline-flex", gap: 4 }}>
            {(
              [
                [1, "近 1 小时"],
                [24, "近 24 小时"],
                [168, "近 7 天"],
              ] as const
            ).map(([h, label]) => (
              <button
                key={h}
                type="button"
                className={`rs-seg-btn ${hours === h ? "active" : ""}`}
                onClick={() => setHours(h)}
              >
                {label}
              </button>
            ))}
          </div>

          <DeptCodePicker
            value={deptCode}
            onChange={setDeptCode}
            placeholder="全部科室"
            allowClear
            clearLabel="全部科室"
            width={195}
          />

          <select
            className="select"
            style={{ width: 135, height: 30, fontSize: 12 }}
            value={decision}
            onChange={(e) => setDecision(e.target.value)}
          >
            <option value="all">全部决策</option>
            <option value="block">硬阻断</option>
            <option value="self_pay">转自费</option>
            <option value="confirm">医生确认</option>
            <option value="warn">软预警</option>
            <option value="pass">放行</option>
          </select>

          <select
            className="select"
            style={{ width: 120, height: 30, fontSize: 12 }}
            value={handleStatus}
            onChange={(e) => setHandleStatus(e.target.value as "all" | "open" | "handled")}
          >
            <option value="all">全部状态</option>
            <option value="open">待处理</option>
            <option value="handled">已处理</option>
          </select>

          <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input
              className="input"
              style={{ width: 185, height: 30, fontSize: 12 }}
              placeholder="搜索就诊号 / 科室..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setAppliedKw(keyword);
              }}
            />
            <button type="button" className="btn btn-sm" onClick={() => setAppliedKw(keyword)}>
              <Search size={12} /> 查询
            </button>
          </div>
        </div>
      </div>

      {toast && (
        <div
          className="card"
          style={{
            padding: "8px 12px",
            background: "#ECFDF5",
            borderColor: "#A7F3D0",
            color: "#065F46",
            fontSize: 12.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")} style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}>✕</button>
        </div>
      )}

      {err && (
        <div
          className="card"
          style={{
            padding: "8px 12px",
            background: "#FEF2F2",
            borderColor: "#FECACA",
            color: "#991B1B",
            fontSize: 12.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{err}</span>
          <button type="button" onClick={() => setErr("")} style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}>✕</button>
        </div>
      )}

      {ph && !ph.worker_ai_alive && (
        <div
          className="card"
          style={{
            padding: "10px 14px",
            background: "#FEF2F2",
            borderColor: "#FCA5A5",
            color: "#991B1B",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span>
            <strong>异步落库消费进程 (worker_ai) 当前离线</strong>
            ：Redis db7 队列 <code>vigil:queue:pre_order_log</code>（当前积压 {ph.queue_pre_order_log_depth} 条）无法自动写入数据库，事前异常记录将不会出现在监控列表中。
          </span>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={startingWorker}
            onClick={() => void handleStartWorkerAi()}
          >
            {startingWorker ? "启动中..." : "一键启动 worker_ai"}
          </button>
        </div>
      )}

      {ph && ph.worker_ai_alive && ph.queue_pre_order_log_depth > 0 && (
        <div
          className="card"
          style={{
            padding: "9px 14px",
            background: "#FFFBEB",
            borderColor: "#FCD34D",
            color: "#92400E",
            fontSize: 12.5,
          }}
        >
          当前 <code>vigil:queue:pre_order_log</code> 有 <strong>{ph.queue_pre_order_log_depth}</strong> 条事前日志等待 <code>worker_ai</code> 消费落库（每 5 秒批处理一次），请稍后刷新。
        </div>
      )}

      {ph && ph.his_calls_in_window === 0 && (ps?.total_runs ?? 0) === 0 && (
        <div
          className="card"
          style={{
            padding: "10px 14px",
            background: "#EFF6FF",
            borderColor: "#BFDBFE",
            color: "#1E40AF",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <span>
            <strong>近 {hours} 小时未收到任何 HIS / 事前校验接口请求</strong>
            {ph.last_his_call_at
              ? `（最近一次调用：${fmtTs(ph.last_his_call_at)}${ph.last_his_client_ip ? `，来源 ${ph.last_his_client_ip}` : ""}）`
              : "（历史日志中尚无任何外部 HIS 接口调用记录）"}
            。请确认 HIS 回调地址已指向 <code>POST /api/auth/api/FeeHisInterface/HISPost</code> 且 8090 端口防火墙已放行。
            {ph.latest_persisted_run_at ? ` 最近一条落库记录时间：${fmtTs(ph.latest_persisted_run_at)}。` : ""}
          </span>
          {ph.latest_persisted_run_at && hours < 168 && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setHours(168)}
            >
              查看近 7 天历史记录
            </button>
          )}
        </div>
      )}

      {/* KPI Row */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))", gap: 12 }}>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
            <Zap size={13} color="#2563EB" /> 事前审核总量
          </div>
          <div style={{ marginTop: 6, fontSize: 22, fontWeight: 800, color: "#0F172A" }} className="tabular">
            {ps?.total_runs ?? 0}
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: "#64748B" }}>
            进程实时累计：{rt?.total_requests ?? 0} 次
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
            <ShieldAlert size={13} color="#DC2626" /> 拦截/预警命中率
          </div>
          <div style={{ marginTop: 6, fontSize: 22, fontWeight: 800, color: (ps?.hit_rate_pct ?? 0) > 0 ? "#DC2626" : "#0F172A" }} className="tabular">
            {ps?.hit_rate_pct ?? 0}%
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: "#64748B" }}>
            阻断 {ps?.decisions?.block ?? 0} · 自费 {ps?.decisions?.self_pay ?? 0} · 预警 {ps?.decisions?.warn ?? 0}
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
            <Clock size={13} color="#0284C7" /> 实时耗时分布
          </div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 800, color: "#0F172A" }} className="tabular">
            P95 {rt?.p95_ms ?? 0} / P99 {rt?.p99_ms ?? 0} <span style={{ fontSize: 11, fontWeight: 500 }}>ms</span>
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: "#64748B" }}>
            P50 {rt?.p50_ms ?? 0}ms · 均值 {rt?.avg_latency_ms ?? 0}ms（落库均值 {ps?.avg_latency_ms ?? 0}ms）
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
            <ShieldCheck size={13} color="#D97706" /> 影子命中与降级
          </div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 800, color: "#0F172A" }} className="tabular">
            影子 {rt?.shadow_hits ?? 0} · 降级 {rt?.degraded_count ?? 0}
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: "#64748B" }}>
            冷拉预算降级率：{rt?.degraded_rate_pct ?? 0}%
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 5 }}>
            <Database size={13} color="#059669" /> Redis db6 缓存命中
          </div>
          <div style={{ marginTop: 6, fontSize: 14, fontWeight: 700, color: "#0F172A" }} className="tabular">
            诊断 {rt?.cache_hit_rates_pct?.diag ?? 0}% · 费用 {rt?.cache_hit_rates_pct?.charges ?? 0}%
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: "#64748B" }}>
            EMR 命中：{rt?.cache_hit_rates_pct?.emr ?? 0}%（样本 {rt?.stage_samples ?? 0}）
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span>异步落库与熔断状态</span>
            {ph && (
              <span className={`pill ${ph.worker_ai_alive ? "pill-green" : "pill-red"}`} style={{ fontSize: 10 }}>
                {ph.worker_ai_alive ? "worker_ai 在线" : "worker_ai 离线"}
              </span>
            )}
          </div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 800, color: openCircuits.length > 0 ? "#DC2626" : "#059669" }}>
            {openCircuits.length > 0 ? `${openCircuits.length} 个源熔断` : "HIS 链路正常"}
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: "#64748B" }}>
            db7 队列：{ph?.queue_pre_order_log_depth ?? 0} · 缓冲：{rt?.sink_depth ?? 0} · 丢弃：{rt?.sink_dropped_total ?? 0}
          </div>
        </div>
      </div>

      {/* Mid Two-Column Breakdown */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 14 }}>
        {/* Left: Stage Latency Breakdown */}
        <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 13.5 }}>5 阶段均耗时拆解（进程实时样本）</strong>
            <span style={{ fontSize: 11, color: "#64748B" }}>单位：ms</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {STAGE_META.map((st) => {
              const val = Number(rt?.stage_avg_ms?.[st.key] || 0);
              const pct = Math.min(100, (val / stageMax) * 100);
              return (
                <div key={st.key} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span style={{ color: "#334155" }}>{st.label}</span>
                    <strong className="tabular" style={{ color: "#0F172A" }}>{val.toFixed(1)} ms</strong>
                  </div>
                  <div style={{ height: 7, background: "#F1F5F9", borderRadius: 999, overflow: "hidden" }}>
                    <div
                      style={{
                        width: `${val > 0 ? Math.max(4, pct) : 0}%`,
                        height: "100%",
                        background: st.color,
                        borderRadius: 999,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
          {(rt?.stage_samples ?? 0) === 0 && (
            <div style={{ fontSize: 11.5, color: "#94A3B8", paddingTop: 4 }}>
              当前 API 进程尚未收到事前开单请求，发起开单后将实时统计各阶段耗时。
            </div>
          )}
        </div>

        {/* Right: Top Rules / Top Depts */}
        <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 13.5 }}>高发触发排行（近 {hours}h 落库数据）</strong>
            <div className="rs-seg-group" style={{ display: "inline-flex", gap: 3 }}>
              <button
                type="button"
                className={`rs-seg-btn ${rankTab === "rules" ? "active" : ""}`}
                onClick={() => setRankTab("rules")}
              >
                高发规则
              </button>
              <button
                type="button"
                className={`rs-seg-btn ${rankTab === "depts" ? "active" : ""}`}
                onClick={() => setRankTab("depts")}
              >
                高发科室
              </button>
            </div>
          </div>

          {rankTab === "rules" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {(ps?.top_rules || []).map((r, idx) => (
                <div
                  key={`${r.rule_id ?? r.rule_code}-${idx}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "#F8FAFC",
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    <span style={{ color: "#94A3B8", marginRight: 6 }}>#{idx + 1}</span>
                    <strong style={{ color: "#0F172A" }}>{r.rule_name}</strong>
                    <span style={{ marginLeft: 6, fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                      {r.rule_code}
                    </span>
                  </div>
                  <div style={{ flexShrink: 0, display: "flex", gap: 8, alignItems: "center" }} className="tabular">
                    <span className="pill pill-red" style={{ fontSize: 10.5 }}>{r.hit_count} 次</span>
                    <span style={{ fontSize: 11, color: "#64748B" }}>¥{r.total_amount}</span>
                  </div>
                </div>
              ))}
              {(ps?.top_rules || []).length === 0 && (
                <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "#94A3B8" }}>
                  当前时间窗内暂无事前规则命中记录
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {(ps?.top_depts || []).map((d, idx) => (
                <div
                  key={`${d.dept_code}-${idx}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "#F8FAFC",
                    fontSize: 12,
                  }}
                >
                  <div>
                    <span style={{ color: "#94A3B8", marginRight: 6 }}>#{idx + 1}</span>
                    <strong style={{ color: "#0F172A" }}>{formatDeptLabel(d.dept_code, deptByCode)}</strong>
                  </div>
                  <div style={{ flexShrink: 0, display: "flex", gap: 8, alignItems: "center" }} className="tabular">
                    <span style={{ fontSize: 11, color: "#64748B" }}>校验 {d.run_count} 次</span>
                    <span className="pill pill-amber" style={{ fontSize: 10.5 }}>命中 {d.hit_count}</span>
                  </div>
                </div>
              ))}
              {(ps?.top_depts || []).length === 0 && (
                <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "#94A3B8" }}>
                  当前时间窗内暂无科室事前校验记录
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Recent Runs Table */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div
          style={{
            padding: "10px 14px",
            borderBottom: "1px solid #E6EAF2",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <strong style={{ fontSize: 13.5 }}>近期事前开单拦截明细</strong>
          <span style={{ fontSize: 11.5, color: "#64748B" }}>
            共 {(data?.recent_runs || []).length} 条记录
          </span>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="table" style={{ width: "100%", fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ width: 32 }} />
                <th style={{ width: 148 }}>校验时间</th>
                <th style={{ width: 135 }}>就诊号</th>
                <th style={{ width: 145 }}>科室</th>
                <th style={{ width: 88 }}>决策</th>
                <th style={{ width: 96 }}>处理状态</th>
                <th style={{ width: 78 }}>耗时</th>
                <th style={{ width: 68 }}>命中数</th>
                <th>违规摘要</th>
                <th style={{ width: 296, textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {(data?.recent_runs || []).map((run) => {
                const dm = DECISION_META[run.decision] || { label: run.decision, cls: "pill-blue" };
                const hsKey = run.handle_status || (run.findings.length === 0 ? "none" : "open");
                const hm = HANDLE_STATUS_META[hsKey] || HANDLE_STATUS_META.open;
                const openCount = run.open_finding_count ?? run.findings.filter((x) => !x.is_written_off).length;
                const isExp = expandedIds.has(run.id);
                const firstMemo = run.findings?.[0]?.rule_memo || "—";
                const isRealInpatient = run.encounter_status && run.encounter_status !== "pre_order_only";
                return (
                  <React.Fragment key={run.id}>
                    <tr>
                      <td style={{ textAlign: "center" }}>
                        {run.findings.length > 0 && (
                          <button
                            type="button"
                            onClick={() => toggleExpand(run.id)}
                            style={{ border: 0, background: "transparent", cursor: "pointer", padding: 2, color: "#64748B" }}
                          >
                            {isExp ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                          </button>
                        )}
                      </td>
                      <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#64748B" }}>
                        {fmtTs(run.created_at)}
                      </td>
                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>
                        {run.visit_no}
                      </td>
                      <td>{run.dept_code ? formatDeptLabel(run.dept_code, deptByCode) : "—"}</td>
                      <td>
                        <span className={`pill ${dm.cls}`} style={{ fontSize: 10.5 }}>{dm.label}</span>
                      </td>
                      <td>
                        <span className={`pill ${hm.cls}`} style={{ fontSize: 10.5 }}>{hm.label}</span>
                      </td>
                      <td className="tabular">{run.latency_ms} ms</td>
                      <td className="tabular">{run.rule_hit_count}</td>
                      <td
                        style={{ color: "#334155", maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", cursor: "pointer" }}
                        title={firstMemo !== "—" ? `${firstMemo}（点击查看完整明细）` : "点击查看批次明细"}
                        onClick={() => setDetailTarget({ runId: run.id })}
                      >
                        <span style={{ color: firstMemo !== "—" ? "#1E293B" : "#94A3B8" }}>{firstMemo}</span>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: 4, alignItems: "center", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: "2px 7px", fontSize: 11, color: "#1D4ED8", borderColor: "#BFDBFE", background: "#EFF6FF" }}
                            onClick={() => setDetailTarget({ runId: run.id })}
                          >
                            查看明细
                          </button>
                          {openCount > 0 && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: "2px 7px", fontSize: 11 }}
                                disabled={Boolean(busyKey)}
                                title="从 HIS 抓取最新数据并重新校验本批次未处理记录"
                                onClick={() =>
                                  void handleReverify({
                                    encounterId: run.encounter_id,
                                    auditRunId: run.id,
                                    key: `run_re:${run.id}`,
                                  })
                                }
                              >
                                {busyKey === `run_re:${run.id}` ? "重验中..." : "HIS重验"}
                              </button>
                              {isAuditor && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: "2px 7px", fontSize: 11, color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                                  disabled={Boolean(busyKey)}
                                  title="登记通过本批次未处理拦截（可标记为转自费）"
                                  onClick={() =>
                                    openManualPass({
                                      encounterId: run.encounter_id,
                                      auditRunId: run.id,
                                      label: `${run.visit_no}（批次 #${run.id}）`,
                                      itemCount: openCount,
                                    })
                                  }
                                >
                                  登记通过
                                </button>
                              )}
                            </>
                          )}
                          {isRealInpatient ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ padding: "2px 7px", fontSize: 11 }}
                              onClick={() => onNavigate({ tab: "audit", subTab: "workbench", entityId: run.encounter_id, scene: "pre_order" })}
                            >
                              打开病案
                            </button>
                          ) : openCount === 0 ? (
                            <span style={{ fontSize: 11, color: "#94A3B8" }}>仅开单记录</span>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                    {isExp && run.findings.length > 0 && (
                      <tr style={{ background: "#F8FAFC" }}>
                        <td colSpan={10} style={{ padding: "8px 18px 10px 44px" }}>
                          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                            {run.findings.map((f) => {
                              const sm = DECISION_META[f.severity] || { label: f.severity, cls: "pill-blue" };
                              const isWo = Boolean(f.is_written_off);
                              const fStatusLabel = isWo
                                ? f.handle_method_label
                                  ? f.handle_method_label
                                  : f.writeoff_reason === "pre_order_his_reverify_passed"
                                    ? "HIS重验通过"
                                    : f.writeoff_reason === "pre_order_manual_pass"
                                      ? "登记通过"
                                      : f.writeoff_reason === "pre_order_manual_self_pay"
                                        ? "登记·转自费"
                                        : "已核销"
                                : "待处理";
                              return (
                                <div
                                  key={f.id}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: 10,
                                    fontSize: 11.5,
                                    padding: "5px 9px",
                                    background: "#FFFFFF",
                                    border: "1px solid #E2E8F0",
                                    borderRadius: 5,
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0, flex: 1 }}>
                                    <span className={`pill ${sm.cls}`} style={{ fontSize: 10 }}>{sm.label}</span>
                                    <span className={`pill ${isWo ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10 }}>
                                      {fStatusLabel}
                                    </span>
                                    <strong style={{ flexShrink: 0 }}>{f.item_name || f.item_code || "整案"}</strong>
                                    {(f.rule_code || f.rule_name) && (
                                      <span style={{ fontSize: 11, color: "#2563EB", flexShrink: 0 }}>
                                        {f.rule_code ? `[${f.rule_code}]` : ""}
                                        {f.rule_name ? ` ${f.rule_name}` : ""}
                                      </span>
                                    )}
                                    <span
                                      style={{ color: "#475569", whiteSpace: "normal", wordBreak: "break-word" }}
                                      title={f.interception_reason || f.rule_memo || undefined}
                                    >
                                      {f.interception_reason || f.rule_memo || "—"}
                                    </span>
                                    {f.his_popup_confirm && (
                                      <span
                                        className={`pill ${f.his_popup_confirm.self_pay ? "pill-purple" : "pill-green"}`}
                                        style={{ fontSize: 10 }}
                                      >
                                        {f.his_popup_confirm.self_pay ? "弹窗确认·转自费" : "弹窗已确认"}
                                      </span>
                                    )}
                                    {f.manual_pass?.reverted_from_self_pay && isWo && (
                                      <span className="pill pill-blue" style={{ fontSize: 10 }}>
                                        已由自费转回医保
                                      </span>
                                    )}
                                    {f.manual_pass?.reason &&
                                      isWo &&
                                      (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay") && (
                                        <span style={{ fontSize: 11, color: f.writeoff_reason === "pre_order_manual_self_pay" ? "#B45309" : "#047857" }}>
                                          [理由：{f.manual_pass.reason}]
                                        </span>
                                      )}
                                    {f.last_verified_at && (
                                      <span style={{ fontSize: 11, color: "#64748B" }}>
                                        [重验：{fmtTs(f.last_verified_at)}{f.his_live === false ? "·本地" : ""}]
                                      </span>
                                    )}
                                  </div>
                                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                                    <span
                                      className="tabular"
                                      style={{
                                        color: isWo ? "#94A3B8" : "#DC2626",
                                        fontWeight: 600,
                                        textDecoration: isWo ? "line-through" : "none",
                                      }}
                                    >
                                      ¥{f.violation_amount}
                                    </span>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      style={{ padding: "1px 6px", fontSize: 10.5, color: "#1D4ED8", borderColor: "#BFDBFE", background: "#EFF6FF" }}
                                      onClick={() => setDetailTarget({ runId: run.id, findingId: f.id })}
                                    >
                                      明细
                                    </button>
                                    {!isWo && (
                                      <>
                                        <button
                                          type="button"
                                          className="btn btn-sm"
                                          style={{ padding: "1px 6px", fontSize: 10.5 }}
                                          disabled={Boolean(busyKey)}
                                          onClick={() =>
                                            void handleReverify({
                                              encounterId: run.encounter_id,
                                              findingIds: [f.id],
                                              key: `f_re:${f.id}`,
                                            })
                                          }
                                        >
                                          {busyKey === `f_re:${f.id}` ? "重验中..." : "HIS重验"}
                                        </button>
                                        {isAuditor && (
                                          <button
                                            type="button"
                                            className="btn btn-sm"
                                            style={{ padding: "1px 6px", fontSize: 10.5, color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                                            disabled={Boolean(busyKey)}
                                            onClick={() =>
                                              openManualPass({
                                                encounterId: run.encounter_id,
                                                findingIds: [f.id],
                                                label: f.item_name || f.item_code || `拦截明细 #${f.id}`,
                                                itemCount: 1,
                                              })
                                            }
                                          >
                                            登记通过
                                          </button>
                                        )}
                                      </>
                                    )}
                                    {isWo &&
                                      (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay") &&
                                      isAuditor && (
                                      <button
                                        type="button"
                                        className="btn btn-sm"
                                        style={{ padding: "1px 6px", fontSize: 10.5 }}
                                        disabled={Boolean(busyKey)}
                                        onClick={() => void handleRevokePass(run.encounter_id, f.id, `f_rev:${f.id}`)}
                                      >
                                        <RotateCcw size={10} /> 撤消通过
                                      </button>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
              {(data?.recent_runs || []).length === 0 && (
                <tr>
                  <td colSpan={10} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>
                    {loading ? "正在加载事前拦截记录..." : "当前筛选条件下暂无事前开单记录"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <WorkflowActionModal
        open={Boolean(passModal)}
        mode="pre_order_manual_pass"
        targetLabel={passModal?.label || ""}
        itemCount={passModal?.itemCount || 0}
        reason={passReason}
        onReasonChange={setPassReason}
        dischargeAt=""
        onDischargeAtChange={() => {}}
        markSelfPay={passMarkSelfPay}
        onMarkSelfPayChange={setPassMarkSelfPay}
        onClose={() => setPassModal(null)}
        onConfirm={() => void submitManualPass()}
        busy={busyKey === "manual_pass"}
      />

      <PreOrderRunDetailDrawer
        open={Boolean(detailTarget)}
        runId={detailTarget?.runId ?? null}
        initialFindingId={detailTarget?.findingId ?? null}
        refreshKey={detailRefreshKey}
        isAuditor={isAuditor}
        busyKey={busyKey}
        onClose={() => setDetailTarget(null)}
        onReverify={(opts) => void handleReverify(opts)}
        onManualPass={(opts) => openManualPass(opts)}
        onRevokePass={(encId, fid, key) => void handleRevokePass(encId, fid, key)}
        onOpenWorkbench={(encId) => {
          setDetailTarget(null);
          onNavigate({ tab: "audit", subTab: "workbench", entityId: encId, scene: "pre_order" });
        }}
        onOpenWiki={(pageId) => {
          setDetailTarget(null);
          onNavigate({ tab: "wiki", subTab: "pages", entityId: pageId });
        }}
      />
    </div>
  );
};
