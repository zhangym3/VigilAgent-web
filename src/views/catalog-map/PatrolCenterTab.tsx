import React, { useCallback, useEffect, useRef, useState } from "react";
import { copyToClipboard } from "../../lib/clipboard";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Database,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Square,
  Terminal,
  Trash2,
} from "lucide-react";
import { DeptCodePicker, formatDeptLabel, useOrgDeptOptions } from "../../components/DeptCodePicker";
import { PaginationBar } from "../../components/PaginationBar";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime, formatLocalTime } from "../../lib/datetime";

interface PatrolConfig {
  enabled: boolean;
  patrol_mode: "dry_run" | "dept_whitelist" | "full";
  dept_whitelist: string[];
  incremental_cron: string;
  night_incremental_cron: string;
  overnight_full_cron: string;
  retry_cron: string;
  retry_interval_sec: number;
  max_concurrency: number;
  per_encounter_timeout_sec: number;
  max_retries: number;
  watermark_overlap_sec: number;
  quota_release_mode: "disabled" | "advisory" | "auto_apply";
  auto_2302_on_refund: boolean;
  enqueue_unknown_emr: boolean;
  catalog_sync_interval_sec: number;
  partitions_interval_sec: number;
  writeback_retry_interval_sec: number;
  persist_esb_audit: boolean;
  void_record_statuses?: string[];
  include_voided_in_incremental?: boolean;
}

interface WorkerHeartbeat {
  alive: boolean;
  last_seen?: string | null;
  pid?: number | null;
  managed?: boolean;
  local_running?: boolean;
  started_at?: string | null;
  exit_code?: number | null;
  log_exists?: boolean;
}

interface RuntimeHealth {
  supervisor_enabled?: boolean;
  auto_start_workers?: boolean;
  redis_queue_ok: boolean;
  scheduler: WorkerHeartbeat;
  worker_ai: WorkerHeartbeat;
  queues: {
    pre_order_log: number;
    emr_sync: number;
    emr_extract: number;
  };
  sink_pending_local: number;
  warnings: string[];
}

interface PatrolConfigResp {
  tenant_org_id: string;
  config: PatrolConfig;
  watermarks: {
    charge_ip?: { last_ts?: string; updated_at?: string } | null;
    encounter?: { last_ts?: string; updated_at?: string } | null;
    catalog_item?: { last_ts?: string; last_item_id?: string; updated_at?: string } | null;
  };
  stats: {
    dlq_dead_letter: number;
    dlq_retrying: number;
    pending_writebacks: number;
    pending_2302: number;
    writeoff_his_refund_24h: number;
    quota_release_events_24h: number;
  };
  runtime_health?: RuntimeHealth;
}

interface SqlTraceItem {
  seq?: number;
  ts?: string | null;
  contract?: string;
  ds_code?: string;
  ds_name?: string;
  db_type?: string;
  sql?: string;
  params?: Record<string, unknown>;
  row_count?: number;
  duration_ms?: number;
  status?: "ok" | "cache_hit" | "error" | string;
  error?: string | null;
  cached?: boolean;
}

interface PatrolRunRow {
  id: number;
  event_type: string;
  summary: Record<string, unknown>;
  actor_id?: string | null;
  created_at?: string | null;
}

interface DlqRow {
  visit_no: string;
  encounter_id?: number | null;
  retry_count: number;
  max_retries: number;
  state: "retrying" | "dead_letter" | "dismissed" | string;
  last_error?: string;
  updated_at?: string;
}

interface WriteoffEventRow {
  id: number;
  encounter_id?: number | null;
  finding_id?: number | null;
  event_type: string;
  event_detail: Record<string, unknown>;
  actor_name?: string | null;
  created_at?: string | null;
}

const EVENT_LABEL: Record<string, { label: string; cls: string }> = {
  "writeoff.his_refund": { label: "HIS退费销帐", cls: "pill-green" },
  "writeoff.reaudit_cleared": { label: "重审已消除", cls: "pill-blue" },
  "writeoff.superseded_by_pre_discharge": { label: "预出院覆盖", cls: "pill-blue" },
  "writeoff.quota_release_candidate": { label: "限量释放(待转医保)", cls: "pill-amber" },
  "writeoff.quota_release_restored": { label: "限量释放(已转医保)", cls: "pill-green" },
  "insur.2302_pending": { label: "2302待撤销", cls: "pill-amber" },
  "insur.2302_succeeded": { label: "2302已撤销", cls: "pill-green" },
  "insur.2302_exhausted": { label: "2302补偿耗尽", cls: "pill-red" },
  "patrol.incremental_done": { label: "增量巡检", cls: "pill-blue" },
  "patrol.full_done": { label: "全院兜底", cls: "pill-purple" },
  "patrol.single_done": { label: "单患者巡检", cls: "pill-blue" },
  "patrol.retry_done": { label: "失败队列重试", cls: "pill-amber" },
  "patrol.compensate_2302_done": { label: "2302撤销补偿", cls: "pill-amber" },
  "patrol.retry_writebacks_done": { label: "HIS回写补偿", cls: "pill-amber" },
  "patrol.health_alert": { label: "巡检健康告警", cls: "pill-red" },
  "catalog.sync_done": { label: "目录增量同步", cls: "pill-green" },
};

const fmtTs = (raw?: string | null): string => formatLocalDateTime(raw);

const quotaModeLabel = (mode?: string | null): string => {
  if (mode === "disabled") return "关闭";
  if (mode === "auto_apply") return "自动转回医保";
  return "仅推送提醒";
};

