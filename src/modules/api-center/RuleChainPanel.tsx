import React, { useState } from "react";
import { CheckCircle2, ChevronDown, ChevronRight, Copy, ShieldAlert } from "lucide-react";
import { copyToClipboard } from "../../lib/clipboard";
import { RuleChainBundle } from "./apiCenterTypes";
import { JSON_TOKEN_COLOR, tokenizeJson } from "./jsonFormatter";

const MATCHED_BY_LABEL: Record<string, string> = {
  audit_run_id: "精确绑定 (audit_run_id)",
  response_busi_no: "响应单号反查 (VA_run_id)",
  encounter_time_window: "就诊号 + ±30s 时间窗匹配",
  direct_run: "直接关联审核流水"
};

function severityPillCls(sev: string): string {
  const s = (sev || "").toLowerCase();
  if (s === "block" || s === "hard_block" || s === "reject" || s === "error") return "va-pill-red";
  if (s === "warn" || s === "warning" || s === "review") return "va-pill-amber";
  if (s === "pass" || s === "allow" || s === "ok") return "va-pill-emerald";
  return "va-pill-blue";
}

function cardToneCls(sev: string): string {
  const s = (sev || "").toLowerCase();
  if (s === "block" || s === "hard_block" || s === "reject" || s === "error") return "tone-error";
  if (s === "warn" || s === "warning" || s === "review") return "tone-warn";
  return "tone-info";
}

