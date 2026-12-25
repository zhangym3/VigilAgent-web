import React from "react";
import { ShieldAlert } from "lucide-react";
import { FIXED_CHARGE_OPTIONS } from "./auditTypes";

export type SpecialModalType = "fixed_appr" | "repeat_hospitalization" | "special_item" | "disease_quota";

interface SpecialApprovalModalProps {
  open: boolean;
  spType: SpecialModalType;
  onSpTypeChange: (v: SpecialModalType) => void;
  spCode: string;
  onSpCodeChange: (v: string) => void;
  spScopeItems?: string[];
  onSpScopeItemsChange?: (v: string[]) => void;
  spValidUntil: string;
  onSpValidUntilChange: (v: string) => void;
  spReason: string;
  onSpReasonChange: (v: string) => void;
  isAuditor?: boolean;
  onClose: () => void;
  onSubmit: () => void;
  busy?: boolean;
}

export const SpecialApprovalModal: React.FC<SpecialApprovalModalProps> = ({
  open,
  spType,
  onSpTypeChange,
  spCode,
  onSpCodeChange,
  spScopeItems = [],
  onSpScopeItemsChange,
  spValidUntil,
  onSpValidUntilChange,
  spReason,
  onSpReasonChange,
  isAuditor = true,
  onClose,
  onSubmit,
  busy,
}) => {
  if (!open) return null;

  const toggleScope = (code: string) => {
    if (!onSpScopeItemsChange) return;
    if (spScopeItems.includes(code)) {
      onSpScopeItemsChange(spScopeItems.filter((x) => x !== code));
    } else {
      onSpScopeItemsChange([...spScopeItems, code]);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 490 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <ShieldAlert size={18} style={{ color: "var(--primary)" }} />
          <strong style={{ fontSize: 16 }}>
            {isAuditor ? "新增特批 / 固定费用免收备案" : "发起特批 / 固定费用免收申请"}
          </strong>
        </div>
        <div style={{ fontSize: 12, color: isAuditor ? "#059669" : "#B45309", background: isAuditor ? "#ECFDF5" : "#FFFBEB", padding: "6px 10px", borderRadius: 8, marginBottom: 10 }}>
          {isAuditor
            ? "当前为医保审核员角色，提交后立即核准生效并写入放行凭证。"
            : "当前为临床角色，提交后将进入「分类审批中心 · 待审批」，经医保办核准后生效。"}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <select className="select" value={spType} onChange={(e) => onSpTypeChange(e.target.value as SpecialModalType)}>
            <option value="fixed_appr">🟠 固定费用免收审批（原 F018：床位/诊查/护理）</option>
            <option value="repeat_hospitalization">🔴 15天重复住院 / 非计划再入院审批</option>
            <option value="special_item">🟤 高值耗材 / 限用药品特批</option>
            <option value="disease_quota">🟤 特定病种超限额特批</option>
          </select>

          {spType === "fixed_appr" && onSpScopeItemsChange && (
            <div style={{ background: "#FFF7ED", border: "1px solid #FED7AA", borderRadius: 8, padding: "8px 10px" }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#C2410C", marginBottom: 6 }}>
                勾选免收的固定费用类别（不选则默认整案免收）
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {FIXED_CHARGE_OPTIONS.map((opt) => (
                  <label key={opt.code} style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer", color: "#7C2D12" }}>
                    <input
                      type="checkbox"
                      checked={spScopeItems.includes(opt.code)}
                      onChange={() => toggleScope(opt.code)}
                    />
                    {opt.label}({opt.code})
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <input
              className="input"
              value={spCode}
              onChange={(e) => onSpCodeChange(e.target.value)}
              placeholder={spType === "fixed_appr" ? "住院号或附加编码（可留空）" : "项目编码 / 国家医保码 / 诊断ICD（留空表示整案特批）"}
              style={{ width: "100%" }}
            />
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>
              留空则作用于本次住院整案；填写诊断ICD支持前缀匹配，填写项目码或医保码自动核销对应规则。
            </div>
          </div>
          <div>
            <label style={{ display: "block", fontSize: 11.5, color: "var(--text-muted)", marginBottom: 3 }}>有效期至（可选）</label>
            <input className="input" type="date" value={spValidUntil} onChange={(e) => onSpValidUntilChange(e.target.value)} />
          </div>
          <textarea
            className="textarea"
            rows={3}
            value={spReason}
            onChange={(e) => onSpReasonChange(e.target.value)}
            placeholder={spType === "fixed_appr" ? "如：患者死亡/住院未满5小时/凌晨入院..." : "输入临床特批原因与院内审批依据..."}
          />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn" onClick={onClose}>取消</button>
            <button className="btn btn-primary" onClick={onSubmit} disabled={busy || !spReason.trim()}>
              {busy ? "提交中..." : isAuditor ? "确认核准登记" : "提交医保审批"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
