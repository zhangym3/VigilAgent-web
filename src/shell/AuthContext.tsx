import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  apiFetch,
  clearActiveOrgId,
  clearAuthTokens,
  getAccessToken,
  onAuthFailure,
  setActiveOrgId,
  setAuthTokens
} from "../lib/api";

export interface AccessibleOrg {
  org_code: string;
  org_name: string;
  short_name: string;
  org_role: "primary" | "member" | string;
  org_level: string;
  org_level_label: string;
  status: string;
  region_tag?: string;
}

export interface AuthUser {
  id: number | null;
  tenant_org_id: string;
  username: string;
  real_name: string;
  dept_code: string;
  his_doctor_code: string;
  roles: string[];
  primary_role: string;
}

export interface AuthMenuNode {
  id: number;
  parent_id: number | null;
  menu_type: "M" | "C" | "T" | "F";
  menu_code: string;
  menu_name: string;
  module_id: string | null;
  sub_tab: string | null;
  perm_code: string | null;
  icon: string | null;
  sort_order: number;
  visible: boolean;
  children?: AuthMenuNode[];
}

interface MeResponse {
  auth_mode: string;
  auth_source: "jwt" | "header" | "app_key";
  must_change_pwd: boolean;
  home_org_id?: string;
  active_org_id?: string;
  is_consortium_aggregate?: boolean;
  effective_org_ids?: string[];
  allowed_org_codes?: string[];
  accessible_orgs?: AccessibleOrg[];
  can_view_all?: boolean;
  can_switch_org?: boolean;
  user: AuthUser;
  data_scope: number;
  allowed_dept_codes: string[];
  perm_codes: string[];
  menus: AuthMenuNode[];
}

interface LoginResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  must_change_pwd: boolean;
  user: {
    id: number;
    tenant_org_id: string;
    username: string;
    real_name: string;
    dept_code: string;
    his_doctor_code: string;
    roles: string[];
  };
}

export const DEV_BYPASS_KEY = "vigil_dev_bypass";

