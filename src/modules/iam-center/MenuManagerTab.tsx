import React, { useCallback, useEffect, useState } from "react";
import { copyToClipboard } from "../../lib/clipboard";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Copy,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  X
} from "lucide-react";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { MENU_TYPE_LABELS, MenuNode } from "./iamTypes";

const MENU_TYPE_PILL: Record<string, string> = {
  M: "va-pill-slate",
  C: "va-pill-blue",
  T: "va-pill-emerald",
  F: "va-pill-amber"
};

export const MenuManagerTab: React.FC<{ onStatsDirty?: () => void }> = ({ onStatsDirty }) => {
  const [tree, setTree] = useState<MenuNode[]>([]);
  const [flat, setFlat] = useState<MenuNode[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [keyword, setKeyword] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MenuNode | null>(null);
  const [form, setForm] = useState({
    parent_id: "" as string | number,
    menu_type: "F" as MenuNode["menu_type"],
    menu_code: "",
    menu_name: "",
    module_id: "",
    sub_tab: "",
    perm_code: "",
    sort_order: 10,
    visible: true,
    status: "active" as "active" | "disabled"
  });

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg((cur) => (cur === text ? "" : cur)), 3200);
  };

  const load = useCallback(async () => {
    const res = await apiFetch<{ items: MenuNode[]; tree: MenuNode[] }>("/api/v1/iam/menus/tree");
    setTree(res.tree || []);
    setFlat(res.items || []);
    setExpanded((prev) => {
      if (prev.size > 0) return prev;
      return new Set((res.items || []).filter((m) => m.menu_type === "M" || m.menu_type === "C").map((m) => m.id));
    });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleExpand = (id: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const copyCode = async (code: string) => {
    const ok = await copyToClipboard(code);
    flash(ok ? `已复制权限标识：${code}` : `权限标识：${code}`);
  };

  const syncBuiltin = async () => {
    try {
      const res = await apiFetch<{ created: number; total: number }>("/api/v1/iam/menus/sync-builtin", {
        method: "POST"
      });
      flash(`已同步内置菜单：新增 ${res.created} 项，总计 ${res.total} 项`);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "同步失败");
    }
  };

  const openCreate = (parentId: number | null = null) => {
    setEditing(null);
    setForm({
      parent_id: parentId ?? "",
      menu_type: "F",
      menu_code: "",
      menu_name: "",
      module_id: "",
      sub_tab: "",
      perm_code: "",
      sort_order: 10,
      visible: true,
      status: "active"
    });
    setModalOpen(true);
  };

  const openEdit = (m: MenuNode) => {
    setEditing(m);
    setForm({
      parent_id: m.parent_id ?? "",
      menu_type: m.menu_type,
      menu_code: m.menu_code,
      menu_name: m.menu_name,
      module_id: m.module_id || "",
      sub_tab: m.sub_tab || "",
      perm_code: m.perm_code || "",
      sort_order: m.sort_order,
      visible: m.visible,
      status: m.status
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const payload = {
        parent_id: form.parent_id === "" ? null : Number(form.parent_id),
        menu_type: form.menu_type,
        menu_name: form.menu_name.trim(),
        module_id: form.module_id.trim() || null,
        sub_tab: form.sub_tab.trim() || null,
        perm_code: form.perm_code.trim() || null,
        sort_order: Number(form.sort_order),
        visible: form.visible,
        status: form.status
      };
      if (editing) {
        await apiFetch(`/api/v1/iam/menus/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        flash("菜单节点已更新");
      } else {
        await apiFetch("/api/v1/iam/menus", {
          method: "POST",
          body: JSON.stringify({ ...payload, menu_code: form.menu_code.trim() })
        });
        flash("已新增菜单 / 权限点");
      }
      setModalOpen(false);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存失败");
    }
  };

  const handleDelete = async (m: MenuNode) => {
    if (!window.confirm(`确认删除「${m.menu_name}」吗？`)) return;
    try {
      await apiFetch(`/api/v1/iam/menus/${m.id}`, { method: "DELETE" });
      flash(`已删除 ${m.menu_name}`);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "删除失败");
    }
  };

  const matchesNode = (m: MenuNode): boolean => {
    const kw = keyword.trim().toLowerCase();
    const matchSelf =
      (!typeFilter || m.menu_type === typeFilter) &&
      (!kw ||
        m.menu_name.toLowerCase().includes(kw) ||
        m.menu_code.toLowerCase().includes(kw) ||
        (m.perm_code || "").toLowerCase().includes(kw) ||
        (m.module_id || "").toLowerCase().includes(kw));
    if (matchSelf) return true;
    return (m.children || []).some(matchesNode);
  };

  const renderRows = (nodes: MenuNode[], depth = 0): React.ReactNode =>
    nodes.filter(matchesNode).map((m) => {
      const hasChildren = Boolean(m.children && m.children.length > 0);
      const isOpen = expanded.has(m.id) || Boolean(keyword.trim()) || Boolean(typeFilter);
      const meta = MENU_TYPE_LABELS[m.menu_type] || { label: m.menu_type, pill: "pill-gray" };
      return (
        <React.Fragment key={m.id}>
          <tr>
            <td style={{ paddingLeft: 14 + depth * 24 }}>
              <div className="iam-tree-guide">
                {depth > 0 && <span style={{ color: "#CBD5E1", fontSize: 12, marginRight: 2 }}>└</span>}
                {hasChildren ? (
                  <button type="button" className="iam-tree-chevron" onClick={() => toggleExpand(m.id)}>
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                ) : (
                  <span style={{ width: 22 }} />
                )}
                <span className={`va-pill ${MENU_TYPE_PILL[m.menu_type] || "va-pill-slate"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                  {meta.label}
                </span>
                <span style={{ fontWeight: depth <= 1 ? 700 : 500, color: "#0F172A" }}>{m.menu_name}</span>
              </div>
            </td>
            <td className="iam-mono" style={{ color: "#64748B", fontSize: 11.5 }}>{m.menu_code}</td>
            <td>
              {m.perm_code ? (
                <button
                  type="button"
                  className="iam-code-copy"
                  title="点击复制 perm_code"
                  onClick={() => void copyCode(m.perm_code || "")}
                >
                  <span>{m.perm_code}</span>
                  <Copy size={11} />
                </button>
              ) : (
                <span style={{ color: "#94A3B8" }}>—</span>
              )}
            </td>
            <td>
              {m.module_id ? (
                <span className="va-pill va-pill-sky iam-mono" style={{ fontSize: 11 }}>
                  {m.module_id}{m.sub_tab ? ` / ${m.sub_tab}` : ""}
                </span>
              ) : (
                <span style={{ color: "#94A3B8" }}>—</span>
              )}
            </td>
            <td>{m.sort_order}</td>
            <td>
              <span className={`va-pill ${m.visible ? "va-pill-blue" : "va-pill-slate"}`}>
                {m.visible ? "显示" : "隐藏"}
              </span>
            </td>
            <td>
              <span className={`va-pill ${m.status === "active" ? "va-pill-emerald" : "va-pill-slate"}`}>
                {m.status === "active" ? "启用" : "停用"}
              </span>
            </td>
            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
              <PermGuard perm="iam:menu:edit">
                <div style={{ display: "inline-flex", gap: 5 }}>
                  <button type="button" className="va-btn va-btn-sm" onClick={() => openCreate(m.id)}>+ 子项</button>
                  <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(m)}>编辑</button>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ color: "#DC2626" }}
                    onClick={() => void handleDelete(m)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </PermGuard>
            </td>
          </tr>
          {hasChildren && isOpen && renderRows(m.children || [], depth + 1)}
        </React.Fragment>
      );
    });

  return (
    <section className="iam-panel iam-panel-fill">
      <div className="iam-toolbar">
        <div className="iam-toolbar-group">
          <div className="iam-search-wrap">
            <Search size={14} className="iam-search-icon" />
            <input
              type="text"
              className="iam-input iam-input-search"
              placeholder="搜名称 / menu_code / perm_code..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>

          <div className="va-seg">
            {[
              { val: "", label: "全部" },
              { val: "M", label: "M 域目录" },
              { val: "C", label: "C 模块" },
              { val: "T", label: "T 页签" },
              { val: "F", label: "F 按钮" }
            ].map((t) => (
              <button
                key={t.val || "all"}
                type="button"
                className={`va-seg-btn ${typeFilter === t.val ? "active" : ""}`}
                onClick={() => setTypeFilter(t.val)}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => setExpanded(new Set(flat.map((m) => m.id)))}
          >
            <ChevronsUpDown size={13} /> 展开全部
          </button>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => setExpanded(new Set())}
          >
            <ChevronsDownUp size={13} /> 折叠
          </button>
          <button type="button" className="va-btn va-btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> 刷新
          </button>
          {msg && <span className="va-pill va-pill-blue">{msg}</span>}
        </div>

        <PermGuard perm="iam:menu:edit">
          <div className="iam-toolbar-group">
            <button type="button" className="va-btn va-btn-sm" onClick={() => void syncBuiltin()}>
              <Sparkles size={13} /> 同步内置菜单
            </button>
            <button type="button" className="va-btn va-btn-accent" onClick={() => openCreate(null)}>
              <Plus size={14} /> 新增节点
            </button>
          </div>
        </PermGuard>
      </div>

      <div className="iam-table-wrap">
        <table className="iam-table">
          <thead>
            <tr>
              <th>四级菜单层级节点</th>
              <th>节点编码</th>
              <th>权限标识 (perm_code)</th>
              <th>绑定模块 / 页签</th>
              <th>排序</th>
              <th>可见性</th>
              <th>状态</th>
              <th style={{ textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>{renderRows(tree)}</tbody>
        </table>
      </div>

      <div className="iam-footer">
        <span>共 <strong style={{ color: "#0F172A" }}>{flat.length}</strong> 项菜单与权限标识节点</span>
        <span>点击权限标识可一键复制；与模块启停状态自动取交集</span>
      </div>

      {/* Right Slide-Over Drawer for Create/Edit Menu */}
      {modalOpen && (
        <div className="iam-drawer-backdrop" onClick={() => setModalOpen(false)}>
          <div className="iam-drawer" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="iam-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                  {editing ? `编辑节点：${editing.menu_name}` : "新增菜单 / 权限点"}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  按 M(域目录) → C(模块) → T(页签) → F(按钮权限) 四级维护
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form id="iam-menu-form" onSubmit={(e) => void handleSave(e)} className="iam-drawer-body">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">节点类型</label>
                  <select
                    className="iam-input"
                    value={form.menu_type}
                    onChange={(e) => setForm({ ...form, menu_type: e.target.value as MenuNode["menu_type"] })}
                  >
                    <option value="M">M - 域目录</option>
                    <option value="C">C - 模块</option>
                    <option value="T">T - 页签</option>
                    <option value="F">F - 按钮权限</option>
                  </select>
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">父级节点</label>
                  <select
                    className="iam-input"
                    value={form.parent_id}
                    onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
                  >
                    <option value="">（顶级节点）</option>
                    {flat
                      .filter((m) => m.id !== editing?.id)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.menu_name} ({m.menu_code})
                        </option>
                      ))}
                  </select>
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">节点编码 *</label>
                  <input
                    className="iam-input"
                    disabled={Boolean(editing)}
                    required
                    value={form.menu_code}
                    onChange={(e) => setForm({ ...form, menu_code: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">显示名称 *</label>
                  <input
                    className="iam-input"
                    required
                    value={form.menu_name}
                    onChange={(e) => setForm({ ...form, menu_name: e.target.value })}
                  />
                </div>
              </div>
              <div className="iam-field">
                <label className="iam-field-label">权限标识 perm_code</label>
                <input
                  className="iam-input iam-mono"
                  placeholder="如 iam:user:edit"
                  value={form.perm_code}
                  onChange={(e) => setForm({ ...form, perm_code: e.target.value })}
                />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">module_id</label>
                  <input
                    className="iam-input"
                    value={form.module_id}
                    onChange={(e) => setForm({ ...form, module_id: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">sub_tab</label>
                  <input
                    className="iam-input"
                    value={form.sub_tab}
                    onChange={(e) => setForm({ ...form, sub_tab: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">排序值</label>
                  <input
                    type="number"
                    className="iam-input"
                    value={form.sort_order}
                    onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">导航可见性</label>
                  <select
                    className="iam-input"
                    value={form.visible ? "1" : "0"}
                    onChange={(e) => setForm({ ...form, visible: e.target.value === "1" })}
                  >
                    <option value="1">显示</option>
                    <option value="0">隐藏</option>
                  </select>
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">启用状态</label>
                  <select
                    className="iam-input"
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value as "active" | "disabled" })}
                  >
                    <option value="active">启用</option>
                    <option value="disabled">停用</option>
                  </select>
                </div>
              </div>
            </form>

            <div className="iam-drawer-foot">
              <button type="button" className="va-btn" onClick={() => setModalOpen(false)}>取消</button>
              <button type="submit" form="iam-menu-form" className="va-btn va-btn-accent">保存节点</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
