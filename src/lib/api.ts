/** Typed API client propagating Bearer JWT (with singleflight refresh) or hybrid host headers. */

export interface HostContext {
  tenantOrgId: string;
  deptCode: string;
  actorId: string;
  actorRole: string;
  actorName: string;
  jwtToken?: string;
}

declare global {
  interface Window {
    __VIGIL_HOST_CTX__?: Partial<HostContext>;
  }
}

const ACCESS_TOKEN_KEY = "vigil_access_token";
const REFRESH_TOKEN_KEY = "vigil_refresh_token";
const ACTIVE_ORG_KEY = "vigil_active_org";

export function getActiveOrgId(): string | null {
  try {
    const val = localStorage.getItem(ACTIVE_ORG_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function setActiveOrgId(orgCode: string | null): void {
  try {
    if (orgCode && orgCode.trim()) {
      localStorage.setItem(ACTIVE_ORG_KEY, orgCode.trim());
    } else {
      localStorage.removeItem(ACTIVE_ORG_KEY);
    }
  } catch {
    // ignore
  }
}

export function clearActiveOrgId(): void {
  try {
    localStorage.removeItem(ACTIVE_ORG_KEY);
  } catch {
    // ignore
  }
}

export function getAccessToken(): string | null {
  try {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthTokens(accessToken: string, refreshToken?: string | null): void {
  try {
    localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
    if (refreshToken) {
      localStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthTokens(): void {
  try {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem("vigil_jwt");
  } catch {
    // ignore
  }
}

type AuthFailureListener = () => void;
const _authFailureListeners = new Set<AuthFailureListener>();

export function onAuthFailure(cb: AuthFailureListener): () => void {
  _authFailureListeners.add(cb);
  return () => {
    _authFailureListeners.delete(cb);
  };
}

function notifyAuthFailure(): void {
  _authFailureListeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore listener errors
    }
  });
}

let _refreshPromise: Promise<string | null> | null = null;

async function singleflightRefresh(): Promise<string | null> {
  if (_refreshPromise) return _refreshPromise;
  const rt = getRefreshToken();
  if (!rt) return null;

  _refreshPromise = (async () => {
    try {
      const res = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refresh_token: rt })
      });
      if (!res.ok) {
        clearAuthTokens();
        return null;
      }
      const data = (await res.json()) as { access_token?: string; refresh_token?: string };
      if (!data.access_token) {
        clearAuthTokens();
        return null;
      }
      setAuthTokens(data.access_token, data.refresh_token || rt);
      return data.access_token;
    } catch {
      return null;
    } finally {
      _refreshPromise = null;
    }
  })();
  return _refreshPromise;
}

export function getHostContext(): HostContext {
  const win = typeof window !== "undefined" ? window.__VIGIL_HOST_CTX__ : undefined;
  return {
    tenantOrgId: win?.tenantOrgId || localStorage.getItem("vigil_tenant") || "DEFAULT",
    deptCode: win?.deptCode || localStorage.getItem("vigil_dept") || "CARDIO",
    actorId: win?.actorId || localStorage.getItem("vigil_actor_id") || "auditor_01",
    actorRole: win?.actorRole || localStorage.getItem("vigil_actor_role") || "insur_auditor",
    actorName: win?.actorName || localStorage.getItem("vigil_actor_name") || "审核医生",
    jwtToken: getAccessToken() || win?.jwtToken || localStorage.getItem("vigil_jwt") || undefined
  };
}

export class ApiError extends Error {
  status: number;
  code: string;
  detail: unknown;

  constructor(status: number, code: string, message: string, detail?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

function buildHeaders(init?: RequestInit, overrideBearer?: string): Record<string, string> {
  const ctx = getHostContext();
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const bearer = overrideBearer || ctx.jwtToken;
  const activeOrg = getActiveOrgId();
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    "X-Tenant-Org": ctx.tenantOrgId,
    ...(activeOrg ? { "X-Active-Org": activeOrg } : {}),
    "X-Dept-Code": ctx.deptCode,
    "X-Actor-Id": ctx.actorId,
    "X-Actor-Role": ctx.actorRole,
    "X-Actor-Name": encodeURIComponent(ctx.actorName),
    ...(init?.headers as Record<string, string> | undefined)
  };
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  return headers;
}

export async function apiFetch<T>(path: string, init?: RequestInit, _retried = false): Promise<T> {
  const headers = buildHeaders(init);
  const res = await fetch(path, { ...init, headers });

  if (
    res.status === 401 &&
    !_retried &&
    !path.includes("/api/v1/auth/login") &&
    !path.includes("/api/v1/auth/refresh") &&
    getRefreshToken()
  ) {
    const freshToken = await singleflightRefresh();
    if (freshToken) {
      return apiFetch<T>(path, init, true);
    }
    notifyAuthFailure();
  }

  const text = await res.text();
  let data: Record<string, unknown> = {};
  try {
    data = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    data = { message: text };
  }

  if (!res.ok) {
    const errMsg =
      String(
        data.message ||
          (typeof data.detail === "string" ? data.detail : "") ||
          res.statusText ||
          "请求失败"
      );
    throw new ApiError(
      res.status,
      String(data.code || `HTTP_${res.status}`),
      errMsg,
      data.detail
    );
  }
  return data as T;
}

export async function apiDownload(path: string, fallbackFilename: string): Promise<void> {
  const headers = buildHeaders();
  let res = await fetch(path, { headers });
  if (res.status === 401 && getRefreshToken()) {
    const fresh = await singleflightRefresh();
    if (fresh) {
      res = await fetch(path, { headers: buildHeaders(undefined, fresh) });
    } else {
      notifyAuthFailure();
    }
  }
  if (!res.ok) {
    const txt = await res.text();
    throw new ApiError(res.status, `HTTP_${res.status}`, txt || res.statusText || "文件下载失败");
  }
  const blob = await res.blob();
  const disp = res.headers.get("Content-Disposition") || "";
  const utfMatch = disp.match(/filename\*=UTF-8''([^;]+)/i);
  const asciiMatch = disp.match(/filename="?([^"]+)"?/i);
  const filename = utfMatch?.[1]
    ? decodeURIComponent(utfMatch[1])
    : asciiMatch?.[1] || fallbackFilename;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
