import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Database,
  Layers,
  Lock,
  Network,
  Plug,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Users,
  Wallet
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { ModuleSummaryApi, useModules } from "../../shell/ModuleContext";
import { BUSINESS_MODULE_IDS, BusinessModuleId, MODULE_DEFS, NavTarget } from "../../shell/moduleRegistry";

interface LiveRoleItem {
  id: number;
  role_code: string;
  role_name: string;
  data_scope: number;
  user_count: number;
  menu_count: number;
}

interface LiveMenuFlatItem {
  id: number;
  menu_type: string;
  module_id: string | null;
}

const FALLBACK_DOMAIN: Record<BusinessModuleId, { domain: "biz" | "knowledge" | "infra"; label: string; badge: string }> = {
  risk_dashboard: { domain: "biz", label: "业务运营域", badge: "强依赖智审" },
  audit: { domain: "biz", label: "业务运营域", badge: "核心闭环" },
  rules: { domain: "knowledge", label: "规则与知识域", badge: "核心基础" },
  wiki: { domain: "knowledge", label: "规则与知识域", badge: "注入 3 个插槽" },
  catalog: { domain: "knowledge", label: "规则与知识域", badge: "独立可选" },
  data_hub: { domain: "infra", label: "IT 与智算底座域", badge: "IT 专属" },
  api_center: { domain: "infra", label: "IT 与智算底座域", badge: "统一网关" },
  iam: { domain: "infra", label: "IT 与智算底座域", badge: "权限安全" },
  ai_hub: { domain: "infra", label: "IT 与智算底座域", badge: "全站总开关" },
  drg: { domain: "biz", label: "业务运营域", badge: "按需可选" },
  insur: { domain: "biz", label: "业务运营域", badge: "按需可选" }
};

const ICONS: Record<BusinessModuleId, React.ReactNode> = {
  risk_dashboard: <BarChart3 size={20} />,
  audit: <ShieldCheck size={20} />,
  rules: <SlidersHorizontal size={20} />,
  wiki: <BookOpen size={20} />,
  catalog: <Tag size={20} />,
  data_hub: <Database size={20} />,
  api_center: <Network size={20} />,
  iam: <Users size={20} />,
  ai_hub: <Sparkles size={20} />,
  drg: <Layers size={20} />,
  insur: <Wallet size={20} />
};

