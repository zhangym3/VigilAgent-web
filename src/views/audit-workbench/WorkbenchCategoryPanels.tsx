import React, { useState } from "react";
import { CheckCircle2, Plus, ShieldCheck, XCircle } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import { DrgApplyRow, FIXED_CHARGE_OPTIONS, SpecialApprovalRow, WorkbenchData, fmtMoney } from "./auditTypes";

const SPECIAL_TYPE_ZH: Record<string, string> = {
  fixed_appr: "固定费用免收",
  fixed_appr_item: "定点项目备案",
  repeat_hospitalization: "15天重复住院",
  repeat_admission: "15天重复住院",
  special_item: "耗材/限用药特批",
  disease_quota: "病种超限额特批",
};

const DRG_TYPE_ZH: Record<string, { label: string; color: string; bg: string; bd: string }> = {
  high_multiplier: { label: "DRG高倍率", color: "#047857", bg: "#ECFDF5", bd: "#A7F3D0" },
  special_case: { label: "特例单议", color: "#0F766E", bg: "#F0FDFA", bd: "#99F6E4" },
  pay_by_day: { label: "按床日付费", color: "#0284C7", bg: "#F0F9FF", bd: "#BAE6FD" },
  overrun_note: { label: "超支说明", color: "#64748B", bg: "#F8FAFC", bd: "#CBD5E1" },
};

const CHARGE_LABEL: Record<string, string> = Object.fromEntries(
  FIXED_CHARGE_OPTIONS.map((x) => [x.code, x.label])
);

