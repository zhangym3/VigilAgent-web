import React, { useMemo, useState } from "react";
import { AlertTriangle, ChevronLeft, ChevronRight, Search } from "lucide-react";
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
  rules: RuleSummary[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  selectedRuleId?: number;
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

export const RuleSidebar: React.FC<RuleSidebarProps> = ({
  rules,
  total,
  page,
  pageSize,
  loading,
  selectedRuleId,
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
  const [catPopOpen, setCatPopOpen] = useState(false);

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
    if (!categoryFilter) return "分类 ▾";
    if (categoryFilter === "__uncategorized__") return "未分类";
    return categories.find((c) => c.code === categoryFilter)?.name || categoryFilter;
  }, [categoryFilter, categories]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="card rs-sidebar">
      <div className="rs-sidebar-top">
        <div style={{ position: "relative" }}>
          <div style={{ display: "flex", gap: 6 }}>
            <div style={{ position: "relative", flex: 1 }}>
              <Search size={13} style={{ position: "absolute", left: 8, top: 9, color: "#94a3b8" }} />
              <input
                className="input"
                value={keyword}
                onChange={(e) => onKeywordChange(e.target.value)}
                placeholder="搜索规则编码或名称..."
                style={{ fontSize: 12, paddingLeft: 26, width: "100%", height: 31 }}
              />
            </div>
            <button
              type="button"
              className={`btn btn-sm ${categoryFilter ? "" : ""}`}
              onClick={() => setCatPopOpen((v) => !v)}
              style={{
                maxWidth: 108,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
                background: categoryFilter ? "#eff6ff" : "#fff",
                borderColor: categoryFilter ? "#93c5fd" : "var(--border)",
                color: categoryFilter ? "#1d4ed8" : "var(--text-sub)"
              }}
              title="按规则分类树筛选"
            >
              {activeCatLabel}
            </button>
          </div>

          {catPopOpen && (
            <div className="rs-cat-popover">
              <div
                className={`rs-cat-node ${categoryFilter === "" ? "active" : ""}`}
                onClick={() => {
                  onCategoryFilterChange("");
                  setCatPopOpen(false);
                }}
              >
                <span>全部分类</span>
                <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>{totalAllRules}</span>
              </div>
              {flatCatOptions.map(({ node, depth }) => (
                <div
                  key={node.code}
                  className={`rs-cat-node ${categoryFilter === node.code ? "active" : ""}`}
                  style={{ paddingLeft: 8 + depth * 14 }}
                  onClick={() => {
                    onCategoryFilterChange(node.code);
                    setCatPopOpen(false);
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
                    setCatPopOpen(false);
                  }}
                >
                  <span>未分类</span>
                  <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>{uncategorizedCount}</span>
                </div>
              )}
            </div>
          )}
        </div>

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

        {onBindingTypeFilterChange && (
          <div className="rs-chip-row">
            {(
              [
                { k: "", label: "全部形态" },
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
                style={{ fontSize: 11, padding: "2px 8px" }}
              >
                {bt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="rs-sidebar-list">
        {loading && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", padding: 20, textAlign: "center" }}>
            加载规则中...
          </div>
        )}
        {!loading &&
          rules.map((r) => {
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
            return (
              <div
                key={r.id}
                onClick={() => onSelectRule(r.id)}
                className={`rs-rule-card ${active ? "active" : ""}`}
                style={{ ["--rs-sev-color" as string]: meta.color }}
              >
                <div className="rs-rule-card-title">{r.rule_name}</div>
                <div className="rs-rule-card-meta">
                  <span style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{r.rule_code}</span>
                  <span
                    title={`规则类型：${kindMeta.label}`}
                    style={{
                      fontSize: 10,
                      padding: "0 6px",
                      borderRadius: 4,
                      fontWeight: 700,
                      color: kindMeta.color,
                      background: kindMeta.bg,
                      border: `1px solid ${kindMeta.border}`
                    }}
                  >
                    {kindMeta.shortLabel}
                  </span>
                  <span
                    title={triggerMeta.label}
                    style={{
                      fontSize: 10,
                      padding: "0 6px",
                      borderRadius: 4,
                      fontWeight: 700,
                      color: triggerMeta.color,
                      background: triggerMeta.bg,
                      border: `1px solid ${triggerMeta.border}`
                    }}
                  >
                    {triggerMeta.shortLabel}
                  </span>
                  {catLabel && (
                    <span
                      title={`所属分类：${catLabel}`}
                      style={{
                        fontSize: 10,
                        padding: "0 5px",
                        borderRadius: 4,
                        color: "#475569",
                        background: "#F1F5F9",
                        maxWidth: 92,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap"
                      }}
                    >
                      {catLabel}
                    </span>
                  )}
                  <span
                    title={`归属：${tMeta.label}${r.region_pack_name ? ` · ${r.region_pack_name}` : r.region_pack ? ` · ${r.region_pack}` : ""}`}
                    style={{
                      fontSize: 10,
                      padding: "0 6px",
                      borderRadius: 4,
                      fontWeight: 700,
                      color: tMeta.color,
                      background: tMeta.bg,
                      border: `1px solid ${tMeta.border}`
                    }}
                  >
                    {packBadgeText}
                  </span>
                  <span className={`pill ${meta.pill}`} style={{ fontSize: 10, padding: "0 6px" }}>
                    {meta.label}
                  </span>
                  <span
                    style={{
                      fontWeight: 600,
                      color: r.status === "verified" ? "#059669" : r.status === "draft" ? "#d97706" : "#64748b"
                    }}
                  >
                    ● {r.status === "verified" ? "生效" : r.status === "draft" ? "草稿" : "停用"}
                  </span>
                  {missCnt > 0 && (
                    <span className="pill pill-red" style={{ fontSize: 10, padding: "0 5px" }}>
                      断链{missCnt}
                    </span>
                  )}
                  {(r.binding_count ?? 0) > 0 && (
                    <span style={{ marginLeft: "auto" }}>绑 {r.binding_count}</span>
                  )}
                </div>
              </div>
            );
          })}
        {!loading && rules.length === 0 && (
          <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "22px 10px", textAlign: "center", lineHeight: 1.5 }}>
            暂无匹配规则<br />可清空筛选条件或新建规则
          </div>
        )}
      </div>

      <div className="rs-sidebar-foot">
        <span>匹配 <strong className="tabular">{total}</strong> 条</span>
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
