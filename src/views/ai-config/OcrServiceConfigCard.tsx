import React, { useEffect, useState } from "react";
import { ScanText } from "lucide-react";
import { apiFetch } from "../../lib/api";

interface OcrProbeResp {
  ok: boolean;
  service_url: string;
  endpoint_checked: string;
  latency_ms: number;
  ocr_state?: string | null;
  backend?: string | null;
  service_profile?: string | null;
  detail: string;
}

interface ConfigSaveResp {
  ocr_service_url?: string | null;
}

export const OcrServiceConfigCard: React.FC<{
  ocrServiceUrl?: string | null;
  onSaved?: (nextUrl: string | null) => void;
  compact?: boolean;
}> = ({ ocrServiceUrl, onSaved, compact = false }) => {
  const [urlInput, setUrlInput] = useState<string>(ocrServiceUrl || "");
  const [busy, setBusy] = useState<"" | "save" | "test" | "clear">("");
  const [msg, setMsg] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [probe, setProbe] = useState<OcrProbeResp | null>(null);

  useEffect(() => {
    setUrlInput(ocrServiceUrl || "");
  }, [ocrServiceUrl]);

  const savedUrl = (ocrServiceUrl || "").trim();
  const isConfigured = savedUrl.length > 0;

  const handleSave = async (nextRaw: string, mode: "save" | "clear") => {
    setBusy(mode);
    setErr("");
    setMsg("");
    try {
      const updated = await apiFetch<ConfigSaveResp>("/api/v1/model-admin/config", {
        method: "PUT",
        body: JSON.stringify({ ocr_service_url: nextRaw.trim() })
      });
      const resolved = updated.ocr_service_url ?? null;
      setUrlInput(resolved || "");
      setProbe(null);
      setMsg(
        resolved
          ? `已保存 OCR 服务地址：${resolved}（即刻热生效）`
          : "已清空 OCR 服务地址，扫描件将跳过自动 OCR"
      );
      onSaved?.(resolved);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存 OCR 服务地址失败");
    } finally {
      setBusy("");
    }
  };

  const handleTest = async () => {
    const candidate = urlInput.trim();
    if (!candidate) {
      setErr("请先填写 OCR 服务地址再执行探活");
      setProbe(null);
      return;
    }
    setBusy("test");
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<OcrProbeResp>("/api/v1/model-admin/ocr/test", {
        method: "POST",
        body: JSON.stringify({ ocr_service_url: candidate })
      });
      setProbe(res);
      if (res.ok) {
        setMsg(`OCR 服务连通性正常（${res.latency_ms}ms）`);
      } else {
        setErr(`OCR 服务探活未通过：${res.detail}`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "OCR 服务探活请求失败");
      setProbe(null);
    } finally {
      setBusy("");
    }
  };

  return (
    <div
      className="va-card"
      style={{
        padding: compact ? "11px 14px" : "14px 16px",
        display: "flex",
        flexDirection: "column",
        gap: compact ? 8 : 10
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap"
        }}
      >
        <div style={{ display: "inline-flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          <ScanText size={15} style={{ color: "#D97706", flexShrink: 0 }} />
          <span style={{ fontSize: compact ? 13 : 13.5, fontWeight: 800, color: "#0F172A" }}>
            OCR 识别服务地址配置
          </span>
          <span
            className={`va-pill ${isConfigured ? "va-pill-emerald" : "va-pill-slate"}`}
            style={{ fontSize: 10.5, padding: "2px 7px" }}
          >
            {isConfigured ? "远程 OCR 已启用" : "未配置独立 OCR"}
          </span>
          {probe && (
            <span
              className={`va-pill ${probe.ok ? "va-pill-emerald" : "va-pill-red"}`}
              style={{ fontSize: 10.5, padding: "2px 7px" }}
              title={probe.detail}
            >
              {probe.ok ? `就绪 ${probe.latency_ms}ms` : "探活失败"}
            </span>
          )}
        </div>
        <span style={{ fontSize: 11, color: "#64748B" }}>
          全模式独立生效 · 默认调用 <code style={{ fontFamily: "ui-monospace, monospace" }}>/ocr/raw-bytes</code> 零落盘识别
        </span>
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: compact ? "nowrap" : "wrap" }}>
        <input
          className="va-ai-input"
          style={{ flex: 1, minWidth: 220, height: 32, fontFamily: "ui-monospace, monospace", fontSize: 12 }}
          value={urlInput}
          placeholder="http://192.168.111.115:8000"
          onChange={(e) => setUrlInput(e.target.value)}
        />
        <button
          type="button"
          className="va-btn va-btn-sm"
          style={{ height: 32, flexShrink: 0 }}
          disabled={busy !== ""}
          onClick={() => void handleTest()}
        >
          {busy === "test" ? "探活中..." : "连通性探活"}
        </button>
        <button
          type="button"
          className="va-btn va-btn-sm va-btn-accent"
          style={{ height: 32, flexShrink: 0 }}
          disabled={busy !== ""}
          onClick={() => void handleSave(urlInput, "save")}
        >
          {busy === "save" ? "保存中..." : "保存配置"}
        </button>
        {isConfigured && (
          <button
            type="button"
            className="va-btn va-btn-sm"
            style={{ height: 32, flexShrink: 0 }}
            disabled={busy !== ""}
            onClick={() => void handleSave("", "clear")}
          >
            {busy === "clear" ? "清空中..." : "清空回退本地"}
          </button>
        )}
      </div>

      <div style={{ fontSize: 11.5, color: "#64748B", lineHeight: 1.5 }}>
        填写 <code style={{ fontFamily: "ui-monospace, monospace" }}>img-tools-rust</code> 服务 Base URL（如{" "}
        <code style={{ fontFamily: "ui-monospace, monospace" }}>http://192.168.111.115:8000</code>
        ），也可直接填写完整端点（如 <code style={{ fontFamily: "ui-monospace, monospace" }}>/ocr/text</code>）。
        在「无 AI 纯规则 / 内网私有 / 公网在线」三种模式下均独立生效，不影响向量索引或 403/409 门禁。
      </div>

      {probe && (
        <div
          style={{
            padding: "7px 10px",
            borderRadius: 8,
            fontSize: 11.5,
            background: probe.ok ? "#ECFDF5" : "#FEF2F2",
            border: `1px solid ${probe.ok ? "#A7F3D0" : "#FECACA"}`,
            color: probe.ok ? "#065F46" : "#991B1B",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap"
          }}
        >
          <span>
            <strong>{probe.ok ? "探活通过" : "探活异常"}</strong>：{probe.detail}
            {probe.ocr_state ? ` · state=${probe.ocr_state}` : ""}
            {probe.backend ? ` · backend=${probe.backend}` : ""}
            {probe.service_profile ? ` · profile=${probe.service_profile}` : ""}
          </span>
          {probe.endpoint_checked && (
            <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, opacity: 0.85 }}>
              {probe.endpoint_checked} · {probe.latency_ms}ms
            </span>
          )}
        </div>
      )}

      {(msg || err) && !probe && (
        <div
          style={{
            padding: "6px 10px",
            borderRadius: 8,
            fontSize: 11.5,
            background: err ? "#FEF2F2" : "#ECFDF5",
            border: `1px solid ${err ? "#FECACA" : "#A7F3D0"}`,
            color: err ? "#B91C1C" : "#047857",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8
          }}
        >
          <span>{err || msg}</span>
          <button
            type="button"
            onClick={() => {
              setErr("");
              setMsg("");
            }}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit", fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
};
