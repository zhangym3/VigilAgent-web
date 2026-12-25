import React from "react";
import { AlertTriangle, CalendarClock, Check, CheckCircle2, FileWarning, Paperclip, ShieldAlert, Sparkles, X } from "lucide-react";
import {
  AiAppealDraftResult,
  QUICK_REASONS_APPEAL,
  QUICK_REASONS_APPLY_INSUR,
  QUICK_REASONS_DEPT_APPROVE,
  QUICK_REASONS_INP_REPEAT,
  QUICK_REASONS_PASS,
  QUICK_REASONS_PRE_ORDER_PASS,
  QUICK_REASONS_REJECT,
  QUICK_REASONS_SELF_PAY,
  WorkflowModalMode,
} from "./auditTypes";

export interface PreDischargeGateBlock {
  message: string;
  price_issues: Array<{ rule_code?: string; category: string; detail: string; severity?: string }>;
  unsigned_self_pay_items: Array<{ item_code: string; item_name: string }>;
  open_pre_order_items?: Array<{ finding_id: number; item_code: string; item_name: string; severity?: string; rule_memo?: string }>;
}

interface WorkflowActionModalProps {
  open: boolean;
  mode: WorkflowModalMode;
  targetLabel: string;
  itemCount: number;
  reason: string;
  onReasonChange: (v: string) => void;
  dischargeAt: string;
  onDischargeAtChange: (v: string) => void;
  runPriceCheck?: boolean;
  onRunPriceCheckChange?: (v: boolean) => void;
  quotaAmount?: string;
  onQuotaAmountChange?: (v: string) => void;
  quotaQty?: string;
  onQuotaQtyChange?: (v: string) => void;
  validUntil?: string;
  onValidUntilChange?: (v: string) => void;
  noticeSigned?: boolean;
  onNoticeSignedChange?: (v: boolean) => void;
  markSelfPay?: boolean;
  onMarkSelfPayChange?: (v: boolean) => void;
  grantClearance?: boolean;
  onGrantClearanceChange?: (v: boolean) => void;
  attachments?: File[];
  onAttachmentsChange?: (files: File[]) => void;
  canGenerateAiDraft?: boolean;
  onGenerateAiDraft?: () => void;
  aiDraftLoading?: boolean;
  aiDraftMeta?: AiAppealDraftResult | null;
  gateBlocked?: PreDischargeGateBlock | null;
  onForceOverride?: () => void;
  onJumpSelfBill?: () => void;
  onJumpPreOrder?: () => void;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
}

const MODE_CFG: Record<
  WorkflowModalMode,
  {
    title: string;
    btnText: string;
    btnBg: string;
    chipBorder: string;
    chipBg: string;
    chipColor: string;
    placeholder: string;
    required: boolean;
    chips: string[];
    iconColor: string;
  }
