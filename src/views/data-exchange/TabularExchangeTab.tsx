import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from "lucide-react";
import {
  TabularRuleImportRes,
  downloadTabularExport,
  importRuleLedgerTabular
} from "../../api/exchangeApi";
import { formatBytes } from "./exchangeLabels";

interface TargetItem {
  code: string;
  title: string;
  desc: string;
}

const TARGET_GROUPS: Array<{ groupLabel: string; items: TargetItem[] }> = [
  {
    groupLabel: "规则与专项分组",
    items: [
      { code: "rule_ledger", title: "规则台账（3 张表）", desc: "含台账、绑定关系、词条，支持回导修改" },
      { code: "rule_group", title: "12 类控费专项分组", desc: "排斥、重复收费、合并等项目组" }
    ]
  },
  {
    groupLabel: "国家目录与院内对码",
    items: [
      { code: "std_drug", title: "国家药品目录", desc: "西药与中成药标准编码" },
      { code: "std_herb", title: "中药饮片目录", desc: "中药饮片与配方颗粒" },
      { code: "std_material", title: "医用耗材目录", desc: "国家 C 码耗材" },
      { code: "std_charge", title: "诊疗服务项目", desc: "省/国家医疗服务价格项目" },
      { code: "std_disease", title: "ICD-10 疾病诊断", desc: "标准疾病诊断编码" },
      { code: "std_operation", title: "ICD-9 手术操作", desc: "标准手术与操作编码" },
      { code: "std_category", title: "标准分类树", desc: "目录层级与父子关系" },
      { code: "his", title: "HIS 院内对码台账", desc: "本院项目与国家码对应表" }
    ]
  },
  {
    groupLabel: "DRG 与慢特病政策",
    items: [
      { code: "drg_rate", title: "DRG 费率权重", desc: "分组权重与费率标准" },
      { code: "no_insur_item", title: "不上传编码清单", desc: "豁免上传项目清单" },
      { code: "chronic_policy", title: "慢特病政策", desc: "已脱敏，不含任何患者信息" }
    ]
  }
];

