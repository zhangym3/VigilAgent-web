import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Lock, Plus, RefreshCw, Save, Search, Shield, Trash2, X } from "lucide-react";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { DATA_SCOPE_LABELS, DeptNode, MENU_TYPE_LABELS, MenuNode, OrgItem, RoleItem } from "./iamTypes";

const SCOPE_PILL_MAP: Record<number, string> = {
  0: "va-pill-blue",
  6: "va-pill-indigo",
  1: "va-pill-emerald",
  2: "va-pill-blue",
  3: "va-pill-indigo",
  4: "va-pill-amber",
  5: "va-pill-slate"
};

const MENU_TYPE_PILL: Record<string, string> = {
  M: "va-pill-slate",
  C: "va-pill-blue",
  T: "va-pill-emerald",
  F: "va-pill-amber"
};

const TRIAD_ROLES = new Set(["sys_admin", "sec_admin", "sec_auditor"]);

function flattenSubtree(node: MenuNode): MenuNode[] {
  const out = [node];
  for (const c of node.children || []) out.push(...flattenSubtree(c));
  return out;
}

export const RoleManagerTab: React.FC<{ onStatsDirty?: () => void }> = ({ onStatsDirty }) => {
  const { hasPerm } = useAuth();
  const canGrant = hasPerm("iam:role:grant");
  const [roles, setRoles] = useState<RoleItem[]>([]);
  const [menuTree, setMenuTree] = useState<MenuNode[]>([]);
  const [flatMenus, setFlatMenus] = useState<MenuNode[]>([]);
  const [flatDepts, setFlatDepts] = useState<DeptNode[]>([]);
  const [consortiumOrgs, setConsortiumOrgs] = useState<OrgItem[]>([]);
  const [roleKeyword, setRoleKeyword] = useState("");
  const [permKeyword, setPermKeyword] = useState("");
  const [selected, setSelected] = useState<RoleItem | null>(null);
  const [panelTab, setPanelTab] = useState<"menus" | "scope">("menus");
  const [checkedMenuIds, setCheckedMenuIds] = useState<Set<number>>(new Set());
  const [scopeValue, setScopeValue] = useState<number>(1);
  const [scopeDeptIds, setScopeDeptIds] = useState<Set<number>>(new Set());
  const [scopeOrgCodes, setScopeOrgCodes] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [newRole, setNewRole] = useState({ role_code: "", role_name: "", data_scope: 1, remark: "" });

  const flash = (text: string) => {
    setMsg(text);
    window.setTimeout(() => setMsg((cur) => (cur === text ? "" : cur)), 3200);
  };

  const loadAll = useCallback(async () => {
    const [rRes, mRes, dRes, oRes] = await Promise.all([
      apiFetch<{ items: RoleItem[] }>("/api/v1/iam/roles"),
      apiFetch<{ items: MenuNode[]; tree: MenuNode[] }>("/api/v1/iam/menus/tree"),
      apiFetch<{ items: DeptNode[] }>("/api/v1/iam/depts/tree"),
      apiFetch<{ items: OrgItem[] }>("/api/v1/orgs/accessible").catch(() => ({ items: [] }))
    ]);
    const list = rRes.items || [];
    setRoles(list);
    setMenuTree(mRes.tree || []);
    setFlatMenus(mRes.items || []);
    setFlatDepts(dRes.items || []);
    setConsortiumOrgs(oRes.items || []);
    setSelected((prev) => {
      if (prev) return list.find((x) => x.id === prev.id) || list[0] || null;
      return list[0] || null;
    });
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selected) return;
    setScopeValue(selected.data_scope !== undefined && selected.data_scope !== null ? selected.data_scope : 1);
    setScopeDeptIds(new Set(selected.dept_ids || []));
    setScopeOrgCodes(new Set(selected.org_codes || []));
    void (async () => {
      try {
        const res = await apiFetch<{ menu_ids: number[] }>(`/api/v1/iam/roles/${selected.id}/menus`);
        setCheckedMenuIds(new Set(res.menu_ids || []));
      } catch {
        setCheckedMenuIds(new Set());
      }
    })();
  }, [selected]);

  const filteredRoles = useMemo(() => {
    const kw = roleKeyword.trim().toLowerCase();
    if (!kw) return roles;
    return roles.filter(
      (r) =>
        r.role_name.toLowerCase().includes(kw) ||
        r.role_code.toLowerCase().includes(kw) ||
        (r.remark || "").toLowerCase().includes(kw)
    );
  }, [roles, roleKeyword]);

  // Flatten each top-level domain (or module card) into 2-column permission cards across wide screens
  const moduleCards = useMemo(() => {
    const cards: Array<{ id: number; domainLabel: string; root: MenuNode; items: Array<{ node: MenuNode; depth: number }> }> = [];
    for (const domain of menuTree) {
      if (domain.children && domain.children.length > 0 && domain.menu_type === "M") {
        for (const mod of domain.children) {
          const items: Array<{ node: MenuNode; depth: number }> = [];
          const walk = (n: MenuNode, d: number) => {
            items.push({ node: n, depth: d });
            for (const c of n.children || []) walk(c, d + 1);
          };
          walk(mod, 0);
          cards.push({ id: mod.id, domainLabel: domain.menu_name, root: mod, items });
        }
      } else {
        const items: Array<{ node: MenuNode; depth: number }> = [];
        const walk = (n: MenuNode, d: number) => {
          items.push({ node: n, depth: d });
          for (const c of n.children || []) walk(c, d + 1);
        };
        walk(domain, 0);
        cards.push({ id: domain.id, domainLabel: "独立节点", root: domain, items });
      }
    }
    const kw = permKeyword.trim().toLowerCase();
    if (!kw) return cards;
    return cards.filter((card) =>
      card.items.some(
        ({ node }) =>
          node.menu_name.toLowerCase().includes(kw) ||
          (node.perm_code || "").toLowerCase().includes(kw) ||
          card.domainLabel.toLowerCase().includes(kw)
      )
    );
  }, [menuTree, permKeyword]);

  const toggleMenuNode = (node: MenuNode) => {
    if (!canGrant) return;
    const ids = flattenSubtree(node).map((x) => x.id);
    setCheckedMenuIds((prev) => {
      const next = new Set(prev);
      const willCheck = !next.has(node.id);
      for (const id of ids) {
        if (willCheck) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const toggleCardAll = (items: Array<{ node: MenuNode; depth: number }>) => {
    if (!canGrant) return;
    const ids = items.map((x) => x.node.id);
    const allChecked = ids.every((id) => checkedMenuIds.has(id));
    setCheckedMenuIds((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (allChecked) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const saveMenus = async () => {
    if (!selected) return;
    try {
      const res = await apiFetch<{ menu_ids: number[] }>(`/api/v1/iam/roles/${selected.id}/menus`, {
        method: "PUT",
        body: JSON.stringify({ menu_ids: Array.from(checkedMenuIds) })
      });
      setCheckedMenuIds(new Set(res.menu_ids || []));
      flash(
        selected.role_code === "sys_admin"
          ? "已保存授权（已自动保留 sys_admin 核心 IAM 防锁死菜单）"
          : "角色菜单权限已即时生效"
      );
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存菜单权限失败");
    }
  };

  const saveScope = async () => {
    if (!selected) return;
    try {
      await apiFetch(`/api/v1/iam/roles/${selected.id}/data-scope`, {
        method: "PUT",
        body: JSON.stringify({
          data_scope: scopeValue,
          dept_ids: scopeValue === 2 ? Array.from(scopeDeptIds) : [],
          org_codes: scopeValue === 6 ? Array.from(scopeOrgCodes) : []
        })
      });
      flash("7 级数据权限范围已保存并刷新 L1 缓存");
      await loadAll();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存数据范围失败");
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch("/api/v1/iam/roles", {
        method: "POST",
        body: JSON.stringify(newRole)
      });
      setCreateOpen(false);
      setNewRole({ role_code: "", role_name: "", data_scope: 1, remark: "" });
      flash("已创建自定义角色");
      await loadAll();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "创建角色失败");
    }
  };

  const handleDeleteRole = async (r: RoleItem) => {
    if (!window.confirm(`确认删除角色「${r.role_name}」吗？`)) return;
    try {
      await apiFetch(`/api/v1/iam/roles/${r.id}`, { method: "DELETE" });
      flash(`已删除角色 ${r.role_name}`);
      setSelected(null);
      await loadAll();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "删除失败");
    }
  };

  return (
    <div className="iam-split-role">
      {/* Left Role Directory */}
      <aside className="iam-sidebar">
        <div className="iam-sidebar-head">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>角色目录 ({roles.length})</span>
            <div style={{ display: "flex", gap: 5 }}>
              <button type="button" className="va-btn va-btn-sm" onClick={() => void loadAll()}>
                <RefreshCw size={12} />
              </button>
              <PermGuard perm="iam:role:grant">
                <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => setCreateOpen(true)}>
                  <Plus size={12} /> 新建
                </button>
              </PermGuard>
            </div>
          </div>
          <div className="iam-search-wrap" style={{ width: "100%" }}>
            <Search size={13} className="iam-search-icon" />
            <input
              type="text"
              className="iam-input"
              style={{ width: "100%", paddingLeft: 28, height: 30 }}
              placeholder="搜索角色名称或编码..."
              value={roleKeyword}
              onChange={(e) => setRoleKeyword(e.target.value)}
            />
          </div>
        </div>

        <div className="iam-sidebar-body" style={{ gap: 6 }}>
          {filteredRoles.map((r) => {
            const active = selected?.id === r.id;
            const sc = DATA_SCOPE_LABELS[r.data_scope] || DATA_SCOPE_LABELS[1];
            const isTriad = TRIAD_ROLES.has(r.role_code);
            return (
              <div
                key={r.id}
                className={`iam-role-card ${active ? "active" : ""}`}
                onClick={() => setSelected(r)}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <div style={{ fontWeight: 700, fontSize: 13, color: active ? "#312E81" : "#0F172A", display: "flex", alignItems: "center", gap: 5 }}>
                    {isTriad ? <Shield size={12} color="#4338CA" /> : r.is_builtin ? <Lock size={11} color="#64748B" /> : null}
                    <span>{r.role_name}</span>
                  </div>
                  {!r.is_builtin && canGrant && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      style={{ color: "#DC2626", padding: "2px 6px", height: 22 }}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteRole(r);
                      }}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
                <div className="iam-mono" style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{r.role_code}</div>
                <div style={{ display: "flex", gap: 5, marginTop: 7, flexWrap: "wrap" }}>
                  <span className={`va-pill ${SCOPE_PILL_MAP[r.data_scope] || "va-pill-slate"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                    {sc.label}
                  </span>
                  <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                    {r.user_count} 人
                  </span>
                  <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                    {r.menu_count} 权限
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right Full-width Authorization Workspace */}
      <section className="iam-panel iam-panel-fill">
        {!selected ? (
          <div className="iam-empty">请在左侧选择一个角色进行权限与数据范围配置</div>
        ) : (
          <>
            <div className="iam-toolbar">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>{selected.role_name}</span>
                  <span className="va-pill va-pill-slate iam-mono">{selected.role_code}</span>
                  {TRIAD_ROLES.has(selected.role_code) && (
                    <span className="va-pill va-pill-indigo">三员分立内置角色</span>
                  )}
                  <span className={`va-pill ${SCOPE_PILL_MAP[selected.data_scope] || "va-pill-slate"}`}>
                    {(DATA_SCOPE_LABELS[selected.data_scope] || DATA_SCOPE_LABELS[1]).label}
                  </span>
                  {msg && <span className="va-pill va-pill-blue">{msg}</span>}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 3 }}>
                  {selected.remark || "可配置该角色的功能菜单、操作按钮权限与 7 级医共体/院内数据范围"}
                </div>
              </div>

              <div className="iam-toolbar-group">
                <div className="va-seg">
                  <button
                    type="button"
                    className={`va-seg-btn ${panelTab === "menus" ? "active" : ""}`}
                    onClick={() => setPanelTab("menus")}
                  >
                    菜单与按钮权限
                  </button>
                  <button
                    type="button"
                    className={`va-seg-btn ${panelTab === "scope" ? "active" : ""}`}
                    onClick={() => setPanelTab("scope")}
                  >
                    7 级数据权限
                  </button>
                </div>
              </div>
            </div>

            {panelTab === "menus" ? (
              <>
                <div
                  style={{
                    padding: "10px 16px",
                    borderBottom: "1px solid #F1F5F9",
                    background: "#FAFBFD",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 8
                  }}
                >
                  <div className="iam-toolbar-group">
                    <div className="iam-search-wrap">
                      <Search size={13} className="iam-search-icon" />
                      <input
                        type="text"
                        className="iam-input"
                        style={{ paddingLeft: 28, width: 220, height: 30 }}
                        placeholder="筛选模块或 perm_code..."
                        value={permKeyword}
                        onChange={(e) => setPermKeyword(e.target.value)}
                      />
                    </div>
                    <span style={{ fontSize: 12, color: "#64748B" }}>
                      已勾选 <strong style={{ color: "#4338CA" }}>{checkedMenuIds.size}</strong> / {flatMenus.length} 项权限节点
                    </span>
                  </div>

                  <PermGuard perm="iam:role:grant">
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        onClick={() => setCheckedMenuIds(new Set(flatMenus.map((m) => m.id)))}
                      >
                        全选
                      </button>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        onClick={() => setCheckedMenuIds(new Set())}
                      >
                        清空
                      </button>
                      <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void saveMenus()}>
                        <Save size={13} /> 保存菜单授权
                      </button>
                    </div>
                  </PermGuard>
                </div>

                <div className="iam-perm-grid" style={{ maxHeight: "calc(100vh - 295px)" }}>
                  {moduleCards.map((card) => {
                    const checkedCount = card.items.filter(({ node }) => checkedMenuIds.has(node.id)).length;
                    const allOn = checkedCount === card.items.length && card.items.length > 0;
                    return (
                      <div key={card.id} className="iam-perm-card">
                        <div className="iam-perm-card-head">
                          <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
                            <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                              {card.domainLabel}
                            </span>
                            <span style={{ fontWeight: 800, fontSize: 13.5, color: "#0F172A" }}>
                              {card.root.menu_name}
                            </span>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                            <span style={{ fontSize: 11.5, color: "#64748B", fontVariantNumeric: "tabular-nums" }}>
                              {checkedCount}/{card.items.length}
                            </span>
                            {canGrant && (
                              <button
                                type="button"
                                className="va-btn va-btn-sm"
                                style={{ height: 24, padding: "0 8px", fontSize: 11 }}
                                onClick={() => toggleCardAll(card.items)}
                              >
                                {allOn ? "取消" : "全选"}
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="iam-perm-card-body">
                          {card.items.map(({ node, depth }) => {
                            const checked = checkedMenuIds.has(node.id);
                            const meta = MENU_TYPE_LABELS[node.menu_type] || { label: node.menu_type, pill: "pill-gray" };
                            return (
                              <label
                                key={node.id}
                                className={`iam-perm-row ${checked ? "checked" : ""}`}
                                style={{ paddingLeft: 8 + depth * 18 }}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={!canGrant}
                                  onChange={() => toggleMenuNode(node)}
                                />
                                <span
                                  className={`va-pill ${MENU_TYPE_PILL[node.menu_type] || "va-pill-slate"}`}
                                  style={{ fontSize: 10, padding: "0 5px" }}
                                >
                                  {meta.label}
                                </span>
                                <span style={{ fontWeight: depth === 0 ? 700 : 500, color: "#0F172A" }}>
                                  {node.menu_name}
                                </span>
                                {node.perm_code && (
                                  <span
                                    className="iam-mono"
                                    style={{ marginLeft: "auto", color: "#64748B", fontSize: 11 }}
                                  >
                                    {node.perm_code}
                                  </span>
                                )}
                              </label>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div style={{ padding: 18, display: "flex", flexDirection: "column", gap: 16, overflowY: "auto", flex: 1 }}>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A", marginBottom: 10 }}>
                    选择医共体与院内病案数据可见范围（7 级粒度）
                  </div>
                  <div className="iam-scope-grid">
                    {[0, 6, 1, 2, 3, 4, 5].map((lv) => {
                      const info = DATA_SCOPE_LABELS[lv];
                      const active = scopeValue === lv;
                      return (
                        <label key={lv} className={`iam-scope-card ${active ? "active" : ""}`}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                            <span className={`va-pill ${SCOPE_PILL_MAP[lv] || "va-pill-slate"}`} style={{ fontSize: 10.5 }}>
                              L{lv}
                            </span>
                            <input
                              type="radio"
                              name="data_scope"
                              checked={active}
                              disabled={!canGrant}
                              onChange={() => setScopeValue(lv)}
                            />
                          </div>
                          <div style={{ fontWeight: 800, fontSize: 14, color: "#0F172A", marginTop: 2 }}>
                            {info.label}
                          </div>
                          <div style={{ fontSize: 12, color: "#64748B", lineHeight: 1.45 }}>
                            {info.desc}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {scopeValue === 6 && (
                  <div className="iam-perm-card" style={{ padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>
                        勾选授权访问的医共体成员医院（已选 {scopeOrgCodes.size} 家）
                      </span>
                      {canGrant && (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            onClick={() => setScopeOrgCodes(new Set(consortiumOrgs.map((o) => o.org_code)))}
                          >
                            全选
                          </button>
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            onClick={() => setScopeOrgCodes(new Set())}
                          >
                            清空
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="iam-dept-check-grid">
                      {consortiumOrgs.map((o) => {
                        const checked = scopeOrgCodes.has(o.org_code);
                        return (
                          <label
                            key={o.org_code}
                            className={`iam-perm-row ${checked ? "checked" : ""}`}
                            style={{ border: "1px solid #E6EAF2", padding: "8px 10px" }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!canGrant}
                              onChange={() => {
                                setScopeOrgCodes((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(o.org_code)) next.delete(o.org_code);
                                  else next.add(o.org_code);
                                  return next;
                                });
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{o.short_name || o.org_name}</div>
                              <div className="iam-mono" style={{ fontSize: 10.5, color: "#64748B" }}>
                                {o.org_code} · {o.org_level_label}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {scopeValue === 2 && (
                  <div className="iam-perm-card" style={{ padding: 14 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700 }}>
                        勾选允许访问的部门科室（已选 {scopeDeptIds.size} 个）
                      </span>
                      {canGrant && (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            onClick={() => setScopeDeptIds(new Set(flatDepts.map((d) => d.id)))}
                          >
                            全选
                          </button>
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            onClick={() => setScopeDeptIds(new Set())}
                          >
                            清空
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="iam-dept-check-grid">
                      {flatDepts.map((d) => {
                        const checked = scopeDeptIds.has(d.id);
                        return (
                          <label
                            key={d.id}
                            className={`iam-perm-row ${checked ? "checked" : ""}`}
                            style={{ border: "1px solid #E6EAF2", padding: "8px 10px" }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={!canGrant}
                              onChange={() => {
                                setScopeDeptIds((prev) => {
                                  const next = new Set(prev);
                                  if (next.has(d.id)) next.delete(d.id);
                                  else next.add(d.id);
                                  return next;
                                });
                              }}
                            />
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 600, fontSize: 12.5 }}>{d.dept_name}</div>
                              <div className="iam-mono" style={{ fontSize: 10.5, color: "#64748B" }}>
                                {d.his_dept_code || d.dept_code}
                              </div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                <PermGuard perm="iam:role:grant">
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button type="button" className="va-btn va-btn-accent" onClick={() => void saveScope()}>
                      <Save size={14} /> 保存 7 级数据权限范围
                    </button>
                  </div>
                </PermGuard>
              </div>
            )}
          </>
        )}
      </section>

      {/* Right Slide-Over Drawer for Create Role */}
      {createOpen && (
        <div className="iam-drawer-backdrop" onClick={() => setCreateOpen(false)}>
          <div className="iam-drawer" style={{ width: 440 }} onClick={(e) => e.stopPropagation()}>
            <div className="iam-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>新建自定义角色</div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  创建后可在右侧配置菜单权限与数据访问边界
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setCreateOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form id="iam-role-form" onSubmit={(e) => void handleCreateRole(e)} className="iam-drawer-body">
              <div className="iam-field">
                <label className="iam-field-label">角色编码 *</label>
                <input
                  className="iam-input"
                  required
                  value={newRole.role_code}
                  placeholder="如 qc_viewer"
                  onChange={(e) => setNewRole({ ...newRole, role_code: e.target.value })}
                />
              </div>
              <div className="iam-field">
                <label className="iam-field-label">角色名称 *</label>
                <input
                  className="iam-input"
                  required
                  value={newRole.role_name}
                  placeholder="如 质控督导员"
                  onChange={(e) => setNewRole({ ...newRole, role_name: e.target.value })}
                />
              </div>
              <div className="iam-field">
                <label className="iam-field-label">默认数据权限范围</label>
                <select
                  className="iam-input"
                  value={newRole.data_scope}
                  onChange={(e) => setNewRole({ ...newRole, data_scope: Number(e.target.value) })}
                >
                  {[0, 6, 1, 2, 3, 4, 5].map((lv) => (
                    <option key={lv} value={lv}>
                      L{lv} · {DATA_SCOPE_LABELS[lv].label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="iam-field">
                <label className="iam-field-label">备注说明</label>
                <textarea
                  className="iam-input"
                  rows={3}
                  style={{ height: "auto", padding: "8px 10px", resize: "vertical" }}
                  value={newRole.remark}
                  onChange={(e) => setNewRole({ ...newRole, remark: e.target.value })}
                />
              </div>
            </form>
            <div className="iam-drawer-foot">
              <button type="button" className="va-btn" onClick={() => setCreateOpen(false)}>取消</button>
              <button type="submit" form="iam-role-form" className="va-btn va-btn-accent">创建角色</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
