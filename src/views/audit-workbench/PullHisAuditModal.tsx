import React from "react";
import { DownloadCloud } from "lucide-react";

interface PullHisAuditModalProps {
  open: boolean;
  visitNo: string;
  onVisitNoChange: (v: string) => void;
  visitType: string;
  onVisitTypeChange: (v: string) => void;
  scene: "pre_discharge" | "in_stay";
  onSceneChange: (v: "pre_discharge" | "in_stay") => void;
  onClose: () => void;
  onSubmit: () => void;
  busy?: boolean;
}

export const PullHisAuditModal: React.FC<PullHisAuditModalProps> = ({
  open,
  visitNo,
  onVisitNoChange,
  visitType,
  onVisitTypeChange,
  scene,
  onSceneChange,
  onClose,
  onSubmit,
  busy,
}) => {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 430 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <DownloadCloud size={18} style={{ color: "var(--primary)" }} />
          <strong style={{ fontSize: 16 }}>按住院号从 HIS 拉取实时病例并审核</strong>
        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12, lineHeight: 1.5 }}>
          通过标准契约实时拉取该患者就诊信息、诊断与费用明细，自动落库并执行全量 655 项指标审核。
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <input
            className="input"
            value={visitNo}
            onChange={(e) => onVisitNoChange(e.target.value)}
            placeholder="请输入 HIS 住院号 / 就诊号 (visit_no)"
            onKeyDown={(e) => {
              if (e.key === "Enter" && visitNo.trim() && !busy) onSubmit();
            }}
          />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <select className="select" value={visitType} onChange={(e) => onVisitTypeChange(e.target.value)}>
              <option value="20">住院 (20)</option>
              <option value="10">门诊 (10)</option>
            </select>
            <select className="select" value={scene} onChange={(e) => onSceneChange(e.target.value as "pre_discharge" | "in_stay")}>
              <option value="pre_discharge">预出院审核</option>
              <option value="in_stay">在院事中审核</option>
            </select>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="btn" onClick={onClose}>取消</button>
            <button className="btn btn-primary" onClick={onSubmit} disabled={busy || !visitNo.trim()}>
              {busy ? "拉取审核中..." : "立即拉取并审核"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