export const PatrolCenterTab: React.FC = () => {
  const [cfgData, setCfgData] = useState<PatrolConfigResp | null>(null);
  const [form, setForm] = useState<PatrolConfig | null>(null);
  const [deptText, setDeptText] = useState("");
  const [newPilotDept, setNewPilotDept] = useState("");
  const [voidStatusText, setVoidStatusText] = useState("");
  const { byCodeMap: deptByCode } = useOrgDeptOptions();
  const [runs, setRuns] = useState<PatrolRunRow[]>([]);
  const [runsTotal, setRunsTotal] = useState(0);
  const [runsPage, setRunsPage] = useState(1);
  const [runsPageSize, setRunsPageSize] = useState(20);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runsRefreshedAt, setRunsRefreshedAt] = useState("");
  const [refreshDoneFlash, setRefreshDoneFlash] = useState(false);
  const [subListLoading, setSubListLoading] = useState(false);
  const flashTimerRef = useRef<number | null>(null);
  const [dlq, setDlq] = useState<DlqRow[]>([]);
  const [writeoffs, setWriteoffs] = useState<WriteoffEventRow[]>([]);
  const [subView, setSubView] = useState<"runs" | "dlq" | "writeoffs">("runs");

  const [singleVisitNo, setSingleVisitNo] = useState("");
  const [triggerDryRun, setTriggerDryRun] = useState(true);
  const [expandedRunId, setExpandedRunId] = useState<number | null>(null);
  const [copiedSqlKey, setCopiedSqlKey] = useState<string | null>(null);
  const [workerBusy, setWorkerBusy] = useState<string | null>(null);
  const [healthRefreshing, setHealthRefreshing] = useState(false);
  const [logModal, setLogModal] = useState<{
    worker: "scheduler" | "worker_ai";
    label: string;
    logPath: string;
    content: string;
    exists: boolean;
    loading: boolean;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");

  const notify = (msg: string, isErr = false) => {
    if (isErr) {
      setErr(msg);
      setToast("");
    } else {
      setToast(msg);
      setErr("");
    }
  };

  const loadMeta = useCallback(async () => {
    try {
      const [c, d, w] = await Promise.all([
        apiFetch<PatrolConfigResp>("/api/v1/patrol/config"),
        apiFetch<{ items: DlqRow[] }>("/api/v1/patrol/dlq?limit=100"),
        apiFetch<{ items: WriteoffEventRow[] }>("/api/v1/patrol/writeoffs?limit=50"),
      ]);
      setCfgData(c);
      setForm(c.config);
      setDeptText((c.config.dept_whitelist || []).join(", "));
      setVoidStatusText((c.config.void_record_statuses || []).join(", "));
      setDlq(d.items || []);
      setWriteoffs(w.items || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载巡检配置失败", true);
    }
  }, []);

  const triggerRefreshFlash = useCallback(() => {
    setRefreshDoneFlash(true);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setRefreshDoneFlash(false);
      flashTimerRef.current = null;
    }, 1500);
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  const loadRuns = useCallback(
    async (targetPage: number, targetPageSize: number, showFeedback = false) => {
      const safePage = Math.max(1, targetPage);
      const safeSize = Math.max(1, targetPageSize);
      const offset = (safePage - 1) * safeSize;
      const t0 = Date.now();
      setRunsLoading(true);
      try {
        const r = await apiFetch<{ total?: number; items: PatrolRunRow[] }>(
          `/api/v1/patrol/runs?limit=${safeSize}&offset=${offset}`,
          { cache: "no-store" }
        );
        const items = r.items || [];
        if (showFeedback) {
          const remain = 220 - (Date.now() - t0);
          if (remain > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, remain));
          }
        }
        setRuns(items);
        setRunsTotal(Number(r.total ?? items.length));
        setRunsRefreshedAt(formatLocalTime(new Date().toISOString()));
        if (showFeedback) {
          triggerRefreshFlash();
        }
      } catch (e) {
        notify(e instanceof Error ? e.message : "加载巡检批次报告失败", true);
      } finally {
        setRunsLoading(false);
      }
    },
    [triggerRefreshFlash]
  );

  const loadSubLists = useCallback(
    async (showFeedback = false) => {
      const t0 = Date.now();
      setSubListLoading(true);
      try {
        const [d, w] = await Promise.all([
          apiFetch<{ items: DlqRow[] }>("/api/v1/patrol/dlq?limit=100", { cache: "no-store" }),
          apiFetch<{ items: WriteoffEventRow[] }>("/api/v1/patrol/writeoffs?limit=50", { cache: "no-store" }),
        ]);
        if (showFeedback) {
          const remain = 220 - (Date.now() - t0);
          if (remain > 0) {
            await new Promise((resolve) => window.setTimeout(resolve, remain));
          }
        }
        setDlq(d.items || []);
        setWriteoffs(w.items || []);
        setRunsRefreshedAt(formatLocalTime(new Date().toISOString()));
        if (showFeedback) {
          triggerRefreshFlash();
        }
      } catch (e) {
        notify(e instanceof Error ? e.message : "刷新列表失败", true);
      } finally {
        setSubListLoading(false);
      }
    },
    [triggerRefreshFlash]
  );

  const loadAll = useCallback(async () => {
    await Promise.all([loadMeta(), loadRuns(runsPage, runsPageSize)]);
  }, [loadMeta, loadRuns, runsPage, runsPageSize]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadRuns(runsPage, runsPageSize);
  }, [loadRuns, runsPage, runsPageSize]);

  const handleSave = async () => {
    if (!form) return;
    setBusy(true);
    try {
      const dept_whitelist = deptText
        .split(/[,，\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const void_record_statuses = voidStatusText
        .split(/[,，\s]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      const res = await apiFetch<{ config: PatrolConfig }>("/api/v1/patrol/config", {
        method: "PUT",
        body: JSON.stringify({ ...form, dept_whitelist, void_record_statuses }),
      });
      setForm(res.config);
      setDeptText((res.config.dept_whitelist || []).join(", "));
      setVoidStatusText((res.config.void_record_statuses || []).join(", "));
      notify("巡检与自动销账设置已保存并立即生效");
      await loadAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存配置失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleTrigger = async (
    mode:
      | "incremental"
      | "full"
      | "retry_failed"
      | "single_encounter"
      | "compensate_2302"
      | "retry_writebacks"
      | "sync_catalog"
  ) => {
    if (mode === "single_encounter" && !singleVisitNo.trim()) {
      notify("请输入要巡检的住院号/就诊号", true);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ mode: string; result: Record<string, unknown> }>(
        "/api/v1/patrol/trigger",
        {
          method: "POST",
          body: JSON.stringify({
            mode,
            visit_no: mode === "single_encounter" ? singleVisitNo.trim() : undefined,
            dry_run: triggerDryRun,
            force: true,
          }),
        }
      );
      notify(`触发「${mode}」完成：${JSON.stringify(res.result).slice(0, 180)}`);
      setExpandedRunId(null);
      if (runsPage !== 1) {
        setRunsPage(1);
        await loadMeta();
      } else {
        await Promise.all([loadMeta(), loadRuns(1, runsPageSize)]);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "触发巡检失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleDlqAction = async (visitNo: string, action: "retry" | "dismiss") => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/patrol/dlq/${encodeURIComponent(visitNo)}/${action}`, {
        method: "POST",
        body: action === "dismiss" ? JSON.stringify({ reason: "运维人工归档" }) : undefined,
      });
      notify(action === "retry" ? `已将 ${visitNo} 重新加入重试队列` : `已忽略 ${visitNo} 的异常记录`);
      await loadAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "操作失败", true);
    } finally {
      setBusy(false);
    }
  };

  const refreshRuntimeHealth = useCallback(async () => {
    setHealthRefreshing(true);
    try {
      const nextRh = await apiFetch<RuntimeHealth>("/api/v1/patrol/runtime-health");
      setCfgData((prev) => (prev ? { ...prev, runtime_health: nextRh } : prev));
    } catch (e) {
      notify(e instanceof Error ? e.message : "刷新 Worker 状态失败", true);
    } finally {
      setHealthRefreshing(false);
    }
  }, []);

  const handleWorkerAction = async (
    worker: "scheduler" | "worker_ai",
    action: "start" | "stop" | "restart"
  ) => {
    setWorkerBusy(`${worker}:${action}`);
    try {
      const res = await apiFetch<{
        result: { status?: string; pid?: number | null; reason?: string };
        runtime_health?: RuntimeHealth;
      }>(`/api/v1/patrol/workers/${worker}/${action}`, { method: "POST" });
      if (res.runtime_health) {
        setCfgData((prev) => (prev ? { ...prev, runtime_health: res.runtime_health } : prev));
      }
      const st = res.result?.status || "";
      const pidTxt = res.result?.pid ? `（PID ${res.result.pid}）` : "";
      const label = worker === "scheduler" ? "定时巡检调度 (scheduler)" : "异步队列消费 (worker_ai)";
      if (st === "stop_failed") {
        notify(`${label} 停止失败：${res.result?.reason || "未知原因"}`, true);
      } else {
        const actLabel = action === "start" ? "启动" : action === "stop" ? "停止" : "重启";
        notify(`${label} ${actLabel}指令已执行（${st || "ok"}）${pidTxt}`);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "操作后台 Worker 失败", true);
    } finally {
      setWorkerBusy(null);
    }
  };

  const openWorkerLogs = async (worker: "scheduler" | "worker_ai", label: string) => {
    setLogModal({ worker, label, logPath: "", content: "", exists: true, loading: true });
    try {
      const res = await apiFetch<{ log_path?: string; content?: string; exists?: boolean }>(
        `/api/v1/patrol/workers/${worker}/logs?lines=160`
      );
      setLogModal({
        worker,
        label,
        logPath: res.log_path || "",
        content: res.content || "",
        exists: Boolean(res.exists),
        loading: false,
      });
    } catch (e) {
      setLogModal({
        worker,
        label,
        logPath: "",
        content: e instanceof Error ? e.message : "加载日志失败",
        exists: false,
        loading: false,
      });
    }
  };

  const stats = cfgData?.stats;
  const wmCharge = cfgData?.watermarks?.charge_ip?.last_ts;
  const rh = cfgData?.runtime_health;

  const queuePillStyle = (count: number): React.CSSProperties => {
    if (count >= 100) return { background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA" };
    if (count > 0) return { background: "#FFFBEB", color: "#B45309", border: "1px solid #FDE68A" };
    return { background: "#F1F5F9", color: "#475569", border: "1px solid #E2E8F0" };
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, padding: "12px 0" }}>
      {(toast || err) && (
        <div
          className="card"
          style={{
            padding: "8px 12px",
            fontSize: 12.5,
            background: err ? "#fef2f2" : "#ecfdf5",
            borderColor: err ? "#fecaca" : "#a7f3d0",
            color: err ? "#991b1b" : "#065f46",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{err || toast}</span>
          <button
            type="button"
            className="btn"
            style={{ padding: "2px 8px", fontSize: 11 }}
            onClick={() => {
              setToast("");
              setErr("");
            }}
          >
            关闭
          </button>
        </div>
      )}

      {/* Worker Heartbeat, Lifecycle Controls & Redis db7 Queue Monitor */}
      {rh && (
        <div className="card" style={{ padding: "10px 14px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 12.5, color: "#0F172A" }}>后台 Worker 托管与队列监控</strong>
              {rh.supervisor_enabled === false && (
                <span className="pill pill-blue" style={{ fontSize: 10.5 }}>只读监控模式（多容器部署）</span>
              )}
              <button
                type="button"
                className="btn"
                style={{ padding: "2px 8px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4 }}
                disabled={healthRefreshing}
                onClick={() => void refreshRuntimeHealth()}
              >
                <RefreshCw size={11} /> {healthRefreshing ? "刷新中..." : "刷新状态"}
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
              <span className="pill" style={queuePillStyle(rh.queues?.pre_order_log ?? 0)}>
                事前日志落库：{rh.queues?.pre_order_log ?? 0}
              </span>
              <span className="pill" style={queuePillStyle(rh.queues?.emr_sync ?? 0)}>
                EMR 病历预热：{rh.queues?.emr_sync ?? 0}
              </span>
              <span className="pill" style={queuePillStyle(rh.queues?.emr_extract ?? 0)}>
                EMR 语义抽取：{rh.queues?.emr_extract ?? 0}
              </span>
              <span style={{ color: "var(--text-muted)", fontSize: 11 }}>
                本进程待刷缓冲：{rh.sink_pending_local ?? 0}
              </span>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 8 }}>
            {(
              [
                { name: "scheduler" as const, label: "定时巡检调度 (scheduler)", hb: rh.scheduler },
                { name: "worker_ai" as const, label: "异步队列消费 (worker_ai)", hb: rh.worker_ai },
              ]
            ).map(({ name, label, hb }) => {
              const alive = Boolean(hb?.alive);
              const canControl = rh.supervisor_enabled !== false;
              const isBusyHere = workerBusy?.startsWith(`${name}:`) ?? false;
              const srcTag = hb?.local_running ? "托管" : alive ? "外部" : "";
              return (
                <div
                  key={name}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    flexWrap: "wrap",
                    padding: "7px 10px",
                    borderRadius: 8,
                    border: `1px solid ${alive ? "#BBF7D0" : "#FDE68A"}`,
                    background: alive ? "#F0FDF4" : "#FFFBEB",
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span
                      className={`pill ${alive ? "pill-green" : "pill-amber"}`}
                      style={{ fontSize: 11 }}
                      title={hb?.last_seen ? `最近心跳: ${fmtTs(hb.last_seen)}` : "未检测到心跳"}
                    >
                      {label}：{alive ? "在线" : "未在线"}
                    </span>
                    {hb?.pid ? (
                      <span style={{ fontFamily: "var(--font-mono)", fontSize: 11, color: "#334155" }}>
                        PID {hb.pid}{srcTag ? ` · ${srcTag}` : ""}
                      </span>
                    ) : null}
                    {alive && hb?.last_seen ? (
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        心跳 {formatLocalTime(hb.last_seen)}
                      </span>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    {canControl && !alive && (
                      <button
                        type="button"
                        className="btn btn-primary"
                        style={{ padding: "2px 8px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}
                        disabled={Boolean(workerBusy)}
                        onClick={() => void handleWorkerAction(name, "start")}
                      >
                        <Play size={11} /> {isBusyHere ? "启动中..." : "启动"}
                      </button>
                    )}
                    {canControl && alive && (
                      <>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "2px 8px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}
                          disabled={Boolean(workerBusy)}
                          onClick={() => void handleWorkerAction(name, "restart")}
                        >
                          <RotateCcw size={11} /> {workerBusy === `${name}:restart` ? "重启中..." : "重启"}
                        </button>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "2px 8px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3, color: "#B91C1C" }}
                          disabled={Boolean(workerBusy)}
                          onClick={() => void handleWorkerAction(name, "stop")}
                        >
                          <Square size={10} /> {workerBusy === `${name}:stop` ? "停止中..." : "停止"}
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: "2px 8px", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 3 }}
                      onClick={() => void openWorkerLogs(name, label)}
                    >
                      <Terminal size={11} /> 日志
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {Array.isArray(rh.warnings) && rh.warnings.length > 0 && (
            <div
              style={{
                background: "#FFFBEB",
                border: "1px solid #FDE68A",
                color: "#92400E",
                borderRadius: 6,
                padding: "6px 10px",
                fontSize: 12,
                display: "flex",
                flexDirection: "column",
                gap: 2,
              }}
            >
              {rh.warnings.map((w, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <AlertTriangle size={13} />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Top KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(180px, 1fr))", gap: 12 }}>
        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6 }}>
            <ShieldCheck size={14} /> 当前运行模式
          </div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 700 }}>
            {form?.enabled ? (
              <span className="pill pill-green" style={{ fontSize: 12 }}>
                已启用 · {form.patrol_mode === "dry_run" ? "演练模式" : form.patrol_mode === "dept_whitelist" ? "试点科室" : "全院生效"}
              </span>
            ) : (
              <span className="pill pill-amber" style={{ fontSize: 12 }}>已暂停</span>
            )}
          </div>
          <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
            退费后释放额度：{quotaModeLabel(form?.quota_release_mode)}
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={14} /> 费用已同步至
          </div>
          <div style={{ marginTop: 6, fontSize: 14, fontWeight: 700, fontFamily: "var(--font-mono)" }}>
            {fmtTs(wmCharge)}
          </div>
          <div style={{ marginTop: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
            防漏回查时长：{form?.watermark_overlap_sec ?? 300} 秒
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6 }}>
            <CheckCircle2 size={14} /> 近 24h 自动销帐
          </div>
          <div style={{ marginTop: 6, fontSize: 18, fontWeight: 700, color: "#059669" }}>
            {stats?.writeoff_his_refund_24h ?? 0} <span style={{ fontSize: 12, fontWeight: 500 }}>笔</span>
          </div>
          <div style={{ marginTop: 4, fontSize: 11.5, color: "var(--text-muted)" }}>
            额度释放记录：{stats?.quota_release_events_24h ?? 0} 次
          </div>
        </div>

        <div className="card" style={{ padding: "12px 14px" }}>
          <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 6 }}>
            <AlertTriangle size={14} /> 异常待处理任务
          </div>
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 700, color: (stats?.dlq_dead_letter ?? 0) > 0 ? "#dc2626" : "#0f172a" }}>
            {stats?.dlq_dead_letter ?? 0} <span style={{ fontSize: 12, fontWeight: 500 }}>条失败</span>
            {" / "}
            {stats?.pending_2302 ?? 0} <span style={{ fontSize: 12, fontWeight: 500 }}>笔医保待撤销</span>
          </div>
          <div style={{ marginTop: 4, fontSize: 11.5, color: "var(--text-muted)" }}>
            自动重试中 {stats?.dlq_retrying ?? 0} 条 · 待补推医院 {stats?.pending_writebacks ?? 0} 笔
          </div>
        </div>
      </div>

      {/* Config Form + Manual Trigger */}
      {form && (
        <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontWeight: 700, fontSize: 14, display: "flex", alignItems: "center", gap: 6 }}>
              <Activity size={16} /> 住院期间定时巡检与自动销账设置
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn" onClick={() => void loadAll()} disabled={busy}>
                <RefreshCw size={13} /> 刷新
              </button>
              <button type="button" className="btn btn-primary" onClick={() => void handleSave()} disabled={busy}>
                <Save size={13} /> 保存配置
              </button>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(180px, 1fr))", gap: 10, fontSize: 12.5 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>巡检生效范围</span>
              <select
                className="select"
                value={form.patrol_mode}
                onChange={(e) => setForm({ ...form, patrol_mode: e.target.value as PatrolConfig["patrol_mode"] })}
              >
                <option value="dry_run">仅演练（只核查不写正式结果）</option>
                <option value="dept_whitelist">仅试点科室</option>
                <option value="full">全院正式生效</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>退费后释放医保额度处理方式</span>
              <select
                className="select"
                value={form.quota_release_mode}
                onChange={(e) => setForm({ ...form, quota_release_mode: e.target.value as PatrolConfig["quota_release_mode"] })}
              >
                <option value="disabled">关闭</option>
                <option value="advisory">仅推送提醒</option>
                <option value="auto_apply">自动转回医保并通知医院</option>
              </select>
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>白天增量巡检频率（定时规则）</span>
              <input
                className="input"
                value={form.incremental_cron}
                onChange={(e) => setForm({ ...form, incremental_cron: e.target.value })}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>夜间全院补查时间（定时规则）</span>
              <input
                className="input"
                value={form.overnight_full_cron}
                onChange={(e) => setForm({ ...form, overnight_full_cron: e.target.value })}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>同时核查患者数上限</span>
              <input
                className="input"
                type="number"
                min={1}
                max={16}
                value={form.max_concurrency}
                onChange={(e) => setForm({ ...form, max_concurrency: Number(e.target.value) || 4 })}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>单名患者最长核查时间（秒）</span>
              <input
                className="input"
                type="number"
                min={1}
                max={60}
                value={form.per_encounter_timeout_sec}
                onChange={(e) => setForm({ ...form, per_encounter_timeout_sec: Number(e.target.value) || 5 })}
              />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <span style={{ color: "var(--text-muted)" }}>失败最多自动重试次数</span>
              <input
                className="input"
                type="number"
                min={1}
                max={10}
                value={form.max_retries}
                onChange={(e) => setForm({ ...form, max_retries: Number(e.target.value) || 3 })}
              />
            </label>

            <div style={{ display: "flex", flexDirection: "column", gap: 4, gridColumn: "span 2" }}>
              <span style={{ color: "var(--text-muted)" }}>试点科室白名单（从组织中心选择或手工输入）</span>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <DeptCodePicker
                  value={newPilotDept}
                  onChange={setNewPilotDept}
                  onSelectAndCommit={(code) => {
                    const c = code.trim().toUpperCase();
                    if (!c) return;
                    const cur = deptText
                      .split(/[,，\s]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (!cur.includes(c)) {
                      setDeptText([...cur, c].join(", "));
                    }
                    setNewPilotDept("");
                  }}
                  placeholder="选择或输入试点科室..."
                  allowClear
                  clearLabel="清空"
                  width={220}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const c = newPilotDept.trim().toUpperCase();
                    if (!c) return;
                    const cur = deptText
                      .split(/[,，\s]+/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    if (!cur.includes(c)) setDeptText([...cur, c].join(", "));
                    setNewPilotDept("");
                  }}
                >
                  添加
                </button>
                {deptText
                  .split(/[,，\s]+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((code) => (
                    <span
                      key={code}
                      className="pill pill-blue"
                      style={{ fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 4 }}
                    >
                      {formatDeptLabel(code, deptByCode)}
                      <button
                        type="button"
                        onClick={() => {
                          const next = deptText
                            .split(/[,，\s]+/)
                            .map((s) => s.trim())
                            .filter((s) => s && s !== code);
                          setDeptText(next.join(", "));
                        }}
                        style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", display: "inline-flex" }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                {!deptText.trim() && (
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>暂未指定试点科室</span>
                )}
              </div>
            </div>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, gridColumn: "span 2" }}>
              <span style={{ color: "var(--text-muted)" }}>作废状态码（逗号分隔，中联 HIS 切勿填 0）</span>
              <input
                className="input"
                placeholder="-1, CANCEL, REFUND, DELETE, VOID"
                value={voidStatusText}
                onChange={(e) => setVoidStatusText(e.target.value)}
              />
            </label>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 16, fontSize: 12.5, paddingTop: 4 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />
              <span>启用定时自动巡检</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(form.include_voided_in_incremental)}
                onChange={(e) => setForm({ ...form, include_voided_in_incremental: e.target.checked })}
              />
              <span>同步费用时包含已退费/作废记录</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.auto_2302_on_refund}
                onChange={(e) => setForm({ ...form, auto_2302_on_refund: e.target.checked })}
              />
              <span>退费自动排队医保 2302 撤销</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.enqueue_unknown_emr}
                onChange={(e) => setForm({ ...form, enqueue_unknown_emr: e.target.checked })}
              />
              <span>巡检发现缺少病历时自动安排补抓</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.persist_esb_audit}
                onChange={(e) => setForm({ ...form, persist_esb_audit: e.target.checked })}
              />
              <span>医院实时推送的审核结果自动保存记录</span>
            </label>
          </div>

          {/* One-click trigger bar */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 8,
              paddingTop: 10,
              borderTop: "1px solid var(--border)",
              fontSize: 12.5,
            }}
          >
            <label style={{ display: "flex", alignItems: "center", gap: 5, marginRight: 8 }}>
              <input
                type="checkbox"
                checked={triggerDryRun}
                onChange={(e) => setTriggerDryRun(e.target.checked)}
              />
              <span>仅试跑演练（不保存正式结果）</span>
            </label>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleTrigger("incremental")}>
              <Play size={12} /> 触发增量巡检
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleTrigger("full")}>
              <Play size={12} /> 触发全院兜底
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleTrigger("retry_failed")}>
              <RotateCcw size={12} /> 重试失败队列
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleTrigger("compensate_2302")}>
              <RefreshCw size={12} /> 补偿 2302 撤销
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleTrigger("retry_writebacks")}>
              <RefreshCw size={12} /> 补偿 HIS 回写
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void handleTrigger("sync_catalog")}>
              <RefreshCw size={12} /> 同步目录
            </button>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
              <input
                className="input"
                style={{ width: 170 }}
                placeholder="输入住院号单人核查"
                value={singleVisitNo}
                onChange={(e) => setSingleVisitNo(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void handleTrigger("single_encounter")}
              >
                单患者巡检
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Sub-view tabs: Runs / DLQ / Writeoffs */}
      <div className="card" style={{ padding: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`btn ${subView === "runs" ? "btn-primary" : ""}`}
            onClick={() => setSubView("runs")}
          >
            巡检批次报告 ({runsTotal})
          </button>
          <button
            type="button"
            className={`btn ${subView === "dlq" ? "btn-primary" : ""}`}
            onClick={() => setSubView("dlq")}
          >
            失败与重试列表 ({dlq.length})
          </button>
          <button
            type="button"
            className={`btn ${subView === "writeoffs" ? "btn-primary" : ""}`}
            onClick={() => setSubView("writeoffs")}
          >
            自动销账与医保撤销记录 ({writeoffs.length})
          </button>
          <div style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 8 }}>
            {refreshDoneFlash ? (
              <span style={{ fontSize: 11.5, color: "#059669", fontWeight: 600 }}>已刷新</span>
            ) : runsRefreshedAt ? (
              <span style={{ fontSize: 11.5, color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                更新于 {runsRefreshedAt}
              </span>
            ) : null}
            <button
              type="button"
              className="btn"
              style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
              disabled={runsLoading || subListLoading || busy}
              onClick={() => {
                if (subView === "runs") {
                  void loadRuns(runsPage, runsPageSize, true);
                } else {
                  void loadSubLists(true);
                }
              }}
            >
              <RefreshCw size={12} /> {runsLoading || subListLoading ? "刷新中..." : "刷新"}
            </button>
          </div>
        </div>

        {subView === "runs" && (
          <>
          <div style={{ overflowX: "auto", opacity: runsLoading ? 0.6 : 1, transition: "opacity 150ms ease" }}>
            <table className="table" style={{ width: "100%", fontSize: 12 }}>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>类型</th>
                  <th>模式</th>
                  <th>扫描/变更</th>
                  <th>实审</th>
                  <th>无变更跳过</th>
                  <th>并发中跳过</th>
                  <th>新增命中</th>
                  <th>自动销帐</th>
                  <th>限量释放</th>
                  <th>失败/放弃</th>
                  <th>耗时</th>
                  <th>SQL 轨迹</th>
                </tr>
              </thead>
              <tbody>
                {runs.length === 0 ? (
                  <tr>
                    <td colSpan={13} style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>
                      暂无巡检批次记录
                    </td>
                  </tr>
                ) : (
                  runs.map((r) => {
                    const s = r.summary || {};
                    const meta = EVENT_LABEL[r.event_type] || { label: r.event_type, cls: "pill-blue" };
                    const visitNo = s.visit_no ? String(s.visit_no) : "";
                    const skippedReason = s.skipped_reason ? String(s.skipped_reason) : "";
                    const errText = s.error ? String(s.error) : "";
                    const syncErrors = Array.isArray(s.sync_errors)
                      ? (s.sync_errors as Array<{ contract?: string; error?: string }>)
                      : [];
                    const encWmHeld = Boolean(s.encounter_watermark_held);
                    const sinceStr = s.since ? String(s.since) : "";
                    const untilStr = s.until ? String(s.until) : "";
                    const sqlTraces = Array.isArray(s.sql_traces) ? (s.sql_traces as SqlTraceItem[]) : [];
                    const sqlTotal = Number(s.sql_trace_total ?? sqlTraces.length ?? 0);
                    const sqlErrCount = Number(
                      s.sql_error_count ?? sqlTraces.filter((t) => t.status === "error").length ?? 0
                    );
                    const sqlTruncated = Boolean(s.sql_trace_truncated);
                    const isExpanded = expandedRunId === r.id;
                    return (
                      <React.Fragment key={r.id}>
                        <tr>
                          <td style={{ fontFamily: "var(--font-mono)", whiteSpace: "nowrap" }}>{fmtTs(r.created_at)}</td>
                          <td>
                            <span className={`pill ${meta.cls}`}>{meta.label}</span>
                            {visitNo ? (
                              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2, fontFamily: "var(--font-mono)" }}>
                                {visitNo}
                              </div>
                            ) : null}
                            {sinceStr && untilStr ? (
                              <div style={{ fontSize: 10.5, color: "var(--text-muted)", marginTop: 2, fontFamily: "var(--font-mono)" }}>
                                窗: {formatLocalDateTime(sinceStr, { includeYear: false, includeSeconds: false })} ~ {formatLocalTime(untilStr)}
                              </div>
                            ) : null}
                            {skippedReason ? (
                              <div style={{ fontSize: 11, color: "#D97706", marginTop: 2 }}>
                                跳过: {skippedReason}
                              </div>
                            ) : null}
                            {errText ? (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: "#DC2626",
                                  marginTop: 2,
                                  maxWidth: 260,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                                title={errText}
                              >
                                异常: {errText}
                              </div>
                            ) : syncErrors.length > 0 ? (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: "#D97706",
                                  marginTop: 2,
                                  maxWidth: 260,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                                title={syncErrors.map((e) => `${e.contract || "unknown"}: ${e.error || ""}`).join(" | ")}
                              >
                                前置同步失败({syncErrors.map((e) => e.contract || "unknown").join(",")}): {syncErrors[0]?.error || ""}
                              </div>
                            ) : null}
                            {encWmHeld ? (
                              <div style={{ marginTop: 2 }}>
                                <span className="pill pill-amber" style={{ fontSize: 10, padding: "1px 5px" }}>
                                  就诊水位线已保留
                                </span>
                              </div>
                            ) : null}
                          </td>
                          <td>{s.dry_run ? "演练" : "实跑"}</td>
                          <td>{String(s.scanned ?? s.changed_visits ?? s.pulled ?? s.retried ?? s.attempted ?? 0)}</td>
                          <td>{String(s.checked_encounters ?? s.succeeded ?? s.synced ?? 0)}</td>
                          <td>{String(s.skipped_unchanged ?? 0)}</td>
                          <td>{String(s.skipped_locked ?? 0)}</td>
                          <td>{String(s.total_findings ?? 0)}</td>
                          <td>{String(s.written_off_count ?? 0)}</td>
                          <td>{String((Number(s.quota_candidates || 0)) + (Number(s.quota_restored || 0)))}</td>
                          <td>{String(s.failed ?? 0)} / {String(s.dlq_promoted ?? 0)}</td>
                          <td style={{ whiteSpace: "nowrap" }}>{String(s.duration_ms ?? 0)}ms</td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button
                              type="button"
                              className="btn"
                              style={{
                                padding: "2px 8px",
                                fontSize: 11,
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 4,
                                ...(sqlErrCount > 0
                                  ? {
                                      borderColor: "#FCA5A5",
                                      color: "#B91C1C",
                                      background: "#FEF2F2",
                                    }
                                  : {}),
                              }}
                              onClick={() => setExpandedRunId(isExpanded ? null : r.id)}
                            >
                              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              <Database size={11} />
                              {sqlTotal > 0
                                ? sqlErrCount > 0
                                  ? `SQL (${sqlTotal} · ${sqlErrCount}错)`
                                  : `SQL (${sqlTotal})`
                                : "详情"}
                            </button>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr>
                            <td colSpan={13} style={{ background: "#F8FAFC", padding: "12px 16px", borderTop: "1px dashed #CBD5E1" }}>
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 14, fontSize: 11.5, color: "#334155", marginBottom: 10 }}>
                                <span><b>批次 ID：</b>#{r.id}</span>
                                <span><b>执行者：</b>{r.actor_id || "—"}</span>
                                {sinceStr && untilStr ? (
                                  <span style={{ fontFamily: "var(--font-mono)" }}>
                                    <b>时间窗：</b>{formatLocalDateTime(sinceStr)} ~ {formatLocalDateTime(untilStr)}
                                  </span>
                                ) : null}
                                <span><b>新入院/出院/转科：</b>{String(s.new_encounters ?? 0)} / {String(s.discharged_encounters ?? 0)} / {String(s.transferred_encounters ?? 0)}</span>
                                <span><b>EMR 入队 / 2302 排队：</b>{String(s.emr_enqueued ?? 0)} / {String(s.insur_2302_queued ?? 0)}</span>
                              </div>
                              {errText ? (
                                <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 6, background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", fontSize: 12, lineHeight: 1.55, wordBreak: "break-word" }}>
                                  <b>批次异常：</b>{errText}
                                </div>
                              ) : null}
                              {syncErrors.length > 0 ? (
                                <div style={{ marginBottom: 10, padding: "8px 10px", borderRadius: 6, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12, lineHeight: 1.55, wordBreak: "break-word" }}>
                                  <div style={{ fontWeight: 700, marginBottom: 4 }}>
                                    前置契约同步失败（{encWmHeld ? "就诊水位线已保留，下轮自动补拉" : "请关注下列异常"}）：
                                  </div>
                                  {syncErrors.map((se, i) => (
                                    <div key={`${r.id}-se-${i}`} style={{ fontFamily: "var(--font-mono)", fontSize: 11.5 }}>
                                      • {se.contract || "unknown"}：{se.error || "未知异常"}
                                    </div>
                                  ))}
                                </div>
                              ) : null}
                              {sqlTraces.length === 0 ? (
                                <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "8px 0" }}>
                                  本批次暂无 SQL 追踪记录（历史旧批次或未触发 HIS 查询）。后续定时巡检及手动单患者巡检会自动记录每条执行 SQL、绑定参数、返回行数与耗时。
                                </div>
                              ) : (
                                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                                  <div style={{ fontSize: 11.5, color: "#475569" }}>
                                    共捕获 <b>{sqlTotal}</b> 条 HIS 查询{sqlTruncated ? `（仅展示前 ${sqlTraces.length} 条）` : ""}：
                                  </div>
                                  {sqlTraces.map((tr, idx) => {
                                    const key = `${r.id}-${tr.seq ?? idx}`;
                                    const isErr = tr.status === "error";
                                    const isCache = tr.status === "cache_hit" || Boolean(tr.cached);
                                    const stCls = isErr ? "pill-red" : isCache ? "pill-amber" : "pill-green";
                                    const stLabel = isErr ? "失败" : isCache ? "缓存命中" : "成功";
                                    const sqlText = String(tr.sql || "");
                                    const hasParams = tr.params && Object.keys(tr.params).length > 0;
                                    return (
                                      <div
                                        key={key}
                                        style={{
                                          background: "#FFFFFF",
                                          border: `1px solid ${isErr ? "#FCA5A5" : "#E2E8F0"}`,
                                          borderRadius: 8,
                                          padding: "8px 10px",
                                        }}
                                      >
                                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: sqlText || hasParams || tr.error ? 6 : 0 }}>
                                          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 11.5 }}>
                                            <span style={{ fontFamily: "var(--font-mono)", fontWeight: 700, color: "#475569" }}>#{tr.seq ?? idx + 1}</span>
                                            <span className={`pill ${stCls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>{stLabel}</span>
                                            <span style={{ fontFamily: "var(--font-mono)", fontWeight: 600, color: "#0F172A" }}>{tr.contract || "—"}</span>
                                            <span style={{ color: "#64748B" }}>
                                              {tr.ds_name || tr.ds_code || "—"}{tr.db_type ? ` (${tr.db_type})` : ""}
                                            </span>
                                            <span style={{ color: "#64748B", fontFamily: "var(--font-mono)" }}>
                                              {formatLocalTime(tr.ts)}
                                            </span>
                                          </div>
                                          <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11.5, fontFamily: "var(--font-mono)", color: "#334155" }}>
                                            <span>行数: <b>{tr.row_count ?? 0}</b></span>
                                            <span>耗时: <b>{tr.duration_ms ?? 0}ms</b></span>
                                            {sqlText && !isCache && (
                                              <button
                                                type="button"
                                                className="btn"
                                                style={{ padding: "1px 6px", fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 3 }}
                                                onClick={() => {
                                                  void copyToClipboard(sqlText).then((ok) => {
                                                    if (ok) {
                                                      setCopiedSqlKey(key);
                                                      window.setTimeout(() => setCopiedSqlKey((cur) => (cur === key ? null : cur)), 1500);
                                                    }
                                                  });
                                                }}
                                              >
                                                <Copy size={10} /> {copiedSqlKey === key ? "已复制" : "复制 SQL"}
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                        {sqlText && (
                                          <pre
                                            style={{
                                              margin: 0,
                                              padding: "7px 9px",
                                              borderRadius: 6,
                                              background: "#0F172A",
                                              color: "#E2E8F0",
                                              fontSize: 11,
                                              lineHeight: 1.45,
                                              fontFamily: "var(--font-mono)",
                                              whiteSpace: "pre-wrap",
                                              wordBreak: "break-word",
                                              overflowX: "auto",
                                            }}
                                          >
                                            {sqlText}
                                          </pre>
                                        )}
                                        {hasParams && (
                                          <div style={{ marginTop: 5, fontSize: 11, color: "#475569", fontFamily: "var(--font-mono)", wordBreak: "break-all" }}>
                                            <b>参数：</b>{JSON.stringify(tr.params)}
                                          </div>
                                        )}
                                        {tr.error && (
                                          <div style={{ marginTop: 5, fontSize: 11, color: "#B91C1C", wordBreak: "break-word" }}>
                                            <b>错误：</b>{tr.error}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={runsTotal}
            page={runsPage}
            pageSize={runsPageSize}
            pageSizeOptions={[10, 20, 30, 50]}
            onPageChange={(p) => {
              setRunsPage(p);
              setExpandedRunId(null);
            }}
            onPageSizeChange={(ps) => {
              setRunsPageSize(ps);
              setRunsPage(1);
              setExpandedRunId(null);
            }}
          />
          </>
        )}

        {subView === "dlq" && (
          <div style={{ overflowX: "auto" }}>
            <table className="table" style={{ width: "100%", fontSize: 12 }}>
              <thead>
                <tr>
                  <th>住院号</th>
                  <th>状态</th>
                  <th>重试次数</th>
                  <th>最后错误</th>
                  <th>更新时间</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {dlq.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>
                      当前无失败或待重试的患者记录
                    </td>
                  </tr>
                ) : (
                  dlq.map((row) => (
                    <tr key={row.visit_no}>
                      <td style={{ fontFamily: "var(--font-mono)", fontWeight: 600 }}>{row.visit_no}</td>
                      <td>
                        <span
                          className={`pill ${
                            row.state === "dead_letter"
                              ? "pill-red"
                              : row.state === "dismissed"
                                ? "pill-blue"
                                : "pill-amber"
                          }`}
                        >
                          {row.state === "dead_letter" ? "多次失败已暂停" : row.state === "dismissed" ? "已忽略" : "自动重试中"}
                        </span>
                      </td>
                      <td>{row.retry_count} / {row.max_retries}</td>
                      <td style={{ maxWidth: 360, wordBreak: "break-word" }}>{row.last_error || "—"}</td>
                      <td style={{ fontFamily: "var(--font-mono)" }}>{fmtTs(row.updated_at)}</td>
                      <td style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "2px 8px", fontSize: 11 }}
                          disabled={busy}
                          onClick={() => void handleDlqAction(row.visit_no, "retry")}
                        >
                          <RotateCcw size={11} /> 重置重试
                        </button>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: "2px 8px", fontSize: 11 }}
                          disabled={busy || row.state === "dismissed"}
                          onClick={() => void handleDlqAction(row.visit_no, "dismiss")}
                        >
                          <Trash2 size={11} /> 人工忽略
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {subView === "writeoffs" && (
          <div style={{ overflowX: "auto" }}>
            <table className="table" style={{ width: "100%", fontSize: 12 }}>
              <thead>
                <tr>
                  <th>时间</th>
                  <th>事件类型</th>
                  <th>住院号</th>
                  <th>项目编码</th>
                  <th>摘要明细</th>
                  <th>操作源</th>
                </tr>
              </thead>
              <tbody>
                {writeoffs.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: 20 }}>
                      暂无自动销帐或 2302 撤销记录
                    </td>
                  </tr>
                ) : (
                  writeoffs.map((w) => {
                    const meta = EVENT_LABEL[w.event_type] || { label: w.event_type, cls: "pill-blue" };
                    const det = w.event_detail || {};
                    return (
                      <tr key={w.id}>
                        <td style={{ fontFamily: "var(--font-mono)" }}>{fmtTs(w.created_at)}</td>
                        <td><span className={`pill ${meta.cls}`}>{meta.label}</span></td>
                        <td style={{ fontFamily: "var(--font-mono)" }}>{String(det.visit_no ?? w.encounter_id ?? "—")}</td>
                        <td style={{ fontFamily: "var(--font-mono)" }}>{String(det.item_code ?? "—")}</td>
                        <td style={{ maxWidth: 380, wordBreak: "break-word" }}>
                          {w.event_type === "writeoff.his_refund"
                            ? `销帐告警 ${((det.written_off_finding_ids as unknown[]) || []).length} 条 · 解锁申诉 ${((det.closed_appeal_ids as unknown[]) || []).length} 单`
                            : w.event_type === "writeoff.reaudit_cleared"
                              ? `重审消除 ${det.cleared_count ?? 0} 条 (${det.scene ?? ""})`
                              : w.event_type === "writeoff.quota_release_candidate" || w.event_type === "writeoff.quota_release_restored"
                                ? `释放金额 ¥${det.amount ?? "0"} · 模式 ${det.mode ?? ""}`
                                : JSON.stringify(det).slice(0, 120)}
                        </td>
                        <td>{w.actor_name || "系统"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {logModal && (
        <div
          className="modal-backdrop"
          style={{ display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}
          onClick={() => setLogModal(null)}
        >
          <div
            className="card"
            style={{
              width: 860,
              maxWidth: "96vw",
              maxHeight: "82vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              padding: 0,
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "12px 16px",
                borderBottom: "1px solid var(--border)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontSize: 14, fontWeight: 700 }}>{logModal.label} — 运行日志（末尾 160 行，已脱敏）</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "var(--font-mono)", marginTop: 2 }}>
                  {logModal.logPath || "等待托管启动后生成日志文件"}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "3px 10px", fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}
                  disabled={logModal.loading}
                  onClick={() => void openWorkerLogs(logModal.worker, logModal.label)}
                >
                  <RefreshCw size={12} /> 刷新日志
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: "3px 10px", fontSize: 12 }}
                  onClick={() => setLogModal(null)}
                >
                  关闭
                </button>
              </div>
            </div>
            <div style={{ padding: 14, overflow: "auto", flex: 1, background: "#0F172A" }}>
              {logModal.loading ? (
                <div style={{ color: "#94A3B8", fontSize: 12 }}>正在读取日志...</div>
              ) : !logModal.exists ? (
                <div style={{ color: "#CBD5E1", fontSize: 12, lineHeight: 1.6 }}>
                  暂无托管日志文件。若当前进程是从独立终端手动启动的，请点击「重启」将其切换为页面托管，日志会自动写入并在此处展示。
                </div>
              ) : (
                <pre
                  style={{
                    margin: 0,
                    fontSize: 11.5,
                    lineHeight: 1.5,
                    fontFamily: "var(--font-mono)",
                    color: "#E2E8F0",
                    whiteSpace: "pre-wrap",
                    wordBreak: "break-word",
                  }}
                >
                  {logModal.content || "（日志文件为空）"}
                </pre>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
