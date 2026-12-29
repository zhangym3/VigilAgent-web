import React, { useMemo, useRef, useEffect, useState } from "react";
import { ChevronDown, Search, Settings2 } from "lucide-react";
import { IndicatorConnectionStatus, IndicatorItem } from "./ruleTypes";

interface IndicatorPickerProps {
  value: string;
  indicators: IndicatorItem[];
  onChange: (code: string, item?: IndicatorItem) => void;
  onOpenManager: () => void;
}

const CONN_META: Record<IndicatorConnectionStatus, { color: string; pill: string; label: string; short: string }> = {
  native: { color: "#059669", pill: "pill-green", label: "原生直取", short: "原生" },
  configured: { color: "#2563eb", pill: "pill-blue", label: "已配通", short: "已配通" },
  unconfigured: { color: "#94a3b8", pill: "pill-gray", label: "仅声明(待配取数)", short: "待配置" }
};

function getConnStatus(it?: IndicatorItem): IndicatorConnectionStatus {
  if (!it) return "unconfigured";
  if (it.connection_status) return it.connection_status;
  if (it.source_kind === "engine_native") return "native";
  if (it.is_connected || it.resolver?.mode) return "configured";
  return "unconfigured";
}

function resolverHint(it: IndicatorItem): string {
  const r = it.resolver;
  if (!r || !r.mode) return it.source_label;
  if (r.mode === "native") return "原生直取";
  if (r.mode === "request_path") return `入参:${(r.aliases || []).slice(0, 2).join("/")}`;
  if (r.mode === "contract_agg") return `契约:${r.contract_code}.${r.agg}`;
  if (r.mode === "dataset_col") return `数据集:${r.dataset_code}.${r.column_name}`;
  return it.source_label;
}

