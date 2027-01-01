import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowRight, CheckCircle2, Eye, Play, RefreshCw, Square, X, Zap } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CatalogTargetTypeItem,
  FORM_CATALOG_OPTIONS,
  HisSyncPreviewRes,
  HisSyncRunRes,
  HisSyncStatusRes,
  HisSyncTaskRes
} from "./catalogTypes";

interface HisSyncDrawerProps {
  open: boolean;
  syncStatus: HisSyncStatusRes | null;
  datasources: Array<{ ds_code: string; ds_name: string }>;
  catalogTypes?: CatalogTargetTypeItem[];
  defaultDsCode?: string;
  onClose: () => void;
  onSynced: (res: HisSyncRunRes) => void;
  onEnterWorkbench: (dsCode: string) => void;
  onError: (msg: string) => void;
}

const CAT_LABEL: Record<string, string> = {
  drug: "药品",
  charge: "诊疗",
  material: "耗材",
  disease: "疾病",
  operation: "手术"
};

const STAGE_LABEL: Record<string, string> = {
  starting: "初始化连接",
  fetching: "分页拉取 HIS 编码",
  matching: "内存 L1/L2 匹配写入",
  done: "已完成",
  cancelled: "已取消",
  failed: "失败"
};

const MAX_AUTO_SEGMENTS = 20;
const MAX_AUTO_ROWS = 200_000;

function makeEmptyFailedRunRes(detail: string, dsCode?: string, contractCode?: string): HisSyncRunRes {
  return {
    ok: false,
    detail,
    contract_code: contractCode,
    ds_code: dsCode || null,
    batches_fetched: 0,
    fetched_total: 0,
    has_more: false,
    truncated: false,
    next_cursor: null,
    total: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    l1_auto_confirmed: 0,
    l2_high_conf: 0,
    l3_candidate: 0,
    l4_unmapped: 0,
    by_catalog: {},
    duration_ms: 0
  };
}

function mergeSyncResults(
  prev: HisSyncRunRes | null,
  next: HisSyncRunRes,
  segmentsDone: number
): HisSyncRunRes {
  if (!prev) return { ...next };

  const batches = (prev.batches_fetched || 0) + (next.batches_fetched || 0);
  const fetchedTotal = (prev.fetched_total || 0) + (next.fetched_total || 0);
  const total = (prev.total || 0) + (next.total || 0);
  const created = (prev.created || 0) + (next.created || 0);
  const updated = (prev.updated || 0) + (next.updated || 0);
  const skipped = (prev.skipped || 0) + (next.skipped || 0);
  const l1 = (prev.l1_auto_confirmed || 0) + (next.l1_auto_confirmed || 0);
  const l2 = (prev.l2_high_conf || 0) + (next.l2_high_conf || 0);
  const l3 = (prev.l3_candidate || 0) + (next.l3_candidate || 0);
  const l4 = (prev.l4_unmapped || 0) + (next.l4_unmapped || 0);
  const durationMs = (prev.duration_ms || 0) + (next.duration_ms || 0);

  const byCatalog: Record<string, number> = { ...(prev.by_catalog || {}) };
  for (const [k, v] of Object.entries(next.by_catalog || {})) {
    byCatalog[k] = (byCatalog[k] || 0) + (v || 0);
  }

  let detail: string;
  if (next.ok && !next.truncated) {
    detail = `已自动分 ${segmentsDone} 段（共 ${batches} 批）拉取 ${total} 条（新增 ${created} / 更新 ${updated} / 跳过 ${skipped}）`;
  } else if (next.ok && next.truncated) {
    detail = `已完成 ${segmentsDone} 段（累计 ${total} 条），仍有剩余编码可从断点继续`;
  } else {
    detail = `前 ${segmentsDone - 1} 段已落库（累计 ${prev.total || 0} 条），第 ${segmentsDone} 段中止：${next.detail || "执行失败"}`;
  }

  return {
    ok: next.ok,
    detail,
    contract_code: next.contract_code || prev.contract_code,
    ds_code: next.ds_code || prev.ds_code,
    batches_fetched: batches,
    fetched_total: fetchedTotal,
    has_more: next.ok ? next.has_more : true,
    truncated: next.ok ? next.truncated : Boolean(prev.next_cursor),
    next_cursor: next.ok ? next.next_cursor : prev.next_cursor,
    total,
    created,
    updated,
    skipped,
    l1_auto_confirmed: l1,
    l2_high_conf: l2,
    l3_candidate: l3,
    l4_unmapped: l4,
    by_catalog: byCatalog,
    duration_ms: durationMs,
    update_mode: next.update_mode || prev.update_mode
  };
}

