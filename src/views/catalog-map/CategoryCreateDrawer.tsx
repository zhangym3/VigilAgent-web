import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FolderPlus, ShieldCheck, Sparkles, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CatalogMappingItem,
  CatalogTargetTypeItem,
  CategoryRulesRes,
  CAT_BADGE_META,
  FORM_CATALOG_OPTIONS,
  StdCategoryItem
} from "./catalogTypes";

export type CategoryKindType = "custom_ctrl" | "std_sub" | "his_fee";

interface RuleOptionItem {
  id: number;
  rule_code: string;
  rule_name: string;
  severity: string;
  status: string;
}

export interface CategorySavedSummary {
  category_code: string;
  category_name: string;
  catalog_type: string;
  boundRules: number;
  assignedItems: number;
  deleted?: boolean;
}

interface CategoryCreateDrawerProps {
  open: boolean;
  mode: "create" | "edit";
  editNode?: StdCategoryItem | null;
  catalogTypes?: CatalogTargetTypeItem[];
  defaultCatType?: string;
  defaultParentCode?: string;
  defaultKind?: CategoryKindType;
  preAssignMappingIds?: number[];
  onClose: () => void;
  onSaved: (summary: CategorySavedSummary) => void;
  onError: (msg: string) => void;
}

function suggestCode(catalogType: string, parentCode: string, existingCodes: Set<string>): string {
  const cleanParent = parentCode.trim();
  const prefix = cleanParent
    ? cleanParent
    : catalogType === "his_fee"
    ? "HF"
    : catalogType === "material"
    ? "C99"
    : catalogType === "drug"
    ? "J99"
    : catalogType === "disease"
    ? "Z99"
    : catalogType === "operation"
    ? "99"
    : "ZK";

  for (let seq = 1; seq <= 999; seq += 1) {
    const cand = cleanParent ? `${prefix}${String(seq).padStart(2, "0")}` : `${prefix}_${String(seq).padStart(2, "0")}`;
    if (!existingCodes.has(cand)) return cand;
  }
  return `${prefix}_${Date.now().toString().slice(-4)}`;
}

