import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bug,
  Copy,
  ExternalLink,
  Filter,
  GitBranch,
  Terminal,
  WrapText,
  X
} from "lucide-react";
import { copyToClipboard } from "../../lib/clipboard";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  ApiCategoryMeta,
  ApiLogDetail,
  ApiLogSource,
  EXPOSURE_LABEL,
  RuleChainBundle,
  methodBadgeStyle
} from "./apiCenterTypes";
import { JSON_TOKEN_COLOR, tokenizeJson, tryPrettyPayload } from "./jsonFormatter";
import { RuleChainPanel } from "./RuleChainPanel";

const PATROL_LABEL_MAP: Record<string, { label: string; pillCls: string }> = {
  "patrol.incremental_done": { label: "增量巡检", pillCls: "va-pill-blue" },
  "patrol.full_done": { label: "全院兜底", pillCls: "va-pill-blue" },
  "patrol.single_done": { label: "单患者巡检", pillCls: "va-pill-blue" },
  "patrol.retry_done": { label: "失败队列重试", pillCls: "va-pill-amber" },
  "patrol.compensate_2302_done": { label: "2302撤销补偿", pillCls: "va-pill-amber" },
  "patrol.retry_writebacks_done": { label: "HIS回写补偿", pillCls: "va-pill-amber" },
  "patrol.health_alert": { label: "巡检健康告警", pillCls: "va-pill-red" },
  "catalog.sync_done": { label: "目录增量同步", pillCls: "va-pill-emerald" }
};

function httpStatusPillClass(status: number, isSuccess?: boolean): string {
  if (status >= 500) return "va-pill-red";
  if (status >= 400) return "va-pill-amber";
  if (status >= 300) return "va-pill-blue";
  if (status >= 200 || isSuccess) return "va-pill-emerald";
  return "va-pill-slate";
}

function decisionPillClass(val: string): string {
  const s = val.toLowerCase();
  if (s === "pass" || s === "allow" || s === "ok" || s === "success" || s === "succeeded") return "va-pill-emerald";
  if (s === "block" || s === "reject" || s === "hard_block" || s === "deny" || s === "error" || s === "failed") return "va-pill-red";
  if (s === "warn" || s === "review" || s === "warning" || s === "pending") return "va-pill-amber";
  return "va-pill-slate";
}

function buildCurlCommand(log: ApiLogDetail): string {
  const method = (log.method || "GET").toUpperCase();
  const basePath = log.raw_path || "/";
  const query = (log.query || "").trim();
  const fullPath = query && !basePath.includes("?") ? `${basePath}?${query}` : basePath;
  const origin = typeof window !== "undefined" ? window.location.origin : "http://<host>:8090";
  const url = `${origin}${fullPath}`;
  const reqBody = (log.request_summary || "").trim();
  const isXml = reqBody.startsWith("<");
  const lines = [`curl -X ${method} "${url}"`];
  if (log.trace_id) {
    lines[lines.length - 1] += " \\";
    lines.push(`  -H "X-Request-Id: ${log.trace_id}"`);
  }
  if (method !== "GET" && method !== "DELETE" && reqBody && reqBody !== "[binary payload omitted]") {
    lines[lines.length - 1] += " \\";
    lines.push(`  -H "Content-Type: ${isXml ? "application/xml" : "application/json"}" \\`);
    lines.push(`  -d '${reqBody.replace(/'/g, "'\"'\"'")}'`);
  }
  return lines.join("\n");
}

const SOURCE_META: Record<ApiLogSource, string> = {
  http: "HTTP 调用详情",
  audit_run: "审核运行流水详情",
  insur_txn: "国家医保交易详情",
  llm: "AI 模型出站详情",
  patrol: "巡检与调度任务详情"
};

export interface QuickFilterPatch {
  traceId?: string;
  visitNo?: string;
  fnCode?: string;
  endpointKey?: string;
  switchToHttp?: boolean;
}

