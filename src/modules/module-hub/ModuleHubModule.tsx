import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  Database,
  Lock,
  Network,
  Plug,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Users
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
  ai_hub: { domain: "infra", label: "IT 与智算底座域", badge: "全站总开关" }
};

const FALLBACK_PRESETS = [
  { preset_code: "pure_rule", label: "极简纯规则版", description: "100% 确定性引擎独立闭环" },
  { preset_code: "standard", label: "标准合规版", description: "含 Wiki 与数据枢纽，暂不开 AI" },
  { preset_code: "full_ai", label: "全能智算版", description: "全部 9 大模块开启" }
];

const ICONS: Record<BusinessModuleId, React.ReactNode> = {
  risk_dashboard: <BarChart3 size={20} />,
  audit: <ShieldCheck size={20} />,
  rules: <SlidersHorizontal size={20} />,
  wiki: <BookOpen size={20} />,
  catalog: <Tag size={20} />,
  data_hub: <Database size={20} />,
  api_center: <Network size={20} />,
  iam: <Users size={20} />,
  ai_hub: <Sparkles size={20} />
};

export const ModuleHubModule: React.FC<{
  subTab: string;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const { overview, enabled, toggleModule, applyPreset } = useModules();
  const { hasPerm } = useAuth();
  const canToggle = hasPerm("hub:module:toggle");
  const canPreset = hasPerm("hub:preset:apply");
  const canViewRoles = hasPerm("iam:role:view");
  const [busyId, setBusyId] = useState<string>("");
  const [iamRoles, setIamRoles] = useState<LiveRoleItem[]>([]);
  const [iamMenus, setIamMenus] = useState<LiveMenuFlatItem[]>([]);
  const [roleSelId, setRoleSelId] = useState<number | null>(null);
  const [roleMenuIds, setRoleMenuIds] = useState<Set<number>>(new Set());
  const [rolesLoading, setRolesLoading] = useState(false);
  const [rolesErr, setRolesErr] = useState("");
  const [conflict, setConflict] = useState<{
    moduleId: BusinessModuleId;
    targetEnabled: boolean;
    message: string;
  } | null>(null);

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
  const byDomain = (d: "biz" | "knowledge" | "infra") =>
    modules.filter((m) => {
      if (m.domain !== d) return false;
      const pc = MODULE_DEFS[m.module_id]?.permCode;
      return !pc || hasPerm(pc);
    });

  const handleToggle = async (m: ModuleSummaryApi, e: React.MouseEvent) => {
    e.stopPropagation();
    const target = !m.enabled;
    setBusyId(m.module_id);
    try {
      const res = await toggleModule(m.module_id, target, false);
      if (res.conflict) {
        setConflict({
          moduleId: m.module_id,
          targetEnabled: target,
          message: res.conflict.message
        });
      }
    } finally {
      setBusyId("");
    }
  };

  const confirmCascade = async () => {
    if (!conflict) return;
    setBusyId(conflict.moduleId);
    try {
      await toggleModule(conflict.moduleId, conflict.targetEnabled, true);
    } finally {
      setBusyId("");
      setConflict(null);
    }
  };

  const renderCard = (m: ModuleSummaryApi) => (
    <div
      key={m.module_id}
      className={`va-mod-card ${m.enabled ? "" : "off"}`}
      style={
        {
          "--mc": m.accent,
          "--mc-soft": m.soft,
          cursor: m.enabled ? "pointer" : "default"
        } as React.CSSProperties
      }
      onClick={() => {
        if (m.enabled) onNavigate({ tab: m.module_id, subTab: MODULE_DEFS[m.module_id].defaultSubTab });
      }}
    >
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", gap: 12, alignItems: "center", minWidth: 0 }}>
          <div className="va-mc-icon">{ICONS[m.module_id]}</div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 15.5, fontWeight: 700, color: "#0F172A", display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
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
        {canToggle && (
          <button
            type="button"
            className={`va-toggle ${m.enabled ? "on" : ""}`}
            style={{ "--t-color": m.accent } as React.CSSProperties}
            disabled={busyId === m.module_id}
            onClick={(e) => void handleToggle(m, e)}
            aria-label={`切换${m.name}启停状态`}
            title={m.enabled ? "点击停用此模块" : "点击开启此模块"}
          />
        )}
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
              {m.enabled ? k.value : "—"}
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>{k.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
        <span
          style={{
            color: m.enabled ? m.accent : "#94A3B8",
            fontWeight: 700,
            display: "inline-flex",
            alignItems: "center",
            gap: 4
          }}
        >
          {m.enabled ? "进入工作区" : "已停用（点击开关恢复）"}
          {m.enabled && <ArrowRight size={13} />}
        </span>
        <span style={{ color: "#64748B" }}>
          {m.enabled ? (m.active_slot_count > 0 ? `已注入 ${m.active_slot_count} 插槽` : "独立运行") : "数据已保留"}
        </span>
      </div>
    </div>
  );

  if (subTab === "topology") {
    const slots = overview?.extension_slots || [];
    return (
      <div className="va-hub">
        <div className="va-hub-hero">
          <div>
            <div style={{ fontSize: 19, fontWeight: 800 }}>跨模块依赖拓扑与 11 项扩展插槽</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 3 }}>
              提供方模块关闭时，挂载于宿主模块的虚线插槽立即卸载，零灰按钮、零 404、零报错。
            </div>
          </div>
          <span className="pill pill-green">已挂载 {slots.filter((s) => enabled[s.host_module] && enabled[s.provider_module]).length} / {slots.length}</span>
        </div>

        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table className="clean" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left" }}>
                <th style={{ padding: "11px 16px" }}>插槽 ID</th>
                <th style={{ padding: "11px 16px" }}>能力说明</th>
                <th style={{ padding: "11px 16px" }}>宿主模块</th>
                <th style={{ padding: "11px 16px" }}>提供方模块</th>
                <th style={{ padding: "11px 16px", textAlign: "right" }}>当前状态</th>
              </tr>
            </thead>
            <tbody>
              {slots.map((s) => {
                const active = enabled[s.host_module] && enabled[s.provider_module];
                const hDef = MODULE_DEFS[s.host_module];
                const pDef = MODULE_DEFS[s.provider_module];
                return (
                  <tr key={s.slot_id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "10px 16px", fontFamily: "ui-monospace, monospace", fontSize: 12 }}>{s.slot_id}</td>
                    <td style={{ padding: "10px 16px", fontWeight: 600 }}>{s.label}</td>
                    <td style={{ padding: "10px 16px" }}>
                      <span className="pill" style={{ background: hDef.soft, color: hDef.accent, border: `1px solid ${hDef.accent}33` }}>{hDef.name}</span>
                    </td>
                    <td style={{ padding: "10px 16px" }}>
                      <span className="pill" style={{ background: pDef.soft, color: pDef.accent, border: `1px solid ${pDef.accent}33` }}>{pDef.name}</span>
                    </td>
                    <td style={{ padding: "10px 16px", textAlign: "right" }}>
                      <span className={`pill ${active ? "pill-green" : "pill-gray"}`}>
                        {active ? "已挂载" : "已卸载"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (subTab === "roles") {
    const curRole = iamRoles.find((r) => r.id === roleSelId) || iamRoles[0] || null;
    const isSuperRole = curRole?.role_code === "sys_admin" || curRole?.role_code === "super_admin";
    const authorizedMods = new Set<string>();
    if (isSuperRole) {
      for (const m of modules) authorizedMods.add(m.module_id);
    } else {
      for (const mn of iamMenus) {
        if (mn.module_id && roleMenuIds.has(mn.id)) {
          authorizedMods.add(mn.module_id);
        }
      }
    }
    const visibleCount = modules.filter((m) => authorizedMods.has(m.module_id) && m.enabled).length;
    return (
      <div className="va-hub">
        <div className="va-hub-hero">
          <div>
            <div style={{ fontSize: 19, fontWeight: 800 }}>角色 × 模块可见性预览</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 3 }}>
              实时读取 IAM 真实角色与菜单授权数据（与模块启停状态取交集），变更即时同步。
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {canViewRoles && iamRoles.map((rv) => (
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
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12.5, color: "#475569" }}>
              <span className="pill pill-blue">{curRole.role_name}</span>
              <span style={{ fontFamily: "ui-monospace, monospace", color: "#64748B" }}>{curRole.role_code}</span>
              <span className="pill pill-green">可见模块 {visibleCount} / {modules.length}</span>
              <span className="pill pill-gray">绑定用户 {curRole.user_count} 人</span>
              <span className="pill pill-gray">已授权节点 {isSuperRole ? "全部(内置)" : roleMenuIds.size}</span>
            </div>

            <div className="va-hub-grid-3">
              {modules.map((m) => {
                const hasAuth = authorizedMods.has(m.module_id);
                const visible = hasAuth && m.enabled;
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
                        {!m.enabled ? "模块已停用" : visible ? "已授权可见" : "未授权"}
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
              按业务边界独立启停 · 跨模块插槽自动降级 · 零干扰运行
            </div>
          </div>
          <div style={{ height: 28, width: 1, background: "#E6EAF2" }} />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <span className="pill pill-green">
              <span className="va-dot-green" />
              已开启 {overview?.enabled_count ?? 9} / {overview?.total_count ?? 9}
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

        <div className="va-dep-strip">
          <span style={{ fontSize: 11, fontWeight: 700, color: "#64748B" }}>运行依赖链</span>
          <span className="pill pill-gray" style={{ fontSize: 11, padding: "2px 8px" }}>数据枢纽</span>
          <span style={{ color: "#94A3B8" }}>→</span>
          <span className="pill pill-purple" style={{ fontSize: 11, padding: "2px 8px" }}>贯标 · 规则 · Wiki</span>
          <span style={{ color: "#94A3B8" }}>→</span>
          <span className="pill pill-blue" style={{ fontSize: 11, padding: "2px 8px" }}>合规智审</span>
          <span style={{ color: "#94A3B8" }}>→</span>
          <span className="pill" style={{ fontSize: 11, padding: "2px 8px", background: "#F0F9FF", color: "#0369A1" }}>态势飞检</span>
          <span style={{ width: 1, height: 14, background: "#CBD5E1" }} />
          <span className="pill pill-amber" style={{ fontSize: 11, padding: "2px 8px" }}>
            <Plug size={10} /> AI 全站插槽
          </span>
        </div>
      </div>

      {/* Presets Strip */}
      {canPreset && (
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
          <div style={{ fontSize: 12.5, color: "#64748B" }}>快速切换医院交付预设：</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {((overview?.presets && overview.presets.length > 0) ? overview.presets : FALLBACK_PRESETS).map((p) => {
              const active = overview?.active_preset === p.preset_code;
              return (
                <button
                  key={p.preset_code}
                  type="button"
                  className={`btn btn-sm ${active ? "btn-primary" : ""}`}
                  onClick={() => void applyPreset(p.preset_code)}
                  title={p.description}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Domain 1: Business Operations */}
      <section>
        <div className="va-domain-label" style={{ "--d-color": "#2563EB" } as React.CSSProperties}>
          业务运营域 <span style={{ fontWeight: 500, color: "#94A3B8" }}>· 面向院领导、医保办与临床医生</span>
        </div>
        <div className="va-hub-grid-2">{byDomain("biz").map(renderCard)}</div>
      </section>

      {/* Domain 2: Rules & Knowledge */}
      <section>
        <div className="va-domain-label" style={{ "--d-color": "#4F46E5" } as React.CSSProperties}>
          规则与知识域 <span style={{ fontWeight: 500, color: "#94A3B8" }}>· 面向规则师、药师与物价编码员</span>
        </div>
        <div className="va-hub-grid-3">{byDomain("knowledge").map(renderCard)}</div>
      </section>

      {/* Domain 3: IT & AI Infra (2x2 grid for 4 cards) */}
      {byDomain("infra").length > 0 && (
        <section>
          <div className="va-domain-label" style={{ "--d-color": "#475569" } as React.CSSProperties}>
            IT 与智算底座域 <span style={{ fontWeight: 500, color: "#94A3B8" }}>· 面向信息科运维与系统安全管理员</span>
          </div>
          <div className="va-hub-grid-2">{byDomain("infra").map(renderCard)}</div>
        </section>
      )}

      {/* Cascade Dependency Confirmation Modal */}
      {conflict && (
        <div className="modal-backdrop" onClick={() => setConflict(null)}>
          <div className="modal-box" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>存在强依赖模块</h3>
            <p style={{ margin: "0 0 18px", fontSize: 13, color: "#475569", lineHeight: 1.6 }}>
              {conflict.message}
            </p>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn" onClick={() => setConflict(null)}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => void confirmCascade()}>
                确认级联执行
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ModuleHubModule;
