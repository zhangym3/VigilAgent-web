import React, { Suspense, useCallback, useEffect, useState } from "react";
import { Lock } from "lucide-react";
import { AuthProvider, useAuth } from "./shell/AuthContext";
import { ModuleProvider, useModules } from "./shell/ModuleContext";
import { ModuleDisabledGuard } from "./shell/ModuleDisabledGuard";
import { BusinessModuleId, MODULE_DEFS, ModuleId, NavTarget, normalizeNavTarget } from "./shell/moduleRegistry";
import { TopCommandBar } from "./shell/TopCommandBar";
import { ChangePasswordModal, LoginPage } from "./views/auth/LoginPage";
import type { HisPopupRouteName, HisPopupRouteParams } from "./views/his-popup/HisPopupView";

function parseHisPopupRoute(hash: string): HisPopupRouteParams | null {
  try {
    const cleaned = (hash || "").trim();
    const m = cleaned.match(/^#\/?(HIS01|HIS02|HIS03|HIS99)(?:\?(.*))?$/i);
    if (!m) return null;
    const route = m[1].toUpperCase() as HisPopupRouteName;
    const qs = new URLSearchParams(m[2] || "");
    const fnCode = qs.get("FnCode") || qs.get("fnCode") || qs.get("fncode") || "";
    const busiNo = qs.get("BusiNo") || qs.get("busiNo") || qs.get("busino") || "";
    const ticket = qs.get("t") || qs.get("ticket") || "";
    return { route, fnCode, busiNo, ticket };
  } catch {
    return null;
  }
}

function parseHashNav(): NavTarget {
  try {
    const raw = window.location.hash.replace(/^#\/?/, "").trim();
    if (!raw) return { tab: "module_hub", subTab: "overview" };
    const qIdx = raw.indexOf("?");
    const pathPart = qIdx >= 0 ? raw.slice(0, qIdx) : raw;
    const qsPart = qIdx >= 0 ? raw.slice(qIdx + 1) : "";
    const [modPart, subPart] = pathPart.split("/");
    if (modPart && modPart in MODULE_DEFS) {
      const modId = modPart as ModuleId;
      const target: NavTarget = {
        tab: modId,
        subTab: subPart || MODULE_DEFS[modId].defaultSubTab
      };
      if (qsPart) {
        const qs = new URLSearchParams(qsPart);
        const encRaw = qs.get("encounterId") || qs.get("entityId");
        if (encRaw) {
          const num = Number(encRaw);
          if (Number.isInteger(num) && num > 0) {
            target.entityId = num;
          }
        }
        const sceneRaw = (qs.get("scene") || "").trim();
        if (sceneRaw) {
          target.scene = sceneRaw;
        }
      }
      return target;
    }
  } catch {
    // fallback below
  }
  return { tab: "module_hub", subTab: "overview" };
}

function writeHashNav(target: NavTarget): void {
  const norm = normalizeNavTarget(target);
  const nextHash = `#${norm.moduleId}/${norm.subTab}`;
  if (window.location.hash !== nextHash) {
    window.history.replaceState(null, "", nextHash);
  }
}

const ModuleHubModule = React.lazy(() => import("./modules/module-hub/ModuleHubModule"));
const RiskDashboardModule = React.lazy(() => import("./modules/risk-dashboard/RiskDashboardModule"));
const AuditModule = React.lazy(() => import("./modules/audit-workbench/AuditModule"));
const RuleStudioModule = React.lazy(() => import("./modules/rule-studio/RuleStudioModule"));
const PolicyWikiModule = React.lazy(() => import("./modules/policy-wiki/PolicyWikiModule"));
const CatalogMapModule = React.lazy(() => import("./modules/catalog-map/CatalogMapModule"));
const DataHubModule = React.lazy(() => import("./modules/data-hub/DataHubModule"));
const ApiCenterModule = React.lazy(() => import("./modules/api-center/ApiCenterModule"));
const IamCenterModule = React.lazy(() => import("./modules/iam-center/IamCenterModule"));
const AiSecurityModule = React.lazy(() => import("./modules/ai-security/AiSecurityModule"));
const DrgBoardModule = React.lazy(() => import("./modules/drg-board/DrgBoardModule"));
const InsurCenterModule = React.lazy(() => import("./modules/insur-center/InsurCenterModule"));
const FederationModule = React.lazy(() => import("./modules/federation/FederationModule"));
const HisPopupView = React.lazy(() => import("./views/his-popup/HisPopupView"));

const AppInner: React.FC<{
  nav: NavTarget;
  onNavigate: (target: NavTarget) => void;
  ctxEpoch: number;
  onContextSwitch: () => void;
}> = ({ nav, onNavigate, ctxEpoch, onContextSwitch }) => {
  const { isEnabled, isModuleAllowedByHub, toast, clearToast, federation, isDelegatedSpoke, delegatedTarget, exitDelegatedMode } = useModules();
  const { hasPerm, mustChangePwd, authSource } = useAuth();
  const norm = normalizeNavTarget(nav);
  const activeModule: ModuleId = norm.moduleId;
  const activeSubTab: string = norm.subTab;

  // Guard: never keep delegated proxy active when user leaves the federation module
  useEffect(() => {
    if (delegatedTarget && activeModule !== "federation") {
      exitDelegatedMode("已离开医共体工作台，自动退出远程代管视角");
    }
  }, [activeModule, delegatedTarget, exitDelegatedMode]);

  const isDelegatedLocked =
    federation.role === "spoke" &&
    activeModule !== "module_hub" &&
    activeModule !== "federation" &&
    !isModuleAllowedByHub(activeModule as BusinessModuleId);

  const isBlocked =
    activeModule !== "module_hub" && activeModule !== "federation" && !isEnabled(activeModule);
  const modPerm = MODULE_DEFS[activeModule]?.permCode;
  const isForbidden =
    activeModule !== "module_hub" && activeModule !== "federation" && Boolean(modPerm) && !hasPerm(modPerm || "");

  return (
    <div className="va-shell" data-module={activeModule}>
      <TopCommandBar
        activeModule={activeModule}
        activeSubTab={activeSubTab}
        onNavigate={onNavigate}
        onContextSwitch={onContextSwitch}
      />

      {delegatedTarget && (
        <div
          style={{
            background: "linear-gradient(90deg, #312E81, #4338CA)",
            color: "#FFFFFF",
            padding: "6px 18px",
            fontSize: 12.5,
            fontWeight: 600,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12
          }}
        >
          <span>
            正在远程代管成员医院：{delegatedTarget.nodeName}（{delegatedTarget.nodeCode}） · 本标签页业务请求经 HMAC 代理转发并自动脱敏
          </span>
          <button
            type="button"
            onClick={() => exitDelegatedMode("已退出远程代管视角")}
            style={{
              background: "rgba(255,255,255,0.18)",
              border: "1px solid rgba(255,255,255,0.35)",
              color: "#FFFFFF",
              borderRadius: 6,
              padding: "2px 10px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer"
            }}
          >
            退出代管
          </button>
        </div>
      )}

      {toast && (
        <div
          onClick={clearToast}
          style={{
            position: "fixed",
            bottom: 20,
            right: 22,
            zIndex: 120,
            background: "#0F172A",
            color: "#FFFFFF",
            padding: "9px 15px",
            borderRadius: 10,
            fontSize: 12.5,
            fontWeight: 600,
            cursor: "pointer",
            boxShadow: "0 10px 28px rgba(15,23,42,.24)"
          }}
        >
          {toast}
        </div>
      )}

      <main className="va-main">
        <React.Fragment key={ctxEpoch}>
          {isDelegatedLocked ? (
            <div className="card" style={{ padding: 48, textAlign: "center", maxWidth: 520, margin: "40px auto" }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  background: "#EEF2FF",
                  color: "#4338CA",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 14
                }}
              >
                <Lock size={22} />
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#0F172A", marginBottom: 6 }}>
                该模块未对本院开放
              </div>
              <div style={{ fontSize: 13, color: "#64748B", marginBottom: 18, lineHeight: 1.6 }}>
                成员分院可见模块由牵头总院统一控制。当前医院未开放模块【{MODULE_DEFS[activeModule].name}】，如需使用请联系牵头总院管理员在「医共体治理中心 → 成员医院台账 → 配置策略」中开启。
              </div>
              <div style={{ display: "inline-flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
                >
                  返回模块中心
                </button>
                <button
                  type="button"
                  className="btn"
                  onClick={() => onNavigate({ tab: "federation", subTab: isDelegatedSpoke ? "health" : "sync" })}
                >
                  {isDelegatedSpoke ? "查看托管运行状态" : "查看总院同步"}
                </button>
              </div>
            </div>
          ) : isBlocked ? (
            <ModuleDisabledGuard moduleId={activeModule} onNavigate={onNavigate} />
          ) : isForbidden ? (
            <div className="card" style={{ padding: 48, textAlign: "center", maxWidth: 480, margin: "40px auto" }}>
              <div
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 14,
                  background: "#FEF2F2",
                  color: "#DC2626",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  marginBottom: 14
                }}
              >
                <Lock size={22} />
              </div>
              <div style={{ fontSize: 17, fontWeight: 800, color: "#0F172A", marginBottom: 6 }}>
                403 · 暂无访问权限
              </div>
              <div style={{ fontSize: 13, color: "#64748B", marginBottom: 18 }}>
                当前账号缺少模块【{MODULE_DEFS[activeModule].name}】的访问授权，请联系系统管理员或安全保密员。
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
              >
                返回模块中心
              </button>
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="card" style={{ padding: 28, textAlign: "center", color: "#64748B", fontSize: 13 }}>
                  正在按需加载模块工作区...
                </div>
              }
            >
              {activeModule === "module_hub" && (
                <ModuleHubModule subTab={activeSubTab} onNavigate={onNavigate} />
              )}
              {activeModule === "risk_dashboard" && (
                <RiskDashboardModule subTab={activeSubTab} onNavigate={onNavigate} />
              )}
              {activeModule === "audit" && (
                <AuditModule subTab={activeSubTab} nav={nav} onNavigate={onNavigate} />
              )}
              {activeModule === "rules" && (
                <RuleStudioModule subTab={activeSubTab} nav={nav} onNavigate={onNavigate} />
              )}
              {activeModule === "wiki" && (
                <PolicyWikiModule subTab={activeSubTab} nav={nav} onNavigate={onNavigate} />
              )}
              {activeModule === "catalog" && (
                <CatalogMapModule subTab={activeSubTab} nav={norm.raw} onNavigate={onNavigate} />
              )}
              {activeModule === "data_hub" && (
                <DataHubModule subTab={activeSubTab} onNavigate={onNavigate} />
              )}
              {activeModule === "api_center" && (
                <ApiCenterModule subTab={activeSubTab} onNavigate={onNavigate} />
              )}
              {activeModule === "iam" && (
                <IamCenterModule subTab={activeSubTab} onNavigate={onNavigate} />
              )}
              {activeModule === "ai_hub" && (
                <AiSecurityModule subTab={activeSubTab} onNavigate={onNavigate} />
              )}
              {activeModule === "drg" && (
                <DrgBoardModule subTab={activeSubTab} />
              )}
              {activeModule === "insur" && (
                <InsurCenterModule subTab={activeSubTab} />
              )}
              {activeModule === "federation" &&
                (federation.role === "standalone" ? (
                  <div className="card" style={{ padding: 48, textAlign: "center", maxWidth: 480, margin: "40px auto" }}>
                    <div style={{ fontSize: 17, fontWeight: 800, color: "#0F172A", marginBottom: 6 }}>
                      联邦功能未启用
                    </div>
                    <div style={{ fontSize: 13, color: "#64748B", marginBottom: 18 }}>
                      当前实例为单院独立运行模式（FEDERATION_ROLE=standalone），未开启联邦治理或总院同步功能。
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
                    >
                      返回模块中心
                    </button>
                  </div>
                ) : (
                  <FederationModule
                    subTab={activeSubTab}
                    role={federation.role}
                    onNavigate={onNavigate}
                  />
                ))}
            </Suspense>
          )}
        </React.Fragment>
      </main>

      <ChangePasswordModal open={mustChangePwd && authSource === "jwt"} force />
    </div>
  );
};

