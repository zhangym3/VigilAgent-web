import React from "react";
import { formatLocalDateTime } from "../../lib/datetime";
import { FindingActionButtons } from "./FindingActionButtons";
import {
  BatchAction,
  CenterTab,
  HisLatestSnapshot,
  ReviewRole,
  SEVERITY_META,
  WorkbenchData,
  WorkbenchFinding,
  fmtMoney,
  fmtQty,
  fmtUnitPrice,
  isBlockingSeverity,
  summarizeEvalTrace,
  summarizeViolationAmountBasis,
} from "./auditTypes";
import type { DrawerTab } from "./EvidenceDrawer";

export interface PreOrderFindingCardProps {
  finding: WorkbenchFinding;
  findingKey: string;
  charges: WorkbenchData["charges"];
  role: ReviewRole;
  canDeptReview: boolean;
  busy: string;
  grouped: boolean;
  isChecked: boolean;
  isDrawerOpenHere: boolean;
  isExpanded: boolean;
  onToggleCheck: (key: string) => void;
  onToggleExpand: (key: string) => void;
  onOpenDrawer: (f: WorkbenchFinding, tab: DrawerTab) => void;
  onCenterTabChange: (t: CenterTab) => void;
  onSingleAction: (f: WorkbenchFinding, action: BatchAction) => void;
  onVerifyFinding: (f: WorkbenchFinding) => void;
  onPreOrderReverifyFinding?: (f: WorkbenchFinding) => void;
  onPreOrderManualPassFinding?: (f: WorkbenchFinding) => void;
  onPreOrderRevokePassFinding?: (f: WorkbenchFinding) => void;
  onOpenPreOrderRunDetail?: (runId: number, findingId?: number) => void;
}

function renderHisLatestChip(hl: HisLatestSnapshot | null | undefined) {
  if (!hl) return null;
  if (hl.status === "removed") {
    return (
      <span className="pill pill-green" style={{ fontSize: 10, padding: "0 6px", whiteSpace: "nowrap" }}>
        HIS已移除
      </span>
    );
  }
  const detail = `${fmtQty(hl.qty)}${hl.unit_price ? `×¥${fmtUnitPrice(hl.unit_price)}` : ""}`;
  if (hl.status === "self_pay") {
    return (
      <span
        className="tabular"
        style={{
          fontSize: 10,
          padding: "1px 6px",
          borderRadius: 999,
          background: "#F5F3FF",
          color: "#6D28D9",
          border: "1px solid #DDD6FE",
          fontWeight: 600,
          whiteSpace: "nowrap",
        }}
      >
        HIS最新 {detail} (自费)
      </span>
    );
  }
  if (hl.status === "updated") {
    return (
      <span
        className="tabular"
        style={{
          fontSize: 10,
          padding: "1px 6px",
          borderRadius: 999,
          background: "#EFF6FF",
          color: "#1D4ED8",
          border: "1px solid #BFDBFE",
          fontWeight: 700,
          whiteSpace: "nowrap",
        }}
      >
        HIS最新 {detail}
      </span>
    );
  }
  return (
    <span
      className="tabular"
      style={{
        fontSize: 10,
        padding: "1px 6px",
        borderRadius: 999,
        background: "#F1F5F9",
        color: "#475569",
        border: "1px solid #E2E8F0",
        whiteSpace: "nowrap",
      }}
    >
      HIS最新 {detail}
    </span>
  );
}

