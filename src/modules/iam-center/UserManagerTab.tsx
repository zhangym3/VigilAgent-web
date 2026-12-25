import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Building2,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X
} from "lucide-react";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { DeptNode, PostItem, RoleItem, UserItem } from "./iamTypes";

const DEPT_DOT_COLOR: Record<string, string> = {
  hospital: "#0F172A",
  campus: "#2563EB",
  admin: "#4338CA",
  clinical: "#059669",
  nursing: "#0891B2"
};

function getInitials(name: string, username: string): string {
  const s = (name || username || "U").trim();
  return s.length <= 2 ? s.toUpperCase() : s.slice(-2);
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "从未登录";
  try {
    return new Date(iso).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return iso.slice(0, 16);
  }
}

export const UserManagerTab: React.FC<{ onStatsDirty?: () => void }> = ({ onStatsDirty }) => {
  const [depts, setDepts] = useState<DeptNode[]>([]);
  const [flatDepts, setFlatDepts] = useState<DeptNode[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [deptFilter, setDeptFilter] = useState<number | null>(null);
  const [deptKeyword, setDeptKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<UserItem | null>(null);
  const [form, setForm] = useState({
    username: "",
    password: "",
    real_name: "",
    phone: "",
    email: "",
    dept_id: "" as string | number,
    his_doctor_code: "",
    post_ids: [] as number[],
    role_ids: [] as number[],
    must_change_pwd: true
  });

  const [resetTarget, setResetTarget] = useState<UserItem | null>(null);
  const [newPwd, setNewPwd] = useState("Vigil@2026");

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg((cur) => (cur === text ? "" : cur)), 3200);
  };

  const loadMeta = useCallback(async () => {
    const [dRes, pRes, rRes] = await Promise.all([
      apiFetch<{ items: DeptNode[]; tree: DeptNode[] }>("/api/v1/iam/depts/tree"),
      apiFetch<{ items: PostItem[] }>("/api/v1/iam/posts"),
      apiFetch<{ items: RoleItem[] }>("/api/v1/iam/roles")
    ]);
    setDepts(dRes.tree || []);
    setFlatDepts(dRes.items || []);
    setPosts(pRes.items || []);
    setRoles(rRes.items || []);
  }, []);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (deptFilter !== null) qs.set("dept_id", String(deptFilter));
      if (statusFilter) qs.set("status", statusFilter);
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      qs.set("page", String(page));
      qs.set("page_size", "20");
      const res = await apiFetch<{ total: number; items: UserItem[] }>(`/api/v1/iam/users?${qs.toString()}`);
      setUsers(res.items || []);
      setTotal(res.total || 0);
    } finally {
      setLoading(false);
    }
  }, [deptFilter, statusFilter, keyword, page]);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const displayedUsers = useMemo(() => {
    if (!roleFilter) return users;
    return users.filter((u) => u.roles.some((r) => r.role_code === roleFilter));
  }, [users, roleFilter]);

  const totalDeptUsers = useMemo(
    () => flatDepts.reduce((acc, d) => acc + (d.user_count || 0), 0),
    [flatDepts]
  );

  const openCreate = () => {
    setEditing(null);
    setForm({
      username: "",
      password: "",
      real_name: "",
      phone: "",
      email: "",
      dept_id: deptFilter ?? "",
      his_doctor_code: "",
      post_ids: [],
      role_ids: [],
      must_change_pwd: true
    });
    setDrawerOpen(true);
  };

  const openEdit = (u: UserItem) => {
    setEditing(u);
    setForm({
      username: u.username,
      password: "",
      real_name: u.real_name,
      phone: "",
      email: u.email || "",
      dept_id: u.dept_id ?? "",
      his_doctor_code: u.his_doctor_code || "",
      post_ids: u.posts.map((p) => p.id),
      role_ids: u.roles.map((r) => r.id),
      must_change_pwd: u.must_change_pwd
    });
    setDrawerOpen(true);
  };

  const toggleId = (list: number[], id: number) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/v1/iam/users/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify({
            real_name: form.real_name,
            phone: form.phone.trim() || undefined,
            email: form.email.trim() || null,
            dept_id: form.dept_id === "" ? null : Number(form.dept_id),
            his_doctor_code: form.his_doctor_code.trim() || null,
            post_ids: form.post_ids,
            role_ids: form.role_ids
          })
        });
        flash("已更新用户资料与授权");
      } else {
        await apiFetch("/api/v1/iam/users", {
          method: "POST",
          body: JSON.stringify({
            username: form.username.trim(),
            password: form.password,
            real_name: form.real_name.trim(),
            phone: form.phone.trim() || null,
            email: form.email.trim() || null,
            dept_id: form.dept_id === "" ? null : Number(form.dept_id),
            his_doctor_code: form.his_doctor_code.trim() || null,
            post_ids: form.post_ids,
            role_ids: form.role_ids,
            must_change_pwd: form.must_change_pwd
          })
        });
        flash("已创建新用户账号");
      }
      setDrawerOpen(false);
      await loadUsers();
      await loadMeta();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存失败");
    }
  };

  const handleToggleStatus = async (u: UserItem) => {
    const target = u.status === "active" ? "disabled" : "active";
    try {
      await apiFetch(`/api/v1/iam/users/${u.id}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: target })
      });
      flash(target === "active" ? `已启用 ${u.real_name}` : `已停用 ${u.real_name}`);
      await loadUsers();
    } catch (err) {
      flash(err instanceof Error ? err.message : "操作失败");
    }
  };

  const handleResetPwd = async () => {
    if (!resetTarget) return;
    try {
      await apiFetch(`/api/v1/iam/users/${resetTarget.id}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ new_password: newPwd })
      });
      flash(`已重置 ${resetTarget.real_name} 密码`);
      setResetTarget(null);
    } catch (err) {
      flash(err instanceof Error ? err.message : "重置密码失败");
    }
  };

  const handleDelete = async (u: UserItem) => {
    if (!window.confirm(`确认删除账号「${u.username}（${u.real_name}）」吗？`)) return;
    try {
      await apiFetch(`/api/v1/iam/users/${u.id}`, { method: "DELETE" });
      flash(`已删除账号 ${u.username}`);
      await loadUsers();
      await loadMeta();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "删除失败");
    }
  };

  const matchDeptTree = (d: DeptNode, kw: string): boolean => {
    if (!kw) return true;
    const l = kw.toLowerCase();
    if (d.dept_name.toLowerCase().includes(l) || d.dept_code.toLowerCase().includes(l)) return true;
    return (d.children || []).some((c) => matchDeptTree(c, kw));
  };

  const renderDeptTree = (nodes: DeptNode[], depth = 0): React.ReactNode =>
    nodes
      .filter((d) => matchDeptTree(d, deptKeyword.trim()))
      .map((d) => {
        const active = deptFilter === d.id;
        return (
          <React.Fragment key={d.id}>
            <button
              type="button"
              className={`iam-tree-btn ${active ? "active" : ""}`}
              style={{ paddingLeft: 10 + depth * 15 }}
              onClick={() => {
                setDeptFilter(active ? null : d.id);
                setPage(1);
              }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                <span
                  className="iam-dept-dot"
                  style={{ background: DEPT_DOT_COLOR[d.dept_type] || "#64748B" }}
                />
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {d.dept_name}
                </span>
              </span>
              <span className="va-pill va-pill-slate" style={{ padding: "1px 6px", fontSize: 10.5 }}>
                {d.user_count}
              </span>
            </button>
            {d.children && d.children.length > 0 && renderDeptTree(d.children, depth + 1)}
          </React.Fragment>
        );
      });

  return (
    <div className="iam-split">
      {/* Left Searchable Dept Tree Sidebar */}
      <aside className="iam-sidebar">
        <div className="iam-sidebar-head">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700 }}>
              <Building2 size={14} color="#4338CA" /> 组织科室筛选
            </span>
            <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 7px" }}>
              {flatDepts.length} 科室
            </span>
          </div>
          <div className="iam-search-wrap" style={{ width: "100%" }}>
            <Search size={13} className="iam-search-icon" />
            <input
              type="text"
              className="iam-input"
              style={{ width: "100%", paddingLeft: 28, height: 30 }}
              placeholder="筛选部门名称或编码..."
              value={deptKeyword}
              onChange={(e) => setDeptKeyword(e.target.value)}
            />
          </div>
        </div>
        <div className="iam-sidebar-body">
          <button
            type="button"
            className={`iam-tree-btn ${deptFilter === null ? "active" : ""}`}
            onClick={() => {
              setDeptFilter(null);
              setPage(1);
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span className="iam-dept-dot" style={{ background: "#4338CA" }} />
              <span>全部部门与科室</span>
            </span>
            <span className="va-pill va-pill-indigo" style={{ padding: "1px 6px", fontSize: 10.5 }}>
              {totalDeptUsers}
            </span>
          </button>
          {renderDeptTree(depts)}
        </div>
      </aside>

      {/* Right Full-width User Table Panel */}
      <section className="iam-panel iam-panel-fill">
        <div className="iam-toolbar">
          <div className="iam-toolbar-group">
            <div className="iam-search-wrap">
              <Search size={14} className="iam-search-icon" />
              <input
                type="text"
                className="iam-input iam-input-search"
                placeholder="搜账号 / 姓名 / HIS工号..."
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
              />
            </div>

            <div className="va-seg">
              {[
                { val: "", label: "全部" },
                { val: "active", label: "启用" },
                { val: "disabled", label: "停用" },
                { val: "locked", label: "锁定" }
              ].map((st) => (
                <button
                  key={st.val || "all"}
                  type="button"
                  className={`va-seg-btn ${statusFilter === st.val ? "active" : ""}`}
                  onClick={() => {
                    setStatusFilter(st.val);
                    setPage(1);
                  }}
                >
                  {st.label}
                </button>
              ))}
            </div>

            <select
              className="iam-input"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">全部角色</option>
              {roles.map((r) => (
                <option key={r.id} value={r.role_code}>
                  {r.role_name}
                </option>
              ))}
            </select>

            <button type="button" className="va-btn va-btn-sm" onClick={() => void loadUsers()}>
              <RefreshCw size={13} /> 刷新
            </button>

            {msg && <span className="va-pill va-pill-blue">{msg}</span>}
          </div>

          <PermGuard perm="iam:user:edit">
            <button type="button" className="va-btn va-btn-accent" onClick={openCreate}>
              <Plus size={14} /> 新建用户
            </button>
          </PermGuard>
        </div>

        <div className="iam-table-wrap">
          <table className="iam-table">
            <thead>
              <tr>
                <th>用户账号</th>
                <th>所属部门</th>
                <th>岗位模板</th>
                <th>绑定角色</th>
                <th>脱敏手机 / HIS 工号</th>
                <th>最近登录</th>
                <th>状态</th>
                <th style={{ textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {displayedUsers.map((u) => (
                <tr key={u.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div className="iam-avatar">{getInitials(u.real_name, u.username)}</div>
                      <div>
                        <div style={{ fontWeight: 700, color: "#0F172A", display: "flex", alignItems: "center", gap: 6 }}>
                          <span>{u.real_name}</span>
                          {u.is_builtin && (
                            <span className="va-pill va-pill-slate" style={{ padding: "1px 6px", fontSize: 10 }}>
                              <Lock size={9} /> 内置
                            </span>
                          )}
                        </div>
                        <div className="iam-mono" style={{ color: "#64748B", fontSize: 11.5 }}>
                          {u.username}
                          {u.email ? ` · ${u.email}` : ""}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    {u.dept_name ? (
                      <div>
                        <div style={{ fontWeight: 600 }}>{u.dept_name}</div>
                        {u.dept_code && (
                          <div className="iam-mono" style={{ color: "#64748B", fontSize: 11 }}>{u.dept_code}</div>
                        )}
                      </div>
                    ) : (
                      <span style={{ color: "#94A3B8" }}>未分配</span>
                    )}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {u.posts.map((p) => (
                        <span key={p.id} className="va-pill va-pill-slate">{p.post_name}</span>
                      ))}
                      {u.posts.length === 0 && <span style={{ color: "#94A3B8" }}>—</span>}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {u.roles.map((r) => (
                        <span key={r.id} className="va-pill va-pill-indigo">{r.role_name}</span>
                      ))}
                      {u.roles.length === 0 && <span style={{ color: "#94A3B8" }}>—</span>}
                    </div>
                  </td>
                  <td style={{ fontSize: 12 }}>
                    <div className="iam-mono" style={{ color: "#334155" }}>{u.phone_masked || "—"}</div>
                    {u.his_doctor_code && (
                      <div style={{ color: "#64748B", marginTop: 1 }}>HIS: <span className="iam-mono">{u.his_doctor_code}</span></div>
                    )}
                  </td>
                  <td style={{ fontSize: 12, color: "#64748B", whiteSpace: "nowrap" }}>
                    {formatDateTime(u.last_login_at)}
                  </td>
                  <td>
                    <span
                      className={`va-pill ${
                        u.status === "active"
                          ? "va-pill-emerald"
                          : u.status === "locked"
                          ? "va-pill-amber"
                          : "va-pill-slate"
                      }`}
                    >
                      {u.status === "active" ? "已启用" : u.status === "locked" ? "已锁定" : "已停用"}
                    </span>
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <PermGuard perm="iam:user:edit">
                      <div style={{ display: "inline-flex", gap: 5 }}>
                        <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(u)}>编辑</button>
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          title="重置密码"
                          onClick={() => {
                            setResetTarget(u);
                            setNewPwd("Vigil@2026");
                          }}
                        >
                          <KeyRound size={12} />
                        </button>
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          title={u.status === "active" ? "停用账号" : "启用账号"}
                          onClick={() => void handleToggleStatus(u)}
                        >
                          {u.status === "active" ? <UserX size={12} /> : <UserCheck size={12} />}
                        </button>
                        {!u.is_builtin && (
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            style={{ color: "#DC2626" }}
                            title="删除账号"
                            onClick={() => void handleDelete(u)}
                          >
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    </PermGuard>
                  </td>
                </tr>
              ))}
              {!loading && displayedUsers.length === 0 && (
                <tr>
                  <td colSpan={8} className="iam-empty">
                    暂无符合筛选条件的用户账号
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="iam-footer">
          <span>
            共 <strong style={{ color: "#0F172A" }}>{total}</strong> 条系统账号
            {roleFilter ? `（当前页按角色筛选显示 ${displayedUsers.length} 条）` : ""}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" className="va-btn va-btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              上一页
            </button>
            <span>第 {page} 页</span>
            <button type="button" className="va-btn va-btn-sm" disabled={page * 20 >= total} onClick={() => setPage((p) => p + 1)}>
              下一页
            </button>
          </div>
        </div>
      </section>

      {/* Right Slide-Over Drawer for Create/Edit User */}
      {drawerOpen && (
        <div className="iam-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <div className="iam-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="iam-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                  {editing ? `编辑用户：${editing.real_name}` : "新建系统用户"}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  {editing ? `登录账号 ${editing.username}` : "新建时若未勾选角色，将自动继承所选岗位的默认角色"}
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form
              id="iam-user-form"
              onSubmit={(e) => void handleSave(e)}
              className="iam-drawer-body"
            >
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">登录账号 *</label>
                  <input
                    className="iam-input"
                    value={form.username}
                    disabled={Boolean(editing)}
                    required
                    placeholder="如 dr_zhang"
                    onChange={(e) => setForm({ ...form, username: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">真实姓名 *</label>
                  <input
                    className="iam-input"
                    value={form.real_name}
                    required
                    placeholder="如 张医生"
                    onChange={(e) => setForm({ ...form, real_name: e.target.value })}
                  />
                </div>
              </div>

              {!editing && (
                <div className="iam-field">
                  <label className="iam-field-label">初始登录密码 *</label>
                  <input
                    type="password"
                    className="iam-input"
                    value={form.password}
                    required
                    placeholder="至少 8 位，含大小写字母/数字/符号中的 3 类"
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                  />
                  <span className="iam-field-hint">首次登录将提示修改初始密码（可在安全策略中控制）</span>
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">所属部门 / 科室</label>
                  <select
                    className="iam-input"
                    value={form.dept_id}
                    onChange={(e) => setForm({ ...form, dept_id: e.target.value })}
                  >
                    <option value="">（暂不分配）</option>
                    {flatDepts.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.dept_name} ({d.dept_code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">HIS 医生工号</label>
                  <input
                    className="iam-input"
                    value={form.his_doctor_code}
                    placeholder="用于“仅本人数据”范围匹配"
                    onChange={(e) => setForm({ ...form, his_doctor_code: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">手机号（Fernet 加密落库）</label>
                  <input
                    className="iam-input"
                    placeholder={editing?.phone_masked || "13800000000"}
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">电子邮箱</label>
                  <input
                    type="email"
                    className="iam-input"
                    placeholder="name@hospital.org"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                  />
                </div>
              </div>

              <div className="iam-field">
                <label className="iam-field-label">岗位分配</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                  {posts.map((p) => {
                    const checked = form.post_ids.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`va-pill ${checked ? "va-pill-blue" : "va-pill-slate"}`}
                        style={{ cursor: "pointer", padding: "5px 10px" }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          style={{ margin: 0 }}
                          onChange={() => setForm({ ...form, post_ids: toggleId(form.post_ids, p.id) })}
                        />
                        <span>{p.post_name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="iam-field">
                <label className="iam-field-label">角色授权</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                  {roles.map((r) => {
                    const checked = form.role_ids.includes(r.id);
                    return (
                      <label
                        key={r.id}
                        className={`va-pill ${checked ? "va-pill-indigo" : "va-pill-slate"}`}
                        style={{ cursor: "pointer", padding: "5px 10px" }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          style={{ margin: 0 }}
                          onChange={() => setForm({ ...form, role_ids: toggleId(form.role_ids, r.id) })}
                        />
                        <span>{r.role_name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </form>

            <div className="iam-drawer-foot">
              <button type="button" className="va-btn" onClick={() => setDrawerOpen(false)}>
                取消
              </button>
              <button type="submit" form="iam-user-form" className="va-btn va-btn-accent">
                保存账号
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {resetTarget && (
        <div className="modal-backdrop" onClick={() => setResetTarget(null)}>
          <div className="modal-box" style={{ maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 6px", fontSize: 16 }}>重置密码：{resetTarget.real_name}</h3>
            <p style={{ margin: "0 0 12px", fontSize: 12, color: "#64748B" }}>
              重置后账号将立即解锁，并在下次登录时提示修改密码。
            </p>
            <input
              type="text"
              className="iam-input"
              style={{ width: "100%", marginBottom: 14 }}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-btn" onClick={() => setResetTarget(null)}>取消</button>
              <button type="button" className="va-btn va-btn-accent" onClick={() => void handleResetPwd()}>确认重置</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
