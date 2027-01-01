import React, { useState } from "react";
import { ArrowLeftRight, Download, FileSpreadsheet, History, Upload, X } from "lucide-react";
import { ExchangeHistoryTab } from "./ExchangeHistoryTab";
import { ExportBuilderTab } from "./ExportBuilderTab";
import { ImportWizardTab } from "./ImportWizardTab";
import { TabularExchangeTab } from "./TabularExchangeTab";
import "./dataExchange.css";

type ExchangeSubTab = "export" | "import" | "tabular" | "history";

export const DataExchangeView: React.FC = () => {
  const [subTab, setSubTab] = useState<ExchangeSubTab>("export");
  const [toast, setToast] = useState("");
  const [isErr, setIsErr] = useState(false);

  const notify = (msg: string, err = false) => {
    setToast(msg);
    setIsErr(err);
  };

  return (
    <div className="va-dx-shell">
      <div className="va-dx-hero">
        <div className="va-dx-hero-top">
          <div className="va-dx-hero-brand">
            <div className="va-dx-hero-icon" aria-hidden="true">
              <ArrowLeftRight size={20} />
            </div>
            <div>
              <div className="va-dx-hero-title-row">
                <h2 className="va-dx-hero-title">数据资产交换中心</h2>
                <span className="va-dx-hero-badge">跨院交付 · 备份迁移 · 一键撤回</span>
              </div>
              <p className="va-dx-hero-desc">
                用于离线打包转移控费规则、标准目录、DRG 与政策文档；导入前会自动预览差异，出错也能安全撤回。
              </p>
            </div>
          </div>
        </div>

        <div className="va-dx-tabs" role="tablist" aria-label="数据资产交换功能">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "export"}
            className={`va-dx-tab ${subTab === "export" ? "active" : ""}`}
            onClick={() => setSubTab("export")}
          >
            <Download size={14} />
            打包导出
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "import"}
            className={`va-dx-tab ${subTab === "import" ? "active" : ""}`}
            onClick={() => setSubTab("import")}
          >
            <Upload size={14} />
            安全导入
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "tabular"}
            className={`va-dx-tab ${subTab === "tabular" ? "active" : ""}`}
            onClick={() => setSubTab("tabular")}
          >
            <FileSpreadsheet size={14} />
            表格导出与批量改
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === "history"}
            className={`va-dx-tab ${subTab === "history" ? "active" : ""}`}
            onClick={() => setSubTab("history")}
          >
            <History size={14} />
            操作记录与撤回
          </button>
        </div>
      </div>

      {toast && (
        <div className={`va-dx-toast ${isErr ? "is-err" : ""}`} role="status">
          <span>{toast}</span>
          <button type="button" className="va-dx-toast-close" aria-label="关闭提示" onClick={() => setToast("")}>
            <X size={14} />
          </button>
        </div>
      )}

      {subTab === "export" && <ExportBuilderTab onToast={notify} />}
      {subTab === "import" && (
        <ImportWizardTab onToast={notify} onGoHistory={() => setSubTab("history")} />
      )}
      {subTab === "tabular" && <TabularExchangeTab onToast={notify} />}
      {subTab === "history" && <ExchangeHistoryTab onToast={notify} />}
    </div>
  );
};