export const RuleChainPanel: React.FC<{
  chain: RuleChainBundle;
  entryLabel?: string;
  httpStatus?: number;
  httpLatencyMs?: number;
  onNotify?: (msg: string, isErr?: boolean) => void;
}> = ({ chain, entryLabel, httpStatus, httpLatencyMs, onNotify }) => {
  const [expandedTraces, setExpandedTraces] = useState<Record<number, boolean>>({});
  const run = chain.audit_run;
  const findings = chain.findings || [];
  const matchedLabel = MATCHED_BY_LABEL[chain.matched_by] || chain.matched_by;

  const toggleTrace = (fid: number) => {
    setExpandedTraces((prev) => ({ ...prev, [fid]: !prev[fid] }));
  };

  const handleCopyTrace = async (jsonStr: string) => {
    const ok = await copyToClipboard(jsonStr);
    onNotify?.(ok ? "已复制原始 eval_trace JSON" : "复制失败，请手动选中", !ok);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* 4-Step Execution & Verdict Overview */}
      <div className="va-rulechain-overview">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>执行与判定链路总览</span>
          <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>
            {matchedLabel}
          </span>
        </div>
        <div className="va-rulechain-steps">
          <div className="va-rulechain-node">
            <div className="va-rulechain-node-k">1. 接口接入 / 触发</div>
            <div className="va-rulechain-node-v" title={entryLabel || run.scene_cn}>
              {entryLabel || run.scene_cn}
            </div>
            <div className="va-rulechain-node-sub tabular">
              {httpStatus != null ? `HTTP ${httpStatus}` : run.visit_no || "审核触发"}
              {httpLatencyMs != null ? ` · ${httpLatencyMs}ms` : ""}
            </div>
          </div>

          <div className="va-rulechain-node">
            <div className="va-rulechain-node-k">2. 审核执行</div>
            <div className="va-rulechain-node-v">AuditRun #{run.id}</div>
            <div className="va-rulechain-node-sub tabular">
              {run.scene_cn} · {run.latency_ms}ms
            </div>
          </div>

          <div className="va-rulechain-node">
            <div className="va-rulechain-node-k">3. 规则命中</div>
            <div className="va-rulechain-node-v tabular">{findings.length} 条违规</div>
            <div className="va-rulechain-node-sub tabular">
              {run.block_count} 阻断 / {run.warn_count} 警告
            </div>
          </div>

          <div className="va-rulechain-node">
            <div className="va-rulechain-node-k">4. 整单判定</div>
            <div style={{ marginTop: 3 }}>
              <span className={`va-pill ${severityPillCls(run.decision)}`} style={{ fontSize: 11, padding: "1px 8px" }}>
                {run.decision_cn}
              </span>
            </div>
            <div className="va-rulechain-node-sub">
              {run.visit_no ? `住院号 ${run.visit_no}` : run.encounter_id ? `ENC #${run.encounter_id}` : "—"}
            </div>
          </div>
        </div>
      </div>

      {/* Zero-hit pass empty state */}
      {findings.length === 0 ? (
        <div
          style={{
            padding: "24px 16px",
            borderRadius: 10,
            border: "1px solid #BBF7D0",
            background: "#F0FDF4",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 6,
            textAlign: "center"
          }}
        >
          <CheckCircle2 size={24} color="#16A34A" />
          <div style={{ fontSize: 13.5, fontWeight: 700, color: "#14532D" }}>全部适用规则校验通过</div>
          <div style={{ fontSize: 12, color: "#166534" }}>
            本次审核（AuditRun #{run.id}）未触发任何违规拦截或预警规则，直接放行。
          </div>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {findings.map((f) => {
            const isOpen = Boolean(expandedTraces[f.finding_id]);
            const hasTrace = f.eval_trace && Object.keys(f.eval_trace).length > 0;
            const traceJson = hasTrace ? JSON.stringify(f.eval_trace, null, 2) : "";
            const traceTokens = isOpen && traceJson ? tokenizeJson(traceJson) : null;

            return (
              <div key={f.finding_id} className={`va-rulechain-card ${cardToneCls(f.severity)}`}>
                {/* ① Triggered Rule Header */}
                <div className="va-rulechain-card-head">
                  <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span className="va-pill va-pill-slate" style={{ fontSize: 10, padding: "1px 6px" }}>
                        ① 触发规则
                      </span>
                      <strong style={{ fontSize: 13, color: "#0F172A" }}>{f.rule_name}</strong>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11, color: "#64748B" }}>
                      {f.rule_code && <code>{f.rule_code}</code>}
                      <span>·</span>
                      <span>{f.rule_track_cn}</span>
                      {f.insur_memo && (
                        <>
                          <span>·</span>
                          <span>{f.insur_memo}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className={`va-pill ${severityPillCls(f.severity)}`} style={{ fontSize: 11, padding: "2px 8px", flexShrink: 0 }}>
                    <ShieldAlert size={11} /> {f.severity_cn}
                  </span>
                </div>

                {/* Involved Item & Amounts */}
                {(f.item_name || f.item_code || f.violation_amount !== "0.00" || f.deduct_amount !== "0.00") && (
                  <div
                    style={{
                      padding: "7px 12px",
                      borderBottom: "1px solid #E2E8F0",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 8,
                      fontSize: 12,
                      background: "#FFFFFF"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ color: "#64748B" }}>涉及项目：</span>
                      <strong style={{ color: "#0F172A" }}>{f.item_name || "—"}</strong>
                      {f.item_code && <code style={{ fontSize: 11, color: "#64748B" }}>({f.item_code})</code>}
                    </div>
                    <div className="tabular" style={{ display: "flex", gap: 12, fontSize: 11.5 }}>
                      <span style={{ color: "#64748B" }}>
                        违规金额 <strong style={{ color: "#0F172A" }}>¥{f.violation_amount}</strong>
                      </span>
                      <span style={{ color: "#64748B" }}>
                        拟扣金额 <strong style={{ color: "#DC2626" }}>¥{f.deduct_amount}</strong>
                      </span>
                    </div>
                  </div>
                )}

                {/* ② Evidence Basis */}
                <div style={{ padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, background: "#FFFFFF" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>② 判断依据</span>
                    {hasTrace && (
                      <button
                        type="button"
                        onClick={() => toggleTrace(f.finding_id)}
                        style={{
                          border: 0,
                          background: "transparent",
                          color: "#0F766E",
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 3,
                          padding: 0
                        }}
                      >
                        {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                        {isOpen ? "收起原始 eval_trace JSON" : "查看原始 eval_trace JSON"}
                      </button>
                    )}
                  </div>

                  {f.evidence_items && f.evidence_items.length > 0 ? (
                    <div className="va-rulechain-ev-table">
                      <div className="va-rulechain-ev-head">
                        <span>核查项</span>
                        <span>数据来源</span>
                        <span>实测与判定依据</span>
                      </div>
                      {f.evidence_items.map((ev, idx) => (
                        <div key={idx} className="va-rulechain-ev-row">
                          <span style={{ fontWeight: 600, color: "#0F172A" }}>
                            {ev.label || ev.field_cn || ev.field || "核查条件"}
                          </span>
                          <span style={{ color: "#64748B", fontSize: 11 }}>{ev.source || "—"}</span>
                          <span style={{ color: "#334155" }}>{ev.detail_cn || ev.detail_raw || "未满足条件"}</span>
                        </div>
                      ))}
                    </div>
                  ) : f.trace_summary_cn ? (
                    <div style={{ fontSize: 12, color: "#334155", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "7px 10px" }}>
                      {f.trace_summary_cn}
                    </div>
                  ) : null}

                  {f.exemption_note_cn && (
                    <div style={{ fontSize: 11.5, color: "#92400E", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "6px 10px" }}>
                      <strong>豁免核验：</strong>{f.exemption_note_cn}
                    </div>
                  )}

                  {f.rule_memo_cn && (
                    <div style={{ fontSize: 12, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "7px 10px", lineHeight: 1.5 }}>
                      <strong style={{ color: "#0F172A" }}>规则说明：</strong>{f.rule_memo_cn}
                    </div>
                  )}

                  {isOpen && hasTrace && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <div style={{ display: "flex", justifyContent: "flex-end" }}>
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          style={{ height: 22, fontSize: 10.5, padding: "0 7px" }}
                          onClick={() => void handleCopyTrace(traceJson)}
                        >
                          <Copy size={10} /> 复制 eval_trace
                        </button>
                      </div>
                      <pre className="va-apilog-code wrap" style={{ maxHeight: 220, fontSize: 11 }}>
                        {traceTokens
                          ? traceTokens.map((tok, idx) => (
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
                          : traceJson}
                      </pre>
                    </div>
                  )}
                </div>

                {/* ③ Verdict & Disposition Footer */}
                <div className="va-rulechain-card-foot">
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ color: "#64748B" }}>③ 判定结果：</span>
                    <strong style={{ color: "#0F172A" }}>{f.severity_cn}</strong>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ color: "#64748B" }}>后续处置：</span>
                    <span className={`va-pill ${f.is_written_off ? "va-pill-emerald" : "va-pill-slate"}`} style={{ fontSize: 10.5, padding: "1px 8px" }}>
                      {f.disposition_cn}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
