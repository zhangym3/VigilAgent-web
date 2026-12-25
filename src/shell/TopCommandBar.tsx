import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BookOpen,
  ChevronDown,
  Database,
  KeyRound,
  LayoutGrid,
  LogOut,
  Network,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Users
} from "lucide-react";
import { apiFetch, getHostContext } from "../lib/api";
import { ChangePasswordModal } from "../views/auth/LoginPage";
import { useAuth } from "./AuthContext";
import { GlobalSearchModal } from "./GlobalSearchModal";
import { useModules } from "./ModuleContext";
import { MODULE_DEFS, ModuleId, NavTarget } from "./moduleRegistry";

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
  ai_hub: <Sparkles size={16} />
};

const DATA_SCOPE_SHORT: Record<number, string> = {
  1: "全院数据",
  2: "自定义科室",
  3: "本科及下级",
  4: "仅本科室",
  5: "仅本人"
};

export const TopCommandBar: React.FC<{
  activeModule: ModuleId;
  activeSubTab: string;
  onNavigate: (target: NavTarget) => void;
  onContextSwitch: () => void;
}> = ({ activeModule, activeSubTab, onNavigate, onContextSwitch }) => {
  const { alerts, isEnabled, refreshAll } = useModules();
  const { user, dataScope, authSource, logout, hasPerm, refreshMe } = useAuth();
  const [ctx, setCtx] = useState(() => getHostContext());
  const [pingMs, setPingMs] = useState<number | null>(null);
  const [pingOk, setPingOk] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [ctxOpen, setCtxOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [pwdOpen, setPwdOpen] = useState(false);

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
  const visibleTabs = def.tabs.filter(
    (t) => (!t.slotProvider || isEnabled(t.slotProvider)) && (!t.permCode || hasPerm(t.permCode))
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
            <span className="va-mod-title">{isHub ? "守鉴" : def.name}</span>
            {isHub && <span className="va-mod-en">VigilAgent</span>}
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

          <button
            type="button"
            className="va-ctx-btn"
            onClick={() => {
              setCtxOpen((v) => !v);
              setBellOpen(false);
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

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={onNavigate}
      />

      <ChangePasswordModal open={pwdOpen} onClose={() => setPwdOpen(false)} />
    </>
  );
};
