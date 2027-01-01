import React, { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Search, X } from "lucide-react";
import { DataFeatureItem, StdItemCatalogEntry } from "./hisBridgeTypes";

interface StdItemComboboxProps {
  open: boolean;
  anchorRect: DOMRect | null;
  value: string;
  defaultStd?: string;
  domain: string;
  domainLabel?: string;
  catalog: StdItemCatalogEntry[];
  features: DataFeatureItem[];
  onClose: () => void;
  /** `null` = restore inherited default, `""` = explicitly clear (internal-only), string = set/override */
  onSelect: (code: string | null) => void;
}

export const StdItemCombobox: React.FC<StdItemComboboxProps> = ({
  open,
  anchorRect,
  value,
  defaultStd,
  domain,
  domainLabel,
  catalog,
  features,
  onClose,
  onSelect
}) => {
  const [kw, setKw] = useState("");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setKw("");
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("mousedown", onDocClick);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose]);

  const mergedItems = useMemo(() => {
    const out: StdItemCatalogEntry[] = [];
    const seen = new Set<string>();
    for (const it of catalog) {
      if (!it.code || seen.has(it.code)) continue;
      seen.add(it.code);
      out.push(it);
    }
    for (const f of features) {
      const code = (f.feature_code || "").trim();
      if (!code || seen.has(code)) continue;
      seen.add(code);
      out.push({
        code,
        name: f.feature_name || code,
        group: code.startsWith("STD_") ? "std" : "custom",
        domain: "DOM_CUSTOM",
        data_type: f.data_type || "string",
        consumers: code.startsWith("STD_") ? "平台标准投影" : "租户扩展规则指标"
      });
    }
    return out;
  }, [catalog, features]);

  const groups = useMemo(() => {
    const q = kw.trim().toLowerCase();
    const match = (it: StdItemCatalogEntry) =>
      !q ||
      it.code.toLowerCase().includes(q) ||
      it.name.toLowerCase().includes(q) ||
      it.domain.toLowerCase().includes(q) ||
      (it.consumers || "").toLowerCase().includes(q);

    const stdGroup = mergedItems
      .filter((it) => it.group === "std" && match(it))
      .sort((a, b) => (a.domain === domain ? -1 : 0) - (b.domain === domain ? -1 : 0));
    const ruleGroup = mergedItems.filter((it) => it.group === "rule" && match(it));
    const customGroup = mergedItems.filter((it) => it.group === "custom" && match(it));
    return { stdGroup, ruleGroup, customGroup };
  }, [mergedItems, kw, domain]);

  const customExact = kw.trim();
  const hasExactMatch = customExact
    ? mergedItems.some((it) => it.code.toLowerCase() === customExact.toLowerCase())
    : true;

  if (!open) return null;

  const popW = Math.min(380, window.innerWidth - 16);
  let left = 24;
  let top = 120;
  if (anchorRect) {
    left = Math.min(Math.max(8, anchorRect.left), window.innerWidth - popW - 8);
    const spaceBelow = window.innerHeight - anchorRect.bottom;
    top = spaceBelow > 370 ? anchorRect.bottom + 6 : Math.max(8, anchorRect.top - 370);
  }

  const renderGroup = (title: string, items: StdItemCatalogEntry[], highlightDomain = false) => {
    if (items.length === 0) return null;
    return (
      <div className="std-pop-group">
        <div className="std-pop-group-title">{title}</div>
        {items.map((it) => {
          const selected = it.code === value;
          const isRec = highlightDomain && it.domain === domain;
          return (
            <button
              key={it.code}
              type="button"
              className={`std-pop-item ${selected ? "selected" : ""}`}
              onClick={() => {
                onSelect(defaultStd && it.code === defaultStd ? null : it.code);
                onClose();
              }}
            >
              <div className="std-pop-item-top">
                <span className="std-pop-item-name">{it.name}</span>
                {isRec && <span className="pill pill-green std-pop-rec">本域推荐</span>}
              </div>
              <div className="std-pop-item-sub">
                <code className="std-pop-code">{it.code}</code>
                <span>{it.consumers}</span>
              </div>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div
      ref={popRef}
      className="std-popover"
      style={{ width: popW, left, top }}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="std-pop-head">
        <div className="std-pop-head-row">
          <strong>选择对外标准项 / 规则变量 (std_item)</strong>
          <button type="button" className="std-pop-close" onClick={onClose} title="关闭">
            <X size={13} />
          </button>
        </div>
        <div className="std-pop-search-wrap">
          <Search size={13} className="std-pop-search-icon" />
          <input
            ref={inputRef}
            className="input"
            style={{ padding: "5px 8px 5px 28px", fontSize: 12 }}
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            placeholder="搜索中文名、STD_ 代码或规则指标..."
          />
        </div>
      </div>

      <div className="std-pop-list">
        {!hasExactMatch && customExact && (
          <button
            type="button"
            className="std-pop-item custom-create"
            onClick={() => {
              onSelect(customExact);
              onClose();
            }}
          >
            <span className="std-pop-item-name">
              使用自定义编码 <code>"{customExact}"</code>
            </span>
            <span className="std-pop-item-sub">按输入值直接覆盖 std_item</span>
          </button>
        )}
        {renderGroup(
          `1. 平台标准数据项 (STD_*${domainLabel ? ` · ${domainLabel}置顶` : ""})`,
          groups.stdGroup,
          true
        )}
        {renderGroup("2. 规则引擎原生指标 (CANONICAL_FIELDS)", groups.ruleGroup)}
        {renderGroup("3. 租户扩展指标 (data_feature)", groups.customGroup)}
        {groups.stdGroup.length === 0 &&
          groups.ruleGroup.length === 0 &&
          groups.customGroup.length === 0 &&
          hasExactMatch && (
            <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
              未找到匹配「{kw}」的标准项
            </div>
          )}
      </div>

      <div className="std-pop-foot">
        <button
          type="button"
          className="btn btn-sm"
          style={{ fontSize: 11.5 }}
          onClick={() => {
            onSelect("");
            onClose();
          }}
        >
          清空 / 仅内部使用
        </button>
        {defaultStd && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ fontSize: 11.5, color: "var(--primary)" }}
            onClick={() => {
              onSelect(null);
              onClose();
            }}
          >
            <RotateCcw size={11} /> 还原内置默认 ({defaultStd})
          </button>
        )}
      </div>
    </div>
  );
};
