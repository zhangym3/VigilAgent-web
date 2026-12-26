import React, { useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Download, Paperclip, RotateCcw, Sparkles, Trash2, X, XCircle } from "lucide-react";
import { ExtensionSlot } from "../../shell/ExtensionSlot";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  APPEAL_STATUS_LABEL,
  AppealAttachmentRow,
  BatchAction,
  ReviewRole,
  SEVERITY_META,
  SPECIAL_TYPE_LABEL,
  WorkbenchData,
  WorkbenchFinding,
  fmtMoney,
  fmtQty,
  fmtUnitPrice,
  summarizeEvalTrace,
  summarizeViolationAmountBasis,
} from "./auditTypes";

export type DrawerTab = "rule" | "emr" | "insur";

interface EvidenceDrawerProps {
  open: boolean;
  docked?: boolean;
  tab: DrawerTab;
  onTabChange: (t: DrawerTab) => void;
  wb: WorkbenchData | null;
  finding: WorkbenchFinding | null;
  role: ReviewRole;
  canDeptReview?: boolean;
  busy: string;
  attachments?: AppealAttachmentRow[];
  attachmentsLoading?: boolean;
  onUploadAttachment?: (findingId: number, file: File, category: string) => void;
  onDownloadAttachment?: (att: AppealAttachmentRow) => void;
  onDeleteAttachment?: (attachmentId: string, findingId: number) => void;
  onOpenWiki?: (pageId: number) => void;
  onOpenModuleHub?: () => void;
  onTriggerAiAppeal?: (finding: WorkbenchFinding) => void;
  onPreOrderReverify?: (f: WorkbenchFinding) => void;
  onPreOrderManualPass?: (f: WorkbenchFinding) => void;
  onPreOrderRevokePass?: (f: WorkbenchFinding) => void;
  onOpenPreOrderRunDetail?: (runId: number, findingId?: number) => void;
  onClose: () => void;
  onAction: (f: WorkbenchFinding, action: BatchAction) => void;
  onRevokeSpecial: (approvalId: number) => void;
}

