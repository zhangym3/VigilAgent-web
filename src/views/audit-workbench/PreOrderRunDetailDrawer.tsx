import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  FileText,
  History,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  X,
  XCircle,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  PreOrderRunDetailFinding,
  PreOrderRunDetailResp,
  fmtMoney,
  summarizeEvalTrace,
} from "./auditTypes";

type DetailTab = "findings" | "order_items" | "clinical" | "trail";

const DECISION_META: Record<string, { label: string; cls: string }> = {
  block: { label: "硬阻断", cls: "pill-red" },
  violation: { label: "硬阻断", cls: "pill-red" },
  self_pay: { label: "转自费", cls: "pill-amber" },
  confirm: { label: "医生确认", cls: "pill-amber" },
  warn: { label: "软预警", cls: "pill-blue" },
  info: { label: "告知提示", cls: "pill-blue" },
  pass: { label: "放行", cls: "pill-green" },
};

const HANDLE_STATUS_META: Record<string, { label: string; cls: string }> = {
  open: { label: "待处理", cls: "pill-amber" },
  partial: { label: "部分已处理", cls: "pill-blue" },
  his_reverified_pass: { label: "HIS重验通过", cls: "pill-green" },
  manual_passed: { label: "登记通过", cls: "pill-green" },
  manual_self_pay: { label: "登记·转自费", cls: "pill-purple" },
  handled: { label: "已处理", cls: "pill-green" },
  none: { label: "无拦截", cls: "pill" },
};

const RESULT_CODE_BADGE: Record<number, { cls: string }> = {
  0: { cls: "pill-red" },
  1: { cls: "pill-green" },
  2: { cls: "pill-amber" },
  3: { cls: "pill-purple" },
  4: { cls: "pill-blue" },
  8: { cls: "pill-amber" },
};

function formatPayType(pt: string | null | undefined): string {
  if (pt === "1") return "甲类";
  if (pt === "2") return "乙类";
  if (pt === "3") return "丙类";
  return pt || "—";
}

function findingStatusLabel(f: PreOrderRunDetailFinding): string {
  if (!f.is_written_off) return "待处理";
  if (f.handle_method_label) return f.handle_method_label;
  if (f.writeoff_reason === "pre_order_his_reverify_passed") return "HIS重验通过";
  if (f.writeoff_reason === "pre_order_manual_pass") return "登记通过";
  if (f.writeoff_reason === "pre_order_manual_self_pay") return "登记·转自费";
  return "已核销";
}

export interface PreOrderRunDetailDrawerProps {
  open: boolean;
  runId: number | null;
  initialFindingId?: number | null;
  refreshKey?: number;
  isAuditor: boolean;
  busyKey?: string;
  onClose: () => void;
  onReverify?: (opts: {
    encounterId: number;
    auditRunId?: number;
    findingIds?: number[];
    key: string;
  }) => void;
  onManualPass?: (opts: {
    encounterId: number;
    auditRunId?: number;
    findingIds?: number[];
    label: string;
    itemCount: number;
  }) => void;
  onRevokePass?: (encounterId: number, findingId: number, key: string) => void;
  onOpenWorkbench?: (encounterId: number) => void;
  onOpenWiki?: (pageId: number) => void;
}

