import React, { useEffect, useState } from "react";
import { Play } from "lucide-react";
import { getHostContext } from "../../lib/api";
import { DEBUG_PRESETS } from "./apiCenterTypes";

export interface DebugTarget {
  method: string;
  path: string;
  contentType: "application/json" | "application/xml";
  body: string;
  label?: string;
}

export const ApiDebuggerTab: React.FC<{ initialTarget: DebugTarget | null }> = ({ initialTarget }) => {
  const [method, setMethod] = useState(initialTarget?.method || DEBUG_PRESETS[0].method);
  const [path, setPath] = useState(initialTarget?.path || DEBUG_PRESETS[0].path);
  const [contentType, setContentType] = useState<"application/json" | "application/xml">(
    initialTarget?.contentType || DEBUG_PRESETS[0].contentType
  );
  const [body, setBody] = useState(initialTarget?.body ?? DEBUG_PRESETS[0].body);
  const [busy, setBusy] = useState(false);
  const [respMeta, setRespMeta] = useState<{ status: number; ms: number; traceId: string } | null>(null);
  const [respBody, setRespBody] = useState("");

  useEffect(() => {
    if (!initialTarget) return;
    setMethod(initialTarget.method);
    setPath(initialTarget.path);
    setContentType(initialTarget.contentType);
    setBody(initialTarget.body);
  }, [initialTarget]);

  const applyPreset = (presetId: string) => {
    const p = DEBUG_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setMethod(p.method);
    setPath(p.path);
    setContentType(p.contentType);
    setBody(p.body);
    setRespMeta(null);
    setRespBody("");
  };

  const runSend = async () => {
    setBusy(true);
    setRespMeta(null);
    setRespBody("");
    const t0 = performance.now();
    try {
      const ctx = getHostContext();
      const headers: Record<string, string> = {
        "X-Tenant-Org": ctx.tenantOrgId,
        "X-Dept-Code": ctx.deptCode,
        "X-Actor-Id": ctx.actorId,
        "X-Actor-Role": ctx.actorRole,
        "X-Actor-Name": encodeURIComponent(ctx.actorName)
      };
      if (ctx.jwtToken) headers.Authorization = `Bearer ${ctx.jwtToken}`;
      const canHaveBody = method !== "GET" && method !== "DELETE";
      if (canHaveBody) headers["Content-Type"] = contentType;

      const res = await fetch(path.trim(), {
        method,
        headers,
        body: canHaveBody && body.trim() ? body : undefined
      });
      const ms = Math.max(1, Math.round(performance.now() - t0));
      const traceId = res.headers.get("X-Request-Id") || "";
      const txt = await res.text();
      let formatted = txt;
      try {
        formatted = txt ? JSON.stringify(JSON.parse(txt), null, 2) : "";
      } catch {
        formatted = txt;
      }
      setRespMeta({ status: res.status, ms, traceId });
      setRespBody(formatted || "（空响应体）");
    } catch (e) {
      setRespBody(e instanceof Error ? e.message : "请求失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "240px 1fr 1fr", gap: 14, alignItems: "start" }}>
      {/* Presets */}
      <div className="va-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ fontSize: 12.5, fontWeight: 800, color: "#0F172A", marginBottom: 4 }}>常用联调预设模板</div>
        {DEBUG_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => applyPreset(p.id)}
            style={{
              textAlign: "left",
              padding: "9px 10px",
              borderRadius: 8,
              border: "1px solid #E2E8F0",
              background: path === p.path ? "#F0FDFA" : "#FFFFFF",
              cursor: "pointer"
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 700, color: path === p.path ? "#0F766E" : "#0F172A" }}>{p.label}</div>
            <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 2 }}>{p.group} · {p.method}</div>
          </button>
        ))}
      </div>

      {/* Request Builder */}
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>在线联调与网关联调</div>
        <div style={{ display: "flex", gap: 8 }}>
          <select className="input" style={{ width: 98, fontWeight: 700 }} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="POST">POST</option>
            <option value="GET">GET</option>
            <option value="PUT">PUT</option>
            <option value="DELETE">DELETE</option>
          </select>
          <input className="input" style={{ flex: 1, fontFamily: "ui-monospace, monospace", fontSize: 12.5 }} value={path} onChange={(e) => setPath(e.target.value)} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
          <div style={{ display: "flex", gap: 10 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <input type="radio" checked={contentType === "application/json"} onChange={() => setContentType("application/json")} /> JSON
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <input type="radio" checked={contentType === "application/xml"} onChange={() => setContentType("application/xml")} /> XML
            </label>
          </div>
          <span style={{ color: "#64748B", fontSize: 11.5 }}>自动携带当前院区/角色上下文头</span>
        </div>
        <textarea
          className="input"
          rows={15}
          style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, lineHeight: 1.5 }}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={method === "GET" ? "GET 请求无需 Body" : "输入 JSON 或 XML 报文"}
        />
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void runSend()}>
          <Play size={14} /> {busy ? "请求发送中..." : "发送调试请求"}
        </button>
      </div>

      {/* Response Viewer */}
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>实时响应结果</span>
          {respMeta && (
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span className="va-pill" style={{ fontSize: 11, background: respMeta.status < 400 ? "#ECFDF5" : "#FEE2E2", color: respMeta.status < 400 ? "#047857" : "#B91C1C" }}>
                HTTP {respMeta.status}
              </span>
              <span className="va-pill va-pill-slate tabular" style={{ fontSize: 11 }}>{respMeta.ms} ms</span>
            </div>
          )}
        </div>
        {respMeta?.traceId && (
          <div style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#64748B" }}>
            X-Request-Id: {respMeta.traceId}（可在「调用日志」按此 TraceID 检索）
          </div>
        )}
        <pre style={{ margin: 0, padding: 14, background: "#0F172A", color: "#E2E8F0", borderRadius: 10, fontSize: 11.5, overflow: "auto", minHeight: 340, maxHeight: 480, whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
          {respBody || "选择左侧模板或从接口目录带入请求，点击「发送调试请求」查看响应与 TraceID"}
        </pre>
      </div>
    </div>
  );
};
