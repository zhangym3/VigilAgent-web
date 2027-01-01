import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X
} from "lucide-react";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { HisOrgSyncDrawer } from "./HisOrgSyncDrawer";
import { DEPT_TYPE_LABELS, DeptNode } from "./iamTypes";

const DEPT_TYPE_PILL: Record<string, string> = {
  hospital: "va-pill-dark",
  campus: "va-pill-blue",
  admin: "va-pill-indigo",
  clinical: "va-pill-emerald",
  nursing: "va-pill-cyan"
};

export const DeptManagerTab: React.FC<{ onStatsDirty?: () => void }> = ({ onStatsDirty }) => {
  const [tree, setTree] = useState<DeptNode[]>([]);
  const [flat, setFlat] = useState<DeptNode[]>([]);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [keyword, setKeyword] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [msg, setMsg] = useState("");
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<DeptNode | null>(null);
  const [form, setForm] = useState({
    parent_id: "" as string | number,
    dept_code: "",
    dept_name: "",
    dept_type: "clinical" as DeptNode["dept_type"],
    his_dept_code: "",
    sort_order: 10,
    status: "active" as "active" | "disabled"
  });

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg((cur) => (cur === text ? "" : cur)), 3200);
  };

  const load = useCallback(async () => {
    const res = await apiFetch<{ items: DeptNode[]; tree: DeptNode[] }>("/api/v1/iam/depts/tree");
    setTree(res.tree || []);
    setFlat(res.items || []);
    setExpanded((prev) => (prev.size === 0 ? new Set((res.items || []).map((d) => d.id)) : prev));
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

  const openCreate = (parentId: number | null = null) => {
    setEditing(null);
    setForm({
      parent_id: parentId ?? "",
      dept_code: "",
      dept_name: "",
      dept_type: "clinical",
      his_dept_code: "",
      sort_order: 10,
      status: "active"
    });
    setModalOpen(true);
  };

  const openEdit = (d: DeptNode) => {
    setEditing(d);
    setForm({
      parent_id: d.parent_id ?? "",
      dept_code: d.dept_code,
      dept_name: d.dept_name,
      dept_type: d.dept_type,
      his_dept_code: d.his_dept_code || "",
      sort_order: d.sort_order,
      status: d.status
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const pid = form.parent_id === "" ? null : Number(form.parent_id);
      if (editing) {
        await apiFetch(`/api/v1/iam/depts/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify({
            parent_id: pid,
            dept_name: form.dept_name.trim(),
            dept_type: form.dept_type,
            his_dept_code: form.his_dept_code.trim() || null,
            sort_order: Number(form.sort_order),
            status: form.status
          })
        });
        flash("部门信息已更新");
      } else {
        await apiFetch("/api/v1/iam/depts", {
          method: "POST",
          body: JSON.stringify({
            parent_id: pid,
            dept_code: form.dept_code.trim(),
            dept_name: form.dept_name.trim(),
            dept_type: form.dept_type,
            his_dept_code: form.his_dept_code.trim() || null,
            sort_order: Number(form.sort_order),
            status: form.status
          })
        });
        flash("部门已创建");
      }
      setModalOpen(false);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存失败");
    }
  };

  const handleDelete = async (d: DeptNode) => {
    if (!window.confirm(`确认删除部门「${d.dept_name}」吗？`)) return;
    try {
      await apiFetch(`/api/v1/iam/depts/${d.id}`, { method: "DELETE" });
      flash(`已删除 ${d.dept_name}`);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "删除失败");
    }
  };

  const matchesNode = (d: DeptNode): boolean => {
    const kw = keyword.trim().toLowerCase();
    const matchSelf =
      (!typeFilter || d.dept_type === typeFilter) &&
      (!kw ||
        d.dept_name.toLowerCase().includes(kw) ||
        d.dept_code.toLowerCase().includes(kw) ||
        (d.his_dept_code || "").toLowerCase().includes(kw));
    if (matchSelf) return true;
    return (d.children || []).some(matchesNode);
  };

  const renderRows = (nodes: DeptNode[], depth = 0): React.ReactNode =>
    nodes.filter(matchesNode).map((d) => {
      const hasChildren = Boolean(d.children && d.children.length > 0);
      const isOpen = expanded.has(d.id) || Boolean(keyword.trim()) || Boolean(typeFilter);
      return (
        <React.Fragment key={d.id}>
          <tr>
            <td style={{ paddingLeft: 14 + depth * 24 }}>
              <div className="iam-tree-guide">
                {depth > 0 && (
                  <span style={{ color: "#CBD5E1", fontSize: 12, marginRight: 2 }}>└</span>
                )}
                {hasChildren ? (
                  <button
                    type="button"
                    className="iam-tree-chevron"
                    onClick={() => toggleExpand(d.id)}
                  >
                    {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  </button>
                ) : (
                  <span style={{ width: 22 }} />
                )}
                <span style={{ fontWeight: depth === 0 ? 800 : 600, color: "#0F172A" }}>
                  {d.dept_name}
                </span>
                {d.source_type === "his" && (
                  <span className="va-pill va-pill-sky" style={{ fontSize: 10, padding: "0 5px", marginLeft: 4 }}>
                    HIS
                  </span>
                )}
              </div>
            </td>
            <td className="iam-mono" style={{ color: "#334155" }}>{d.dept_code}</td>
            <td>
              <span className={`va-pill ${DEPT_TYPE_PILL[d.dept_type] || "va-pill-slate"}`}>
                {DEPT_TYPE_LABELS[d.dept_type] || d.dept_type}
              </span>
            </td>
            <td>
              {d.his_dept_code ? (
                <span className="va-pill va-pill-sky iam-mono">{d.his_dept_code}</span>
              ) : (
                <span style={{ color: "#94A3B8" }}>—</span>
              )}
            </td>
            <td className="iam-mono" style={{ color: "#64748B", fontSize: 11.5 }}>{d.ancestors}</td>
            <td>
              <span className="va-pill va-pill-slate">{d.user_count} 人</span>
            </td>
            <td>{d.sort_order}</td>
            <td>
              <span className={`va-pill ${d.status === "active" ? "va-pill-emerald" : "va-pill-slate"}`}>
                {d.status === "active" ? "启用" : "停用"}
              </span>
            </td>
            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
              <PermGuard perm="iam:dept:edit">
                <div style={{ display: "inline-flex", gap: 5 }}>
                  <button type="button" className="va-btn va-btn-sm" onClick={() => openCreate(d.id)}>
                    + 子部门
                  </button>
                  <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(d)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ color: "#DC2626" }}
                    onClick={() => void handleDelete(d)}
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </PermGuard>
            </td>
          </tr>
          {hasChildren && isOpen && renderRows(d.children || [], depth + 1)}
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
              placeholder="搜部门名称 / 编码 / HIS科室码..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>

          <div className="va-seg">
            {[
              { val: "", label: "全部" },
              { val: "hospital", label: "总院" },
              { val: "campus", label: "院区" },
              { val: "admin", label: "职能" },
              { val: "clinical", label: "临床" },
              { val: "nursing", label: "护理" }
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
            onClick={() => setExpanded(new Set(flat.map((d) => d.id)))}
          >
            <ChevronsUpDown size={13} /> 全部展开
          </button>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => setExpanded(new Set())}
          >
            <ChevronsDownUp size={13} /> 全部折叠
          </button>
          <button type="button" className="va-btn va-btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> 刷新
          </button>
          {msg && <span className="va-pill va-pill-blue">{msg}</span>}
        </div>

        <PermGuard perm="iam:dept:edit">
          <div style={{ display: "inline-flex", gap: 6 }}>
            <button type="button" className="va-btn" onClick={() => setSyncDrawerOpen(true)}>
              <RefreshCw size={13} /> 从 HIS 同步部门
            </button>
            <button type="button" className="va-btn va-btn-accent" onClick={() => openCreate(null)}>
              <Plus size={14} /> 新增顶级部门
            </button>
          </div>
        </PermGuard>
      </div>

      <div className="iam-table-wrap">
        <table className="iam-table">
          <thead>
            <tr>
              <th>组织架构 / 科室名称</th>
              <th>部门编码</th>
              <th>类型</th>
              <th>HIS 科室码映射</th>
              <th>祖级路径</th>
              <th>在岗人数</th>
              <th>排序</th>
              <th>状态</th>
              <th style={{ textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>{renderRows(tree)}</tbody>
        </table>
      </div>

      <div className="iam-footer">
        <span>共 <strong style={{ color: "#0F172A" }}>{flat.length}</strong> 个部门与临床科室</span>
        <span>移动上级部门时自动防环校验并级联更新子级祖级路径</span>
      </div>

      {/* Right Slide-Over Drawer for Create/Edit Dept */}
      {modalOpen && (
        <div className="iam-drawer-backdrop" onClick={() => setModalOpen(false)}>
          <div className="iam-drawer" style={{ width: 460 }} onClick={(e) => e.stopPropagation()}>
            <div className="iam-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                  {editing ? `编辑部门：${editing.dept_name}` : "新增部门 / 临床科室"}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  绑定 HIS 科室编码后可驱动 5 级数据权限精准过滤
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form id="iam-dept-form" onSubmit={(e) => void handleSave(e)} className="iam-drawer-body">
              <div className="iam-field">
                <label className="iam-field-label">上级部门</label>
                <select
                  className="iam-input"
                  value={form.parent_id}
                  onChange={(e) => setForm({ ...form, parent_id: e.target.value })}
                >
                  <option value="">（无 / 顶级部门）</option>
                  {flat
                    .filter((d) => d.id !== editing?.id)
                    .map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.dept_name} ({d.dept_code})
                      </option>
                    ))}
                </select>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">部门编码 *</label>
                  <input
                    className="iam-input"
                    disabled={Boolean(editing)}
                    required
                    value={form.dept_code}
                    onChange={(e) => setForm({ ...form, dept_code: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">部门名称 *</label>
                  <input
                    className="iam-input"
                    required
                    value={form.dept_name}
                    onChange={(e) => setForm({ ...form, dept_name: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">部门类型</label>
                  <select
                    className="iam-input"
                    value={form.dept_type}
                    onChange={(e) => setForm({ ...form, dept_type: e.target.value as DeptNode["dept_type"] })}
                  >
                    <option value="hospital">总院</option>
                    <option value="campus">院区</option>
                    <option value="admin">职能</option>
                    <option value="clinical">临床</option>
                    <option value="nursing">护理</option>
                  </select>
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">HIS 科室编码</label>
                  <input
                    className="iam-input"
                    value={form.his_dept_code}
                    placeholder="如 CARDIO"
                    onChange={(e) => setForm({ ...form, his_dept_code: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">排序值</label>
                  <input
                    type="number"
                    className="iam-input"
                    value={form.sort_order}
                    onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">状态</label>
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
              <button type="submit" form="iam-dept-form" className="va-btn va-btn-accent">保存部门</button>
            </div>
          </div>
        </div>
      )}

      <HisOrgSyncDrawer
        open={syncDrawerOpen}
        initialTab="depts"
        onClose={() => setSyncDrawerOpen(false)}
        onSynced={() => {
          void load();
          onStatsDirty?.();
        }}
      />
    </section>
  );
};
