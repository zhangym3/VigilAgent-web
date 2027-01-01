import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, ShieldCheck, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CatalogTargetTypeItem,
  FORM_CATALOG_OPTIONS,
  HisResetRes,
  HisSourceSummary,
  HisSyncStatusRes
} from "./catalogTypes";

const ALL_DS_CODE = "__ALL__";
const CLEAR_ALL_CONFIRM = "CLEAR_ALL";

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
  const [dsCode, setDsCode] = useState(ALL_DS_CODE);
  const [catFilter, setCatFilter] = useState("");
  const [clearScope, setClearScope] = useState<"all" | "unconfirmed_only">("all");
  const [confirmInput, setConfirmInput] = useState("");

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<HisResetRes | null>(null);
  const [localError, setLocalError] = useState("");
  const prevOpenRef = useRef(false);

  const { dsEntries, totalAll, confirmedAll } = useMemo(() => {
    const dsMap = new Map<string, { name: string; total: number; confirmed: number }>();
    let tAll = 0;
    let cAll = 0;
    for (const s of summaries) {
      const label =
        s.source_ds_code === "DEFAULT"
          ? "系统默认 · 历史/离线导入"
          : s.ds_name || s.source_ds_code;
      dsMap.set(s.source_ds_code, {
        name: label,
        total: s.total,
        confirmed: s.confirmed_count
      });
      tAll += s.total || 0;
      cAll += s.confirmed_count || 0;
    }
    for (const d of datasources) {
      if (!dsMap.has(d.ds_code)) {
        dsMap.set(d.ds_code, { name: d.ds_name || d.ds_code, total: 0, confirmed: 0 });
      }
    }
    if (syncStatus?.ds_code && !dsMap.has(syncStatus.ds_code)) {
      dsMap.set(syncStatus.ds_code, {
        name: syncStatus.ds_name || syncStatus.ds_code,
        total: 0,
        confirmed: 0
      });
    }
    return {
      dsEntries: Array.from(dsMap.entries()),
      totalAll: tAll,
      confirmedAll: cAll
    };
  }, [summaries, datasources, syncStatus?.ds_code, syncStatus?.ds_name]);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setDsCode(defaultDsCode || ALL_DS_CODE);
    setCatFilter("");
    setClearScope("all");
    setConfirmInput("");
    setResult(null);
    setLocalError("");
  }, [open, defaultDsCode]);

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

  const isAll = dsCode === ALL_DS_CODE;
  const expectedConfirm = isAll ? CLEAR_ALL_CONFIRM : dsCode;
  const matchedEntry = dsEntries.find(([code]) => code === dsCode)?.[1];
  const curTotal = isAll ? totalAll : matchedEntry?.total ?? 0;
  const curConfirmed = isAll ? confirmedAll : matchedEntry?.confirmed ?? 0;
  const curLabel = isAll
    ? "全部数据源（本院 HIS 编码库）"
    : matchedEntry?.name
      ? `${matchedEntry.name} (${dsCode})`
      : dsCode;

  const canClear = confirmInput.trim() === expectedConfirm && expectedConfirm.length > 0;

  const executeClear = async () => {
    setBusy(true);
    setResult(null);
    setLocalError("");
    try {
      const res = await apiFetch<HisResetRes>("/api/v1/catalog/reset-his", {
        method: "POST",
        body: JSON.stringify({
          mode: "clear_only",
          ds_code: dsCode,
          catalog_type: catFilter || undefined,
          clear_scope: clearScope,
          confirm_ds_code: confirmInput.trim()
        })
      });
      setResult(res);
      if (res.ok) {
        setConfirmInput("");
        onCompleted(res);
      } else if (res.detail) {
        setLocalError(res.detail);
        onError(res.detail);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "清空失败";
      setLocalError(msg);
      onError(msg);
    } finally {
      setBusy(false);
    }
  };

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
        aria-label="清空 HIS 编码"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(540px, 95vw)",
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
              <Trash2 size={16} color="#DC2626" />
              <strong style={{ fontSize: 15, color: "#0F172A" }}>清空 HIS 编码</strong>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
              独立于「拉取同步」：仅清理 <code>item_mapping</code>，清空后可随时按真实数据源重新拉取。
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
              国家标准编码库、目录大类树、规则绑定关系、双轨编码桥、科室字典。
            </div>
          </div>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>清空目标数据源</span>
            <select
              className="select"
              value={dsCode}
              onChange={(e) => {
                setDsCode(e.target.value);
                setConfirmInput("");
                setResult(null);
                setLocalError("");
              }}
            >
              <option value={ALL_DS_CODE}>
                全部数据源（全量清空本院 HIS 编码）— 共 {totalAll.toLocaleString()} 条（已贯通 {confirmedAll.toLocaleString()}）
              </option>
              {dsEntries.map(([code, info]) => (
                <option key={code} value={code}>
                  {info.name} ({code}) — 现有 {info.total.toLocaleString()} 条（已贯通 {info.confirmed.toLocaleString()}）
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>限定大类（可选）</span>
            <select className="select" value={catFilter} onChange={(e) => setCatFilter(e.target.value)}>
              <option value="">全部大类</option>
              {activeTypeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>清除范围</span>
            <select
              className="select"
              value={clearScope}
              onChange={(e) => setClearScope(e.target.value as typeof clearScope)}
            >
              <option value="all">全部记录（彻底清场，含已贯通）</option>
              <option value="unconfirmed_only">仅清空未对码与待审，保留已贯通记录</option>
            </select>
          </label>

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
            当前选定范围：<strong>{curLabel}</strong>，共{" "}
            <strong className="tabular">{curTotal.toLocaleString()}</strong> 条编码，其中已贯通{" "}
            <strong className="tabular">{curConfirmed.toLocaleString()}</strong> 条。清空操作不可撤销，请二次确认。
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 600 }}>
                请输入 <code style={{ color: "#DC2626", fontFamily: "monospace" }}>{expectedConfirm}</code> 以确认清空
              </span>
              {!isAll && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={() => setConfirmInput(expectedConfirm)}
                >
                  <Copy size={11} /> 点击填入编码
                </button>
              )}
            </div>
            <input
              className="input"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder={`输入 ${expectedConfirm}`}
              style={{ fontFamily: "monospace" }}
            />
          </div>

          {localError && !result && (
            <div
              style={{
                borderRadius: 10,
                padding: 12,
                border: "1px solid #FECACA",
                background: "#FEF2F2",
                color: "#991B1B",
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

          {result && (
            <div
              style={{
                borderRadius: 10,
                padding: 12,
                border: `1px solid ${result.ok ? "#BBF7D0" : "#FECACA"}`,
                background: result.ok ? "#F0FDF4" : "#FEF2F2",
                display: "flex",
                flexDirection: "column",
                gap: 6,
                fontSize: 12
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}>
                {result.ok ? (
                  <CheckCircle2 size={15} color="#059669" />
                ) : (
                  <AlertTriangle size={15} color="#DC2626" />
                )}
                <span>{result.ok ? "已清空目标编码" : "清空失败"}</span>
              </div>
              <div>{result.detail}</div>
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
          {result?.ok ? (
            <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
              <CheckCircle2 size={13} /> 完成并关闭
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-sm" onClick={onClose}>
                关闭
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: canClear ? "#DC2626" : "#F1F5F9",
                  color: canClear ? "#FFFFFF" : "#94A3B8",
                  borderColor: canClear ? "#DC2626" : "#E2E8F0"
                }}
                disabled={busy || !canClear}
                onClick={() => void executeClear()}
              >
                <Trash2 size={13} /> {busy ? "清空中..." : isAll ? "确认全量清空" : "确认清空该数据源"}
              </button>
            </>
          )}
        </div>
      </aside>
    </>
  );
};
