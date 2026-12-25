import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Edit3, FolderPlus, Link2, Plus, Search, ShieldCheck, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { CategoryRulesRes, CAT_BADGE_META, FORM_CATALOG_OPTIONS, StdCategoryItem } from "./catalogTypes";

interface CategoryTreeNode {
  item: StdCategoryItem;
  children: CategoryTreeNode[];
}

interface RuleOptionItem {
  id: number;
  rule_code: string;
  rule_name: string;
  severity: string;
  status: string;
}

interface CategoryTreePanelProps {
  catalogType: string;
  mode: "std" | "his_fee";
  onModeChange?: (next: "std" | "his_fee") => void;
  selectedCode: string;
  onSelect: (code: string, node: StdCategoryItem | null) => void;
  onChanged?: () => void;
  onError: (msg: string) => void;
  onRequestCreate?: (parent?: StdCategoryItem) => void;
  onRequestEdit?: (node: StdCategoryItem) => void;
  refreshTick?: number;
  allowManage?: boolean;
  allowModeSwitch?: boolean;
  maxHeight?: number;
}

function buildCategoryTree(items: StdCategoryItem[]): CategoryTreeNode[] {
  const nodeMap = new Map<string, CategoryTreeNode>();
  for (const it of items) {
    nodeMap.set(`${it.catalog_type}::${it.category_code}`, { item: it, children: [] });
  }
  const roots: CategoryTreeNode[] = [];
  for (const it of items) {
    const key = `${it.catalog_type}::${it.category_code}`;
    const node = nodeMap.get(key)!;
    const pKey = it.parent_code ? `${it.catalog_type}::${it.parent_code}` : "";
    const parent = pKey && pKey !== key ? nodeMap.get(pKey) : undefined;
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export const CategoryTreePanel: React.FC<CategoryTreePanelProps> = ({
  catalogType,
  mode,
  onModeChange,
  selectedCode,
  onSelect,
  onChanged,
  onError,
  onRequestCreate,
  onRequestEdit,
  refreshTick = 0,
  allowManage = true,
  allowModeSwitch = true,
  maxHeight = 520
}) => {
  const [treeQuery, setTreeQuery] = useState("");
  const [onlyWithRules, setOnlyWithRules] = useState(false);
  const [categories, setCategories] = useState<StdCategoryItem[]>([]);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);

  // Category create / edit modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<StdCategoryItem | null>(null);
  const [catForm, setCatForm] = useState({
    catalog_type: "charge",
    category_code: "",
    category_name: "",
    parent_code: ""
  });

  // Category rules modal
  const [ruleModalCat, setRuleModalCat] = useState<StdCategoryItem | null>(null);
  const [catRulesRes, setCatRulesRes] = useState<CategoryRulesRes | null>(null);
  const [ruleQuery, setRuleQuery] = useState("");
  const [ruleOptions, setRuleOptions] = useState<RuleOptionItem[]>([]);

  const loadCategories = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ include_stats: "true", limit: "3000" });
      if (mode === "his_fee") {
        qs.set("catalog_type", "his_fee");
      } else if (catalogType) {
        qs.set("catalog_type", catalogType);
      }
      if (treeQuery.trim()) {
        qs.set("keyword", treeQuery.trim());
      }
      const res = await apiFetch<{ total: number; items: StdCategoryItem[] }>(
        `/api/v1/catalog/std-categories?${qs.toString()}`
      );
      const list = res.items || [];
      setCategories(list);
      setExpanded((prev) => {
        const next = { ...prev };
        for (const it of list) {
          const k = `${it.catalog_type}::${it.category_code}`;
          if (treeQuery.trim()) {
            next[k] = true;
          } else if (it.level <= 1 && next[k] === undefined && list.length <= 250) {
            next[k] = false;
          }
        }
        return next;
      });
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载分类树失败");
    } finally {
      setLoading(false);
    }
  }, [catalogType, mode, treeQuery, onError]);

  useEffect(() => {
    const t = setTimeout(() => void loadCategories(), 180);
    return () => clearTimeout(t);
  }, [loadCategories, refreshTick]);

  const visibleItems = useMemo(() => {
    if (!onlyWithRules) return categories;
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
  }, [categories, onlyWithRules]);

  const treeRoots = useMemo(() => buildCategoryTree(visibleItems), [visibleItems]);

  const loadRulesForNode = async (node: StdCategoryItem) => {
    setRuleModalCat(node);
    setRuleQuery("");
    try {
      const qs = new URLSearchParams({
        category_code: node.category_code,
        catalog_type: node.catalog_type,
        include_inherited: "true"
      });
      const res = await apiFetch<CategoryRulesRes>(`/api/v1/catalog/category-rules?${qs.toString()}`);
      setCatRulesRes(res);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载分类控费规则失败");
    }
  };

  useEffect(() => {
    if (!ruleModalCat) return;
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ limit: "15" });
        if (ruleQuery.trim()) qs.set("keyword", ruleQuery.trim());
        const rows = await apiFetch<RuleOptionItem[]>(`/api/v1/catalog/rule-options?${qs.toString()}`);
        setRuleOptions(rows || []);
      } catch {
        setRuleOptions([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [ruleModalCat, ruleQuery]);

  const handleBindRule = async (ruleId: number) => {
    if (!ruleModalCat) return;
    try {
      await apiFetch("/api/v1/catalog/category-rules", {
        method: "POST",
        body: JSON.stringify({
          catalog_type: ruleModalCat.catalog_type,
          category_code: ruleModalCat.category_code,
          rule_id: ruleId
        })
      });
      await loadRulesForNode(ruleModalCat);
      await loadCategories();
      onChanged?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : "挂接分类规则失败");
    }
  };

  const handleUnbindRule = async (bindingId: number) => {
    if (!ruleModalCat) return;
    try {
      await apiFetch(`/api/v1/catalog/category-rules/${bindingId}`, { method: "DELETE" });
      await loadRulesForNode(ruleModalCat);
      await loadCategories();
      onChanged?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : "解绑分类规则失败");
    }
  };

  const openCreateCat = (parent?: StdCategoryItem) => {
    if (onRequestCreate) {
      onRequestCreate(parent);
      return;
    }
    setEditingCat(null);
    setCatForm({
      catalog_type: parent?.catalog_type || (mode === "his_fee" ? "his_fee" : catalogType || "charge"),
      category_code: "",
      category_name: "",
      parent_code: parent?.category_code || ""
    });
    setCatModalOpen(true);
  };

  const openEditCat = (node: StdCategoryItem) => {
    if (onRequestEdit) {
      onRequestEdit(node);
      return;
    }
    setEditingCat(node);
    setCatForm({
      catalog_type: node.catalog_type,
      category_code: node.category_code,
      category_name: node.category_name,
      parent_code: node.parent_code || ""
    });
    setCatModalOpen(true);
  };

  const saveCategoryModal = async () => {
    try {
      if (editingCat) {
        await apiFetch(`/api/v1/catalog/std-categories/${editingCat.id}`, {
          method: "PUT",
          body: JSON.stringify({
            category_name: catForm.category_name.trim(),
            parent_code: catForm.parent_code.trim() || null
          })
        });
      } else {
        await apiFetch("/api/v1/catalog/std-categories", {
          method: "POST",
          body: JSON.stringify({
            catalog_type: catForm.catalog_type,
            category_code: catForm.category_code.trim(),
            category_name: catForm.category_name.trim(),
            parent_code: catForm.parent_code.trim() || null
          })
        });
      }
      setCatModalOpen(false);
      await loadCategories();
      onChanged?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存分类失败");
    }
  };

  const handleDeleteCat = async (node: StdCategoryItem) => {
    try {
      await apiFetch(`/api/v1/catalog/std-categories/${node.id}`, { method: "DELETE" });
      if (selectedCode === node.category_code) onSelect("", null);
      await loadCategories();
      onChanged?.();
    } catch (e) {
      onError(e instanceof Error ? e.message : "停用分类失败");
    }
  };

  const renderNode = (node: CategoryTreeNode, depth: number) => {
    const it = node.item;
    const key = `${it.catalog_type}::${it.category_code}`;
    const hasChildren = node.children.length > 0;
    const isOpen = !!expanded[key] || !!treeQuery.trim() || onlyWithRules;
    const active = selectedCode === it.category_code;
    const ruleCnt = it.effective_rule_count || 0;
    const subCnt = it.subtree_std_item_count ?? it.std_item_count ?? 0;
    const mapCnt = it.mapped_count || 0;

    return (
      <div key={key} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            padding: "5px 6px",
            paddingLeft: 6 + depth * 12,
            borderRadius: 7,
            border: active ? "1px solid var(--primary)" : "1px solid transparent",
            background: active ? "var(--primary-soft)" : "transparent",
            cursor: "pointer"
          }}
          onClick={() => onSelect(active ? "" : it.category_code, active ? null : it)}
        >
          {hasChildren ? (
            <button
              type="button"
              style={{ border: "none", background: "transparent", padding: 0, cursor: "pointer", color: "var(--text-muted)", display: "flex" }}
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => ({ ...prev, [key]: !isOpen }));
              }}
              title={isOpen ? "收起子分类" : "展开子分类"}
            >
              {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            </button>
          ) : (
            <span style={{ width: 13, flexShrink: 0 }} />
          )}

          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: active ? 600 : 500,
                  color: active ? "var(--primary)" : "var(--text-main)",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap"
                }}
                title={`${it.category_code} · ${it.category_name}`}
              >
                {it.category_name}
              </span>
              {ruleCnt > 0 && (
                <button
                  type="button"
                  className="pill pill-blue"
                  style={{ fontSize: 10, padding: "0 5px", border: "none", cursor: "pointer", flexShrink: 0 }}
                  onClick={(e) => {
                    e.stopPropagation();
                    void loadRulesForNode(it);
                  }}
                  title="查看/管理该分类自动生效的控费规则"
                >
                  {ruleCnt}规则
                </button>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 10.5, color: "var(--text-muted)" }}>
              <span style={{ fontFamily: "monospace" }}>{it.category_code}</span>
              <span className="tabular">
                {mapCnt > 0 ? `${mapCnt}/${subCnt}` : `${subCnt}项`}
              </span>
            </div>
          </div>

          {allowManage && mode === "std" && active && (
            <div style={{ display: "flex", gap: 2 }} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 4px" }}
                title="查看/挂接规则"
                onClick={() => void loadRulesForNode(it)}
              >
                <Link2 size={11} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 4px" }}
                title="新增子分类"
                onClick={() => openCreateCat(it)}
              >
                <Plus size={11} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 4px" }}
                title="编辑分类"
                onClick={() => openEditCat(it)}
              >
                <Edit3 size={11} />
              </button>
            </div>
          )}
        </div>
        {hasChildren && isOpen && node.children.map((ch) => renderNode(ch, depth + 1))}
      </div>
    );
  };

  return (
    <div className="card" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
        <strong style={{ fontSize: 12.5 }}>
          {mode === "his_fee" ? "院内收费分类 (16类)" : "标准分类树"}
        </strong>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <span className="tabular" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {loading ? "..." : `${visibleItems.length}类`}
          </span>
          {allowManage && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "2px 6px", fontSize: 11 }}
              onClick={() => openCreateCat()}
              title="新建自定义分类"
            >
              <FolderPlus size={12} />
            </button>
          )}
        </div>
      </div>

      {allowModeSwitch && onModeChange && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          <button
            type="button"
            className={`btn btn-sm ${mode === "std" ? "btn-primary" : ""}`}
            style={{ fontSize: 11 }}
            onClick={() => {
              onModeChange("std");
              onSelect("", null);
            }}
          >
            国标分类树
          </button>
          <button
            type="button"
            className={`btn btn-sm ${mode === "his_fee" ? "btn-primary" : ""}`}
            style={{ fontSize: 11 }}
            onClick={() => {
              onModeChange("his_fee");
              onSelect("", null);
            }}
          >
            院内收费分类
          </button>
        </div>
      )}

      <div style={{ position: "relative" }}>
        <Search size={12} style={{ position: "absolute", left: 8, top: 9, color: "var(--text-muted)" }} />
        <input
          className="input"
          style={{ paddingLeft: 25, fontSize: 12 }}
          value={treeQuery}
          onChange={(e) => setTreeQuery(e.target.value)}
          placeholder="筛选分类编码或名称..."
        />
      </div>

      {mode === "std" && (
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-sub)", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={onlyWithRules}
            onChange={(e) => setOnlyWithRules(e.target.checked)}
          />
          仅显示绑定了控费规则的分类
        </label>
      )}

      <div style={{ maxHeight, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
        <button
          type="button"
          className={`btn btn-sm ${selectedCode === "" ? "btn-primary" : ""}`}
          style={{ justifyContent: "space-between", textAlign: "left", fontSize: 12 }}
          onClick={() => onSelect("", null)}
        >
          <span>全部分类</span>
          <span className="tabular" style={{ fontSize: 11 }}>不限</span>
        </button>
        {treeRoots.map((r) => renderNode(r, 0))}
      </div>

      {/* Category Create / Edit Modal */}
      {catModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 60
          }}
        >
          <div className="card" style={{ width: 420, maxWidth: "92vw", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14 }}>{editingCat ? "编辑分类节点" : "新增分类节点"}</strong>
              <button type="button" className="btn btn-sm" onClick={() => setCatModalOpen(false)}>
                <X size={13} />
              </button>
            </div>
            {!editingCat && (
              <label style={{ fontSize: 12 }}>
                <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>所属目录</span>
                <select
                  className="select"
                  value={catForm.catalog_type}
                  onChange={(e) => setCatForm((p) => ({ ...p, catalog_type: e.target.value }))}
                >
                  {FORM_CATALOG_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                  <option value="his_fee">院内收费分类 (his_fee)</option>
                </select>
              </label>
            )}
            <label style={{ fontSize: 12 }}>
              <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>分类编码 *</span>
              <input
                className="input"
                disabled={!!editingCat}
                style={{ fontFamily: "monospace" }}
                value={catForm.category_code}
                onChange={(e) => setCatForm((p) => ({ ...p, category_code: e.target.value }))}
                placeholder="如 CUSTOM_HIGH_MAT"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>分类名称 *</span>
              <input
                className="input"
                value={catForm.category_name}
                onChange={(e) => setCatForm((p) => ({ ...p, category_name: e.target.value }))}
                placeholder="如 重点监控高值耗材"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>上级分类编码（留空为顶级）</span>
              <input
                className="input"
                style={{ fontFamily: "monospace" }}
                value={catForm.parent_code}
                onChange={(e) => setCatForm((p) => ({ ...p, parent_code: e.target.value }))}
                placeholder="如 C1401"
              />
            </label>
            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
              {editingCat ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: "var(--danger)" }}
                  onClick={() => {
                    void handleDeleteCat(editingCat);
                    setCatModalOpen(false);
                  }}
                >
                  <Trash2 size={12} /> 停用分类
                </button>
              ) : (
                <span />
              )}
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setCatModalOpen(false)}>取消</button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveCategoryModal()}>保存</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Category Rules Drawer/Modal */}
      {ruleModalCat && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 60
          }}
        >
          <div className="card" style={{ width: 560, maxWidth: "94vw", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <ShieldCheck size={16} color="var(--primary)" />
                <strong style={{ fontSize: 14 }}>
                  分类控费规则：{ruleModalCat.category_name} ({ruleModalCat.category_code})
                </strong>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setRuleModalCat(null)}>
                <X size={13} />
              </button>
            </div>

            {catRulesRes && catRulesRes.breadcrumbs.length > 0 && (
              <div style={{ fontSize: 12, color: "var(--text-sub)", background: "var(--bg-subtle)", padding: "6px 10px", borderRadius: 6 }}>
                路径：
                {(CAT_BADGE_META[ruleModalCat.catalog_type]?.label || ruleModalCat.catalog_type)} &gt;{" "}
                {catRulesRes.breadcrumbs.map((b) => `${b.category_code} ${b.category_name}`).join(" > ")}
              </div>
            )}

            <div style={{ maxHeight: 230, overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              {(!catRulesRes || catRulesRes.all_rules.length === 0) ? (
                <div style={{ fontSize: 12, color: "var(--text-muted)", padding: 12, textAlign: "center" }}>
                  该分类及其上级分类暂未挂接规则，可从下方检索规则直接绑定
                </div>
              ) : (
                catRulesRes.all_rules.map((r) => (
                  <div
                    key={`${r.binding_id}-${r.rule_id}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 10px",
                      borderRadius: 8,
                      background: "var(--bg-subtle)",
                      border: "1px solid var(--border-soft)"
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span className={`pill ${r.is_inherited ? "pill-gray" : "pill-blue"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                          {r.is_inherited ? `继承(${r.bound_category_code})` : "本类直挂"}
                        </span>
                        <span style={{ fontFamily: "monospace", fontSize: 11.5 }}>{r.rule_code}</span>
                        <strong style={{ fontSize: 12.5 }}>{r.rule_name}</strong>
                      </div>
                    </div>
                    {!r.is_inherited && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "var(--danger)", fontSize: 11 }}
                        onClick={() => void handleUnbindRule(r.binding_id)}
                      >
                        解绑
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>

            <div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>给「{ruleModalCat.category_name}」新增挂接规则</span>
              <input
                className="input"
                value={ruleQuery}
                onChange={(e) => setRuleQuery(e.target.value)}
                placeholder="输入规则编码或名称检索（如 60A01 / 限女性 / 支架）..."
              />
              <div style={{ maxHeight: 150, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                {ruleOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: "space-between", textAlign: "left" }}
                    onClick={() => void handleBindRule(opt.id)}
                  >
                    <span>
                      <code style={{ marginRight: 6 }}>{opt.rule_code}</code>
                      {opt.rule_name}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--primary)" }}>+ 挂接</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
