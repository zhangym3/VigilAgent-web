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
const DELEGATED_TARGET_KEY = "vigil_delegated_target";

export interface DelegatedTarget {
  nodeCode: string;
  nodeName: string;
}

const DELEGATED_AUTO_EXIT_CODES = new Set([
  "FED_DELEGATED_DISABLED",
  "FED_DELEGATED_REFUSED_BY_NODE",
  "FED_NODE_NOT_ACTIVE",
  "FED_DELEGATED_NODE_MISMATCH",
  "FED_NODE_CAPABILITY_MISSING"
]);

let _delegatedAbort: AbortController | null = null;
const _delegatedChangeListeners = new Set<(target: DelegatedTarget | null) => void>();
const _delegatedAutoExitListeners = new Set<(message: string, code: string) => void>();

export function getDelegatedTarget(): DelegatedTarget | null {
  try {
    const raw = sessionStorage.getItem(DELEGATED_TARGET_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DelegatedTarget>;
    if (parsed && typeof parsed.nodeCode === "string" && parsed.nodeCode.trim()) {
      return {
        nodeCode: parsed.nodeCode.trim(),
        nodeName: String(parsed.nodeName || parsed.nodeCode).trim()
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function setDelegatedTarget(target: DelegatedTarget | null): void {
  const prev = getDelegatedTarget();
  const next =
    target && target.nodeCode.trim()
      ? { nodeCode: target.nodeCode.trim(), nodeName: (target.nodeName || target.nodeCode).trim() }
      : null;

  if (prev?.nodeCode !== next?.nodeCode) {
    if (_delegatedAbort) {
      try {
        _delegatedAbort.abort();
      } catch {
        // ignore abort errors
      }
    }
    _delegatedAbort = next ? new AbortController() : null;
  }

  try {
    if (next) {
      sessionStorage.setItem(DELEGATED_TARGET_KEY, JSON.stringify(next));
    } else {
      sessionStorage.removeItem(DELEGATED_TARGET_KEY);
    }
  } catch {
    // ignore storage errors
  }

  if (prev?.nodeCode !== next?.nodeCode) {
    _delegatedChangeListeners.forEach((cb) => {
      try {
        cb(next);
      } catch {
        // ignore listener errors
      }
    });
  }
}

export function onDelegatedChange(cb: (target: DelegatedTarget | null) => void): () => void {
  _delegatedChangeListeners.add(cb);
  return () => {
    _delegatedChangeListeners.delete(cb);
  };
}

export function onDelegatedAutoExit(cb: (message: string, code: string) => void): () => void {
  _delegatedAutoExitListeners.add(cb);
  return () => {
    _delegatedAutoExitListeners.delete(cb);
  };
}

function notifyDelegatedAutoExit(message: string, code: string): void {
  setDelegatedTarget(null);
  _delegatedAutoExitListeners.forEach((cb) => {
    try {
      cb(message, code);
    } catch {
      // ignore
    }
  });
}

export function resolveDelegatedApiPath(path: string): {
  url: string;
  delegatedNode: string | null;
  signal?: AbortSignal;
} {
  const target = getDelegatedTarget();
  if (!target || !path.startsWith("/api/v1/")) {
    return { url: path, delegatedNode: null };
  }
  const cleanPath = path.split("?", 1)[0];
  if (
    cleanPath.startsWith("/api/v1/federation/admin") ||
    cleanPath.startsWith("/api/v1/federation/hub") ||
    cleanPath === "/api/v1/federation/status" ||
    cleanPath.startsWith("/api/v1/auth/") ||
    cleanPath === "/api/v1/auth" ||
    cleanPath === "/api/v1/rules/ping"
  ) {
    return { url: path, delegatedNode: null };
  }
  const rest = path.slice("/api/v1/".length);
  if (!_delegatedAbort || _delegatedAbort.signal.aborted) {
    _delegatedAbort = new AbortController();
  }
  return {
    url: `/api/v1/federation/admin/nodes/${encodeURIComponent(target.nodeCode)}/proxy/${rest}`,
    delegatedNode: target.nodeCode,
    signal: _delegatedAbort.signal
  };
}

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

function buildHeaders(
  init?: RequestInit,
  overrideBearer?: string,
  delegatedNode?: string | null
): Record<string, string> {
  const ctx = getHostContext();
  const isFormData = typeof FormData !== "undefined" && init?.body instanceof FormData;
  const bearer = overrideBearer || ctx.jwtToken;
  const activeOrg = getActiveOrgId();
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    "X-Tenant-Org": ctx.tenantOrgId,
    ...(activeOrg && !delegatedNode ? { "X-Active-Org": activeOrg } : {}),
    ...(delegatedNode ? { "X-Expected-Delegated-Node": delegatedNode } : {}),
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
  const resolved = resolveDelegatedApiPath(path);
  const headers = buildHeaders(init, undefined, resolved.delegatedNode);
  const effSignal = init?.signal || resolved.signal;
  const res = await fetch(resolved.url, { ...init, headers, signal: effSignal });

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
    const errCode = String(data.code || `HTTP_${res.status}`);
    let errMsg =
      String(
        data.message ||
          (typeof data.detail === "string" ? data.detail : "") ||
          res.statusText ||
          "请求失败"
      );
    if (errCode === "FED_DELEGATED_READONLY") {
      errMsg = "当前医院处于总院托管模式，该模块维护权尚未下放，请联系牵头总院在「模块开关」中下放维护权。";
    }
    if (resolved.delegatedNode && DELEGATED_AUTO_EXIT_CODES.has(errCode)) {
      notifyDelegatedAutoExit(errMsg, errCode);
    }
    throw new ApiError(res.status, errCode, errMsg, data.detail);
  }
  return data as T;
}

export async function apiDownload(path: string, fallbackFilename: string): Promise<void> {
  const resolved = resolveDelegatedApiPath(path);
  const headers = buildHeaders(undefined, undefined, resolved.delegatedNode);
  let res = await fetch(resolved.url, { headers, signal: resolved.signal });
  if (res.status === 401 && getRefreshToken()) {
    const fresh = await singleflightRefresh();
    if (fresh) {
      res = await fetch(resolved.url, {
        headers: buildHeaders(undefined, fresh, resolved.delegatedNode),
        signal: resolved.signal
      });
    } else {
      notifyAuthFailure();
    }
  }
  if (!res.ok) {
    const txt = await res.text();
    let code = `HTTP_${res.status}`;
    let msg = txt || res.statusText || "文件下载失败";
    try {
      const parsed = JSON.parse(txt) as { code?: string; message?: string };
      if (parsed.code) code = parsed.code;
      if (parsed.message) msg = parsed.message;
    } catch {
      // keep raw
    }
    if (resolved.delegatedNode && DELEGATED_AUTO_EXIT_CODES.has(code)) {
      notifyDelegatedAutoExit(msg, code);
    }
    throw new ApiError(res.status, code, msg);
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