export const ApiLogDetailDrawer: React.FC<{
  source: ApiLogSource;
  httpDetail: ApiLogDetail | null;
  httpLoading: boolean;
  multiRow: Record<string, unknown> | null;
  auditRunChain?: RuleChainBundle | null;
  auditRunChainLoading?: boolean;
  categories: ApiCategoryMeta[];
  currentIndex: number;
  totalInPage: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onReplayToDebugger?: (log: ApiLogDetail) => void;
  onQuickFilter: (patch: QuickFilterPatch) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}> = ({
  source,
  httpDetail,
  httpLoading,
  multiRow,
  auditRunChain,
  auditRunChainLoading,
  categories,
  currentIndex,
  totalInPage,
  onPrev,
  onNext,
  onClose,
  onReplayToDebugger,
  onQuickFilter,
  onNotify
}) => {
  const [innerTab, setInnerTab] = useState<"chain" | "payload" | "linked">("payload");
  const [pretty, setPretty] = useState(true);
  const [wrapText, setWrapText] = useState(true);
  const [rawAuditJsonOpen, setRawAuditJsonOpen] = useState(false);

  const isOpen = source === "http" ? Boolean(httpDetail || httpLoading) : Boolean(multiRow);

  useEffect(() => {
    if (source === "http" && httpDetail?.rule_chain) {
      setInnerTab("chain");
    } else {
      setInnerTab("payload");
    }
    setRawAuditJsonOpen(false);
  }, [source, httpDetail?.id, Boolean(httpDetail?.rule_chain), multiRow?.id]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      const tag = (document.activeElement?.tagName || "").toUpperCase();
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowUp" && currentIndex > 0) {
        e.preventDefault();
        onPrev();
      } else if (e.key === "ArrowDown" && currentIndex >= 0 && currentIndex < totalInPage - 1) {
        e.preventDefault();
        onNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, currentIndex, totalInPage, onPrev, onNext, onClose]);

  const categoryLabelMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of categories) m[c.code] = c.label;
    return m;
  }, [categories]);

  const handleCopy = async (text: string, label: string) => {
    const ok = await copyToClipboard(text);
    onNotify(ok ? `已复制${label}` : `复制${label}失败，请手动选中`, !ok);
  };

  if (!isOpen) return null;

  const canPrev = currentIndex > 0;
  const canNext = currentIndex >= 0 && currentIndex < totalInPage - 1;

  const linkedTotal = httpDetail?.linked
    ? httpDetail.linked.audit_runs.length +
      httpDetail.linked.insur_txns.length +
      httpDetail.linked.llm_calls.length +
      httpDetail.linked.biz_events.length
    : 0;

  const renderCodeBlock = (title: string, raw: string | null | undefined, color = "#E2E8F0") => {
    const rawStr = raw ?? "";
    const fmt = pretty
      ? tryPrettyPayload(rawStr)
      : { text: rawStr, lang: "text" as const, truncated: rawStr.trim().endsWith("...[truncated]") };
    const charLen = rawStr.length;
    const isJsonHighlight = pretty && fmt.lang === "json" && fmt.text.length > 0;
    const tokens = isJsonHighlight ? tokenizeJson(fmt.text) : null;
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>{title}</span>
            <span className="va-pill va-pill-slate" style={{ fontSize: 10, padding: "1px 6px" }}>
              {charLen > 0 ? `${charLen} 字符` : "空"}
            </span>
            {charLen > 0 && fmt.lang !== "text" && pretty && (
              <span className="va-pill va-pill-emerald" style={{ fontSize: 10, padding: "1px 6px" }}>
                {fmt.lang.toUpperCase()}
              </span>
            )}
            {fmt.truncated && (
              <span className="va-pill va-pill-amber" style={{ fontSize: 10, padding: "1px 6px" }}>
                已截断
              </span>
            )}
          </div>
          {charLen > 0 && (
            <button
              type="button"
              className="va-btn va-btn-sm"
              style={{ height: 24, fontSize: 11, padding: "0 8px" }}
              onClick={() => void handleCopy(fmt.text, title)}
            >
              <Copy size={11} /> 复制
            </button>
          )}
        </div>
        <pre className={`va-apilog-code ${wrapText ? "wrap" : "nowrap"}`} style={{ color }}>
          {tokens
            ? tokens.map((tok, idx) => (
                <span
                  key={idx}
                  style={{
                    color: JSON_TOKEN_COLOR[tok.type],
                    fontStyle: tok.type === "truncated" ? "italic" : undefined
                  }}
                >
                  {tok.value}
                </span>
              ))
            : fmt.text || "（未采集或为空）"}
        </pre>
      </div>
    );
  };

  const renderPayloadControls = () => (
    <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
      <button
        type="button"
        className={`va-btn va-btn-sm ${pretty ? "va-btn-soft" : ""}`}
        style={{ height: 24, fontSize: 11, padding: "0 8px" }}
        onClick={() => setPretty((v) => !v)}
      >
        {pretty ? "已格式化" : "原始文本"}
      </button>
      <button
        type="button"
        className={`va-btn va-btn-sm ${wrapText ? "va-btn-soft" : ""}`}
        style={{ height: 24, fontSize: 11, padding: "0 8px" }}
        onClick={() => setWrapText((v) => !v)}
      >
        <WrapText size={11} /> {wrapText ? "换行" : "不换行"}
      </button>
    </div>
  );

  const renderHttpBody = () => {
    if (httpLoading && !httpDetail) {
      return (
        <div style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          {[1, 2, 3].map((k) => (
            <div key={k} style={{ height: k === 3 ? 160 : 54, borderRadius: 10, background: "#F1F5F9" }} />
          ))}
        </div>
      );
    }
    if (!httpDetail) return null;
    const ms = methodBadgeStyle(httpDetail.method || "GET");
    const catLabel = categoryLabelMap[httpDetail.category_code] || httpDetail.category_code;
    const hasErr = !httpDetail.is_success || Boolean(httpDetail.error_message);

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {hasErr && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 9,
              padding: "10px 12px",
              borderRadius: 10,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#991B1B",
              fontSize: 12.5
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700 }}>
                异常响应 {httpDetail.biz_code ? `· ${httpDetail.biz_code}` : `· HTTP ${httpDetail.http_status}`}
              </div>
              <div style={{ marginTop: 2, wordBreak: "break-word" }}>
                {httpDetail.error_message || "本次调用返回非成功状态码，请结合下方报文排查。"}
              </div>
            </div>
          </div>
        )}

        {/* 4 Metadata Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <div className="va-card" style={{ padding: "10px 12px", background: "#F8FAFC", boxShadow: "none" }}>
            <div style={{ fontSize: 11, color: "#64748B" }}>HTTP 状态 / 业务码</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
              <span className={`va-pill ${httpStatusPillClass(httpDetail.http_status, httpDetail.is_success)}`} style={{ fontSize: 11.5, padding: "2px 8px" }}>
                {httpDetail.http_status}
              </span>
              <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, fontWeight: 700, color: "#0F172A" }}>
                {httpDetail.biz_code || "—"}
              </span>
            </div>
          </div>

          <div className="va-card" style={{ padding: "10px 12px", background: "#F8FAFC", boxShadow: "none" }}>
            <div style={{ fontSize: 11, color: "#64748B" }}>响应耗时</div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
              <span className="tabular" style={{ fontSize: 15, fontWeight: 800, color: httpDetail.is_slow ? "#D97706" : "#0F172A" }}>
                {httpDetail.latency_ms} ms
              </span>
              {httpDetail.is_slow && (
                <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "1px 6px" }}>慢请求</span>
              )}
            </div>
          </div>

          <div className="va-card" style={{ padding: "10px 12px", background: "#F8FAFC", boxShadow: "none" }}>
            <div style={{ fontSize: 11, color: "#64748B" }}>业务锚点（点击快捷筛选）</div>
            <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4, flexWrap: "wrap" }}>
              {httpDetail.visit_no ? (
                <button
                  type="button"
                  className="va-pill va-pill-blue"
                  style={{ fontSize: 11, padding: "1px 7px", cursor: "pointer" }}
                  onClick={() => onQuickFilter({ visitNo: httpDetail.visit_no })}
                  title="按就诊号筛选"
                >
                  {httpDetail.visit_no}
                </button>
              ) : null}
              {httpDetail.fn_code ? (
                <button
                  type="button"
                  className="va-pill va-pill-slate"
                  style={{ fontSize: 11, padding: "1px 7px", cursor: "pointer" }}
                  onClick={() => onQuickFilter({ fnCode: httpDetail.fn_code })}
                  title="按 FNCode 筛选"
                >
                  FN{httpDetail.fn_code}
                </button>
              ) : null}
              {httpDetail.encounter_id != null && (
                <span className="va-pill va-pill-indigo" style={{ fontSize: 11, padding: "1px 7px" }}>
                  ENC #{httpDetail.encounter_id}
                </span>
              )}
              {!httpDetail.visit_no && !httpDetail.fn_code && httpDetail.encounter_id == null && (
                <span style={{ fontSize: 12, color: "#94A3B8" }}>—</span>
              )}
            </div>
          </div>

          <div className="va-card" style={{ padding: "10px 12px", background: "#F8FAFC", boxShadow: "none" }}>
            <div style={{ fontSize: 11, color: "#64748B" }}>调用方 / 客户端 IP</div>
            <div style={{ marginTop: 4, fontSize: 12, color: "#0F172A", fontWeight: 600, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {String(httpDetail.actor_id || "").startsWith("app:") && (
                <span className="va-pill va-pill-emerald" style={{ fontSize: 10, padding: "1px 5px" }}>外部系统</span>
              )}
              <span>{httpDetail.actor_name || httpDetail.actor_id || "—"}</span>
              <span style={{ color: "#64748B", fontWeight: 400, fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
                {httpDetail.client_ip || "—"}
              </span>
            </div>
          </div>
        </div>

        {/* Route & Trace Bar */}
        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 7, fontSize: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, fontWeight: 800, padding: "2px 6px", borderRadius: 5, background: ms.bg, color: ms.color }}>
              {httpDetail.method}
            </span>
            <code style={{ fontSize: 12, fontWeight: 600, color: "#0F172A", wordBreak: "break-all" }}>
              {httpDetail.raw_path}
              {httpDetail.query ? `?${httpDetail.query}` : ""}
            </code>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
            <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 6px" }}>{catLabel}</span>
            <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 6px" }}>
              {EXPOSURE_LABEL[httpDetail.exposure_level] || httpDetail.exposure_level}
            </span>
            {httpDetail.endpoint_key && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ height: 22, fontSize: 11, padding: "0 7px" }}
                onClick={() => onQuickFilter({ endpointKey: httpDetail.endpoint_key })}
              >
                <Filter size={10} /> 仅看该接口
              </button>
            )}
          </div>
          {httpDetail.trace_id && (
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", borderTop: "1px dashed #E2E8F0", paddingTop: 6 }}>
              <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#475569", wordBreak: "break-all" }}>
                TraceID: <strong style={{ color: "#0F172A" }}>{httpDetail.trace_id}</strong>
              </span>
              <div style={{ display: "flex", gap: 5 }}>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ height: 22, fontSize: 10.5, padding: "0 7px" }}
                  onClick={() => void handleCopy(httpDetail.trace_id, "TraceID")}
                >
                  <Copy size={10} /> 复制
                </button>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ height: 22, fontSize: 10.5, padding: "0 7px" }}
                  onClick={() => onQuickFilter({ traceId: httpDetail.trace_id })}
                >
                  <Filter size={10} /> 按 TraceID 筛选
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Inner Tabs */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div className="va-seg">
            {httpDetail.rule_chain && (
              <button
                type="button"
                className={`va-seg-btn ${innerTab === "chain" ? "active" : ""}`}
                onClick={() => setInnerTab("chain")}
              >
                规则判定链 ({httpDetail.rule_chain.findings.length})
              </button>
            )}
            <button
              type="button"
              className={`va-seg-btn ${innerTab === "payload" ? "active" : ""}`}
              onClick={() => setInnerTab("payload")}
            >
              请求 / 响应报文
            </button>
            <button
              type="button"
              className={`va-seg-btn ${innerTab === "linked" ? "active" : ""}`}
              onClick={() => setInnerTab("linked")}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <GitBranch size={12} /> 全链路关联流水 ({linkedTotal})
              </span>
            </button>
          </div>
          {innerTab === "payload" && renderPayloadControls()}
        </div>

        {innerTab === "chain" && httpDetail.rule_chain ? (
          <RuleChainPanel
            chain={httpDetail.rule_chain}
            entryLabel={httpDetail.raw_path}
            httpStatus={httpDetail.http_status}
            httpLatencyMs={httpDetail.latency_ms}
            onNotify={onNotify}
          />
        ) : innerTab === "payload" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {renderCodeBlock("脱敏请求摘要（Request）", httpDetail.request_summary, "#E2E8F0")}
            {renderCodeBlock("脱敏响应摘要（Response）", httpDetail.response_summary, "#A7F3D0")}
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {linkedTotal === 0 ? (
              <div style={{ padding: 28, textAlign: "center", background: "#F8FAFC", border: "1px dashed #CBD5E1", borderRadius: 10, color: "#64748B", fontSize: 12.5 }}>
                未发现关联的下游审核运行、医保交易、AI 出站或业务审计事件。
              </div>
            ) : (
              <>
                {(httpDetail.linked?.audit_runs || []).length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      审核运行（{httpDetail.linked!.audit_runs.length}）
                    </div>
                    {httpDetail.linked!.audit_runs.map((ar) => (
                      <div key={ar.id} style={{ padding: "8px 11px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, color: "#0F172A" }}>#{ar.id}</span>
                          <code style={{ fontSize: 11.5 }}>{ar.scene}</code>
                          <span className={`va-pill ${decisionPillClass(ar.decision)}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>{ar.decision}</span>
                          <span style={{ color: "#64748B", fontSize: 11 }}>命中 {ar.rule_hit_count} 条规则</span>
                        </div>
                        <div className="tabular" style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>
                          {ar.latency_ms} ms · {formatLocalDateTime(ar.created_at, { includeYear: false })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(httpDetail.linked?.insur_txns || []).length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      国家医保交易（{httpDetail.linked!.insur_txns.length}）
                    </div>
                    {httpDetail.linked!.insur_txns.map((tx) => (
                      <div key={tx.id} style={{ padding: "8px 11px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, color: "#0F172A" }}>#{tx.id}</span>
                          <code style={{ fontSize: 11.5, fontWeight: 700 }}>{tx.txn_code}</code>
                          <span className={`va-pill ${decisionPillClass(tx.status)}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>{tx.status}</span>
                          <span className="tabular" style={{ fontWeight: 600 }}>¥{tx.total_amount}</span>
                        </div>
                        <div className="tabular" style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>
                          {formatLocalDateTime(tx.created_at, { includeYear: false })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(httpDetail.linked?.llm_calls || []).length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      AI 模型出站 ±10s（{httpDetail.linked!.llm_calls.length}）
                    </div>
                    {httpDetail.linked!.llm_calls.map((lg) => (
                      <div key={lg.id} style={{ padding: "8px 11px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, color: "#0F172A" }}>#{lg.id}</span>
                          <code style={{ fontSize: 11.5 }}>{lg.scene_code}</code>
                          <span style={{ fontSize: 11.5, color: "#475569" }}>{lg.model_name}</span>
                          <span className={`va-pill ${lg.deid_applied ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 10, padding: "1px 6px" }}>
                            {lg.deid_applied ? "已脱敏" : "直连"}
                          </span>
                          <span className={`va-pill ${decisionPillClass(lg.status)}`} style={{ fontSize: 10, padding: "1px 6px" }}>
                            {lg.status}
                          </span>
                        </div>
                        <div className="tabular" style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>
                          {lg.latency_ms} ms · {formatLocalDateTime(lg.created_at, { includeYear: false })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {(httpDetail.linked?.biz_events || []).length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      业务审计事件（{httpDetail.linked!.biz_events.length}）
                    </div>
                    {httpDetail.linked!.biz_events.map((ev) => (
                      <div key={ev.id} style={{ padding: "8px 11px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 700, color: "#0F172A" }}>#{ev.id}</span>
                          <code style={{ fontSize: 11.5 }}>{ev.event_type}</code>
                          <span style={{ color: "#64748B", fontSize: 11 }}>{ev.actor_name || "—"}</span>
                        </div>
                        <div className="tabular" style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>
                          {formatLocalDateTime(ev.created_at, { includeYear: false })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderMultiSourceBody = () => {
    if (!multiRow) return null;
    const errMsg = String(multiRow.error_message || "");
    const skippedReason = String(multiRow.skipped_reason || "");

    const metaCards: Array<{ label: string; value: React.ReactNode }> = [];
    if (source === "audit_run") {
      metaCards.push(
        { label: "就诊 ID", value: <strong>{String(multiRow.encounter_id ?? "—")}</strong> },
        { label: "审核场景", value: <code>{String(multiRow.scene || "—")}</code> },
        {
          label: "判定结论",
          value: (
            <span className={`va-pill ${decisionPillClass(String(multiRow.decision || ""))}`} style={{ fontSize: 11 }}>
              {String(multiRow.decision || "—")}
            </span>
          )
        },
        { label: "命中规则 / 耗时", value: <span className="tabular"><strong>{String(multiRow.rule_hit_count ?? 0)}</strong> 条 · {String(multiRow.latency_ms ?? 0)} ms</span> }
      );
    } else if (source === "insur_txn") {
      metaCards.push(
        { label: "国家医保交易码", value: <code style={{ fontWeight: 800, fontSize: 13 }}>{String(multiRow.txn_code || "—")}</code> },
        {
          label: "交易状态",
          value: (
            <span className={`va-pill ${decisionPillClass(String(multiRow.status || ""))}`} style={{ fontSize: 11 }}>
              {String(multiRow.status || "—")}
            </span>
          )
        },
        { label: "涉及金额", value: <strong className="tabular">¥{String(multiRow.total_amount ?? "0.00")}</strong> },
        { label: "幂等键 / 就诊ID", value: <span style={{ fontSize: 11, fontFamily: "ui-monospace, monospace" }}>{String(multiRow.idempotency_key || "—")} · ENC {String(multiRow.encounter_id ?? "—")}</span> }
      );
    } else if (source === "llm") {
      const pTok = Number(multiRow.prompt_tokens || 0);
      const cTok = Number(multiRow.completion_tokens || 0);
      metaCards.push(
        { label: "场景 / 供应商", value: <span><code>{String(multiRow.scene_code || "—")}</code> · {String(multiRow.provider_code || "—")}</span> },
        { label: "模型名称", value: <strong>{String(multiRow.model_name || "—")}</strong> },
        {
          label: "脱敏与状态",
          value: (
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              <span className={`va-pill ${multiRow.deid_applied ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 10.5 }}>
                {multiRow.deid_applied ? "已脱敏" : "直连"}
              </span>
              <span className={`va-pill ${decisionPillClass(String(multiRow.status || ""))}`} style={{ fontSize: 10.5 }}>
                {String(multiRow.status || "—")}
              </span>
            </div>
          )
        },
        { label: "Tokens / 耗时", value: <span className="tabular"><strong>{pTok + cTok}</strong> ({pTok}+{cTok}) · {String(multiRow.latency_ms ?? 0)} ms</span> }
      );
    } else if (source === "patrol") {
      const evType = String(multiRow.event_type || "");
      const meta = PATROL_LABEL_MAP[evType] || { label: evType || "巡检任务", pillCls: "va-pill-slate" };
      metaCards.push(
        {
          label: "任务类型",
          value: (
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <span className={`va-pill ${meta.pillCls}`} style={{ fontSize: 11 }}>{meta.label}</span>
              <code style={{ fontSize: 10.5, color: "#64748B" }}>{evType}</code>
            </div>
          )
        },
        {
          label: "运行模式 / 耗时",
          value: (
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <span className={`va-pill ${multiRow.dry_run ? "va-pill-slate" : "va-pill-emerald"}`} style={{ fontSize: 10.5 }}>
                {multiRow.dry_run ? "演练" : "实跑"}
              </span>
              <span className="tabular">{String(multiRow.duration_ms ?? 0)} ms</span>
            </div>
          )
        },
        {
          label: "扫描 / 实审 / 命中 / 销账 / 失败",
          value: (
            <span className="tabular">
              {String(multiRow.scanned ?? 0)} / {String(multiRow.checked_encounters ?? 0)} / {String(multiRow.total_findings ?? 0)} / {String(multiRow.written_off_count ?? 0)} /{" "}
              <strong style={{ color: Number(multiRow.failed || 0) > 0 ? "#DC2626" : undefined }}>
                {String(multiRow.failed ?? 0)}
              </strong>
            </span>
          )
        },
        { label: "执行者", value: <span>{String(multiRow.actor_name || multiRow.actor_id || "—")}</span> }
      );
    }

    const visitNo = String(multiRow.visit_no || "");

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {errMsg && (
          <div style={{ padding: "10px 12px", borderRadius: 10, background: "#FEF2F2", border: "1px solid #FECACA", color: "#991B1B", fontSize: 12.5, display: "flex", gap: 8 }}>
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ wordBreak: "break-word" }}>{errMsg}</div>
          </div>
        )}
        {skippedReason && (
          <div style={{ padding: "9px 12px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12 }}>
            跳过原因：{skippedReason}
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {metaCards.map((c) => (
            <div key={c.label} className="va-card" style={{ padding: "10px 12px", background: "#F8FAFC", boxShadow: "none" }}>
              <div style={{ fontSize: 11, color: "#64748B" }}>{c.label}</div>
              <div style={{ marginTop: 4, fontSize: 12.5, color: "#0F172A" }}>{c.value}</div>
            </div>
          ))}
        </div>

        {source === "patrol" && visitNo && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "9px 12px", background: "#F0FDFA", border: "1px solid #99F6E4", borderRadius: 10, fontSize: 12 }}>
            <span>
              关联住院号：<code style={{ fontWeight: 700, color: "#0F766E" }}>{visitNo}</code>
            </span>
            <button
              type="button"
              className="va-btn va-btn-sm va-btn-accent"
              onClick={() => onQuickFilter({ visitNo, switchToHttp: true })}
            >
              <ExternalLink size={12} /> 查看该住院号 HTTP 日志
            </button>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end" }}>{renderPayloadControls()}</div>

        {source === "insur_txn" && (
          <>
            {renderCodeBlock("脱敏请求摘要（Request）", String(multiRow.request_preview || ""), "#E2E8F0")}
            {renderCodeBlock("脱敏响应摘要（Response）", String(multiRow.response_preview || ""), "#A7F3D0")}
          </>
        )}
        {source === "llm" && renderCodeBlock("脱敏提示词摘要（Masked Prompt）", String(multiRow.request_masked_preview || ""), "#E2E8F0")}
        {source === "patrol" && renderCodeBlock("任务汇总 JSON（Summary）", JSON.stringify(multiRow.summary || multiRow, null, 2), "#E2E8F0")}
        {source === "audit_run" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {auditRunChainLoading ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ height: 84, borderRadius: 10, background: "#F1F5F9" }} />
                <div style={{ height: 140, borderRadius: 10, background: "#F1F5F9" }} />
              </div>
            ) : auditRunChain ? (
              <RuleChainPanel chain={auditRunChain} onNotify={onNotify} />
            ) : (
              <div style={{ padding: 14, borderRadius: 10, border: "1px dashed #CBD5E1", background: "#F8FAFC", fontSize: 12, color: "#64748B", textAlign: "center" }}>
                暂未获取到该审核运行的规则判定链明细
              </div>
            )}
            <div style={{ borderTop: "1px dashed #E2E8F0", paddingTop: 10 }}>
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={() => setRawAuditJsonOpen((v) => !v)}
              >
                {rawAuditJsonOpen ? "收起原始审核记录 JSON" : "展开原始审核记录 JSON"}
              </button>
              {rawAuditJsonOpen && (
                <div style={{ marginTop: 8 }}>
                  {renderCodeBlock("完整审核记录 JSON", JSON.stringify(multiRow, null, 2), "#E2E8F0")}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeId = source === "http" ? httpDetail?.id : multiRow?.id;
  const activeTime = source === "http" ? httpDetail?.created_at : (multiRow?.created_at as string | null | undefined);

  return (
    <div className="modal-backdrop" style={{ justifyContent: "flex-end", padding: 0, zIndex: 90 }} onClick={onClose}>
      <div className="va-apilog-drawer-shell" onClick={(e) => e.stopPropagation()}>
        {/* Sticky Header */}
        <div
          style={{
            padding: "13px 18px",
            borderBottom: "1px solid #E6EAF2",
            background: "#FFFFFF",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
            flexShrink: 0
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
              <span style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
                {SOURCE_META[source]} {activeId != null ? `#${String(activeId)}` : ""}
              </span>
              {source === "http" && httpDetail && (
                <span className={`va-pill ${httpStatusPillClass(httpDetail.http_status, httpDetail.is_success)}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                  {httpDetail.http_status}
                </span>
              )}
              {source === "http" && httpDetail?.rule_chain && (
                <span className={`va-pill ${decisionPillClass(httpDetail.rule_chain.audit_run.decision)}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                  {httpDetail.rule_chain.audit_run.decision_cn}
                </span>
              )}
            </div>
            <div className="tabular" style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
              {formatLocalDateTime(activeTime)}
              {totalInPage > 0 && currentIndex >= 0 ? ` · 第 ${currentIndex + 1} / ${totalInPage} 条（↑↓ 切换，Esc 关闭）` : ""}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            <button
              type="button"
              className="va-icon-btn"
              disabled={!canPrev}
              onClick={onPrev}
              title="上一条（↑）"
            >
              <ArrowUp size={15} />
            </button>
            <button
              type="button"
              className="va-icon-btn"
              disabled={!canNext}
              onClick={onNext}
              title="下一条（↓）"
            >
              <ArrowDown size={15} />
            </button>

            {source === "http" && httpDetail && (
              <>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  onClick={() => void handleCopy(buildCurlCommand(httpDetail), "cURL 命令")}
                >
                  <Terminal size={12} /> 复制 cURL
                </button>
                {onReplayToDebugger && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    onClick={() => {
                      onReplayToDebugger(httpDetail);
                      onClose();
                    }}
                  >
                    <Bug size={12} /> 载入联调台
                  </button>
                )}
              </>
            )}

            <button type="button" className="va-icon-btn" onClick={onClose} title="关闭（Esc）">
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div style={{ flex: 1, overflowY: "auto", padding: 18 }}>
          {source === "http" ? renderHttpBody() : renderMultiSourceBody()}
        </div>
      </div>
    </div>
  );
};