export const HisSyncDrawer: React.FC<HisSyncDrawerProps> = ({
  open,
  syncStatus,
  datasources,
  catalogTypes,
  defaultDsCode,
  onClose,
  onSynced,
  onEnterWorkbench,
  onError
}) => {
  const contractSlots = useMemo(() => {
    const out: Array<{ contract_code: string; ds_code: string; source_table: string; covered: string[] }> = [];
    for (const m of syncStatus?.matrix || []) {
      for (const c of m.contracts || []) {
        out.push({
          contract_code: c.contract_code,
          ds_code: m.ds_code,
          source_table: c.source_table,
          covered: c.covered_catalog_types || []
        });
      }
    }
    if (out.length === 0 && syncStatus?.configured && syncStatus.contract_code) {
      out.push({
        contract_code: syncStatus.contract_code,
        ds_code: syncStatus.ds_code || "DEFAULT",
        source_table: syncStatus.source_table || "",
        covered: []
      });
    }
    return out;
  }, [syncStatus]);

  const [contractCode, setContractCode] = useState("item_catalog");
  const [dsCode, setDsCode] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [limitMode, setLimitMode] = useState<"20000" | "50000" | "100000" | "unlimited">("20000");
  const [batchSize, setBatchSize] = useState("2000");
  const [updateMode, setUpdateMode] = useState<"refresh_meta_keep_confirmed" | "skip_existing" | "overwrite_all">(
    "refresh_meta_keep_confirmed"
  );
  const [autoConfirmL1, setAutoConfirmL1] = useState(true);
  const [runL3, setRunL3] = useState(false);
  const [asyncMode, setAsyncMode] = useState(true);
  const [autoContinue, setAutoContinue] = useState(true);

  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewRes, setPreviewRes] = useState<HisSyncPreviewRes | null>(null);
  const [syncLoading, setSyncLoading] = useState(false);
  const [runRes, setRunRes] = useState<HisSyncRunRes | null>(null);
  const [activeTask, setActiveTask] = useState<HisSyncTaskRes | null>(null);
  const [segmentIndex, setSegmentIndex] = useState(1);
  const [committedTotal, setCommittedTotal] = useState(0);
  const [localError, setLocalError] = useState("");
  const pollTimerRef = useRef<number | null>(null);
  const prevOpenRef = useRef(false);
  const cancelledRef = useRef(false);
  const closedRef = useRef(false);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!open) {
      closedRef.current = true;
      stopPolling();
      return;
    }
    if (!justOpened) return;
    closedRef.current = false;
    cancelledRef.current = false;
    const preferredDs = defaultDsCode || syncStatus?.ds_code || datasources[0]?.ds_code || "DEFAULT";
    const matchedSlot = contractSlots.find((s) => s.ds_code === preferredDs) || contractSlots[0];
    setContractCode(matchedSlot?.contract_code || syncStatus?.contract_code || "item_catalog");
    setDsCode(defaultDsCode || matchedSlot?.ds_code || syncStatus?.ds_code || datasources[0]?.ds_code || "DEFAULT");
    setPreviewRes(null);
    setRunRes(null);
    setActiveTask(null);
    setSegmentIndex(1);
    setCommittedTotal(0);
    setLocalError("");
  }, [open, defaultDsCode, syncStatus?.ds_code, syncStatus?.contract_code, datasources, contractSlots]);

  useEffect(() => {
    return () => {
      closedRef.current = true;
      stopPolling();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const activeTypeOptions =
    catalogTypes && catalogTypes.length > 0
      ? catalogTypes.filter((t) => t.is_active).map((t) => ({ value: t.code, label: t.label }))
      : FORM_CATALOG_OPTIONS;

  const dsOptions = (() => {
    const map = new Map<string, string>();
    for (const m of syncStatus?.matrix || []) map.set(m.ds_code, m.ds_name || m.ds_code);
    if (syncStatus?.ds_code) map.set(syncStatus.ds_code, syncStatus.ds_name || syncStatus.ds_code);
    for (const d of datasources) map.set(d.ds_code, d.ds_name || d.ds_code);
    if (dsCode && !map.has(dsCode)) map.set(dsCode, dsCode);
    if (map.size === 0) map.set("DEFAULT", "系统默认");
    return Array.from(map.entries());
  })();

  const selectedSlot = contractSlots.find((s) => s.contract_code === contractCode);
  const effectiveMaxTotal = limitMode === "unlimited" ? 200000 : Number(limitMode);

  const handlePreview = async () => {
    setPreviewLoading(true);
    setPreviewRes(null);
    setLocalError("");
    try {
      const res = await apiFetch<HisSyncPreviewRes>("/api/v1/catalog/sync-his/preview", {
        method: "POST",
        body: JSON.stringify({
          contract_code: contractCode || "item_catalog",
          ds_code: dsCode || undefined,
          catalog_type: catFilter || undefined,
          sample_limit: 10,
          max_total: effectiveMaxTotal
        })
      });
      setPreviewRes(res);
      if (!res.ok && res.detail) setLocalError(res.detail);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "试拉预览失败";
      setLocalError(msg);
      onError(msg);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleCancelTask = async () => {
    cancelledRef.current = true;
    if (!activeTask?.task_id) return;
    try {
      const updated = await apiFetch<HisSyncTaskRes>(
        `/api/v1/catalog/sync-his/tasks/${activeTask.task_id}/cancel`,
        { method: "POST" }
      );
      setActiveTask(updated);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "取消任务失败";
      setLocalError(msg);
      onError(msg);
    }
  };

  const pollTaskUntilDone = (taskId: string): Promise<HisSyncTaskRes> => {
    stopPolling();
    return new Promise((resolve, reject) => {
      let inFlight = false;
      pollTimerRef.current = window.setInterval(() => {
        if (closedRef.current) {
          stopPolling();
          resolve({
            task_id: taskId,
            tenant_org_id: "",
            status: "cancelled",
            stage: "cancelled",
            batches_fetched: 0,
            fetched_total: 0,
            total: 0,
            created: 0,
            updated: 0,
            l1_auto_confirmed: 0,
            l2_high_conf: 0,
            l4_unmapped: 0,
            result: null,
            error: "抽屉已关闭",
            created_at: "",
            updated_at: ""
          });
          return;
        }
        if (inFlight) return;
        inFlight = true;
        void apiFetch<HisSyncTaskRes>(`/api/v1/catalog/sync-his/tasks/${taskId}`)
          .then((st) => {
            if (!closedRef.current) setActiveTask(st);
            if (st.status === "completed" || st.status === "failed" || st.status === "cancelled") {
              stopPolling();
              resolve(st);
            }
          })
          .catch((err) => {
            stopPolling();
            reject(err);
          })
          .finally(() => {
            inFlight = false;
          });
      }, 800);
    });
  };

  const runSingleSegment = async (
    startCursor?: string | null
  ): Promise<{ res: HisSyncRunRes; cancelled: boolean }> => {
    const bodyPayload = {
      contract_code: contractCode || "item_catalog",
      ds_code: dsCode || undefined,
      catalog_type: catFilter || undefined,
      batch_size: Number(batchSize) || 2000,
      max_total: limitMode === "unlimited" ? null : effectiveMaxTotal,
      unlimited: limitMode === "unlimited",
      start_cursor: startCursor || undefined,
      auto_confirm_l1: autoConfirmL1,
      update_mode: updateMode,
      run_l3: runL3
    };

    if (asyncMode) {
      const started = await apiFetch<HisSyncTaskRes>("/api/v1/catalog/sync-his/async", {
        method: "POST",
        body: JSON.stringify(bodyPayload)
      });
      if (!closedRef.current) setActiveTask(started);
      const finalTask = await pollTaskUntilDone(started.task_id);
      const segRes =
        finalTask.result ||
        makeEmptyFailedRunRes(
          finalTask.error || (finalTask.status === "cancelled" ? "同步任务已取消" : "同步任务未返回结果"),
          dsCode,
          contractCode
        );
      return { res: segRes, cancelled: finalTask.status === "cancelled" };
    }

    const res = await apiFetch<HisSyncRunRes>("/api/v1/catalog/sync-his", {
      method: "POST",
      body: JSON.stringify(bodyPayload)
    });
    return { res, cancelled: false };
  };

  const handleRunSync = async (initialCursor?: string | null) => {
    stopPolling();
    cancelledRef.current = false;
    setSyncLoading(true);
    setRunRes(null);
    setLocalError("");
    setSegmentIndex(1);
    setCommittedTotal(0);

    let cursor: string | null = initialCursor || null;
    let seg = 1;
    let accum: HisSyncRunRes | null = null;

    try {
      while (true) {
        if (closedRef.current) break;
        setSegmentIndex(seg);
        const { res: segRes, cancelled } = await runSingleSegment(cursor);
        if (closedRef.current) break;
        if (cancelled) cancelledRef.current = true;

        const merged = mergeSyncResults(accum, segRes, seg);
        accum = merged;

        const canAutoNext =
          autoContinue &&
          !cancelledRef.current &&
          segRes.ok &&
          Boolean(segRes.truncated && segRes.next_cursor) &&
          segRes.next_cursor !== cursor &&
          seg < MAX_AUTO_SEGMENTS &&
          (merged.fetched_total || 0) < MAX_AUTO_ROWS;

        if (canAutoNext) {
          setCommittedTotal(merged.total || 0);
          cursor = segRes.next_cursor || null;
          seg += 1;
          continue;
        }
        break;
      }

      if (!closedRef.current && accum) {
        setRunRes(accum);
        if (accum.ok || (accum.total || 0) > 0) {
          onSynced(accum);
        }
        if (!accum.ok && accum.detail) {
          setLocalError(accum.detail);
          onError(accum.detail);
        }
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "同步失败";
      if (!closedRef.current) {
        if (accum) {
          const preserved: HisSyncRunRes = {
            ...accum,
            ok: false,
            has_more: Boolean(cursor),
            truncated: Boolean(cursor),
            next_cursor: cursor,
            detail: `前 ${seg - 1} 段已落库（累计 ${accum.total || 0} 条），第 ${seg} 段中断：${msg}`
          };
          setRunRes(preserved);
          if ((accum.total || 0) > 0) onSynced(preserved);
        }
        setLocalError(msg);
        onError(msg);
      }
    } finally {
      if (!closedRef.current) {
        stopPolling();
        setSyncLoading(false);
        setActiveTask(null);
      }
    }
  };

  const isSyncDone = Boolean(runRes?.ok && !runRes.truncated);
  const isSyncTruncated = Boolean(runRes?.truncated && runRes.next_cursor);
  const isSyncFailed = Boolean(runRes && !runRes.ok);

  return (
    <>
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15, 23, 42, 0.32)",
          zIndex: 1140
        }}
      />
      <aside
        role="dialog"
        aria-label="一键同步 HIS 编码"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(640px, 95vw)",
          background: "#FFFFFF",
          borderLeft: "1px solid #E2E8F0",
          boxShadow: "-12px 0 36px rgba(15, 23, 42, 0.16)",
          zIndex: 1150,
          display: "flex",
          flexDirection: "column"
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Zap size={16} color="#0891B2" />
              <strong style={{ fontSize: 15, color: "#0F172A" }}>一键同步 HIS 编码</strong>
              <span className={`pill ${syncStatus?.configured ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                {syncStatus?.configured ? `契约就绪 · ${contractCode}` : "未绑定契约"}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
              支持多源/分表契约选择、试拉预览健康自检、后台异步进度轮询与超限断点续传。
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="关闭">
            <X size={14} />
          </button>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Source Summary */}
          {syncStatus && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: syncStatus.configured ? "#F0FDF4" : "#FFFBEB",
                border: `1px solid ${syncStatus.configured ? "#BBF7D0" : "#FDE68A"}`,
                fontSize: 12,
                color: "#334155",
                lineHeight: 1.6
              }}
            >
              {syncStatus.configured ? (
                <>
                  物理表：<strong style={{ fontFamily: "monospace" }}>{selectedSlot?.source_table || syncStatus.source_table}</strong> · 游标字段：
                  <strong style={{ fontFamily: "monospace" }}>{syncStatus.cursor_field || "未映射（单次上限）"}</strong>
                  {selectedSlot && selectedSlot.covered.length > 0 && (
                    <> · 覆盖大类：{selectedSlot.covered.map((c) => CAT_LABEL[c] || c).join(" / ")}</>
                  )}
                </>
              ) : (
                <>尚未在「数据接入枢纽 → HIS契约与ESB」绑定目录契约物理表，请先完成契约绑定。</>
              )}
            </div>
          )}

          {/* Contract Selector when >1 slots */}
          {contractSlots.length > 1 && (
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>目录契约槽位（多源 / 分表）</span>
              <select
                className="select"
                value={contractCode}
                onChange={(e) => {
                  const next = e.target.value;
                  setContractCode(next);
                  const slot = contractSlots.find((s) => s.contract_code === next);
                  if (slot) setDsCode(slot.ds_code);
                  setRunRes(null);
                }}
              >
                {contractSlots.map((s) => (
                  <option key={`${s.ds_code}-${s.contract_code}`} value={s.contract_code}>
                    {s.contract_code} → {s.ds_code}.{s.source_table}（{s.covered.map((c) => CAT_LABEL[c] || c).join("/") || "全类"}）
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Params Grid */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>目标数据源 (source_ds_code)</span>
              <select
                className="select"
                value={dsCode}
                onChange={(e) => {
                  setDsCode(e.target.value);
                  setRunRes(null);
                }}
              >
                {dsOptions.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name} ({code})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>仅同步大类（可选，默认全类）</span>
              <select
                className="select"
                value={catFilter}
                onChange={(e) => {
                  setCatFilter(e.target.value);
                  setRunRes(null);
                }}
              >
                <option value="">全部大类（自动推断）</option>
                {activeTypeOptions.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>每段拉取上限（超限自动分段续传）</span>
              <select
                className="select"
                value={limitMode}
                onChange={(e) => {
                  const next = e.target.value as typeof limitMode;
                  setLimitMode(next);
                  if (next === "unlimited" || Number(next) >= 20000) setAsyncMode(true);
                  setRunRes(null);
                }}
              >
                <option value="20000">20,000 条（默认）</option>
                <option value="50000">50,000 条（大型医院）</option>
                <option value="100000">100,000 条（超大医院）</option>
                <option value="unlimited">不限全量（安全顶 20 万）</option>
              </select>
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>每批游标拉取大小</span>
              <select
                className="select"
                value={batchSize}
                onChange={(e) => {
                  setBatchSize(e.target.value);
                  setRunRes(null);
                }}
              >
                <option value="1000">1,000 条 / 批</option>
                <option value="2000">2,000 条 / 批（推荐）</option>
                <option value="5000">5,000 条 / 批</option>
              </select>
            </label>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>已有编码更新策略</span>
            <select
              className="select"
              value={updateMode}
              onChange={(e) => {
                setUpdateMode(e.target.value as typeof updateMode);
                setRunRes(null);
              }}
            >
              <option value="refresh_meta_keep_confirmed">刷新院内名称/规格/内码/甲乙丙，保留人工已确认对码（推荐）</option>
              <option value="skip_existing">跳过已存在编码（仅追加新增项）</option>
              <option value="overwrite_all">全量覆盖并重新匹配（慎用）</option>
            </select>
          </label>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input type="checkbox" checked={asyncMode} onChange={(e) => setAsyncMode(e.target.checked)} />
              <span>后台异步执行并实时显示进度（防 HTTP 超时，支持取消）</span>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input type="checkbox" checked={autoContinue} onChange={(e) => setAutoContinue(e.target.checked)} />
              <span>超限时自动分段续传直至全量完成（每段入库，支持随时取消）</span>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input type="checkbox" checked={autoConfirmL1} onChange={(e) => setAutoConfirmL1(e.target.checked)} />
              <span>L1 国家医保码 / 标准码精确命中自动确认贯通</span>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
              <input type="checkbox" checked={runL3} onChange={(e) => setRunL3(e.target.checked)} />
              <span>未命中项跑 L3 词法预匹配（慢，仅在总条数 ≤ 2,000 时生效）</span>
            </label>
          </div>

          {/* Inline Error Banner */}
          {localError && (
            <div
              style={{
                border: "1px solid #FECACA",
                background: "#FEF2F2",
                color: "#991B1B",
                borderRadius: 10,
                padding: 12,
                fontSize: 12,
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                lineHeight: 1.55
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{localError}</span>
            </div>
          )}

          {/* Live Async / Segmented Progress */}
          {syncLoading && (
            <div
              style={{
                border: "1px solid #BFDBFE",
                background: "#EFF6FF",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                fontSize: 12
              }}
            >
              <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                <strong style={{ color: "#1E40AF" }}>
                  {activeTask?.status === "cancelling"
                    ? "正在取消..."
                    : segmentIndex > 1 || committedTotal > 0
                      ? `第 ${segmentIndex} 段自动续传 · ${activeTask ? STAGE_LABEL[activeTask.stage] || activeTask.stage : "拉取并入库中"}`
                      : activeTask
                        ? STAGE_LABEL[activeTask.stage] || activeTask.stage
                        : "正在拉取并入库..."}
                </strong>
                <span className="tabular" style={{ color: "#334155" }}>
                  {committedTotal > 0 ? `累计已入库 ${committedTotal.toLocaleString()} 条` : ""}
                  {activeTask
                    ? `${committedTotal > 0 ? " · 本段" : ""}第 ${activeTask.batches_fetched} 批 · 已拉取 ${activeTask.fetched_total.toLocaleString()} 条${
                        activeTask.total > 0 ? ` · 待匹配 ${activeTask.total.toLocaleString()} 条` : ""
                      }`
                    : committedTotal > 0
                      ? " · 正在执行当前段..."
                      : "正在执行当前段同步..."}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "#DC2626", borderColor: "#FECACA" }}
                disabled={activeTask?.status === "cancelling"}
                onClick={() => void handleCancelTask()}
              >
                <Square size={12} /> 取消任务
              </button>
            </div>
          )}

          {/* Preview Result */}
          {previewRes && (
            <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                <strong style={{ fontSize: 13 }}>试拉预览与字段健康度</strong>
                {previewRes.source_total_estimate !== null && previewRes.source_total_estimate !== undefined && (
                  <span className="pill pill-blue tabular" style={{ fontSize: 11.5 }}>
                    源端预估共 {previewRes.source_total_estimate.toLocaleString()} 条
                  </span>
                )}
              </div>

              {!previewRes.ok ? (
                <div style={{ fontSize: 12, color: "var(--danger)" }}>{previewRes.detail || "预览失败"}</div>
              ) : (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, fontSize: 12 }}>
                    <div style={{ padding: 8, borderRadius: 6, background: "#F8FAFC" }}>
                      <div style={{ color: "var(--text-muted)" }}>国码非空率</div>
                      <strong className="tabular" style={{ fontSize: 15 }}>{previewRes.insur_code_fill_rate ?? 0}%</strong>
                    </div>
                    <div style={{ padding: 8, borderRadius: 6, background: "#F8FAFC" }}>
                      <div style={{ color: "var(--text-muted)" }}>内码(item_id)</div>
                      <strong className="tabular" style={{ fontSize: 15 }}>{previewRes.fee_id_fill_rate ?? 0}%</strong>
                    </div>
                    <div style={{ padding: 8, borderRadius: 6, background: "#F8FAFC" }}>
                      <div style={{ color: "var(--text-muted)" }}>甲乙丙识别</div>
                      <strong className="tabular" style={{ fontSize: 15 }}>{previewRes.insur_class_fill_rate ?? 0}%</strong>
                    </div>
                    <div style={{ padding: 8, borderRadius: 6, background: "#F8FAFC" }}>
                      <div style={{ color: "var(--text-muted)" }}>样本命中</div>
                      <strong className="tabular" style={{ fontSize: 13 }}>
                        L1:{previewRes.sample_l1_count ?? 0} · L2:{previewRes.sample_l2_count ?? 0}
                      </strong>
                    </div>
                  </div>

                  {previewRes.by_catalog && Object.keys(previewRes.by_catalog).length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                      {Object.entries(previewRes.by_catalog).map(([k, v]) => (
                        <span key={k} className="pill pill-gray">
                          {CAT_LABEL[k] || k}：{v}
                        </span>
                      ))}
                    </div>
                  )}

                  {previewRes.warnings && previewRes.warnings.length > 0 && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 6,
                        background: "#FFFBEB",
                        border: "1px solid #FDE68A",
                        fontSize: 12,
                        color: "#92400E",
                        display: "flex",
                        flexDirection: "column",
                        gap: 3
                      }}
                    >
                      {previewRes.warnings.map((w, i) => (
                        <div key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <AlertTriangle size={13} />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {previewRes.sample_items.length > 0 && (
                    <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 6 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                        <thead>
                          <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                            <th style={{ padding: "6px 8px" }}>大类</th>
                            <th style={{ padding: "6px 8px" }}>院内码 / 内码</th>
                            <th style={{ padding: "6px 8px" }}>院内名称</th>
                            <th style={{ padding: "6px 8px" }}>国码 / 甲乙丙</th>
                            <th style={{ padding: "6px 8px" }}>预估命中</th>
                          </tr>
                        </thead>
                        <tbody>
                          {previewRes.sample_items.map((it, idx) => (
                            <tr key={`${it.his_item_code}-${idx}`} style={{ borderTop: "1px solid #F1F5F9" }}>
                              <td style={{ padding: "5px 8px" }}>{CAT_LABEL[it.catalog_type] || it.catalog_type}</td>
                              <td style={{ padding: "5px 8px", fontFamily: "monospace" }}>
                                {it.his_item_code}
                                {it.his_fee_item_id && (
                                  <div style={{ color: "var(--text-muted)", fontSize: 10.5 }}>#{it.his_fee_item_id}</div>
                                )}
                              </td>
                              <td style={{ padding: "5px 8px" }}>{it.his_item_name}</td>
                              <td style={{ padding: "5px 8px", fontFamily: "monospace" }}>
                                {it.his_insur_code || "-"}
                                {it.insur_class && (
                                  <span className="pill pill-gray" style={{ marginLeft: 4, fontSize: 10 }}>
                                    {it.insur_class}
                                  </span>
                                )}
                              </td>
                              <td style={{ padding: "5px 8px" }}>
                                <span
                                  className={`pill ${
                                    it.match_level === "L1"
                                      ? "pill-green"
                                      : it.match_level === "L2"
                                        ? "pill-amber"
                                        : "pill-gray"
                                  }`}
                                  style={{ fontSize: 10.5 }}
                                >
                                  {it.match_level}
                                </span>
                                {it.std_name && (
                                  <div style={{ color: "var(--text-muted)", fontSize: 10.5 }}>{it.std_name}</div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Acceptance Report */}
          {runRes && (
            <div
              style={{
                border: `1px solid ${runRes.truncated ? "#FDE68A" : runRes.ok ? "#BBF7D0" : "#FECACA"}`,
                background: runRes.truncated ? "#FFFBEB" : runRes.ok ? "#F0FDF4" : "#FEF2F2",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 8
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700 }}>
                {runRes.truncated ? (
                  <AlertTriangle size={15} color="#B45309" />
                ) : (
                  <CheckCircle2 size={15} color={runRes.ok ? "#059669" : "#DC2626"} />
                )}
                <span>{runRes.truncated ? "部分完成 · 已触达保护上限" : runRes.ok ? "同步完成验收报告" : "同步未完成"}</span>
              </div>
              <div style={{ fontSize: 12, color: "#334155" }}>{runRes.detail}</div>
              {runRes.ok && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, fontSize: 12 }}>
                  <div style={{ padding: 7, borderRadius: 6, background: "#FFFFFF" }}>
                    <div style={{ color: "var(--text-muted)" }}>新增 / 更新</div>
                    <strong className="tabular">{runRes.created} / {runRes.updated}</strong>
                  </div>
                  <div style={{ padding: 7, borderRadius: 6, background: "#FFFFFF" }}>
                    <div style={{ color: "var(--text-muted)" }}>L1 贯通</div>
                    <strong className="tabular" style={{ color: "var(--success)" }}>{runRes.l1_auto_confirmed}</strong>
                  </div>
                  <div style={{ padding: 7, borderRadius: 6, background: "#FFFFFF" }}>
                    <div style={{ color: "var(--text-muted)" }}>L2 高置信</div>
                    <strong className="tabular" style={{ color: "#B45309" }}>{runRes.l2_high_conf}</strong>
                  </div>
                  <div style={{ padding: 7, borderRadius: 6, background: "#FFFFFF" }}>
                    <div style={{ color: "var(--text-muted)" }}>未命中 L4</div>
                    <strong className="tabular">{runRes.l4_unmapped}</strong>
                  </div>
                </div>
              )}
              {runRes.by_catalog && Object.keys(runRes.by_catalog).length > 0 && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                  {Object.entries(runRes.by_catalog).map(([k, v]) => (
                    <span key={k} className="pill pill-gray">
                      {CAT_LABEL[k] || k}：{v}
                    </span>
                  ))}
                  {runRes.duration_ms !== undefined && (
                    <span style={{ color: "var(--text-muted)" }}>
                      耗时 {(runRes.duration_ms / 1000).toFixed(2)}s · {runRes.batches_fetched ?? 1} 批
                    </span>
                  )}
                </div>
              )}
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                {runRes.truncated && runRes.next_cursor && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={syncLoading}
                    onClick={() => void handleRunSync(runRes.next_cursor)}
                  >
                    <RefreshCw size={12} /> 从断点继续拉取（游标 {runRes.next_cursor}）
                  </button>
                )}
                {runRes.ok && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      onClose();
                      onEnterWorkbench(runRes.ds_code || dsCode || "DEFAULT");
                    }}
                  >
                    去智能对码台处理待审项 <ArrowRight size={12} />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            background: "#F8FAFC"
          }}
        >
          {isSyncDone ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={syncLoading || previewLoading}
                onClick={() => void handleRunSync()}
              >
                <RefreshCw size={13} /> 重新拉取
              </button>
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                <CheckCircle2 size={13} /> 完成并关闭
              </button>
            </>
          ) : isSyncTruncated ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={previewLoading || syncLoading}
                onClick={() => void handlePreview()}
              >
                <Eye size={13} /> {previewLoading ? "试拉中..." : "试拉 10 条预览"}
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={onClose}>
                  关闭
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={syncLoading || previewLoading}
                  onClick={() => void handleRunSync(runRes!.next_cursor)}
                >
                  <RefreshCw size={13} /> {syncLoading ? "拉取中..." : "继续拉取剩余项"}
                </button>
              </div>
            </>
          ) : isSyncFailed ? (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={previewLoading || syncLoading}
                onClick={() => void handlePreview()}
              >
                <Eye size={13} /> {previewLoading ? "试拉中..." : "试拉 10 条预览"}
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={onClose}>
                  关闭
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={syncLoading || previewLoading}
                  onClick={() => void handleRunSync()}
                >
                  <RefreshCw size={13} /> {syncLoading ? "同步执行中..." : "重试拉取"}
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-sm"
                disabled={previewLoading || syncLoading}
                onClick={() => void handlePreview()}
              >
                <Eye size={13} /> {previewLoading ? "试拉中..." : "试拉 10 条预览"}
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={onClose}>
                  关闭
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={syncLoading || previewLoading}
                  onClick={() => void handleRunSync()}
                >
                  <Play size={13} /> {syncLoading ? "同步执行中..." : "开始一键同步"}
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </>
  );
};
