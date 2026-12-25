import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Save,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { apiDownload, apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  CanonicalCatalogType,
  CatalogTargetTypeItem,
  FORM_CATALOG_OPTIONS,
  ImportHistoryItem,
  ImportImpactItem,
  ImportInspectRes,
  ImportJobRes,
  ImportProfileItem,
  ImportRunResult,
  ImportTargetType,
  STD_IMPORT_PRESETS
} from "./catalogTypes";

export type ImportCenterTab = "his" | "std" | "history";

interface CatalogImportPanelProps {
  open: boolean;
  defaultTab?: ImportCenterTab;
  defaultStdTarget?: Exclude<ImportTargetType, "his">;
  datasources?: Array<{ ds_code: string; ds_name: string }>;
  catalogTypes?: CatalogTargetTypeItem[];
  defaultDsCode?: string;
  onClose: () => void;
  onHisImported?: (res: ImportRunResult) => void;
  onStdImported?: (res: ImportRunResult) => void;
  onJumpToAffected?: (keyword: string) => void;
}

const STEP_LABELS = ["1. 上传表格 / 选模板", "2. 列映射与导入策略", "3. Dry-Run 试跑预检", "4. 正式落库与影响报告"];

export const CatalogImportPanel: React.FC<CatalogImportPanelProps> = ({
  open,
  defaultTab = "his",
  defaultStdTarget = "std_charge",
  datasources = [],
  catalogTypes,
  defaultDsCode = "",
  onClose,
  onHisImported,
  onStdImported,
  onJumpToAffected
}) => {
  const activeTypeOptions =
    catalogTypes && catalogTypes.length > 0
      ? catalogTypes.filter((t) => t.is_active).map((t) => ({ value: t.code, label: t.label }))
      : FORM_CATALOG_OPTIONS;
  const [tab, setTab] = useState<ImportCenterTab>(defaultTab);
  const [stdTarget, setStdTarget] = useState<Exclude<ImportTargetType, "his">>(defaultStdTarget);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState(
    "catalog_type,his_item_code,his_item_name,his_spec,insur_code\ndrug,HIS_IMP_001,阿莫西林胶囊,0.25g*24粒,\ncharge,HIS_IMP_002,雾化吸入治疗费,次,"
  );

  // Inspected file state
  const [inspectRes, setInspectRes] = useState<ImportInspectRes | null>(null);
  const [sheetName, setSheetName] = useState<string>("");
  const [headerRow, setHeaderRow] = useState<number>(1);
  const [encoding, setEncoding] = useState<string>("auto");
  const [colMapping, setColMapping] = useState<Record<string, string>>({});
  const [profiles, setProfiles] = useState<ImportProfileItem[]>([]);
  const [selectedProfile, setSelectedProfile] = useState<string>("");
  const [newProfileName, setNewProfileName] = useState<string>("");

  // HIS options
  const [sourceDsCode, setSourceDsCode] = useState(defaultDsCode || "DEFAULT");
  const [defaultCatType, setDefaultCatType] = useState<CanonicalCatalogType | "his_fee">("charge");
  const [hisMode, setHisMode] = useState<"standard" | "legacy_cold_start">("standard");
  const [runAutoMatch, setRunAutoMatch] = useState(true);
  const [autoConfirmL1, setAutoConfirmL1] = useState(true);
  const [protectConfirmed, setProtectConfirmed] = useState(true);
  const [forceOverwrite, setForceOverwrite] = useState(false);
  const [autoCreateHisFee, setAutoCreateHisFee] = useState(true);

  // Std options
  const [stdMode, setStdMode] = useState<"incremental" | "full">("incremental");
  const [drugSubScope, setDrugSubScope] = useState<"drug" | "drug_yb">("drug");
  const [autoLinkCat, setAutoLinkCat] = useState(true);

  // Execution / Preview state
  const [dryRunRes, setDryRunRes] = useState<ImportRunResult | null>(null);
  const [jobRes, setJobRes] = useState<ImportJobRes | null>(null);
  const [historyItems, setHistoryItems] = useState<ImportHistoryItem[]>([]);
  const [expandedHistoryId, setExpandedHistoryId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeTarget: ImportTargetType = tab === "his" ? "his" : stdTarget;

  const resetWizard = useCallback(() => {
    setStep(1);
    setInspectRes(null);
    setColMapping({});
    setSelectedProfile("");
    setDryRunRes(null);
    setJobRes(null);
    setErr("");
    setMsg("");
  }, []);

  useEffect(() => {
    if (!open) return;
    setTab(defaultTab);
    setStdTarget(defaultStdTarget);
    setSourceDsCode(defaultDsCode || "DEFAULT");
    resetWizard();
  }, [open, defaultTab, defaultStdTarget, defaultDsCode, resetWizard]);

  const loadHistory = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: ImportHistoryItem[] }>("/api/v1/catalog/import-center/history?limit=30");
      setHistoryItems(res.items || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载导入历史失败");
    }
  }, []);

  useEffect(() => {
    if (open && tab === "history") {
      void loadHistory();
    }
  }, [open, tab, loadHistory]);

  // Poll running job until completed or failed
  useEffect(() => {
    if (!open || !jobRes || jobRes.status !== "running") return;
    const timer = window.setInterval(() => {
      void apiFetch<ImportJobRes>(`/api/v1/catalog/import-center/jobs/${jobRes.job_id}`)
        .then((next) => {
          setJobRes(next);
          if (next.status === "completed" && next.result) {
            if (next.result.target === "his") onHisImported?.(next.result);
            else onStdImported?.(next.result);
          } else if (next.status === "failed") {
            setErr(next.error || "后台导入任务失败");
          }
        })
        .catch(() => {
          // ignore transient poll hiccup
        });
    }, 900);
    return () => window.clearInterval(timer);
  }, [open, jobRes, onHisImported, onStdImported]);

  const currentOptions = useMemo(() => {
    if (activeTarget === "his") {
      return {
        source_ds_code: sourceDsCode || "DEFAULT",
        default_catalog_type: defaultCatType === "his_fee" ? "charge" : defaultCatType,
        import_mode: hisMode,
        run_auto_match: runAutoMatch,
        auto_confirm_l1: autoConfirmL1,
        protect_confirmed: protectConfirmed,
        force_overwrite_confirmed: forceOverwrite,
        auto_create_his_fee: autoCreateHisFee
      };
    }
    return {
      import_mode: stdMode,
      sub_catalog_type: drugSubScope,
      auto_link_category: autoLinkCat,
      default_catalog_type: defaultCatType
    };
  }, [
    activeTarget,
    sourceDsCode,
    defaultCatType,
    hisMode,
    runAutoMatch,
    autoConfirmL1,
    protectConfirmed,
    forceOverwrite,
    autoCreateHisFee,
    stdMode,
    drugSubScope,
    autoLinkCat
  ]);

  if (!open) return null;

  const applyInspectResult = (res: ImportInspectRes) => {
    setInspectRes(res);
    setSheetName(res.selected_sheet || "");
    setHeaderRow(res.header_row || 1);
    setEncoding("auto");
    setColMapping(res.suggested_mapping || {});
    setProfiles(res.profiles || []);
    setSelectedProfile("");
    setDryRunRes(null);
    setJobRes(null);
    setStep(2);
    setErr("");
  };

  const handleUploadFile = async (file: File) => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("target", activeTarget);
      form.append("header_row", String(headerRow || 1));
      const res = await apiFetch<ImportInspectRes>("/api/v1/catalog/import-center/inspect", {
        method: "POST",
        body: form
      });
      applyInspectResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "上传解析失败");
    } finally {
      setBusy(false);
    }
  };

  const handleInspectPaste = async () => {
    if (!pasteText.trim()) {
      setErr("请先粘贴 CSV/TSV 表格内容");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await apiFetch<ImportInspectRes>("/api/v1/catalog/import-center/inspect-text", {
        method: "POST",
        body: JSON.stringify({
          text: pasteText,
          target: activeTarget,
          filename: `${activeTarget}_paste.csv`,
          header_row: 1
        })
      });
      applyInspectResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "文本解析失败");
    } finally {
      setBusy(false);
    }
  };

  const handleReInspect = async (nextSheet: string, nextHeaderRow: number, nextEnc: string) => {
    if (!inspectRes) return;
    setBusy(true);
    setErr("");
    try {
      const res = await apiFetch<ImportInspectRes>("/api/v1/catalog/import-center/re-inspect", {
        method: "POST",
        body: JSON.stringify({
          upload_token: inspectRes.upload_token,
          target: activeTarget,
          sheet_name: nextSheet || null,
          header_row: Math.max(1, nextHeaderRow || 1),
          encoding: nextEnc === "auto" ? null : nextEnc
        })
      });
      setInspectRes(res);
      setSheetName(res.selected_sheet || "");
      setHeaderRow(res.header_row || 1);
      setColMapping(res.suggested_mapping || {});
    } catch (e) {
      setErr(e instanceof Error ? e.message : "重新解析表格失败");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!newProfileName.trim()) {
      setErr("请输入映射模板名称（如：中联HIS西药导出）");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await apiFetch<{ ok: boolean; profile: ImportProfileItem }>("/api/v1/catalog/import-center/profiles", {
        method: "POST",
        body: JSON.stringify({
          target: activeTarget,
          profile_name: newProfileName.trim(),
          column_mapping: colMapping,
          options: currentOptions
        })
      });
      setProfiles((prev) => [res.profile, ...prev.filter((p) => p.scope_code !== res.profile.scope_code)]);
      setSelectedProfile(res.profile.scope_code);
      setNewProfileName("");
      setMsg(`已保存映射模板「${res.profile.profile_name}」`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存映射模板失败");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProfile = async (scopeCode: string) => {
    if (!scopeCode) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/catalog/import-center/profiles/${encodeURIComponent(scopeCode)}`, {
        method: "DELETE"
      });
      setProfiles((prev) => prev.filter((p) => p.scope_code !== scopeCode));
      if (selectedProfile === scopeCode) setSelectedProfile("");
      setMsg("已删除映射模板");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除映射模板失败");
    } finally {
      setBusy(false);
    }
  };

  const runDryRun = async () => {
    if (!inspectRes) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<ImportRunResult>("/api/v1/catalog/import-center/dry-run", {
        method: "POST",
        body: JSON.stringify({
          upload_token: inspectRes.upload_token,
          target: activeTarget,
          sheet_name: sheetName || null,
          header_row: headerRow,
          encoding: encoding === "auto" ? null : encoding,
          column_mapping: colMapping,
          options: currentOptions
        })
      });
      setDryRunRes(res);
      setStep(3);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Dry-Run 试跑预检失败");
    } finally {
      setBusy(false);
    }
  };

  const runExecute = async () => {
    if (!inspectRes) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<ImportJobRes>("/api/v1/catalog/import-center/execute", {
        method: "POST",
        body: JSON.stringify({
          upload_token: inspectRes.upload_token,
          target: activeTarget,
          sheet_name: sheetName || null,
          header_row: headerRow,
          encoding: encoding === "auto" ? null : encoding,
          column_mapping: colMapping,
          options: currentOptions
        })
      });
      setJobRes(res);
      setStep(4);
      if (res.status === "completed" && res.result) {
        if (res.result.target === "his") onHisImported?.(res.result);
        else onStdImported?.(res.result);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "批量落库失败");
    } finally {
      setBusy(false);
    }
  };

  const finalRes = jobRes?.result || null;
  const headerIndexMap = new Map<string, number>((inspectRes?.headers || []).map((h, i) => [h, i]));
  const mappedFields = (inspectRes?.fields || []).filter((f) => colMapping[f.key]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ width: "min(980px, 95vw)", maxHeight: "90vh", display: "flex", flexDirection: "column", gap: 12, overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Top Tabs */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
          <div>
            <strong style={{ fontSize: 16 }}>Excel / CSV 批量数据导入中心</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              支持 .xlsx / .csv / .tsv / .zip，自动探测 GBK/UTF-8 编码、智能列映射、Dry-Run 预检与贯标影响分析
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, borderBottom: "1px solid var(--border-soft)", paddingBottom: 8 }}>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${tab === "his" ? "active" : ""}`}
              onClick={() => {
                setTab("his");
                resetWizard();
              }}
            >
              <Upload size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              HIS 院内目录导入
            </button>
            <button
              type="button"
              className={`seg-btn ${tab === "std" ? "active" : ""}`}
              onClick={() => {
                setTab("std");
                resetWizard();
              }}
            >
              <Database size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              医保贯标标准库导入
            </button>
            <button
              type="button"
              className={`seg-btn ${tab === "history" ? "active" : ""}`}
              onClick={() => {
                setTab("history");
                setErr("");
                setMsg("");
              }}
            >
              <History size={13} style={{ marginRight: 4, verticalAlign: "-2px" }} />
              导入批次与变更影响
            </button>
          </div>

          {tab !== "history" && inspectRes && (
            <button type="button" className="btn btn-sm" onClick={resetWizard}>
              重新上传文件
            </button>
          )}
        </div>

        {(err || msg) && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              fontSize: 12.5,
              border: `1px solid ${err ? "#fecaca" : "#a7f3d0"}`,
              background: err ? "var(--danger-soft)" : "var(--success-soft)",
              color: err ? "var(--danger)" : "var(--success)"
            }}
          >
            {err || msg}
          </div>
        )}

        {/* TAB 3: HISTORY & IMPACT */}
        {tab === "history" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                最近 30 次 Excel / CSV 导入审计留痕（含贯标影响清单）
              </span>
              <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
                刷新批次
              </button>
            </div>
            <div style={{ overflowX: "auto", maxHeight: 460 }}>
              <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12 }}>
                <thead>
                  <tr>
                    <th>导入时间</th>
                    <th>目标类型</th>
                    <th>文件 / 模式</th>
                    <th>统计摘要</th>
                    <th>影响已对码</th>
                    <th>操作人</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {historyItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                        暂无 Excel / CSV 导入历史记录
                      </td>
                    </tr>
                  ) : (
                    historyItems.map((h) => {
                      const st = h.stats || {};
                      const impCount = Number(st.impact_count || h.impact_items?.length || 0);
                      const isExpanded = expandedHistoryId === h.id;
                      return (
                        <React.Fragment key={h.id}>
                          <tr>
                            <td style={{ whiteSpace: "nowrap" }}>{formatLocalDateTime(h.created_at)}</td>
                            <td>
                              <span className={`pill ${h.target === "his" ? "pill-blue" : "pill-green"}`} style={{ fontSize: 11 }}>
                                {h.target_label}
                              </span>
                            </td>
                            <td>
                              <div>{h.filename || "-"}</div>
                              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                {h.source_ds_code ? `${h.source_ds_code} · ` : ""}
                                {h.import_mode || "standard"}
                              </div>
                            </td>
                            <td>
                              新增 {st.created ?? 0} / 更新 {st.updated ?? 0} / 错误 {st.error_count ?? 0}
                              {st.protected_skipped ? ` / 保护 ${st.protected_skipped}` : ""}
                              {st.deactivated ? ` / 停用 ${st.deactivated}` : ""}
                            </td>
                            <td>
                              {impCount > 0 ? (
                                <span className="pill pill-red" style={{ fontSize: 11 }}>
                                  {impCount} 项受影响
                                </span>
                              ) : (
                                <span style={{ color: "var(--text-muted)" }}>无影响</span>
                              )}
                            </td>
                            <td>{h.actor_name || h.actor_id || "-"}</td>
                            <td>
                              {h.impact_items && h.impact_items.length > 0 && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ fontSize: 11 }}
                                  onClick={() => setExpandedHistoryId(isExpanded ? null : h.id)}
                                >
                                  {isExpanded ? "收起影响" : "查看影响"}
                                </button>
                              )}
                            </td>
                          </tr>
                          {isExpanded && h.impact_items && h.impact_items.length > 0 && (
                            <tr>
                              <td colSpan={7} style={{ background: "#fffbeb", padding: 10 }}>
                                <div style={{ fontWeight: 600, fontSize: 12, marginBottom: 6 }}>
                                  贯标变更影响到的已确认对码（保留原对码仅预警）：
                                </div>
                                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  {h.impact_items.slice(0, 15).map((imp) => (
                                    <div
                                      key={`${h.id}-${imp.mapping_id}`}
                                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}
                                    >
                                      <span>
                                        <code>{imp.his_item_code}</code> {imp.his_item_name} —{" "}
                                        <span className="pill pill-red" style={{ fontSize: 10.5 }}>{imp.impact_label}</span>{" "}
                                        ({imp.old_value} → {imp.new_value})
                                      </span>
                                      {onJumpToAffected && (
                                        <button
                                          type="button"
                                          className="btn btn-sm"
                                          style={{ fontSize: 11 }}
                                          onClick={() => {
                                            onClose();
                                            onJumpToAffected(imp.his_item_code);
                                          }}
                                        >
                                          去对码台复核
                                        </button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* TABS 1 & 2: 4-STEP IMPORT WIZARD */
          <>
            <div className="imp-stepper">
              {STEP_LABELS.map((label, idx) => {
                const sNum = (idx + 1) as 1 | 2 | 3 | 4;
                const cls = step === sNum ? "active" : step > sNum ? "done" : "";
                return (
                  <div key={label} className={`imp-step-item ${cls}`}>
                    <span>{label}</span>
                  </div>
                );
              })}
            </div>

            {/* STEP 1: CHOOSE PRESET + DOWNLOAD TEMPLATE + UPLOAD */}
            {step === 1 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {tab === "std" && (
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>选择贯标标准库类型：</div>
                    <div className="imp-preset-grid">
                      {STD_IMPORT_PRESETS.map((p) => (
                        <button
                          key={p.target}
                          type="button"
                          className={`cat-kind-card ${stdTarget === p.target ? "active" : ""}`}
                          onClick={() => setStdTarget(p.target)}
                        >
                          <strong style={{ fontSize: 12.5 }}>{p.title}</strong>
                          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{p.desc}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void apiDownload(
                          `/api/v1/catalog/import-center/templates/${activeTarget}?fmt=xlsx`,
                          `template_${activeTarget}.xlsx`
                        )
                      }
                    >
                      <FileSpreadsheet size={13} /> 下载标准 Excel 模板 (.xlsx)
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        void apiDownload(
                          `/api/v1/catalog/import-center/templates/${activeTarget}?fmt=csv`,
                          `template_${activeTarget}.csv`
                        )
                      }
                    >
                      <Download size={13} /> 下载 CSV 模板 (.csv)
                    </button>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => setPasteOpen((v) => !v)}>
                    {pasteOpen ? "收起文本粘贴" : "直接粘贴 CSV / Excel 文本"}
                  </button>
                </div>

                <div
                  className={`imp-dropzone ${dragging ? "dragging" : ""}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragging(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) void handleUploadFile(file);
                  }}
                >
                  <Upload size={26} color="var(--primary)" />
                  <div style={{ fontWeight: 600, fontSize: 13.5 }}>
                    {busy ? "正在上传并解析表头与样例行..." : "点击或拖拽 .xlsx / .csv / .tsv / .zip 文件到此处"}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    自动识别 UTF-8 / GB18030 / GBK 编码与多 Sheet；Excel 数值编码自动去除末尾 .0
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".xlsx,.csv,.tsv,.txt,.zip"
                    style={{ display: "none" }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleUploadFile(f);
                      e.target.value = "";
                    }}
                  />
                </div>

                {pasteOpen && (
                  <div className="card" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
                    <textarea
                      className="input"
                      rows={5}
                      style={{ fontFamily: "monospace", fontSize: 12 }}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                    />
                    <div style={{ display: "flex", justifyContent: "flex-end" }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy}
                        onClick={() => void handleInspectPaste()}
                      >
                        解析粘贴内容并进入列映射 <ArrowRight size={13} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* STEP 2: COLUMN MAPPING + STRATEGY */}
            {step === 2 && inspectRes && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border-soft)",
                    borderRadius: 8,
                    padding: "8px 12px",
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    gap: 10,
                    fontSize: 12
                  }}
                >
                  <span>
                    文件：<strong>{inspectRes.effective_filename}</strong> ({inspectRes.total_rows} 行 ·{" "}
                    {inspectRes.encoding})
                  </span>
                  {inspectRes.sheets.length > 0 && (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      Sheet:
                      <select
                        className="select"
                        style={{ padding: "3px 6px", fontSize: 12 }}
                        value={sheetName}
                        onChange={(e) => {
                          const v = e.target.value;
                          setSheetName(v);
                          void handleReInspect(v, headerRow, encoding);
                        }}
                      >
                        {inspectRes.sheets.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    表头行:
                    <input
                      type="number"
                      min={1}
                      max={20}
                      className="input"
                      style={{ width: 62, padding: "3px 6px", fontSize: 12 }}
                      value={headerRow}
                      onChange={(e) => {
                        const n = Math.max(1, Number(e.target.value) || 1);
                        setHeaderRow(n);
                        void handleReInspect(sheetName, n, encoding);
                      }}
                    />
                  </label>
                  {inspectRes.file_type === "text" && (
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      编码:
                      <select
                        className="select"
                        style={{ padding: "3px 6px", fontSize: 12 }}
                        value={encoding}
                        onChange={(e) => {
                          const v = e.target.value;
                          setEncoding(v);
                          void handleReInspect(sheetName, headerRow, v);
                        }}
                      >
                        <option value="auto">自动探测 ({inspectRes.encoding})</option>
                        <option value="utf-8-sig">UTF-8</option>
                        <option value="gb18030">GB18030 / GBK</option>
                      </select>
                    </label>
                  )}
                </div>

                {/* Saved Column Mapping Profiles */}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>映射模板：</span>
                    <select
                      className="select"
                      style={{ width: 200, padding: "4px 6px", fontSize: 12 }}
                      value={selectedProfile}
                      onChange={(e) => {
                        const sc = e.target.value;
                        setSelectedProfile(sc);
                        const prof = profiles.find((p) => p.scope_code === sc);
                        if (prof) {
                          setColMapping(prof.column_mapping || {});
                          setMsg(`已套用映射模板「${prof.profile_name}」`);
                        }
                      }}
                    >
                      <option value="">自动智能识别列头</option>
                      {profiles.map((p) => (
                        <option key={p.scope_code} value={p.scope_code}>
                          {p.profile_name}
                        </option>
                      ))}
                    </select>
                    {selectedProfile && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="删除选中模板"
                        onClick={() => void handleDeleteProfile(selectedProfile)}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      className="input"
                      style={{ width: 170, padding: "4px 8px", fontSize: 12 }}
                      placeholder="另存为映射模板名..."
                      value={newProfileName}
                      onChange={(e) => setNewProfileName(e.target.value)}
                    />
                    <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleSaveProfile()}>
                      <Save size={12} /> 保存模板
                    </button>
                  </div>
                </div>

                {/* Field <-> Column Mapping Grid */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", gap: 8 }}>
                  {inspectRes.fields.map((f) => (
                    <div
                      key={f.key}
                      style={{
                        border: "1px solid var(--border-soft)",
                        borderRadius: 8,
                        padding: "7px 10px",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                        <strong>
                          {f.label} {f.required && <span style={{ color: "var(--danger)" }}>*</span>}
                        </strong>
                        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{f.hint}</span>
                      </div>
                      <select
                        className="select"
                        style={{ fontSize: 12, padding: "4px 6px" }}
                        value={colMapping[f.key] || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setColMapping((prev) => ({ ...prev, [f.key]: val }));
                        }}
                      >
                        <option value="">(不映射 / 留空)</option>
                        {inspectRes.headers.map((h) => (
                          <option key={h} value={h}>{h}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>

                {/* Import Strategy Options */}
                <div className="card" style={{ padding: 10, background: "var(--bg-subtle)", display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
                  {activeTarget === "his" ? (
                    <>
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          来源 HIS：
                          <select
                            className="select"
                            style={{ width: 170, fontSize: 12, padding: "4px 6px" }}
                            value={sourceDsCode}
                            onChange={(e) => setSourceDsCode(e.target.value)}
                          >
                            <option value="DEFAULT">DEFAULT (系统默认)</option>
                            {datasources.map((d) => (
                              <option key={d.ds_code} value={d.ds_code}>{d.ds_name} ({d.ds_code})</option>
                            ))}
                          </select>
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          缺省目录大类：
                          <select
                            className="select"
                            style={{ width: 140, fontSize: 12, padding: "4px 6px" }}
                            value={defaultCatType}
                            onChange={(e) => setDefaultCatType(e.target.value as CanonicalCatalogType)}
                          >
                            {activeTypeOptions.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                          </select>
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          导入模式：
                          <select
                            className="select"
                            style={{ width: 190, fontSize: 12, padding: "4px 6px" }}
                            value={hisMode}
                            onChange={(e) => setHisMode(e.target.value as "standard" | "legacy_cold_start")}
                          >
                            <option value="standard">纯 HIS 目录导入（智能贯标）</option>
                            <option value="legacy_cold_start">历史对码台账导入（直迁确认）</option>
                          </select>
                        </label>
                      </div>
                      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                          <input type="checkbox" checked={runAutoMatch} onChange={(e) => setRunAutoMatch(e.target.checked)} />
                          开启 L1~L4 自动贯标匹配
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                          <input type="checkbox" checked={autoConfirmL1} onChange={(e) => setAutoConfirmL1(e.target.checked)} />
                          L1 国码精确命中自动确认
                        </label>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={protectConfirmed}
                            onChange={(e) => {
                              setProtectConfirmed(e.target.checked);
                              if (e.target.checked) setForceOverwrite(false);
                            }}
                          />
                          保护人工已确认对码（仅刷新院内属性）
                        </label>
                        {!protectConfirmed && (
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer", color: "var(--danger)" }}>
                            <input type="checkbox" checked={forceOverwrite} onChange={(e) => setForceOverwrite(e.target.checked)} />
                            强制覆盖已确认标准码
                          </label>
                        )}
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                          <input type="checkbox" checked={autoCreateHisFee} onChange={(e) => setAutoCreateHisFee(e.target.checked)} />
                          自动补建缺失院内收费分类
                        </label>
                      </div>
                    </>
                  ) : (
                    <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
                      {activeTarget !== "std_category" ? (
                        <>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            升级策略：
                            <select
                              className="select"
                              style={{ width: 220, fontSize: 12, padding: "4px 6px" }}
                              value={stdMode}
                              onChange={(e) => setStdMode(e.target.value as "incremental" | "full")}
                            >
                              <option value="incremental">增量导入（按 content_hash 差分）</option>
                              <option value="full">全量版本升级（缺失国码软停用）</option>
                            </select>
                          </label>
                          {activeTarget === "std_drug" && (
                            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              药品子库：
                              <select
                                className="select"
                                style={{ width: 140, fontSize: 12, padding: "4px 6px" }}
                                value={drugSubScope}
                                onChange={(e) => setDrugSubScope(e.target.value as "drug" | "drug_yb")}
                              >
                                <option value="drug">药监全库 (drug)</option>
                                <option value="drug_yb">医保药品 (drug_yb)</option>
                              </select>
                            </label>
                          )}
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                            <input type="checkbox" checked={autoLinkCat} onChange={(e) => setAutoLinkCat(e.target.checked)} />
                            按国家编码前缀自动挂接标准分类树
                          </label>
                        </>
                      ) : (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          缺省目录类型：
                          <select
                            className="select"
                            style={{ width: 170, fontSize: 12, padding: "4px 6px" }}
                            value={defaultCatType}
                            onChange={(e) => setDefaultCatType(e.target.value as CanonicalCatalogType | "his_fee")}
                          >
                            {activeTypeOptions.map((o) => (
                              <option key={o.value} value={o.value}>{o.label}</option>
                            ))}
                            <option value="his_fee">院内收费分类 (his_fee)</option>
                          </select>
                        </label>
                      )}
                    </div>
                  )}
                </div>

                {/* Mapped Top-5 Preview Table */}
                {mappedFields.length > 0 && inspectRes.preview_rows.length > 0 && (
                  <div style={{ overflowX: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                    <table className="hub-ledger-table" style={{ width: "100%", fontSize: 11.5 }}>
                      <thead>
                        <tr>
                          {mappedFields.slice(0, 7).map((f) => (
                            <th key={f.key}>{f.label}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {inspectRes.preview_rows.slice(0, 5).map((r, ri) => (
                          <tr key={ri}>
                            {mappedFields.slice(0, 7).map((f) => {
                              const ci = headerIndexMap.get(colMapping[f.key]);
                              return <td key={f.key}>{ci !== undefined ? r[ci] || "-" : "-"}</td>;
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 4 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setStep(1)}>
                    上一步
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void runDryRun()}>
                    {busy ? "正在试跑预检..." : "执行 Dry-Run 试跑预检"} <ArrowRight size={13} />
                  </button>
                </div>
              </div>
            )}

            {/* STEP 3: DRY-RUN REPORT */}
            {step === 3 && dryRunRes && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="imp-kpi-grid">
                  <div className="imp-kpi-card">
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>有效总行数</span>
                    <strong className="tabular" style={{ fontSize: 18 }}>{dryRunRes.valid_rows}</strong>
                  </div>
                  <div className="imp-kpi-card">
                    <span style={{ fontSize: 11.5, color: "var(--success)" }}>将新增</span>
                    <strong className="tabular" style={{ fontSize: 18, color: "var(--success)" }}>{dryRunRes.created}</strong>
                  </div>
                  <div className="imp-kpi-card">
                    <span style={{ fontSize: 11.5, color: "var(--primary)" }}>将更新</span>
                    <strong className="tabular" style={{ fontSize: 18, color: "var(--primary)" }}>{dryRunRes.updated}</strong>
                  </div>
                  <div className="imp-kpi-card">
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      {dryRunRes.target === "his" ? "已确认保护跳过" : "哈希一致跳过"}
                    </span>
                    <strong className="tabular" style={{ fontSize: 18 }}>
                      {dryRunRes.target === "his" ? dryRunRes.protected_skipped ?? 0 : dryRunRes.unchanged ?? 0}
                    </strong>
                  </div>
                  {dryRunRes.target !== "his" && (
                    <div className="imp-kpi-card">
                      <span style={{ fontSize: 11.5, color: "var(--warning)" }}>将软停用</span>
                      <strong className="tabular" style={{ fontSize: 18, color: "var(--warning)" }}>
                        {dryRunRes.deactivated ?? 0}
                      </strong>
                    </div>
                  )}
                  <div className="imp-kpi-card">
                    <span style={{ fontSize: 11.5, color: dryRunRes.error_count > 0 ? "var(--danger)" : "var(--text-muted)" }}>
                      校验错误行
                    </span>
                    <strong className="tabular" style={{ fontSize: 18, color: dryRunRes.error_count > 0 ? "var(--danger)" : "inherit" }}>
                      {dryRunRes.error_count}
                    </strong>
                  </div>
                </div>

                {dryRunRes.target === "his" && (
                  <div style={{ fontSize: 12, color: "var(--text-sub)", display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <span>L1 自动确认: <strong>{dryRunRes.l1_auto_confirmed ?? 0}</strong></span>
                    <span>L2 高置信候选: <strong>{dryRunRes.l2_high_conf ?? 0}</strong></span>
                    <span>L3 名称推荐: <strong>{dryRunRes.l3_candidate ?? 0}</strong></span>
                    <span>L4 待人工对码: <strong>{dryRunRes.l4_unmapped ?? 0}</strong></span>
                    {(dryRunRes.legacy_confirmed ?? 0) > 0 && (
                      <span>历史台账直迁确认: <strong>{dryRunRes.legacy_confirmed}</strong></span>
                    )}
                    {(dryRunRes.new_his_fee_categories ?? 0) > 0 && (
                      <span>将自动新建院内分类: <strong>{dryRunRes.new_his_fee_categories}</strong></span>
                    )}
                  </div>
                )}

                {(dryRunRes.impact_count ?? 0) > 0 && (
                  <div style={{ padding: "9px 12px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", fontSize: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <strong style={{ color: "#92400e", display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <AlertTriangle size={14} /> 预警：本次贯标变更将影响 {dryRunRes.impact_count} 条院内已确认对码（落库后保留原对码并生成复核清单）
                      </strong>
                      {dryRunRes.impact_report_token && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            void apiDownload(
                              `/api/v1/catalog/import-center/reports/${dryRunRes.impact_report_token}/download`,
                              "std_impact_preview.csv"
                            )
                          }
                        >
                          <Download size={12} /> 导出影响清单
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {dryRunRes.error_count > 0 && dryRunRes.error_samples && (
                  <div style={{ border: "1px solid #fecaca", borderRadius: 8, padding: 10, background: "var(--danger-soft)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <strong style={{ fontSize: 12.5, color: "var(--danger)" }}>
                        发现 {dryRunRes.error_count} 条错误行（仅展示前 10 条）
                      </strong>
                      {dryRunRes.error_report_token && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            void apiDownload(
                              `/api/v1/catalog/import-center/reports/${dryRunRes.error_report_token}/download`,
                              "import_errors.csv"
                            )
                          }
                        >
                          <Download size={12} /> 下载完整错误明细 CSV
                        </button>
                      )}
                    </div>
                    <div style={{ fontSize: 11.5, display: "flex", flexDirection: "column", gap: 3 }}>
                      {dryRunRes.error_samples.map((e, i) => (
                        <div key={i}>
                          第 {e.row_no} 行 [{e.code || "-"} / {e.name || "-"}]：{e.reason}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {dryRunRes.preview_samples && dryRunRes.preview_samples.length > 0 && (
                  <div style={{ overflowX: "auto", border: "1px solid var(--border-soft)", borderRadius: 8, maxHeight: 210 }}>
                    <table className="hub-ledger-table" style={{ width: "100%", fontSize: 11.5 }}>
                      <thead>
                        <tr>
                          <th>动作</th>
                          <th>{dryRunRes.target === "his" ? "院内编码" : "标准码"}</th>
                          <th>{dryRunRes.target === "his" ? "院内名称" : "标准名称"}</th>
                          <th>{dryRunRes.target === "his" ? "匹配标准/国码" : "自动挂树分类"}</th>
                          <th>预期状态 / 单价</th>
                        </tr>
                      </thead>
                      <tbody>
                        {dryRunRes.preview_samples.map((s, idx) => (
                          <tr key={idx}>
                            <td>
                              <span
                                className={`pill ${
                                  s.action === "create"
                                    ? "pill-green"
                                    : s.action === "update"
                                    ? "pill-blue"
                                    : "pill-gray"
                                }`}
                                style={{ fontSize: 10.5 }}
                              >
                                {String(s.action)}
                              </span>
                            </td>
                            <td style={{ fontFamily: "monospace" }}>
                              {String(s.his_item_code || s.std_code || "-")}
                            </td>
                            <td>{String(s.his_item_name || s.item_name || "-")}</td>
                            <td style={{ fontFamily: "monospace" }}>
                              {dryRunRes.target === "his"
                                ? String(s.insur_code || s.std_code || "-")
                                : String(s.category_code || "-")}
                            </td>
                            <td>{String(s.status || "-")}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 4 }}>
                  <button type="button" className="btn btn-sm" onClick={() => setStep(2)}>
                    返回修改映射
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={busy || dryRunRes.valid_rows === 0}
                    onClick={() => void runExecute()}
                  >
                    {busy ? "正在提交落库..." : `确认正式导入 (${dryRunRes.valid_rows} 条)`}
                  </button>
                </div>
              </div>
            )}

            {/* STEP 4: EXECUTION RESULT & IMPACT REPORT */}
            {step === 4 && jobRes && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {jobRes.status === "running" ? (
                  <div className="card" style={{ padding: 20, textAlign: "center" }}>
                    <div style={{ fontWeight: 600, marginBottom: 8 }}>
                      正在后台流式导入... {jobRes.processed_rows} / {jobRes.total_rows} ({jobRes.progress_pct}%)
                    </div>
                    <div style={{ height: 8, background: "var(--bg-subtle)", borderRadius: 99, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${jobRes.progress_pct}%`,
                          height: "100%",
                          background: "var(--primary)",
                          transition: "width 0.25s ease"
                        }}
                      />
                    </div>
                  </div>
                ) : finalRes ? (
                  <>
                    <div
                      style={{
                        padding: "12px 14px",
                        borderRadius: 10,
                        background: "var(--success-soft)",
                        border: "1px solid #a7f3d0",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 8
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--success)", fontWeight: 600 }}>
                        <CheckCircle2 size={18} />
                        导入完成：新增 {finalRes.created} 条 · 更新 {finalRes.updated} 条
                        {finalRes.target === "his"
                          ? ` · 保护跳过 ${finalRes.protected_skipped ?? 0} 条`
                          : ` · 跳过无变化 ${finalRes.unchanged ?? 0} 条 · 软停用 ${finalRes.deactivated ?? 0} 条`}
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {finalRes.error_report_token && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              void apiDownload(
                                `/api/v1/catalog/import-center/reports/${finalRes.error_report_token}/download`,
                                "import_errors.csv"
                              )
                            }
                          >
                            <Download size={12} /> 下载错误明细
                          </button>
                        )}
                        {finalRes.impact_report_token && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() =>
                              void apiDownload(
                                `/api/v1/catalog/import-center/reports/${finalRes.impact_report_token}/download`,
                                "std_impact_report.csv"
                              )
                            }
                          >
                            <Download size={12} /> 下载变更影响报告
                          </button>
                        )}
                      </div>
                    </div>

                    {finalRes.impact_items && finalRes.impact_items.length > 0 && (
                      <div className="card" style={{ padding: 10 }}>
                        <div style={{ fontWeight: 600, fontSize: 12.5, marginBottom: 6 }}>
                          《贯标变更影响报告》— 以下已确认院内对码需复核（当前保留原对码不中断审核）：
                        </div>
                        <div style={{ overflowX: "auto", maxHeight: 220 }}>
                          <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12 }}>
                            <thead>
                              <tr>
                                <th>院内编码 / 名称</th>
                                <th>关联标准码 / 国码</th>
                                <th>影响类型</th>
                                <th>变更明细</th>
                                <th>操作</th>
                              </tr>
                            </thead>
                            <tbody>
                              {finalRes.impact_items.map((imp: ImportImpactItem) => (
                                <tr key={imp.mapping_id}>
                                  <td>
                                    <code>{imp.his_item_code}</code> {imp.his_item_name}
                                  </td>
                                  <td style={{ fontFamily: "monospace" }}>
                                    {imp.insur_code || imp.std_code || "-"}
                                  </td>
                                  <td>
                                    <span className="pill pill-red" style={{ fontSize: 11 }}>{imp.impact_label}</span>
                                  </td>
                                  <td>
                                    {imp.old_value} → {imp.new_value}
                                  </td>
                                  <td>
                                    {onJumpToAffected && (
                                      <button
                                        type="button"
                                        className="btn btn-sm"
                                        style={{ fontSize: 11 }}
                                        onClick={() => {
                                          onClose();
                                          onJumpToAffected(imp.his_item_code);
                                        }}
                                      >
                                        去对码台复核
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </>
                ) : null}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button type="button" className="btn btn-sm" onClick={resetWizard}>
                    继续导入其他文件
                  </button>
                  <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                    完成并关闭
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