export const EvidenceDrawer: React.FC<EvidenceDrawerProps> = ({
  open,
  docked = false,
  tab,
  onTabChange,
  wb,
  finding,
  role,
  canDeptReview = false,
  busy,
  attachments = [],
  attachmentsLoading = false,
  onUploadAttachment,
  onDownloadAttachment,
  onDeleteAttachment,
  onOpenWiki,
  onOpenModuleHub,
  onTriggerAiAppeal,
  onPreOrderReverify,
  onPreOrderManualPass,
  onPreOrderRevokePass,
  onOpenPreOrderRunDetail,
  onClose,
  onAction,
  onRevokeSpecial,
}) => {
  const [expandedDocIds, setExpandedDocIds] = useState<Record<number, boolean>>({});
  const currentEncId = wb?.encounter.id ?? null;
  useEffect(() => {
    setExpandedDocIds({});
  }, [currentEncId]);
  if (!docked && (!open || !wb)) return null;
  if (docked && !wb) {
    return (
      <aside
        className="va-card"
        style={{
          position: "static",
          height: "100%",
          minHeight: 0,
          maxHeight: "100%",
          padding: "16px 16px 14px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
          overflowY: "auto"
        }}
      >
        <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>证据溯源与扩展插槽</div>
        <div style={{ fontSize: 12.5, color: "#64748B", lineHeight: 1.6, background: "#F8FAFC", borderRadius: 10, padding: "18px 14px", textAlign: "center", border: "1px dashed #CBD5E1" }}>
          点击左侧患者与违规项即可查看规则命中链路（EvalTrace）、关联政策条款与 AI 辅助工具
        </div>
        <ExtensionSlot provider="wiki" hostLabel="临床合规智审" title="政策Wiki" onGoModuleHub={onOpenModuleHub}>
          <div style={{ fontSize: 12, color: "#065F46" }}>选中违规项后自动展示关联的 L1–L4 政策条款与引用原文。</div>
        </ExtensionSlot>
        <ExtensionSlot provider="ai_hub" hostLabel="临床合规智审" title="AI智算" onGoModuleHub={onOpenModuleHub}>
          <div style={{ fontSize: 12, color: "#92400E" }}>选中违规项后可一键生成经脱敏保护的医保申诉草稿。</div>
        </ExtensionSlot>
        {onOpenModuleHub && (
          <div style={{ marginTop: "auto", paddingTop: 10, borderTop: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", fontSize: 11, color: "#64748B" }}>
            <span>虚线框 = 可插拔插槽</span>
            <button type="button" onClick={onOpenModuleHub} style={{ border: 0, background: "transparent", color: "#2563EB", fontWeight: 600, cursor: "pointer", padding: 0 }}>
              去模块中心演练启停 →
            </button>
          </div>
        )}
      </aside>
    );
  }
  const emrDocs = wb!.emr_documents || [];
  const f = finding || wb!.findings[0] || null;
  const amtBasis = f ? summarizeViolationAmountBasis(f, wb?.charges) : null;
  const diagEntries =
    wb!.encounter.diag_entries && wb!.encounter.diag_entries.length > 0
      ? wb!.encounter.diag_entries
      : [
          ...(wb!.encounter.primary_diag_code || wb!.encounter.primary_diag_name
            ? [
                {
                  diag_code: wb!.encounter.primary_diag_code || "",
                  diag_name: wb!.encounter.primary_diag_name || "",
                  is_main: true,
                },
              ]
            : []),
          ...(wb!.encounter.diag_codes || [])
            .filter((c) => c && c !== wb!.encounter.primary_diag_code)
            .map((c) => ({ diag_code: c, diag_name: "", is_main: false })),
        ];

  const meta = f
    ? f.is_written_off
      ? { label: "已核销豁免", cls: "pill-green" }
      : SEVERITY_META[f.severity] || { label: f.severity, cls: "pill-amber" }
    : { label: "特批与证据", cls: "pill-blue" };
  const traceSummary = f
    ? summarizeEvalTrace(f.eval_trace, f.rule_memo, f.is_written_off, f.interception_reason)
    : null;
  const rawTrace =
    f?.eval_trace && typeof f.eval_trace === "object"
      ? (f.eval_trace as Record<string, unknown>)
      : null;
  const fullInterceptionReason = f
    ? String(f.interception_reason || rawTrace?.legacy_message || "").trim() ||
      (traceSummary ? traceSummary.summaryText.replace(/^[✕⚠✓ℹ]\s*/, "") : "")
    : "";
  const legacyWordId = f
    ? String(f.legacy_word_id || rawTrace?.legacy_word_id || "").trim()
    : "";
  const apStatus = f?.appeal?.status;
  const isApplyInsur =
    apStatus === "appealing" && (f?.appeal?.doctor_reason || "").includes("[自费转医保申请]");

  const firstWikiPolicy = f?.wiki_brief || null;
  const linkedWikiPageId = f?.source_wiki_page_id || firstWikiPolicy?.page_id || null;

  const asideNode = (
      <aside
        onClick={(e) => e.stopPropagation()}
        className={docked ? "va-card" : undefined}
        style={
          docked
            ? {
                position: "static",
                height: "100%",
                minHeight: 0,
                maxHeight: "100%",
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                minWidth: 0
              }
            : {
                width: 440,
                maxWidth: "94vw",
                height: "100%",
                background: "#fff",
                borderLeft: "1px solid var(--border)",
                boxShadow: "-12px 0 32px rgba(15, 23, 42, 0.14)",
                display: "flex",
                flexDirection: "column",
              }
        }
      >
        {/* Header */}
        <div
          style={{
            padding: "13px 15px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 10,
          }}
        >
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span className={`pill ${meta.cls}`} style={{ fontSize: 11 }}>
                {meta.label}
              </span>
              {f?.rule_code && (
                <span style={{ fontSize: 11.5, color: "#2563EB", fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>
                  {f.rule_code}
                </span>
              )}
              {apStatus && (
                <span className="pill pill-blue" style={{ fontSize: 11 }}>
                  {APPEAL_STATUS_LABEL[apStatus] || apStatus}
                </span>
              )}
            </div>
            <div style={{ fontSize: 14, fontWeight: 800, marginTop: 5, color: "var(--text-main)" }}>
              {f ? `证据溯源 · ${f.item_name || f.item_code || "医嘱项目"}` : `${wb!.encounter.patient_name_masked || "患者"} · 证据与特批`}
            </div>
            {f?.rule_name && (
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2, lineHeight: 1.4 }}>
                {f.rule_name}
              </div>
            )}
          </div>
          {!docked && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "4px 6px", flexShrink: 0 }}
              onClick={onClose}
              aria-label="关闭抽屉"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Drawer Tabs */}
        <div style={{ padding: "8px 14px", borderBottom: "1px solid var(--border)" }}>
          <div className="va-seg" style={{ width: "100%", display: "grid", gridTemplateColumns: "1fr 1fr 1fr" }}>
            <button
              type="button"
              className={`va-seg-btn ${tab === "rule" ? "active-white" : ""}`}
              style={{ height: 26, fontSize: 11.5 }}
              onClick={() => onTabChange("rule")}
            >
              证据链路
            </button>
            <button
              type="button"
              className={`va-seg-btn ${tab === "emr" ? "active-white" : ""}`}
              style={{ height: 26, fontSize: 11.5 }}
              onClick={() => onTabChange("emr")}
            >
              病历诊断
            </button>
            <button
              type="button"
              className={`va-seg-btn ${tab === "insur" ? "active-white" : ""}`}
              style={{ height: 26, fontSize: 11.5 }}
              onClick={() => onTabChange("insur")}
            >
              医保/特批
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: 14, display: "flex", flexDirection: "column", gap: 11, fontSize: 12.5 }}>
          {tab === "rule" && (
            <>
              {/* v5 Cross-Module Extension Slot: Policy Wiki */}
              <ExtensionSlot provider="wiki" hostLabel="临床合规智审" title="政策Wiki" onGoModuleHub={onOpenModuleHub}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: 12.5, color: "#065F46" }}>
                    {firstWikiPolicy?.title || "关联政策条款溯源"}
                  </span>
                  {firstWikiPolicy?.authority_level ? (
                    <span className="va-pill va-pill-emerald" style={{ fontSize: 10, padding: "1px 6px" }}>
                      L{firstWikiPolicy.authority_level}
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 11.5, color: "#047857", lineHeight: 1.5 }}>
                  {firstWikiPolicy?.summary || firstWikiPolicy?.evidence_hint || (f?.rule_memo ? f.rule_memo : "点击查看对应政策百科条款与举证要点。")}
                </div>
                {linkedWikiPageId && onOpenWiki && (
                  <button
                    type="button"
                    onClick={() => onOpenWiki(linkedWikiPageId)}
                    style={{
                      alignSelf: "flex-start",
                      border: 0,
                      background: "transparent",
                      color: "#047857",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      padding: 0,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4
                    }}
                  >
                    <BookOpen size={12} /> 查看政策原文 →
                  </button>
                )}
              </ExtensionSlot>

              {/* v5 Cross-Module Extension Slot: AI Hub Appeal Draft */}
              {f && !f.is_written_off && (
                <ExtensionSlot provider="ai_hub" hostLabel="临床合规智审" title="AI智算" onGoModuleHub={onOpenModuleHub}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 11.5, color: "#92400E" }}>基于病程与检验报告自动起草规范申诉要点</span>
                    <span className="va-pill va-pill-amber" style={{ fontSize: 10, padding: "1px 6px" }}>已脱敏保护</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (onTriggerAiAppeal) onTriggerAiAppeal(f);
                      else onAction(f, "appeal");
                    }}
                    style={{
                      width: "100%",
                      height: 32,
                      borderRadius: 8,
                      border: 0,
                      background: "#D97706",
                      color: "#FFFFFF",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 5
                    }}
                  >
                    <Sparkles size={13} /> AI 一键生成申诉草稿
                  </button>
                </ExtensionSlot>
              )}
              {f && f.scene === "pre_order" && (() => {
                const poi =
                  rawTrace?.pre_order_item && typeof rawTrace.pre_order_item === "object"
                    ? (rawTrace.pre_order_item as Record<string, unknown>)
                    : null;
                const unitPriceVal = f.unit_price || (poi?.unit_price != null ? String(poi.unit_price) : null);
                const qtyVal = f.qty || (poi?.qty != null ? String(poi.qty) : null);
                const insurCodeVal = f.insur_code || (poi?.insur_code ? String(poi.insur_code) : null);
                const orderNoVal = f.order_no || (poi?.order_no ? String(poi.order_no) : null);
                const operNameVal = poi?.oper_name ? String(poi.oper_name) : null;
                return (
                  <div
                    style={{
                      padding: 11,
                      borderRadius: 10,
                      background: "#F5F3FF",
                      border: "1px solid #DDD6FE",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ color: "#5B21B6" }}>事前开单拦截明细</strong>
                      {f.audit_run_id && onOpenPreOrderRunDetail && (
                        <button
                          type="button"
                          onClick={() => onOpenPreOrderRunDetail(f.audit_run_id!, f.latest_finding_id || f.id)}
                          style={{
                            border: "1px solid #C4B5FD",
                            background: "#FFFFFF",
                            color: "#6D28D9",
                            borderRadius: 6,
                            padding: "2px 8px",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          查看本次开单批次完整明细 →
                        </button>
                      )}
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3px 10px", color: "#334155" }}>
                      <div>项目：{f.item_name || f.item_code || "—"}</div>
                      <div style={{ fontFamily: "ui-monospace, monospace" }}>编码：{f.item_code || "—"}</div>
                      <div className="tabular">
                        单价/数量：{unitPriceVal ? `¥${fmtMoney(unitPriceVal)}` : "—"}{qtyVal ? ` × ${qtyVal}` : ""}
                      </div>
                      <div style={{ fontFamily: "ui-monospace, monospace" }}>医保码：{insurCodeVal || "—"}</div>
                      <div style={{ fontFamily: "ui-monospace, monospace" }}>医嘱号：{orderNoVal || "—"}</div>
                      <div>开单医生：{operNameVal || "—"}</div>
                      <div className="tabular">拦截时间：{formatLocalDateTime(f.created_at, { empty: "-" })}</div>
                      <div style={{ fontFamily: "ui-monospace, monospace" }}>流水号：{f.busi_no || "—"}</div>
                      <div>处置状态：{f.handle_method_label || (f.is_written_off ? "已核销" : "待处理")}</div>
                      <div>
                        弹窗回执：
                        {f.pre_order_confirm?.confirmed
                          ? f.pre_order_confirm.self_pay
                            ? "已确认·转自费"
                            : "已确认"
                          : "无"}
                      </div>
                    </div>
                  </div>
                );
              })()}
              {fullInterceptionReason && (
                <div
                  style={{
                    padding: "11px 12px",
                    borderRadius: 10,
                    background: f?.is_written_off
                      ? "#ecfdf5"
                      : traceSummary?.tone === "warn"
                        ? "#fffbeb"
                        : "#fef2f2",
                    border: `1.5px solid ${
                      f?.is_written_off
                        ? "#a7f3d0"
                        : traceSummary?.tone === "warn"
                          ? "#fde68a"
                          : "#fecaca"
                    }`,
                  }}
                >
                  <div
                    style={{
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: f?.is_written_off
                        ? "#047857"
                        : traceSummary?.tone === "warn"
                          ? "#b45309"
                          : "#b91c1c",
                      marginBottom: 4,
                    }}
                  >
                    {f?.is_written_off
                      ? f.writeoff_reason === "his_refund"
                        ? "HIS退费自动销帐（原拦截原因）"
                        : f.writeoff_reason === "reaudit_cleared"
                          ? "重审已消除（原拦截原因）"
                          : f.writeoff_reason === "superseded_by_pre_discharge"
                            ? "预出院覆审核销（原拦截原因）"
                            : "已核销说明（原拦截原因）"
                      : "具体拦截原因"}
                  </div>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      lineHeight: 1.55,
                      color: f?.is_written_off
                        ? "#065f46"
                        : traceSummary?.tone === "warn"
                          ? "#92400e"
                          : "#7f1d1d",
                      wordBreak: "break-word",
                      whiteSpace: "pre-wrap",
                    }}
                  >
                    {fullInterceptionReason}
                  </div>
                </div>
              )}

              <div
                style={{
                  padding: 11,
                  borderRadius: 10,
                  background: "#f8fafc",
                  border: "1px solid var(--border)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div>
                  <span style={{ color: "var(--text-muted)" }}>
                    {f?.rule_code ? "违反规则：" : legacyWordId ? "涉及条件词条：" : "违反规则："}
                  </span>
                  {f?.rule_code ? (
                    <>
                      <strong>{f.rule_code}</strong> {f.rule_name || ""}
                    </>
                  ) : legacyWordId ? (
                    <span>{legacyWordId}</span>
                  ) : (
                    <span>{f?.rule_memo || "规则预警"}</span>
                  )}
                </div>
                <div>
                  <span style={{ color: "var(--text-muted)" }}>规则说明：</span>
                  <span>{f?.rule_memo || "暂无补充说明"}</span>
                </div>
                {amtBasis?.detailText && (
                  <div>
                    <span style={{ color: "var(--text-muted)" }}>金额计算依据：</span>
                    <span className="tabular" style={{ fontWeight: 600, color: "#0f172a" }}>
                      {amtBasis.detailText}
                    </span>
                  </div>
                )}
                {f?.hit_count && f.hit_count > 1 && (
                  <div>
                    <span style={{ color: "var(--text-muted)" }}>聚合笔数：</span>
                    <strong className="tabular">×{f.hit_count} 笔</strong>
                  </div>
                )}
              </div>

              {f?.rule_formula && (
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: "#f5f3ff",
                    border: "1px solid #ddd6fe",
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, color: "#6d28d9", marginBottom: 4 }}>中文规则公式</div>
                  <code style={{ fontFamily: "monospace", color: "#4c1d95", lineHeight: 1.5, wordBreak: "break-word" }}>
                    {f.rule_formula}
                  </code>
                </div>
              )}

              {f?.insur_memo && (
                <div
                  style={{
                    padding: "9px 11px",
                    borderRadius: 8,
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, color: "#1d4ed8", marginBottom: 4 }}>物价项目内涵 / 医保说明</div>
                  <div style={{ color: "#1e3a8a", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
                    {f.insur_memo}
                  </div>
                </div>
              )}

              <div style={{ fontWeight: 700, color: "var(--text-main)" }}>中文条件核验清单</div>
              {traceSummary && traceSummary.checks.length > 0 ? (
                traceSummary.checks.map((ck, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: ck.ok ? "#ecfdf5" : "#fef2f2",
                      border: `1px solid ${ck.ok ? "#a7f3d0" : "#fecaca"}`,
                      display: "flex",
                      gap: 8,
                      alignItems: "flex-start",
                    }}
                  >
                    {ck.ok ? (
                      <CheckCircle2 size={15} style={{ color: "#059669", flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <XCircle size={15} style={{ color: "#dc2626", flexShrink: 0, marginTop: 1 }} />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: "var(--text-main)" }}>{ck.label}</div>
                      {ck.detail && (
                        <div style={{ color: "var(--text-sub)", marginTop: 2, wordBreak: "break-word" }}>
                          {ck.detail}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ padding: 12, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)" }}>
                  暂无明细条件轨迹记录。
                </div>
              )}

              {f?.eval_trace && Object.keys(f.eval_trace).length > 0 && (
                <details
                  style={{
                    marginTop: 4,
                    padding: 10,
                    borderRadius: 8,
                    background: "#f8fafc",
                    border: "1px solid var(--border)",
                  }}
                >
                  <summary style={{ cursor: "pointer", fontWeight: 600, color: "var(--text-sub)" }}>
                    查看原始 eval_trace AST 结构
                  </summary>
                  <pre
                    style={{
                      marginTop: 8,
                      fontSize: 11.5,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      color: "#334155",
                      maxHeight: 260,
                      overflowY: "auto",
                    }}
                  >
                    {JSON.stringify(f.eval_trace, null, 2)}
                  </pre>
                </details>
              )}
            </>
          )}

          {tab === "emr" && (
            <>
              {f && (() => {
                const poiEmr =
                  rawTrace?.pre_order_item && typeof rawTrace.pre_order_item === "object"
                    ? (rawTrace.pre_order_item as Record<string, unknown>)
                    : null;
                const orderNoEmr = f.order_no || (poiEmr?.order_no ? String(poiEmr.order_no) : "-");
                const insurCodeEmr = f.insur_code || (poiEmr?.insur_code ? String(poiEmr.insur_code) : "-");
                const chargedAtEmr = f.charged_at || (poiEmr?.charged_at ? String(poiEmr.charged_at) : null);
                return (
                  <div
                    style={{
                      padding: 11,
                      borderRadius: 10,
                      background: "#f8fafc",
                      border: "1px solid var(--border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ fontWeight: 700 }}>关联医嘱 / 收费信息</div>
                    <div>项目：{f.item_name || f.item_code || "-"}</div>
                    <div style={{ color: "var(--text-sub)" }}>
                      医嘱号：{orderNoEmr} · 医保码：{insurCodeEmr}
                    </div>
                    <div style={{ color: "var(--text-sub)" }} className="tabular">
                      {f.scene === "pre_order" ? "开单时间：" : "计费时间："}
                      {formatLocalDateTime(chargedAtEmr, { empty: "-" })}
                    </div>
                  </div>
                );
              })()}

              <div style={{ fontWeight: 700 }}>全量结构化诊断（{diagEntries.length}）</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {diagEntries.length === 0 ? (
                  <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)" }}>
                    暂无结构化诊断数据
                  </div>
                ) : (
                  diagEntries.map((d, i) => (
                    <div
                      key={`${d.diag_code}-${d.diag_name}-${i}`}
                      style={{
                        padding: "7px 10px",
                        borderRadius: 8,
                        background: "#f8fafc",
                        border: "1px solid var(--border)",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span style={{ minWidth: 0 }}>
                        {d.diag_code && (
                          <strong style={{ color: "var(--primary)", fontFamily: "monospace", marginRight: 6 }}>
                            {d.diag_code}
                          </strong>
                        )}
                        {d.diag_name || "（待同步中文名称）"}
                      </span>
                      <span className={`pill ${d.is_main ? "pill-blue" : ""}`} style={{ fontSize: 11, flexShrink: 0 }}>
                        {d.is_main ? "主诊断" : "副诊断"}
                      </span>
                    </div>
                  ))
                )}
              </div>

              <div style={{ fontWeight: 700, marginTop: 4 }}>
                电子病历原文摘录（{wb!.emr_facts.length} · No Quote No Fact）
              </div>
              {wb!.emr_facts.length === 0 ? (
                <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)" }}>
                  暂无预提取 EMR 证据引用
                </div>
              ) : (
                wb!.emr_facts.map((ef) => (
                  <div
                    key={ef.id}
                    style={{
                      padding: 10,
                      borderRadius: "0 8px 8px 0",
                      background: "#fefce8",
                      borderLeft: "3px solid #eab308",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
                      <span style={{ color: "#1d4ed8" }}>{ef.fact_code}</span>
                      <span style={{ color: "var(--text-muted)", fontWeight: 400, fontSize: 11.5 }}>
                        {ef.extractor_type} · {Math.round(Number(ef.confidence || 0) * 100)}%
                      </span>
                    </div>
                    <div style={{ lineHeight: 1.55, color: "#334155" }}>{ef.evidence_quote}</div>
                  </div>
                ))
              )}

              <div style={{ fontWeight: 700, marginTop: 8 }}>
                电子病历文书原文（{emrDocs.length} 份 · EMR）
              </div>
              {emrDocs.length === 0 ? (
                <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)" }}>
                  暂无已同步的电子病历文书
                </div>
              ) : (
                emrDocs.map((doc) => {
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
                        background: "#f8fafc",
                        border: "1px solid var(--border)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: 8,
                          flexWrap: "wrap",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                          <strong style={{ color: "#0f172a" }}>{doc.doc_title || doc.doc_type}</strong>
                          <span className="pill pill-blue" style={{ fontSize: 11, flexShrink: 0 }}>
                            {doc.doc_type}
                          </span>
                        </div>
                        <span className="tabular" style={{ fontSize: 11.5, color: "var(--text-muted)", flexShrink: 0 }}>
                          {formatLocalDateTime(doc.recorded_at, { empty: "-" })}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: 12.5,
                          lineHeight: 1.6,
                          color: "#334155",
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                          ...(expanded ? { maxHeight: 360, overflowY: "auto", paddingRight: 4 } : {}),
                        }}
                      >
                        {shownText || "（空内容）"}
                      </div>
                      {isLong && (
                        <div style={{ display: "flex", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedDocIds((prev) => ({ ...prev, [doc.id]: !prev[doc.id] }))
                            }
                            style={{
                              background: "none",
                              border: "none",
                              padding: "2px 4px",
                              fontSize: 12,
                              color: "var(--primary)",
                              cursor: "pointer",
                              fontWeight: 600,
                            }}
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

          {tab === "insur" && (
            <>
              {f && (
                <>
                  <div style={{ fontWeight: 700 }}>医保费用拆解</div>
                  {amtBasis?.detailText && (
                    <div
                      style={{
                        padding: "9px 11px",
                        borderRadius: 8,
                        background: "#eef2ff",
                        border: "1px solid #c7d2fe",
                        color: "#312e81",
                        fontSize: 12,
                        lineHeight: 1.5,
                      }}
                    >
                      <strong>金额计算依据：</strong>
                      <span className="tabular">{amtBasis.detailText}</span>
                    </div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {[
                      { label: "医保编码", val: f.insur_code || "-" },
                      { label: "支付标记", val: f.is_refunded ? "HIS已销帐" : f.is_self_pay ? "自费支付" : "医保支付" },
                      {
                        label: f.scene === "pre_order" ? "拦截时单价 / 数量" : "单价 / 数量",
                        val: `¥${fmtUnitPrice(amtBasis?.unitPrice ?? f.unit_price)} × ${
                          amtBasis?.totalQty ? fmtQty(amtBasis.totalQty) : fmtQty(f.qty)
                        }${
                          f.scene === "pre_order"
                            ? f.hit_count && f.hit_count > 1
                              ? `（共${f.hit_count}次）`
                              : ""
                            : amtBasis && amtBasis.lineCount > 1
                              ? `（${amtBasis.lineCount}笔）`
                              : ""
                        }`,
                      },
                      { label: "最高限价", val: f.limit_price ? `¥${fmtMoney(f.limit_price)}` : "-" },
                      { label: "违规金额", val: `¥${fmtMoney(f.violation_amount)}` },
                      { label: "建议扣减", val: `¥${fmtMoney(f.deduct_amount)}` },
                    ].map((cell) => (
                      <div
                        key={cell.label}
                        style={{
                          padding: 9,
                          borderRadius: 8,
                          background: "#f8fafc",
                          border: "1px solid var(--border)",
                        }}
                      >
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{cell.label}</div>
                        <div className="tabular" style={{ fontWeight: 700, marginTop: 2 }}>
                          {cell.val}
                        </div>
                      </div>
                    ))}
                  </div>
                  {f.scene === "pre_order" && f.his_latest && (
                    <div
                      style={{
                        marginTop: 2,
                        padding: "6px 10px",
                        borderRadius: 7,
                        border: "1px solid #e2e8f0",
                        background:
                          f.his_latest.status === "removed"
                            ? "#f0fdf4"
                            : f.his_latest.status === "self_pay"
                              ? "#f5f3ff"
                              : f.his_latest.status === "updated"
                                ? "#eff6ff"
                                : "#f8fafc",
                        fontSize: 12,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <span style={{ color: "#475569", fontWeight: 600 }}>HIS 最新状态</span>
                      <span
                        className="tabular"
                        style={{
                          fontWeight: 700,
                          color:
                            f.his_latest.status === "removed"
                              ? "#15803d"
                              : f.his_latest.status === "self_pay"
                                ? "#6d28d9"
                                : f.his_latest.status === "updated"
                                  ? "#1d4ed8"
                                  : "#334155",
                        }}
                      >
                        {f.his_latest.status === "removed"
                          ? "已移除 / 退费"
                          : `${fmtQty(f.his_latest.qty)}${f.his_latest.unit_price ? ` × ¥${fmtUnitPrice(f.his_latest.unit_price)}` : ""}${
                              f.his_latest.status === "self_pay" ? "（自费）" : ""
                            }`}
                      </span>
                    </div>
                  )}
                  {f.scene === "pre_order" && (() => {
                    const poRows =
                      f.sub_findings && f.sub_findings.length > 0
                        ? f.sub_findings.map((sf) => ({
                            key: String(sf.id),
                            createdAt: sf.created_at,
                            busiNo: sf.busi_no,
                            orderNo: sf.order_no ?? null,
                            qty: sf.qty,
                            unitPrice: sf.unit_price,
                            amount: sf.violation_amount,
                            hisLatest: sf.his_latest ?? null,
                            isWrittenOff: sf.is_written_off,
                            statusLabel: sf.is_written_off ? sf.handle_method_label || "已核销" : "待处理",
                          }))
                        : [
                            {
                              key: String(f.id),
                              createdAt: f.created_at ?? null,
                              busiNo: f.busi_no ?? null,
                              orderNo: f.order_no ?? null,
                              qty: amtBasis?.totalQty ?? f.qty ?? null,
                              unitPrice: amtBasis?.unitPrice ?? f.unit_price ?? null,
                              amount: f.violation_amount,
                              hisLatest: f.his_latest ?? null,
                              isWrittenOff: f.is_written_off,
                              statusLabel: f.is_written_off ? f.handle_method_label || "已核销" : "待处理",
                            },
                          ];
                    const poTotalAmt = poRows.reduce((s, r) => s + (Number(r.amount) || 0), 0);
                    const poOpenAmt = poRows
                      .filter((r) => !r.isWrittenOff)
                      .reduce((s, r) => s + (Number(r.amount) || 0), 0);
                    return (
                      <div style={{ border: "1px solid #ddd6fe", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
                        <div
                          style={{
                            padding: "7px 10px",
                            background: "#f5f3ff",
                            borderBottom: "1px solid #ddd6fe",
                            fontSize: 12,
                            fontWeight: 700,
                            color: "#5b21b6",
                          }}
                        >
                          事前开单拦截明细（共 {poRows.length} 次）
                        </div>
                        <div style={{ maxHeight: 240, overflowY: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                            <thead>
                              <tr style={{ background: "#faf5ff", color: "#64748b", borderBottom: "1px solid #e9d5ff", position: "sticky", top: 0 }}>
                                <th style={{ padding: "5px 8px", textAlign: "left", fontWeight: 600 }}>拦截时间 / 流水</th>
                                <th style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>拦截时（数量×单价）</th>
                                <th style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>HIS最新</th>
                                <th style={{ padding: "5px 8px", textAlign: "center", fontWeight: 600 }}>状态</th>
                              </tr>
                            </thead>
                            <tbody>
                              {poRows.map((pr) => {
                                const hl = pr.hisLatest;
                                return (
                                  <tr key={pr.key} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                    <td style={{ padding: "5px 8px", color: "#334155" }}>
                                      <div className="tabular">{formatLocalDateTime(pr.createdAt, { empty: "-" })}</div>
                                      {pr.busiNo && (
                                        <div style={{ fontSize: 10.5, color: "#64748b", fontFamily: "ui-monospace, monospace" }}>
                                          {pr.busiNo}
                                        </div>
                                      )}
                                    </td>
                                    <td className="tabular" style={{ padding: "5px 8px", textAlign: "right", whiteSpace: "nowrap", color: "#64748b" }}>
                                      <div>
                                        {pr.qty && pr.unitPrice
                                          ? `${fmtQty(pr.qty)} × ¥${fmtUnitPrice(pr.unitPrice)}`
                                          : pr.qty
                                            ? `${fmtQty(pr.qty)}`
                                            : "-"}
                                      </div>
                                      <div style={{ fontSize: 10.5, color: "#94a3b8" }}>¥{fmtMoney(pr.amount)}</div>
                                    </td>
                                    <td className="tabular" style={{ padding: "5px 8px", textAlign: "right", whiteSpace: "nowrap" }}>
                                      {!hl ? (
                                        <span style={{ color: "#94a3b8" }}>-</span>
                                      ) : hl.status === "removed" ? (
                                        <span className="pill pill-green" style={{ fontSize: 10 }}>
                                          已移除/退费
                                        </span>
                                      ) : hl.status === "self_pay" ? (
                                        <div style={{ color: "#6d28d9", fontWeight: 600 }}>
                                          {hl.unit_price
                                            ? `${fmtQty(hl.qty)} × ¥${fmtUnitPrice(hl.unit_price)}`
                                            : fmtQty(hl.qty)}
                                          <span
                                            style={{
                                              marginLeft: 4,
                                              fontSize: 9.5,
                                              padding: "0 4px",
                                              borderRadius: 4,
                                              background: "#ede9fe",
                                              color: "#5b21b6",
                                            }}
                                          >
                                            自费
                                          </span>
                                        </div>
                                      ) : hl.status === "updated" ? (
                                        <div style={{ color: "#1d4ed8", fontWeight: 700 }}>
                                          <div>
                                            {hl.unit_price
                                              ? `${fmtQty(hl.qty)} × ¥${fmtUnitPrice(hl.unit_price)}`
                                              : fmtQty(hl.qty)}
                                          </div>
                                          {hl.amount != null && (
                                            <div style={{ fontSize: 10.5 }}>¥{fmtMoney(hl.amount)}</div>
                                          )}
                                        </div>
                                      ) : (
                                        <div style={{ color: "#64748b" }}>
                                          {hl.unit_price
                                            ? `${fmtQty(hl.qty)} × ¥${fmtUnitPrice(hl.unit_price)}`
                                            : fmtQty(hl.qty)}
                                        </div>
                                      )}
                                    </td>
                                    <td style={{ padding: "5px 8px", textAlign: "center", whiteSpace: "nowrap" }}>
                                      <span className={`pill ${pr.isWrittenOff ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10 }}>
                                        {pr.statusLabel}
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                            <tfoot>
                              <tr style={{ background: "#faf5ff", borderTop: "1px solid #ddd6fe", fontSize: 11.5 }}>
                                <td colSpan={2} style={{ padding: "6px 8px", color: "#475569", fontWeight: 600 }}>
                                  历史拦截快照累计：<span className="tabular">¥{fmtMoney(poTotalAmt)}</span>
                                </td>
                                <td
                                  colSpan={2}
                                  className="tabular"
                                  style={{
                                    padding: "6px 8px",
                                    textAlign: "right",
                                    fontWeight: 700,
                                    color: poOpenAmt > 0 ? "#b91c1c" : "#15803d",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {poOpenAmt > 0 ? `当前待处理：¥${fmtMoney(poOpenAmt)}` : "当前待处理：¥0.00（已清零）"}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    );
                  })()}
                  {amtBasis && amtBasis.matchedCharges.length > 0 && (
                    <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden", background: "#fff" }}>
                      <div
                        style={{
                          padding: "7px 10px",
                          background: "#f8fafc",
                          borderBottom: "1px solid var(--border)",
                          fontSize: 12,
                          fontWeight: 700,
                          color: "#334155",
                        }}
                      >
                        {f.scene === "pre_order"
                          ? `HIS 已入账同类收费明细（共 ${amtBasis.matchedCharges.length} 笔）`
                          : `本项目计费明细（共 ${amtBasis.matchedCharges.length} 笔）`}
                      </div>
                      <div style={{ maxHeight: 220, overflowY: "auto" }}>
                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11.5 }}>
                          <thead>
                            <tr style={{ background: "#f8fafc", color: "#64748b", borderBottom: "1px solid #e2e8f0", position: "sticky", top: 0 }}>
                              <th style={{ padding: "5px 8px", textAlign: "left", fontWeight: 600 }}>记账时间</th>
                              <th style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>数量</th>
                              <th style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>单价</th>
                              <th style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>金额</th>
                            </tr>
                          </thead>
                          <tbody>
                            {amtBasis.matchedCharges.map((mc) => (
                              <tr key={mc.id} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "5px 8px", color: "#334155", whiteSpace: "nowrap" }}>
                                  {formatLocalDateTime(mc.charged_at, { empty: "-" })}
                                  {mc.is_self_pay && (
                                    <span style={{ marginLeft: 4, fontSize: 10, padding: "0 4px", borderRadius: 3, background: "#fef3c7", color: "#92400e" }}>
                                      自费
                                    </span>
                                  )}
                                </td>
                                <td className="tabular" style={{ padding: "5px 8px", textAlign: "right" }}>
                                  {fmtQty(mc.qty)}
                                </td>
                                <td className="tabular" style={{ padding: "5px 8px", textAlign: "right" }}>
                                  ¥{fmtUnitPrice(mc.unit_price)}
                                </td>
                                <td className="tabular" style={{ padding: "5px 8px", textAlign: "right", fontWeight: 600 }}>
                                  ¥{fmtMoney(mc.total_amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot>
                            <tr style={{ background: "#f8fafc", borderTop: "1px solid #cbd5e1", fontWeight: 700 }}>
                              <td style={{ padding: "6px 8px" }}>合计（{amtBasis.matchedCharges.length} 笔）</td>
                              <td className="tabular" style={{ padding: "6px 8px", textAlign: "right" }}>
                                {fmtQty(amtBasis.matchedCharges.reduce((s, c) => s + (Number(c.qty) || 0), 0))}
                              </td>
                              <td style={{ padding: "6px 8px", textAlign: "right", color: "#64748b" }}>—</td>
                              <td className="tabular" style={{ padding: "6px 8px", textAlign: "right", color: "#b91c1c" }}>
                                ¥{fmtMoney(amtBasis.matchedCharges.reduce((s, c) => s + (Number(c.total_amount) || 0), 0))}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}

              <div style={{ fontWeight: 700, marginTop: 4 }}>
                特批备案记录（{wb!.special_approvals.length}）
              </div>
              {wb!.special_approvals.length === 0 ? (
                <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)" }}>
                  暂无特批备案记录
                </div>
              ) : (
                wb!.special_approvals.map((sp) => {
                  const isRevoked = sp.status === "revoked";
                  return (
                    <div
                      key={sp.id}
                      style={{
                        padding: 10,
                        borderRadius: 8,
                        background: isRevoked ? "#f1f5f9" : "#ecfdf5",
                        border: `1px solid ${isRevoked ? "var(--border)" : "#a7f3d0"}`,
                        opacity: isRevoked ? 0.72 : 1,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong>{SPECIAL_TYPE_LABEL[sp.approval_type] || sp.approval_type}</strong>
                        {isRevoked ? (
                          <span className="pill" style={{ fontSize: 11 }}>
                            已撤消
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: "2px 7px", fontSize: 11.5 }}
                            onClick={() => onRevokeSpecial(sp.id)}
                          >
                            <RotateCcw size={11} /> 撤消
                          </button>
                        )}
                      </div>
                      <div style={{ marginTop: 4, color: "#334155" }}>{sp.reason_text}</div>
                      {sp.item_or_diag_code && (
                        <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                          关联码：{sp.item_or_diag_code}
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {f && (
                <>
                  <div style={{ fontWeight: 700, marginTop: 4 }}>当前疑点沟通留痕</div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 8,
                      background: "#f8fafc",
                      border: "1px solid var(--border)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 5,
                    }}
                  >
                    <div>
                      <span style={{ color: "var(--text-muted)" }}>临床申诉：</span>
                      {f.appeal?.doctor_reason || "暂无"}
                    </div>
                    <div>
                      <span style={{ color: "var(--text-muted)" }}>医保批注：</span>
                      {f.appeal?.auditor_comment || "暂无"}
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 6 }}>
                    <div style={{ fontWeight: 700 }}>申诉佐证附件（{attachments.length}）</div>
                    {onUploadAttachment && (
                      <label
                        className="btn btn-sm"
                        style={{ padding: "2px 8px", fontSize: 11.5, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <Paperclip size={11} /> 上传附件
                        <input
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.pdf"
                          style={{ display: "none" }}
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              onUploadAttachment(f.latest_finding_id || f.id, file, "clinical_evidence");
                            }
                            e.target.value = "";
                          }}
                        />
                      </label>
                    )}
                  </div>
                  {attachmentsLoading ? (
                    <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)", fontSize: 12 }}>
                      正在加载附件列表...
                    </div>
                  ) : attachments.length === 0 ? (
                    <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", color: "var(--text-muted)", fontSize: 12 }}>
                      暂无佐证附件，可上传检验单、会诊记录或患者签字告知书（JPG/PNG/WEBP/PDF，≤10MB）。
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {attachments.map((att) => (
                        <div
                          key={att.attachment_id}
                          style={{
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: "#f8fafc",
                            border: "1px solid var(--border)",
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {att.filename}
                            </div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                              {Math.max(1, Math.round((att.size_bytes || 0) / 1024))} KB · {att.uploaded_by || "上传人"}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                            {onDownloadAttachment && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: "2px 6px", fontSize: 11.5 }}
                                onClick={() => onDownloadAttachment(att)}
                                title="下载/预览附件"
                              >
                                <Download size={11} />
                              </button>
                            )}
                            {onDeleteAttachment && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ padding: "2px 6px", fontSize: 11.5, color: "#dc2626" }}
                                onClick={() => onDeleteAttachment(att.attachment_id, f.latest_finding_id || f.id)}
                                title="删除附件"
                              >
                                <Trash2 size={11} />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>

        {/* Footer Actions */}
        {f && (
          <div
            style={{
              padding: "11px 16px",
              borderTop: "1px solid var(--border)",
              background: "#f8fafc",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <strong className="tabular" style={{ fontSize: 14 }}>
              违规 ¥{fmtMoney(f.violation_amount)}
            </strong>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {f.scene === "pre_order" ? (
                <>
                  {!f.is_written_off && onPreOrderReverify && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={Boolean(busy)}
                      onClick={() => onPreOrderReverify(f)}
                    >
                      {busy.startsWith("po_reverify:") ? "重验中..." : "从HIS重验"}
                    </button>
                  )}
                  {!f.is_written_off && role === "auditor" && onPreOrderManualPass && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      style={{ background: "#059669", borderColor: "#059669" }}
                      disabled={Boolean(busy)}
                      onClick={() => onPreOrderManualPass(f)}
                    >
                      登记通过
                    </button>
                  )}
                  {f.is_written_off &&
                    (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay") &&
                    role === "auditor" &&
                    onPreOrderRevokePass && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={Boolean(busy)}
                      onClick={() => onPreOrderRevokePass(f)}
                    >
                      <RotateCcw size={12} /> 撤消通过
                    </button>
                  )}
                </>
              ) : (
                <>
              {!f.is_written_off && role === "auditor" && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "#d97706", borderColor: "#fde68a" }}
                    disabled={Boolean(busy)}
                    onClick={() => onAction(f, "self_pay")}
                  >
                    转自费
                  </button>
                  {(apStatus === "appealing" || apStatus === "dept_approved") && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: "#dc2626", borderColor: "#fecaca" }}
                      disabled={Boolean(busy)}
                      onClick={() => onAction(f, "reject")}
                    >
                      驳回
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={Boolean(busy)}
                    onClick={() => onAction(f, isApplyInsur ? "to_insur" : "approve")}
                  >
                    {isApplyInsur ? "同意转医保" : "通过"}
                  </button>
                </>
              )}
              {!f.is_written_off && role === "doctor" && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "#d97706", borderColor: "#fde68a" }}
                    disabled={Boolean(busy)}
                    onClick={() => onAction(f, "self_pay")}
                  >
                    转自费
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={Boolean(busy)}
                    onClick={() => onAction(f, f.is_self_pay ? "apply_insur" : "appeal")}
                  >
                    {f.is_self_pay ? "自费转医保" : "报指征申诉"}
                  </button>
                </>
              )}
              {!f.is_written_off && canDeptReview && apStatus === "appealing" && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
                  disabled={Boolean(busy)}
                  onClick={() => onAction(f, "dept_approve")}
                >
                  科审初核
                </button>
              )}
              {f.is_written_off && apStatus === "doctor_self_pay" && role === "auditor" && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                  disabled={Boolean(busy)}
                  onClick={() => onAction(f, "to_insur")}
                >
                  重新转医保
                </button>
              )}
              {f.is_written_off && apStatus === "doctor_self_pay" && role === "doctor" && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                  disabled={Boolean(busy)}
                  onClick={() => onAction(f, "apply_insur")}
                >
                  申请转医保
                </button>
              )}
              {(f.is_written_off || apStatus === "rejected" || apStatus === "appealing" || apStatus === "dept_approved") && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={Boolean(busy)}
                  onClick={() => onAction(f, "revoke")}
                >
                  <RotateCcw size={12} /> 撤消
                </button>
              )}
                </>
              )}
            </div>
          </div>
        )}
        {docked && onOpenModuleHub && (
          <div style={{ padding: "8px 14px", borderTop: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#64748B", background: "#FAFBFD" }}>
            <span>虚线框 = 跨模块可插拔插槽</span>
            <button type="button" onClick={onOpenModuleHub} style={{ border: 0, background: "transparent", color: "#2563EB", fontWeight: 700, cursor: "pointer", padding: 0 }}>
              去模块中心 →
            </button>
          </div>
        )}
      </aside>
  );

  if (docked) return asideNode;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 90,
        display: "flex",
        justifyContent: "flex-end",
        background: "rgba(15, 23, 42, 0.28)",
      }}
      onClick={onClose}
    >
      {asideNode}
    </div>
  );
};