export const PreOrderFindingCard: React.FC<PreOrderFindingCardProps> = ({
  finding: f,
  findingKey: k,
  charges,
  role,
  canDeptReview,
  busy,
  grouped,
  isChecked,
  isDrawerOpenHere,
  isExpanded,
  onToggleCheck,
  onToggleExpand,
  onOpenDrawer,
  onCenterTabChange,
  onSingleAction,
  onVerifyFinding,
  onPreOrderReverifyFinding,
  onPreOrderManualPassFinding,
  onPreOrderRevokePassFinding,
  onOpenPreOrderRunDetail,
}) => {
  const hitCnt = f.hit_count || 1;
  const hasSubs = grouped && hitCnt > 1 && Array.isArray(f.sub_findings) && f.sub_findings.length > 0;
  const etObj = f.eval_trace && typeof f.eval_trace === "object" ? (f.eval_trace as Record<string, unknown>) : null;
  const mpObj = etObj?.manual_pass && typeof etObj.manual_pass === "object"
    ? (etObj.manual_pass as Record<string, unknown>)
    : null;
  const lastVerifiedAt = typeof etObj?.last_verified_at === "string" ? etObj.last_verified_at : null;
  const verifyRes = typeof etObj?.verify_result === "string" ? etObj.verify_result : null;
  const hisLiveFlag = typeof etObj?.his_live === "boolean" ? etObj.his_live : null;
  const reverifyClearReason = String(etObj?.reverify_clear_reason ?? "");
  const apStatus = f.appeal?.status;
  const isApplyInsur =
    f.appeal?.appeal_kind === "self_to_insur" ||
    (apStatus === "appealing" && (f.appeal?.doctor_reason || "").includes("[自费转医保申请]"));

  const showPopupConfirm = Boolean(
    f.pre_order_confirm?.confirmed &&
      !f.pre_order_confirm?.cancelled &&
      f.handle_method !== "his_reverify_pass" &&
      reverifyClearReason !== "order_removed_in_his"
  );

  const isManualPass =
    Boolean(mpObj) &&
    f.is_written_off &&
    (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay");
  const isSelfPayReg = f.writeoff_reason === "pre_order_manual_self_pay";
  const isSelfPayClosed =
    f.is_written_off &&
    (isSelfPayReg ||
      f.handle_method === "manual_self_pay" ||
      f.handle_method === "his_popup_self_pay");

  const accentColor = f.is_written_off
    ? isSelfPayClosed
      ? "#8B5CF6"
      : "#10B981"
    : isBlockingSeverity(f.severity)
      ? "#DC2626"
      : f.severity === "self_pay"
        ? "#7C3AED"
        : "#D97706";

  const writeoffReasonLabel =
    f.handle_method && f.handle_method_label
      ? f.handle_method_label
      : f.writeoff_reason === "his_refund"
        ? "HIS退费销帐"
        : f.writeoff_reason === "pre_order_his_reverify_passed"
          ? "HIS重验通过"
          : f.writeoff_reason === "pre_order_manual_pass"
            ? "登记通过"
            : f.writeoff_reason === "pre_order_manual_self_pay"
              ? "登记·转自费"
              : f.writeoff_reason === "item_verify_passed"
                ? "核验通过"
                : f.writeoff_reason === "reaudit_cleared"
                  ? "重审已消除"
                  : f.writeoff_reason === "superseded_by_pre_discharge"
                    ? "预出院覆盖"
                    : "已核销豁免";

  const meta = f.is_written_off
    ? { label: writeoffReasonLabel, cls: isSelfPayClosed ? "pill-purple" : "pill-green" }
    : f.rule_track === "ai_assisted"
      ? { label: "AI辅助线索", cls: "pill-purple" }
      : SEVERITY_META[f.severity] || { label: f.severity || "警示", cls: "pill-amber" };

  const traceInfo = summarizeEvalTrace(f.eval_trace, f.rule_memo, f.is_written_off, f.interception_reason);
  const amtBasis = summarizeViolationAmountBasis(f, charges);
  const primaryBusiNo = f.busi_no || f.pre_order_confirm?.busi_no || "";
  const popupActorTime = [
    f.pre_order_confirm?.actor_name,
    f.pre_order_confirm?.confirmed_at
      ? formatLocalDateTime(f.pre_order_confirm.confirmed_at, { includeSeconds: false, empty: "" })
      : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const cardClass = [
    "po-card",
    f.is_written_off ? "po-card--closed" : "po-card--open",
    isSelfPayClosed ? "po-card--closed-purple" : "",
    isChecked ? "po-card--checked" : "",
    isDrawerOpenHere ? "po-card--active" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const evidenceBg = traceInfo.tone === "fail" ? "#FEF2F2" : "#FFFBEB";
  const evidenceBorder = traceInfo.tone === "fail" ? "#FECACA" : "#FDE68A";
  const evidenceColor = traceInfo.tone === "fail" ? "#991B1B" : "#92400E";

  const ruleText = `${f.rule_code ? `[${f.rule_code}] ` : ""}${f.rule_name || f.rule_memo || "规则命中"}`;

  const renderStatusBadges = () => {
    if (f.disposition_summary && f.disposition_summary.length > 1) {
      return f.disposition_summary.map((ds) => {
        const dsCls =
          ds.code === "open"
            ? "pill-amber"
            : ds.code === "his_reverify_pass" ||
                ds.code === "manual_pass" ||
                ds.code === "self_pay_to_insur" ||
                ds.code === "special_approval"
              ? "pill-green"
              : ds.code === "his_popup_cancelled"
                ? "pill-blue"
                : "pill-purple";
        return (
          <span key={ds.code} className={`pill ${dsCls} tabular`} style={{ fontSize: 10.5 }}>
            {ds.label} ×{ds.count}
          </span>
        );
      });
    }
    return (
      <span className={`pill ${meta.cls}`} style={{ fontSize: 10.5 }}>
        {meta.label}
      </span>
    );
  };

  const renderHitCountBadge = () => {
    if (hitCnt <= 1) return null;
    if (hasSubs) {
      return (
        <button
          type="button"
          className="pill pill-blue tabular"
          style={{
            fontSize: 10.5,
            padding: "1px 6px",
            border: "1px solid #93C5FD",
            cursor: "pointer",
          }}
          title={isExpanded ? "收起明细" : "展开查看每一笔拦截明细"}
          onClick={() => onToggleExpand(k)}
        >
          ×{hitCnt} 笔 {isExpanded ? "▲" : "▼"}
        </button>
      );
    }
    return (
      <span className="pill pill-blue tabular" style={{ fontSize: 10.5, padding: "1px 6px" }}>
        ×{hitCnt} 笔
      </span>
    );
  };

  const renderClosedResolutionText = () => {
    if (isManualPass && mpObj) {
      const actorTime = [
        mpObj.actor_name ? String(mpObj.actor_name) : "",
        mpObj.passed_at ? formatLocalDateTime(String(mpObj.passed_at), { includeSeconds: false, empty: "" }) : "",
      ]
        .filter(Boolean)
        .join(" · ");
      return (
        <span style={{ color: isSelfPayReg ? "#6D28D9" : "#065F46" }}>
          <strong>{isSelfPayReg ? "✓ 登记通过（转自费）" : "✓ 登记通过"}</strong>
          {actorTime ? `（${actorTime}）` : ""}
          {mpObj.reason ? `：${String(mpObj.reason)}` : ""}
        </span>
      );
    }
    if (lastVerifiedAt) {
      const ok = verifyRes === "passed";
      const srcNote = hisLiveFlag === false ? " · 本地降级" : hisLiveFlag === true ? " · HIS实时抓取" : "";
      const removedNote = reverifyClearReason === "order_removed_in_his" ? " · 原医嘱已移除" : "";
      return (
        <span style={{ color: ok ? "#065F46" : "#991B1B" }}>
          <strong>{ok ? "✓ HIS重验通过" : "HIS重验仍命中"}</strong>
          {`（${formatLocalDateTime(lastVerifiedAt, { includeSeconds: false, empty: "" })}${srcNote}）${removedNote}`}
        </span>
      );
    }
    return <span style={{ color: "#334155" }}>{traceInfo.summaryText}</span>;
  };

  return (
    <div className={cardClass} style={{ borderLeftColor: accentColor }}>
      {/* Header Row */}
      <div className="po-card-head">
        <div className="po-card-title-group">
          <input
            type="checkbox"
            checked={isChecked}
            onChange={() => onToggleCheck(k)}
            style={{ width: 15, height: 15, marginTop: 2, accentColor: "#7c3aed", flexShrink: 0 }}
          />
          <div className="po-card-title-line">
            <strong
              style={{
                fontSize: f.is_written_off ? 13.5 : 14,
                fontWeight: f.is_written_off ? 600 : 700,
                color: f.is_written_off ? "#334155" : "#0F172A",
              }}
            >
              {f.item_name || f.item_code || "医嘱项目"}
            </strong>
            {renderHitCountBadge()}
            {renderStatusBadges()}
            {!f.is_written_off && apStatus === "appealing" && (
              <span className={`pill ${isApplyInsur ? "pill-purple" : "pill-blue"}`} style={{ fontSize: 10.5 }}>
                {isApplyInsur ? "自费转医保·待审" : "待初审/二审"}
              </span>
            )}
            {!f.is_written_off && apStatus === "dept_approved" && (
              <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                科审已过·待医保终审
              </span>
            )}
            {!f.is_written_off && apStatus === "rejected" && (
              <span className="pill pill-red" style={{ fontSize: 10.5 }}>
                二审已驳回·待处理
              </span>
            )}
            {showPopupConfirm && !(f.is_written_off && isSelfPayReg) && (
              <span
                className={`po-popup-chip ${f.pre_order_confirm?.self_pay ? "po-popup-chip--purple" : ""}`}
                title={f.pre_order_confirm?.busi_no ? `流水号：${f.pre_order_confirm.busi_no}` : undefined}
              >
                <strong>{f.pre_order_confirm?.self_pay ? "弹窗转自费" : "弹窗强制执行"}</strong>
                {popupActorTime && <span>· {popupActorTime}</span>}
              </span>
            )}
            {f.is_written_off && isManualPass && !isSelfPayReg && mpObj?.reverted_from_self_pay === true && (
              <span className="pill pill-blue" style={{ fontSize: 10 }}>
                已由自费转回医保
              </span>
            )}
            {f.is_written_off && isManualPass && !isSelfPayReg && mpObj?.reverted_from_self_pay !== true && Boolean(mpObj?.grant_clearance) && (
              <span className="pill pill-green" style={{ fontSize: 10 }}>
                已授放行凭证
              </span>
            )}
            {((showPopupConfirm && f.pre_order_confirm?.self_pay) || (isManualPass && isSelfPayReg)) && (
              <button
                type="button"
                onClick={() => onCenterTabChange("selfbill")}
                style={{
                  border: "1px solid #C4B5FD",
                  background: "#FFFFFF",
                  color: "#6D28D9",
                  borderRadius: 999,
                  padding: "1px 7px",
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                查看自费告知
              </button>
            )}
          </div>
        </div>

        {/* Right: Amount + Run Detail + Row Actions */}
        <div className="po-card-actions">
          <button
            type="button"
            className="po-amt-btn"
            onClick={() => onOpenDrawer(f, "emr")}
            title={amtBasis.detailText || "点击查看病历与计费明细"}
          >
            <strong
              className="tabular"
              style={{
                fontSize: f.is_written_off ? 13 : 14,
                color: f.is_written_off
                  ? "var(--text-muted)"
                  : isBlockingSeverity(f.severity)
                    ? "#DC2626"
                    : "var(--text-main)",
                textDecoration: f.is_written_off ? "line-through" : "none",
              }}
            >
              ¥{fmtMoney(f.violation_amount)}
            </strong>
            <span className="tabular" style={{ fontSize: 10.5, color: "#64748B", whiteSpace: "nowrap" }}>
              {amtBasis.shortLabel ? `${amtBasis.shortLabel} · ` : ""}
              <span style={{ color: "#2563EB", fontWeight: 600 }}>明细 ›</span>
            </span>
          </button>

          {f.audit_run_id && onOpenPreOrderRunDetail && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: "#1D4ED8", borderColor: "#BFDBFE", background: "#EFF6FF" }}
              title="打开本次开单批次完整明细（含本次开单清单、规则公式与弹窗回执）"
              onClick={() => onOpenPreOrderRunDetail(f.audit_run_id!, f.latest_finding_id || f.id)}
            >
              批次明细
            </button>
          )}

          <FindingActionButtons
            finding={f}
            role={role}
            canDeptReview={canDeptReview}
            busy={busy}
            variant="row"
            isPreOrderView={true}
            findingKey={k}
            onAction={onSingleAction}
            onVerifyFinding={onVerifyFinding}
            onPreOrderReverify={onPreOrderReverifyFinding}
            onPreOrderManualPass={onPreOrderManualPassFinding}
            onPreOrderRevokePass={onPreOrderRevokePassFinding}
          />
        </div>
      </div>

      {/* Body: Pending vs Closed */}
      {!f.is_written_off ? (
        <>
          <button
            type="button"
            className="po-evidence-btn"
            onClick={() => onOpenDrawer(f, "rule")}
            style={{
              background: evidenceBg,
              borderColor: evidenceBorder,
              color: evidenceColor,
            }}
          >
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 3 }}>
                {f.rule_code && (
                  <code
                    style={{
                      fontSize: 11,
                      fontFamily: "ui-monospace, Consolas, monospace",
                      background: "rgba(255,255,255,0.75)",
                      border: `1px solid ${evidenceBorder}`,
                      borderRadius: 4,
                      padding: "0 5px",
                      color: evidenceColor,
                    }}
                  >
                    {f.rule_code}
                  </code>
                )}
                <strong style={{ fontSize: 12.5 }}>{f.rule_name || f.rule_memo || "规则命中"}</strong>
                {lastVerifiedAt && verifyRes !== "passed" && (
                  <span
                    className="tabular"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: "0 6px",
                      borderRadius: 999,
                      background: "#FFFFFF",
                      border: "1px solid #FECACA",
                      color: "#B91C1C",
                      whiteSpace: "nowrap",
                    }}
                  >
                    HIS重验仍命中 · {formatLocalDateTime(lastVerifiedAt, { includeSeconds: false, empty: "" })}
                    {hisLiveFlag === false ? " · 本地降级" : hisLiveFlag === true ? " · HIS实时" : ""}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, lineHeight: 1.5, color: evidenceColor }}>
                {traceInfo.summaryText}
              </div>
            </div>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                color: "#2563EB",
                whiteSpace: "nowrap",
                flexShrink: 0,
                alignSelf: "center",
              }}
            >
              规则与证据 ›
            </span>
          </button>

          {f.pre_order_reason && (
            <div className="po-reason-callout">
              <strong>事前弹窗已说明：</strong>
              <span>{f.pre_order_reason}</span>
            </div>
          )}

          {f.appeal?.doctor_reason && (
            <div
              style={{
                marginTop: 6,
                padding: "4px 10px",
                borderRadius: 7,
                background: "#F5F3FF",
                border: "1px solid #DDD6FE",
                color: "#5B21B6",
                fontSize: 11.5,
                lineHeight: 1.45,
              }}
            >
              <strong>医生补证说明：</strong>
              <span>{f.appeal.doctor_reason}</span>
            </div>
          )}

          {f.appeal?.auditor_comment && (
            <div
              style={{
                marginTop: 6,
                padding: "4px 10px",
                borderRadius: 7,
                background: apStatus === "rejected" ? "#FEF2F2" : "#F0FDFA",
                border: `1px solid ${apStatus === "rejected" ? "#FECACA" : "#99F6E4"}`,
                color: apStatus === "rejected" ? "#991B1B" : "#0F766E",
                fontSize: 11.5,
                lineHeight: 1.45,
              }}
            >
              <strong>{apStatus === "rejected" ? "二审驳回批注：" : "审核批注："}</strong>
              <span>{f.appeal.auditor_comment}</span>
            </div>
          )}

          <div className="po-card-foot tabular">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              {f.created_at && <span>最新拦截 {formatLocalDateTime(f.created_at, { empty: "-" })}</span>}
              {primaryBusiNo && (
                <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#475569" }}>
                  流水 {primaryBusiNo}
                </span>
              )}
              {renderHisLatestChip(f.his_latest)}
            </div>
            {hasSubs && (
              <button
                type="button"
                onClick={() => onToggleExpand(k)}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "#6D28D9",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  padding: 0,
                  whiteSpace: "nowrap",
                }}
              >
                {isExpanded ? "收起明细 ▴" : `展开 ${f.sub_findings!.length} 笔拦截明细 ▾`}
              </button>
            )}
          </div>
        </>
      ) : (
        <div className="po-closed-strip">
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", minWidth: 0, flex: "1 1 300px" }}>
            {renderClosedResolutionText()}
            <button
              type="button"
              onClick={() => onOpenDrawer(f, "rule")}
              style={{
                border: 0,
                background: "transparent",
                padding: 0,
                fontSize: 11.5,
                color: "#2563EB",
                cursor: "pointer",
                textAlign: "left",
              }}
              title="查看规则与证据明细"
            >
              <span style={{ color: "#64748B" }}>{ruleText}</span> · <span style={{ fontWeight: 600 }}>证据 ›</span>
            </button>
          </div>
          <div className="tabular" style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 11, color: "#64748B" }}>
            {primaryBusiNo && (
              <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#475569" }}>
                流水 {primaryBusiNo}
              </span>
            )}
            {renderHisLatestChip(f.his_latest)}
            {hasSubs && (
              <button
                type="button"
                onClick={() => onToggleExpand(k)}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "#6D28D9",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                  padding: 0,
                  whiteSpace: "nowrap",
                }}
              >
                {isExpanded ? "收起明细 ▴" : `展开 ${f.sub_findings!.length} 笔明细 ▾`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Expanded Multi-Hit Sub-Findings Table */}
      {hasSubs && isExpanded && (
        <div className="po-sub-table-wrap">
          <table className="po-sub-table">
            <thead>
              <tr>
                <th>拦截时间 / 流水</th>
                <th>级别 / 状态</th>
                <th>拦截说明</th>
                <th>开单 vs HIS最新</th>
                <th style={{ textAlign: "right" }}>违规额</th>
                <th style={{ textAlign: "right", width: 82 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {f.sub_findings!.map((sf) => {
                const sfSevMeta = SEVERITY_META[sf.severity] || { label: sf.severity, cls: "pill-amber" };
                const sfWoLabel = sf.is_written_off ? sf.handle_method_label || "已核销" : "待处理";
                return (
                  <tr key={sf.id}>
                    <td className="tabular" style={{ whiteSpace: "nowrap" }}>
                      <div style={{ color: "#334155", fontFamily: "ui-monospace, monospace" }}>
                        {formatLocalDateTime(sf.created_at, { empty: "-" })}
                      </div>
                      {sf.busi_no && (
                        <div style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                          {sf.busi_no}
                        </div>
                      )}
                    </td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
                        <span className={`pill ${sfSevMeta.cls}`} style={{ fontSize: 10 }}>
                          {sfSevMeta.label}
                        </span>
                        <span className={`pill ${sf.is_written_off ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10 }}>
                          {sfWoLabel}
                        </span>
                      </div>
                    </td>
                    <td style={{ color: "#334155", wordBreak: "break-word", maxWidth: 320 }}>
                      {sf.interception_reason || sf.rule_memo || "—"}
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        {sf.qty && sf.unit_price && (
                          <span className="tabular" style={{ fontSize: 10.5, color: "#64748B", whiteSpace: "nowrap" }}>
                            拦截 {fmtQty(sf.qty)}×¥{fmtUnitPrice(sf.unit_price)}
                          </span>
                        )}
                        {renderHisLatestChip(sf.his_latest)}
                      </div>
                    </td>
                    <td className="tabular" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <strong
                        style={{
                          color: sf.is_written_off ? "#94A3B8" : "#DC2626",
                          textDecoration: sf.is_written_off ? "line-through" : "none",
                        }}
                      >
                        ¥{fmtMoney(sf.violation_amount)}
                      </strong>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      {sf.audit_run_id && onOpenPreOrderRunDetail ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "1px 7px", fontSize: 10.5, color: "#1D4ED8", borderColor: "#BFDBFE", background: "#EFF6FF" }}
                          onClick={() => onOpenPreOrderRunDetail(sf.audit_run_id!, sf.id)}
                        >
                          批次明细
                        </button>
                      ) : (
                        <span style={{ color: "#94A3B8" }}>-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