const AuthGate: React.FC<{
  nav: NavTarget;
  onNavigate: (target: NavTarget) => void;
  ctxEpoch: number;
  onContextSwitch: () => void;
}> = ({ nav, onNavigate, ctxEpoch, onContextSwitch }) => {
  const { authenticated, loading, user, ssoError, clearSsoError } = useAuth();
  if (loading) {
    return (
      <div
        style={{
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#F5F7FB",
          color: "#64748B",
          fontSize: 14
        }}
      >
        正在校验身份凭证...
      </div>
    );
  }
  if (!authenticated) {
    if (ssoError) {
      return (
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "#F5F7FB",
            padding: 20
          }}
        >
          <div
            style={{
              maxWidth: 440,
              width: "100%",
              background: "#FFFFFF",
              border: "1px solid #FECACA",
              borderRadius: 12,
              padding: 24,
              boxShadow: "0 12px 32px rgba(15, 23, 42, 0.08)",
              display: "flex",
              flexDirection: "column",
              gap: 12
            }}
          >
            <strong style={{ fontSize: 16, color: "#991B1B" }}>HIS 免密单点登录失败</strong>
            <div style={{ fontSize: 13, color: "#475569", lineHeight: 1.6 }}>{ssoError}</div>
            <button
              type="button"
              className="va-btn va-btn-accent"
              style={{ alignSelf: "flex-end" }}
              onClick={clearSsoError}
            >
              返回账号密码登录
            </button>
          </div>
        </div>
      );
    }
    return <LoginPage />;
  }
  const effectiveEpoch = ctxEpoch + (user?.id ? user.id * 1000 : 0);
  return (
    <ModuleProvider ctxEpoch={effectiveEpoch}>
      <AppInner
        nav={nav}
        onNavigate={onNavigate}
        ctxEpoch={effectiveEpoch}
        onContextSwitch={onContextSwitch}
      />
    </ModuleProvider>
  );
};

export const App: React.FC = () => {
  const [popupRoute, setPopupRoute] = useState<HisPopupRouteParams | null>(() =>
    parseHisPopupRoute(window.location.hash)
  );
  const [nav, setNav] = useState<NavTarget>(() => parseHashNav());
  const [ctxEpoch, setCtxEpoch] = useState(0);

  const handleNavigate = useCallback((target: NavTarget) => {
    setNav(target);
    writeHashNav(target);
  }, []);

  useEffect(() => {
    const onHash = () => {
      const popup = parseHisPopupRoute(window.location.hash);
      setPopupRoute(popup);
      if (!popup) {
        setNav(parseHashNav());
      }
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  if (popupRoute) {
    return (
      <Suspense
        fallback={
          <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "#F4F6FA", color: "#64748B", fontSize: 13 }}>
            正在加载校验明细...
          </div>
        }
      >
        <HisPopupView {...popupRoute} />
      </Suspense>
    );
  }

  return (
    <AuthProvider>
      <AuthGate
        nav={nav}
        onNavigate={handleNavigate}
        ctxEpoch={ctxEpoch}
        onContextSwitch={() => setCtxEpoch((n) => n + 1)}
      />
    </AuthProvider>
  );
};

export default App;
