export const WEB_APP_VERSION: string =
  typeof __APP_VERSION__ === "string" && __APP_VERSION__.trim() ? __APP_VERSION__.trim() : "1.0.2";

export function formatVersion(raw?: string | null): string {
  const cleaned = (raw || "").trim().replace(/^v/i, "");
  return `v${cleaned || WEB_APP_VERSION}`;
}

export function resolveDisplayVersion(backendVersion?: string | null): {
  display: string;
  title: string;
  mismatch: boolean;
} {
  const be = (backendVersion || "").trim().replace(/^v/i, "");
  const fe = WEB_APP_VERSION.replace(/^v/i, "");
  const primary = be || fe;
  const display = formatVersion(primary);
  const mismatch = Boolean(be && be !== fe);
  const title = mismatch
    ? `后端 ${formatVersion(be)} / 前端 ${formatVersion(fe)}`
    : `当前系统版本 ${display}`;
  return { display, title, mismatch };
}