export const CategoryCreateDrawer: React.FC<CategoryCreateDrawerProps> = ({
  open,
  mode,
  editNode,
  catalogTypes,
  defaultCatType = "charge",
  defaultParentCode = "",
  defaultKind,
  preAssignMappingIds = [],
  onClose,
  onSaved,
  onError
}) => {
  const [kind, setKind] = useState<CategoryKindType>("custom_ctrl");
  const [catalogType, setCatalogType] = useState<string>("charge");
  const [parentCode, setParentCode] = useState<string>("");
  const [categoryCode, setCategoryCode] = useState<string>("");
  const [categoryName, setCategoryName] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<number>(0);

  const [parentOptions, setParentOptions] = useState<StdCategoryItem[]>([]);
  const [parentRules, setParentRules] = useState<CategoryRulesRes | null>(null);

  const [ruleSearch, setRuleSearch] = useState("");
  const [ruleOptions, setRuleOptions] = useState<RuleOptionItem[]>([]);
  const [selectedRuleIds, setSelectedRuleIds] = useState<number[]>([]);

  const [itemSearch, setItemSearch] = useState("");
  const [itemOptions, setItemOptions] = useState<CatalogMappingItem[]>([]);
  const [selectedMappingIds, setSelectedMappingIds] = useState<number[]>([]);

  const [submitting, setSubmitting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Initialize form state when drawer opens
  useEffect(() => {
    if (!open) return;
    setConfirmDelete(false);
    setRuleSearch("");
    setItemSearch("");
    setSelectedRuleIds([]);

    if (mode === "edit" && editNode) {
      const initType = editNode.catalog_type || "charge";
      setKind(initType === "his_fee" ? "his_fee" : "std_sub");
      setCatalogType(initType);
      setParentCode(editNode.parent_code || "");
      setCategoryCode(editNode.category_code);
      setCategoryName(editNode.category_name);
      setSortOrder(editNode.sort_order ?? 0);
      setSelectedMappingIds([]);
    } else {
      const initType = defaultCatType === "his_fee" ? "his_fee" : defaultCatType || "charge";
      const initKind: CategoryKindType =
        defaultKind || (initType === "his_fee" ? "his_fee" : defaultParentCode ? "std_sub" : "custom_ctrl");
      setKind(initKind);
      setCatalogType(initKind === "his_fee" ? "his_fee" : initType);
      setParentCode(defaultParentCode || "");
      setCategoryCode("");
      setCategoryName("");
      setSortOrder(0);
      setSelectedMappingIds(preAssignMappingIds || []);
    }
  }, [open, mode, editNode, defaultCatType, defaultParentCode, defaultKind, preAssignMappingIds]);

  // Load parent category options for chosen catalogType
  const loadParentOptions = useCallback(async (ctype: string) => {
    try {
      const res = await apiFetch<{ items: StdCategoryItem[] }>(
        `/api/v1/catalog/std-categories?catalog_type=${encodeURIComponent(ctype)}&limit=3000`
      );
      const list = res.items || [];
      setParentOptions(list);
      return list;
    } catch {
      setParentOptions([]);
      return [];
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadParentOptions(catalogType).then((list) => {
      if (mode === "create") {
        const codes = new Set(list.map((c) => c.category_code));
        setCategoryCode((prev) => prev || suggestCode(catalogType, parentCode, codes));
      }
    });
  }, [open, catalogType, mode, loadParentOptions]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load inherited rules preview from selected parent category
  useEffect(() => {
    if (!open || mode !== "create" || !parentCode.trim() || catalogType === "his_fee") {
      setParentRules(null);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({
      category_code: parentCode.trim(),
      catalog_type: catalogType,
      include_inherited: "true"
    });
    void apiFetch<CategoryRulesRes>(`/api/v1/catalog/category-rules?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setParentRules(res);
      })
      .catch(() => {
        if (!cancelled) setParentRules(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, mode, parentCode, catalogType]);

  // Search rule options
  useEffect(() => {
    if (!open || mode !== "create" || catalogType === "his_fee") return;
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ limit: "20" });
        if (ruleSearch.trim()) qs.set("keyword", ruleSearch.trim());
        const rows = await apiFetch<RuleOptionItem[]>(`/api/v1/catalog/rule-options?${qs.toString()}`);
        setRuleOptions(rows || []);
      } catch {
        setRuleOptions([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [open, mode, catalogType, ruleSearch]);

  // Search mapping items to include
  useEffect(() => {
    if (!open || mode !== "create") return;
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ status: "all", limit: "20" });
        if (catalogType !== "his_fee") qs.set("catalog_type", catalogType);
        if (itemSearch.trim()) qs.set("keyword", itemSearch.trim());
        const res = await apiFetch<{ items: CatalogMappingItem[] }>(`/api/v1/catalog/mappings?${qs.toString()}`);
        setItemOptions(res.items || []);
      } catch {
        setItemOptions([]);
      }
    }, 180);
    return () => clearTimeout(t);
  }, [open, mode, catalogType, itemSearch]);

  // Escape key close
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const breadcrumbs = useMemo(() => {
    const byCode = new Map(parentOptions.map((c) => [c.category_code, c]));
    const chain: StdCategoryItem[] = [];
    const seen = new Set<string>();
    let cur: string | null = parentCode.trim() || null;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      const node = byCode.get(cur);
      if (!node) break;
      chain.unshift(node);
      cur = node.parent_code;
    }
    return chain;
  }, [parentOptions, parentCode]);

  const computedLevel = Math.min(10, breadcrumbs.length + 1);
  const existingCodeSet = useMemo(() => new Set(parentOptions.map((c) => c.category_code)), [parentOptions]);

  const handleKindChange = (nextKind: CategoryKindType) => {
    setKind(nextKind);
    if (nextKind === "his_fee") {
      setCatalogType("his_fee");
      setParentCode("");
      setCategoryCode("");
    } else if (catalogType === "his_fee") {
      const target = defaultCatType && defaultCatType !== "his_fee" ? defaultCatType : "charge";
      setCatalogType(target);
      setParentCode("");
      setCategoryCode("");
    }
  };

  const handleCatalogTypeChange = (nextType: string) => {
    setCatalogType(nextType);
    setParentCode("");
    setCategoryCode("");
    if (nextType === "his_fee") setKind("his_fee");
    else if (kind === "his_fee") setKind("custom_ctrl");
  };

  const handleSubmit = async () => {
    const code = categoryCode.trim();
    const name = categoryName.trim();
    if (!code || !name) {
      onError("请填写必填项：分类编码与分类名称");
      return;
    }
    setSubmitting(true);
    try {
      if (mode === "edit" && editNode) {
        await apiFetch(`/api/v1/catalog/std-categories/${editNode.id}`, {
          method: "PUT",
          body: JSON.stringify({
            category_name: name,
            parent_code: parentCode.trim() || null,
            sort_order: Number(sortOrder) || 0
          })
        });
        onSaved({
          category_code: code,
          category_name: name,
          catalog_type: catalogType,
          boundRules: 0,
          assignedItems: 0
        });
      } else {
        await apiFetch("/api/v1/catalog/std-categories", {
          method: "POST",
          body: JSON.stringify({
            catalog_type: catalogType,
            category_code: code,
            category_name: name,
            parent_code: parentCode.trim() || null,
            sort_order: Number(sortOrder) || 0
          })
        });

        let boundCnt = 0;
        if (catalogType !== "his_fee" && selectedRuleIds.length > 0) {
          for (const rid of selectedRuleIds) {
            await apiFetch("/api/v1/catalog/category-rules", {
              method: "POST",
              body: JSON.stringify({
                catalog_type: catalogType,
                category_code: code,
                rule_id: rid
              })
            });
            boundCnt += 1;
          }
        }

        let assignedCnt = 0;
        if (selectedMappingIds.length > 0) {
          const batchRes = await apiFetch<{ updated_count: number }>("/api/v1/catalog/mappings/batch-category", {
            method: "POST",
            body: JSON.stringify(
              catalogType === "his_fee"
                ? { mapping_ids: selectedMappingIds, his_category_code: code, his_category_name: name }
                : { mapping_ids: selectedMappingIds, std_category_code: code }
            )
          });
          assignedCnt = batchRes.updated_count || selectedMappingIds.length;
        }

        onSaved({
          category_code: code,
          category_name: name,
          catalog_type: catalogType,
          boundRules: boundCnt,
          assignedItems: assignedCnt
        });
      }
      onClose();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存分类失败");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeactivate = async () => {
    if (!editNode) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/v1/catalog/std-categories/${editNode.id}`, { method: "DELETE" });
      onSaved({
        category_code: editNode.category_code,
        category_name: editNode.category_name,
        catalog_type: editNode.catalog_type,
        boundRules: 0,
        assignedItems: 0,
        deleted: true
      });
      onClose();
    } catch (e) {
      onError(e instanceof Error ? e.message : "停用分类失败");
    } finally {
      setSubmitting(false);
    }
  };

  if (!open) return null;

  const typeLabel = CAT_BADGE_META[catalogType]?.label || catalogType;

  return (
    <>
      <div className="cat-drawer-backdrop" onClick={onClose} />
      <aside className="cat-drawer-panel" role="dialog" aria-label={mode === "edit" ? "编辑分类" : "新增分类"}>
        {/* Header */}
        <div
          style={{
            padding: "12px 16px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <FolderPlus size={16} color="var(--primary)" />
              <strong style={{ fontSize: 15 }}>
                {mode === "edit" ? `编辑分类 · ${editNode?.category_code}` : "新增分类"}
              </strong>
              {mode === "create" && (
                <span className="pill pill-blue" style={{ fontSize: 11, padding: "2px 8px" }}>
                  一步创建并生效
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              创建后立即生效于分类树、对码筛选与审核引擎祖先分类链继承
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} /> 关闭
          </button>
        </div>

        {/* Scrollable Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          {/* 1. Category Kind Selector (Create Only) */}
          {mode === "create" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 12.5 }}>1. 选择分类性质</strong>
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>决定分类归属与控费生效方式</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                <button
                  type="button"
                  className={`cat-kind-card ${kind === "custom_ctrl" ? "active" : ""}`}
                  onClick={() => handleKindChange("custom_ctrl")}
                >
                  <strong style={{ fontSize: 12.5 }}>业务控费分类</strong>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.35 }}>
                    专题监管分类，适合「一类管一片」批绑规则
                  </span>
                </button>
                <button
                  type="button"
                  className={`cat-kind-card ${kind === "std_sub" ? "active" : ""}`}
                  onClick={() => handleKindChange("std_sub")}
                >
                  <strong style={{ fontSize: 12.5 }}>标准目录子分类</strong>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.35 }}>
                    挂接在国家药/诊/耗标准树下细化分类
                  </span>
                </button>
                <button
                  type="button"
                  className={`cat-kind-card ${kind === "his_fee" ? "active" : ""}`}
                  onClick={() => handleKindChange("his_fee")}
                >
                  <strong style={{ fontSize: 12.5 }}>院内收费分类</strong>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.35 }}>
                    补充 HIS 院内财务/收费项目大类
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 2. Hierarchy, Code & Name + Live Breadcrumb Preview */}
          <div
            style={{
              background: "var(--bg-subtle)",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 10
            }}
          >
            <strong style={{ fontSize: 12.5 }}>
              {mode === "create" ? "2. 分类层级与标识" : "分类层级与名称"}
            </strong>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12 }}>
                <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>所属目录大类 *</span>
                <select
                  className="select"
                  disabled={mode === "edit"}
                  value={catalogType}
                  onChange={(e) => handleCatalogTypeChange(e.target.value)}
                >
                  {((catalogTypes && catalogTypes.length > 0)
                    ? catalogTypes.filter((t) => t.is_active).map((t) => ({ value: t.code, label: t.label }))
                    : FORM_CATALOG_OPTIONS
                  ).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                  <option value="his_fee">院内收费分类 (his_fee)</option>
                </select>
              </label>

              <label style={{ fontSize: 12 }}>
                <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>
                  上级父分类（留空为顶级 L1）
                </span>
                <select
                  className="select"
                  disabled={catalogType === "his_fee"}
                  value={parentCode}
                  onChange={(e) => {
                    const nextParent = e.target.value;
                    setParentCode(nextParent);
                    if (mode === "create") {
                      setCategoryCode(suggestCode(catalogType, nextParent, existingCodeSet));
                    }
                  }}
                >
                  <option value="">-- 无上级 (作为顶级 L1) --</option>
                  {parentOptions
                    .filter((p) => !editNode || p.category_code !== editNode.category_code)
                    .map((p) => (
                      <option key={p.category_code} value={p.category_code}>
                        {"　".repeat(Math.max(0, (p.level || 1) - 1))}
                        {p.category_code} {p.category_name}
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                  <span style={{ color: "var(--text-muted)" }}>分类编码 *</span>
                  {mode === "create" && (
                    <button
                      type="button"
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "var(--primary)",
                        fontSize: 11.5,
                        cursor: "pointer",
                        padding: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 2
                      }}
                      onClick={() => setCategoryCode(suggestCode(catalogType, parentCode, existingCodeSet))}
                    >
                      <Sparkles size={11} /> 自动建议
                    </button>
                  )}
                </div>
                <input
                  className="input"
                  disabled={mode === "edit"}
                  style={{ fontFamily: "monospace" }}
                  value={categoryCode}
                  onChange={(e) => setCategoryCode(e.target.value)}
                  placeholder="如 ZK_01 或 250399"
                />
              </label>

              <label style={{ fontSize: 12 }}>
                <span style={{ color: "var(--text-muted)", display: "block", marginBottom: 3 }}>分类名称 *</span>
                <input
                  className="input"
                  value={categoryName}
                  onChange={(e) => setCategoryName(e.target.value)}
                  placeholder="如 重点监控高值支架"
                />
              </label>
            </div>

            {/* Live Breadcrumb & Level Preview */}
            <div
              style={{
                background: "var(--bg-card)",
                border: "1px solid var(--border-soft)",
                borderRadius: 8,
                padding: "8px 10px",
                display: "flex",
                flexDirection: "column",
                gap: 4
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
                <span style={{ color: "var(--text-muted)" }}>路径预览</span>
                <span className="pill pill-blue" style={{ fontSize: 11, padding: "1px 8px", fontFamily: "monospace" }}>
                  层级 L{computedLevel}
                </span>
              </div>
              <div style={{ fontSize: 12, fontWeight: 500, wordBreak: "break-all" }}>
                {[
                  typeLabel,
                  ...breadcrumbs.map((b) => `${b.category_code} ${b.category_name}`),
                  `[${mode === "edit" ? "当前" : "新建"}] ${categoryCode.trim() || "待填编码"} ${
                    categoryName.trim() || "待填名称"
                  }`
                ].join(" > ")}
              </div>
            </div>
          </div>

          {/* 3. Create & Take Effect Immediately (Create Only) */}
          {mode === "create" && (
            <div
              style={{
                background: "var(--bg-subtle)",
                border: "1px solid var(--border)",
                borderRadius: 10,
                padding: 12,
                display: "flex",
                flexDirection: "column",
                gap: 10
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 12.5 }}>3. 创建即生效配置（可选）</strong>
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>同屏完成规则挂接与项目归类</span>
              </div>

              {parentRules && parentRules.all_rules.length > 0 && (
                <div
                  style={{
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-soft)",
                    borderRadius: 8,
                    padding: "8px 10px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 5
                  }}
                >
                  <div style={{ fontSize: 11.5, color: "var(--text-sub)", display: "flex", alignItems: "center", gap: 4 }}>
                    <ShieldCheck size={13} color="var(--primary)" />
                    <span>将从上级分类自动继承生效以下 {parentRules.all_rules.length} 条规则（无需重复勾选）：</span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                    {parentRules.all_rules.map((r) => (
                      <span key={`${r.binding_id}-${r.rule_id}`} className="pill pill-blue" style={{ fontSize: 11 }}>
                        {r.rule_code} {r.rule_name}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {catalogType !== "his_fee" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 12, color: "var(--text-sub)" }}>
                      同步直挂控费规则（已选 {selectedRuleIds.length} 条）
                    </span>
                    <input
                      className="input"
                      style={{ width: 170, padding: "3px 8px", fontSize: 11.5 }}
                      value={ruleSearch}
                      onChange={(e) => setRuleSearch(e.target.value)}
                      placeholder="筛规则编码或名称..."
                    />
                  </div>
                  <div
                    style={{
                      maxHeight: 132,
                      overflowY: "auto",
                      background: "var(--bg-card)",
                      border: "1px solid var(--border-soft)",
                      borderRadius: 8,
                      padding: 6,
                      display: "flex",
                      flexDirection: "column",
                      gap: 3
                    }}
                  >
                    {ruleOptions.length === 0 ? (
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", textAlign: "center", padding: 8 }}>
                        暂无匹配规则
                      </div>
                    ) : (
                      ruleOptions.map((r) => {
                        const checked = selectedRuleIds.includes(r.id);
                        return (
                          <label
                            key={r.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              padding: "4px 6px",
                              borderRadius: 6,
                              background: checked ? "var(--primary-soft)" : "transparent",
                              fontSize: 12,
                              cursor: "pointer"
                            }}
                          >
                            <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedRuleIds((prev) =>
                                    e.target.checked ? [...prev, r.id] : prev.filter((x) => x !== r.id)
                                  )
                                }
                              />
                              <code style={{ fontSize: 11, color: "var(--text-muted)" }}>{r.rule_code}</code>
                              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                {r.rule_name}
                              </span>
                            </span>
                            <span className={`pill ${r.severity === "block" ? "pill-red" : "pill-amber"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                              {r.severity === "block" ? "拦截" : "提醒"}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 12, color: "var(--text-sub)" }}>
                    同步纳入院内对码项目（已选 {selectedMappingIds.length} 项）
                  </span>
                  <input
                    className="input"
                    style={{ width: 170, padding: "3px 8px", fontSize: 11.5 }}
                    value={itemSearch}
                    onChange={(e) => setItemSearch(e.target.value)}
                    placeholder="筛院内编码或名称..."
                  />
                </div>
                <div
                  style={{
                    maxHeight: 132,
                    overflowY: "auto",
                    background: "var(--bg-card)",
                    border: "1px solid var(--border-soft)",
                    borderRadius: 8,
                    padding: 6,
                    display: "flex",
                    flexDirection: "column",
                    gap: 3
                  }}
                >
                  {itemOptions.length === 0 ? (
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", textAlign: "center", padding: 8 }}>
                      当前目录暂无可选院内对码项
                    </div>
                  ) : (
                    itemOptions.map((m) => {
                      if (m.id === null) return null;
                      const mid = m.id;
                      const checked = selectedMappingIds.includes(mid);
                      return (
                        <label
                          key={mid}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            padding: "4px 6px",
                            borderRadius: 6,
                            background: checked ? "var(--primary-soft)" : "transparent",
                            fontSize: 12,
                            cursor: "pointer"
                          }}
                        >
                          <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, flex: 1 }}>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedMappingIds((prev) =>
                                  e.target.checked ? [...prev, mid] : prev.filter((x) => x !== mid)
                                )
                              }
                            />
                            <code style={{ fontSize: 11, color: "var(--text-muted)" }}>{m.his_item_code}</code>
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {m.his_item_name}
                            </span>
                          </span>
                          <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                            {m.std_category_code || "未归类"}
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div
          style={{
            padding: "10px 16px",
            borderTop: "1px solid var(--border)",
            background: "var(--bg-subtle)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10
          }}
        >
          {mode === "edit" && editNode ? (
            confirmDelete ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ borderColor: "var(--danger)", color: "var(--danger)" }}
                  disabled={submitting}
                  onClick={() => void handleDeactivate()}
                >
                  确认停用？
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setConfirmDelete(false)}>
                  取消
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "var(--danger)" }}
                onClick={() => setConfirmDelete(true)}
              >
                <Trash2 size={12} /> 停用分类
              </button>
            )
          ) : (
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              直挂 {selectedRuleIds.length} 条规则 · 纳入 {selectedMappingIds.length} 项对码
            </span>
          )}

          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-sm" disabled={submitting} onClick={onClose}>
              取消
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={submitting}
              onClick={() => void handleSubmit()}
            >
              {submitting ? "保存中..." : mode === "edit" ? "保存分类修改" : "创建分类并立即生效"}
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
