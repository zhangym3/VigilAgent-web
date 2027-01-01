import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Search, SlidersHorizontal, X } from "lucide-react";
import {
  RULE_KIND_META,
  RULE_TIER_META,
  RuleCategoryNode,
  RuleSummary,
  RuleTier,
  resolveBindingTriggerMeta,
  severityMeta
} from "./ruleTypes";

interface RuleSidebarProps {
  readOnly?: boolean;
  rules: RuleSummary[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  selectedRuleId?: number;
  selectedRule?: RuleSummary | null;
  categories: RuleCategoryNode[];
  totalAllRules: number;
  uncategorizedCount: number;
  missingTermsTotal: number;
  keyword: string;
  statusFilter: string;
  categoryFilter: string;
  bindingTypeFilter?: "" | "interface" | "item" | "category";
  missingOnly: boolean;
  onKeywordChange: (v: string) => void;
  onStatusFilterChange: (v: string) => void;
  onCategoryFilterChange: (code: string) => void;
  onBindingTypeFilterChange?: (v: "" | "interface" | "item" | "category") => void;
  onMissingOnlyChange: (v: boolean) => void;
  onPageChange: (nextPage: number) => void;
  onSelectRule: (id: number) => void;
}

const STATUS_LABEL: Record<string, string> = {
  verified: "生效中",
  draft: "草稿",
  disabled: "停用"
};

const BINDING_LABEL: Record<string, string> = {
  interface: "接口触发",
  item: "具体项目",
  category: "目录分类"
};

export const RuleSidebar: React.FC<RuleSidebarProps> = ({
  readOnly = false,
  rules,
  total,
  page,
  pageSize,
  loading,
  selectedRuleId,
  selectedRule = null,
  categories,
  totalAllRules,
  uncategorizedCount,
  missingTermsTotal,
  keyword,
  statusFilter,
  categoryFilter,
  bindingTypeFilter = "",
  missingOnly,
  onKeywordChange,
  onStatusFilterChange,
  onCategoryFilterChange,
  onBindingTypeFilterChange,
  onMissingOnlyChange,
  onPageChange,
  onSelectRule
}) => {
  const [filterOpen, setFilterOpen] = useState(false);
  const topRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!filterOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (topRef.current && !topRef.current.contains(e.target as Node)) {
        setFilterOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [filterOpen]);

  const flatCatOptions = useMemo(() => {
    const codeSet = new Set(categories.map((c) => c.code));
    const map = new Map<string, RuleCategoryNode[]>();
    const roots: RuleCategoryNode[] = [];
    for (const c of categories) {
      if (c.parent_code && codeSet.has(c.parent_code)) {
        const list = map.get(c.parent_code) || [];
        list.push(c);
        map.set(c.parent_code, list);
      } else {
        roots.push(c);
      }
    }
    const out: Array<{ node: RuleCategoryNode; depth: number }> = [];
    const walk = (node: RuleCategoryNode, depth: number) => {
      out.push({ node, depth });
      for (const ch of map.get(node.code) || []) walk(ch, depth + 1);
    };
    roots.forEach((r) => walk(r, 0));
    return out;
  }, [categories]);

  const activeCatLabel = useMemo(() => {
    if (!categoryFilter) return "";
    if (categoryFilter === "__uncategorized__") return "未分类";
    return categories.find((c) => c.code === categoryFilter)?.name || categoryFilter;
  }, [categoryFilter, categories]);

  const activeFilterCount =
    (statusFilter ? 1 : 0) +
    (categoryFilter ? 1 : 0) +
    (bindingTypeFilter ? 1 : 0) +
    (missingOnly ? 1 : 0);

  const resetAllFilters = () => {
    onStatusFilterChange("");
    onCategoryFilterChange("");
    onBindingTypeFilterChange?.("");
    onMissingOnlyChange(false);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const isSelectedInList = Boolean(selectedRule && rules.some((r) => r.id === selectedRule.id));

  const renderRuleCard = (r: RuleSummary) => {
    const meta = severityMeta(r.severity);
    const active = selectedRuleId === r.id;
    const missCnt = r.missing_terms_count ?? 0;
    const tKey: RuleTier =
      r.rule_tier === "province" || r.rule_tier === "city" || r.rule_tier === "hospital"
        ? r.rule_tier
        : "national";
    const tMeta = RULE_TIER_META[tKey];
    const packBadgeText = r.region_pack_name || r.region_pack || tMeta.shortLabel;
    const kindMeta = RULE_KIND_META[r.rule_kind] || {
      label: r.rule_kind,
      shortLabel: r.rule_kind,
      color: "#475569",
      bg: "#F1F5F9",
      border: "#CBD5E1"
    };
    const triggerMeta = resolveBindingTriggerMeta(r.binding_counts_by_type, r.interface_codes);
    const catLabel =
      r.category_name ||
      (r.category_code ? categories.find((c) => c.code === r.category_code)?.name || r.category_code : "");
    const cardTitle = `${r.rule_name} | ${r.rule_code} | ${kindMeta.label} | ${triggerMeta.label}${catLabel ? ` | ${catLabel}` : ""}`;
    return (
      <div
        key={r.id}
        onClick={() => onSelectRule(r.id)}
        className={`rs-rule-card ${active ? "active" : ""}`}
        style={{ ["--rs-sev-color" as string]: meta.color }}
        title={cardTitle}
      >
        {/* Line 1: Title + Status dot */}
        <div className="rs-rule-card-head">
          <span className="rs-rule-card-title-1line">{r.rule_name}</span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              flexShrink: 0,
              color: r.status === "verified" ? "#059669" : r.status === "draft" ? "#d97706" : "#64748b"
            }}
          >
            ● {r.status === "verified" ? "生效" : r.status === "draft" ? "草稿" : "停用"}
          </span>
        </div>
        {/* Line 2: Code + Severity + Region Pack + Optional Missing / Binding Count */}
        <div className="rs-rule-card-meta" style={{ flexWrap: "nowrap", overflow: "hidden" }}>
          <span
            style={{
              fontFamily: "ui-monospace, Consolas, monospace",
              fontSize: 10.5,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              minWidth: 0
            }}
          >
            {r.rule_code}
          </span>
          <span className={`pill ${meta.pill}`} style={{ fontSize: 9.5, padding: "0 5px", flexShrink: 0 }}>
            {meta.label}
          </span>
          <span
            style={{
              fontSize: 9.5,
              padding: "0 5px",
              borderRadius: 4,
              fontWeight: 700,
              color: tMeta.color,
              background: tMeta.bg,
              border: `1px solid ${tMeta.border}`,
              maxWidth: 68,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              flexShrink: 0
            }}
          >
            {packBadgeText}
          </span>
          {missCnt > 0 && (
            <span className="pill pill-red" style={{ fontSize: 9.5, padding: "0 4px", flexShrink: 0 }}>
              断链{missCnt}
            </span>
          )}
          {(r.binding_count ?? 0) > 0 && (
            <span className="tabular" style={{ marginLeft: "auto", fontSize: 10, flexShrink: 0 }}>
              绑{r.binding_count}
            </span>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="card rs-sidebar">
      <div className="rs-sidebar-top" ref={topRef} style={{ position: "relative" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <Search size={13} style={{ position: "absolute", left: 8, top: 8, color: "#94a3b8" }} />
            <input
              className="input"
              value={keyword}
              onChange={(e) => onKeywordChange(e.target.value)}
              placeholder="搜索编码或名称..."
              style={{ fontSize: 12, paddingLeft: 26, paddingRight: keyword ? 24 : 8, width: "100%", height: 29 }}
            />
            {keyword.trim().length > 0 && (
              <button
                type="button"
                onClick={() => onKeywordChange("")}
                title="清空搜索"
                aria-label="清空搜索"
                style={{
                  position: "absolute",
                  right: 5,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: 0,
                  background: "transparent",
                  color: "#94a3b8",
                  cursor: "pointer",
                  padding: 2,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                <X size={12} />
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setFilterOpen((v) => !v)}
            aria-expanded={filterOpen}
            title="筛选规则（状态 / 触发形态 / 分类 / 断链）"
            style={{
              height: 29,
              padding: "0 8px",
              flexShrink: 0,
              gap: 4,
              background: activeFilterCount > 0 || filterOpen ? "#eef2ff" : "#fff",
              borderColor: activeFilterCount > 0 || filterOpen ? "#818cf8" : "var(--border)",
              color: activeFilterCount > 0 || filterOpen ? "#3730a3" : "var(--text-sub)"
            }}
          >
            <SlidersHorizontal size={12} />
            <span style={{ fontSize: 11.5 }}>筛选</span>
            {activeFilterCount > 0 && (
              <span
                className="tabular"
                style={{
                  minWidth: 15,
                  height: 15,
                  padding: "0 4px",
                  borderRadius: 999,
                  background: "#4f46e5",
                  color: "#fff",
                  fontSize: 10,
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>

        {/* Active filter removable tags (hidden when no filter is applied) */}
        {activeFilterCount > 0 && (
          <div className="rs-chip-row" style={{ gap: 4 }}>
            {missingOnly && (
              <button type="button" className="rs-chip danger active" onClick={() => onMissingOnlyChange(false)}>
                断链 <X size={10} />
              </button>
            )}
            {statusFilter && (
              <button type="button" className="rs-chip active" onClick={() => onStatusFilterChange("")}>
                {STATUS_LABEL[statusFilter] || statusFilter} <X size={10} />
              </button>
            )}
            {bindingTypeFilter && (
              <button
                type="button"
                className="rs-chip primary-active"
                onClick={() => onBindingTypeFilterChange?.("")}
              >
                {BINDING_LABEL[bindingTypeFilter] || bindingTypeFilter} <X size={10} />
              </button>
            )}
            {categoryFilter && (
              <button
                type="button"
                className="rs-chip active"
                onClick={() => onCategoryFilterChange("")}
                style={{ maxWidth: 140, overflow: "hidden", textOverflow: "ellipsis" }}
                title={`分类：${activeCatLabel}`}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {activeCatLabel}
                </span>
                <X size={10} style={{ flexShrink: 0 }} />
              </button>
            )}
          </div>
        )}

        {/* Unified Triggered Filter Popover */}
        {filterOpen && (
          <div className="rs-filter-popover">
            <div>
              <div className="rs-filter-sec-label">规则状态</div>
              <div className="rs-chip-row">
                {[
                  { k: "", label: "全部" },
                  { k: "verified", label: "生效中" },
                  { k: "draft", label: "草稿" },
                  { k: "disabled", label: "停用" }
                ].map((st) => (
                  <button
                    key={st.k || "all"}
                    type="button"
                    onClick={() => {
                      onMissingOnlyChange(false);
                      onStatusFilterChange(st.k);
                    }}
                    className={`rs-chip ${!missingOnly && statusFilter === st.k ? "active" : ""}`}
                  >
                    {st.label}
                  </button>
                ))}
                {missingTermsTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => onMissingOnlyChange(!missingOnly)}
                    className={`rs-chip danger ${missingOnly ? "active" : ""}`}
                  >
                    <AlertTriangle size={11} /> 断链 ({missingTermsTotal})
                  </button>
                )}
              </div>
            </div>

            {onBindingTypeFilterChange && (
              <div>
                <div className="rs-filter-sec-label">触发形态</div>
                <div className="rs-chip-row">
                  {(
                    [
                      { k: "", label: "全部" },
                      { k: "interface", label: "接口触发" },
                      { k: "item", label: "具体项目" },
                      { k: "category", label: "目录分类" }
                    ] as const
                  ).map((bt) => (
                    <button
                      key={bt.k || "all-bt"}
                      type="button"
                      onClick={() => onBindingTypeFilterChange(bt.k)}
                      className={`rs-chip ${bindingTypeFilter === bt.k ? "primary-active" : ""}`}
                    >
                      {bt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div>
              <div className="rs-filter-sec-label">规则分类</div>
              <div style={{ maxHeight: 196, overflowY: "auto", border: "1px solid #eef2f6", borderRadius: 8, padding: 4 }}>
                <div
                  className={`rs-cat-node ${categoryFilter === "" ? "active" : ""}`}
                  onClick={() => {
                    onCategoryFilterChange("");
                    setFilterOpen(false);
                  }}
                >
                  <span>全部分类</span>
                  <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>{totalAllRules}</span>
                </div>
                {flatCatOptions.map(({ node, depth }) => (
                  <div
                    key={node.code}
                    className={`rs-cat-node ${categoryFilter === node.code ? "active" : ""}`}
                    style={{ paddingLeft: 8 + depth * 12 }}
                    onClick={() => {
                      onCategoryFilterChange(node.code);
                      setFilterOpen(false);
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {depth > 0 ? "└ " : ""}{node.name}
                    </span>
                    <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)", marginLeft: 6 }}>
                      {node.rule_count ?? 0}
                    </span>
                  </div>
                ))}
                {uncategorizedCount > 0 && (
                  <div
                    className={`rs-cat-node ${categoryFilter === "__uncategorized__" ? "active" : ""}`}
                    onClick={() => {
                      onCategoryFilterChange("__uncategorized__");
                      setFilterOpen(false);
                    }}
                  >
                    <span>未分类</span>
                    <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>{uncategorizedCount}</span>
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 4, borderTop: "1px solid #eef2f6" }}>
              {activeFilterCount > 0 ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  style={{ border: 0, background: "transparent", color: "#dc2626", fontSize: 11.5, fontWeight: 600, cursor: "pointer", padding: "2px 4px" }}
                >
                  重置全部筛选
                </button>
              ) : (
                <span style={{ fontSize: 11, color: "#94a3b8" }}>点击条件即时筛选</span>
              )}
              <button type="button" className="btn btn-sm" onClick={() => setFilterOpen(false)} style={{ height: 24, fontSize: 11 }}>
                完成
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="rs-sidebar-list">
        {selectedRule && !isSelectedInList && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "0 2px", fontSize: 10.5, fontWeight: 700, color: "#4338ca" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <span style={{ width: 6, height: 6, borderRadius: 999, background: "#4f46e5" }} />
                当前定位规则
              </span>
              {keyword.trim().length > 0 && (
                <button
                  type="button"
                  onClick={() => onKeywordChange("")}
                  style={{ border: 0, background: "transparent", color: "#2563eb", fontSize: 10.5, fontWeight: 600, cursor: "pointer", padding: 0 }}
                >
                  查看全部
                </button>
              )}
            </div>
            {renderRuleCard(selectedRule)}
            {!loading && rules.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, margin: "3px 2px 1px", fontSize: 10.5, color: "#94a3b8" }}>
                <span>列表规则</span>
                <span style={{ flex: 1, height: 1, background: "#e2e8f0" }} />
              </div>
            )}
          </div>
        )}
        {loading && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", padding: 20, textAlign: "center" }}>
            加载规则中...
          </div>
        )}
        {!loading && rules.map((r) => renderRuleCard(r))}
        {!loading && rules.length === 0 && (
          selectedRule && !isSelectedInList ? (
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "14px 10px", textAlign: "center", lineHeight: 1.5 }}>
              列表中无其他匹配规则，可清空搜索查看全部
            </div>
          ) : readOnly ? (
            totalAllRules === 0 && total === 0 && !keyword.trim() && activeFilterCount === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "22px 10px", textAlign: "center", lineHeight: 1.5 }}>
                暂无已下发规则<br />牵头总院尚未下发或已全部撤销
              </div>
            ) : (
              <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "22px 10px", textAlign: "center", lineHeight: 1.5 }}>
                暂无匹配规则<br />可点击「筛选」重置条件
              </div>
            )
          ) : totalAllRules === 0 && total === 0 && !keyword.trim() && activeFilterCount === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "22px 10px", textAlign: "center", lineHeight: 1.5 }}>
              暂无规则<br />可点击上方「新建向导」或「导入」创建
            </div>
          ) : (
            <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "22px 10px", textAlign: "center", lineHeight: 1.5 }}>
              暂无匹配规则<br />可点击「筛选」重置条件或新建规则
            </div>
          )
        )}
      </div>

      <div className="rs-sidebar-foot">
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span>匹配 <strong className="tabular">{total}</strong> 条</span>
          {(keyword.trim().length > 0 || activeFilterCount > 0) && (
            <button
              type="button"
              onClick={() => {
                onKeywordChange("");
                resetAllFilters();
              }}
              style={{ border: 0, background: "transparent", color: "#2563eb", fontSize: 11, fontWeight: 600, cursor: "pointer", padding: 0 }}
            >
              显示全部
            </button>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={page <= 1}
            onClick={() => onPageChange(Math.max(1, page - 1))}
            style={{ padding: "2px 6px" }}
          >
            <ChevronLeft size={12} />
          </button>
          <span className="tabular">{page} / {totalPages}</span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={page >= totalPages}
            onClick={() => onPageChange(Math.min(totalPages, page + 1))}
            style={{ padding: "2px 6px" }}
          >
            <ChevronRight size={12} />
          </button>
        </div>
      </div>
    </div>
  );
};
