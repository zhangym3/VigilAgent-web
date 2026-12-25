import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Edit3,
  Folder,
  FolderOpen,
  FolderPlus,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Save,
  Settings2,
  Trash2,
  X
} from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { CategoryNode, CategoryTreeResponse } from "./hisBridgeTypes";

interface CategoryTreeSidebarProps {
  treeData: CategoryTreeResponse | null;
  selectedCategory: string;
  includeSubcategories: boolean;
  onSelectCategory: (categoryCode: string) => void;
  onToggleIncludeSubcategories: (val: boolean) => void;
  onCategoriesChanged: () => Promise<void>;
  onFeedback: (msg: string, isError?: boolean) => void;
}

interface CatModalState {
  isNew: boolean;
  mode: "top" | "sibling" | "child";
  category_code: string;
  category_name: string;
  parent_code: string;
  sort_order: number;
  is_active: boolean;
}

interface DeleteConfirmState {
  category_code: string;
  category_name: string;
  dataset_count: number;
  descendant_count: number;
  migrate_to_category_code: string;
}

function genCatCode(): string {
  return `CAT_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
}

export const CategoryTreeSidebar: React.FC<CategoryTreeSidebarProps> = ({
  treeData,
  selectedCategory,
  includeSubcategories,
  onSelectCategory,
  onToggleIncludeSubcategories,
  onCategoriesChanged,
  onFeedback
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const [catKw, setCatKw] = useState("");
  const [expandedMap, setExpandedMap] = useState<Record<string, boolean>>({});
  const [catModal, setCatModal] = useState<CatModalState | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [catPage, setCatPage] = useState(1);
  const [catPageSize, setCatPageSize] = useState(10);
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirmState | null>(null);
  const [busy, setBusy] = useState(false);

  const rootNodes = treeData?.tree || [];
  const flatItems = treeData?.items || [];
  const totalDatasets = treeData?.total_datasets ?? 0;
  const uncategorizedCount = treeData?.uncategorized_count ?? 0;

  const getSubtreeCodes = (rootCode: string): Set<string> => {
    const out = new Set<string>([rootCode]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const item of flatItems) {
        if (item.parent_code && out.has(item.parent_code) && !out.has(item.category_code)) {
          out.add(item.category_code);
          changed = true;
        }
      }
    }
    return out;
  };

  const deleteExcludedCodes = useMemo(
    () => (deleteConfirm ? getSubtreeCodes(deleteConfirm.category_code) : new Set<string>()),
    [deleteConfirm, flatItems]
  );

  const editExcludedCodes = useMemo(
    () => (catModal && !catModal.isNew ? getSubtreeCodes(catModal.category_code) : new Set<string>()),
    [catModal, flatItems]
  );

  const isExpanded = (key: string) => expandedMap[key] !== false;
  const toggleExpand = (key: string) => setExpandedMap((prev) => ({ ...prev, [key]: !(prev[key] !== false) }));

  const safeCatTotalPages = Math.max(1, Math.ceil(flatItems.length / catPageSize));
  const safeCatPage = Math.min(catPage, safeCatTotalPages);
  const pagedCategories = flatItems.slice((safeCatPage - 1) * catPageSize, safeCatPage * catPageSize);

  const visibleTree = useMemo(() => {
    const kw = catKw.trim().toLowerCase();
    if (!kw) return rootNodes;
    const filterNodes = (nodes: CategoryNode[]): CategoryNode[] => {
      const out: CategoryNode[] = [];
      for (const n of nodes) {
        const sub = filterNodes(n.children || []);
        const hit = n.category_name.toLowerCase().includes(kw) || n.category_code.toLowerCase().includes(kw);
        if (hit || sub.length > 0) {
          out.push({ ...n, children: sub });
        }
      }
      return out;
    };
    return filterNodes(rootNodes);
  }, [rootNodes, catKw]);

  const openCreateTop = () => {
    setCatModal({
      isNew: true,
      mode: "top",
      category_code: genCatCode(),
      category_name: "",
      parent_code: "",
      sort_order: flatItems.length + 1,
      is_active: true
    });
  };

  const openCreateRelative = (node: CategoryNode, mode: "sibling" | "child") => {
    if (mode === "child" && node.level >= 6) {
      onFeedback("自定义分类树最多支持 6 层，无法继续添加下级分类", true);
      return;
    }
    setCatModal({
      isNew: true,
      mode,
      category_code: genCatCode(),
      category_name: "",
      parent_code: mode === "child" ? node.category_code : node.parent_code || "",
      sort_order: (node.sort_order || 0) + 1,
      is_active: true
    });
  };

  const openEditNode = (node: CategoryNode) => {
    setCatModal({
      isNew: false,
      mode: "top",
      category_code: node.category_code,
      category_name: node.category_name,
      parent_code: node.parent_code || "",
      sort_order: node.sort_order,
      is_active: node.is_active
    });
  };

  const saveCategoryModal = async () => {
    if (!catModal) return;
    if (!catModal.category_name.trim() || !catModal.category_code.trim()) {
      onFeedback("请填写分类编码和名称", true);
      return;
    }
    setBusy(true);
    try {
      const parentVal = catModal.parent_code.trim();
      if (catModal.isNew) {
        await apiFetch("/api/v1/his-bridge/categories", {
          method: "POST",
          body: JSON.stringify({
            category_code: catModal.category_code.trim(),
            category_name: catModal.category_name.trim(),
            parent_code: parentVal || null,
            sort_order: Number(catModal.sort_order) || 0,
            is_active: catModal.is_active
          })
        });
        onFeedback(`已新增分类「${catModal.category_name.trim()}」`);
      } else {
        await apiFetch(`/api/v1/his-bridge/categories/${encodeURIComponent(catModal.category_code)}`, {
          method: "PUT",
          body: JSON.stringify({
            category_name: catModal.category_name.trim(),
            parent_code: parentVal,
            sort_order: Number(catModal.sort_order) || 0,
            is_active: catModal.is_active
          })
        });
        onFeedback(`已更新分类「${catModal.category_name.trim()}」`);
      }
      setCatModal(null);
      await onCategoriesChanged();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "保存分类失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteNode = async (node: CategoryNode) => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/his-bridge/categories/${encodeURIComponent(node.category_code)}`, {
        method: "DELETE"
      });
      if (selectedCategory === node.category_code) {
        onSelectCategory("");
      }
      onFeedback(`已删除分类「${node.category_name}」`);
      await onCategoriesChanged();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === "CATEGORY_IN_USE") {
        const detail = (e.detail || {}) as { dataset_count?: number; descendant_count?: number };
        setDeleteConfirm({
          category_code: node.category_code,
          category_name: node.category_name,
          dataset_count: detail.dataset_count ?? node.recursive_dataset_count,
          descendant_count: detail.descendant_count ?? 0,
          migrate_to_category_code: "__UNCATEGORIZED__"
        });
      } else {
        onFeedback(e instanceof Error ? e.message : "删除分类失败", true);
      }
    } finally {
      setBusy(false);
    }
  };

  const confirmMigrateAndDelete = async () => {
    if (!deleteConfirm) return;
    setBusy(true);
    try {
      const q = encodeURIComponent(deleteConfirm.migrate_to_category_code || "__UNCATEGORIZED__");
      const res = await apiFetch<{ migrated_datasets: number }>(
        `/api/v1/his-bridge/categories/${encodeURIComponent(deleteConfirm.category_code)}?migrate_to_category_code=${q}`,
        { method: "DELETE" }
      );
      if (selectedCategory === deleteConfirm.category_code) {
        onSelectCategory("");
      }
      onFeedback(`已迁移 ${res.migrated_datasets} 个数据集并删除分类「${deleteConfirm.category_name}」`);
      setDeleteConfirm(null);
      await onCategoriesChanged();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "迁移删除分类失败", true);
    } finally {
      setBusy(false);
    }
  };

  const renderNode = (node: CategoryNode, depth: number) => {
    const hasChildren = (node.children || []).length > 0;
    const expanded = isExpanded(node.category_code);
    const active = selectedCategory === node.category_code;

    return (
      <div key={node.category_code}>
        <div
          className={`cat-tree-row ${active ? "active" : ""}`}
          style={{ paddingLeft: 6 + depth * 14, opacity: node.is_active ? 1 : 0.58 }}
          onClick={() => onSelectCategory(node.category_code)}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0, flex: 1 }}>
            {hasChildren ? (
              <button
                type="button"
                className="cat-icon-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  toggleExpand(node.category_code);
                }}
                title={expanded ? "收起子分类" : "展开子分类"}
              >
                {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>
            ) : (
              <span style={{ width: 16, display: "inline-block", flexShrink: 0 }} />
            )}
            {active ? (
              <FolderOpen size={13} style={{ flexShrink: 0, color: "var(--primary)" }} />
            ) : (
              <Folder size={13} style={{ flexShrink: 0, color: "var(--text-muted)" }} />
            )}
            <span
              style={{
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap"
              }}
              title={`${node.category_name} (${node.category_code})`}
            >
              {node.category_name}
            </span>
            {node.disabled_count > 0 && (
              <span
                title={`${node.disabled_count} 个数据集已停用`}
                style={{ width: 6, height: 6, borderRadius: 999, background: "#f59e0b", flexShrink: 0 }}
              />
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <div className="cat-tree-actions" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="cat-icon-btn"
                title="新增同级分类"
                onClick={() => openCreateRelative(node, "sibling")}
              >
                <Plus size={11} />
              </button>
              {node.level < 6 && (
                <button
                  type="button"
                  className="cat-icon-btn"
                  title="新增下级分类"
                  onClick={() => openCreateRelative(node, "child")}
                >
                  <FolderPlus size={11} />
                </button>
              )}
              <button type="button" className="cat-icon-btn" title="编辑分类" onClick={() => openEditNode(node)}>
                <Edit3 size={11} />
              </button>
              <button
                type="button"
                className="cat-icon-btn"
                style={{ color: "var(--danger)" }}
                title="删除分类"
                onClick={() => void handleDeleteNode(node)}
              >
                <Trash2 size={11} />
              </button>
            </div>
            <span
              className="tabular"
              style={{
                fontSize: 11,
                color: active ? "var(--primary)" : "var(--text-muted)",
                minWidth: 16,
                textAlign: "right"
              }}
            >
              {node.recursive_dataset_count}
            </span>
          </div>
        </div>
        {hasChildren && expanded && (node.children || []).map((ch) => renderNode(ch, depth + 1))}
      </div>
    );
  };

  if (collapsed) {
    return (
      <div className="cat-tree-sidebar collapsed">
        <button
          type="button"
          className="btn btn-sm"
          style={{ padding: "6px 6px" }}
          title="展开数据集分类树"
          onClick={() => setCollapsed(false)}
        >
          <PanelLeftOpen size={15} />
        </button>
        <div
          style={{
            writingMode: "vertical-rl",
            fontSize: 12,
            color: "var(--text-muted)",
            letterSpacing: 2,
            marginTop: 6,
            cursor: "pointer"
          }}
          onClick={() => setCollapsed(false)}
        >
          数据集分类树 ({flatItems.length})
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="cat-tree-sidebar">
        {/* Header */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <Layers size={14} style={{ color: "var(--primary)" }} />
            <strong style={{ fontSize: 13 }}>数据集分类</strong>
            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>({flatItems.length})</span>
          </div>
          <div style={{ display: "flex", gap: 3 }}>
            <button type="button" className="cat-icon-btn" title="新增顶级分类" onClick={openCreateTop}>
              <FolderPlus size={14} />
            </button>
            <button type="button" className="cat-icon-btn" title="集中管理分类" onClick={() => setManageOpen(true)}>
              <Settings2 size={14} />
            </button>
            <button type="button" className="cat-icon-btn" title="收起分类树" onClick={() => setCollapsed(true)}>
              <PanelLeftClose size={14} />
            </button>
          </div>
        </div>

        {/* Search + Include sub toggle */}
        <input
          className="input"
          style={{ fontSize: 12, padding: "5px 9px" }}
          value={catKw}
          onChange={(e) => setCatKw(e.target.value)}
          placeholder="搜索分类名称/编码..."
        />

        <label
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            fontSize: 11.5,
            color: "var(--text-sub)",
            padding: "2px 4px",
            cursor: "pointer"
          }}
        >
          <span>筛选含下级子分类</span>
          <input
            type="checkbox"
            checked={includeSubcategories}
            onChange={(e) => onToggleIncludeSubcategories(e.target.checked)}
          />
        </label>

        {/* Tree body */}
        <div className="cat-tree-scroll">
          <div
            className={`cat-tree-row ${selectedCategory === "" ? "active" : ""}`}
            onClick={() => onSelectCategory("")}
          >
            <span>全部分类</span>
            <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {totalDatasets}
            </span>
          </div>

          {visibleTree.length > 0 ? (
            visibleTree.map((n) => renderNode(n, 0))
          ) : (
            <div
              style={{
                marginTop: 8,
                padding: 10,
                borderRadius: 8,
                border: "1px dashed var(--border)",
                background: "var(--bg-subtle)",
                fontSize: 11.5,
                color: "var(--text-muted)",
                display: "flex",
                flexDirection: "column",
                gap: 7
              }}
            >
              <span>{catKw ? "无匹配分类" : "暂无自定义分类"}</span>
              {!catKw && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ fontSize: 11, padding: "4px 8px" }}
                    onClick={openCreateTop}
                  >
                    + 新建顶级分类
                  </button>
                </div>
              )}
            </div>
          )}

          <div
            className={`cat-tree-row ${selectedCategory === "__UNCATEGORIZED__" ? "active" : ""}`}
            style={{ marginTop: 6, borderTop: "1px dashed var(--border-soft)", paddingTop: 7 }}
            onClick={() => onSelectCategory("__UNCATEGORIZED__")}
          >
            <span style={{ color: "var(--text-muted)" }}>未归类数据集</span>
            <span className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>
              {uncategorizedCount}
            </span>
          </div>
        </div>
      </div>

      {/* Create / Edit Category Modal */}
      {catModal && (
        <div className="modal-backdrop" onClick={() => setCatModal(null)}>
          <div className="modal-box" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>
                {catModal.isNew
                  ? catModal.mode === "child"
                    ? "新增下级分类"
                    : catModal.mode === "sibling"
                      ? "新增同级分类"
                      : "新增顶级分类"
                  : `编辑分类 · ${catModal.category_name}`}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setCatModal(null)}>
                <X size={13} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>上级分类（支持顶级 / 同级 / 下级调整）</div>
                <select
                  className="select"
                  value={catModal.parent_code}
                  onChange={(e) => setCatModal((p) => (p ? { ...p, parent_code: e.target.value } : null))}
                >
                  <option value="">无上级分类（作为顶级分类 L1）</option>
                  {flatItems
                    .filter((c) => c.level < 6 && (catModal.isNew || !editExcludedCodes.has(c.category_code)))
                    .map((c) => (
                      <option key={c.category_code} value={c.category_code}>
                        {"—".repeat(Math.max(0, c.level - 1))} {c.category_name} ({c.category_code})
                      </option>
                    ))}
                </select>
              </label>

              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>分类名称 *</div>
                <input
                  className="input"
                  value={catModal.category_name}
                  onChange={(e) => setCatModal((p) => (p ? { ...p, category_name: e.target.value } : null))}
                  placeholder="如：合理费用 / 病案首页 / 住院明细"
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 110px", gap: 10 }}>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>分类编码 *</div>
                  <input
                    className="input"
                    disabled={!catModal.isNew}
                    value={catModal.category_code}
                    onChange={(e) => setCatModal((p) => (p ? { ...p, category_code: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>排序号</div>
                  <input
                    className="input"
                    type="number"
                    value={catModal.sort_order}
                    onChange={(e) =>
                      setCatModal((p) => (p ? { ...p, sort_order: Number(e.target.value) || 0 } : null))
                    }
                  />
                </label>
              </div>

              <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={catModal.is_active}
                  onChange={(e) => setCatModal((p) => (p ? { ...p, is_active: e.target.checked } : null))}
                />
                启用该分类（停用后新建数据集不可再挂载）
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="btn btn-sm" onClick={() => setCatModal(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy}
                onClick={() => void saveCategoryModal()}
              >
                <Save size={13} /> 保存分类
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manage All Categories Overview Modal */}
      {manageOpen && (
        <div className="modal-backdrop" onClick={() => setManageOpen(false)}>
          <div className="modal-box" style={{ maxWidth: 720 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <strong style={{ fontSize: 15 }}>集中管理数据集分类 ({flatItems.length})</strong>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  维护标准多级数据集分类树结构，支持一键同步、增删改、调整父节点及安全迁移删除
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={openCreateTop}>
                  <Plus size={13} /> 新增顶级分类
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setManageOpen(false)}>
                  关闭
                </button>
              </div>
            </div>

            <div>
              <table>
                <thead>
                  <tr>
                    <th>分类名称</th>
                    <th>编码</th>
                    <th>上级编码</th>
                    <th>层级</th>
                    <th>数据集数</th>
                    <th>状态</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedCategories.map((c) => (
                    <tr key={c.category_code}>
                      <td>
                        {"　".repeat(Math.max(0, c.level - 1))}
                        {c.level > 1 ? "↳ " : ""}
                        <strong>{c.category_name}</strong>
                      </td>
                      <td>
                        <code>{c.category_code}</code>
                      </td>
                      <td style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {c.parent_code ? <code>{c.parent_code}</code> : "顶级"}
                      </td>
                      <td className="tabular">L{c.level}</td>
                      <td className="tabular">{c.recursive_dataset_count}</td>
                      <td>
                        <span className={`pill ${c.is_active ? "pill-green" : "pill-gray"}`}>
                          {c.is_active ? "启用" : "停用"}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: "flex", gap: 5 }}>
                          {c.level < 6 && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => openCreateRelative(c, "child")}
                            >
                              +下级
                            </button>
                          )}
                          <button type="button" className="btn btn-sm" onClick={() => openEditNode(c)}>
                            编辑
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ color: "var(--danger)" }}
                            onClick={() => void handleDeleteNode(c)}
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {flatItems.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", color: "var(--text-muted)", padding: 24 }}>
                        暂无分类，可点击右上角「新增顶级分类」
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <PaginationBar
              total={flatItems.length}
              page={safeCatPage}
              pageSize={catPageSize}
              pageSizeOptions={[10, 20, 30, 50]}
              onPageChange={setCatPage}
              onPageSizeChange={(sz) => {
                setCatPageSize(sz);
                setCatPage(1);
              }}
            />
          </div>
        </div>
      )}

      {/* 409 In-Use Migration Confirmation Modal */}
      {deleteConfirm && (
        <div className="modal-backdrop" onClick={() => setDeleteConfirm(null)}>
          <div className="modal-box" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 15, color: "var(--danger)" }}>
              无法直接删除分类「{deleteConfirm.category_name}」
            </strong>
            <div style={{ fontSize: 13, color: "var(--text-sub)", marginTop: 8, lineHeight: 1.6 }}>
              当前分类{deleteConfirm.descendant_count > 0 ? `及其 ${deleteConfirm.descendant_count} 个子分类` : ""}下共关联{" "}
              <strong>{deleteConfirm.dataset_count}</strong> 个数据集。请先选择目标归属，再执行原子迁移删除：
            </div>

            <label style={{ display: "block", fontSize: 12, marginTop: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 4 }}>迁移关联数据集到：</div>
              <select
                className="select"
                value={deleteConfirm.migrate_to_category_code}
                onChange={(e) =>
                  setDeleteConfirm((p) => (p ? { ...p, migrate_to_category_code: e.target.value } : null))
                }
              >
                <option value="__UNCATEGORIZED__">移至「未归类」</option>
                {flatItems
                  .filter((c) => !deleteExcludedCodes.has(c.category_code))
                  .map((c) => (
                    <option key={c.category_code} value={c.category_code}>
                      {"—".repeat(Math.max(0, c.level - 1))} {c.category_name} ({c.category_code})
                    </option>
                  ))}
              </select>
            </label>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="btn btn-sm" onClick={() => setDeleteConfirm(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: "var(--danger)", color: "#fff", borderColor: "var(--danger)" }}
                disabled={busy}
                onClick={() => void confirmMigrateAndDelete()}
              >
                迁移并删除分类
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
