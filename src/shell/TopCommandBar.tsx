import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ChevronDown,
  Database,
  KeyRound,
  Layers,
  LayoutGrid,
  LogOut,
  Network,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Users,
  Wallet
} from "lucide-react";
import { apiFetch, getHostContext } from "../lib/api";
import { WEB_APP_VERSION, formatVersion, resolveDisplayVersion } from "../lib/version";
import { ChangePasswordModal } from "../views/auth/LoginPage";
import { useAuth } from "./AuthContext";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { useModules } from "./ModuleContext";
import { MODULE_DEFS, ModuleId, ModuleTabDef, NavTarget } from "./moduleRegistry";

const MODULE_ICONS: Record<ModuleId, React.ReactNode> = {
  module_hub: <ShieldCheck size={16} />,
  risk_dashboard: <BarChart3 size={16} />,
  audit: <ShieldCheck size={16} />,
  rules: <SlidersHorizontal size={16} />,
  wiki: <BookOpen size={16} />,
  catalog: <Tag size={16} />,
  data_hub: <Database size={16} />,
  api_center: <Network size={16} />,
  iam: <Users size={16} />,
  ai_hub: <Sparkles size={16} />,
  drg: <Layers size={16} />,
  insur: <Wallet size={16} />,
  federation: <Share2 size={16} />
};

const DATA_SCOPE_SHORT: Record<number, string> = {
  0: "全医共体",
  1: "全院数据",
  2: "自定义科室",
  3: "本科及下级",
  4: "仅本科室",
  5: "仅本人",
  6: "指定成员医院"
};

