import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LayoutGrid, List, Plus, RefreshCw, Search, Trash2, Users, X } from "lucide-react";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { POST_CAT_LABELS, PostItem, RoleItem } from "./iamTypes";

const POST_CAT_COLOR: Record<string, { accent: string; pill: string }> = {
  mgmt: { accent: "#0F172A", pill: "va-pill-dark" },
  audit: { accent: "#2563EB", pill: "va-pill-blue" },
  clinical: { accent: "#059669", pill: "va-pill-emerald" },
  it: { accent: "#475569", pill: "va-pill-slate" },
  sec: { accent: "#4338CA", pill: "va-pill-indigo" }
};

export const PostManagerTab: React.FC<{ onStatsDirty?: () => void }> = ({ onStatsDirty }) => {
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [keyword, setKeyword] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [viewMode, setViewMode] = useState<"card" | "table">("card");
  const [msg, setMsg] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PostItem | null>(null);
  const [form, setForm] = useState({
    post_code: "",
    post_name: "",
    post_category: "clinical" as PostItem["post_category"],
    default_role_codes: [] as string[],
    sort_order: 10,
    status: "active" as "active" | "disabled",
    remark: ""
  });

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg((cur) => (cur === text ? "" : cur)), 3200);
  };

  const load = useCallback(async () => {
    const [pRes, rRes] = await Promise.all([
      apiFetch<{ items: PostItem[] }>("/api/v1/iam/posts"),
      apiFetch<{ items: RoleItem[] }>("/api/v1/iam/roles")
    ]);
    setPosts(pRes.items || []);
    setRoles(rRes.items || []);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const roleNameMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const r of roles) m[r.role_code] = r.role_name;
    return m;
  }, [roles]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return posts.filter((p) => {
      if (catFilter && p.post_category !== catFilter) return false;
      if (!kw) return true;
      return (
        p.post_name.toLowerCase().includes(kw) ||
        p.post_code.toLowerCase().includes(kw) ||
        (p.remark || "").toLowerCase().includes(kw)
      );
    });
  }, [posts, keyword, catFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      post_code: "",
      post_name: "",
      post_category: "clinical",
      default_role_codes: [],
      sort_order: 10,
      status: "active",
      remark: ""
    });
    setModalOpen(true);
  };

  const openEdit = (p: PostItem) => {
    setEditing(p);
    setForm({
      post_code: p.post_code,
      post_name: p.post_name,
      post_category: p.post_category,
      default_role_codes: [...(p.default_role_codes || [])],
      sort_order: p.sort_order,
      status: p.status,
      remark: p.remark || ""
    });
    setModalOpen(true);
  };

  const toggleRoleCode = (rc: string) => {
    setForm((prev) => ({
      ...prev,
      default_role_codes: prev.default_role_codes.includes(rc)
        ? prev.default_role_codes.filter((x) => x !== rc)
        : [...prev.default_role_codes, rc]
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editing) {
        await apiFetch(`/api/v1/iam/posts/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify({
            post_name: form.post_name.trim(),
            post_category: form.post_category,
            default_role_codes: form.default_role_codes,
            sort_order: Number(form.sort_order),
            status: form.status,
            remark: form.remark
          })
        });
        flash("岗位已更新");
      } else {
        await apiFetch("/api/v1/iam/posts", {
          method: "POST",
          body: JSON.stringify({
            post_code: form.post_code.trim(),
            post_name: form.post_name.trim(),
            post_category: form.post_category,
            default_role_codes: form.default_role_codes,
            sort_order: Number(form.sort_order),
            status: form.status,
            remark: form.remark
          })
        });
        flash("岗位已创建");
      }
      setModalOpen(false);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存失败");
    }
  };

  const handleDelete = async (p: PostItem) => {
    if (!window.confirm(`确认删除岗位「${p.post_name}」吗？`)) return;
    try {
      await apiFetch(`/api/v1/iam/posts/${p.id}`, { method: "DELETE" });
      flash(`已删除 ${p.post_name}`);
      await load();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "删除失败");
    }
  };

  return (
    <section className="iam-panel iam-panel-fill">
      <div className="iam-toolbar">
        <div className="iam-toolbar-group">
          <div className="iam-search-wrap">
            <Search size={14} className="iam-search-icon" />
            <input
              type="text"
              className="iam-input iam-input-search"
              placeholder="搜岗位名称 / 编码 / 说明..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
          </div>

          <div className="va-seg">
            {[
              { val: "", label: "全部" },
              { val: "mgmt", label: "院务管理" },
              { val: "audit", label: "医保审核" },
              { val: "clinical", label: "临床医疗" },
              { val: "it", label: "信息运维" },
              { val: "sec", label: "安全合规" }
            ].map((c) => (
              <button
                key={c.val || "all"}
                type="button"
                className={`va-seg-btn ${catFilter === c.val ? "active" : ""}`}
                onClick={() => setCatFilter(c.val)}
              >
                {c.label}
              </button>
            ))}
          </div>

          <button type="button" className="va-btn va-btn-sm" onClick={() => void load()}>
            <RefreshCw size={13} /> 刷新
          </button>
          {msg && <span className="va-pill va-pill-blue">{msg}</span>}
        </div>

        <div className="iam-toolbar-group">
          <div className="va-seg">
            <button
              type="button"
              className={`va-seg-btn ${viewMode === "card" ? "active-white" : ""}`}
              onClick={() => setViewMode("card")}
              title="卡片视图"
            >
              <LayoutGrid size={13} /> 卡片
            </button>
            <button
              type="button"
              className={`va-seg-btn ${viewMode === "table" ? "active-white" : ""}`}
              onClick={() => setViewMode("table")}
              title="表格视图"
            >
              <List size={13} /> 表格
            </button>
          </div>
          <PermGuard perm="iam:post:edit">
            <button type="button" className="va-btn va-btn-accent" onClick={openCreate}>
              <Plus size={14} /> 新增岗位
            </button>
          </PermGuard>
        </div>
      </div>

      {viewMode === "card" ? (
        <div className="iam-table-wrap">
          {filtered.length === 0 ? (
            <div className="iam-empty">暂无符合筛选条件的岗位模板</div>
          ) : (
            <div className="iam-post-grid">
              {filtered.map((p) => {
                const style = POST_CAT_COLOR[p.post_category] || POST_CAT_COLOR.it;
                return (
                  <div
                    key={p.id}
                    className="iam-post-card"
                    style={{ "--post-accent": style.accent } as React.CSSProperties}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>{p.post_name}</div>
                        <div className="iam-mono" style={{ color: "#64748B", marginTop: 2 }}>{p.post_code}</div>
                      </div>
                      <span className={`va-pill ${style.pill}`}>
                        {POST_CAT_LABELS[p.post_category] || p.post_category}
                      </span>
                    </div>

                    <div style={{ fontSize: 12.5, color: "#475569", lineHeight: 1.5, minHeight: 36 }}>
                      {p.remark || "未填写岗位职责说明"}
                    </div>

                    <div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 6 }}>
                        默认关联角色（入职自动赋权）
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {(p.default_role_codes || []).map((rc) => (
                          <span key={rc} className="va-pill va-pill-indigo">
                            {roleNameMap[rc] || rc}
                          </span>
                        ))}
                        {(!p.default_role_codes || p.default_role_codes.length === 0) && (
                          <span style={{ fontSize: 12, color: "#94A3B8" }}>暂未绑定默认角色</span>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        marginTop: "auto",
                        paddingTop: 10,
                        borderTop: "1px solid #F1F5F9",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between"
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#64748B", fontWeight: 600 }}>
                        <Users size={13} /> 在岗 {p.user_count} 人
                      </span>
                      <PermGuard perm="iam:post:edit">
                        <div style={{ display: "inline-flex", gap: 5 }}>
                          <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(p)}>编辑</button>
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            style={{ color: "#DC2626" }}
                            onClick={() => void handleDelete(p)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </PermGuard>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className="iam-table-wrap">
          <table className="iam-table">
            <thead>
              <tr>
                <th>岗位名称 / 编码</th>
                <th>岗位类别</th>
                <th>默认关联角色</th>
                <th>在岗人数</th>
                <th>职责说明</th>
                <th style={{ textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => {
                const style = POST_CAT_COLOR[p.post_category] || POST_CAT_COLOR.it;
                return (
                  <tr key={p.id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{p.post_name}</div>
                      <div className="iam-mono" style={{ color: "#64748B", fontSize: 11.5 }}>{p.post_code}</div>
                    </td>
                    <td>
                      <span className={`va-pill ${style.pill}`}>
                        {POST_CAT_LABELS[p.post_category] || p.post_category}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {(p.default_role_codes || []).map((rc) => (
                          <span key={rc} className="va-pill va-pill-indigo">{roleNameMap[rc] || rc}</span>
                        ))}
                        {(!p.default_role_codes || p.default_role_codes.length === 0) && (
                          <span style={{ color: "#94A3B8" }}>—</span>
                        )}
                      </div>
                    </td>
                    <td><span className="va-pill va-pill-slate">{p.user_count} 人</span></td>
                    <td style={{ fontSize: 12.5, color: "#64748B" }}>{p.remark || "—"}</td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <PermGuard perm="iam:post:edit">
                        <div style={{ display: "inline-flex", gap: 5 }}>
                          <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(p)}>编辑</button>
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            style={{ color: "#DC2626" }}
                            onClick={() => void handleDelete(p)}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </PermGuard>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="iam-footer">
        <span>共 <strong style={{ color: "#0F172A" }}>{filtered.length}</strong> / {posts.length} 个岗位模板</span>
        <span>新建用户若未手动勾选角色，将自动继承所属岗位的默认角色</span>
      </div>

      {/* Right Slide-Over Drawer for Create/Edit Post */}
      {modalOpen && (
        <div className="iam-drawer-backdrop" onClick={() => setModalOpen(false)}>
          <div className="iam-drawer" style={{ width: 480 }} onClick={(e) => e.stopPropagation()}>
            <div className="iam-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                  {editing ? `编辑岗位：${editing.post_name}` : "新增岗位模板"}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  绑定默认角色可实现新入职医务人员快速标准化授权
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setModalOpen(false)}>
                <X size={16} />
              </button>
            </div>

            <form id="iam-post-form" onSubmit={(e) => void handleSave(e)} className="iam-drawer-body">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">岗位编码 *</label>
                  <input
                    className="iam-input"
                    disabled={Boolean(editing)}
                    required
                    value={form.post_code}
                    onChange={(e) => setForm({ ...form, post_code: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">岗位名称 *</label>
                  <input
                    className="iam-input"
                    required
                    value={form.post_name}
                    onChange={(e) => setForm({ ...form, post_name: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">岗位类别</label>
                  <select
                    className="iam-input"
                    value={form.post_category}
                    onChange={(e) => setForm({ ...form, post_category: e.target.value as PostItem["post_category"] })}
                  >
                    <option value="mgmt">院务管理</option>
                    <option value="audit">医保审核</option>
                    <option value="clinical">临床医疗</option>
                    <option value="it">信息运维</option>
                    <option value="sec">安全合规</option>
                  </select>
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
              <div className="iam-field">
                <label className="iam-field-label">默认关联角色</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                  {roles.map((r) => {
                    const checked = form.default_role_codes.includes(r.role_code);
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
                          onChange={() => toggleRoleCode(r.role_code)}
                        />
                        <span>{r.role_name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="iam-field">
                <label className="iam-field-label">职责说明</label>
                <textarea
                  className="iam-input"
                  rows={3}
                  style={{ height: "auto", padding: "8px 10px", resize: "vertical" }}
                  value={form.remark}
                  onChange={(e) => setForm({ ...form, remark: e.target.value })}
                  placeholder="简要说明该岗位的业务职责与授权边界"
                />
              </div>
            </form>

            <div className="iam-drawer-foot">
              <button type="button" className="va-btn" onClick={() => setModalOpen(false)}>取消</button>
              <button type="submit" form="iam-post-form" className="va-btn va-btn-accent">保存岗位</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
