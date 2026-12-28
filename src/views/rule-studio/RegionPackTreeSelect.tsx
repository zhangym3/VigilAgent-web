import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronRight, Search } from "lucide-react";
import { RULE_TIER_META, RegionPackItem, RuleTier } from "./ruleTypes";

export interface RegionPackSelection {
  rule_tier: RuleTier;
  region_pack: string | null;
  region_pack_name: string | null;
}

export interface RegionPackTreeSelectProps {
  value: {
    rule_tier: RuleTier;
    region_pack?: string | null;
    region_pack_name?: string | null;
  };
  packs: RegionPackItem[];
  onChange: (next: RegionPackSelection) => void;
  disabled?: boolean;
  variant?: "pill" | "input" | "compact";
  prefix?: string;
  width?: number | string;
  align?: "left" | "right";
  ariaLabel?: string;
  title?: string;
}

const POPOVER_WIDTH = 300;
const POPOVER_MAX_HEIGHT = 360;

export const RegionPackTreeSelect: React.FC<RegionPackTreeSelectProps> = ({
  value,
  packs,
  onChange,
  disabled = false,
  variant = "input",
  prefix = "",
  width,
  align = "left",
  ariaLabel,
  title
}) => {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; maxHeight: number } | null>(null);

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const ruleTier: RuleTier =
    value.rule_tier === "province" || value.rule_tier === "city" || value.rule_tier === "national"
      ? value.rule_tier
      : "hospital";
  const selectedCode = ruleTier === "province" || ruleTier === "city" ? value.region_pack || null : null;
  const tierMeta = RULE_TIER_META[ruleTier];

  const activePacks = useMemo(() => {
    return [...packs]
      .filter((p) => p.status === "active")
      .sort((a, b) => {
        const so = (a.sort_order ?? 999) - (b.sort_order ?? 999);
        if (so !== 0) return so;
        return a.pack_code.localeCompare(b.pack_code);
      });
  }, [packs]);

  const packByCode = useMemo(() => {
    const map = new Map<string, RegionPackItem>();
    for (const p of packs) map.set(p.pack_code, p);
    return map;
  }, [packs]);

  const tree = useMemo(() => {
    const provinces = activePacks.filter((p) => p.tier === "province");
    const provSet = new Set(provinces.map((p) => p.pack_code));
    const childrenByProv = new Map<string, RegionPackItem[]>();
    const orphanCities: RegionPackItem[] = [];

    for (const p of activePacks) {
      if (p.tier !== "city") continue;
      if (p.parent_pack_code && provSet.has(p.parent_pack_code)) {
        const list = childrenByProv.get(p.parent_pack_code) || [];
        list.push(p);
        childrenByProv.set(p.parent_pack_code, list);
      } else {
        orphanCities.push(p);
      }
    }

    return { provinces, childrenByProv, orphanCities };
  }, [activePacks]);

  const q = search.trim().toLowerCase();

  const matchesText = useCallback(
    (texts: Array<string | null | undefined>) => {
      if (!q) return true;
      return texts.some((t) => (t || "").toLowerCase().includes(q));
    },
    [q]
  );

  const showHospital = matchesText(["院内", "本院", "hospital", "独立包"]);
  const showNational = matchesText(["国家", "国家通用", "national", "独立包"]);

  const visibleProvinces = useMemo(() => {
    return tree.provinces
      .map((prov) => {
        const allChildren = tree.childrenByProv.get(prov.pack_code) || [];
        const provMatches = matchesText([prov.pack_name, prov.pack_code, prov.admdvs]);
        const matchedChildren = q
          ? allChildren.filter((c) => matchesText([c.pack_name, c.pack_code, c.admdvs]))
          : allChildren;
        if (q && !provMatches && matchedChildren.length === 0) {
          return null;
        }
        return {
          prov,
          children: q ? (provMatches && matchedChildren.length === 0 ? allChildren : matchedChildren) : allChildren
        };
      })
      .filter((item): item is { prov: RegionPackItem; children: RegionPackItem[] } => item !== null);
  }, [tree, q, matchesText]);

  const visibleOrphans = useMemo(() => {
    if (!q) return tree.orphanCities;
    return tree.orphanCities.filter((c) => matchesText([c.pack_name, c.pack_code, c.admdvs]));
  }, [tree.orphanCities, q, matchesText]);

  const selectedMeta = selectedCode ? packByCode.get(selectedCode) : undefined;
  const selectedIsArchivedOrMissing = Boolean(
    (ruleTier === "province" || ruleTier === "city") &&
      selectedCode &&
      !activePacks.some((p) => p.pack_code === selectedCode)
  );
  const selectedName = selectedMeta?.pack_name || value.region_pack_name || selectedCode || "";

  const displayLabel = useMemo(() => {
    if (ruleTier === "hospital") {
      return `${prefix}${variant === "input" ? "院内（本院独有）" : "院内"}`;
    }
    if (ruleTier === "national") {
      return `${prefix}国家通用`;
    }
    const short = tierMeta.shortLabel;
    if (variant === "input" && ruleTier === "city" && selectedMeta?.parent_pack_code) {
      const parentName = packByCode.get(selectedMeta.parent_pack_code)?.pack_name;
      if (parentName) return `${prefix}${parentName} / ${selectedName}`;
    }
    return `${prefix}${short} · ${selectedName || "未选择"}`;
  }, [ruleTier, prefix, variant, tierMeta.shortLabel, selectedMeta, selectedName, packByCode]);

  const updatePosition = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(POPOVER_WIDTH, vw - 16);
    const rawLeft = align === "right" ? rect.right - popW : rect.left;
    const left = Math.min(Math.max(8, rawLeft), vw - popW - 8);
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;

    if (spaceBelow >= 220 || spaceBelow >= spaceAbove) {
      setPos({
        top: rect.bottom + 4,
        left,
        maxHeight: Math.min(POPOVER_MAX_HEIGHT, Math.max(160, spaceBelow))
      });
    } else {
      setPos({
        bottom: vh - rect.top + 4,
        left,
        maxHeight: Math.min(POPOVER_MAX_HEIGHT, Math.max(160, spaceAbove))
      });
    }
  }, [align]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    setSearch("");
    const timer = window.setTimeout(() => {
      searchInputRef.current?.focus();
    }, 0);

    const onScrollOrResize = () => updatePosition();
    const onMouseDown = (ev: MouseEvent) => {
      const target = ev.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popoverRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.stopPropagation();
        setOpen(false);
      }
    };

    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, updatePosition]);

  const toggleProv = (code: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handleSelect = (nextTier: RuleTier, nextCode: string | null, nextName: string | null) => {
    onChange({
      rule_tier: nextTier,
      region_pack: nextCode,
      region_pack_name: nextName
    });
    setOpen(false);
  };

  const isSelected = (t: RuleTier, code: string | null) => {
    if (ruleTier !== t) return false;
    if (t === "hospital" || t === "national") return true;
    return selectedCode === code;
  };

  const triggerStyle: React.CSSProperties =
    variant === "pill"
      ? {
          display: "inline-flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 5,
          border: `1px solid ${tierMeta.border}`,
          background: tierMeta.bg,
          color: tierMeta.color,
          borderRadius: 999,
          padding: "2px 8px 2px 10px",
          fontSize: 11.5,
          fontWeight: 700,
          lineHeight: 1.35,
          cursor: disabled ? "not-allowed" : "pointer",
          opacity: disabled ? 0.65 : 1,
          maxWidth: width ?? 240,
          whiteSpace: "nowrap",
          outline: "none"
        }
      : variant === "compact"
        ? {
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 4,
            height: 26,
            padding: "0 7px",
            lineHeight: "normal",
            fontSize: 11,
            fontWeight: 600,
            borderRadius: 6,
            background: tierMeta.bg,
            color: tierMeta.color,
            border: `1px solid ${tierMeta.border}`,
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.65 : 1,
            maxWidth: width ?? 175,
            width: width,
            whiteSpace: "nowrap",
            outline: "none"
          }
        : {
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            height: 32,
            padding: "0 10px",
            lineHeight: "normal",
            fontSize: 12.5,
            fontWeight: 600,
            borderRadius: 6,
            background: "#FFFFFF",
            color: "#0F172A",
            border: `1px solid ${open ? "#6366F1" : "#CBD5E1"}`,
            boxShadow: open ? "0 0 0 2px rgba(99, 102, 241, 0.14)" : undefined,
            cursor: disabled ? "not-allowed" : "pointer",
            opacity: disabled ? 0.65 : 1,
            width: width ?? 260,
            maxWidth: "100%",
            whiteSpace: "nowrap",
            outline: "none"
          };

  const renderRow = (opts: {
    key: string;
    selected: boolean;
    label: string;
    badge?: { text: string; color: string; bg: string; border: string };
    activeDot?: boolean;
    hint?: string;
    indent?: number;
    treePrefix?: boolean;
    chevron?: React.ReactNode;
    onClick: () => void;
  }) => (
    <button
      key={opts.key}
      type="button"
      role="option"
      aria-selected={opts.selected}
      onClick={opts.onClick}
      style={{
        width: "100%",
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: `5px 10px 5px ${opts.indent ?? 10}px`,
        border: 0,
        borderRadius: 6,
        background: opts.selected ? "#EEF2FF" : "transparent",
        color: opts.selected ? "#3730A3" : "#1E293B",
        fontSize: 12,
        fontWeight: opts.selected ? 700 : 500,
        textAlign: "left",
        cursor: "pointer"
      }}
      onMouseEnter={(e) => {
        if (!opts.selected) e.currentTarget.style.background = "#F8FAFC";
      }}
      onMouseLeave={(e) => {
        if (!opts.selected) e.currentTarget.style.background = "transparent";
      }}
    >
      {opts.chevron ? (
        opts.chevron
      ) : opts.treePrefix ? (
        <span style={{ color: "#CBD5E1", fontSize: 11, lineHeight: 1, width: 12, textAlign: "center", flexShrink: 0 }}>
          └
        </span>
      ) : null}
      {opts.badge && (
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            padding: "1px 5px",
            borderRadius: 4,
            color: opts.badge.color,
            background: opts.badge.bg,
            border: `1px solid ${opts.badge.border}`,
            flexShrink: 0
          }}
        >
          {opts.badge.text}
        </span>
      )}
      {opts.activeDot && (
        <span
          title="当前已激活"
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: "#10B981",
            flexShrink: 0
          }}
        />
      )}
      <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {opts.label}
      </span>
      {opts.hint && (
        <span style={{ fontSize: 10.5, color: "#64748B", fontWeight: 400, flexShrink: 0 }}>{opts.hint}</span>
      )}
      {opts.selected && <Check size={13} color="#4F46E5" style={{ flexShrink: 0 }} />}
    </button>
  );

  const hasRegionMatches = visibleProvinces.length > 0 || visibleOrphans.length > 0;
  const noMatches = !showHospital && !showNational && !hasRegionMatches && !selectedIsArchivedOrMissing;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || `选择规则归属包：${displayLabel}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={title || displayLabel}
        onClick={() => {
          if (!disabled) setOpen((v) => !v);
        }}
        style={triggerStyle}
      >
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            minWidth: 0,
            overflow: "hidden"
          }}
        >
          {variant === "input" && (
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: tierMeta.color,
                flexShrink: 0
              }}
            />
          )}
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {displayLabel}
          </span>
        </span>
        <ChevronDown
          size={variant === "compact" ? 12 : 13}
          style={{
            flexShrink: 0,
            opacity: 0.75,
            transform: open ? "rotate(180deg)" : undefined,
            transition: "transform 0.14s ease"
          }}
        />
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popoverRef}
            role="listbox"
            style={{
              position: "fixed",
              top: pos.top,
              bottom: pos.bottom,
              left: pos.left,
              width: Math.min(POPOVER_WIDTH, window.innerWidth - 16),
              maxHeight: pos.maxHeight,
              zIndex: 1400,
              background: "#FFFFFF",
              border: "1px solid #CBD5E1",
              borderRadius: 10,
              boxShadow: "0 14px 36px rgba(15, 23, 42, 0.18), 0 2px 6px rgba(15, 23, 42, 0.08)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {activePacks.length >= 6 && (
              <div style={{ padding: "8px 8px 6px", borderBottom: "1px solid #E2E8F0", flexShrink: 0 }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "0 8px",
                    height: 28,
                    borderRadius: 6,
                    border: "1px solid #CBD5E1",
                    background: "#F8FAFC"
                  }}
                >
                  <Search size={12} color="#64748B" style={{ flexShrink: 0 }} />
                  <input
                    ref={searchInputRef}
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索省 / 市 / 院内 / 国家包..."
                    style={{
                      flex: 1,
                      minWidth: 0,
                      border: 0,
                      outline: 0,
                      background: "transparent",
                      fontSize: 12,
                      color: "#0F172A",
                      padding: 0
                    }}
                  />
                </div>
              </div>
            )}

            <div style={{ overflowY: "auto", padding: 6, display: "flex", flexDirection: "column", gap: 2 }}>
              {/* Group 1: Independent packs */}
              {(showHospital || showNational) && (
                <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: "#64748B",
                      padding: "3px 8px 2px"
                    }}
                  >
                    独立包
                  </div>
                  {showHospital &&
                    renderRow({
                      key: "hospital::",
                      selected: isSelected("hospital", null),
                      label: "院内",
                      badge: {
                        text: RULE_TIER_META.hospital.shortLabel,
                        color: RULE_TIER_META.hospital.color,
                        bg: RULE_TIER_META.hospital.bg,
                        border: RULE_TIER_META.hospital.border
                      },
                      activeDot: true,
                      hint: "始终生效",
                      onClick: () => handleSelect("hospital", null, null)
                    })}
                  {showNational &&
                    renderRow({
                      key: "national::",
                      selected: isSelected("national", null),
                      label: "国家通用",
                      badge: {
                        text: RULE_TIER_META.national.shortLabel,
                        color: RULE_TIER_META.national.color,
                        bg: RULE_TIER_META.national.bg,
                        border: RULE_TIER_META.national.border
                      },
                      activeDot: true,
                      hint: "始终生效",
                      onClick: () => handleSelect("national", null, null)
                    })}
                </div>
              )}

              {/* Group 2: Province -> City tree */}
              {hasRegionMatches && (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 1,
                    marginTop: showHospital || showNational ? 4 : 0,
                    paddingTop: showHospital || showNational ? 5 : 0,
                    borderTop: showHospital || showNational ? "1px solid #F1F5F9" : undefined
                  }}
                >
                  <div
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: "#64748B",
                      padding: "3px 8px 2px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center"
                    }}
                  >
                    <span>省 / 市地区包</span>
                    <span style={{ fontWeight: 400, fontSize: 10, color: "#94A3B8" }}>绿点 = 已激活</span>
                  </div>

                  {visibleProvinces.map(({ prov, children }) => {
                    const isExpanded = q ? true : !collapsed.has(prov.pack_code);
                    const hasChildren = children.length > 0;
                    return (
                      <div key={prov.pack_code} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                        {renderRow({
                          key: `province::${prov.pack_code}`,
                          selected: isSelected("province", prov.pack_code),
                          label: prov.pack_name,
                          activeDot: Boolean(prov.is_active),
                          hint:
                            typeof prov.rule_count === "number"
                              ? hasChildren
                                ? `${prov.rule_count} 条 · ${children.length} 市`
                                : `${prov.rule_count} 条`
                              : hasChildren
                                ? `${children.length} 市`
                                : undefined,
                          indent: 6,
                          chevron: hasChildren ? (
                            <span
                              role="button"
                              tabIndex={-1}
                              title={isExpanded ? "收起下级地市包" : "展开下级地市包"}
                              onClick={(e) => toggleProv(prov.pack_code, e)}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                width: 16,
                                height: 16,
                                borderRadius: 4,
                                color: "#64748B",
                                flexShrink: 0
                              }}
                            >
                              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                            </span>
                          ) : (
                            <span style={{ width: 16, flexShrink: 0 }} />
                          ),
                          onClick: () => handleSelect("province", prov.pack_code, prov.pack_name)
                        })}

                        {hasChildren && isExpanded && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                            {children.map((city) =>
                              renderRow({
                                key: `city::${city.pack_code}`,
                                selected: isSelected("city", city.pack_code),
                                label: city.pack_name,
                                activeDot: Boolean(city.is_active),
                                hint: typeof city.rule_count === "number" ? `${city.rule_count} 条` : undefined,
                                indent: 26,
                                treePrefix: true,
                                onClick: () => handleSelect("city", city.pack_code, city.pack_name)
                              })
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {visibleOrphans.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 1, marginTop: 2 }}>
                      <div style={{ fontSize: 10, color: "#94A3B8", padding: "3px 10px 1px" }}>
                        其他地市/统筹区包
                      </div>
                      {visibleOrphans.map((city) =>
                        renderRow({
                          key: `city::${city.pack_code}`,
                          selected: isSelected("city", city.pack_code),
                          label: city.pack_name,
                          badge: {
                            text: RULE_TIER_META.city.shortLabel,
                            color: RULE_TIER_META.city.color,
                            bg: RULE_TIER_META.city.bg,
                            border: RULE_TIER_META.city.border
                          },
                          activeDot: Boolean(city.is_active),
                          hint: typeof city.rule_count === "number" ? `${city.rule_count} 条` : undefined,
                          indent: 10,
                          onClick: () => handleSelect("city", city.pack_code, city.pack_name)
                        })
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Current archived/missing pack fallback */}
              {selectedIsArchivedOrMissing && selectedCode && (
                <div style={{ borderTop: "1px solid #F1F5F9", marginTop: 4, paddingTop: 4 }}>
                  {renderRow({
                    key: `current::${ruleTier}::${selectedCode}`,
                    selected: true,
                    label: selectedName || selectedCode,
                    badge: {
                      text: tierMeta.shortLabel,
                      color: tierMeta.color,
                      bg: tierMeta.bg,
                      border: tierMeta.border
                    },
                    hint: "当前归属",
                    onClick: () => handleSelect(ruleTier, selectedCode, selectedName || selectedCode)
                  })}
                </div>
              )}

              {noMatches && (
                <div style={{ padding: "14px 10px", textAlign: "center", fontSize: 12, color: "#94A3B8" }}>
                  未找到匹配的规则包
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