export const TopCommandBar: React.FC<{
  activeModule: ModuleId;
  activeSubTab: string;
  onNavigate: (target: NavTarget) => void;
  onContextSwitch: () => void;
}> = ({ activeModule, activeSubTab, onNavigate, onContextSwitch }) => {
  const { alerts, isEnabled, refreshAll, federation, isDelegatedSpoke } = useModules();
  const {
    user,
    dataScope,
    authSource,
    logout,
    hasPerm,
    refreshMe,
    homeOrgId,
    activeOrgId,
    isConsortiumAggregate,
    accessibleOrgs,
    canViewAll,
    switchActiveOrg
  } = useAuth();
  const [ctx, setCtx] = useState(() => getHostContext());
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [pingOk, setPingOk] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [orgOpen, setOrgOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);

  const activeOrgObj = accessibleOrgs.find((o) => o.org_code === activeOrgId);
  const activeOrgLabel = isConsortiumAggregate
    ? "医共体总览"
    : activeOrgObj?.short_name || activeOrgObj?.org_name || (activeOrgId === "DEFAULT" ? "牵头总院" : activeOrgId);
  const showOrgSwitcher = accessibleOrgs.length > 1;
  const isCrossOrgViewing = isConsortiumAggregate || (Boolean(activeOrgId) && activeOrgId !== homeOrgId);

  const handleSwitchOrg = async (orgCode: string) => {
    setOrgOpen(false);
    try {
      await switchActiveOrg(orgCode);
      void refreshAll();
      onContextSwitch();
    } catch {
      // handled in AuthContext revert
    }
  };

  const measurePing = useCallback(async () => {
    const t0 = performance.now();
    try {
      await apiFetch("/api/v1/rules/ping");
      setPingMs(Math.max(1, Math.round(performance.now() - t0)));
      setPingOk(true);
    } catch {
      setPingOk(false);
    }
  }, []);

  useEffect(() => {
    void measurePing();
    const timer = window.setInterval(() => void measurePing(), 30000);
    return () => window.clearInterval(timer);
  }, [measurePing]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setCtxOpen(false);
        setBellOpen(false);
        setOrgOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const applyContext = (tenant: string, dept: string, role: string, actorName: string) => {
    localStorage.setItem("vigil_tenant", tenant);
    localStorage.setItem("vigil_dept", dept);
    localStorage.setItem("vigil_actor_role", role);
    localStorage.setItem("vigil_actor_name", actorName);
    setCtx(getHostContext());
    setCtxOpen(false);
    void refreshMe();
    onContextSwitch();
  };

  const def = MODULE_DEFS[activeModule];
  const isHub = activeModule === "module_hub";
  const isFederation = activeModule === "federation";
  const ver = resolveDisplayVersion(federation.app_version);
  const roleLabel =
    federation.role === "hub" ? "牵头总院" : federation.role === "spoke" ? "成员分院" : "单院独立";
  const fedTitle = federation.role === "hub" ? "医共体治理中心" : isDelegatedSpoke ? "托管运行状态" : "总院同步";
  const fedTabs: ModuleTabDef[] =
    federation.role === "spoke"
      ? isDelegatedSpoke
        ? [{ id: "health", label: "托管运行状态" }]
        : [
            { id: "sync", label: "总院同步与版本" },
            { id: "foundations", label: "基础信息适配" },
            { id: "overrides", label: "本院微调与红线审计" }
          ]
      : [
          { id: "cockpit", label: "全局指挥舱" },
          { id: "nodes", label: "成员医院台账" },
          { id: "dispatches", label: "统一资产下发工作台" },
          { id: "delegated", label: "远程代管工作台" },
          { id: "monitor", label: "脱敏监控与审计" },
          { id: "topology", label: "双模式架构" }
        ];
  const visibleTabs = isFederation
    ? fedTabs
    : activeModule === "rules" && isDelegatedSpoke
    ? def.tabs.filter((t) => t.id === "editor").map((t) => ({ ...t, label: "规则只读查看" }))
    : def.tabs.filter(
        (t) =>
          !(isHub && isDelegatedSpoke && t.id === "topology") &&
          (!t.slotProvider || isEnabled(t.slotProvider)) &&
          (!t.permCode || hasPerm(t.permCode))
      );

  return (
    <>
      <header className="va-topbar">
        <div className="va-tb-left">
          <button
            type="button"
            className={`va-hub-btn ${isHub ? "" : "back"}`}
            onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
            title={isHub ? "当前位于模块管理中心" : "返回模块管理中心"}
          >
            {isHub ? <LayoutGrid size={14} /> : <ArrowLeft size={14} />}
            <span>{isHub ? "模块中心" : "返回模块中心"}</span>
          </button>

          <div className="va-tb-divider" />

          <div className="va-mod-brand">
            <div
              className="va-mod-icon"
              style={isHub ? { background: "linear-gradient(135deg, #0F172A, #2563EB)" } : undefined}
            >
              {MODULE_ICONS[activeModule]}
            </div>
            <span className="va-mod-title">{isHub ? "守鉴" : isFederation ? fedTitle : def.name}</span>
            {isHub && <span className="va-mod-en">VigilAgent</span>}
            <span className="va-ver-badge" title={ver.title}>
              {ver.display}
            </span>
          </div>

          <nav className="va-tabs" aria-label={`${def.name} 子导航`}>
            {visibleTabs.map((t) => {
              const isAct = activeSubTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  className={`va-tab ${isAct ? "active" : ""}`}
                  onClick={() => onNavigate({ tab: activeModule, subTab: t.id })}
                >
                  <span>{t.label}</span>
                  {t.slotProvider && <span className="va-slot-dot" title="来自可选扩展模块" />}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="va-tb-right" style={{ position: "relative" }}>
          <button type="button" className="va-search-pill" onClick={() => setSearchOpen(true)}>
            <Search size={13} />
            <span className="va-search-text">搜患者/规则/政策</span>
            <span className="va-kbd">⌘K</span>
          </button>

          <button
            type="button"
            className={`va-ping-pill tabular ${pingOk ? "" : "offline"}`}
            onClick={() => void measurePing()}
            title="确定性规则快通道延迟探测"
          >
            <span
              className="va-dot-green"
              style={pingOk ? undefined : { background: "#DC2626", boxShadow: "0 0 0 3px rgba(220,38,38,.2)" }}
            />
            {pingOk ? `快通道 ${pingMs ?? "--"}ms` : "快通道离线"}
          </button>

          {federation.role !== "standalone" && !isFederation && (
            <button
              type="button"
              className="va-ctx-btn"
              style={{
                background: federation.role === "hub" ? "#EFF6FF" : "#F0FDFA",
                borderColor: federation.role === "hub" ? "#93C5FD" : "#5EEAD4",
                color: federation.role === "hub" ? "#1D4ED8" : "#0F766E"
              }}
              onClick={() =>
                onNavigate({
                  tab: "federation",
                  subTab: federation.role === "hub" ? "cockpit" : isDelegatedSpoke ? "health" : "sync"
                })
              }
              title={federation.role === "hub" ? "进入医共体统一治理中心" : isDelegatedSpoke ? "查看托管运行状态" : "进入总院规则同步与红线审计"}
            >
              <Share2 size={13} />
              <span>{federation.role === "hub" ? "医共体治理" : isDelegatedSpoke ? "托管状态" : "总院同步"}</span>
            </button>
          )}

          {showOrgSwitcher && (
            <button
              type="button"
              className="va-ctx-btn"
              style={{
                background: isConsortiumAggregate ? "#EFF6FF" : isCrossOrgViewing ? "#FFFBEB" : "#F8FAFC",
                borderColor: isConsortiumAggregate ? "#93C5FD" : isCrossOrgViewing ? "#FCD34D" : "#E2E8F0",
                color: isConsortiumAggregate ? "#1D4ED8" : isCrossOrgViewing ? "#B45309" : "#0F172A"
              }}
              onClick={() => {
                setOrgOpen((v) => !v);
                setCtxOpen(false);
                setBellOpen(false);
              }}
              title="切换医共体成员医院或全局总览视角"
            >
              <Building2 size={13} />
              <span>{activeOrgLabel}</span>
              <ChevronDown size={12} />
            </button>
          )}

          <button
            type="button"
            className="va-ctx-btn"
            onClick={() => {
              setCtxOpen((v) => !v);
              setBellOpen(false);
              setOrgOpen(false);
            }}
          >
            {user?.real_name || ctx.actorName} · {(user?.dept_code || ctx.deptCode) || "全院"}
            <ChevronDown size={12} />
          </button>

          <button
            type="button"
            className="va-icon-btn"
            title="实时告警中心（仅聚合已开启模块）"
            onClick={() => {
              setBellOpen((v) => !v);
              setCtxOpen(false);
              void refreshAll();
            }}
          >
            <Bell size={16} />
            {alerts.length > 0 && <span className="va-bell-badge">{alerts.length}</span>}
          </button>

          {def.hasSettings && def.settingsSubTab && (
            <button
              type="button"
              className={`va-icon-btn ${activeSubTab === def.settingsSubTab ? "active" : ""}`}
              title={`打开【${def.name}】专属设置`}
              onClick={() => onNavigate({ tab: activeModule, subTab: def.settingsSubTab })}
            >
              <Settings size={16} />
            </button>
          )}

          {orgOpen && showOrgSwitcher && (
            <div
              className="card"
              style={{
                position: "absolute",
                top: 44,
                right: 160,
                width: 288,
                zIndex: 65,
                boxShadow: "var(--va-shadow-elev)",
                padding: 10
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#64748B", padding: "2px 6px 8px" }}>
                医共体机构视角切换
              </div>
              {canViewAll && (
                <button
                  type="button"
                  className={`btn btn-sm ${isConsortiumAggregate ? "btn-primary" : ""}`}
                  style={{ width: "100%", justifyContent: "space-between", marginBottom: 6 }}
                  onClick={() => void handleSwitchOrg("ALL")}
                >
                  <span>医共体总览（全部 {accessibleOrgs.length} 家）</span>
                  <span style={{ fontSize: 10.5, opacity: 0.8 }}>只读聚合</span>
                </button>
              )}
              <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 280, overflowY: "auto" }}>
                {accessibleOrgs.map((org) => {
                  const isAct = !isConsortiumAggregate && activeOrgId === org.org_code;
                  return (
                    <button
                      key={org.org_code}
                      type="button"
                      className={`btn btn-sm ${isAct ? "btn-primary" : ""}`}
                      style={{ width: "100%", justifyContent: "space-between", textAlign: "left" }}
                      onClick={() => void handleSwitchOrg(org.org_code)}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {org.short_name || org.org_name}
                      </span>
                      <span style={{ fontSize: 10.5, opacity: 0.85, flexShrink: 0, marginLeft: 6 }}>
                        {org.org_role === "primary" ? "牵头总院" : org.org_level_label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {ctxOpen && (
            <div
              className="card"
              style={{
                position: "absolute",
                top: 44,
                right: 40,
                width: 268,
                zIndex: 60,
                boxShadow: "var(--va-shadow-elev)",
                padding: 14
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                <div style={{ fontWeight: 800, fontSize: 13.5, color: "#0F172A" }}>
                  {user?.real_name || ctx.actorName}
                </div>
                <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                  {DATA_SCOPE_SHORT[dataScope] || "全院数据"}
                </span>
              </div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 8 }}>
                {user?.username || ctx.actorId} · {user?.tenant_org_id === "DEFAULT" ? "中心院区" : (user?.tenant_org_id || ctx.tenantOrgId)}
                {user?.dept_code ? ` · ${user.dept_code}` : ""}
              </div>
              {user?.roles && user.roles.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginBottom: 10 }}>
                  {user.roles.map((r) => (
                    <span key={r} className="pill pill-gray" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                      {r}
                    </span>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 6, borderTop: "1px solid #E2E8F0", paddingTop: 10 }}>
                {authSource === "jwt" && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ justifyContent: "flex-start" }}
                    onClick={() => {
                      setCtxOpen(false);
                      setPwdOpen(true);
                    }}
                  >
                    <KeyRound size={13} /> 修改登录密码
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ justifyContent: "flex-start", color: "#B91C1C" }}
                  onClick={() => {
                    setCtxOpen(false);
                    void logout();
                  }}
                >
                  <LogOut size={13} /> 退出登录
                </button>
              </div>

              {authSource !== "jwt" && (
                <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #E2E8F0" }}>
                  <div style={{ fontWeight: 700, fontSize: 11.5, color: "#64748B", marginBottom: 6 }}>
                    开发联调快捷切换（Header 模式）
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <button type="button" className="btn btn-sm" onClick={() => applyContext("DEFAULT", "CARDIO", "sys_admin", "中心院·系统管理员")}>中心院区 · 系统管理员</button>
                    <button type="button" className="btn btn-sm" onClick={() => applyContext("DEFAULT", "RESP", "insur_auditor", "中心院·审核医生")}>中心院区 · 审核医生</button>
                    <button type="button" className="btn btn-sm" onClick={() => applyContext("DEFAULT", "PHARM", "rule_admin", "中心院·规则药师")}>中心院区 · 规则管理师</button>
                    <button type="button" className="btn btn-sm" onClick={() => applyContext("BRANCH_EAST", "ORTHO", "insur_auditor", "东院区·骨科审核")}>东院区 · 多租户隔离</button>
                  </div>
                </div>
              )}

              <div
                style={{
                  marginTop: 10,
                  paddingTop: 8,
                  borderTop: "1px solid #E2E8F0",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  fontSize: 11,
                  color: "#64748B"
                }}
              >
                <span>系统版本</span>
                <span className="tabular" style={{ fontWeight: 600, color: ver.mismatch ? "#B45309" : "#334155" }} title={ver.title}>
                  {ver.mismatch
                    ? `后端 ${ver.display} · 前端 ${formatVersion(WEB_APP_VERSION)}`
                    : ver.display}{" "}
                  · {roleLabel}
                </span>
              </div>
            </div>
          )}

          {bellOpen && (
            <div
              className="card"
              style={{
                position: "absolute",
                top: 44,
                right: 0,
                width: 300,
                zIndex: 60,
                boxShadow: "var(--va-shadow-elev)",
                padding: 12
              }}
            >
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
                已开启模块告警 ({alerts.length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {alerts.map((al) => (
                  <div
                    key={al.id}
                    onClick={() => {
                      setBellOpen(false);
                      onNavigate({ tab: al.target_module, subTab: al.target_subtab });
                    }}
                    style={{
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: al.severity === "danger" ? "#FEF2F2" : al.severity === "warn" ? "#FFFBEB" : "#EFF6FF",
                      fontSize: 12,
                      cursor: "pointer"
                    }}
                  >
                    <div style={{ fontWeight: 600, color: "#0F172A" }}>{al.title}</div>
                    <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{al.subtitle}</div>
                  </div>
                ))}
                {alerts.length === 0 && (
                  <div style={{ fontSize: 12, color: "var(--va-text-muted)" }}>
                    当前所有已开启模块运行正常，无待处理告警
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      {isCrossOrgViewing && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "5px 20px",
            fontSize: 12,
            fontWeight: 600,
            background: isConsortiumAggregate ? "#EFF6FF" : "#FFFBEB",
            color: isConsortiumAggregate ? "#1E40AF" : "#92400E",
            borderBottom: `1px solid ${isConsortiumAggregate ? "#BFDBFE" : "#FDE68A"}`
          }}
        >
          <span>
            {isConsortiumAggregate
              ? `当前处于医共体全局只读聚合视角（覆盖 ${accessibleOrgs.length} 家医院）；执行业务写操作前请先切换至具体医院。`
              : `跨院操作提示：当前视角为成员医院【${activeOrgObj?.org_name || activeOrgId}】（${activeOrgObj?.org_level_label || "成员院"}），仅限总院督导与终审。`}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ height: 22, padding: "0 10px", fontSize: 11.5 }}
            onClick={() => void handleSwitchOrg(homeOrgId)}
          >
            返回本院
          </button>
        </div>
      )}

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </>
  );
};