export const TabularExchangeTab: React.FC<{ onToast: (msg: string, isErr?: boolean) => void }> = ({ onToast }) => {
  const [tabTarget, setTabTarget] = useState("rule_ledger");
  const [tabFmt, setTabFmt] = useState<"xlsx" | "csv">("xlsx");
  const [tabKw, setTabKw] = useState("");
  const [ledgerFile, setLedgerFile] = useState<File | null>(null);
  const [ledgerRes, setLedgerRes] = useState<TabularRuleImportRes | null>(null);
  const [isDrag, setIsDrag] = useState(false);
  const [busy, setBusy] = useState("");

  const handleTabularExport = async () => {
    setBusy("tabular");
    try {
      await downloadTabularExport(tabTarget, tabFmt, tabKw);
      onToast(`已导出「${selectedTargetTitle}」(${tabFmt.toUpperCase()})`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "表格导出失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleLedgerImport = async (dryRun: boolean) => {
    if (!ledgerFile) return;
    setBusy(dryRun ? "ledger-dry" : "ledger-commit");
    try {
      const res = await importRuleLedgerTabular(ledgerFile, dryRun);
      setLedgerRes(res);
      onToast(
        dryRun
          ? `预检完成：预计更新 ${res.updated_count} 条规则属性（尚未真正写入）`
          : `批量更新完成：已更新 ${res.updated_count} 条规则属性`
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : "回导失败", true);
    } finally {
      setBusy("");
    }
  };

  let selectedTargetTitle = tabTarget;
  for (const g of TARGET_GROUPS) {
    const hit = g.items.find((i) => i.code === tabTarget);
    if (hit) {
      selectedTargetTitle = hit.title;
      break;
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Card 1: Export Business Tables */}
      <div className="va-dx-card">
        <div className="va-dx-card-hdr">
          <div>
            <div className="va-dx-step-title">
              <FileSpreadsheet size={18} color="#059669" />
              <span>常用业务表格一键导出</span>
            </div>
            <div className="va-dx-subtext" style={{ marginTop: 3 }}>
              适合医保办离线核对、留档审计或批量编辑。系统自动按文本格式导出编码，防止 Excel 吞掉前导 0。
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {TARGET_GROUPS.map((group) => (
            <div key={group.groupLabel} className="va-dx-group-block">
              <div className="va-dx-group-label">{group.groupLabel}</div>
              <div className="va-dx-target-grid">
                {group.items.map((item) => (
                  <button
                    key={item.code}
                    type="button"
                    className={`va-dx-target-card ${tabTarget === item.code ? "active" : ""}`}
                    onClick={() => setTabTarget(item.code)}
                  >
                    <span className="va-dx-target-name">{item.title}</span>
                    <span className="va-dx-target-desc">{item.desc}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="va-dx-action-bar">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", flex: "1 1 360px" }}>
            <div className="va-dx-seg" role="group" aria-label="导出文件格式">
              <button
                type="button"
                className={`va-dx-seg-btn ${tabFmt === "xlsx" ? "active" : ""}`}
                onClick={() => setTabFmt("xlsx")}
              >
                Excel (.xlsx 推荐)
              </button>
              <button
                type="button"
                className={`va-dx-seg-btn ${tabFmt === "csv" ? "active" : ""}`}
                onClick={() => setTabFmt("csv")}
              >
                CSV (.csv)
              </button>
            </div>
            <input
              className="va-dx-input"
              style={{ maxWidth: 260 }}
              value={tabKw}
              onChange={(e) => setTabKw(e.target.value)}
              placeholder="按名称或编码筛选（可选）"
            />
          </div>
          <button
            type="button"
            className="va-dx-btn va-dx-btn-primary"
            disabled={busy === "tabular"}
            onClick={() => void handleTabularExport()}
          >
            <Download size={14} />
            {busy === "tabular" ? "正在导出..." : `导出「${selectedTargetTitle}」`}
          </button>
        </div>
      </div>

      {/* Card 2: Excel Batch Edit Rule Ledger */}
      <div className="va-dx-card">
        <div>
          <div className="va-dx-step-title">
            <Upload size={18} color="#4F46E5" />
            <span>用 Excel 批量修改规则属性</span>
          </div>
          <div className="va-dx-subtext" style={{ marginTop: 3 }}>
            操作步骤：① 在上方导出「规则台账」→ ② 在 Excel 中修改严重度、启停状态、生效日期或适用范围 → ③ 上传回导。系统<strong>不会修改规则判断逻辑</strong>，非常安全。
          </div>
        </div>

        <div
          className={`va-dx-dropzone ${isDrag ? "is-drag" : ""} ${ledgerFile ? "has-file" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDrag(true);
          }}
          onDragLeave={() => setIsDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDrag(false);
            const f = e.dataTransfer.files?.[0] || null;
            if (f) {
              setLedgerFile(f);
              setLedgerRes(null);
            }
          }}
        >
          <input
            type="file"
            accept=".xlsx,.csv"
            className="va-dx-dropzone-input"
            aria-label="选择规则台账 Excel 或 CSV 文件"
            onChange={(e) => {
              setLedgerFile(e.target.files?.[0] || null);
              setLedgerRes(null);
            }}
          />
          <div className="va-dx-dropzone-icon">
            <FileSpreadsheet size={20} />
          </div>
          {ledgerFile ? (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0e7490" }}>{ledgerFile.name}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>
                文件大小：{formatBytes(ledgerFile.size)} · 点击或拖拽可更换文件
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "#0f172a" }}>
                点击选择或拖拽修改后的规则台账文件
              </div>
              <div style={{ fontSize: 12, color: "#64748b" }}>支持 .xlsx 或 .csv 格式</div>
            </>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="va-dx-btn va-dx-btn-soft"
            disabled={!ledgerFile || busy === "ledger-dry"}
            onClick={() => void handleLedgerImport(true)}
          >
            {busy === "ledger-dry" ? "预检中..." : "① 先预检影响"}
          </button>
          <button
            type="button"
            className="va-dx-btn va-dx-btn-primary"
            disabled={!ledgerFile || busy === "ledger-commit"}
            onClick={() => void handleLedgerImport(false)}
          >
            {busy === "ledger-commit" ? "更新中..." : "② 确认批量更新"}
          </button>
        </div>

        {ledgerRes && (
          <div className="va-dx-callout success" style={{ flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
              <CheckCircle2 size={15} />
              已识别：将/已更新 <strong>{ledgerRes.updated_count}</strong> 条规则属性，未匹配到{" "}
              <strong>{ledgerRes.not_found.length}</strong> 条。
            </div>
            {ledgerRes.warnings.map((w, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 5, color: "#92400e" }}>
                <AlertTriangle size={13} />
                <span>{w}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
