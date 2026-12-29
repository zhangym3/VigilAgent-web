import React from "react";
import { RotateCcw } from "lucide-react";
import { BatchAction, ReviewRole, WorkbenchFinding } from "./auditTypes";
import { isIfaceGateFinding } from "./ifaceGateHelper";

const PROTECTED_PRE_ORDER_METHODS = new Set([
  "his_popup_self_pay",
  "his_popup_cancelled",
  "manual_pass",
  "manual_self_pay",
  "self_pay_to_insur",
  "special_approval",
  "insur_approved",
  "doctor_self_pay",
]);

interface FindingActionButtonsProps {
  finding: WorkbenchFinding;
  role: ReviewRole;
  canDeptReview?: boolean;
  busy: string;
  variant?: "row" | "drawer";
  isPreOrderView?: boolean;
  findingKey?: string;
  onAction: (f: WorkbenchFinding, action: BatchAction) => void;
  onVerifyFinding?: (f: WorkbenchFinding) => void;
  onPreOrderReverify?: (f: WorkbenchFinding) => void;
  onPreOrderManualPass?: (f: WorkbenchFinding) => void;
  onPreOrderRevokePass?: (f: WorkbenchFinding) => void;
}

/**
 * Unified single-finding action buttons shared by FindingListPanel rows and EvidenceDrawer footer.
 * Guarantees 100% consistent labels, order, color semantics, and role/state guards.
 */