export const PreOrderRunDetailDrawer: React.FC<PreOrderRunDetailDrawerProps> = ({
  open,
  runId,
  initialFindingId = null,
  refreshKey = 0,
  isAuditor,
  busyKey = "",
  onClose,
  onReverify,
  onManualPass,
  onRevokePass,
  onOpenWorkbench,
  onOpenWiki,
}) => {
  const [tab, setTab] = useState<DetailTab>("findings");
  const [data, setData] = useState<PreOrderRunDetailResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [expandedDocIds, setExpandedDocIds] = useState<Record<number, boolean>>({});
  const highlightedRef = useRef<HTMLDivElement | null>(null);

  const loadDetail = useCallback(async (id: number) => {
    setLoading(true);
    setErr("");
    try {
      const resp = await apiFetch<PreOrderRunDetailResp>(`/api/v1/audit/pre-order/runs/${id}`);
      setData(resp);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载事前开单明细失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!open || !runId) return;
    setTab("findings");
    setExpandedDocIds({});
    void loadDetail(runId);
  }, [open, runId, loadDetail]);

  useEffect(() => {
    if (!open || !runId || refreshKey === 0) return;
    void loadDetail(runId);
  }, [open, runId, refreshKey, loadDetail]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    if (open && tab === "findings" && initialFindingId && highlightedRef.current) {
      highlightedRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [open, tab, initialFindingId, data]);

  if (!open || !runId) return null;

  const run = data?.run;
  const enc = data?.encounter;
  const findings = data?.findings || [];
  const orderItems = data?.order_items || [];
  const dm = DECISION_META[run?.decision || ""] || { label: run?.decision || "—", cls: "pill-blue" };
  const hm = HANDLE_STATUS_META[run?.handle_status || "none"] || HANDLE_STATUS_META.open;
  const doctorLabel = [run?.oper_name || enc?.doctor_name, run?.oper_id].filter(Boolean).join(" / ") || "—";
  const deptLabel = run?.oper_dept_name || enc?.dept_name || enc?.dept_code || "—";

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 95,
        background: "rgba(15, 23, 42, 0.34)",
        display: "flex",
        justifyContent: "flex-end",
      }}
      onClick={onClose}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 680,
          maxWidth: "94vw",
          height: "100%",
          background: "#FFFFFF",
          borderLeft: "1px solid var(--border)",
          boxShadow: "-14px 0 36px rgba(15, 23, 42, 0.16)",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid #E6EAF2",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 12,
          }}
        >
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 15, color: "#0F172A" }}>
                事前开单拦截明细
              </strong>
              <span style={{ fontSize: 11.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                批次 #{runId}
              </span>
              {run && (
                <>
                  <span className={`pill ${dm.cls}`} style={{ fontSize: 11 }}>{dm.label}</span>
                  <span className={`pill ${hm.cls}`} style={{ fontSize: 11 }}>{hm.label}</span>
                  {run.shadow_mode && (
                    <span className="pill pill-amber" style={{ fontSize: 11 }}>影子放行</span>
                  )}
                  <span className="pill" style={{ fontSize: 10.5, background: "#F1F5F9", color: "#334155" }}>
                    FN {run.fn_code}{run.inter_name ? ` · ${run.inter_name}` : ""}
                  </span>
                </>
              )}
            </div>

            {run && enc && (
              <div
                style={{
                  marginTop: 7,
                  fontSize: 12,
                  color: "#475569",
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "4px 14px",
                  lineHeight: 1.5,
                }}
              >
                <span>
                  就诊号：<strong style={{ color: "#0F172A", fontFamily: "ui-monospace, monospace" }}>{enc.visit_no}</strong>
                </span>
                <span>
                  患者：{enc.patient_name_masked || "—"}
                  {enc.gender ? ` / ${enc.gender === "1" ? "男" : enc.gender === "2" ? "女" : enc.gender}` : ""}
                  {enc.age_years != null ? ` / ${enc.age_years}岁` : ""}
                </span>
                <span>科室：{deptLabel}</span>
                <span>医生：{doctorLabel}</span>
                <span className="tabular">
                  时间：{formatLocalDateTime(run.created_at)} · 耗时 {run.latency_ms} ms
                </span>
                {run.busi_no && (
                  <span style={{ fontFamily: "ui-monospace, monospace", color: "#334155" }}>
                    流水：{run.busi_no}
                  </span>
                )}
              </div>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
            {enc?.is_real_inpatient && onOpenWorkbench && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ fontSize: 11.5 }}
                onClick={() => onOpenWorkbench(enc.id)}
              >
                <ExternalLink size={12} /> 打开病案
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "4px 6px" }}
              onClick={onClose}
              aria-label="关闭明细抽屉"
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Sub-Tabs */}
        <div
          style={{
            padding: "8px 18px 0",
            borderBottom: "1px solid #E6EAF2",
            display: "flex",
            gap: 18,
            overflowX: "auto",
            background: "#FAFBFD",
          }}
        >
          {(
            [
              { id: "findings", label: `拦截明细 (${findings.length})`, icon: <ShieldAlert size={13} /> },
              { id: "order_items", label: `本次开单清单 (${orderItems.length})`, icon: <ClipboardList size={13} /> },
              {
                id: "clinical",
                label: `诊断与病历 (${(enc?.diag_entries || []).length})`,
                icon: <FileText size={13} />,
              },
              {
                id: "trail",
                label: `弹窗回执与轨迹 (${(data?.events || []).length + (data?.popup_confirm ? 1 : 0)})`,
                icon: <History size={13} />,
              },
            ] as const
          ).map((t) => {
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                style={{
                  border: 0,
                  borderBottom: active ? "2px solid #2563EB" : "2px solid transparent",
                  background: "transparent",
                  padding: "6px 2px 9px",
                  fontSize: 12.5,
                  fontWeight: active ? 700 : 500,
                  color: active ? "#2563EB" : "#475569",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {t.icon}
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12, fontSize: 12.5 }}>
          {loading && !data && (
            <div style={{ padding: 36, textAlign: "center", color: "#64748B" }}>正在加载事前开单拦截明细...</div>
          )}
          {err && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 8,
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                color: "#991B1B",
              }}
            >
              {err}
            </div>
          )}

          {data && tab === "findings" && (
            <>
              <div
                style={{
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                  fontSize: 12,
                  color: "#475569",
                }}
              >
                <span>
                  本批次命中 <strong className="tabular">{findings.length}</strong> 条 · 待处理{" "}
                  <strong className="tabular" style={{ color: (run?.open_finding_count ?? 0) > 0 ? "#D97706" : "#059669" }}>
                    {run?.open_finding_count ?? 0}
                  </strong>{" "}
                  条 · 已处理 <strong className="tabular">{run?.written_off_count ?? 0}</strong> 条
                </span>
                {enc && !enc.is_real_inpatient && (
                  <span className="pill" style={{ fontSize: 10.5, background: "#EEF2FF", color: "#4338CA" }}>
                    仅开单记录（尚未同步住院病案）
                  </span>
                )}
              </div>

              {findings.length === 0 ? (
                <div style={{ padding: 32, textAlign: "center", color: "#94A3B8", background: "#F8FAFC", borderRadius: 10 }}>
                  本批次未命中拦截或预警规则（已放行）。
                </div>
              ) : (
                findings.map((f) => {
                  const isHighlighted = initialFindingId === f.id;
                  const sm = DECISION_META[f.severity] || { label: f.severity, cls: "pill-blue" };
                  const traceSummary = summarizeEvalTrace(
                    f.eval_trace,
                    f.rule_memo,
                    f.is_written_off,
                    f.interception_reason
                  );
                  const isWo = Boolean(f.is_written_off);
                  const mp = f.manual_pass;
                  const hpc = f.his_popup_confirm;
                  const showRevoke =
                    isWo &&
                    (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay") &&
                    isAuditor &&
                    Boolean(onRevokePass);
                  const unitPriceTxt = f.unit_price ? `¥${fmtMoney(f.unit_price)}` : null;
                  const qtyTxt = f.qty || null;
                  const totalTxt = f.total_amount ? `¥${fmtMoney(f.total_amount)}` : null;
                  const reasonText = (f.interception_reason || f.rule_memo || "").trim();

                  return (
                    <div
                      key={f.id}
                      ref={isHighlighted ? highlightedRef : null}
                      style={{
                        borderRadius: 10,
                        border: isHighlighted ? "2px solid #2563EB" : "1px solid #E2E8F0",
                        background: isHighlighted ? "#F8FBFF" : "#FFFFFF",
                        padding: "12px 14px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 9,
                      }}
                    >
                      {/* Card Title */}
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span className={`pill ${sm.cls}`} style={{ fontSize: 10.5 }}>{sm.label}</span>
                            <span className={`pill ${isWo ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10.5 }}>
                              {findingStatusLabel(f)}
                            </span>
                            <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
                              {f.item_name || f.item_code || "整案拦截"}
                            </strong>
                            {f.item_code && (
                              <span style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                                {f.item_code}
                              </span>
                            )}
                          </div>
                          <div style={{ marginTop: 4, fontSize: 11.5, color: "#475569", display: "flex", flexWrap: "wrap", gap: "3px 12px" }}>
                            {unitPriceTxt && (
                              <span className="tabular">
                                单价 {unitPriceTxt}{qtyTxt ? ` × ${qtyTxt}` : ""}{totalTxt ? ` = ${totalTxt}` : ""}
                              </span>
                            )}
                            {f.insur_code && (
                              <span style={{ fontFamily: "ui-monospace, monospace" }}>医保码：{f.insur_code}</span>
                            )}
                            {f.order_no && (
                              <span style={{ fontFamily: "ui-monospace, monospace" }}>医嘱号：{f.order_no}</span>
                            )}
                            {f.pre_order_item?.dosed_days && (
                              <span>天数：{f.pre_order_item.dosed_days}</span>
                            )}
                          </div>
                        </div>

                        <div style={{ textAlign: "right", flexShrink: 0 }}>
                          <div
                            className="tabular"
                            style={{
                              fontSize: 15,
                              fontWeight: 800,
                              color: isWo ? "#94A3B8" : "#DC2626",
                              textDecoration: isWo ? "line-through" : "none",
                            }}
                          >
                            ¥{fmtMoney(f.violation_amount)}
                          </div>
                          {Number(f.deduct_amount || 0) > 0 && (
                            <div className="tabular" style={{ fontSize: 10.5, color: "#64748B" }}>
                              预计扣减 ¥{fmtMoney(f.deduct_amount)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Rule Info & Wiki Link */}
                      <div
                        style={{
                          padding: "7px 10px",
                          borderRadius: 7,
                          background: "#F8FAFC",
                          border: "1px solid #E2E8F0",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ fontSize: 12, color: "#1E293B" }}>
                          <span style={{ color: "#64748B" }}>命中规则：</span>
                          {f.rule_code && (
                            <strong style={{ color: "#2563EB", fontFamily: "ui-monospace, monospace", marginRight: 5 }}>
                              [{f.rule_code}]
                            </strong>
                          )}
                          <strong>{f.rule_name || f.rule_memo || "规则预警"}</strong>
                        </div>
                        {f.source_wiki_page_id && onOpenWiki && (
                          <button
                            type="button"
                            onClick={() => onOpenWiki(f.source_wiki_page_id!)}
                            style={{
                              border: 0,
                              background: "transparent",
                              color: "#059669",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 4,
                              padding: 0,
                            }}
                          >
                            <BookOpen size={12} /> 关联政策 Wiki
                          </button>
                        )}
                      </div>

                      {/* Full Untruncated Interception Reason */}
                      {reasonText && (
                        <div
                          style={{
                            padding: "9px 11px",
                            borderRadius: 8,
                            background: isWo ? "#ECFDF5" : traceSummary.tone === "warn" ? "#FFFBEB" : "#FEF2F2",
                            border: `1px solid ${isWo ? "#A7F3D0" : traceSummary.tone === "warn" ? "#FCD34D" : "#FECACA"}`,
                            color: isWo ? "#065F46" : traceSummary.tone === "warn" ? "#92400E" : "#7F1D1D",
                          }}
                        >
                          <div style={{ fontSize: 11, fontWeight: 700, marginBottom: 3, opacity: 0.9 }}>
                            {isWo ? "原拦截原因（已核销）" : "具体拦截原因"}
                          </div>
                          <div style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.55, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                            {reasonText}
                          </div>
                        </div>
                      )}

                      {/* Status Badges: Popup Confirm / Manual Pass / Reverify */}
                      {(hpc || (mp && isWo) || f.last_verified_at) && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                          {hpc && (
                            <div
                              style={{
                                padding: "5px 9px",
                                borderRadius: 6,
                                background: hpc.self_pay ? "#F5F3FF" : "#ECFDF5",
                                border: `1px solid ${hpc.self_pay ? "#C4B5FD" : "#A7F3D0"}`,
                                color: hpc.self_pay ? "#5B21B6" : "#065F46",
                                fontSize: 11.5,
                              }}
                            >
                              <strong>{hpc.self_pay ? "HIS弹窗已确认 · 转自费" : "HIS弹窗已确认"}</strong>
                              {hpc.actor_name ? ` · ${hpc.actor_name}` : ""}
                              {hpc.confirmed_at ? ` · ${formatLocalDateTime(hpc.confirmed_at)}` : ""}
                              {hpc.reason ? ` · 说明：${hpc.reason}` : ""}
                            </div>
                          )}
                          {mp && isWo && (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay") && (
                            <div
                              style={{
                                padding: "5px 9px",
                                borderRadius: 6,
                                background: f.writeoff_reason === "pre_order_manual_self_pay" ? "#FFFBEB" : "#ECFDF5",
                                border: `1px solid ${f.writeoff_reason === "pre_order_manual_self_pay" ? "#FCD34D" : "#A7F3D0"}`,
                                color: f.writeoff_reason === "pre_order_manual_self_pay" ? "#92400E" : "#065F46",
                                fontSize: 11.5,
                              }}
                            >
                              <strong>{f.writeoff_reason === "pre_order_manual_self_pay" ? "人工登记通过（转自费）" : "人工登记通过"}</strong>
                              {mp.actor_name ? ` · ${mp.actor_name}` : ""}
                              {mp.passed_at ? ` · ${formatLocalDateTime(mp.passed_at)}` : ""}
                              {mp.reason ? ` · 理由：${mp.reason}` : ""}
                            </div>
                          )}
                          {f.last_verified_at && (
                            <div
                              style={{
                                padding: "5px 9px",
                                borderRadius: 6,
                                background: f.verify_result === "passed" ? "#ECFDF5" : "#FEF2F2",
                                border: `1px solid ${f.verify_result === "passed" ? "#A7F3D0" : "#FECACA"}`,
                                color: f.verify_result === "passed" ? "#065F46" : "#991B1B",
                                fontSize: 11.5,
                              }}
                            >
                              <strong>{f.verify_result === "passed" ? "HIS重验通过" : "HIS重验仍命中规则"}</strong>
                              {` · ${formatLocalDateTime(f.last_verified_at)}${f.his_live === false ? " · 本地降级核验" : f.his_live === true ? " · HIS实时抓取" : ""}`}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Rule Formula */}
                      {f.rule_formula && (
                        <div style={{ padding: "8px 10px", borderRadius: 7, background: "#F5F3FF", border: "1px solid #DDD6FE" }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#6D28D9", marginBottom: 3 }}>中文规则公式</div>
                          <code style={{ fontSize: 11.5, color: "#4C1D95", lineHeight: 1.5, wordBreak: "break-word" }}>
                            {f.rule_formula}
                          </code>
                        </div>
                      )}

                      {/* Insur Memo */}
                      {f.insur_memo && (
                        <div style={{ padding: "8px 10px", borderRadius: 7, background: "#EFF6FF", border: "1px solid #BFDBFE" }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8", marginBottom: 3 }}>物价内涵 / 医保说明</div>
                          <div style={{ fontSize: 12, color: "#1E3A8A", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
                            {f.insur_memo}
                          </div>
                        </div>
                      )}

                      {/* Chinese Condition Verification Checklist */}
                      {traceSummary.checks.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                          <div style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>中文条件核验清单</div>
                          {traceSummary.checks.map((ck, idx) => (
                            <div
                              key={idx}
                              style={{
                                padding: "7px 10px",
                                borderRadius: 7,
                                background: ck.ok ? "#ECFDF5" : "#FEF2F2",
                                border: `1px solid ${ck.ok ? "#A7F3D0" : "#FECACA"}`,
                                display: "flex",
                                gap: 7,
                                alignItems: "flex-start",
                                fontSize: 11.5,
                              }}
                            >
                              {ck.ok ? (
                                <CheckCircle2 size={14} style={{ color: "#059669", flexShrink: 0, marginTop: 1 }} />
                              ) : (
                                <XCircle size={14} style={{ color: "#DC2626", flexShrink: 0, marginTop: 1 }} />
                              )}
                              <div style={{ minWidth: 0 }}>
                                <div style={{ fontWeight: 600, color: "#0F172A" }}>{ck.label}</div>
                                {ck.detail && (
                                  <div style={{ color: "#475569", marginTop: 1, wordBreak: "break-word" }}>{ck.detail}</div>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Raw eval_trace */}
                      {f.eval_trace && Object.keys(f.eval_trace).length > 0 && (
                        <details style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 7, padding: "6px 10px" }}>
                          <summary style={{ cursor: "pointer", fontSize: 11.5, fontWeight: 600, color: "#475569" }}>
                            查看原始 eval_trace AST 结构
                          </summary>
                          <pre
                            style={{
                              marginTop: 6,
                              fontSize: 11,
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-word",
                              color: "#334155",
                              maxHeight: 220,
                              overflowY: "auto",
                            }}
                          >
                            {JSON.stringify(f.eval_trace, null, 2)}
                          </pre>
                        </details>
                      )}

                      {/* Per-finding Action Bar */}
                      {((!isWo && (onReverify || (isAuditor && onManualPass))) || showRevoke) && enc && (
                        <div style={{ display: "flex", justifyContent: "flex-end", gap: 6, paddingTop: 4, borderTop: "1px dashed #E2E8F0" }}>
                          {!isWo && onReverify && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={Boolean(busyKey)}
                              onClick={() =>
                                onReverify({
                                  encounterId: enc.id,
                                  findingIds: [f.id],
                                  key: `d_f_re:${f.id}`,
                                })
                              }
                            >
                              {busyKey === `d_f_re:${f.id}` ? "重验中..." : "HIS重验"}
                            </button>
                          )}
                          {!isWo && isAuditor && onManualPass && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#047857", borderColor: "#A7F3D0", background: "#ECFDF5" }}
                              disabled={Boolean(busyKey)}
                              onClick={() =>
                                onManualPass({
                                  encounterId: enc.id,
                                  findingIds: [f.id],
                                  label: f.item_name || f.item_code || `拦截明细 #${f.id}`,
                                  itemCount: 1,
                                })
                              }
                            >
                              登记通过
                            </button>
                          )}
                          {showRevoke && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={Boolean(busyKey)}
                              onClick={() => onRevokePass!(enc.id, f.id, `d_f_rev:${f.id}`)}
                            >
                              <RotateCcw size={11} /> 撤消通过
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {data && tab === "order_items" && (
            <>
              <div
                style={{
                  padding: "7px 11px",
                  borderRadius: 8,
                  background: data.order_items_source === "popup_snapshot" ? "#EFF6FF" : "#FFFBEB",
                  border: `1px solid ${data.order_items_source === "popup_snapshot" ? "#BFDBFE" : "#FDE68A"}`,
                  color: data.order_items_source === "popup_snapshot" ? "#1E40AF" : "#92400E",
                  fontSize: 11.5,
                }}
              >
                {data.order_items_source === "popup_snapshot"
                  ? "来源：HIS 弹窗结果快照（包含本次开单提交的全部项目及校验结果）"
                  : "提示：当前无 HIS 弹窗快照，仅展示本批次落库的命中拦截项目明细。"}
              </div>
              <div className="card" style={{ padding: 0, overflow: "hidden" }}>
                <div style={{ overflowX: "auto" }}>
                  <table className="table" style={{ width: "100%", fontSize: 11.5, minWidth: 580 }}>
                    <thead>
                      <tr>
                        <th style={{ width: 42 }}>序号</th>
                        <th>项目编码 / 名称</th>
                        <th style={{ width: 108, textAlign: "right" }}>单价 × 数量</th>
                        <th style={{ width: 82, textAlign: "right" }}>金额</th>
                        <th style={{ width: 64 }}>分类</th>
                        <th style={{ width: 78 }}>结果</th>
                        <th>命中规则与说明</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orderItems.map((it, idx) => {
                        const rc = it.result_code != null ? RESULT_CODE_BADGE[it.result_code] || { cls: "pill-blue" } : { cls: "pill" };
                        return (
                          <tr key={`${it.item_code || "item"}-${idx}`}>
                            <td className="tabular" style={{ color: "#64748B" }}>{it.no}</td>
                            <td>
                              <div style={{ fontWeight: 600, color: "#0F172A" }}>{it.item_name || it.item_code || "—"}</div>
                              {it.item_code && (
                                <div style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                                  {it.item_code}{it.insur_code ? ` · ${it.insur_code}` : ""}
                                </div>
                              )}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              {it.unit_price ? `¥${fmtMoney(it.unit_price)}` : "—"}
                              {it.qty ? ` × ${it.qty}` : ""}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", fontWeight: 600 }}>
                              {it.amount ? `¥${fmtMoney(it.amount)}` : "—"}
                            </td>
                            <td>
                              {it.is_self_pay ? (
                                <span className="pill pill-purple" style={{ fontSize: 10 }}>自费</span>
                              ) : (
                                <span style={{ color: "#475569" }}>{formatPayType(it.pay_type)}</span>
                              )}
                            </td>
                            <td>
                              <span className={`pill ${rc.cls}`} style={{ fontSize: 10 }}>{it.result_label}</span>
                            </td>
                            <td style={{ color: "#334155", lineHeight: 1.45, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                              {it.rule_code && (
                                <strong style={{ color: "#2563EB", fontFamily: "ui-monospace, monospace", marginRight: 4 }}>
                                  [{it.rule_code}]
                                </strong>
                              )}
                              {it.rule_name && <strong style={{ marginRight: 4 }}>{it.rule_name}</strong>}
                              {it.message || "—"}
                            </td>
                          </tr>
                        );
                      })}
                      {orderItems.length === 0 && (
                        <tr>
                          <td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>
                            暂无开单项目清单
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {data && tab === "clinical" && enc && (
            <>
              <div style={{ fontWeight: 700, color: "#0F172A" }}>
                结构化诊断（{(enc.diag_entries || []).length}）
              </div>
              {(enc.diag_entries || []).length === 0 ? (
                <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", color: "#94A3B8" }}>
                  暂无结构化诊断信息
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {enc.diag_entries.map((d, i) => (
                    <div
                      key={`${d.diag_code}-${i}`}
                      style={{
                        padding: "7px 10px",
                        borderRadius: 8,
                        background: "#F8FAFC",
                        border: "1px solid #E2E8F0",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span>
                        {d.diag_code && (
                          <strong style={{ color: "#2563EB", fontFamily: "ui-monospace, monospace", marginRight: 6 }}>
                            {d.diag_code}
                          </strong>
                        )}
                        {d.diag_name || "（未同步中文名）"}
                      </span>
                      <span className={`pill ${d.is_main ? "pill-blue" : ""}`} style={{ fontSize: 10.5 }}>
                        {d.is_main ? "主诊断" : "副诊断"}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ fontWeight: 700, color: "#0F172A", marginTop: 6 }}>
                电子病历摘录证据（{data.emr_facts.length}）
              </div>
              {data.emr_facts.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", color: "#94A3B8" }}>
                  暂无预提取 EMR 证据引用
                </div>
              ) : (
                data.emr_facts.map((ef) => (
                  <div
                    key={ef.id}
                    style={{
                      padding: 10,
                      borderRadius: "0 8px 8px 0",
                      background: "#FEFCE8",
                      borderLeft: "3px solid #EAB308",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
                      <span style={{ color: "#1D4ED8" }}>{ef.fact_code}</span>
                      <span style={{ color: "#64748B", fontWeight: 400, fontSize: 11 }}>
                        {ef.extractor_type} · {Math.round(Number(ef.confidence || 0) * 100)}%
                      </span>
                    </div>
                    <div style={{ lineHeight: 1.55, color: "#334155" }}>{ef.evidence_quote}</div>
                  </div>
                ))
              )}

              <div style={{ fontWeight: 700, color: "#0F172A", marginTop: 6 }}>
                电子病历文书（{data.emr_documents.length} 份）
              </div>
              {data.emr_documents.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", color: "#94A3B8" }}>
                  暂无已同步的电子病历文书
                </div>
              ) : (
                data.emr_documents.map((doc) => {
                  const text = doc.content_text || "";
                  const isLong = text.length > 260;
                  const expanded = Boolean(expandedDocIds[doc.id]);
                  const shownText = isLong && !expanded ? `${text.slice(0, 260)}...` : text;
                  return (
                    <div
                      key={doc.id}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: "#F8FAFC",
                        border: "1px solid #E2E8F0",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <strong style={{ color: "#0F172A" }}>{doc.doc_title || doc.doc_type}</strong>
                          <span className="pill pill-blue" style={{ fontSize: 10.5 }}>{doc.doc_type}</span>
                        </div>
                        <span className="tabular" style={{ fontSize: 11, color: "#64748B" }}>
                          {formatLocalDateTime(doc.recorded_at)}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, lineHeight: 1.6, color: "#334155", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                        {shownText || "（空内容）"}
                      </div>
                      {isLong && (
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() => setExpandedDocIds((prev) => ({ ...prev, [doc.id]: !prev[doc.id] }))}
                            style={{ border: 0, background: "transparent", color: "#2563EB", fontSize: 11.5, fontWeight: 600, cursor: "pointer" }}
                          >
                            {expanded ? "收起" : "展开全文"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          )}

          {data && tab === "trail" && (
            <>
              <div style={{ fontWeight: 700, color: "#0F172A" }}>HIS 弹窗回执（FNCode=9000）</div>
              {data.popup_confirm ? (
                <div
                  style={{
                    padding: 11,
                    borderRadius: 8,
                    background: "#F5F3FF",
                    border: "1px solid #C4B5FD",
                    display: "flex",
                    flexDirection: "column",
                    gap: 5,
                    fontSize: 12,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                    <strong style={{ color: "#5B21B6" }}>
                      确认状态：{String(data.popup_confirm.confirm) === "1" ? "已确认继续" : "已取消/返回修改"}
                    </strong>
                    <span className="tabular" style={{ color: "#64748B", fontSize: 11 }}>
                      {formatLocalDateTime(data.popup_confirm.confirmed_at)}
                    </span>
                  </div>
                  <div style={{ color: "#334155" }}>
                    操作人：{data.popup_confirm.actor_name || data.popup_confirm.actor_id || "—"} · 流水号：
                    <span style={{ fontFamily: "ui-monospace, monospace" }}>{data.popup_confirm.busi_no}</span>
                  </div>
                  {data.popup_confirm.reason && (
                    <div style={{ color: "#334155" }}>说明：{data.popup_confirm.reason}</div>
                  )}
                  {data.popup_confirm.detail && data.popup_confirm.detail.length > 0 && (
                    <details style={{ marginTop: 4 }}>
                      <summary style={{ cursor: "pointer", fontSize: 11.5, color: "#6D28D9", fontWeight: 600 }}>
                        查看回执明细（{data.popup_confirm.detail.length} 项）
                      </summary>
                      <pre style={{ marginTop: 4, fontSize: 11, whiteSpace: "pre-wrap", wordBreak: "break-word", color: "#334155" }}>
                        {JSON.stringify(data.popup_confirm.detail, null, 2)}
                      </pre>
                    </details>
                  )}
                </div>
              ) : (
                <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", color: "#94A3B8" }}>
                  暂无 HIS 弹窗回执记录
                </div>
              )}

              <div style={{ fontWeight: 700, color: "#0F172A", marginTop: 6 }}>
                处置与审核轨迹（{data.events.length}）
              </div>
              {data.events.length === 0 ? (
                <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", color: "#94A3B8" }}>
                  暂无后续处置事件记录
                </div>
              ) : (
                data.events.map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      padding: "9px 11px",
                      borderRadius: 8,
                      background: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      fontSize: 11.5,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                      <strong style={{ color: "#0F172A", fontFamily: "ui-monospace, monospace" }}>{ev.event_type}</strong>
                      <span className="tabular" style={{ color: "#64748B" }}>
                        {formatLocalDateTime(ev.created_at)}
                      </span>
                    </div>
                    <div style={{ color: "#475569" }}>
                      操作人：{ev.actor_name_snapshot || ev.actor_id || "system"}
                      {ev.finding_id ? ` · 拦截明细 #${ev.finding_id}` : ""}
                    </div>
                    {ev.event_detail && Object.keys(ev.event_detail).length > 0 && (
                      <div style={{ color: "#64748B", marginTop: 3, wordBreak: "break-word" }}>
                        {JSON.stringify(ev.event_detail)}
                      </div>
                    )}
                  </div>
                ))
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "11px 18px",
            borderTop: "1px solid #E6EAF2",
            background: "#F8FAFC",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <button
            type="button"
            className="btn btn-sm"
            disabled={loading}
            onClick={() => runId && void loadDetail(runId)}
          >
            <RefreshCw size={12} /> {loading ? "刷新中..." : "刷新明细"}
          </button>

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {run && enc && run.open_finding_count > 0 && onReverify && (
              <button
                type="button"
                className="btn btn-sm"
                disabled={Boolean(busyKey)}
                onClick={() =>
                  onReverify({
                    encounterId: enc.id,
                    auditRunId: run.id,
                    key: `d_run_re:${run.id}`,
                  })
                }
              >
                {busyKey === `d_run_re:${run.id}` ? "整批重验中..." : "整批 HIS 重验"}
              </button>
            )}
            {run && enc && run.open_finding_count > 0 && isAuditor && onManualPass && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                style={{ background: "#059669", borderColor: "#059669" }}
                disabled={Boolean(busyKey)}
                onClick={() =>
                  onManualPass({
                    encounterId: enc.id,
                    auditRunId: run.id,
                    label: `${enc.visit_no}（批次 #${run.id}）`,
                    itemCount: run.open_finding_count,
                  })
                }
              >
                整批登记通过
              </button>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
};