export const ModuleHubModule: React.FC<{
  subTab: string;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const { overview, enabled } = useModules();
  const { hasPerm, homeOrgId, accessibleOrgs } = useAuth();
  const canViewRoles = hasPerm("iam:role:view");
  const homeObj = accessibleOrgs.find((o) => o.org_code === homeOrgId);
  const isPrimaryUser = homeObj ? homeObj.org_role === "primary" : homeOrgId === "DEFAULT";
  const isPrimaryAdmin = isPrimaryUser && hasPerm("iam:org:edit");

  const [iamRoles, setIamRoles] = useState<LiveRoleItem[]>([]);
  const [iamMenus, setIamMenus] = useState<LiveMenuFlatItem[]>([]);
  const [roleSelId, setRoleSelId] = useState<number | null>(null);
  const [roleMenuIds, setRoleMenuIds] = useState<Set<number>>(new Set());
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesErr, setRolesErr] = useState("");

  useEffect(() => {
    if (subTab !== "roles" || !canViewRoles) return;
    let active = true;
    setRolesLoading(true);
    setRolesErr("");
    void Promise.all([
      apiFetch<{ items: LiveRoleItem[] }>("/api/v1/iam/roles"),
      apiFetch<{ items: LiveMenuFlatItem[] }>("/api/v1/iam/menus/tree")
    ])
      .then(([rRes, mRes]) => {
        if (!active) return;
        const rList = rRes.items || [];
        setIamRoles(rList);
        setIamMenus(mRes.items || []);
        setRoleSelId((prev) =>
          prev && rList.some((r) => r.id === prev) ? prev : rList[0]?.id ?? null
        );
      })
      .catch((e) => {
        if (!active) return;
        setRolesErr(e instanceof Error ? e.message : "加载角色授权数据失败");
      })
      .finally(() => {
        if (active) setRolesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [subTab, canViewRoles]);

  useEffect(() => {
    if (subTab !== "roles" || !canViewRoles || roleSelId === null) return;
    let active = true;
    void apiFetch<{ menu_ids: number[] }>(`/api/v1/iam/roles/${roleSelId}/menus`)
      .then((res) => {
        if (active) setRoleMenuIds(new Set(res.menu_ids || []));
      })
      .catch(() => {
        if (active) setRoleMenuIds(new Set());
      });
    return () => {
      active = false;
    };
  }, [subTab, canViewRoles, roleSelId]);

  const modules: ModuleSummaryApi[] =
    overview?.modules && overview.modules.length > 0
      ? overview.modules
      : BUSINESS_MODULE_IDS.map((id) => {
          const d = MODULE_DEFS[id];
          const fb = FALLBACK_DOMAIN[id];
          return {
            module_id: id,
            name: d.name,
            short_desc: d.shortDesc,
            domain: fb.domain,
            domain_label: fb.label,
            accent: d.accent,
            soft: d.soft,
            rgb: d.rgb,
            hard_deps: id === "risk_dashboard" ? ["audit"] : [],
            badge: fb.badge,
            default_roles: ["*"],
            api_prefixes: [],
            enabled: enabled[id],
            kpis: [
              { key: "status", label: "运行状态", value: enabled[id] ? "已开启" : "已停用", raw: "" },
              { key: "sync", label: "实时指标", value: "待连接后端", raw: "" }
            ],
            active_slot_count: 0,
            active_slots: []
          };
        });

  const enabledModules = modules.filter((m) => m.enabled);
  const byDomain = (d: "biz" | "knowledge" | "infra") =>
    enabledModules.filter((m) => {
      if (m.domain !== d) return false;
      const pc = MODULE_DEFS[m.module_id]?.permCode;
      return !pc || hasPerm(pc);
    });

  const renderCard = (m: ModuleSummaryApi) => (
    <div
      key={m.module_id}
      className="va-mod-card"
      style={
        {
          "--mc": m.accent,
          "--mc-soft": m.soft,
          cursor: "pointer"
        } as React.CSSProperties
      }
      onClick={() => onNavigate({ tab: m.module_id, subTab: MODULE_DEFS[m.module_id].defaultSubTab })}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <div className="va-mc-icon">{ICONS[m.module_id]}</div>
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontSize: 15.5,
                fontWeight: 700,
                color: "#0F172A",
                display: "flex",
                alignItems: "center",
                gap: 7,
                flexWrap: "wrap"
              }}
            >
              <span>{m.name}</span>
              <span
                className="pill"
                style={{
                  background: m.soft,
                  color: m.accent,
                  border: `1px solid ${m.accent}33`,
                  fontSize: 10.5,
                  padding: "1px 7px"
                }}
              >
                {m.badge}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 3 }}>{m.short_desc}</div>
          </div>
        </div>
      </div>

      <div className="va-mc-kpis">
        {(m.kpis || []).slice(0, 2).map((k) => (
          <div key={k.key}>
            <div
              className="tabular"
              style={{
                fontSize: 19,
                fontWeight: 800,
                color: k.value === "READY" ? "#059669" : "#0F172A",
                letterSpacing: "-0.3px"
              }}
            >
              {k.value}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>{k.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
        <span
          style={{
            color: m.accent,
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: 4
          }}
        >
          进入工作区
          <ArrowRight size={13} />
        </span>
        <span style={{ color: "#64748B" }}>
          {m.active_slot_count > 0 ? `已注入 ${m.active_slot_count} 插槽` : "独立运行"}
        </span>
      </div>
    </div>
  );

  if (subTab === "topology") {
    const slots = overview?.extension_slots || [];
    const activeSlots = slots.filter((s) => enabled[s.host_module] && enabled[s.provider_module]);
    return (
      <div className="va-hub">
        <div className="va-hub-hero">
          <div>
            <div style={{ fontSize: 19, fontWeight: 800 }}>当前生效的跨模块扩展插槽</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 3 }}>
              仅展示当前医院已开通模块之间生效的协作插槽；未开通的模块及关联插槽自动隐藏，零干扰运行。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="pill pill-green">当前生效 {activeSlots.length} 项</span>
            {isPrimaryAdmin && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate({ tab: "iam", subTab: "orgs" })}
              >
                <Settings2 size={13} /> 配置各院功能
              </button>
            )}
          </div>
        </div>

        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          {activeSlots.length === 0 ? (
            <div style={{ padding: 40, textAlign: "center", color: "#64748B", fontSize: 13 }}>
              当前医院已开通模块之间暂无跨模块扩展插槽。
            </div>
          ) : (
            <table className="clean" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left" }}>
                  <th style={{ padding: "11px 16px" }}>插槽 ID</th>
                  <th style={{ padding: "11px 16px" }}>能力说明</th>
                  <th style={{ padding: "11px 16px" }}>宿主模块</th>
                  <th style={{ padding: "11px 16px" }}>提供方模块</th>
                  <th style={{ padding: "11px 16px", textAlign: "right" }}>状态</th>
                </tr>
              </thead>
              <tbody>
                {activeSlots.map((s) => {
                  const hDef = MODULE_DEFS[s.host_module];
                  const pDef = MODULE_DEFS[s.provider_module];
                  return (
                    <tr key={s.slot_id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "10px 16px", fontFamily: "ui-monospace, monospace", fontSize: 12 }}>
                        {s.slot_id}
                      </td>
                      <td style={{ padding: "10px 16px", fontWeight: 600 }}>{s.label}</td>
                      <td style={{ padding: "10px 16px" }}>
                        <span
                          className="pill"
                          style={{ background: hDef.soft, color: hDef.accent, border: `1px solid ${hDef.accent}33` }}
                        >
                          {hDef.name}
                        </span>
                      </td>
                      <td style={{ padding: "10px 16px" }}>
                        <span
                          className="pill"
                          style={{ background: pDef.soft, color: pDef.accent, border: `1px solid ${pDef.accent}33` }}
                        >
                          {pDef.name}
                        </span>
                      </td>
                      <td style={{ padding: "10px 16px", textAlign: "right" }}>
                        <span className="pill pill-green">已挂载</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  if (subTab === "roles") {
    const curRole = iamRoles.find((r) => r.id === roleSelId) || iamRoles[0] || null;
    const isSuperRole = curRole?.role_code === "sys_admin" || curRole?.role_code === "super_admin";
    const authorizedMods = new Set<string>();
    if (isSuperRole) {
      for (const m of enabledModules) authorizedMods.add(m.module_id);
    } else {
      for (const mn of iamMenus) {
        if (mn.module_id && roleMenuIds.has(mn.id)) {
          authorizedMods.add(mn.module_id);
        }
      }
    }
    const visibleCount = enabledModules.filter((m) => authorizedMods.has(m.module_id)).length;
    return (
      <div className="va-hub">
        <div className="va-hub-hero">
          <div>
            <div style={{ fontSize: 19, fontWeight: 800 }}>角色 × 已开通模块可见性预览</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 3 }}>
              基于当前医院已开通的功能范围，实时读取 IAM 真实角色与菜单授权矩阵。
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {canViewRoles &&
              iamRoles.map((rv) => (
                <button
                  key={rv.id}
                  type="button"
                  className={`btn btn-sm ${curRole?.id === rv.id ? "btn-primary" : ""}`}
                  onClick={() => setRoleSelId(rv.id)}
                  title={`${rv.role_code} · ${rv.user_count} 人`}
                >
                  {rv.role_name}
                </button>
              ))}
            {hasPerm("iam:role:view") && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate({ tab: "iam", subTab: "roles" })}
              >
                前往配置授权 <ArrowRight size={12} />
              </button>
            )}
          </div>
        </div>

        {!canViewRoles ? (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
            当前账号缺少 <code>iam:role:view</code> 权限，无法预览角色菜单矩阵。
          </div>
        ) : rolesErr ? (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "#B91C1C", fontSize: 13 }}>
            {rolesErr}
          </div>
        ) : rolesLoading && iamRoles.length === 0 ? (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
            正在加载真实角色与授权数据...
          </div>
        ) : !curRole ? (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
            暂无角色数据，请先在「权限与组织中心」初始化角色。
          </div>
        ) : enabledModules.length === 0 ? (
          <div className="card" style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
            当前医院暂未开通任何功能模块。
          </div>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: "#475569" }}>
              <span className="pill pill-blue">{curRole.role_name}</span>
              <span style={{ fontFamily: "ui-monospace, monospace", color: "#64748B" }}>{curRole.role_code}</span>
              <span className="pill pill-green">
                可见模块 {visibleCount} / {enabledModules.length}
              </span>
              <span className="pill pill-gray">绑定用户 {curRole.user_count} 人</span>
              <span className="pill pill-gray">已授权节点 {isSuperRole ? "全部(内置)" : roleMenuIds.size}</span>
            </div>

            <div className="va-hub-grid-3">
              {enabledModules.map((m) => {
                const visible = authorizedMods.has(m.module_id);
                return (
                  <div
                    key={m.module_id}
                    className={`va-mod-card ${visible ? "" : "off"}`}
                    style={{ "--mc": m.accent, "--mc-soft": m.soft } as React.CSSProperties}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <div className="va-mc-icon">{ICONS[m.module_id]}</div>
                        <div>
                          <div style={{ fontWeight: 700, fontSize: 14.5 }}>{m.name}</div>
                          <div style={{ fontSize: 11.5, color: "#64748B" }}>{m.domain_label}</div>
                        </div>
                      </div>
                      <span className={`pill ${visible ? "pill-green" : "pill-gray"}`}>
                        {visible ? "已授权可见" : "未授权"}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
    );
  }

  const aiModeLabel =
    overview?.effective_ai_mode === "online"
      ? "AI 模式：公网增强"
      : overview?.effective_ai_mode === "local_intranet"
      ? "AI 模式：内网增强"
      : "AI 模式：纯规则独立";

  const bizCards = byDomain("biz");
  const knowledgeCards = byDomain("knowledge");
  const infraCards = byDomain("infra");
  const totalVisibleEnabled = bizCards.length + knowledgeCards.length + infraCards.length;

  return (
    <div className="va-hub">
      {/* Hero Control Strip */}
      <div className="va-hub-hero">
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 800, letterSpacing: "-0.3px", color: "#0F172A" }}>
              模块管理中心
            </div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 2 }}>
              当前医院已开通功能工作区 · 按院区独立配置 · 跨模块插槽自动协同
            </div>
          </div>
          <div style={{ height: 28, width: 1, background: "#E6EAF2" }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span className="pill pill-green">
              <span className="va-dot-green" />
              已开通 {totalVisibleEnabled} 项功能
            </span>
            <span className={`pill ${overview?.effective_ai_mode === "disabled" ? "pill-gray" : "pill-amber"}`}>
              {aiModeLabel}
            </span>
            <span
              className="pill"
              style={{
                background: (overview?.deid_enforced ?? true) ? "#0F172A" : "#FEF3C7",
                color: (overview?.deid_enforced ?? true) ? "#FFFFFF" : "#92400E"
              }}
            >
              <Lock size={11} /> {(overview?.deid_enforced ?? true) ? "PII 脱敏锁 · 已开启" : "PII 脱敏锁 · 内网未开"}
            </span>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="va-dep-strip">
            <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>运行依赖链</span>
            <span className="pill pill-gray" style={{ fontSize: 11, padding: "2px 8px" }}>数据枢纽</span>
            <span style={{ color: "#94A3B8" }}>→</span>
            <span className="pill pill-purple" style={{ fontSize: 11, padding: "2px 8px" }}>贯标 · 规则 · Wiki</span>
            <span style={{ color: "#94A3B8" }}>→</span>
            <span className="pill pill-blue" style={{ fontSize: 11, padding: "2px 8px" }}>合规智审</span>
            <span style={{ color: "#94A3B8" }}>→</span>
            <span className="pill" style={{ fontSize: 11, padding: "2px 8px", background: "#F0F9FF", color: "#0369A1" }}>
              态势飞检
            </span>
            {enabled.ai_hub && (
              <>
                <span style={{ width: 1, height: 14, background: "#CBD5E1" }} />
                <span className="pill pill-amber" style={{ fontSize: 11, padding: "2px 8px" }}>
                  <Plug size={10} /> AI 全站插槽
                </span>
              </>
            )}
          </div>
          {isPrimaryAdmin && (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onNavigate({ tab: "iam", subTab: "orgs" })}
              title="前往权限与组织中心，按医院单独配置已开通功能"
            >
              <Settings2 size={13} /> 配置各院功能
            </button>
          )}
        </div>
      </div>

      {totalVisibleEnabled === 0 && (
        <div className="card" style={{ padding: 48, textAlign: "center", color: "#64748B", fontSize: 13.5 }}>
          当前医院暂未开通可访问的功能模块，请联系牵头总院管理员在「权限与组织中心 → 医共体医院」中进行配置。
        </div>
      )}

      {/* Domain 1: Business Operations */}
      {bizCards.length > 0 && (
        <section>
          <div className="va-domain-label" style={{ "--d-color": "#2563EB" } as React.CSSProperties}>
            业务运营域 <span style={{ fontWeight: 500, color: "#94A3B8" }}>· 面向院领导、医保办与临床医生</span>
          </div>
          <div className="va-hub-grid-2">{bizCards.map(renderCard)}</div>
        </section>
      )}

      {/* Domain 2: Rules & Knowledge */}
      {knowledgeCards.length > 0 && (
        <section>
          <div className="va-domain-label" style={{ "--d-color": "#4F46E5" } as React.CSSProperties}>
            规则与知识域 <span style={{ fontWeight: 500, color: "#94A3B8" }}>· 面向规则师、药师与物价编码员</span>
          </div>
          <div className="va-hub-grid-3">{knowledgeCards.map(renderCard)}</div>
        </section>
      )}

      {/* Domain 3: IT & AI Infra */}
      {infraCards.length > 0 && (
        <section>
          <div className="va-domain-label" style={{ "--d-color": "#475569" } as React.CSSProperties}>
            IT 与智算底座域 <span style={{ fontWeight: 500, color: "#94A3B8" }}>· 面向信息科运维与系统安全管理员</span>
          </div>
          <div className="va-hub-grid-2">{infraCards.map(renderCard)}</div>
        </section>
      )}
    </div>
  );
};

export default ModuleHubModule;