export const FindingActionButtons: React.FC<FindingActionButtonsProps> = ({
  finding: f,
  role,
  canDeptReview = false,
  busy,
  variant = "row",
  isPreOrderView,
  findingKey,
  onAction,
  onVerifyFinding,
  onPreOrderReverify,
  onPreOrderManualPass,
  onPreOrderRevokePass,
}) => {
  const isPO = isPreOrderView ?? f.scene === "pre_order";
  const k = findingKey || f.group_key || String(f.latest_finding_id || f.id);
  const isIface = isIfaceGateFinding(f);
  const apStatus = f.appeal?.status;
  const isApplyInsur =
    apStatus === "appealing" && (f.appeal?.doctor_reason || "").includes("[自费转医保申请]");

  const wrapClick = (fn: () => void) => (e: React.MouseEvent) => {
    if (variant === "row") e.stopPropagation();
    fn();
  };

  if (isPO) {
    const allProtectedClosed =
      f.is_written_off &&
      (!f.open_finding_ids || f.open_finding_ids.length === 0) &&
      Array.isArray(f.sub_findings) &&
      f.sub_findings.length > 0 &&
      f.sub_findings.every(
        (sf) =>
          sf.is_written_off &&
          Boolean(sf.handle_method) &&
          PROTECTED_PRE_ORDER_METHODS.has(String(sf.handle_method))
      );
    const isManualPassClosed =
      f.is_written_off &&
      (f.writeoff_reason === "pre_order_manual_pass" ||
        f.writeoff_reason === "pre_order_manual_self_pay");
    const canRevokeAppeal =
      Boolean(apStatus) &&
      (apStatus === "appealing" ||
        (canDeptReview && apStatus === "dept_approved") ||
        (role === "doctor" && apStatus === "doctor_self_pay") ||
        (role === "auditor" &&
          (apStatus === "insur_approved" ||
            apStatus === "doctor_self_pay" ||
            apStatus === "rejected" ||
            apStatus === "dept_approved")));

    return (
      <>
        {onPreOrderReverify && (
          <button
            type="button"
            className="btn btn-sm"
            title={
              allProtectedClosed
                ? "已通过弹窗转自费/人工登记闭环，无需重复 HIS 重验"
                : f.is_written_off
                  ? "再次从 HIS 实时抓取最新医嘱与费用复核"
                  : "强制从 HIS 抓取最新诊断、病历与费用并重新校验"
            }
            disabled={Boolean(busy) || allProtectedClosed}
            onClick={wrapClick(() => onPreOrderReverify(f))}
          >
            {busy === `po_reverify:${k}` || busy.startsWith(`po_reverify:${k}`)
              ? "重验中..."
              : f.is_written_off
                ? "再次重验"
                : "HIS重验"}
          </button>
        )}

        {/* 模式 1：医生平台自助处置（转自费 / 补证确认或提交二审） */}
        {!f.is_written_off && role === "doctor" && (
          <>
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
              title="医生自助将强制执行项转为自费并生成自费告知书"
              disabled={Boolean(busy)}
              onClick={wrapClick(() => onAction(f, "self_pay"))}
            >
              转自费
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: "#FFFFFF", borderColor: "#7C3AED", background: "#7C3AED", fontWeight: 700 }}
              title="补充临床理由/佐证附件；命中模式1直通策略时自助闭环，否则提交二次审核"
              disabled={Boolean(busy)}
              onClick={wrapClick(() => onAction(f, "appeal"))}
            >
              {apStatus === "rejected" ? "重新提交" : apStatus === "appealing" ? "补充说明" : "补证确认/二审"}
            </button>
            {canDeptReview && apStatus === "appealing" && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
                disabled={Boolean(busy)}
                onClick={wrapClick(() => onAction(f, "dept_approve"))}
              >
                科审初核
              </button>
            )}
          </>
        )}

        {/* 模式 2：医保科 / 特定管理人员二次审核 */}
        {!f.is_written_off && role === "auditor" && (
          <>
            {canDeptReview && (!apStatus || apStatus === "open" || apStatus === "appealing") && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
                disabled={Boolean(busy)}
                onClick={wrapClick(() => onAction(f, "dept_approve"))}
              >
                科审初核
              </button>
            )}
            {(apStatus === "appealing" || apStatus === "dept_approved" || Boolean(f.pre_order_confirm?.confirmed)) && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
                disabled={Boolean(busy)}
                onClick={wrapClick(() => onAction(f, "reject"))}
              >
                驳回
              </button>
            )}
            {(apStatus === "appealing" || apStatus === "dept_approved") && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "#FFFFFF", borderColor: "#2563EB", background: "#2563EB", fontWeight: 700 }}
                disabled={Boolean(busy)}
                onClick={wrapClick(() => onAction(f, "approve"))}
              >
                二审通过
              </button>
            )}
            {onPreOrderManualPass && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                title="登记通过该事前拦截记录（可标记为转自费）"
                disabled={Boolean(busy)}
                onClick={wrapClick(() => onPreOrderManualPass(f))}
              >
                登记通过
              </button>
            )}
          </>
        )}

        {/* 已转自费态：重新转医保 / 申请转医保 */}
        {f.is_written_off && apStatus === "doctor_self_pay" && role === "auditor" && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
            disabled={Boolean(busy)}
            onClick={wrapClick(() => onAction(f, "to_insur"))}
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
            onClick={wrapClick(() => onAction(f, "apply_insur"))}
          >
            申请转医保
          </button>
        )}

        {/* 撤消动作 */}
        {isManualPassClosed && role === "auditor" && onPreOrderRevokePass ? (
          <button
            type="button"
            className="btn btn-sm"
            disabled={Boolean(busy)}
            onClick={wrapClick(() => onPreOrderRevokePass(f))}
          >
            <RotateCcw size={12} /> 撤消通过
          </button>
        ) : (
          canRevokeAppeal && (
            <button
              type="button"
              className="btn btn-sm"
              disabled={Boolean(busy)}
              onClick={wrapClick(() => onAction(f, "revoke"))}
            >
              <RotateCcw size={12} /> 撤消
            </button>
          )
        )}
      </>
    );
  }

  return (
    <>
      {/* 1. 次要动作（最左）：单条实时校验 */}
      {!f.is_written_off && onVerifyFinding && (
        <button
          type="button"
          className="btn btn-sm"
          title="实时核实该项 HIS 退费销账/医保上传状态并仅重审当前项目"
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onVerifyFinding(f))}
        >
          {busy === `verify:${k}` ? "校验中..." : "校验"}
        </button>
      )}

      {/* 2. 科审初核（申诉中） */}
      {!f.is_written_off && canDeptReview && apStatus === "appealing" && (
        <button
          type="button"
          className="btn btn-sm"
          style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onAction(f, "dept_approve"))}
        >
          科审初核
        </button>
      )}

      {/* 3. 危险动作：驳回（仅医保且申诉中） */}
      {!f.is_written_off &&
        role === "auditor" &&
        (apStatus === "appealing" || apStatus === "dept_approved") && (
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
            disabled={Boolean(busy)}
            onClick={wrapClick(() => onAction(f, "reject"))}
          >
            驳回
          </button>
        )}

      {/* 4. 警告动作：转自费（常规疑点，门禁核查无转自费） */}
      {!f.is_written_off && !isIface && (role === "auditor" || role === "doctor") && (
        <button
          type="button"
          className="btn btn-sm"
          style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onAction(f, "self_pay"))}
        >
          转自费
        </button>
      )}

      {/* 5. 主动作（最右）：医保「通过 / 同意转医保」，医生「报指征申诉 / 自费转医保」 */}
      {!f.is_written_off && role === "auditor" && (
        <button
          type="button"
          className="btn btn-sm"
          style={
            isApplyInsur
              ? { color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff", fontWeight: 700 }
              : { color: "#FFFFFF", borderColor: "#2563EB", background: "#2563EB", fontWeight: 700 }
          }
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onAction(f, isApplyInsur ? "to_insur" : "approve"))}
        >
          {isApplyInsur ? "同意转医保" : "通过"}
        </button>
      )}
      {!f.is_written_off && role === "doctor" && !isIface && (
        <button
          type="button"
          className="btn btn-sm"
          style={{ color: "#FFFFFF", borderColor: "#2563EB", background: "#2563EB", fontWeight: 700 }}
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onAction(f, f.is_self_pay ? "apply_insur" : "appeal"))}
        >
          {f.is_self_pay ? "自费转医保" : "报指征申诉"}
        </button>
      )}

      {/* 6. 已核销 / 已申诉态辅助动作 */}
      {f.is_written_off && apStatus === "doctor_self_pay" && role === "auditor" && (
        <button
          type="button"
          className="btn btn-sm"
          style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onAction(f, "to_insur"))}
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
          onClick={wrapClick(() => onAction(f, "apply_insur"))}
        >
          申请转医保
        </button>
      )}
      {(f.is_written_off ||
        apStatus === "rejected" ||
        apStatus === "appealing" ||
        apStatus === "dept_approved") && (
        <button
          type="button"
          className="btn btn-sm"
          disabled={Boolean(busy)}
          onClick={wrapClick(() => onAction(f, "revoke"))}
        >
          <RotateCcw size={12} /> 撤消
        </button>
      )}
    </>
  );
};
