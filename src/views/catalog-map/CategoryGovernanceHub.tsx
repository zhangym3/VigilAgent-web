import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  Edit3,
  FolderPlus,
  Plus,
  Search,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { CategoryKindType } from "./CategoryCreateDrawer";
import {
  CatalogMappingItem,
  CategoryRulesRes,
  CAT_BADGE_META,
  formatInsurClassBadge,
  StdCategoryItem
} from "./catalogTypes";

interface TreeNode {
  item: StdCategoryItem;
  children: TreeNode[];
}

interface RuleOptionItem {
  id: number;
  rule_code: string;
  rule_name: string;
  severity: string;
  status: string;
}

interface CategoryGovernanceHubProps {
  catType: string;
  initialSelectedCode?: string;
  refreshTick: number;
  onOpenCreateDrawer: (opts: {
    mode: "create" | "edit";
    editNode?: StdCategoryItem | null;
    defaultCatType?: string;
    defaultParentCode?: string;
    defaultKind?: CategoryKindType;
  }) => void;
  onJumpToMapWithCat: (catCode: string, mode: "std" | "his_fee", catalogType?: string) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
}

function buildTree(items: StdCategoryItem[]): TreeNode[] {
  const nodeMap = new Map<string, TreeNode>();
  for (const it of items) {
    nodeMap.set(`${it.catalog_type}::${it.category_code}`, { item: it, children: [] });
  }
  const roots: TreeNode[] = [];
  for (const it of items) {
    const key = `${it.catalog_type}::${it.category_code}`;
    const node = nodeMap.get(key)!;
    const pKey = it.parent_code ? `${it.catalog_type}::${it.parent_code}` : "";
    const parent = pKey && pKey !== key ? nodeMap.get(pKey) : undefined;
    if (parent) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export const CategoryGovernanceHub: React.FC<CategoryGovernanceHubProps> = ({
  catType,
  initialSelectedCode,
  refreshTick,
  onOpenCreateDrawer,
  onJumpToMapWithCat,
  onMessage,
  onError
}) => {
  const [treeMode, setTreeMode] = useState<"std" | "his_fee">("std");
  const [treeQuery, setTreeQuery] = useState("");
  const [onlyWithRules, setOnlyWithRules] = useState(false);
  const [categories, setCategories] = useState<StdCategoryItem[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [selectedCode, setSelectedCode] = useState<string>(initialSelectedCode || "");
  const [loadingTree, setLoadingTree] = useState(false);

  const [detailTab, setDetailTab] = useState<"rules" | "items" | "children">("rules");
  const [catRulesRes, setCatRulesRes] = useState<CategoryRulesRes | null>(null);
  const [ruleSearch, setRuleSearch] = useState("");
  const [ruleOptions, setRuleOptions] = useState<RuleOptionItem[]>([]);

  const [mappedItems, setMappedItems] = useState<CatalogMappingItem[]>([]);
  const [mappedTotal, setMappedTotal] = useState(0);
  const [addItemQuery, setAddItemQuery] = useState("");
  const [addItemCandidates, setAddItemCandidates] = useState<CatalogMappingItem[]>([]);

  useEffect(() => {
    if (initialSelectedCode) {
      setSelectedCode(initialSelectedCode);
    }
  }, [initialSelectedCode]);

  const loadCategories = useCallback(async () => {
    setLoadingTree(true);
    try {
      const qs = new URLSearchParams({ include_stats: "true", limit: "3000" });
      if (treeMode === "his_fee") {
        qs.set("catalog_type", "his_fee");
      } else if (catType) {
        qs.set("catalog_type", catType);
      }
      if (treeQuery.trim()) qs.set("keyword", treeQuery.trim());
      const res = await apiFetch<{ items: StdCategoryItem[] }>(`/api/v1/catalog/std-categories?${qs.toString()}`);
      const list = res.items || [];
      setCategories(list);
      if (list.length > 0) {
        setSelectedCode((prev) => {
          if (prev && list.some((c) => c.category_code === prev)) return prev;
          const withRules = list.find((c) => (c.effective_rule_count || 0) > 0);
          return (withRules || list[0]).category_code;
        });
      } else {
        setSelectedCode("");
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载分类体系树失败");
    } finally {
      setLoadingTree(false);
    }
  }, [treeMode, catType, treeQuery, onError]);

  useEffect(() => {
    const t = setTimeout(() => void loadCategories(), 160);
    return () => clearTimeout(t);
  }, [loadCategories, refreshTick]);

  const visibleItems = useMemo(() => {
    if (!onlyWithRules || treeMode === "his_fee") return categories;
    const byCode = new Map(categories.map((c) => [c.category_code, c]));
    const keep = new Set<string>();
    for (const c of categories) {
      if ((c.effective_rule_count || 0) > 0 || (c.direct_rule_count || 0) > 0) {
        let cur: string | null = c.category_code;
        const guard = new Set<string>();
        while (cur && !guard.has(cur)) {
          guard.add(cur);
          keep.add(cur);
          cur = byCode.get(cur)?.parent_code || null;
        }
      }
    }
    return categories.filter((c) => keep.has(c.category_code));
  }, [categories, onlyWithRules, treeMode]);

  const treeRoots = useMemo(() => buildTree(visibleItems), [visibleItems]);
  const selectedNode = useMemo(
    () => categories.find((c) => c.category_code === selectedCode) || null,
    [categories, selectedCode]
  );

  const loadSelectedRules = useCallback(async () => {
    if (!selectedNode) {
      setCatRulesRes(null);
      return;
    }
    if (selectedNode.catalog_type === "his_fee") {
      setCatRulesRes({
        category_code: selectedNode.category_code,
        category_name: selectedNode.category_name,
        breadcrumbs: [
          {
            category_code: selectedNode.category_code,
            category_name: selectedNode.category_name,
            level: 1,
            catalog_type: "his_fee"
          }
        ],
        direct_rules: [],
        inherited_rules: [],
        all_rules: []
      });
      return;
    }
    try {
      const qs = new URLSearchParams({
        category_code: selectedNode.category_code,
        catalog_type: selectedNode.catalog_type,
        include_inherited: "true"
      });
      const res = await apiFetch<CategoryRulesRes>(`/api/v1/catalog/category-rules?${qs.toString()}`);
      setCatRulesRes(res);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载分类控费规则失败");
    }
  }, [selectedNode, onError]);

  const loadSelectedItems = useCallback(async () => {
    if (!selectedNode) {
      setMappedItems([]);
      setMappedTotal(0);
      return;
    }
    try {
      const qs = new URLSearchParams({ status: "all", limit: "30" });
      if (selectedNode.catalog_type === "his_fee") {
        qs.set("his_category_code", selectedNode.category_code);
      } else {
        qs.set("catalog_type", selectedNode.canonical_catalog_type || selectedNode.catalog_type);
        qs.set("std_category_code", selectedNode.category_code);
      }
      const res = await apiFetch<{ total: number; items: CatalogMappingItem[] }>(
        `/api/v1/catalog/mappings?${qs.toString()}`
      );
      setMappedItems(res.items || []);
      setMappedTotal(res.total || 0);
    } catch {
      setMappedItems([]);
      setMappedTotal(0);
    }
  }, [selectedNode]);

  useEffect(() => {
    void loadSelectedRules();
    void loadSelectedItems();
  }, [loadSelectedRules, loadSelectedItems, refreshTick]);

  useEffect(() => {
    if (!selectedNode || detailTab !== "rules" || selectedNode.catalog_type === "his_fee") return;
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ limit: "12" });
        if (ruleSearch.trim()) qs.set("keyword", ruleSearch.trim());
        const rows = await apiFetch<RuleOptionItem[]>(`/api/v1/catalog/rule-options?${qs.toString()}`);
        setRuleOptions(rows || []);
      } catch {
        setRuleOptions([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [selectedNode, detailTab, ruleSearch]);

  useEffect(() => {
    if (!selectedNode || detailTab !== "items" || !addItemQuery.trim()) {
      setAddItemCandidates([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ status: "all", keyword: addItemQuery.trim(), limit: "8" });
        if (selectedNode.catalog_type !== "his_fee") {
          qs.set("catalog_type", selectedNode.canonical_catalog_type || selectedNode.catalog_type);
        }
        const res = await apiFetch<{ items: CatalogMappingItem[] }>(`/api/v1/catalog/mappings?${qs.toString()}`);
        setAddItemCandidates(res.items || []);
      } catch {
        setAddItemCandidates([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [selectedNode, detailTab, addItemQuery]);

  const handleBindRule = async (ruleId: number) => {
    if (!selectedNode) return;
    try {
      await apiFetch("/api/v1/catalog/category-rules", {
        method: "POST",
        body: JSON.stringify({
          catalog_type: selectedNode.catalog_type,
          category_code: selectedNode.category_code,
          rule_id: ruleId
        })
      });
      onMessage(`已将规则挂接到分类「${selectedNode.category_name} (${selectedNode.category_code})」`);
      await Promise.all([loadSelectedRules(), loadCategories()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "挂接分类规则失败");
    }
  };

  const handleUnbindRule = async (bindingId: number) => {
    try {
      await apiFetch(`/api/v1/catalog/category-rules/${bindingId}`, { method: "DELETE" });
      onMessage("已解绑该分类的直挂规则");
      await Promise.all([loadSelectedRules(), loadCategories()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "解绑失败");
    }
  };

  const handleAssignItem = async (mappingId: number) => {
    if (!selectedNode) return;
    try {
      await apiFetch("/api/v1/catalog/mappings/batch-category", {
        method: "POST",
        body: JSON.stringify(
          selectedNode.catalog_type === "his_fee"
            ? {
                mapping_ids: [mappingId],
                his_category_code: selectedNode.category_code,
                his_category_name: selectedNode.category_name
              }
            : {
                mapping_ids: [mappingId],
                std_category_code: selectedNode.category_code
              }
        )
      });
      setAddItemQuery("");
      setAddItemCandidates([]);
      onMessage(`已将该院内项目纳入分类「${selectedNode.category_name}」`);
      await Promise.all([loadSelectedItems(), loadCategories()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "纳入项目失败");
    }
  };

  const handleRemoveItem = async (m: CatalogMappingItem) => {
    if (!m.id || !selectedNode) return;
    try {
      await apiFetch(`/api/v1/catalog/mappings/${m.id}`, {
        method: "PUT",
        body: JSON.stringify(
          selectedNode.catalog_type === "his_fee"
            ? { his_category_code: "", his_category_name: "" }
            : { std_category_code: "" }
        )
      });
      onMessage(`已将 ${m.his_item_code} 移出当前分类`);
      await Promise.all([loadSelectedItems(), loadCategories()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "移出项目失败");
    }
  };

  const directChildren = useMemo(() => {
    if (!selectedNode) return [];
    return categories.filter(
      (c) => c.catalog_type === selectedNode.catalog_type && c.parent_code === selectedNode.category_code
    );
  }, [categories, selectedNode]);

  const renderTreeNode = (node: TreeNode, depth: number) => {
    const it = node.item;
    const key = `${it.catalog_type}::${it.category_code}`;
    const hasChildren = node.children.length > 0;
    const isOpen = !!expanded[key] || !!treeQuery.trim() || onlyWithRules;
    const active = selectedCode === it.category_code;
    const effRules = it.effective_rule_count || 0;
    const subItems = it.subtree_std_item_count ?? it.std_item_count ?? 0;
    const mappedCnt = it.mapped_count || 0;

    return (
      <div key={key} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <div
          className="cat-tree-row"
          onClick={() => setSelectedCode(it.category_code)}
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            padding: "6px 7px",
            paddingLeft: 6 + depth * 13,
            borderRadius: 8,
            border: active ? "1px solid var(--primary)" : "1px solid transparent",
            background: active ? "var(--primary-soft)" : "transparent",
            cursor: "pointer"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 5, minWidth: 0, flex: 1 }}>
            {hasChildren ? (
              <button
                type="button"
                style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", color: "var(--text-muted)", display: "flex" }}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((prev) => ({ ...prev, [key]: !isOpen }));
                }}
              >
                {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            ) : (
              <span style={{ width: 13, flexShrink: 0 }} />
            )}

            <div style={{ minWidth: 0, flex: 1 }}>
              <div
                style={{
                  fontSize: 12.5,
                  fontWeight: active ? 600 : 500,
                  color: active ? "var(--primary)" : "var(--text-main)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }}
              >
                {it.category_name}
              </div>
              <div style={{ fontSize: 11, fontFamily: "monospace", color: "var(--text-muted)" }}>
                {it.category_code} · {mappedCnt}/{subItems || mappedCnt}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <div className="cat-tree-hover-act" style={{ display: "flex", gap: 3 }} onClick={(e) => e.stopPropagation()}>
              {it.catalog_type !== "his_fee" && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ padding: "1px 5px", fontSize: 11 }}
                  title="在该分类下新增子分类"
                  onClick={() =>
                    onOpenCreateDrawer({
                      mode: "create",
                      defaultCatType: it.catalog_type,
                      defaultParentCode: it.category_code,
                      defaultKind: "std_sub"
                    })
                  }
                >
                  +子类
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "1px 5px", fontSize: 11 }}
                title="编辑分类"
                onClick={() =>
                  onOpenCreateDrawer({
                    mode: "edit",
                    editNode: it,
                    defaultCatType: it.catalog_type
                  })
                }
              >
                编
              </button>
            </div>
            {effRules > 0 && (
              <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                {effRules}规则
              </span>
            )}
          </div>
        </div>
        {hasChildren && isOpen && node.children.map((ch) => renderTreeNode(ch, depth + 1))}
      </div>
    );
  };

  const directRuleCount = catRulesRes?.direct_rules?.length || 0;
  const totalRuleCount = catRulesRes?.all_rules?.length || selectedNode?.effective_rule_count || 0;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "330px minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
      {/* LEFT: Category Tree Navigation + Prominent "+ 新增分类" */}
      <div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div>
            <strong style={{ fontSize: 13.5 }}>分类体系导航树</strong>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {loadingTree ? "加载中..." : `共 ${visibleItems.length} 个分类节点`}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() =>
              onOpenCreateDrawer({
                mode: "create",
                defaultCatType: treeMode === "his_fee" ? "his_fee" : catType || "charge",
                defaultKind: treeMode === "his_fee" ? "his_fee" : "custom_ctrl"
              })
            }
          >
            <FolderPlus size={13} /> 新增分类
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          <button
            type="button"
            className={`btn btn-sm ${treeMode === "std" ? "btn-primary" : ""}`}
            onClick={() => setTreeMode("std")}
          >
            国标与控费分类
          </button>
          <button
            type="button"
            className={`btn btn-sm ${treeMode === "his_fee" ? "btn-primary" : ""}`}
            onClick={() => setTreeMode("his_fee")}
          >
            院内收费分类
          </button>
        </div>

        <div style={{ position: "relative" }}>
          <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "var(--text-muted)" }} />
          <input
            className="input"
            style={{ paddingLeft: 28, fontSize: 12 }}
            value={treeQuery}
            onChange={(e) => setTreeQuery(e.target.value)}
            placeholder="搜索分类编码或名称..."
          />
        </div>

        {treeMode === "std" && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-sub)", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={onlyWithRules}
              onChange={(e) => setOnlyWithRules(e.target.checked)}
            />
            仅看绑定了控费规则的分类
          </label>
        )}

        <div style={{ maxHeight: 540, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
          {treeRoots.length === 0 ? (
            <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 12 }}>
              暂无匹配分类，可点击右上角「+ 新增分类」
            </div>
          ) : (
            treeRoots.map((r) => renderTreeNode(r, 0))
          )}
        </div>
      </div>

      {/* RIGHT: Category Governance Canvas */}
      <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
        {!selectedNode ? (
          <div className="card" style={{ padding: 40, textAlign: "center", color: "var(--text-muted)" }}>
            左侧选择一个分类节点，或点击「+ 新增分类」创建新分类
          </div>
        ) : (
          <>
            {/* Identity + KPI Card */}
            <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
                    <span className={`pill ${(CAT_BADGE_META[selectedNode.catalog_type] || { cls: "pill-gray" }).cls}`}>
                      {(CAT_BADGE_META[selectedNode.catalog_type] || { label: selectedNode.catalog_type }).label}
                    </span>
                    <span style={{ color: "var(--text-muted)" }}>
                      路径：
                      {catRulesRes?.breadcrumbs?.length
                        ? catRulesRes.breadcrumbs.map((b) => `${b.category_code} ${b.category_name}`).join(" > ")
                        : `${selectedNode.category_code} ${selectedNode.category_name}`}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <h3 style={{ margin: 0, fontSize: 17 }}>{selectedNode.category_name}</h3>
                    <span className="pill pill-gray" style={{ fontFamily: "monospace", fontSize: 11.5 }}>
                      {selectedNode.category_code} · L{selectedNode.level}
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {selectedNode.catalog_type !== "his_fee" && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() =>
                        onOpenCreateDrawer({
                          mode: "create",
                          defaultCatType: selectedNode.catalog_type,
                          defaultParentCode: selectedNode.category_code,
                          defaultKind: "std_sub"
                        })
                      }
                    >
                      <Plus size={13} /> 新增子分类
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onOpenCreateDrawer({
                        mode: "edit",
                        editNode: selectedNode,
                        defaultCatType: selectedNode.catalog_type
                      })
                    }
                  >
                    <Edit3 size={12} /> 编辑分类
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      onJumpToMapWithCat(
                        selectedNode.category_code,
                        selectedNode.catalog_type === "his_fee" ? "his_fee" : "std",
                        selectedNode.catalog_type
                      )
                    }
                  >
                    去对码台筛选 <ArrowRight size={12} />
                  </button>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>涵盖标准目录项 (含子级)</div>
                  <div className="tabular" style={{ fontSize: 20, fontWeight: 700, fontFamily: "monospace", marginTop: 2 }}>
                    {selectedNode.subtree_std_item_count ?? selectedNode.std_item_count ?? 0}
                  </div>
                </div>
                <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>已归属院内项目</div>
                  <div className="tabular" style={{ fontSize: 20, fontWeight: 700, fontFamily: "monospace", marginTop: 2 }}>
                    {selectedNode.mapped_count ?? mappedTotal}
                  </div>
                </div>
                <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    生效控费规则 (直挂 {directRuleCount} + 继承 {Math.max(0, totalRuleCount - directRuleCount)})
                  </div>
                  <div className="tabular" style={{ fontSize: 20, fontWeight: 700, fontFamily: "monospace", color: "var(--primary)", marginTop: 2 }}>
                    {totalRuleCount}
                  </div>
                </div>
              </div>
            </div>

            {/* Governance 3 Tabs */}
            <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, borderBottom: "1px solid var(--border-soft)", paddingBottom: 10 }}>
                <div className="seg-group">
                  <button
                    type="button"
                    className={`seg-btn ${detailTab === "rules" ? "active" : ""}`}
                    onClick={() => setDetailTab("rules")}
                  >
                    生效控费规则 ({totalRuleCount})
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${detailTab === "items" ? "active" : ""}`}
                    onClick={() => setDetailTab("items")}
                  >
                    归属院内项目 ({mappedTotal})
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${detailTab === "children" ? "active" : ""}`}
                    onClick={() => setDetailTab("children")}
                  >
                    下级子分类 ({directChildren.length})
                  </button>
                </div>

                {detailTab === "rules" && (
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    对码归入本分类（及子分类）的项目将自动继承这些规则
                  </span>
                )}
              </div>

              {/* TAB 1: RULES */}
              {detailTab === "rules" && (
                selectedNode.catalog_type === "his_fee" ? (
                  <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                    「院内收费分类」用于财务口径分组与队列筛选；规则控费请绑定在「国标与控费分类」节点上。
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {(catRulesRes?.inherited_rules?.length || 0) > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <strong style={{ fontSize: 12.5, color: "var(--text-sub)" }}>
                          从上级分类自动继承的规则（{catRulesRes!.inherited_rules.length}）
                        </strong>
                        {catRulesRes!.inherited_rules.map((r) => (
                          <div
                            key={`${r.binding_id}-${r.rule_id}`}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              padding: "8px 10px",
                              borderRadius: 8,
                              background: "var(--bg-subtle)",
                              border: "1px solid var(--border-soft)",
                              fontSize: 12.5
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span className="pill pill-gray" style={{ fontSize: 11 }}>
                                继承自 {r.bound_category_code} {r.bound_category_name}
                              </span>
                              <code style={{ fontSize: 11.5 }}>{r.rule_code}</code>
                              <strong>{r.rule_name}</strong>
                            </div>
                            <span className={`pill ${r.severity === "block" ? "pill-red" : "pill-amber"}`} style={{ fontSize: 11 }}>
                              {r.severity === "block" ? "拦截" : "提醒"}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <strong style={{ fontSize: 12.5 }}>
                        本分类直接挂接的规则（{catRulesRes?.direct_rules?.length || 0}）
                      </strong>
                      {(catRulesRes?.direct_rules?.length || 0) === 0 ? (
                        <div style={{ padding: 14, borderRadius: 8, border: "1px dashed var(--border)", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                          当前分类暂无直挂规则，可直接在下方检索规则一键挂接
                        </div>
                      ) : (
                        catRulesRes!.direct_rules.map((r) => (
                          <div
                            key={`${r.binding_id}-${r.rule_id}`}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              padding: "8px 10px",
                              borderRadius: 8,
                              background: "var(--bg-card)",
                              border: "1px solid var(--border)",
                              fontSize: 12.5
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span className="pill pill-blue" style={{ fontSize: 11 }}>
                                <ShieldCheck size={11} /> 本类直挂
                              </span>
                              <code style={{ fontSize: 11.5 }}>{r.rule_code}</code>
                              <strong>{r.rule_name}</strong>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "var(--danger)", fontSize: 11.5 }}
                              onClick={() => void handleUnbindRule(r.binding_id)}
                            >
                              <Trash2 size={11} /> 解绑
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    <div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                      <strong style={{ fontSize: 12.5 }}>给「{selectedNode.category_name}」新增挂接控费规则</strong>
                      <input
                        className="input"
                        value={ruleSearch}
                        onChange={(e) => setRuleSearch(e.target.value)}
                        placeholder="输入规则编码或名称检索（如 60A01 / 限女性 / 支架 / 物理治疗）..."
                      />
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 6 }}>
                        {ruleOptions
                          .filter((opt) => !(catRulesRes?.direct_rules || []).some((d) => d.rule_id === opt.id))
                          .map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              className="btn btn-sm"
                              style={{ justifyContent: "space-between", textAlign: "left" }}
                              onClick={() => void handleBindRule(opt.id)}
                            >
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                <code style={{ marginRight: 6 }}>{opt.rule_code}</code>
                                {opt.rule_name}
                              </span>
                              <span style={{ color: "var(--primary)", flexShrink: 0 }}>+ 挂接</span>
                            </button>
                          ))}
                      </div>
                    </div>
                  </div>
                )
              )}

              {/* TAB 2: MAPPED HIS ITEMS */}
              {detailTab === "items" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 220, fontSize: 12 }}
                      value={addItemQuery}
                      onChange={(e) => setAddItemQuery(e.target.value)}
                      placeholder="搜院内编码或名称直接纳入本分类..."
                    />
                  </div>
                  {addItemCandidates.length > 0 && (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 6, background: "var(--bg-subtle)", padding: 8, borderRadius: 8 }}>
                      {addItemCandidates
                        .filter((c) => c.id !== null && !mappedItems.some((m) => m.id === c.id))
                        .map((c) => (
                          <button
                            key={c.id!}
                            type="button"
                            className="btn btn-sm"
                            style={{ justifyContent: "space-between", textAlign: "left" }}
                            onClick={() => void handleAssignItem(c.id!)}
                          >
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              + {c.his_item_code} · {c.his_item_name}
                            </span>
                            <span style={{ color: "var(--primary)", flexShrink: 0 }}>纳入</span>
                          </button>
                        ))}
                    </div>
                  )}

                  {mappedItems.length === 0 ? (
                    <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                      当前分类（含子分类）暂无已归属的院内对码项目
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 380, overflowY: "auto" }}>
                      {mappedItems.map((m) => {
                        const ins = formatInsurClassBadge(m.category_attrs);
                        return (
                          <div
                            key={`${m.source_ds_code}-${m.catalog_type}-${m.his_item_code}`}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              padding: "8px 10px",
                              borderRadius: 8,
                              background: "var(--bg-subtle)",
                              border: "1px solid var(--border-soft)",
                              fontSize: 12.5
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flexWrap: "wrap" }}>
                              <code style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{m.his_item_code}</code>
                              <strong>{m.his_item_name}</strong>
                              {ins && (
                                <span className={`pill ${ins.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                                  {ins.label}
                                </span>
                              )}
                              {m.std_category_code && (
                                <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                                  {m.std_category_name || m.std_category_code}
                                </span>
                              )}
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                              <span style={{ fontFamily: "monospace", fontSize: 11.5, color: "var(--text-muted)" }}>
                                标准码: {m.std_code || "-"}
                              </span>
                              {m.id !== null && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ fontSize: 11, color: "var(--text-muted)" }}
                                  onClick={() => void handleRemoveItem(m)}
                                >
                                  移出
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: DIRECT CHILD CATEGORIES */}
              {detailTab === "children" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {directChildren.length === 0 ? (
                    <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                      当前已是叶子分类，点击上方「+ 新增子分类」即可继续细分管理
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
                      {directChildren.map((ch) => (
                        <div
                          key={ch.category_code}
                          onClick={() => setSelectedCode(ch.category_code)}
                          style={{
                            padding: 10,
                            borderRadius: 9,
                            border: "1px solid var(--border)",
                            background: "var(--bg-subtle)",
                            cursor: "pointer",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                            <strong style={{ fontSize: 12.5 }}>{ch.category_name}</strong>
                            {(ch.effective_rule_count || 0) > 0 && (
                              <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                                {ch.effective_rule_count}规则
                              </span>
                            )}
                          </div>
                          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)", fontFamily: "monospace" }}>
                            <span>
                              {ch.category_code} · L{ch.level}
                            </span>
                            <span>
                              {ch.mapped_count || 0}/{ch.subtree_std_item_count ?? ch.std_item_count ?? 0}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