export const IndicatorPicker: React.FC<IndicatorPickerProps> = ({
  value,
  indicators,
  onChange,
  onOpenManager
}) => {
  const [open, setOpen] = useState(false);
  const [kw, setKw] = useState("");
  const [connFilter, setConnFilter] = useState<string>("");
  const [onlyConnected, setOnlyConnected] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const selected = useMemo(() => indicators.find((i) => i.code === value), [indicators, value]);

  const counts = useMemo(() => {
    let native = 0;
    let configured = 0;
    let unconfigured = 0;
    for (const it of indicators) {
      const cs = getConnStatus(it);
      if (cs === "native") native += 1;
      else if (cs === "configured") configured += 1;
      else unconfigured += 1;
    }
    return { native, configured, unconfigured };
  }, [indicators]);

  const { nativeList, configuredList, unconfiguredList } = useMemo(() => {
    const q = kw.trim().toLowerCase();
    const matched = indicators.filter((it) => {
      const cs = getConnStatus(it);
      if (onlyConnected && cs === "unconfigured") return false;
      if (connFilter && cs !== connFilter) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.code.toLowerCase().includes(q) ||
        it.category.toLowerCase().includes(q)
      );
    });
    return {
      nativeList: matched.filter((i) => getConnStatus(i) === "native"),
      configuredList: matched.filter((i) => getConnStatus(i) === "configured"),
      unconfiguredList: matched.filter((i) => getConnStatus(i) === "unconfigured").slice(0, 100)
    };
  }, [indicators, kw, connFilter, onlyConnected]);

  const selStatus = getConnStatus(selected);
  const dot = selected ? CONN_META[selStatus] : { color: "#94a3b8", pill: "pill-gray", label: "历史", short: "历史" };

  return (
    <div ref={wrapRef} style={{ position: "relative", flex: "1 1 170px", minWidth: 145, maxWidth: 230 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="input"
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          padding: "4px 8px",
          fontSize: 12,
          cursor: "pointer",
          textAlign: "left"
        }}
        title={selected ? `${selected.name} (${selected.code}) · ${dot.label}` : value}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: dot.color, flexShrink: 0 }} />
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>
            {selected ? selected.name : value || "选择指标"}
          </span>
        </span>
        <ChevronDown size={13} style={{ color: "#94a3b8", flexShrink: 0 }} />
      </button>

      {open && (
        <div
          className="card"
          style={{
            position: "absolute",
            top: "calc(100% + 4px)",
            left: 0,
            width: "min(420px, 88vw)",
            zIndex: 120,
            padding: 8,
            boxShadow: "0 18px 44px rgba(15, 23, 42, 0.18)",
            display: "flex",
            flexDirection: "column",
            gap: 7
          }}
        >
          <div style={{ position: "relative" }}>
            <Search size={13} style={{ position: "absolute", left: 8, top: 8, color: "#94a3b8" }} />
            <input
              autoFocus
              className="input"
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder={`搜索中文名 / 变量码 / 分类（共 ${indicators.length} 指标）...`}
              style={{ width: "100%", paddingLeft: 26, fontSize: 12, height: 30 }}
            />
          </div>

          <div className="rs-chip-row" style={{ flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              className={`rs-chip ${!connFilter && !onlyConnected ? "active" : ""}`}
              style={{ fontSize: 10.5, padding: "2px 8px" }}
              onClick={() => {
                setConnFilter("");
                setOnlyConnected(false);
              }}
            >
              全部 ({indicators.length})
            </button>
            {counts.native > 0 && (
              <button
                type="button"
                className={`rs-chip ${connFilter === "native" ? "active" : ""}`}
                style={{ fontSize: 10.5, padding: "2px 8px" }}
                onClick={() => {
                  setConnFilter(connFilter === "native" ? "" : "native");
                  setOnlyConnected(false);
                }}
              >
                <span style={{ color: "#059669" }}>●</span> 原生直取 ({counts.native})
              </button>
            )}
            <button
              type="button"
              className={`rs-chip ${connFilter === "configured" ? "active" : ""}`}
              style={{ fontSize: 10.5, padding: "2px 8px" }}
              onClick={() => {
                setConnFilter(connFilter === "configured" ? "" : "configured");
                setOnlyConnected(false);
              }}
            >
              <span style={{ color: "#2563eb" }}>●</span> 已配通 ({counts.configured})
            </button>
            <button
              type="button"
              className={`rs-chip ${connFilter === "unconfigured" ? "active" : ""}`}
              style={{ fontSize: 10.5, padding: "2px 8px" }}
              onClick={() => {
                setConnFilter(connFilter === "unconfigured" ? "" : "unconfigured");
                setOnlyConnected(false);
              }}
            >
              <span style={{ color: "#94a3b8" }}>●</span> 仅声明 ({counts.unconfigured})
            </button>
            <label
              style={{
                marginLeft: "auto",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontSize: 10.5,
                color: "#1e40af",
                fontWeight: 600,
                cursor: "pointer"
              }}
            >
              <input
                type="checkbox"
                checked={onlyConnected}
                onChange={(e) => {
                  setOnlyConnected(e.target.checked);
                  if (e.target.checked && connFilter === "unconfigured") setConnFilter("");
                }}
              />
              仅看已连通
            </label>
          </div>

          <div style={{ maxHeight: 280, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
            {nativeList.length > 0 && (
              <>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#059669", padding: "3px 6px" }}>
                  🟢 原生直取（引擎内零 IO 开箱即用 · {nativeList.length}）
                </div>
                {nativeList.map((it) => (
                  <div
                    key={it.code}
                    onClick={() => {
                      onChange(it.code, it);
                      setOpen(false);
                    }}
                    style={{
                      padding: "5px 8px",
                      borderRadius: 6,
                      cursor: "pointer",
                      background: it.code === value ? "#eff6ff" : "transparent",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: it.code === value ? 700 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {it.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>
                        {it.code} · {it.category}
                      </div>
                    </div>
                    <span className="pill pill-green" style={{ fontSize: 9.5, padding: "0 5px", flexShrink: 0 }}>
                      原生直取
                    </span>
                  </div>
                ))}
              </>
            )}

            {configuredList.length > 0 && (
              <>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#2563eb", padding: "6px 6px 3px" }}>
                  🔵 已配通（已绑定声明式取数规则 · {configuredList.length}）
                </div>
                {configuredList.map((it) => (
                  <div
                    key={it.code}
                    onClick={() => {
                      onChange(it.code, it);
                      setOpen(false);
                    }}
                    style={{
                      padding: "5px 8px",
                      borderRadius: 6,
                      cursor: "pointer",
                      background: it.code === value ? "#eff6ff" : "transparent",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: it.code === value ? 700 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {it.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>
                        {it.code} · {resolverHint(it)}
                      </div>
                    </div>
                    <span className="pill pill-blue" style={{ fontSize: 9.5, padding: "0 5px", flexShrink: 0 }}>
                      已配通
                    </span>
                  </div>
                ))}
              </>
            )}

            {unconfiguredList.length > 0 && (
              <>
                <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", padding: "6px 6px 3px" }}>
                  ⚪ 仅声明 / 待配取数（按常用度排序 · 显示前 {unconfiguredList.length}）
                </div>
                {unconfiguredList.map((it) => (
                  <div
                    key={it.code}
                    onClick={() => {
                      onChange(it.code, it);
                      setOpen(false);
                    }}
                    style={{
                      padding: "5px 8px",
                      borderRadius: 6,
                      cursor: "pointer",
                      background: it.code === value ? "#eff6ff" : "transparent",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 12, fontWeight: it.code === value ? 700 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {it.name}
                      </div>
                      <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>
                        {it.code} · {it.category}{it.usage_count > 0 ? ` · 引用${it.usage_count}次` : ""}
                      </div>
                    </div>
                    <span className="pill pill-gray" style={{ fontSize: 9.5, padding: "0 5px", flexShrink: 0 }}>
                      待配取数
                    </span>
                  </div>
                ))}
              </>
            )}

            {nativeList.length === 0 && configuredList.length === 0 && unconfiguredList.length === 0 && (
              <div style={{ padding: 14, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                无匹配指标，可点击下方「管理/配取数」创建或绑定取数规则
              </div>
            )}
          </div>

          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 6, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
              已连通 {counts.native + counts.configured} / 共 {indicators.length}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "3px 8px", fontSize: 11.5, color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
              onClick={() => {
                setOpen(false);
                onOpenManager();
              }}
            >
              <Settings2 size={12} /> 管理 / 配取数规则
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
