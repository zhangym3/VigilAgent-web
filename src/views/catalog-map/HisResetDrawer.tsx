import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RotateCcw, ShieldCheck, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CatalogTargetTypeItem,
  FORM_CATALOG_OPTIONS,
  HisResetRes,
  HisSourceSummary,
  HisSyncStatusRes
} from "./catalogTypes";

interface HisResetDrawerProps {
  open: boolean;
  syncStatus: HisSyncStatusRes | null;
  summaries: HisSourceSummary[];
  datasources: Array<{ ds_code: string; ds_name: string }>;
  catalogTypes?: CatalogTargetTypeItem[];
  defaultDsCode?: string;
  onClose: () => void;
  onCompleted: (res: HisResetRes) => void;
  onError: (msg: string) => void;
}

export const HisResetDrawer: React.FC<HisResetDrawerProps> = ({
  open,
  syncStatus,
  summaries,
  datasources,
  catalogTypes,
  defaultDsCode,
  onClose,
  onCompleted,
  onError
}) => {
  const [mode, setMode] = useState<"reinit" | "clear_only">("reinit");
  const [dsCode, setDsCode] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [limitMode, setLimitMode] = useState<"50000" | "100000" | "unlimited">("50000");
  const [preserveManual, setPreserveManual] = useState(true);
  const [autoConfirmL1, setAutoConfirmL1] = useState(true);
  const [clearScope, setClearScope] = useState<"all" | "unconfirmed_only">("all");
  const [confirmInput, setConfirmInput] = useState("");

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HisResetRes | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode("reinit");
    setDsCode(defaultDsCode || syncStatus?.ds_code || summaries[0]?.source_ds_code || datasources[0]?.ds_code || "DEFAULT");
    setConfirmInput("");
    setResult(null);
  }, [open, defaultDsCode, syncStatus?.ds_code, summaries, datasources]);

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

  const dsMap = new Map<string, { name: string; total: number; confirmed: number }>();
  for (const s of summaries) {
    dsMap.set(s.source_ds_code, {
      name: s.ds_name || s.source_ds_code,
      total: s.total,
      confirmed: s.confirmed_count
    });
  }
  for (const d of datasources) {
    if (!dsMap.has(d.ds_code)) dsMap.set(d.ds_code, { name: d.ds_name || d.ds_code, total: 0, confirmed: 0 });
  }
  if (syncStatus?.ds_code && !dsMap.has(syncStatus.ds_code)) {
    dsMap.set(syncStatus.ds_code, { name: syncStatus.ds_name || syncStatus.ds_code, total: 0, confirmed: 0 });
  }
  if (dsMap.size === 0) dsMap.set("DEFAULT", { name: "系统默认", total: 0, confirmed: 0 });
  const dsEntries = Array.from(dsMap.entries());
  const curSummary = dsMap.get(dsCode) || { name: dsCode, total: 0, confirmed: 0 };

  const executeReset = async (overrideUnlimited?: boolean) => {
    setBusy(true);
    setResult(null);
    try {
      const useUnlimited = overrideUnlimited ?? limitMode === "unlimited";
      const res = await apiFetch<HisResetRes>("/api/v1/catalog/reset-his", {
        method: "POST",
        body: JSON.stringify({
          mode,
          ds_code: dsCode,
          contract_code: syncStatus?.contract_code || "item_catalog",
          catalog_type: catFilter || undefined,
          batch_size: 2000,
          max_total: useUnlimited ? 200000 : Number(limitMode),
          unlimited: useUnlimited,
          auto_confirm_l1: autoConfirmL1,
          preserve_manual_confirmed: preserveManual,
          clear_scope: clearScope,
          confirm_ds_code: mode === "clear_only" ? confirmInput.trim() : undefined
        })
      });
      setResult(res);
      if (res.ok) {
        onCompleted(res);
      } else if (res.aborted_reason !== "truncated_exceeds_limit" && res.detail) {
        onError(res.detail);
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "执行失败");
    } finally {
      setBusy(false);
    }
  };

  const canClear = confirmInput.trim() === dsCode && dsCode.length > 0;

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
        aria-label="重新初始化或清除 HIS 编码"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(560px, 95vw)",
          background: "#FFFFFF",
          borderLeft: "1px solid #E2E8F0",
          boxShadow: "-12px 0 36px rgba(15, 23, 42, 0.16)",
          zIndex: 1150,
          display: "flex",
          flexDirection: "column"
        }}
      >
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
              <RotateCcw size={16} color="#DC2626" />
              <strong style={{ fontSize: 15, color: "#0F172A" }}>重新初始化 / 清除数据</strong>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
              仅作用于所选数据源的 HIS 编码库（<code>item_mapping</code>）。
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="关闭">
            <X size={14} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 18px", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Asset Safety Callout */}
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "#F0FDF4",
              border: "1px solid #BBF7D0",
              fontSize: 12,
              color: "#166534",
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              lineHeight: 1.55
            }}
          >
            <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>资产隔离保护：</strong>以下核心资产<strong>绝不会被删除或修改</strong>：
              国家标准编码库、目录大类树、规则绑定关系、双轨编码桥。
            </div>
          </div>

          {/* Mode Tabs */}
          <div className="va-seg" style={{ display: "flex", width: "100%" }}>
            <button
              type="button"
              className={`va-seg-btn ${mode === "reinit" ? "active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode("reinit");
                setResult(null);
              }}
            >
              先拉后清 · 重新初始化（推荐）
            </button>
            <button
              type="button"
              className={`va-seg-btn ${mode === "clear_only" ? "active" : ""}`}
              style={{ flex: 1 }}
              onClick={() => {
                setMode("clear_only");
                setResult(null);
              }}
            >
              仅清空现有数据（清演示库）
            </button>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>目标数据源 (source_ds_code)</span>
            <select
              className="select"
              value={dsCode}
              onChange={(e) => {
                setDsCode(e.target.value);
                setConfirmInput("");
              }}
            >
              {dsEntries.map(([code, info]) => (
                <option key={code} value={code}>
                  {info.name} ({code}) — 现有 {info.total.toLocaleString()} 条（已贯通 {info.confirmed.toLocaleString()}）
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>范围大类（可选）</span>
            <select className="select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="">该数据源全部大类</option>
              {activeTypeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          {mode === "reinit" ? (
            <>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#EFF6FF",
                  border: "1px solid #BFDBFE",
                  fontSize: 12,
                  color: "#1E40AF",
                  lineHeight: 1.55
                }}
              >
                <strong>先拉后清铁律：</strong>系统会先完整拉取新数据并确认<strong>未触达上限（已拉全）</strong>，才会同事务清理旧数据并写入新数据；若中途失败或超限，原库 100% 不动。
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>拉取保护上限</span>
                <select
                  className="select"
                  value={limitMode}
                  onChange={(e) => setLimitMode(e.target.value as typeof limitMode)}
                >
                  <option value="50000">50,000 条（默认）</option>
                  <option value="100000">100,000 条（超大医院）</option>
                  <option value="unlimited">不限全量（安全顶 20 万）</option>
                </select>
              </label>

              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input type="checkbox" checked={preserveManual} onChange={(e) => setPreserveManual(e.target.checked)} />
                  <span>继承保留原有已确认的人工对码结果（同大类同院内码自动回填）</span>
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input type="checkbox" checked={autoConfirmL1} onChange={(e) => setAutoConfirmL1(e.target.checked)} />
                  <span>新增项目 L1 精确命中自动确认贯通</span>
                </label>
              </div>
            </>
          ) : (
            <>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#FEF2F2",
                  border: "1px solid #FECACA",
                  fontSize: 12,
                  color: "#991B1B",
                  lineHeight: 1.6
                }}
              >
                当前数据源 <strong>{dsCode}</strong> 共有 <strong>{curSummary.total.toLocaleString()}</strong> 条编码，其中已贯通{" "}
                <strong>{curSummary.confirmed.toLocaleString()}</strong> 条。清空操作不可撤销，请确认范围后输入数据源编码。
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>清除范围</span>
                <select
                  className="select"
                  value={clearScope}
                  onChange={(e) => setClearScope(e.target.value as typeof clearScope)}
                >
                  <option value="all">全部记录（适合清场 DEFAULT 演示库）</option>
                  <option value="unconfirmed_only">仅清空未对码与待审，保留已贯通记录</option>
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>
                  请输入目标数据源编码 <code style={{ color: "#DC2626" }}>{dsCode}</code> 以确认删除
                </span>
                <input
                  className="input"
                  value={confirmInput}
                  onChange={(e) => setConfirmInput(e.target.value)}
                  placeholder={`输入 ${dsCode}`}
                />
              </label>
            </>
          )}

          {result && (
            <div
              style={{
                borderRadius: 10,
                padding: 12,
                border: `1px solid ${result.aborted_reason === "truncated_exceeds_limit" ? "#FDE68A" : result.ok ? "#BBF7D0" : "#FECACA"}`,
                background: result.aborted_reason === "truncated_exceeds_limit" ? "#FFFBEB" : result.ok ? "#F0FDF4" : "#FEF2F2",
                display: "flex",
                flexDirection: "column",
                gap: 8,
                fontSize: 12
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}>
                {result.ok ? (
                  <CheckCircle2 size={15} color="#059669" />
                ) : (
                  <AlertTriangle size={15} color={result.aborted_reason === "truncated_exceeds_limit" ? "#B45309" : "#DC2626"} />
                )}
                <span>
                  {result.ok
                    ? result.mode === "reinit"
                      ? "重新初始化完成"
                      : "已清空目标数据"
                    : "已安全中止（原库未作修改）"}
                </span>
              </div>
              <div>{result.detail}</div>
              {result.aborted_reason === "truncated_exceeds_limit" && (
                <div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setLimitMode("unlimited");
                      void executeReset(true);
                    }}
                  >
                    切为「不限全量」重新执行
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
            background: "#F8FAFC"
          }}
        >
          <button type="button" className="btn btn-sm" onClick={onClose}>
            关闭
          </button>
          {mode === "reinit" ? (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || !syncStatus?.configured}
              onClick={() => void executeReset()}
            >
              <RotateCcw size={13} /> {busy ? "拉取并初始化中..." : "先拉后清并重新初始化"}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                background: canClear ? "#DC2626" : "#F1F5F9",
                color: canClear ? "#FFFFFF" : "#94A3B8",
                borderColor: canClear ? "#DC2626" : "#E2E8F0"
              }}
              disabled={busy || !canClear}
              onClick={() => void executeReset()}
            >
              <Trash2 size={13} /> {busy ? "清空中..." : "确认清空目标数据"}
            </button>
          )}
        </div>
      </aside>
    </>
  );
};