export const SpecialApprovalsInlinePanel: React.FC<{
  wb: WorkbenchData;
  isAuditor: boolean;
  onOpenNew: () => void;
  onChanged: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ wb, isAuditor, onOpenNew, onChanged, onError }) => {
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejectId, setRejectId] = useState<number | null>(null);
  const [rejectText, setRejectText] = useState("");
  const rows: SpecialApprovalRow[] = wb.special_approvals || [];

  const decide = async (id: number, approved: boolean) => {
    if (!approved && !rejectText.trim()) {
      onError("驳回理由不能为空");
      return;
    }
    setBusyId(id);
    try {
      await apiFetch(`/api/v1/special-approvals/${id}/decide`, {
        method: "POST",
        body: JSON.stringify({
          approved,
          auditor_comment: approved ? "医保核准生效" : rejectText.trim(),
        }),
      });
      setRejectId(null);
      setRejectText("");
      onChanged(approved ? `特批单 #${id} 已核准生效` : `特批单 #${id} 已驳回`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "审批失败");
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (id: number) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/v1/special-approvals/${id}/revoke`, {
        method: "POST",
        body: JSON.stringify({ reason: "工作台人工撤销" }),
      });
      onChanged(`特批单 #${id} 已撤销`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "撤销失败");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, borderTop: "3px solid #EA580C" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <strong style={{ fontSize: 14, color: "#9A3412" }}>特批与固定费用免收审批（含原 F018 / 15天重复住院 / 耗材病种）</strong>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            临床提交后进入待审，医保核准后立即写入统一放行凭证并重算门禁。
          </div>
        </div>
        <button type="button" className="btn btn-sm btn-primary" style={{ background: "#EA580C", borderColor: "#EA580C" }} onClick={onOpenNew}>
          <Plus size={13} /> {isAuditor ? "新增特批/免收备案" : "发起特批/免收申请"}
        </button>
      </div>

      {rows.length === 0 ? (
        <div style={{ padding: "26px 14px", textAlign: "center", background: "#FFF7ED", borderRadius: 8, color: "#9A3412", fontSize: 12.5 }}>
          该患者暂无固定费用免收、重复住院或项目特批记录。
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rows.map((sp) => {
            const isPending = sp.status === "pending";
            const isApproved = sp.status === "approved";
            const statusCls = isPending ? "pill-amber" : isApproved ? "pill-green" : sp.status === "rejected" ? "pill-red" : "pill";
            const statusLbl = isPending ? "待医保审批" : isApproved ? "已核准生效" : sp.status === "rejected" ? "已驳回" : "已撤销";
            return (
              <div key={sp.id} style={{ border: "1px solid #FED7AA", borderLeft: "4px solid #EA580C", borderRadius: 8, padding: "10px 12px", background: "#fff", display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="pill" style={{ background: "#FFF7ED", color: "#C2410C", border: "1px solid #FED7AA", fontWeight: 700, fontSize: 11.5 }}>
                      {SPECIAL_TYPE_ZH[sp.approval_type] || sp.approval_type}
                    </span>
                    <span className={`pill ${statusCls}`} style={{ fontSize: 11 }}>{statusLbl}</span>
                    {sp.item_or_diag_code && <code style={{ fontSize: 11.5, color: "#334155" }}>{sp.item_or_diag_code}</code>}
                    {(sp.scope_items || []).map((code) => (
                      <span key={code} style={{ fontSize: 11, background: "#FFEDD5", color: "#9A3412", padding: "1px 6px", borderRadius: 4 }}>
                        免收:{CHARGE_LABEL[code] || code}
                      </span>
                    ))}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {isPending && isAuditor && (
                      <>
                        <button type="button" className="btn btn-sm" style={{ color: "#059669", borderColor: "#A7F3D0", background: "#ECFDF5" }} disabled={busyId === sp.id} onClick={() => void decide(sp.id, true)}>
                          <CheckCircle2 size={12} /> 核准
                        </button>
                        <button type="button" className="btn btn-sm" style={{ color: "#DC2626", borderColor: "#FECACA" }} disabled={busyId === sp.id} onClick={() => { setRejectId(sp.id); setRejectText(""); }}>
                          <XCircle size={12} /> 驳回
                        </button>
                      </>
                    )}
                    {isApproved && isAuditor && (
                      <button type="button" className="btn btn-sm" disabled={busyId === sp.id} onClick={() => void revoke(sp.id)}>
                        撤销
                      </button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12.5, color: "#1E293B" }}>申请理由：{sp.reason_text}</div>
                <div style={{ fontSize: 11.5, color: "#64748B", display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <span>发起：{sp.actor_name_snapshot || "-"}</span>
                  {sp.reviewed_by_name && <span>审批：{sp.reviewed_by_name}</span>}
                  {sp.auditor_comment && <span style={{ color: "#059669" }}>意见：{sp.auditor_comment}</span>}
                </div>
                {rejectId === sp.id && (
                  <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                    <input className="input" style={{ flex: 1, fontSize: 12 }} placeholder="必填：请输入驳回理由..." value={rejectText} onChange={(e) => setRejectText(e.target.value)} />
                    <button type="button" className="btn btn-sm" style={{ background: "#DC2626", color: "#fff", borderColor: "#DC2626" }} onClick={() => void decide(sp.id, false)}>确认驳回</button>
                    <button type="button" className="btn btn-sm" onClick={() => setRejectId(null)}>取消</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export const DrgAppliesInlinePanel: React.FC<{
  wb: WorkbenchData;
  isAuditor: boolean;
  onChanged: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ wb, isAuditor, onChanged, onError }) => {
  const [applyType, setApplyType] = useState<"high_multiplier" | "special_case" | "pay_by_day" | "overrun_note">("high_multiplier");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [decideTarget, setDecideTarget] = useState<{ id: number; approved: boolean } | null>(null);
  const [decideComment, setDecideComment] = useState("");
  const [decideRate, setDecideRate] = useState("");
  const [decideFund, setDecideFund] = useState("");

  const rows: DrgApplyRow[] = wb.drg_applies || [];
  const dp = wb.drg_preview;

  const submitApply = async () => {
    if (!reason.trim()) return;
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/drg/special-applies", {
        method: "POST",
        body: JSON.stringify({
          encounter_id: wb.encounter.id,
          apply_type: applyType,
          reason_text: reason.trim(),
        }),
      });
      setReason("");
      onChanged("已提交 DRG 申报记录");
    } catch (e) {
      onError(e instanceof Error ? e.message : "提交 DRG 申报失败");
    } finally {
      setSubmitting(false);
    }
  };

  const submitDecide = async () => {
    if (!decideTarget) return;
    if (!decideTarget.approved && !decideComment.trim()) {
      onError("驳回理由不能为空");
      return;
    }
    setBusyId(decideTarget.id);
    try {
      await apiFetch(`/api/v1/drg/special-applies/${decideTarget.id}/decide`, {
        method: "POST",
        body: JSON.stringify({
          approved: decideTarget.approved,
          insur_comment: decideComment.trim() || (decideTarget.approved ? "医保审定同意" : ""),
          approved_rate: decideRate.trim() || null,
          approved_fund: decideFund.trim() || null,
        }),
      });
      setDecideTarget(null);
      setDecideComment("");
      setDecideRate("");
      setDecideFund("");
      onChanged(decideTarget.approved ? "DRG 申报已审定同意" : "DRG 申报已驳回");
    } catch (e) {
      onError(e instanceof Error ? e.message : "审定失败");
    } finally {
      setBusyId(null);
    }
  };

  const revoke = async (id: number) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/v1/drg/special-applies/${id}/revoke`, { method: "POST", body: JSON.stringify({ reason: "工作台撤销" }) });
      onChanged(`DRG 申报 #${id} 已撤销`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "撤销失败");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12, borderTop: "3px solid #059669" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <strong style={{ fontSize: 14, color: "#065F46" }}>DRG 高倍率 / 特例单议 / 按床日备案（承接原 M008）</strong>
          {dp && (
            <div style={{ fontSize: 12, color: "#047857", marginTop: 2 }} className="tabular">
              当前分组：{dp.drg_code || "-"} {dp.drg_name || ""} · 基准 ¥{fmtMoney(dp.standard_fee)} · {dp.overrun_flag ? `超支 ${dp.cost_ratio}x` : "费用受控"}
            </div>
          )}
        </div>
      </div>

      {/* Quick Submit Box */}
      <div style={{ background: "#ECFDF5", border: "1px solid #A7F3D0", borderRadius: 8, padding: 10, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select className="select" style={{ width: 148, fontSize: 12 }} value={applyType} onChange={(e) => setApplyType(e.target.value as typeof applyType)}>
          <option value="high_multiplier">DRG高倍率申报</option>
          <option value="special_case">特例单议申报</option>
          <option value="pay_by_day">按床日付费备案</option>
          <option value="overrun_note">超支说明留档</option>
        </select>
        <input className="input" style={{ flex: 1, minWidth: 200, fontSize: 12 }} placeholder="填写临床合理超支理由或按床日依据..." value={reason} onChange={(e) => setReason(e.target.value)} />
        <button type="button" className="btn btn-sm btn-primary" style={{ background: "#059669", borderColor: "#059669" }} disabled={submitting || !reason.trim()} onClick={() => void submitApply()}>
          <ShieldCheck size={13} /> {submitting ? "提交中..." : "提交申报"}
        </button>
      </div>

      {rows.length === 0 ? (
        <div style={{ padding: "22px 14px", textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
          该患者暂无 DRG 高倍率、特例单议或按床日备案记录。
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {rows.map((d) => {
            const tm = DRG_TYPE_ZH[d.apply_type] || DRG_TYPE_ZH.overrun_note;
            const isPending = d.status === "submitted";
            const statusLbl = isPending ? "待医保审定" : d.status === "approved" ? "已审定同意" : d.status === "rejected" ? "已驳回" : d.status === "recorded" ? "已备案留档" : "已撤销";
            const statusCls = isPending ? "pill-amber" : d.status === "approved" ? "pill-green" : d.status === "rejected" ? "pill-red" : "pill";
            return (
              <div key={d.id} style={{ border: `1px solid ${tm.bd}`, borderLeft: `4px solid ${tm.color}`, borderRadius: 8, padding: "10px 12px", background: "#fff", display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: tm.color, background: tm.bg, border: `1px solid ${tm.bd}`, borderRadius: 999, padding: "1px 8px" }}>
                      {tm.label}
                    </span>
                    <span className={`pill ${statusCls}`} style={{ fontSize: 11 }}>{statusLbl}</span>
                    {d.approved_rate && <span className="pill pill-green tabular" style={{ fontSize: 11 }}>核定费率 {d.approved_rate}</span>}
                    {d.approved_fund && <span className="pill pill-green tabular" style={{ fontSize: 11 }}>核定基金 ¥{fmtMoney(d.approved_fund)}</span>}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {isPending && isAuditor && (
                      <>
                        <button type="button" className="btn btn-sm" style={{ color: "#059669", borderColor: "#A7F3D0", background: "#ECFDF5" }} disabled={busyId === d.id} onClick={() => { setDecideTarget({ id: d.id, approved: true }); setDecideComment("医保审定同意"); }}>
                          <CheckCircle2 size={12} /> 审定同意
                        </button>
                        <button type="button" className="btn btn-sm" style={{ color: "#DC2626", borderColor: "#FECACA" }} disabled={busyId === d.id} onClick={() => { setDecideTarget({ id: d.id, approved: false }); setDecideComment(""); }}>
                          <XCircle size={12} /> 驳回
                        </button>
                      </>
                    )}
                    {d.status !== "revoked" && (
                      <button type="button" className="btn btn-sm" disabled={busyId === d.id} onClick={() => void revoke(d.id)}>撤销</button>
                    )}
                  </div>
                </div>
                <div style={{ fontSize: 12.5, color: "#1E293B" }}>{d.reason_text}</div>
                <div style={{ fontSize: 11.5, color: "#64748B", display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <span>申报：{d.actor_name_snapshot || "-"} · {formatLocalDateTime(d.created_at, { includeSeconds: false })}</span>
                  {d.reviewed_by_name && <span>审定：{d.reviewed_by_name}</span>}
                  {d.insur_comment && <span style={{ color: "#059669" }}>意见：{d.insur_comment}</span>}
                </div>
                {decideTarget?.id === d.id && (
                  <div style={{ background: "#F8FAFC", borderRadius: 6, padding: 8, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {decideTarget.approved && (
                      <>
                        <input className="input" style={{ width: 110, fontSize: 12 }} placeholder="核定费率" value={decideRate} onChange={(e) => setDecideRate(e.target.value)} />
                        <input className="input" style={{ width: 120, fontSize: 12 }} placeholder="核定基金额" value={decideFund} onChange={(e) => setDecideFund(e.target.value)} />
                      </>
                    )}
                    <input className="input" style={{ flex: 1, minWidth: 160, fontSize: 12 }} placeholder={decideTarget.approved ? "审定意见..." : "必填：驳回理由..."} value={decideComment} onChange={(e) => setDecideComment(e.target.value)} />
                    <button type="button" className="btn btn-sm" style={{ background: decideTarget.approved ? "#059669" : "#DC2626", color: "#fff", borderColor: decideTarget.approved ? "#059669" : "#DC2626" }} onClick={() => void submitDecide()}>
                      确认
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setDecideTarget(null)}>取消</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
