import React, { useState } from "react";
import { ArrowLeftRight, Download, History, Upload } from "lucide-react";
import { ExchangeHistoryTab } from "./ExchangeHistoryTab";
import { ExportBuilderTab } from "./ExportBuilderTab";
import { ImportWizardTab } from "./ImportWizardTab";

type ExchangeSubTab = "export" | "import" | "history";

export const DataExchangeView: React.FC = () => {
  const [subTab, setSubTab] = useState<ExchangeSubTab>("export");
  const [toast, setToast] = useState("");
  const [isErr, setIsErr] = useState(false);

  const notify = (msg: string, err = false) => {
    setToast(msg);
    setIsErr(err);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div
        className="va-card"
        style={{
          padding: "12px 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <ArrowLeftRight size={19} color="#0891B2" />
          <div>
            <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F172A" }}>数据资产交换中心</div>
            <div style={{ fontSize: 12, color: "#64748B" }}>
              规则 · 基础数据 · DRG · 慢病政策 · 加密签章（.vpkg.enc）· 医共体基线与乐观锁回滚
            </div>
          </div>
        </div>
        <div style={{ display: "inline-flex", gap: 6, background: "#F8FAFC", padding: 4, borderRadius: 10, border: "1px solid #E2E8F0" }}>
          <button type="button" className={`va-btn va-btn-sm ${subTab === "export" ? "va-btn-accent" : ""}`} onClick={() => setSubTab("export")}>
            <Download size={13} /> 资产打包与表格导出
          </button>
          <button type="button" className={`va-btn va-btn-sm ${subTab === "import" ? "va-btn-accent" : ""}`} onClick={() => setSubTab("import")}>
            <Upload size={13} /> 三步安全导入向导
          </button>
          <button type="button" className={`va-btn va-btn-sm ${subTab === "history" ? "va-btn-accent" : ""}`} onClick={() => setSubTab("history")}>
            <History size={13} /> 台账 · 基线与回滚
          </button>
        </div>
      </div>

      {toast && (
        <div
          className="va-card"
          style={{
            padding: "8px 14px",
            fontSize: 12.5,
            background: isErr ? "#FEF2F2" : "#ECFDF5",
            borderColor: isErr ? "#FECACA" : "#A7F3D0",
            color: isErr ? "#DC2626" : "#065F46",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")} style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}>✕</button>
        </div>
      )}

      {subTab === "export" && <ExportBuilderTab onToast={notify} />}
      {subTab === "import" && <ImportWizardTab onToast={notify} />}
      {subTab === "history" && <ExchangeHistoryTab onToast={notify} />}
    </div>
  );
};
