import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Building2, ExternalLink, Pencil, Plus, Power, RefreshCw, Search, SlidersHorizontal, Trash2, X } from "lucide-react";
import { PermGuard } from "../../components/PermGuard";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import {
  ORG_CATEGORY_LABELS,
  ORG_LEVEL_LABELS,
  ORG_STATUS_LABELS,
  OrgItem
} from "./iamTypes";
import { OrgModulesDrawer } from "./OrgModulesDrawer";

interface OrgFormState {
  org_code: string;
  org_name: string;
  short_name: string;
  org_level: string;
  org_category: string;
  fixmedins_code: string;
  his_org_codes_text: string;
  region_tag: string;
  budget_share_ratio: string;
  onboard_defaults: boolean;
  module_preset: string;
  init_admin_username: string;
  init_admin_password: string;
}

const EMPTY_FORM: OrgFormState = {
  org_code: "",
  org_name: "",
  short_name: "",
  org_level: "township",
  org_category: "township_clinic",
  fixmedins_code: "",
  his_org_codes_text: "",
  region_tag: "",
  budget_share_ratio: "0",
  onboard_defaults: true,
  module_preset: "standard",
  init_admin_username: "",
  init_admin_password: ""
};

export const OrgManagerTab: React.FC<{ onStatsDirty?: () => void }> = ({ onStatsDirty }) => {
  const { homeOrgId, activeOrgId, switchActiveOrg, accessibleOrgs } = useAuth();
  const [orgs, setOrgs] = useState<OrgItem[]>([]);
  const [keyword, setKeyword] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; isErr?: boolean } | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<OrgItem | null>(null);
  const [configOrg, setConfigOrg] = useState<OrgItem | null>(null);
  const [form, setForm] = useState<OrgFormState>(EMPTY_FORM);

  const flash = (text: string, isErr?: boolean) => {
    setMsg({ text, isErr });
    window.setTimeout(() => setMsg((cur) => (cur?.text === text ? null : cur)), 3800);
  };

  const isPrimaryUser = useMemo(() => {
    const homeObj = accessibleOrgs.find((o) => o.org_code === homeOrgId);
    return homeObj ? homeObj.org_role === "primary" : homeOrgId === "DEFAULT";
  }, [accessibleOrgs, homeOrgId]);

  const loadOrgs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      if (levelFilter) qs.set("org_level", levelFilter);
      if (statusFilter) qs.set("status", statusFilter);
      const res = await apiFetch<{ items: OrgItem[] }>(`/api/v1/orgs${qs.toString() ? `?${qs}` : ""}`);
      setOrgs(Array.isArray(res.items) ? res.items : []);
    } catch (e) {
      flash(e instanceof Error ? e.message : "加载机构列表失败", true);
    } finally {
      setLoading(false);
    }
  }, [keyword, levelFilter, statusFilter]);

  useEffect(() => {
    void loadOrgs();
  }, [loadOrgs]);

  const primaryOrg = useMemo(() => orgs.find((o) => o.org_role === "primary") || null, [orgs]);
  const memberOrgs = useMemo(() => orgs.filter((o) => o.org_role !== "primary"), [orgs]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDrawerOpen(true);
  };

  const openEdit = (org: OrgItem) => {
    setEditing(org);
    setForm({
      org_code: org.org_code,
      org_name: org.org_name,
      short_name: org.short_name || "",
      org_level: org.org_level,
      org_category: org.org_category,
      fixmedins_code: org.fixmedins_code || "",
      his_org_codes_text: (org.his_org_codes || []).join(", "),
      region_tag: org.region_tag || "",
      budget_share_ratio: org.budget_share_ratio || "0",
      onboard_defaults: false,
      module_preset: "standard",
      init_admin_username: "",
      init_admin_password: ""
    });
    setDrawerOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const hisCodes = form.his_org_codes_text
      .replace(/，/g, ",")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      if (editing) {
        await apiFetch(`/api/v1/orgs/${encodeURIComponent(editing.org_code)}`, {
          method: "PUT",
          body: JSON.stringify({
            org_name: form.org_name.trim(),
            short_name: form.short_name.trim() || form.org_name.trim(),
            org_level: form.org_level,
            org_category: form.org_category,
            fixmedins_code: form.fixmedins_code.trim(),
            his_org_codes: hisCodes,
            region_tag: form.region_tag.trim(),
            budget_share_ratio: form.budget_share_ratio.trim() || "0"
          })
        });
        flash(`已更新机构【${form.org_name}】`);
      } else {
        await apiFetch("/api/v1/orgs", {
          method: "POST",
          body: JSON.stringify({
            org_code: form.org_code.trim(),
            org_name: form.org_name.trim(),
            short_name: form.short_name.trim() || form.org_name.trim(),
            org_level: form.org_level,
            org_category: form.org_category,
            fixmedins_code: form.fixmedins_code.trim(),
            his_org_codes: hisCodes,
            region_tag: form.region_tag.trim(),
            budget_share_ratio: form.budget_share_ratio.trim() || "0",
            status: "active",
            onboard_defaults: form.onboard_defaults,
            module_preset: form.module_preset,
            init_admin_username: form.init_admin_username.trim(),
            init_admin_password: form.init_admin_password
          })
        });
        flash(`已新增成员医院【${form.org_name}】${form.onboard_defaults ? "并完成默认初始化" : ""}`);
      }
      setDrawerOpen(false);
      await loadOrgs();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "保存机构失败", true);
    }
  };

  const toggleStatus = async (org: OrgItem) => {
    const nextStatus = org.status === "active" ? "disabled" : "active";
    const actionLabel = nextStatus === "active" ? "启用" : "停用";
    if (!window.confirm(`确认${actionLabel}成员医院「${org.org_name}」吗？`)) return;
    try {
      await apiFetch(`/api/v1/orgs/${encodeURIComponent(org.org_code)}/status`, {
        method: "PUT",
        body: JSON.stringify({ status: nextStatus })
      });
      flash(`已${actionLabel}【${org.org_name}】`);
      await loadOrgs();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : `${actionLabel}失败`, true);
    }
  };

  const handleDeleteOrg = async (org: OrgItem) => {
    if (
      !window.confirm(
        `确认永久删除成员医院「${org.org_name} (${org.org_code})」？\n删除后将同步清理该院区下的初始化科室、角色、用户及功能配置（不影响牵头总院）。`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/v1/orgs/${encodeURIComponent(org.org_code)}`, {
        method: "DELETE"
      });
      if (activeOrgId === org.org_code) {
        await switchActiveOrg(homeOrgId);
      }
      flash(`已删除成员医院【${org.org_name}】`);
      await loadOrgs();
      onStatsDirty?.();
    } catch (err) {
      flash(err instanceof Error ? err.message : "删除成员医院失败", true);
    }
  };

  const handleSwitchView = async (orgCode: string) => {
    try {
      await switchActiveOrg(orgCode);
      flash(`已切换至【${orgCode}】视角`);
    } catch (err) {
      flash(err instanceof Error ? err.message : "切换机构视角失败", true);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1, minHeight: 0 }}>
      {msg && (
        <div
          className="card"
          style={{
            padding: "9px 14px",
            fontSize: 13,
            background: msg.isErr ? "#FEF2F2" : "#F0FDF4",
            borderColor: msg.isErr ? "#FECACA" : "#BBF7D0",
            color: msg.isErr ? "#991B1B" : "#166534"
          }}
        >
          {msg.text}
        </div>
      )}

      {primaryOrg && (
        <div
          className="iam-panel"
          style={{
            padding: "14px 18px",
            background: "linear-gradient(135deg, #EEF2FF 0%, #FFFFFF 70%)",
            borderColor: "#C7D2FE",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                background: "#4338CA",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <Building2 size={20} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 15.5, fontWeight: 800, color: "#0F172A" }}>
                  {primaryOrg.org_name}
                </span>
                <span className="va-pill va-pill-indigo">牵头总院</span>
                <span className="va-pill va-pill-blue">{primaryOrg.org_level_label}</span>
                <span className="va-pill va-pill-slate iam-mono">{primaryOrg.org_code}</span>
              </div>
              <div style={{ fontSize: 12, color: "#475569", marginTop: 3 }}>
                医共体编码：<span className="iam-mono">{primaryOrg.consortium_code}</span>
                {primaryOrg.fixmedins_code ? ` · 医保定点：${primaryOrg.fixmedins_code}` : ""}
                {` · 已纳管成员医院 ${memberOrgs.length} 家`}
                {primaryOrg.module_summary
                  ? ` · 已开功能 ${primaryOrg.module_summary.enabled_count}/${primaryOrg.module_summary.total_count} 项（${
                      primaryOrg.module_summary.active_preset_label || "自定义"
                    }）`
                  : ""}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            {isPrimaryUser && (
              <PermGuard perm="iam:org:edit">
                <button
                  type="button"
                  className="va-btn va-btn-sm va-btn-accent"
                  onClick={() => setConfigOrg(primaryOrg)}
                >
                  <SlidersHorizontal size={12} /> 功能配置
                </button>
                <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(primaryOrg)}>
                  <Pencil size={12} /> 编辑总院信息
                </button>
              </PermGuard>
            )}
            <button
              type="button"
              className="va-btn va-btn-sm"
              onClick={() => void handleSwitchView(primaryOrg.org_code)}
              disabled={activeOrgId === primaryOrg.org_code}
            >
              {activeOrgId === primaryOrg.org_code ? "当前视角" : "切换至总院"}
            </button>
          </div>
        </div>
      )}

      <div className="iam-panel iam-panel-fill">
        <div className="iam-toolbar">
          <div className="iam-toolbar-group" style={{ flexWrap: "wrap" }}>
            <span style={{ fontWeight: 800, fontSize: 14, color: "#0F172A" }}>
              成员分院 / 基层卫生院 ({memberOrgs.length})
            </span>
            <div className="iam-search-wrap">
              <Search size={13} className="iam-search-icon" />
              <input
                type="text"
                className="iam-input"
                style={{ paddingLeft: 28, width: 210, height: 30 }}
                placeholder="搜编码 / 院名 / 定点码..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <select
              className="iam-input"
              style={{ height: 30, width: 138 }}
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
            >
              <option value="">全部等级</option>
              {Object.entries(ORG_LEVEL_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <select
              className="iam-input"
              style={{ height: 30, width: 112 }}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">全部状态</option>
              <option value="active">运行中</option>
              <option value="onboarding">接入初始化</option>
              <option value="disabled">已停用</option>
            </select>
          </div>

          <div className="iam-toolbar-group">
            <button type="button" className="va-btn va-btn-sm" onClick={() => void loadOrgs()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
            {isPrimaryUser && (
              <PermGuard perm="iam:org:edit">
                <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={openCreate}>
                  <Plus size={13} /> 新增成员医院
                </button>
              </PermGuard>
            )}
          </div>
        </div>

        <div style={{ overflowX: "auto", flex: 1 }}>
          <table className="va-table" style={{ width: "100%", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>机构编码 / 简称</th>
                <th>机构全称</th>
                <th>等级 / 类别</th>
                <th>国家医保定点码</th>
                <th>HIS 报文别名</th>
                <th>片区标签</th>
                <th>预算比例</th>
                <th>已开功能</th>
                <th>状态</th>
                <th style={{ textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {memberOrgs.map((org) => {
                const stMeta = ORG_STATUS_LABELS[org.status] || { label: org.status, pill: "va-pill-slate" };
                return (
                  <tr key={org.org_code}>
                    <td>
                      <div style={{ fontWeight: 700, color: "#0F172A" }}>{org.short_name || org.org_name}</div>
                      <div className="iam-mono" style={{ fontSize: 11, color: "#64748B" }}>
                        {org.org_code}
                      </div>
                    </td>
                    <td>{org.org_name}</td>
                    <td>
                      <span className="va-pill va-pill-blue" style={{ fontSize: 11 }}>
                        {org.org_level_label}
                      </span>
                      <span style={{ fontSize: 11.5, color: "#64748B", marginLeft: 6 }}>
                        {org.org_category_label}
                      </span>
                    </td>
                    <td className="iam-mono" style={{ color: org.fixmedins_code ? "#0F172A" : "#94A3B8" }}>
                      {org.fixmedins_code || "未配置"}
                    </td>
                    <td className="iam-mono" style={{ fontSize: 11.5, color: "#475569" }}>
                      {org.his_org_codes && org.his_org_codes.length > 0 ? org.his_org_codes.join(", ") : "—"}
                    </td>
                    <td>{org.region_tag || "—"}</td>
                    <td className="tabular">{org.budget_share_ratio}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      {org.module_summary ? (
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                          <span className="tabular" style={{ fontWeight: 700, color: "#0F172A" }}>
                            {org.module_summary.enabled_count}/{org.module_summary.total_count}
                          </span>
                          <span className="va-pill va-pill-slate" style={{ fontSize: 10.5 }}>
                            {org.module_summary.active_preset_label || "自定义"}
                          </span>
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>
                      <span className={`va-pill ${stMeta.pill}`} style={{ fontSize: 11 }}>
                        {stMeta.label}
                      </span>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        {org.status === "active" && (
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            onClick={() => void handleSwitchView(org.org_code)}
                            disabled={activeOrgId === org.org_code}
                          >
                            <ExternalLink size={11} /> {activeOrgId === org.org_code ? "当前视角" : "切换视角"}
                          </button>
                        )}
                        {isPrimaryUser && (
                          <PermGuard perm="iam:org:edit">
                            <button
                              type="button"
                              className="va-btn va-btn-sm"
                              onClick={() => setConfigOrg(org)}
                            >
                              <SlidersHorizontal size={11} /> 功能配置
                            </button>
                            <button type="button" className="va-btn va-btn-sm" onClick={() => openEdit(org)}>
                              <Pencil size={11} /> 编辑
                            </button>
                            <button
                              type="button"
                              className="va-btn va-btn-sm"
                              style={{ color: org.status === "active" ? "#DC2626" : "#059669" }}
                              onClick={() => void toggleStatus(org)}
                            >
                              <Power size={11} /> {org.status === "active" ? "停用" : "启用"}
                            </button>
                            <button
                              type="button"
                              className="va-btn va-btn-sm"
                              style={{ color: "#B91C1C" }}
                              onClick={() => void handleDeleteOrg(org)}
                            >
                              <Trash2 size={11} /> 删除
                            </button>
                          </PermGuard>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {memberOrgs.length === 0 && (
                <tr>
                  <td colSpan={10} style={{ padding: 36, textAlign: "center", color: "#64748B" }}>
                    暂未接入成员分院。点击右上角「新增成员医院」即可一键完成机构注册、科室/角色初始化与模块预设配置。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {drawerOpen && (
        <div className="iam-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <div className="iam-drawer" style={{ width: 520 }} onClick={(e) => e.stopPropagation()}>
            <div className="iam-drawer-head">
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                  {editing ? `编辑机构 · ${editing.short_name}` : "新增医共体成员医院（接入向导）"}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  {editing
                    ? "更新医院等级、医保定点编码及 HIS 路由别名"
                    : "注册成员分院，并可一键初始化默认科室树、基础角色与模块交付预设"}
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setDrawerOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <form id="iam-org-form" onSubmit={(e) => void handleSubmit(e)} className="iam-drawer-body">
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">机构编码 (org_code) *</label>
                  <input
                    className="iam-input iam-mono"
                    required
                    disabled={Boolean(editing)}
                    placeholder="如 HOSP_EAST 或 TH_CHENG"
                    value={form.org_code}
                    onChange={(e) => setForm({ ...form, org_code: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">医院简称</label>
                  <input
                    className="iam-input"
                    placeholder="如 城东分院"
                    value={form.short_name}
                    onChange={(e) => setForm({ ...form, short_name: e.target.value })}
                  />
                </div>
              </div>

              <div className="iam-field">
                <label className="iam-field-label">机构全称 *</label>
                <input
                  className="iam-input"
                  required
                  placeholder="如 XX县人民医院城东分院"
                  value={form.org_name}
                  onChange={(e) => setForm({ ...form, org_name: e.target.value })}
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">医院等级</label>
                  <select
                    className="iam-input"
                    value={form.org_level}
                    onChange={(e) => setForm({ ...form, org_level: e.target.value })}
                  >
                    {Object.entries(ORG_LEVEL_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">机构类别</label>
                  <select
                    className="iam-input"
                    value={form.org_category}
                    onChange={(e) => setForm({ ...form, org_category: e.target.value })}
                  >
                    {Object.entries(ORG_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">国家医保定点编码 (FixmedinsCode)</label>
                  <input
                    className="iam-input iam-mono"
                    placeholder="如 H21030000123"
                    value={form.fixmedins_code}
                    onChange={(e) => setForm({ ...form, fixmedins_code: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">片区标签</label>
                  <input
                    className="iam-input"
                    placeholder="如 城关片区"
                    value={form.region_tag}
                    onChange={(e) => setForm({ ...form, region_tag: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "2fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">老 HIS 报文 OrgCode 别名（逗号分隔）</label>
                  <input
                    className="iam-input iam-mono"
                    placeholder="如 1002, EAST_HIS"
                    value={form.his_org_codes_text}
                    onChange={(e) => setForm({ ...form, his_org_codes_text: e.target.value })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">预算占比 (0~1)</label>
                  <input
                    className="iam-input tabular"
                    placeholder="0.1500"
                    value={form.budget_share_ratio}
                    onChange={(e) => setForm({ ...form, budget_share_ratio: e.target.value })}
                  />
                </div>
              </div>

              {!editing && (
                <div
                  style={{
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    padding: 12,
                    background: "#F8FAFC",
                    display: "flex",
                    flexDirection: "column",
                    gap: 10
                  }}
                >
                  <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={form.onboard_defaults}
                      onChange={(e) => setForm({ ...form, onboard_defaults: e.target.checked })}
                    />
                    一键初始化分院科室、岗位、基础角色与模块交付预设
                  </label>
                  {form.onboard_defaults && (
                    <>
                      <div className="iam-field">
                        <label className="iam-field-label">默认模块预设</label>
                        <select
                          className="iam-input"
                          value={form.module_preset}
                          onChange={(e) => setForm({ ...form, module_preset: e.target.value })}
                        >
                          <option value="pure_rule">基层轻享版（推荐乡镇卫生院/社区中心）</option>
                          <option value="standard">院级标准版（推荐二级成员分院）</option>
                          <option value="full_ai">智算进阶版（推荐启用 AI 的重点分院）</option>
                          <option value="full_legacy">总院全景版（全模块一体化启用）</option>
                        </select>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <div className="iam-field">
                          <label className="iam-field-label">可选：分院管理员账号</label>
                          <input
                            className="iam-input"
                            placeholder="留空则默认 admin"
                            value={form.init_admin_username}
                            onChange={(e) => setForm({ ...form, init_admin_username: e.target.value })}
                          />
                        </div>
                        <div className="iam-field">
                          <label className="iam-field-label">初始密码（≥8位）</label>
                          <input
                            type="password"
                            className="iam-input"
                            placeholder="如 Branch@2026"
                            value={form.init_admin_password}
                            onChange={(e) => setForm({ ...form, init_admin_password: e.target.value })}
                          />
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}
            </form>
            <div className="iam-drawer-foot">
              <button type="button" className="va-btn" onClick={() => setDrawerOpen(false)}>
                取消
              </button>
              <button type="submit" form="iam-org-form" className="va-btn va-btn-accent">
                {editing ? "保存修改" : "创建并初始化"}
              </button>
            </div>
          </div>
        </div>
      )}

      {configOrg && (
        <OrgModulesDrawer
          org={configOrg}
          onClose={() => setConfigOrg(null)}
          onChanged={() => {
            void loadOrgs();
            onStatsDirty?.();
          }}
        />
      )}
    </div>
  );
};
