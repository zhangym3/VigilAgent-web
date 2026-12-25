import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  apiFetch,
  clearAuthTokens,
  getAccessToken,
  onAuthFailure,
  setAuthTokens
} from "../lib/api";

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
  authMode: string;
  authSource: "jwt" | "header" | "app_key";
  mustChangePwd: boolean;
  authenticated: boolean;
  loading: boolean;
  login: (tenantOrgId: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  enterDevBypass: () => Promise<void>;
  refreshMe: () => Promise<void>;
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
  const [authMode, setAuthMode] = useState<string>("hybrid");
  const [authSource, setAuthSource] = useState<"jwt" | "header" | "app_key">("header");
  const [mustChangePwd, setMustChangePwd] = useState<boolean>(false);
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);

  const resetAuthState = useCallback(() => {
    setUser(null);
    setPermCodes([]);
    setMenus([]);
    setDataScope(1);
    setAllowedDeptCodes([]);
    setMustChangePwd(false);
    setAuthenticated(false);
  }, []);

  const applyMe = useCallback((me: MeResponse) => {
    setUser(me.user);
    setPermCodes(Array.isArray(me.perm_codes) ? me.perm_codes : []);
    setMenus(Array.isArray(me.menus) ? me.menus : []);
    setDataScope(Number(me.data_scope || 1));
    setAllowedDeptCodes(Array.isArray(me.allowed_dept_codes) ? me.allowed_dept_codes : []);
    setAuthMode(me.auth_mode || "hybrid");
    setAuthSource(me.auth_source || "header");
    setMustChangePwd(Boolean(me.must_change_pwd));
    setAuthenticated(true);
    if (me.user?.tenant_org_id) {
      localStorage.setItem("vigil_tenant", me.user.tenant_org_id);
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
        authMode,
        authSource,
        mustChangePwd,
        authenticated,
        loading,
        login,
        logout,
        enterDevBypass,
        refreshMe,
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