interface AuthContextValue {
  user: AuthUser | null;
  permCodes: string[];
  menus: AuthMenuNode[];
  dataScope: number;
  allowedDeptCodes: string[];
  homeOrgId: string;
  activeOrgId: string;
  isConsortiumAggregate: boolean;
  effectiveOrgIds: string[];
  accessibleOrgs: AccessibleOrg[];
  canViewAll: boolean;
  canSwitchOrg: boolean;
  authMode: string;
  authSource: "jwt" | "header" | "app_key";
  mustChangePwd: boolean;
  authenticated: boolean;
  loading: boolean;
  ssoError: string;
  clearSsoError: () => void;
  login: (tenantOrgId: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  enterDevBypass: () => Promise<void>;
  refreshMe: () => Promise<void>;
  switchActiveOrg: (orgCode: string) => Promise<void>;
  changeMyPassword: (oldPassword: string, newPassword: string) => Promise<void>;
  hasPerm: (permCode: string) => boolean;
  hasAnyPerm: (...permCodes: string[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [permCodes, setPermCodes] = useState<string[]>([]);
  const [menus, setMenus] = useState<AuthMenuNode[]>([]);
  const [dataScope, setDataScope] = useState<number>(1);
  const [allowedDeptCodes, setAllowedDeptCodes] = useState<string[]>([]);
  const [homeOrgId, setHomeOrgId] = useState<string>("DEFAULT");
  const [activeOrgId, setActiveOrgIdState] = useState<string>("DEFAULT");
  const [isConsortiumAggregate, setIsConsortiumAggregate] = useState<boolean>(false);
  const [effectiveOrgIds, setEffectiveOrgIds] = useState<string[]>(["DEFAULT"]);
  const [accessibleOrgs, setAccessibleOrgs] = useState<AccessibleOrg[]>([]);
  const [canViewAll, setCanViewAll] = useState<boolean>(false);
  const [canSwitchOrg, setCanSwitchOrg] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<string>("hybrid");
  const [authSource, setAuthSource] = useState<"jwt" | "header" | "app_key">("header");
  const [mustChangePwd, setMustChangePwd] = useState<boolean>(false);
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [ssoError, setSsoError] = useState<string>("");

  const clearSsoError = useCallback(() => setSsoError(""), []);

  const resetAuthState = useCallback(() => {
    clearActiveOrgId();
    setUser(null);
    setPermCodes([]);
    setMenus([]);
    setDataScope(1);
    setAllowedDeptCodes([]);
    setHomeOrgId("DEFAULT");
    setActiveOrgIdState("DEFAULT");
    setIsConsortiumAggregate(false);
    setEffectiveOrgIds(["DEFAULT"]);
    setAccessibleOrgs([]);
    setCanViewAll(false);
    setCanSwitchOrg(false);
    setMustChangePwd(false);
    setAuthenticated(false);
  }, []);

  const applyMe = useCallback((me: MeResponse) => {
    const resolvedHome = me.home_org_id || me.user?.tenant_org_id || "DEFAULT";
    const resolvedActive = me.active_org_id || resolvedHome;
    setUser(me.user);
    setPermCodes(Array.isArray(me.perm_codes) ? me.perm_codes : []);
    setMenus(Array.isArray(me.menus) ? me.menus : []);
    setDataScope(me.data_scope !== undefined && me.data_scope !== null ? Number(me.data_scope) : 1);
    setAllowedDeptCodes(Array.isArray(me.allowed_dept_codes) ? me.allowed_dept_codes : []);
    setHomeOrgId(resolvedHome);
    setActiveOrgIdState(resolvedActive);
    setIsConsortiumAggregate(Boolean(me.is_consortium_aggregate));
    setEffectiveOrgIds(Array.isArray(me.effective_org_ids) ? me.effective_org_ids : [resolvedHome]);
    setAccessibleOrgs(Array.isArray(me.accessible_orgs) ? me.accessible_orgs : []);
    setCanViewAll(Boolean(me.can_view_all));
    setCanSwitchOrg(Boolean(me.can_switch_org));
    setAuthMode(me.auth_mode || "hybrid");
    setAuthSource(me.auth_source || "header");
    setMustChangePwd(Boolean(me.must_change_pwd));
    setAuthenticated(true);
    if (resolvedHome) {
      localStorage.setItem("vigil_tenant", resolvedHome);
    }
    if (me.user?.dept_code) {
      localStorage.setItem("vigil_dept", me.user.dept_code);
    }
    if (me.user?.username) {
      localStorage.setItem("vigil_actor_id", me.user.username);
    }
    if (me.user?.primary_role) {
      localStorage.setItem("vigil_actor_role", me.user.primary_role);
    }
    if (me.user?.real_name) {
      localStorage.setItem("vigil_actor_name", me.user.real_name);
    }
  }, []);

  const refreshMe = useCallback(async () => {
    const me = await apiFetch<MeResponse>("/api/v1/auth/me");
    applyMe(me);
  }, [applyMe]);

  useEffect(() => {
    const unsub = onAuthFailure(() => {
      resetAuthState();
    });
    return unsub;
  }, [resetAuthState]);

  useEffect(() => {
    let active = true;
    const init = async () => {
      setLoading(true);
      try {
        // Mode B: Check `#/his-sso?...` callback hash before standard session probe
        const rawHash = typeof window !== "undefined" ? window.location.hash || "" : "";
        if (rawHash.startsWith("#/his-sso?") || rawHash.startsWith("#his-sso?")) {
          const qIdx = rawHash.indexOf("?");
          const params = new URLSearchParams(qIdx >= 0 ? rawHash.slice(qIdx + 1) : "");
          const redirectHash = params.get("redirect") || "";
          try {
            const ssoRes = await apiFetch<LoginResponse>("/api/v1/auth/his-sso", {
              method: "POST",
              body: JSON.stringify({
                tenant_org_id: params.get("tenant_org_id") || "DEFAULT",
                staff_id: params.get("staff_id") || "",
                staff_code: params.get("staff_code") || "",
                staff_name: params.get("staff_name") || "",
                dept_id: params.get("dept_id") || "",
                timestamp: Number(params.get("timestamp") || "0"),
                nonce: params.get("nonce") || "",
                signature: params.get("signature") || ""
              })
            });
            localStorage.removeItem(DEV_BYPASS_KEY);
            clearActiveOrgId();
            setAuthTokens(ssoRes.access_token, ssoRes.refresh_token);
            if (ssoRes.user?.tenant_org_id) {
              localStorage.setItem("vigil_tenant", ssoRes.user.tenant_org_id);
            }
            window.history.replaceState(null, "", redirectHash || window.location.pathname);
            const me = await apiFetch<MeResponse>("/api/v1/auth/me");
            if (active) {
              setSsoError("");
              applyMe(me);
            }
            return;
          } catch (e) {
            clearAuthTokens();
            window.history.replaceState(null, "", window.location.pathname);
            if (active) {
              setSsoError(e instanceof Error ? e.message : "HIS 免密单点登录校验失败");
              resetAuthState();
            }
            return;
          }
        }

        const hasToken = Boolean(getAccessToken());
        const devBypass = localStorage.getItem(DEV_BYPASS_KEY) === "1";
        if (hasToken) {
          const me = await apiFetch<MeResponse>("/api/v1/auth/me");
          if (active) applyMe(me);
        } else {
          // Probe backend auth_mode safely
          try {
            const me = await apiFetch<MeResponse>("/api/v1/auth/me");
            if (!active) return;
            setAuthMode(me.auth_mode || "hybrid");
            if (me.auth_mode === "hybrid" && devBypass) {
              applyMe(me);
            } else {
              resetAuthState();
            }
          } catch {
            if (active) {
              setAuthMode("standalone");
              resetAuthState();
            }
          }
        }
      } catch {
        clearAuthTokens();
        if (active) resetAuthState();
      } finally {
        if (active) setLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, [applyMe, resetAuthState]);

  const login = useCallback(
    async (tenantOrgId: string, username: string, password: string) => {
      localStorage.removeItem(DEV_BYPASS_KEY);
      clearActiveOrgId();
      const res = await apiFetch<LoginResponse>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify({
          tenant_org_id: tenantOrgId.trim() || "DEFAULT",
          username: username.trim(),
          password
        })
      });
      setAuthTokens(res.access_token, res.refresh_token);
      if (res.user?.tenant_org_id) {
        localStorage.setItem("vigil_tenant", res.user.tenant_org_id);
      }
      await refreshMe();
    },
    [refreshMe]
  );

  const switchActiveOrg = useCallback(
    async (orgCode: string) => {
      const target = (orgCode || "").trim();
      if (!target || target === homeOrgId) {
        clearActiveOrgId();
      } else {
        setActiveOrgId(target);
      }
      try {
        await refreshMe();
      } catch (err) {
        clearActiveOrgId();
        await refreshMe().catch(() => undefined);
        throw err;
      }
    },
    [homeOrgId, refreshMe]
  );

  const enterDevBypass = useCallback(async () => {
    clearAuthTokens();
    localStorage.setItem(DEV_BYPASS_KEY, "1");
    await refreshMe();
  }, [refreshMe]);

  const logout = useCallback(async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // always clear local session
    }
    clearAuthTokens();
    localStorage.removeItem(DEV_BYPASS_KEY);
    resetAuthState();
  }, [resetAuthState]);

  const changeMyPassword = useCallback(
    async (oldPassword: string, newPassword: string) => {
      await apiFetch("/api/v1/auth/me/password", {
        method: "PUT",
        body: JSON.stringify({
          old_password: oldPassword,
          new_password: newPassword
        })
      });
      setMustChangePwd(false);
      await refreshMe();
    },
    [refreshMe]
  );

  const hasPerm = useCallback(
    (permCode: string): boolean => {
      if (!permCode) return true;
      if (permCodes.includes("*:*:*") || permCodes.includes("*")) return true;
      if (user?.roles?.includes("sys_admin") || user?.roles?.includes("super_admin")) return true;
      if (authSource === "header") return true;
      return permCodes.includes(permCode);
    },
    [permCodes, user, authSource]
  );

  const hasAnyPerm = useCallback(
    (...codes: string[]): boolean => {
      if (codes.length === 0) return true;
      return codes.some((c) => hasPerm(c));
    },
    [hasPerm]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        permCodes,
        menus,
        dataScope,
        allowedDeptCodes,
        homeOrgId,
        activeOrgId,
        isConsortiumAggregate,
        effectiveOrgIds,
        accessibleOrgs,
        canViewAll,
        canSwitchOrg,
        authMode,
        authSource,
        mustChangePwd,
        authenticated,
        loading,
        ssoError,
        clearSsoError,
        login,
        logout,
        enterDevBypass,
        refreshMe,
        switchActiveOrg,
        changeMyPassword,
        hasPerm,
        hasAnyPerm
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