> = {
  appeal: {
    title: "填写临床指征申诉理由",
    btnText: "提交申诉",
    btnBg: "#2563eb",
    chipBorder: "#2563eb",
    chipBg: "#eff6ff",
    chipColor: "#1d4ed8",
    placeholder: "请输入临床指征与病历证据说明（必填，提交医保办审核）...",
    required: true,
    chips: QUICK_REASONS_APPEAL,
    iconColor: "#2563eb",
  },
  dept_approve: {
    title: "科室初审确认（呈报医保办复核）",
    btnText: "确认科审通过",
    btnBg: "#0f766e",
    chipBorder: "#0f766e",
    chipBg: "#f0fdfa",
    chipColor: "#0f766e",
    placeholder: "请输入科主任初审意见（可选，默认呈报医保办复核）...",
    required: false,
    chips: QUICK_REASONS_DEPT_APPROVE,
    iconColor: "#0f766e",
  },
  reject: {
    title: "填写医保审核驳回理由",
    btnText: "确认驳回",
    btnBg: "#dc2626",
    chipBorder: "#dc2626",
    chipBg: "#fef2f2",
    chipColor: "#dc2626",
    placeholder: "请输入驳回理由（必填，将记入审核批注与操作留痕）...",
    required: true,
    chips: QUICK_REASONS_REJECT,
    iconColor: "#dc2626",
  },
  pass: {
    title: "填写通过理由 / 临床指征说明",
    btnText: "确认通过",
    btnBg: "#059669",
    chipBorder: "#059669",
    chipBg: "#ecfdf5",
    chipColor: "#047857",
    placeholder: "请输入通过理由或临床指征说明（可选，建议留痕）...",
    required: false,
    chips: QUICK_REASONS_PASS,
    iconColor: "#059669",
  },
  self_pay: {
    title: "确认转为自费项目",
    btnText: "确认转自费",
    btnBg: "#d97706",
    chipBorder: "#d97706",
    chipBg: "#fffbeb",
    chipColor: "#b45309",
    placeholder: "请填写转自费说明（可选，将记入操作留痕）...",
    required: false,
    chips: QUICK_REASONS_SELF_PAY,
    iconColor: "#d97706",
  },
  apply_insur: {
    title: "发起自费转医保申请（F008）",
    btnText: "提交申请",
    btnBg: "#2563eb",
    chipBorder: "#2563eb",
    chipBg: "#eff6ff",
    chipColor: "#1d4ed8",
    placeholder: "请输入申请转回医保支付的原因（必填）...",
    required: true,
    chips: QUICK_REASONS_APPLY_INSUR,
    iconColor: "#2563eb",
  },
  pre_discharge: {
    title: "办理患者预出院（PatOutTime）",
    btnText: "确认预出院",
    btnBg: "#2563eb",
    chipBorder: "#2563eb",
    chipBg: "#eff6ff",
    chipColor: "#1d4ed8",
    placeholder: "预出院备注（可选）...",
    required: false,
    chips: ["正常出院", "转院继续治疗", "好转自动出院"],
    iconColor: "#2563eb",
  },
  inp_repeat: {
    title: "二次住院指征说明（InpRepeat）",
    btnText: "提交报指征",
    btnBg: "#d97706",
    chipBorder: "#d97706",
    chipBg: "#fffbeb",
    chipColor: "#b45309",
    placeholder: "请输入非计划再入院/二次住院指征说明（必填）...",
    required: true,
    chips: QUICK_REASONS_INP_REPEAT,
    iconColor: "#d97706",
  },
  pre_order_manual_pass: {
    title: "登记通过",
    btnText: "确认登记通过",
    btnBg: "#059669",
    chipBorder: "#059669",
    chipBg: "#ecfdf5",
    chipColor: "#047857",
    placeholder: "请输入登记说明（可选）...",
    required: false,
    chips: QUICK_REASONS_PRE_ORDER_PASS,
    iconColor: "#059669",
  },
};

export const WorkflowActionModal: React.FC<WorkflowActionModalProps> = ({
  open,
  mode,
  targetLabel,
  itemCount,
  reason,
  onReasonChange,
  dischargeAt,
  onDischargeAtChange,
  runPriceCheck = true,
  onRunPriceCheckChange,
  quotaAmount = "",
  onQuotaAmountChange,
  quotaQty = "",
  onQuotaQtyChange,
  validUntil = "",
  onValidUntilChange,
  noticeSigned = false,
  onNoticeSignedChange,
  markSelfPay = false,
  onMarkSelfPayChange,
  attachments = [],
  onAttachmentsChange,
  canGenerateAiDraft = false,
  onGenerateAiDraft,
  aiDraftLoading = false,
  aiDraftMeta,
  gateBlocked,
  onForceOverride,
  onJumpSelfBill,
  onJumpPreOrder,
  onClose,
  onConfirm,
  busy,
}) => {
  if (!open) return null;
  const cfg = MODE_CFG[mode];
  const disabled = Boolean(busy) || (cfg.required && !reason.trim());
  const isPreOrderSelfPay = mode === "pre_order_manual_pass" && markSelfPay;
  const effectiveBtnText = isPreOrderSelfPay ? "确认登记（转自费）" : cfg.btnText;
  const effectiveBtnBg = isPreOrderSelfPay ? "#d97706" : cfg.btnBg;

  const renderIcon = () => {
    if (mode === "pass" || mode === "pre_order_manual_pass") return <CheckCircle2 size={18} style={{ color: cfg.iconColor }} />;
    if (mode === "pre_discharge") return <CalendarClock size={18} style={{ color: cfg.iconColor }} />;
    if (mode === "inp_repeat") return <FileWarning size={18} style={{ color: cfg.iconColor }} />;
    return <ShieldAlert size={18} style={{ color: cfg.iconColor }} />;
  };

  return (
    <div className="modal-backdrop" style={{ zIndex: 120 }} onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 470 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
          {renderIcon()}
          <strong style={{ fontSize: 16 }}>{cfg.title}</strong>
        </div>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginBottom: 12 }}>
          对象：{targetLabel}
          {itemCount > 0 ? `（共 ${itemCount} 条明细）` : ""}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {mode === "pre_discharge" && (
            <>
              <div>
                <label style={{ display: "block", fontSize: 12, color: "var(--text-sub)", marginBottom: 4 }}>
                  计划出院时间
                </label>
                <input
                  className="input"
                  type="datetime-local"
                  value={dischargeAt}
                  onChange={(e) => onDischargeAtChange(e.target.value)}
                  style={{ width: "100%" }}
                />
              </div>
              {onRunPriceCheckChange && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12.5,
                    color: "var(--text-main)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={runPriceCheck}
                    onChange={(e) => onRunPriceCheckChange(e.target.checked)}
                    style={{ width: 14, height: 14, accentColor: "#2563eb" }}
                  />
                  办理前执行物价预检（床位 / 护理 / 诊查 / 医废 / 血糖）
                </label>
              )}
              {gateBlocked && (
                <div
                  style={{
                    padding: "10px 12px",
                    borderRadius: 9,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                    fontSize: 12,
                  }}
                >
                  <div style={{ fontWeight: 700, color: "#b91c1c" }}>{gateBlocked.message}</div>
                  {gateBlocked.price_issues.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 3, color: "#7f1d1d" }}>
                      {gateBlocked.price_issues.map((pi, idx) => (
                        <div key={idx}>
                          • <strong>{pi.category}</strong>：{pi.detail}
                        </div>
                      ))}
                    </div>
                  )}
                  {gateBlocked.unsigned_self_pay_items.length > 0 && (
                    <div style={{ color: "#92400e", marginTop: 2 }}>
                      <div style={{ fontWeight: 700 }}>
                        待签《自费项目告知书》（{gateBlocked.unsigned_self_pay_items.length} 项）：
                      </div>
                      <div style={{ marginTop: 2 }}>
                        {gateBlocked.unsigned_self_pay_items
                          .slice(0, 5)
                          .map((u) => u.item_name || u.item_code)
                          .join("、")}
                        {gateBlocked.unsigned_self_pay_items.length > 5 ? " 等" : ""}
                      </div>
                    </div>
                  )}
                  {gateBlocked.open_pre_order_items && gateBlocked.open_pre_order_items.length > 0 && (
                    <div style={{ color: "#6d28d9", marginTop: 2 }}>
                      <div style={{ fontWeight: 700 }}>
                        待处理事前开单拦截（{gateBlocked.open_pre_order_items.length} 条，出院预审前必须全部处理）：
                      </div>
                      <div style={{ marginTop: 2 }}>
                        {gateBlocked.open_pre_order_items
                          .slice(0, 5)
                          .map((u) => u.item_name || u.item_code || "事前拦截项")
                          .join("、")}
                        {gateBlocked.open_pre_order_items.length > 5 ? " 等" : ""}
                      </div>
                    </div>
                  )}
                  <div style={{ display: "flex", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
                    {gateBlocked.open_pre_order_items && gateBlocked.open_pre_order_items.length > 0 && onJumpPreOrder && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: "#f5f3ff", borderColor: "#c4b5fd", color: "#6d28d9", fontWeight: 700 }}
                        onClick={onJumpPreOrder}
                      >
                        前往事前开单拦截处理
                      </button>
                    )}
                    {gateBlocked.unsigned_self_pay_items.length > 0 && onJumpSelfBill && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: "#fffbeb", borderColor: "#fcd34d", color: "#b45309" }}
                        onClick={onJumpSelfBill}
                      >
                        前往自费告知单
                      </button>
                    )}
                    {onForceOverride && !(gateBlocked.open_pre_order_items && gateBlocked.open_pre_order_items.length > 0) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(busy) || !reason.trim()}
                        style={{
                          background: "#dc2626",
                          borderColor: "#dc2626",
                          color: "#fff",
                          opacity: Boolean(busy) || !reason.trim() ? 0.55 : 1,
                        }}
                        onClick={onForceOverride}
                      >
                        填写说明强制放行
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}

          {mode === "pre_order_manual_pass" && onMarkSelfPayChange && (
            <label
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                fontSize: 12.5,
                color: markSelfPay ? "#92400e" : "#065f46",
                background: markSelfPay ? "#fffbeb" : "#ecfdf5",
                border: `1px solid ${markSelfPay ? "#fcd34d" : "#a7f3d0"}`,
                borderRadius: 8,
                padding: "9px 11px",
                cursor: "pointer",
                lineHeight: 1.45,
              }}
            >
              <input
                type="checkbox"
                checked={markSelfPay}
                onChange={(e) => onMarkSelfPayChange(e.target.checked)}
                style={{ width: 15, height: 15, marginTop: 2, accentColor: "#d97706", flexShrink: 0 }}
              />
              <span>
                <strong>标记为转自费</strong>
                <div style={{ fontSize: 11.5, opacity: 0.85, marginTop: 2 }}>
                  {markSelfPay
                    ? "勾选后将把该项目标记为自费并生成待签《自费项目告知书》。"
                    : "不勾选则正常登记通过，并自动同步事前放行凭证。"}
                </div>
              </span>
            </label>
          )}

          {mode === "pass" && (onQuotaAmountChange || onQuotaQtyChange || onValidUntilChange) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {onQuotaAmountChange && (
                <div>
                  <label style={{ display: "block", fontSize: 12, color: "var(--text-sub)", marginBottom: 4 }}>
                    核准额度上限（元，可选；留空默认按该项目当前在院累计金额放行）
                  </label>
                  <input
                    className="input tabular"
                    value={quotaAmount}
                    onChange={(e) => onQuotaAmountChange(e.target.value)}
                    placeholder="例如：500.00（留空则自动匹配当前累计金额）"
                    style={{ width: "100%" }}
                  />
                </div>
              )}
              {(onQuotaQtyChange || onValidUntilChange) && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {onQuotaQtyChange && (
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "var(--text-sub)", marginBottom: 4 }}>
                        核准数量上限（次/支，可选）
                      </label>
                      <input
                        className="input tabular"
                        value={quotaQty}
                        onChange={(e) => onQuotaQtyChange(e.target.value)}
                        placeholder="例如：3"
                        style={{ width: "100%" }}
                      />
                    </div>
                  )}
                  {onValidUntilChange && (
                    <div>
                      <label style={{ display: "block", fontSize: 12, color: "var(--text-sub)", marginBottom: 4 }}>
                        核准有效期至（可选）
                      </label>
                      <input
                        className="input"
                        type="date"
                        value={validUntil}
                        onChange={(e) => onValidUntilChange(e.target.value)}
                        style={{ width: "100%" }}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {mode === "self_pay" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div
                style={{
                  padding: "8px 10px",
                  borderRadius: 8,
                  background: "#fffbeb",
                  border: "1px solid #fcd34d",
                  color: "#92400e",
                  fontSize: 12,
                  lineHeight: 1.5,
                  display: "flex",
                  gap: 7,
                  alignItems: "flex-start",
                }}
              >
                <AlertTriangle size={14} style={{ color: "#d97706", flexShrink: 0, marginTop: 2 }} />
                <span>确认后将同步更新本院自费明细并尝试回写 HIS；若未勾选已签署告知书，将生成待签告知单并在预出院时提示补签。</span>
              </div>
              {onNoticeSignedChange && (
                <label
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12.5,
                    color: "var(--text-main)",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={noticeSigned}
                    onChange={(e) => onNoticeSignedChange(e.target.checked)}
                    style={{ width: 14, height: 14, accentColor: "#d97706" }}
                  />
                  患者已签署《自费项目告知书》（勾选后直接记为已签，否则生成待签告知单）
                </label>
              )}
            </div>
          )}

          {(mode === "appeal" || mode === "apply_insur") && canGenerateAiDraft && onGenerateAiDraft && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={Boolean(busy) || aiDraftLoading}
                  onClick={onGenerateAiDraft}
                  style={{
                    color: "#6d28d9",
                    borderColor: "#ddd6fe",
                    background: "#f5f3ff",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <Sparkles size={13} />
                  {aiDraftLoading ? "正在生成草稿..." : "AI 生成申诉草稿（Wiki 政策 + 病历证据）"}
                </button>
                {aiDraftMeta?.wiki_grounded && (
                  <span className="pill pill-green" style={{ fontSize: 11 }}>
                    已关联政策依据
                  </span>
                )}
              </div>
              {aiDraftMeta?.missing_hard_evidence && aiDraftMeta.evidence_warning && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "#fffbeb",
                    border: "1px solid #fcd34d",
                    color: "#92400e",
                    fontSize: 12,
                    lineHeight: 1.5,
                    display: "flex",
                    gap: 7,
                    alignItems: "flex-start",
                  }}
                >
                  <AlertTriangle size={14} style={{ color: "#d97706", flexShrink: 0, marginTop: 2 }} />
                  <span>{aiDraftMeta.evidence_warning}</span>
                </div>
              )}
            </div>
          )}

          {(mode === "appeal" || mode === "apply_insur") && onAttachmentsChange && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <label
                  className="btn btn-sm"
                  style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 5 }}
                >
                  <Paperclip size={13} />
                  添加佐证附件（JPG/PNG/WEBP/PDF，≤10MB）
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf"
                    multiple
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      if (picked.length > 0) {
                        onAttachmentsChange([...attachments, ...picked]);
                      }
                      e.target.value = "";
                    }}
                  />
                </label>
                {attachments.length > 0 && (
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    已选 {attachments.length} 个文件（提交申诉后自动上传）
                  </span>
                )}
              </div>
              {attachments.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {attachments.map((file, idx) => (
                    <div
                      key={`${file.name}-${idx}`}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "4px 8px",
                        borderRadius: 6,
                        background: "#f8fafc",
                        border: "1px solid var(--border)",
                        fontSize: 12,
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {file.name}（{Math.max(1, Math.round(file.size / 1024))} KB）
                      </span>
                      <button
                        type="button"
                        style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748b", padding: 2 }}
                        onClick={() => onAttachmentsChange(attachments.filter((_, i) => i !== idx))}
                        aria-label="移除附件"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {cfg.chips.map((chip) => {
              const active = reason.trim() === chip;
              return (
                <button
                  key={chip}
                  type="button"
                  className="btn btn-sm"
                  style={{
                    background: active ? cfg.chipBg : "#fff",
                    borderColor: active ? cfg.chipBorder : "var(--border)",
                    color: active ? cfg.chipColor : "var(--text-sub)",
                    fontSize: 12,
                  }}
                  onClick={() => onReasonChange(chip)}
                >
                  {active && <Check size={11} />} {chip}
                </button>
              );
            })}
          </div>

          <textarea
            className="textarea"
            rows={3}
            autoFocus={mode !== "pre_discharge"}
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder={cfg.placeholder}
          />

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className="btn"
              style={{
                background: effectiveBtnBg,
                borderColor: effectiveBtnBg,
                color: "#fff",
                opacity: disabled ? 0.55 : 1,
              }}
              onClick={onConfirm}
              disabled={disabled}
            >
              {busy ? "提交中..." : effectiveBtnText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
