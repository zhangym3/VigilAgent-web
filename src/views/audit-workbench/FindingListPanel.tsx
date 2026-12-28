import React, { useEffect, useMemo, useState } from "react";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  ClipboardCheck,
  Download,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  ListChecks,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { DrgAppliesInlinePanel, SpecialApprovalsInlinePanel } from "./WorkbenchCategoryPanels";
import { PaginationBar } from "../../components/PaginationBar";
import {
  buildWorkbenchIfaceModel,
  getIfaceGateTitle,
  groupPassedItems,
  isIfaceGateFinding,
} from "./ifaceGateHelper";
import {
  APPEAL_STATUS_LABEL,
  AuditEventItem,
  BatchAction,
  CenterTab,
  PatientWorkflowAction,
  ReviewRole,
  SEVERITY_META,
  SelfPayComparisonRow,
  WorkbenchData,
  WorkbenchFinding,
  WorkbenchSceneMode,
  fmtMoney,
  fmtQty,
  fmtUnitPrice,
  isBlockingSeverity,
  summarizeEvalTrace,
  summarizeViolationAmountBasis,
} from "./auditTypes";
import type { DrawerTab } from "./EvidenceDrawer";

interface FindingListPanelProps {
  wb: WorkbenchData | null;
  wbLoading?: boolean;
  wbLoadedScene?: WorkbenchSceneMode | null;
  clinicalVitals?: WorkbenchData["clinical_vitals"];
  role: ReviewRole;
  canSwitchRole?: boolean;
  canDeptReview?: boolean;
  onRoleChange: (r: ReviewRole) => void;
  centerTab: CenterTab;
  onCenterTabChange: (t: CenterTab) => void;
  sceneMode: WorkbenchSceneMode;
  onSceneModeChange: (m: WorkbenchSceneMode) => void;
  grouped: boolean;
  onGroupedChange: (g: boolean) => void;
  sevFilter: string;
  onSevFilterChange: (v: string) => void;
  woFilter: "all" | "open" | "done";
  onWoFilterChange: (v: "all" | "open" | "done") => void;
  findingKw: string;
  onFindingKwChange: (v: string) => void;
  showSelfPayInSummary: boolean;
  onToggleShowSelfPayInSummary: () => void;
  onFindingSearchSubmit: () => void;
  findingPage: number;
  findingPageSize: number;
  onFindingPageChange: (p: number) => void;
  checkedKeys: string[];
  onToggleCheck: (key: string) => void;
  onToggleCheckAll: () => void;
  onSelectSameKind: () => void;
  onClearSelection: () => void;
  selectedFindingIdsCount: number;
  selectedPreOrderReverifyCount?: number;
  selectedViolSum: string;
  quotaAmountInput: string;
  onQuotaAmountChange: (v: string) => void;
  onRunBatch: (action: BatchAction) => void;
  onSingleAction: (f: WorkbenchFinding, action: BatchAction) => void;
  onPatientAction: (action: PatientWorkflowAction) => void;
  onRecheck: () => void;
  onVerifyFinding: (f: WorkbenchFinding) => void;
  onVerifyBatch: () => void;
  onPreOrderReverifyFinding?: (f: WorkbenchFinding) => void;
  onPreOrderReverifyBatch?: () => void;
  onPreOrderReverifyAll?: (includeReverifyPassed?: boolean) => void;
  onPreOrderManualPassFinding?: (f: WorkbenchFinding) => void;
  onPreOrderManualPassBatch?: () => void;
  onPreOrderRevokePassFinding?: (f: WorkbenchFinding) => void;
  onOpenPreOrderRunDetail?: (runId: number, findingId?: number) => void;
  onRevertSelfPayToInsur?: (items: Array<{ item_code: string; item_name?: string }>) => void;
  onSyncCurrent: () => void;
  onOpenPullModal?: () => void;
  onOpenSpecialModal: () => void;
  onOpenApprovalCategory?: (category: string) => void;
  drawerOpen?: boolean;
  onToggleDrawer?: () => void;
  onReloadWorkbench?: (msg?: string) => void;
  onOpenDrawer: (f: WorkbenchFinding | null, tab: DrawerTab) => void;
  onConfirmSelfPayNotices: (items: SelfPayComparisonRow[]) => void;
  onExportCsv: () => void;
  onPrint: () => void;
  events: AuditEventItem[];
  eventsLoading: boolean;
  activeDrawerFindingId: number | null;
  busy: string;
  toast: string;
  err: string;
  onClearBanner: () => void;
}

type ChargeFilterChip = "all" | "warn_open" | "insur_pay" | "self_pay" | "over_limit" | "refunded";

const CHARGE_FILTER_CHIPS: Array<{ id: ChargeFilterChip; label: string }> = [
  { id: "all", label: "全部" },
  { id: "warn_open", label: "预警未审" },
  { id: "insur_pay", label: "医保支付" },
  { id: "self_pay", label: "自费支付" },
  { id: "over_limit", label: "超限价" },
  { id: "refunded", label: "HIS已销帐" },
];

const ENCOUNTER_STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  in_stay: { label: "在院", cls: "pill-blue" },
  pre_discharge: { label: "预出院待审", cls: "pill-amber" },
  blocked: { label: "阻断放行", cls: "pill-red" },
  transferred: { label: "已转科", cls: "pill-blue" },
  discharged: { label: "已审归档", cls: "pill-green" },
  history_stub: { label: "历史病案", cls: "pill" },
};

export const FindingListPanel: React.FC<FindingListPanelProps> = ({
  wb,
  wbLoading = false,
  wbLoadedScene = null,
  clinicalVitals,
  role,
  canSwitchRole = true,
  canDeptReview = false,
  onRoleChange,
  centerTab,
  onCenterTabChange,
  sceneMode,
  onSceneModeChange,
  grouped,
  onGroupedChange,
  sevFilter,
  onSevFilterChange,
  woFilter,
  onWoFilterChange,
  findingKw,
  onFindingKwChange,
  showSelfPayInSummary,
  onToggleShowSelfPayInSummary,
  onFindingSearchSubmit,
  findingPage,
  findingPageSize,
  onFindingPageChange,
  checkedKeys,
  onToggleCheck,
  onToggleCheckAll,
  onSelectSameKind,
  onClearSelection,
  selectedFindingIdsCount,
  selectedPreOrderReverifyCount,
  selectedViolSum,
  quotaAmountInput,
  onQuotaAmountChange,
  onRunBatch,
  onSingleAction,
  onPatientAction,
  onRecheck,
  onVerifyFinding,
  onVerifyBatch,
  onPreOrderReverifyFinding,
  onPreOrderReverifyBatch,
  onPreOrderReverifyAll,
  onPreOrderManualPassFinding,
  onPreOrderManualPassBatch,
  onPreOrderRevokePassFinding,
  onOpenPreOrderRunDetail,
  onRevertSelfPayToInsur,
  onSyncCurrent,
  onOpenSpecialModal,
  onOpenApprovalCategory,
  drawerOpen = false,
  onToggleDrawer,
  onReloadWorkbench,
  onOpenDrawer,
  onConfirmSelfPayNotices,
  onExportCsv,
  onPrint,
  events,
  eventsLoading,
  activeDrawerFindingId,
  busy,
  toast,
  err,
  onClearBanner,
}) => {
  const [diagOpen, setDiagOpen] = useState(false);
  const [chargeChip, setChargeChip] = useState<ChargeFilterChip>("all");
  const [chargeKw, setChargeKw] = useState("");
  const [selectedChargeIds, setSelectedChargeIds] = useState<number[]>([]);
  const [appealKindFilter, setAppealKindFilter] = useState<"all" | "mid_appeal" | "self_to_insur">("all");
  const [expandedPreOrderGroupKeys, setExpandedPreOrderGroupKeys] = useState<Set<string>>(new Set());
  const [expandedIfaceTraceKeys, setExpandedIfaceTraceKeys] = useState<Set<string>>(new Set());
  const [expandedIfaceDateKeys, setExpandedIfaceDateKeys] = useState<Record<string, boolean>>({});
  const [showAllIfaceDates, setShowAllIfaceDates] = useState<Record<string, boolean>>({});

  const currentWbEncId = wb?.encounter.id ?? null;
  useEffect(() => {
    setExpandedIfaceTraceKeys(new Set());
    setExpandedIfaceDateKeys({});
    setShowAllIfaceDates({});
  }, [currentWbEncId]);

  const toggleIfaceTraceExpand = (groupKey: string) => {
    setExpandedIfaceTraceKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const togglePreOrderGroupExpand = (groupKey: string) => {
    setExpandedPreOrderGroupKeys((prev) => {
      const next = new Set(prev);
      if (next.has(groupKey)) next.delete(groupKey);
      else next.add(groupKey);
      return next;
    });
  };

  const rawRows = wb?.findings || [];
  const isPreOrderView = sceneMode === "pre_order";
  const isSceneTransitioning = wbLoadedScene !== null && wbLoadedScene !== sceneMode;
  const rows = useMemo(() => {
    if (isSceneTransitioning) return [];
    const sceneFiltered = isPreOrderView
      ? rawRows.filter((f) => f.scene === "pre_order")
      : rawRows;
    if (appealKindFilter === "all") return sceneFiltered;
    return sceneFiltered.filter((f) => {
      const k = f.appeal?.appeal_kind || ((f.appeal?.doctor_reason || "").includes("[自费转医保申请]") ? "self_to_insur" : "mid_appeal");
      if (appealKindFilter === "self_to_insur") return Boolean(f.appeal) && k === "self_to_insur";
      return Boolean(f.appeal) && k !== "self_to_insur";
    });
  }, [rawRows, appealKindFilter, isSceneTransitioning, isPreOrderView]);
  const totalFiltered = isSceneTransitioning ? 0 : (wb?.pagination?.total ?? rows.length);
  const summary = wb?.summary;
  const budget = wb?.budget;
  const charges = wb?.charges || [];
  const keyOf = (f: WorkbenchFinding) => f.group_key || String(f.id);
  const preOrderOpenCount = summary?.pre_order_open_count ?? 0;
  const preOrderTotalCount = summary?.pre_order_total_count ?? 0;
  // Strictly show unprocessed count; never fall back to historical total when open === 0
  const preOrderBadge = preOrderOpenCount;
  const allChecked = rows.length > 0 && rows.every((f) => checkedKeys.includes(keyOf(f)));
  const hasRejectableSelected = useMemo(
    () =>
      rows.some(
        (r) =>
          checkedKeys.includes(r.group_key || String(r.id)) &&
          !r.is_written_off &&
          (r.appeal?.status === "appealing" || r.appeal?.status === "dept_approved")
      ),
    [rows, checkedKeys]
  );
  const hasNonIfaceSelected = useMemo(
    () =>
      rows.some(
        (r) =>
          checkedKeys.includes(r.group_key || String(r.id)) &&
          !String(r.item_code || "").startsWith("IFACE_") &&
          String(r.item_code || "") !== "ENCOUNTER"
      ),
    [rows, checkedKeys]
  );

  const blockingCount = summary?.blocking_count ?? 0;
  const staleBlockedState = blockingCount === 0 && preOrderOpenCount === 0 && wb?.encounter.status === "blocked";
  const canPassGate = blockingCount === 0 && preOrderOpenCount === 0 && !staleBlockedState;

  const diagEntries = useMemo(() => {
    if (!wb) return [];
    if (wb.encounter.diag_entries && wb.encounter.diag_entries.length > 0) return wb.encounter.diag_entries;
    const out: Array<{ diag_code: string; diag_name: string; is_main: boolean }> = [];
    if (wb.encounter.primary_diag_code || wb.encounter.primary_diag_name) {
      out.push({
        diag_code: wb.encounter.primary_diag_code || "",
        diag_name: wb.encounter.primary_diag_name || "",
        is_main: true,
      });
    }
    for (const code of wb.encounter.diag_codes || []) {
      if (code && code !== wb.encounter.primary_diag_code) {
        out.push({ diag_code: code, diag_name: "", is_main: false });
      }
    }
    return out;
  }, [wb]);

  const secondaryCount = Math.max(0, diagEntries.length - 1);
  const activeSpecialCount = (wb?.special_approvals || []).filter((s) => s.status !== "revoked").length;

  const openFindingCodes = useMemo(() => {
    const s = new Set<string>();
    for (const f of rows) {
      if (!f.is_written_off && f.item_code) s.add(f.item_code);
    }
    return s;
  }, [rows]);

  const filteredCharges = useMemo(() => {
    const kw = chargeKw.trim().toLowerCase();
    return charges.filter((c) => {
      if (chargeChip === "warn_open" && (!openFindingCodes.has(c.item_code) || c.is_refunded)) return false;
      if (chargeChip === "insur_pay" && (c.is_self_pay || c.is_refunded)) return false;
      if (chargeChip === "self_pay" && (!c.is_self_pay || c.is_refunded)) return false;
      if (chargeChip === "over_limit") {
        if (!c.limit_price || Number(c.unit_price) <= Number(c.limit_price) || c.is_refunded) return false;
      }
      if (chargeChip === "refunded" && !c.is_refunded) return false;
      if (kw) {
        const hay = `${c.item_code} ${c.item_name} ${c.insur_code || ""} ${c.item_category || ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [charges, chargeChip, chargeKw, openFindingCodes]);

  const selfPayCharges = useMemo(() => charges.filter((c) => c.is_self_pay && !c.is_refunded), [charges]);
  const spComp = wb?.self_pay_comparison;
  const spItems = spComp?.items || [];
  const spTotalCount = spComp ? spComp.total_count : selfPayCharges.length;
  const spSignedCount = spComp?.signed_count ?? 0;
  const spUnsignedCount = spComp ? spComp.unsigned_count : selfPayCharges.length;
  const syncEvents = useMemo(
    () =>
      events.filter((ev) =>
        ["audit", "sync", "recheck", "pull", "pre_discharge", "insur_approve"].some((k) =>
          (ev.event_type || "").toLowerCase().includes(k)
        )
      ),
    [events]
  );

  const statusMeta = wb
    ? ENCOUNTER_STATUS_LABEL[wb.encounter.status] || { label: wb.encounter.status, cls: "pill-blue" }
    : { label: "", cls: "pill" };

  const roleSwitcher = (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
      {!canSwitchRole && (
        <span className="pill" style={{ fontSize: 11, color: "#6d28d9", background: "#f5f3ff", borderColor: "#ddd6fe" }}>
          临床权限
        </span>
      )}
      <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 3, borderRadius: 8 }}>
        {canSwitchRole && (
          <button
            type="button"
            onClick={() => onRoleChange("auditor")}
            style={{
              border: 0,
              borderRadius: 6,
              padding: "5px 10px",
              fontSize: 12,
              fontWeight: role === "auditor" ? 700 : 500,
              background: role === "auditor" ? "#fff" : "transparent",
              color: role === "auditor" ? "#1d4ed8" : "#475569",
              cursor: "pointer",
              boxShadow: role === "auditor" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
            }}
          >
            医保预审核
          </button>
        )}
        <button
          type="button"
          onClick={() => onRoleChange("doctor")}
          style={{
            border: 0,
            borderRadius: 6,
            padding: "5px 10px",
            fontSize: 12,
            fontWeight: role === "doctor" ? 700 : 500,
            background: role === "doctor" ? "#fff" : "transparent",
            color: role === "doctor" ? "#7c3aed" : "#475569",
            cursor: "pointer",
            boxShadow: role === "doctor" ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
          }}
        >
          临床事中审核
        </button>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, flex: 1, minHeight: 0 }}>
      {(toast || err) && (
        <div
          style={{
            padding: "8px 12px",
            borderRadius: 10,
            background: err ? "var(--danger-soft)" : "var(--primary-soft)",
            color: err ? "var(--danger)" : "var(--primary)",
            border: `1px solid ${err ? "#fecaca" : "#bfdbfe"}`,
            fontSize: 12.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span>{err || toast}</span>
          <button
            type="button"
            onClick={onClearBanner}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
          >
            ✕
          </button>
        </div>
      )}

      {!wb ? (
        <div
          className="va-card"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            minHeight: 360,
            padding: "14px 16px"
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingBottom: 10, borderBottom: "1px solid #EEF2F6" }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>
              {role === "auditor" ? "医保预审核视图" : "临床事中审核视图"}
            </span>
            {roleSwitcher}
          </div>
          <div
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 40,
              textAlign: "center",
              color: "var(--text-muted)",
              fontSize: 13.5
            }}
          >
            请选择左侧患者病案，或点击左上角「+ 转入」按住院号从 HIS 拉取实时患者
          </div>
        </div>
      ) : (
        <>
          {/* Sticky 2-Row Patient Cockpit + 6 Legacy Tabs */}
          <div className="card" style={{ padding: "12px 14px 0", display: "flex", flexDirection: "column", gap: 10 }}>
            {/* Row 1: Identity + Diagnosis Ribbon + Pre-Discharge Gate + Role Switch */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0, fontSize: 16 }}>
                    {wb.encounter.patient_name_masked || `患者#${wb.encounter.id}`}
                  </h3>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    {wb.encounter.gender || "-"} · {wb.encounter.age_years != null ? `${wb.encounter.age_years}岁` : "-岁"} · {wb.encounter.dept_name || "-"} ·{" "}
                    <span className="tabular">{wb.encounter.visit_no}</span>
                  </span>
                  {wb.encounter.doctor_name && (
                    <span className="pill" style={{ fontSize: 11.5 }}>
                      管床：{wb.encounter.doctor_name}
                    </span>
                  )}
                  <span className={`pill ${statusMeta.cls}`} style={{ fontSize: 11.5 }}>
                    {statusMeta.label}
                  </span>
                  {wb.encounter.stay_days ? (
                    <span className="pill pill-blue tabular" style={{ fontSize: 11.5 }}>
                      {wb.encounter.stay_days}天
                    </span>
                  ) : null}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", position: "relative", fontSize: 12 }}>
                  <span style={{ color: "var(--text-muted)" }}>主诊断：</span>
                  <strong style={{ color: "var(--text-main)" }}>
                    {wb.encounter.primary_diag_code ? `${wb.encounter.primary_diag_code} ` : ""}
                    {wb.encounter.primary_diag_name || "待补充"}
                  </strong>
                  {secondaryCount > 0 && (
                    <button
                      type="button"
                      className="pill pill-blue"
                      style={{ border: "1px solid #bfdbfe", cursor: "pointer", fontSize: 11.5 }}
                      onClick={() => setDiagOpen((o) => !o)}
                    >
                      +{secondaryCount} 项副诊断
                    </button>
                  )}
                  {activeSpecialCount > 0 && (
                    <button
                      type="button"
                      className="pill pill-green"
                      style={{ border: "1px solid #a7f3d0", cursor: "pointer", fontSize: 11.5 }}
                      onClick={() => onOpenDrawer(rows[0] || null, "insur")}
                    >
                      特批备案 ({activeSpecialCount})
                    </button>
                  )}
                  {wb.encounter.discharge_at && (
                    <span className="tabular" style={{ color: "var(--text-muted)" }}>
                      预出：{formatLocalDateTime(wb.encounter.discharge_at, { includeSeconds: false })}
                    </span>
                  )}

                  {diagOpen && (
                    <div
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 26,
                        zIndex: 40,
                        width: 360,
                        maxWidth: "90vw",
                        background: "#fff",
                        border: "1px solid var(--border)",
                        borderRadius: 10,
                        padding: 12,
                        boxShadow: "0 12px 28px rgba(15,23,42,0.14)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8, paddingBottom: 6, borderBottom: "1px solid var(--border)" }}>
                        <strong>全量结构化诊断（ICD-10）</strong>
                        <button type="button" onClick={() => setDiagOpen(false)} style={{ border: 0, background: "transparent", cursor: "pointer" }}>
                          ✕
                        </button>
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 240, overflowY: "auto" }}>
                        {diagEntries.map((d, i) => (
                          <div
                            key={`${d.diag_code}-${i}`}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              padding: "5px 8px",
                              borderRadius: 6,
                              background: "#f8fafc",
                            }}
                          >
                            <span>
                              <strong style={{ color: "var(--primary)", fontFamily: "monospace", marginRight: 6 }}>
                                {d.diag_code}
                              </strong>
                              {d.diag_name || "（未同步中文名）"}
                            </span>
                            <span className={`pill ${d.is_main ? "pill-blue" : ""}`} style={{ fontSize: 11 }}>
                              {d.is_main ? "主" : "副"}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Center Pre-Discharge Gate Verdict */}
              <div
                onClick={
                  preOrderOpenCount > 0 && blockingCount === 0
                    ? () => {
                        onCenterTabChange("summary");
                        onSceneModeChange("pre_order");
                      }
                    : undefined
                }
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "7px 12px",
                  borderRadius: 10,
                  background: canPassGate ? "#ecfdf5" : staleBlockedState ? "#fffbeb" : "#fef2f2",
                  border: `1px solid ${canPassGate ? "#a7f3d0" : staleBlockedState ? "#fde68a" : "#fecaca"}`,
                  color: canPassGate ? "#047857" : staleBlockedState ? "#b45309" : "#b91c1c",
                  flexShrink: 0,
                  cursor: preOrderOpenCount > 0 && blockingCount === 0 ? "pointer" : "default",
                }}
              >
                {canPassGate ? <CheckCircle2 size={20} /> : <AlertCircle size={20} />}
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, lineHeight: 1.3 }}>
                    {canPassGate
                      ? "准予预出院放行"
                      : staleBlockedState
                        ? "病例状态待刷新 · 暂无未核销硬拦截"
                        : blockingCount > 0 && preOrderOpenCount > 0
                          ? `阻断放行 · ${blockingCount} 项硬拦截 + ${preOrderOpenCount} 条事前拦截`
                          : preOrderOpenCount > 0
                            ? `阻断放行 · 剩 ${preOrderOpenCount} 条事前开单拦截未处理`
                            : `阻断放行 · 剩 ${blockingCount} 项硬拦截`}
                  </div>
                  <div className="tabular" style={{ fontSize: 12, opacity: 0.9, lineHeight: 1.3 }}>
                    {canPassGate
                      ? "硬拦截与事前拦截已清零 · 可办理整案审核"
                      : staleBlockedState
                        ? "点击「重新校验」更新放行结论"
                        : preOrderOpenCount > 0 && blockingCount === 0
                          ? "点击前往「事前开单拦截」完成重验或登记通过"
                          : `未核销违规额 ¥${fmtMoney(summary?.unwritten_violation_amount)}`}
                  </div>
                </div>
              </div>

              {/* Role Switcher */}
              {roleSwitcher}
            </div>

            {/* Risk Signal & DRG / EMR Ribbon */}
            {(wb.drg_preview || wb.emr_status?.missing_emr || (wb.risk_signals && wb.risk_signals.length > 0)) && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                {wb.drg_preview && (
                  <span
                    className={`pill ${wb.drg_preview.overrun_flag ? "pill-red" : "pill-green"} tabular`}
                    style={{ fontSize: 11.5 }}
                    title={`DRG ${wb.drg_preview.drg_code || ""} ${wb.drg_preview.drg_name}（${wb.drg_preview.version_code}）· 基准 ¥${fmtMoney(wb.drg_preview.standard_fee)} · 当前 ¥${fmtMoney(wb.drg_preview.actual_fee)} · 结余/超支 ¥${fmtMoney(wb.drg_preview.profit_loss)}`}
                  >
                    DRG {wb.drg_preview.drg_code || "-"}
                    {Number(wb.drg_preview.standard_fee) > 0
                      ? ` · 基准¥${fmtMoney(wb.drg_preview.standard_fee)} · ${wb.drg_preview.overrun_flag ? `超支${wb.drg_preview.cost_ratio}x` : "费用受控"}`
                      : ""}
                  </span>
                )}
                {wb.emr_status?.missing_emr && (
                  <span
                    className="pill pill-amber"
                    style={{ fontSize: 11.5 }}
                    title="未同步到电子病历文书，依赖病程记录的限用规则可能暂挂待核"
                  >
                    缺电子病历（部分规则待核）
                  </span>
                )}
                {(wb.risk_signals || [])
                  .filter((sig) => sig.code !== "drg_severe_overrun" && sig.code !== "missing_emr_evidence")
                  .map((sig) => (
                    <span
                      key={sig.code}
                      className={`pill ${sig.severity === "high" ? "pill-red" : sig.severity === "medium" ? "pill-amber" : "pill-blue"}`}
                      style={{ fontSize: 11.5 }}
                      title={sig.detail}
                    >
                      {sig.title}
                    </span>
                  ))}
              </div>
            )}

            {/* Row 2: Role-specific Legacy Operation Toolbar + Compact KPI */}
            <div
              style={{
                paddingTop: 9,
                borderTop: "1px solid var(--border-soft)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                {(() => {
                  const canUndoPreDischarge =
                    wb.encounter.status === "pre_discharge" || Boolean(wb.encounter.discharge_at);
                  const canUndoTransfer = wb.encounter.status === "transferred";
                  if (role === "auditor") {
                    return (
                      <>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={Boolean(busy)}
                          onClick={() => onPatientAction("insur_approve")}
                        >
                          <ShieldCheck size={13} /> 审核通过（整案）
                        </button>
                        {wb.encounter.status === "discharged" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={Boolean(busy)}
                            onClick={() => onPatientAction("undo_insur_approve")}
                          >
                            撤消审核
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={Boolean(busy)}
                          onClick={() => onPatientAction("pre_discharge")}
                        >
                          预出院
                        </button>
                        {canUndoPreDischarge && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={Boolean(busy)}
                            onClick={() => onPatientAction("undo_pre_discharge")}
                          >
                            撤消预出
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={Boolean(busy)}
                          onClick={() => onPatientAction("transfer_dept")}
                        >
                          转出科室
                        </button>
                        {canUndoTransfer && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={Boolean(busy)}
                            onClick={() => onPatientAction("undo_transfer_dept")}
                          >
                            撤消转科
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="直接从 HIS 同步当前患者的最新费用、诊断与退费并重新审签"
                          disabled={Boolean(busy)}
                          onClick={onSyncCurrent}
                        >
                          {busy === "sync_current" ? "同步中..." : "费用同步"}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          title="向 HIS 核查当前患者增量费用/退费并执行全案重算（在院走事中监测，预出院走 1010 门禁）"
                          disabled={busy === "recheck"}
                          onClick={onRecheck}
                        >
                          <RefreshCw size={12} /> {busy === "recheck" ? "校验中..." : "费用校验"}
                        </button>
                        <button type="button" className="btn btn-sm" onClick={onExportCsv}>
                          <Download size={12} /> 导出
                        </button>
                        <button type="button" className="btn btn-sm" onClick={onOpenSpecialModal}>
                          <Plus size={12} /> 登记特批
                        </button>
                        {onToggleDrawer && (
                          <button
                            type="button"
                            className={`btn btn-sm ${drawerOpen ? "btn-primary" : ""}`}
                            onClick={onToggleDrawer}
                            title={drawerOpen ? "收起右侧证据抽屉" : "展开右侧证据与AI抽屉"}
                          >
                            {drawerOpen ? <PanelRightClose size={13} /> : <PanelRightOpen size={13} />} 证据侧栏
                          </button>
                        )}
                      </>
                    );
                  }
                  return (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={Boolean(busy)}
                        onClick={() => onPatientAction("pre_discharge")}
                      >
                        预出院
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(busy) || !canUndoPreDischarge}
                        onClick={() => onPatientAction("undo_pre_discharge")}
                      >
                        撤消预出
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(busy)}
                        onClick={() => onPatientAction("transfer_dept")}
                      >
                        转出科室
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={Boolean(busy) || !canUndoTransfer}
                        onClick={() => onPatientAction("undo_transfer_dept")}
                      >
                        撤消转科
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="直接从 HIS 同步当前患者的最新费用、诊断与退费并重新审签"
                        disabled={Boolean(busy)}
                        onClick={onSyncCurrent}
                      >
                        {busy === "sync_current" ? "同步中..." : "费用同步"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="向 HIS 核查当前患者增量费用/退费并执行全案重算（在院走事中监测，预出院走 1010 门禁）"
                        disabled={busy === "recheck"}
                        onClick={onRecheck}
                      >
                        <RefreshCw size={12} /> {busy === "recheck" ? "校验中..." : "费用校验"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
                        disabled={Boolean(busy)}
                        onClick={() => onPatientAction("inp_repeat")}
                      >
                        报指征
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => onCenterTabChange("selfbill")}>
                        <Printer size={12} /> 打印自费告知
                      </button>
                      <button type="button" className="btn btn-sm" onClick={onExportCsv}>
                        <Download size={12} /> 导出
                      </button>
                    </>
                  );
                })()}
              </div>

              <div style={{ display: "flex", gap: 12, fontSize: 12, flexWrap: "wrap" }} className="tabular">
                <span style={{ color: "var(--text-muted)" }}>
                  总费用 <strong style={{ color: "var(--text-main)" }}>¥{fmtMoney(wb.encounter.total_amount)}</strong>
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  待审违规 <strong style={{ color: "#dc2626" }}>¥{fmtMoney(summary?.unwritten_violation_amount)}</strong>
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  自费合计 <strong style={{ color: "#b45309" }}>¥{fmtMoney(budget?.self_pay_amount)}</strong>
                </span>
                <span style={{ color: "var(--text-muted)" }}>
                  待处置申诉 <strong style={{ color: "#1d4ed8" }}>{summary?.open_appeal_count ?? 0}</strong>
                </span>
              </div>
            </div>

            {clinicalVitals && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                  gap: 8,
                  paddingTop: 2
                }}
              >
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontSize: 11, color: "#64748B" }}>在院天数</span>
                  <b className="tabular" style={{ fontSize: 13 }}>{clinicalVitals.stay_days ?? "—"} 天</b>
                </div>
                <div
                  style={{
                    background: canPassGate ? "#ECFDF5" : staleBlockedState ? "#FFFBEB" : "#FEF2F2",
                    border: `1px solid ${canPassGate ? "#A7F3D0" : staleBlockedState ? "#FDE68A" : "#FECACA"}`,
                    borderRadius: 8,
                    padding: "6px 10px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "baseline",
                  }}
                >
                  <span style={{ fontSize: 11, color: canPassGate ? "#047857" : staleBlockedState ? "#B45309" : "#B91C1C" }}>
                    出院门禁
                  </span>
                  <b style={{ fontSize: 12.5, color: canPassGate ? "#059669" : staleBlockedState ? "#D97706" : "#DC2626" }}>
                    {canPassGate ? "正常放行" : staleBlockedState ? "待刷新状态" : "阻断待处置"}
                  </b>
                </div>
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                  <span style={{ fontSize: 11, color: "#64748B" }}>累计费用</span>
                  <b className="tabular" style={{ fontSize: 13 }}>¥{fmtMoney(clinicalVitals.total_amount)}</b>
                </div>
                <div
                  title="仅统计硬阻断/转自费等建议核减项金额；含警示在内的全部待审违规见上方「待审违规」"
                  style={{ background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "baseline" }}
                >
                  <span style={{ fontSize: 11, color: "#B45309" }}>待核减</span>
                  <b className="tabular" style={{ fontSize: 13, color: "#B45309" }}>¥{fmtMoney(clinicalVitals.pending_deduct)}</b>
                </div>
              </div>
            )}

            {/* Prominent Patient-Level 7-Category Approval Strip */}
            {(() => {
              const b = wb?.approval_badges;
              if (!b) return null;
              const pills: Array<{ key: string; label: string; color: string; bg: string; border: string; action?: () => void }> = [];
              if ((b.self_to_insur_pending ?? 0) > 0) pills.push({ key: "self_to_insur", label: `自费转医保待审 ×${b.self_to_insur_pending}`, color: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE" });
              if ((b.dept_review_pending ?? 0) > 0) pills.push({ key: "mid_appeal", label: `明细申诉·待科审 ×${b.dept_review_pending}`, color: "#0F766E", bg: "#F0FDFA", border: "#99F6E4" });
              if ((b.mid_appeal_pending ?? 0) > 0) pills.push({ key: "mid_appeal", label: `明细申诉·待终审 ×${b.mid_appeal_pending}`, color: "#2563EB", bg: "#EFF6FF", border: "#BFDBFE" });
              if ((b.fixed_appr_pending ?? 0) > 0) pills.push({ key: "fixed_appr", label: `固定费用免收待审 ×${b.fixed_appr_pending}`, color: "#EA580C", bg: "#FFF7ED", border: "#FED7AA" });
              if ((b.fixed_appr_approved ?? 0) > 0) pills.push({ key: "fixed_appr", label: `固定费用免收已核准 ×${b.fixed_appr_approved}`, color: "#9A3412", bg: "#FFEDD5", border: "#FDBA74" });
              if ((b.repeat_hosp_pending ?? 0) > 0) pills.push({ key: "repeat_hospitalization", label: `15天重复住院待审 ×${b.repeat_hosp_pending}`, color: "#DC2626", bg: "#FEF2F2", border: "#FECACA" });
              if ((b.repeat_hosp_approved ?? 0) > 0) pills.push({ key: "repeat_hospitalization", label: `重复住院已核准 ×${b.repeat_hosp_approved}`, color: "#991B1B", bg: "#FEE2E2", border: "#FCA5A5" });
              if ((b.special_item_pending ?? 0) > 0) pills.push({ key: "special_item_quota", label: `耗材/病种特批待审 ×${b.special_item_pending}`, color: "#92400E", bg: "#FEF3C7", border: "#FDE68A" });
              if ((b.drg_apply_pending ?? 0) > 0) pills.push({ key: "drg_apply", label: `DRG高倍率/特单待审 ×${b.drg_apply_pending}`, color: "#059669", bg: "#ECFDF5", border: "#A7F3D0" });
              if ((b.self_pay_unsigned ?? 0) > 0) pills.push({ key: "self_pay_notice", label: `自费告知未签 ×${b.self_pay_unsigned}`, color: "#B45309", bg: "#FFFBEB", border: "#FDE68A", action: () => onCenterTabChange("selfbill") });
              if (pills.length === 0) return null;
              return (
                <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, padding: "6px 10px", borderRadius: 8, background: "#F8FAFC", border: "1px dashed #CBD5E1" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "#475569", marginRight: 2 }}>本患者分类审批:</span>
                  {pills.map((pl) => (
                    <button
                      key={pl.label}
                      type="button"
                      onClick={() => (pl.action ? pl.action() : onOpenApprovalCategory?.(pl.key))}
                      style={{
                        border: `1px solid ${pl.border}`,
                        background: pl.bg,
                        color: pl.color,
                        borderRadius: 999,
                        padding: "2px 9px",
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {pl.label} →
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* Prominent 3-Core Category Color-Coded Switcher + Compact Secondary Sub-Tabs */}
            {(() => {
              const drgCount = (wb?.drg_applies || []).length;
              const drgPending = (wb?.drg_applies || []).filter((d) => d.status === "submitted").length;
              const spPending = (wb?.special_approvals || []).filter((s) => s.status === "pending").length;
              const showDrgTab = drgCount > 0 || Boolean(wb?.drg_preview?.overrun_flag) || centerTab === "drg_applies";
              const cards: Array<{
                key: string;
                label: string;
                badge: string | number;
                color: string;
                bg: string;
                bd: string;
                active: boolean;
                highlight: boolean;
                icon: React.ReactNode;
                onClick: () => void;
              }> = [
                {
                  key: "in_stay",
                  label: "在院/出院审签",
                  badge: summary?.workbench_open_count ?? summary?.unwritten_findings ?? summary?.total_findings ?? 0,
                  color: "#2563EB",
                  bg: "#EFF6FF",
                  bd: "#93C5FD",
                  active: centerTab === "summary" && !isPreOrderView,
                  highlight: (summary?.workbench_open_count ?? summary?.unwritten_findings ?? 0) > 0,
                  icon: <ClipboardCheck size={14} />,
                  onClick: () => {
                    onSceneModeChange("workbench");
                  },
                },
                {
                  key: "pre_order",
                  label: "事前开单拦截",
                  badge: preOrderBadge,
                  color: "#7C3AED",
                  bg: "#F5F3FF",
                  bd: "#C4B5FD",
                  active: centerTab === "summary" && isPreOrderView,
                  highlight: preOrderBadge > 0,
                  icon: <AlertCircle size={14} />,
                  onClick: () => {
                    onSceneModeChange("pre_order");
                  },
                },
                {
                  key: "selfbill",
                  label: "自费告知核验",
                  badge: spUnsignedCount > 0 ? `未签 ${spUnsignedCount}` : spTotalCount,
                  color: "#D97706",
                  bg: "#FFFBEB",
                  bd: "#FCD34D",
                  active: centerTab === "selfbill",
                  highlight: spUnsignedCount > 0,
                  icon: <FileText size={14} />,
                  onClick: () => onCenterTabChange("selfbill"),
                },
              ];
              return (
                <>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 8, paddingTop: 4 }}>
                    {cards.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        onClick={c.onClick}
                        style={{
                          border: c.active ? `2px solid ${c.color}` : `1px solid ${c.highlight ? c.bd : "#E2E8F0"}`,
                          borderTop: `3px solid ${c.active || c.highlight ? c.color : "#CBD5E1"}`,
                          background: c.active ? c.bg : c.highlight ? "#FFFFFF" : "#F8FAFC",
                          borderRadius: 10,
                          padding: "7px 11px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                          cursor: "pointer",
                          boxShadow: c.active ? `0 4px 12px -4px ${c.color}44` : "none",
                        }}
                      >
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 700, color: c.active || c.highlight ? c.color : "#475569", whiteSpace: "nowrap" }}>
                          {c.icon}
                          {c.label}
                        </span>
                        <span
                          className="tabular"
                          style={{
                            fontSize: 12,
                            fontWeight: 800,
                            padding: "1px 7px",
                            borderRadius: 999,
                            background: c.highlight ? c.color : "#E2E8F0",
                            color: c.highlight ? "#FFFFFF" : "#475569",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {c.badge}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Secondary Inspection Sub-Tabs */}
                  <div className="u-tabs" style={{ gap: 18, overflowX: "auto", whiteSpace: "nowrap", borderTop: "1px solid var(--border-soft)", paddingTop: 2 }}>
                    <button type="button" className={`u-tab ${centerTab === "summary" ? "active" : ""}`} onClick={() => onCenterTabChange("summary")}>
                      <Layers size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      审签疑点列表 ({isPreOrderView ? (preOrderTotalCount > 0 ? `${preOrderOpenCount}/${preOrderTotalCount}` : 0) : (summary?.workbench_open_count ?? summary?.total_findings ?? rows.length)})
                    </button>
                    <button type="button" className={`u-tab ${centerTab === "detail" ? "active" : ""}`} onClick={() => onCenterTabChange("detail")}>
                      <Receipt size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      明细审核 ({charges.length})
                    </button>
                    <button type="button" className={`u-tab ${centerTab === "budget" ? "active" : ""}`} onClick={() => onCenterTabChange("budget")}>
                      <Wallet size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      预算信息
                    </button>
                    <button type="button" className={`u-tab ${centerTab === "special_approvals" ? "active" : ""}`} onClick={() => onCenterTabChange("special_approvals")}>
                      <ShieldAlert size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      特批与免收
                      {spPending > 0
                        ? ` (待审 ${spPending})`
                        : activeSpecialCount > 0
                          ? ` (${activeSpecialCount})`
                          : ""}
                    </button>
                    {showDrgTab && (
                      <button type="button" className={`u-tab ${centerTab === "drg_applies" ? "active" : ""}`} onClick={() => onCenterTabChange("drg_applies")}>
                        <Activity size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                        DRG高倍率/特单
                        {drgPending > 0
                          ? ` (待审 ${drgPending})`
                          : drgCount > 0
                            ? ` (${drgCount})`
                            : wb?.drg_preview?.overrun_flag
                              ? " (超支)"
                              : ""}
                      </button>
                    )}
                    <button type="button" className={`u-tab ${centerTab === "logs" ? "active" : ""}`} onClick={() => onCenterTabChange("logs")}>
                      <History size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      审核日志 ({events.length})
                    </button>
                    <button type="button" className={`u-tab ${centerTab === "sync" ? "active" : ""}`} onClick={() => onCenterTabChange("sync")}>
                      <ListChecks size={13} style={{ verticalAlign: -2, marginRight: 4 }} />
                      同步任务
                    </button>
                  </div>
                </>
              );
            })()}
          </div>

          {centerTab === "special_approvals" && (
            <SpecialApprovalsInlinePanel
              wb={wb}
              isAuditor={role === "auditor"}
              onOpenNew={onOpenSpecialModal}
              onChanged={(msg) => onReloadWorkbench?.(msg)}
              onError={(msg) => onReloadWorkbench?.(msg)}
            />
          )}

          {centerTab === "drg_applies" && (
            <DrgAppliesInlinePanel
              wb={wb}
              isAuditor={role === "auditor"}
              onChanged={(msg) => onReloadWorkbench?.(msg)}
              onError={(msg) => onReloadWorkbench?.(msg)}
            />
          )}

          {/* TAB 1: 汇总审查 (Wide 3-Zone Rows, Zero Nested Fixed-Height Scrollbox) */}
          {centerTab === "summary" && (
            <>
              {((summary?.self_pay_notice_count ?? 0) > 0 || spUnsignedCount > 0) && (
                <div
                  style={{
                    padding: "9px 14px",
                    borderRadius: 10,
                    background: "#fffbeb",
                    border: "1px solid #fde68a",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    fontSize: 12.5,
                    color: "#92400e",
                  }}
                >
                  <span>
                    另有 <strong>{summary?.self_pay_notice_count || spTotalCount}</strong> 项「自费项目告知书」待核对
                    （已签 <strong style={{ color: "#059669" }}>{spSignedCount}</strong> / 未签{" "}
                    <strong style={{ color: spUnsignedCount > 0 ? "#dc2626" : "#475569" }}>{spUnsignedCount}</strong>），已默认折叠避免干扰主审。
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: "#fff", borderColor: "#fcd34d", color: "#b45309" }}
                      onClick={onToggleShowSelfPayInSummary}
                    >
                      {showSelfPayInSummary ? "收起自费告知" : "在当前列表展开"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => onCenterTabChange("selfbill")}
                    >
                      前往「自费告知」一键确认
                    </button>
                  </div>
                </div>
              )}

              <div className="card" style={{ padding: "8px 12px", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", justifyContent: "space-between" }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 2, borderRadius: 6 }}>
                    <button
                      type="button"
                      onClick={() => onSceneModeChange("workbench")}
                      style={{
                        border: 0,
                        borderRadius: 4,
                        padding: "3px 9px",
                        fontSize: 12,
                        background: !isPreOrderView ? "#fff" : "transparent",
                        color: !isPreOrderView ? "#1d4ed8" : "#475569",
                        fontWeight: !isPreOrderView ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      在院/出院审签
                    </button>
                    <button
                      type="button"
                      onClick={() => onSceneModeChange("pre_order")}
                      style={{
                        border: 0,
                        borderRadius: 4,
                        padding: "3px 9px",
                        fontSize: 12,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        background: isPreOrderView ? "#fff" : "transparent",
                        color: isPreOrderView ? "#6D28D9" : preOrderBadge > 0 ? "#7C3AED" : "#475569",
                        fontWeight: isPreOrderView || preOrderBadge > 0 ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      <span>事前开单拦截</span>
                      {preOrderBadge > 0 && (
                        <span
                          className="pill tabular"
                          style={{ fontSize: 10.5, padding: "0 5px", lineHeight: "16px", background: "#7C3AED", color: "#fff" }}
                        >
                          {preOrderBadge}
                        </span>
                      )}
                    </button>
                  </div>
                  {!isPreOrderView && (
                    <div style={{ display: "inline-flex", background: "#F8FAFC", border: "1px solid #E2E8F0", padding: 2, borderRadius: 6 }}>
                      {([
                        ["all", "全部分类"],
                        ["mid_appeal", "明细申诉"],
                        ["self_to_insur", "自费转医保"],
                      ] as const).map(([val, lbl]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setAppealKindFilter(val)}
                          style={{
                            border: 0,
                            borderRadius: 4,
                            padding: "2px 7px",
                            fontSize: 11.5,
                            background: appealKindFilter === val ? (val === "self_to_insur" ? "#7C3AED" : "#fff") : "transparent",
                            color: appealKindFilter === val ? (val === "self_to_insur" ? "#fff" : "#1D4ED8") : "#64748B",
                            fontWeight: appealKindFilter === val ? 700 : 500,
                            cursor: "pointer",
                          }}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                  )}
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
                    <input type="checkbox" checked={allChecked} onChange={onToggleCheckAll} style={{ accentColor: isPreOrderView ? "#7c3aed" : "#2563eb" }} />
                    全选本页
                  </label>
                  <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 2, borderRadius: 6 }}>
                    <button
                      type="button"
                      onClick={() => onGroupedChange(true)}
                      style={{
                        border: 0,
                        borderRadius: 4,
                        padding: "3px 8px",
                        fontSize: 12,
                        background: grouped ? "#fff" : "transparent",
                        color: grouped ? "#1d4ed8" : "#475569",
                        fontWeight: grouped ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      按项目聚合
                    </button>
                    <button
                      type="button"
                      onClick={() => onGroupedChange(false)}
                      style={{
                        border: 0,
                        borderRadius: 4,
                        padding: "3px 8px",
                        fontSize: 12,
                        background: !grouped ? "#fff" : "transparent",
                        color: !grouped ? "#1d4ed8" : "#475569",
                        fontWeight: !grouped ? 700 : 500,
                        cursor: "pointer",
                      }}
                    >
                      逐条明细
                    </button>
                  </div>
                  <select
                    className="select"
                    value={sevFilter}
                    onChange={(e) => onSevFilterChange(e.target.value)}
                    style={{ fontSize: 12, padding: "4px 8px", width: "auto", minWidth: 104 }}
                  >
                    <option value="">全部级别</option>
                    <option value="block">硬拦截</option>
                    <option value="self_pay">建议转自费</option>
                    <option value="warn">警示</option>
                    <option value="info">告知</option>
                  </select>
                  <select
                    className="select"
                    value={woFilter}
                    onChange={(e) => onWoFilterChange(e.target.value as "all" | "open" | "done")}
                    style={{ fontSize: 12, padding: "4px 8px", width: "auto", minWidth: 104 }}
                  >
                    <option value="open">仅未核销</option>
                    <option value="all">全部状态</option>
                    <option value="done">仅已核销</option>
                  </select>
                </div>
                <input
                  className="input"
                  placeholder="搜项目 / 编码 / 规则说明..."
                  value={findingKw}
                  onChange={(e) => onFindingKwChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onFindingSearchSubmit();
                  }}
                  style={{ fontSize: 12, padding: "4px 10px", width: 200 }}
                />
              </div>

              {isPreOrderView && (
                <div
                  style={{
                    padding: "9px 14px",
                    borderRadius: 10,
                    background: "#eff6ff",
                    border: "1px solid #bfdbfe",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    fontSize: 12.5,
                    color: "#1e40af",
                  }}
                >
                  <span>
                    当前查看该患者「事前开单实时拦截」记录（<strong>出院预审前须全部处理完毕</strong>）；支持<strong>从 HIS 抓取最新数据重新校验</strong>或<strong>登记通过</strong>（可标记为转自费）。
                  </span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {checkedKeys.length > 0 && onPreOrderReverifyBatch && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        style={{ background: "#2563eb", borderColor: "#2563eb" }}
                        disabled={Boolean(busy) || (selectedPreOrderReverifyCount ?? selectedFindingIdsCount) === 0}
                        title={
                          (selectedPreOrderReverifyCount ?? selectedFindingIdsCount) === 0
                            ? "所选记录均已通过弹窗转自费/人工登记闭环，无需重复 HIS 重验"
                            : "仅从 HIS 实时抓取最新数据批量重验所选记录（自动跳过受保护闭环子项）"
                        }
                        onClick={onPreOrderReverifyBatch}
                      >
                        <RefreshCw size={12} />{" "}
                        {busy === "po_reverify_batch"
                          ? "批量重验中..."
                          : `批量重验（已选 ${checkedKeys.length} 组）`}
                      </button>
                    )}
                    {onPreOrderReverifyAll && ((summary?.pre_order_open_count ?? 0) > 0 || rows.length > 0 || totalFiltered > 0) && (
                      (summary?.pre_order_open_count ?? 0) > 0 ? (
                        <>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={Boolean(busy)}
                            title="从 HIS 抓取最新数据批量重验全部待处理记录"
                            onClick={() => onPreOrderReverifyAll(false)}
                          >
                            <RefreshCw size={12} />{" "}
                            {busy === "po_reverify_all"
                              ? "HIS重验中..."
                              : `批量重验待处理（${summary?.pre_order_open_count ?? 0}）`}
                          </button>
                          {(totalFiltered > (summary?.pre_order_open_count ?? 0) || rows.some((r) => r.is_written_off)) && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ background: "#fff", borderColor: "#93c5fd", color: "#1d4ed8" }}
                              disabled={Boolean(busy)}
                              title="从 HIS 实时抓取最新数据批量复核本患者全部可重验记录（自动保留弹窗转自费/人工闭环记录）"
                              onClick={() => onPreOrderReverifyAll(true)}
                            >
                              {busy === "po_reverify_all_passed" ? "重验中..." : "重验全部（含已通过）"}
                            </button>
                          )}
                        </>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={Boolean(busy)}
                          title="从 HIS 实时抓取最新数据批量复核本患者全部可重验记录（自动保留弹窗转自费/人工闭环记录）"
                          onClick={() => onPreOrderReverifyAll(true)}
                        >
                          <RefreshCw size={12} />{" "}
                          {busy === "po_reverify_all_passed" ? "批量重验中..." : "批量重验全部"}
                        </button>
                      )
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ background: "#fff", borderColor: "#93c5fd", color: "#1d4ed8" }}
                      onClick={() => onSceneModeChange("workbench")}
                    >
                      返回在院/出院审签
                    </button>
                  </div>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {(isSceneTransitioning || (wbLoading && rows.length === 0)) && (
                  <div
                    className="card"
                    style={{
                      padding: "36px 20px",
                      textAlign: "center",
                      color: "var(--text-muted)",
                      fontSize: 13,
                    }}
                  >
                    {isPreOrderView ? "正在加载事前开单拦截记录..." : "正在加载审签疑点..."}
                  </div>
                )}
                {!isSceneTransitioning && rows.map((f) => {
                  const k = keyOf(f);
                  const isChecked = checkedKeys.includes(k);
                  const isDrawerOpenHere = activeDrawerFindingId === (f.latest_finding_id || f.id);
                  const isSelfPayNoticeRow =
                    !f.is_written_off &&
                    (String((f.eval_trace as Record<string, unknown> | undefined)?.result ?? "") === "8" ||
                      String(f.rule_memo || "").includes("自费项目告知书"));
                  const apStatus = f.appeal?.status;
                  const isApplyInsur =
                    (f.appeal?.appeal_kind === "self_to_insur") ||
                    (apStatus === "appealing" && (f.appeal?.doctor_reason || "").includes("[自费转医保申请]"));
                  const isDeptPending = apStatus === "appealing" && !isApplyInsur;
                  const isInsurPending = apStatus === "dept_approved" && !isApplyInsur;
                  const barColor = f.is_written_off
                    ? "#059669"
                    : isApplyInsur
                      ? "#7C3AED"
                      : isDeptPending
                        ? "#0F766E"
                        : isInsurPending
                          ? "#2563EB"
                          : isSelfPayNoticeRow
                            ? "#D97706"
                            : isBlockingSeverity(f.severity)
                              ? "#DC2626"
                              : f.severity === "self_pay"
                                ? "#7C3AED"
                                : "#D97706";
                  const writeoffReasonLabel =
                    (f.handle_method && f.handle_method_label)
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
                    ? { label: writeoffReasonLabel, cls: "pill-green" }
                    : isApplyInsur
                      ? { label: "自费转医保·待审", cls: "pill-purple" }
                      : isDeptPending
                        ? { label: "明细申诉·待科审", cls: "pill-blue" }
                        : isInsurPending
                          ? { label: "明细申诉·待终审", cls: "pill-blue" }
                          : isSelfPayNoticeRow
                            ? { label: "自费告知", cls: "pill-amber" }
                            : f.rule_track === "ai_assisted"
                              ? { label: "AI辅助线索", cls: "pill-purple" }
                              : SEVERITY_META[f.severity] || { label: f.severity || "警示", cls: "pill-amber" };
                  const hitCnt = f.hit_count || 1;
                  const isIfaceFinding = !isPreOrderView && isIfaceGateFinding(f);
                  const ifaceModel = isIfaceFinding ? buildWorkbenchIfaceModel(f, wb?.encounter) : null;
                  const isIfaceTraceExpanded = isIfaceFinding && expandedIfaceTraceKeys.has(k);
                  const traceInfo = summarizeEvalTrace(
                    f.eval_trace,
                    f.rule_memo,
                    f.is_written_off,
                    f.interception_reason
                  );
                  const amtBasis = summarizeViolationAmountBasis(f, charges);
                  const effectiveTone =
                    ifaceModel && ifaceModel.allItems.length > 0
                      ? f.is_written_off
                        ? "ok"
                        : ifaceModel.blockCount > 0 || isBlockingSeverity(f.severity)
                          ? "fail"
                          : "warn"
                      : traceInfo.tone;
                  const stripBg =
                    effectiveTone === "fail" ? "#fef2f2" : effectiveTone === "ok" ? "#ecfdf5" : "#fffbeb";
                  const stripBorder =
                    effectiveTone === "fail" ? "#fecaca" : effectiveTone === "ok" ? "#a7f3d0" : "#fde68a";
                  const stripColor =
                    effectiveTone === "fail" ? "#991b1b" : effectiveTone === "ok" ? "#047857" : "#92400e";
                  const ifaceCode = String(f.item_code || "").trim();
                  const displayTitle = isIfaceFinding
                    ? getIfaceGateTitle(f)
                    : f.item_name || f.item_code || "医嘱项目";
                  const ifaceDividerColor =
                    effectiveTone === "fail"
                      ? "rgba(220, 38, 38, 0.12)"
                      : effectiveTone === "ok"
                        ? "rgba(5, 150, 105, 0.15)"
                        : "rgba(217, 119, 6, 0.15)";

                  return (
                    <div
                      key={k}
                      className="card"
                      style={{
                        position: "relative",
                        overflow: "hidden",
                        padding: "11px 14px 11px 16px",
                        border: isDrawerOpenHere ? "1.5px solid #2563eb" : "1px solid var(--border)",
                        background: isDrawerOpenHere ? "#f8fbff" : "#fff",
                      }}
                    >
                      <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3.5, background: barColor }} />
                      {isPreOrderView &&
                        f.pre_order_confirm?.confirmed &&
                        !f.pre_order_confirm?.cancelled &&
                        f.handle_method !== "his_reverify_pass" &&
                        String((f.eval_trace as Record<string, unknown> | undefined)?.reverify_clear_reason ?? "") !== "order_removed_in_his" && (
                        <div
                          style={{
                            marginBottom: 6,
                            padding: "4px 9px",
                            borderRadius: 6,
                            background: f.pre_order_confirm.self_pay ? "#F5F3FF" : "#FFFBEB",
                            border: `1px solid ${f.pre_order_confirm.self_pay ? "#C4B5FD" : "#FCD34D"}`,
                            fontSize: 11.5,
                            color: f.pre_order_confirm.self_pay ? "#5B21B6" : "#92400E",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            flexWrap: "wrap",
                          }}
                        >
                          <span>
                            <strong>{f.pre_order_confirm.self_pay ? "弹窗已确认 · 转自费" : "弹窗已确认 · 强制执行"}</strong>
                            {(f.pre_order_confirm.actor_name || f.pre_order_confirm.confirmed_at) && (
                              <>
                                {"（"}
                                {[
                                  f.pre_order_confirm.actor_name,
                                  f.pre_order_confirm.confirmed_at
                                    ? formatLocalDateTime(f.pre_order_confirm.confirmed_at, { empty: "" })
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                                {"）"}
                              </>
                            )}
                            {f.pre_order_confirm.busi_no && (
                              <span className="tabular" style={{ marginLeft: 6, opacity: 0.85, fontFamily: "monospace" }}>
                                {f.pre_order_confirm.busi_no}
                              </span>
                            )}
                          </span>
                          {f.pre_order_confirm.self_pay && (
                            <button
                              type="button"
                              onClick={() => onCenterTabChange("selfbill")}
                              style={{
                                border: "1px solid #C4B5FD",
                                background: "#FFFFFF",
                                color: "#6D28D9",
                                borderRadius: 999,
                                padding: "1px 8px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              查看自费告知
                            </button>
                          )}
                        </div>
                      )}
                      {f.pre_order_reason && !f.is_written_off && (
                        <div style={{ marginBottom: 6, padding: "3px 8px", borderRadius: 6, background: "#EEF2FF", border: "1px solid #C7D2FE", fontSize: 11.5, color: "#3730A3", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <span><strong>事前弹窗已说明：</strong>{f.pre_order_reason}</span>
                        </div>
                      )}
                      {isPreOrderView && (() => {
                        const etObj = f.eval_trace && typeof f.eval_trace === "object" ? (f.eval_trace as Record<string, unknown>) : null;
                        const mpObj = etObj?.manual_pass && typeof etObj.manual_pass === "object"
                          ? (etObj.manual_pass as Record<string, unknown>)
                          : null;
                        const lastVerifiedAt = typeof etObj?.last_verified_at === "string" ? etObj.last_verified_at : null;
                        const verifyRes = typeof etObj?.verify_result === "string" ? etObj.verify_result : null;
                        const hisLiveFlag = typeof etObj?.his_live === "boolean" ? etObj.his_live : null;
                        if (
                          mpObj &&
                          f.is_written_off &&
                          (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay")
                        ) {
                          const isSelfPayReg = f.writeoff_reason === "pre_order_manual_self_pay";
                          return (
                            <div
                              style={{
                                marginBottom: 6,
                                padding: "4px 9px",
                                borderRadius: 6,
                                background: isSelfPayReg ? "#FFFBEB" : "#ECFDF5",
                                border: `1px solid ${isSelfPayReg ? "#FCD34D" : "#A7F3D0"}`,
                                fontSize: 11.5,
                                color: isSelfPayReg ? "#92400E" : "#065F46",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                                flexWrap: "wrap",
                              }}
                            >
                              <span>
                                <strong>{isSelfPayReg ? "登记通过（转自费）" : "登记通过"}</strong>
                                {mpObj.actor_name ? `（${String(mpObj.actor_name)}${mpObj.passed_at ? ` · ${formatLocalDateTime(String(mpObj.passed_at), { empty: "" })}` : ""}）` : ""}
                                {mpObj.reason ? `：${String(mpObj.reason)}` : ""}
                              </span>
                              {isSelfPayReg ? (
                                <button
                                  type="button"
                                  onClick={() => onCenterTabChange("selfbill")}
                                  style={{
                                    border: "1px solid #FCD34D",
                                    background: "#FFFFFF",
                                    color: "#B45309",
                                    borderRadius: 999,
                                    padding: "1px 8px",
                                    fontSize: 10.5,
                                    fontWeight: 700,
                                    cursor: "pointer",
                                  }}
                                >
                                  查看自费告知
                                </button>
                              ) : mpObj.reverted_from_self_pay === true ? (
                                <span className="pill pill-blue" style={{ fontSize: 10 }}>已由自费转回医保</span>
                              ) : Boolean(mpObj.grant_clearance) ? (
                                <span className="pill pill-green" style={{ fontSize: 10 }}>已授放行凭证</span>
                              ) : null}
                            </div>
                          );
                        }
                        if (lastVerifiedAt) {
                          const ok = verifyRes === "passed";
                          return (
                            <div style={{ marginBottom: 6, padding: "4px 9px", borderRadius: 6, background: ok ? "#ECFDF5" : "#FEF2F2", border: `1px solid ${ok ? "#A7F3D0" : "#FECACA"}`, fontSize: 11.5, color: ok ? "#065F46" : "#991B1B", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                              <span>
                                <strong>{ok ? "HIS 重验通过" : "HIS 重验仍命中规则"}</strong>
                                {`（${formatLocalDateTime(lastVerifiedAt, { empty: "" })}${hisLiveFlag === false ? " · 本地降级核验" : hisLiveFlag === true ? " · HIS实时抓取" : ""}）`}
                              </span>
                            </div>
                          );
                        }
                        return null;
                      })()}
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: isIfaceFinding
                            ? "minmax(230px, 310px) minmax(360px, 1fr) auto"
                            : "minmax(250px, 390px) minmax(280px, 1fr) auto",
                          gap: 12,
                          alignItems: "center",
                        }}
                      >
                        {/* Zone 1: Item & Rule */}
                        <div style={{ display: "flex", alignItems: "flex-start", gap: 9, minWidth: 0 }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => onToggleCheck(k)}
                            style={{ width: 15, height: 15, marginTop: 3, accentColor: isPreOrderView ? "#7c3aed" : "#2563eb", flexShrink: 0 }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <strong style={{ fontSize: 13.5 }}>{displayTitle}</strong>
                              {isIfaceFinding && ifaceCode && (
                                <span
                                  style={{
                                    fontSize: 10.5,
                                    fontFamily: "ui-monospace, Consolas, monospace",
                                    background: "#F1F5F9",
                                    color: "#64748B",
                                    padding: "1px 6px",
                                    borderRadius: 4,
                                    border: "1px solid #E2E8F0",
                                  }}
                                >
                                  {ifaceCode}
                                </span>
                              )}
                              {isIfaceFinding && ifaceModel && ifaceModel.blockCount > 0 && !f.is_written_off && (
                                <span className="pill pill-red tabular" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                                  阻断 {ifaceModel.blockCount} 项
                                </span>
                              )}
                              {hitCnt > 1 && (
                                grouped && isPreOrderView && f.sub_findings && f.sub_findings.length > 0 ? (
                                  <button
                                    type="button"
                                    className="pill pill-blue tabular"
                                    style={{
                                      fontSize: 11,
                                      padding: "1px 6px",
                                      border: "1px solid #93C5FD",
                                      cursor: "pointer",
                                    }}
                                    title={expandedPreOrderGroupKeys.has(k) ? "收起明细" : "展开查看每一笔拦截明细"}
                                    onClick={() => togglePreOrderGroupExpand(k)}
                                  >
                                    ×{hitCnt} 笔 {expandedPreOrderGroupKeys.has(k) ? "▲" : "▼"}
                                  </button>
                                ) : (
                                  <span className="pill pill-blue tabular" style={{ fontSize: 11, padding: "1px 6px" }}>
                                    ×{hitCnt} 笔
                                  </span>
                                )
                              )}
                              {isPreOrderView &&
                              f.disposition_summary &&
                              f.disposition_summary.length > 1 ? (
                                f.disposition_summary.map((ds) => {
                                  const dsCls =
                                    ds.code === "open"
                                      ? "pill-amber"
                                      : ds.code === "his_reverify_pass" || ds.code === "manual_pass" || ds.code === "self_pay_to_insur" || ds.code === "special_approval"
                                        ? "pill-green"
                                        : ds.code === "his_popup_cancelled"
                                          ? "pill-blue"
                                          : "pill-purple";
                                  return (
                                    <span key={ds.code} className={`pill ${dsCls} tabular`} style={{ fontSize: 10.5 }}>
                                      {ds.label} ×{ds.count}
                                    </span>
                                  );
                                })
                              ) : (
                                <span className={`pill ${meta.cls}`} style={{ fontSize: 11 }}>
                                  {meta.label}
                                </span>
                              )}
                              {apStatus && (
                                <span className={`pill ${isApplyInsur ? "pill-blue" : "pill-amber"}`} style={{ fontSize: 11 }}>
                                  {isApplyInsur ? "转医保待审" : APPEAL_STATUS_LABEL[apStatus] || apStatus}
                                </span>
                              )}
                            </div>
                            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3, lineHeight: 1.4 }}>
                              {f.rule_code ? `[${f.rule_code}] ` : ""}
                              {f.rule_name || f.rule_memo || "规则命中"}
                            </div>
                            {isPreOrderView && (f.created_at || f.busi_no) && (
                              <div className="tabular" style={{ fontSize: 11.5, color: "#64748B", marginTop: 3, display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                                {f.created_at && (
                                  <span>最新拦截：{formatLocalDateTime(f.created_at, { empty: "-" })}</span>
                                )}
                                {f.busi_no && (
                                  <span style={{ fontFamily: "monospace", color: "#475569" }}>流水：{f.busi_no}</span>
                                )}
                              </div>
                            )}
                            {f.appeal?.doctor_reason && (
                              <div style={{ fontSize: 12, color: "#6d28d9", marginTop: 2 }}>
                                申诉：{f.appeal.doctor_reason}
                              </div>
                            )}
                            {f.appeal?.auditor_comment && (
                              <div style={{ fontSize: 12, color: "#0f766e", marginTop: 2 }}>
                                批注：{f.appeal.auditor_comment}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Zone 2: Human-Readable Evidence Summary Strip */}
                        {isIfaceFinding && ifaceModel && ifaceModel.allItems.length > 0 ? (
                          <div
                            style={{
                              textAlign: "left",
                              padding: "8px 11px",
                              borderRadius: 8,
                              border: `1px solid ${stripBorder}`,
                              background: stripBg,
                              color: stripColor,
                              fontSize: 12,
                              lineHeight: 1.45,
                              width: "100%",
                            }}
                          >
                            <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
                              {ifaceModel.allItems.map((gi, idx) => (
                                <div
                                  key={gi.id}
                                  style={{
                                    display: "grid",
                                    gridTemplateColumns: "134px minmax(0, 1fr)",
                                    gap: "6px 10px",
                                    alignItems: "center",
                                    padding: idx === 0 ? "0 0 5px" : "5px 0",
                                    borderTop: idx > 0 ? `1px solid ${ifaceDividerColor}` : "none",
                                  }}
                                >
                                  <span
                                    title={gi.name}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 6,
                                      minWidth: 0,
                                      fontSize: 11.5,
                                      fontWeight: 700,
                                      color: gi.severity === "block" ? "#991B1B" : "#92400E",
                                      whiteSpace: "nowrap",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: 6,
                                        height: 6,
                                        borderRadius: "50%",
                                        background: gi.severity === "block" ? "#DC2626" : "#D97706",
                                        flexShrink: 0,
                                      }}
                                    />
                                    <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                                      {gi.name}
                                    </span>
                                  </span>
                                  {gi.ranges.length > 0 ? (
                                    <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                                      {gi.ranges.map((r, rIdx) => {
                                        const isAmber = r.tone === "amber";
                                        return (
                                          <span
                                            key={`${gi.id}-r-${rIdx}`}
                                            style={{
                                              display: "inline-flex",
                                              alignItems: "center",
                                              gap: 4,
                                              padding: "1px 7px",
                                              borderRadius: 5,
                                              fontSize: 11.5,
                                              background: isAmber ? "#FFFBEB" : "#FFFFFF",
                                              border: `1px solid ${isAmber ? "#FDE68A" : "#FECACA"}`,
                                              color: isAmber ? "#92400E" : "#991B1B",
                                              whiteSpace: "nowrap",
                                            }}
                                          >
                                            <strong>{r.label}</strong>
                                            <span className="tabular">
                                              {r.start === r.end ? r.start : `${r.start}~${r.end}`}
                                            </span>
                                            <span>
                                              （共{r.count}
                                              {r.unit}）
                                            </span>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  ) : (
                                    <span style={{ color: "#334155", fontSize: 12 }}>{gi.summary}</span>
                                  )}
                                </div>
                              ))}
                              <div
                                style={{
                                  marginTop: 5,
                                  paddingTop: 5,
                                  borderTop: "1px dashed rgba(148, 163, 184, 0.35)",
                                  fontSize: 11,
                                  color: ifaceModel.passedItems.length > 0 ? "#047857" : "#64748B",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                <span>
                                  {ifaceModel.passedItems.length > 0
                                    ? `✓ 其余 ${ifaceModel.passedItems.length} 项校验已通过`
                                    : `共 ${ifaceModel.allItems.length} 项门禁校验异常`}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => toggleIfaceTraceExpand(k)}
                                  aria-expanded={isIfaceTraceExpanded}
                                  style={{
                                    border: 0,
                                    background: "transparent",
                                    padding: "1px 4px",
                                    color: "#2563EB",
                                    fontSize: 11.5,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 3,
                                  }}
                                >
                                  {isIfaceTraceExpanded ? "收起完整判定轨迹 ▲" : "展开完整判定轨迹 ▾"}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(f, "rule")}
                            style={{
                              textAlign: "left",
                              padding: "8px 11px",
                              borderRadius: 8,
                              border: `1px solid ${stripBorder}`,
                              background: stripBg,
                              color: stripColor,
                              fontSize: 12,
                              lineHeight: 1.45,
                              cursor: "pointer",
                              width: "100%",
                            }}
                          >
                            {traceInfo.summaryText}
                          </button>
                        )}

                        {/* Zone 3: Amount & Single-Click Actions */}
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          {isIfaceFinding ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onOpenDrawer(f, "rule")}
                              style={{
                                color: isDrawerOpenHere ? "#FFFFFF" : "#1D4ED8",
                                borderColor: isDrawerOpenHere ? "#2563EB" : "#BFDBFE",
                                background: isDrawerOpenHere ? "#2563EB" : "#EFF6FF",
                                fontWeight: 600,
                                whiteSpace: "nowrap",
                              }}
                            >
                              门禁明细 ›
                            </button>
                          ) : (
                          <button
                            type="button"
                            onClick={() => onOpenDrawer(f, "insur")}
                            title={amtBasis.detailText || "点击查看费用与拦截明细"}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "flex-end",
                              marginRight: 4,
                              padding: "4px 8px",
                              borderRadius: 6,
                              border: "1px dashed #CBD5E1",
                              background: "#F8FAFC",
                              cursor: "pointer",
                              textAlign: "right",
                            }}
                          >
                            <strong
                              className="tabular"
                              style={{
                                fontSize: 14,
                                color: f.is_written_off
                                  ? "var(--text-muted)"
                                  : isBlockingSeverity(f.severity)
                                    ? "#dc2626"
                                    : "var(--text-main)",
                                textDecoration: f.is_written_off ? "line-through" : "none",
                                lineHeight: 1.2,
                              }}
                            >
                              ¥{fmtMoney(f.violation_amount)}
                            </strong>
                            <span
                              className="tabular"
                              style={{ fontSize: 10.5, color: "#64748B", lineHeight: 1.25, whiteSpace: "nowrap" }}
                            >
                              {amtBasis.shortLabel ? (
                                <>
                                  {amtBasis.shortLabel} · <span style={{ color: "#2563EB", fontWeight: 600 }}>明细 ›</span>
                                </>
                              ) : (
                                <span style={{ color: "#2563EB", fontWeight: 600 }}>查看明细 ›</span>
                              )}
                            </span>
                          </button>
                          )}
                          {isPreOrderView && f.audit_run_id && onOpenPreOrderRunDetail && (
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
                          {isPreOrderView && onPreOrderReverifyFinding && (() => {
                            const PROTECTED_PO = new Set([
                              "his_popup_self_pay",
                              "his_popup_cancelled",
                              "manual_pass",
                              "manual_self_pay",
                              "self_pay_to_insur",
                              "special_approval",
                              "insur_approved",
                              "doctor_self_pay",
                            ]);
                            const allProtectedClosed =
                              f.is_written_off &&
                              (!f.open_finding_ids || f.open_finding_ids.length === 0) &&
                              Array.isArray(f.sub_findings) &&
                              f.sub_findings.length > 0 &&
                              f.sub_findings.every(
                                (sf) =>
                                  sf.is_written_off &&
                                  Boolean(sf.handle_method) &&
                                  PROTECTED_PO.has(String(sf.handle_method))
                              );
                            return (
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
                                onClick={() => onPreOrderReverifyFinding(f)}
                              >
                                {busy === `po_reverify:${k}` ? "重验中..." : f.is_written_off ? "再次重验" : "HIS重验"}
                              </button>
                            );
                          })()}
                          {isPreOrderView && !f.is_written_off && role === "auditor" && onPreOrderManualPassFinding && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                              title="登记通过该事前拦截记录（可标记为转自费）"
                              disabled={Boolean(busy)}
                              onClick={() => onPreOrderManualPassFinding(f)}
                            >
                              登记通过
                            </button>
                          )}
                          {isPreOrderView &&
                            f.is_written_off &&
                            (f.writeoff_reason === "pre_order_manual_pass" || f.writeoff_reason === "pre_order_manual_self_pay") &&
                            role === "auditor" &&
                            onPreOrderRevokePassFinding && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={Boolean(busy)}
                              onClick={() => onPreOrderRevokePassFinding(f)}
                            >
                              <RotateCcw size={12} /> 撤消通过
                            </button>
                          )}
                          {!isPreOrderView && !f.is_written_off && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              title="实时核实该项 HIS 退费销账/医保上传状态并仅重审当前项目"
                              disabled={Boolean(busy)}
                              onClick={() => onVerifyFinding(f)}
                            >
                              {busy === `verify:${k}` ? "校验中..." : "校验"}
                            </button>
                          )}
                          {!isPreOrderView && !f.is_written_off && role === "auditor" && (
                            <>
                              {isApplyInsur ? (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                                  disabled={Boolean(busy)}
                                  onClick={() => onSingleAction(f, "to_insur")}
                                >
                                  转医保
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                                  disabled={Boolean(busy)}
                                  onClick={() => onSingleAction(f, "approve")}
                                >
                                  通过
                                </button>
                              )}
                              {!isIfaceFinding && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
                                  disabled={Boolean(busy)}
                                  onClick={() => onSingleAction(f, "self_pay")}
                                >
                                  转自费
                                </button>
                              )}
                              {(apStatus === "appealing" || apStatus === "dept_approved") && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
                                  disabled={Boolean(busy)}
                                  onClick={() => onSingleAction(f, "reject")}
                                >
                                  驳回
                                </button>
                              )}
                            </>
                          )}
                          {!isPreOrderView && !f.is_written_off && role === "doctor" && !isIfaceFinding && (
                            <>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
                                disabled={Boolean(busy)}
                                onClick={() => onSingleAction(f, "self_pay")}
                              >
                                转自费
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                                disabled={Boolean(busy)}
                                onClick={() => onSingleAction(f, f.is_self_pay ? "apply_insur" : "appeal")}
                              >
                                {f.is_self_pay ? "自费转医保" : "报指征申诉"}
                              </button>
                            </>
                          )}
                          {!isPreOrderView && !f.is_written_off && canDeptReview && apStatus === "appealing" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
                              disabled={Boolean(busy)}
                              onClick={() => onSingleAction(f, "dept_approve")}
                            >
                              科审初核
                            </button>
                          )}
                          {!isPreOrderView && f.is_written_off && apStatus === "doctor_self_pay" && role === "auditor" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                              disabled={Boolean(busy)}
                              onClick={() => onSingleAction(f, "to_insur")}
                            >
                              重新转医保
                            </button>
                          )}
                          {!isPreOrderView && f.is_written_off && apStatus === "doctor_self_pay" && role === "doctor" && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                              disabled={Boolean(busy)}
                              onClick={() => onSingleAction(f, "apply_insur")}
                            >
                              申请转医保
                            </button>
                          )}
                          {!isPreOrderView && (f.is_written_off || apStatus === "rejected" || apStatus === "appealing" || apStatus === "dept_approved") && (
                            <button type="button" className="btn btn-sm" disabled={Boolean(busy)} onClick={() => onSingleAction(f, "revoke")}>
                              <RotateCcw size={12} /> 撤消
                            </button>
                          )}
                        </div>
                      </div>
                      {isIfaceFinding && ifaceModel && isIfaceTraceExpanded && (
                        <div
                          style={{
                            marginTop: 10,
                            paddingTop: 10,
                            borderTop: "1px dashed #CBD5E1",
                            display: "flex",
                            flexDirection: "column",
                            gap: 10,
                          }}
                        >
                          {ifaceModel.groups.map((grp) => (
                            <div
                              key={grp.id}
                              style={{
                                border: "1px solid #E2E8F0",
                                borderRadius: 9,
                                overflow: "hidden",
                                background: "#FFFFFF",
                              }}
                            >
                              <div
                                style={{
                                  padding: "7px 11px",
                                  background: "#F8FAFC",
                                  borderBottom: "1px solid #E2E8F0",
                                  display: "flex",
                                  justifyContent: "space-between",
                                  alignItems: "center",
                                  gap: 8,
                                  flexWrap: "wrap",
                                }}
                              >
                                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                  <strong style={{ fontSize: 12.5, color: "#0F172A" }}>{grp.title}</strong>
                                  <span
                                    className={`pill ${grp.severity === "block" ? "pill-red" : "pill-amber"} tabular`}
                                    style={{ fontSize: 10.5, padding: "1px 6px" }}
                                  >
                                    {grp.items.length} 项
                                  </span>
                                </div>
                                <span
                                  style={{
                                    fontSize: 11,
                                    color: grp.actionKind === "workbench" ? "#1D4ED8" : "#B45309",
                                    background: grp.actionKind === "workbench" ? "#EFF6FF" : "#FFFBEB",
                                    border: `1px solid ${grp.actionKind === "workbench" ? "#BFDBFE" : "#FDE68A"}`,
                                    padding: "1px 8px",
                                    borderRadius: 999,
                                    fontWeight: 600,
                                  }}
                                >
                                  {grp.actionLabel}
                                </span>
                              </div>
                              <div style={{ display: "flex", flexDirection: "column" }}>
                                {grp.items.map((gi, giIdx) => {
                                  const isBlkItem = gi.severity === "block";
                                  return (
                                    <div
                                      key={gi.id}
                                      style={{
                                        padding: "9px 11px",
                                        borderTop: giIdx > 0 ? "1px solid #F1F5F9" : "none",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 6,
                                        fontSize: 12,
                                      }}
                                    >
                                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                        <span
                                          className={`pill ${isBlkItem ? "pill-red" : "pill-amber"}`}
                                          style={{ fontSize: 10.5, padding: "1px 6px" }}
                                        >
                                          {isBlkItem ? "阻断" : "警示"}
                                        </span>
                                        <strong style={{ color: "#0F172A", fontSize: 12.5 }}>{gi.name}</strong>
                                        {gi.ranges.length === 0 && (
                                          <span style={{ color: "#334155" }}>{gi.summary}</span>
                                        )}
                                      </div>
                                      {gi.ranges.length > 0 && (
                                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                            {gi.ranges.map((r, rIdx) => {
                                              const dKey = `${k}-${gi.id}-${rIdx}`;
                                              const isMulti = r.dates.length > 3;
                                              const isDateOpen = Boolean(expandedIfaceDateKeys[dKey]);
                                              const isAmber = r.tone === "amber";
                                              return (
                                                <span
                                                  key={dKey}
                                                  style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: 5,
                                                    padding: "2px 8px",
                                                    borderRadius: 6,
                                                    fontSize: 11.5,
                                                    background: isAmber ? "#FFFBEB" : "#FEF2F2",
                                                    border: `1px solid ${isAmber ? "#FDE68A" : "#FECACA"}`,
                                                    color: isAmber ? "#92400E" : "#991B1B",
                                                  }}
                                                >
                                                  <strong>{r.label}</strong>
                                                  <span className="tabular">
                                                    {r.start === r.end ? r.start : `${r.start} ~ ${r.end}`}
                                                  </span>
                                                  <span>
                                                    共 {r.count}
                                                    {r.unit}
                                                  </span>
                                                  {isMulti && (
                                                    <button
                                                      type="button"
                                                      onClick={() =>
                                                        setExpandedIfaceDateKeys((prev) => ({
                                                          ...prev,
                                                          [dKey]: !prev[dKey],
                                                        }))
                                                      }
                                                      style={{
                                                        border: 0,
                                                        background: "transparent",
                                                        padding: 0,
                                                        color: "#2563EB",
                                                        fontSize: 11,
                                                        fontWeight: 600,
                                                        cursor: "pointer",
                                                      }}
                                                    >
                                                      {isDateOpen ? "收起 ▲" : `逐日 (${r.dates.length}) ▾`}
                                                    </button>
                                                  )}
                                                </span>
                                              );
                                            })}
                                          </div>
                                          {gi.ranges.map((r, rIdx) => {
                                            const dKey = `${k}-${gi.id}-${rIdx}`;
                                            if (r.dates.length <= 3 || !expandedIfaceDateKeys[dKey]) return null;
                                            const showAll = Boolean(showAllIfaceDates[dKey]);
                                            const shown = showAll ? r.dates : r.dates.slice(0, 24);
                                            const remain = r.dates.length - shown.length;
                                            const isAmber = r.tone === "amber";
                                            return (
                                              <div
                                                key={`${dKey}-grid`}
                                                style={{
                                                  padding: "8px 9px",
                                                  borderRadius: 6,
                                                  background: "#F8FAFC",
                                                  border: "1px solid #E2E8F0",
                                                  display: "flex",
                                                  flexDirection: "column",
                                                  gap: 6,
                                                }}
                                              >
                                                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                                  {shown.map((dt) => (
                                                    <span
                                                      key={dt}
                                                      className="tabular"
                                                      style={{
                                                        padding: "1px 6px",
                                                        borderRadius: 4,
                                                        background: "#FFFFFF",
                                                        border: `1px solid ${isAmber ? "#FDE68A" : "#FECACA"}`,
                                                        color: isAmber ? "#B45309" : "#B91C1C",
                                                        fontSize: 11,
                                                        fontFamily: "ui-monospace, Consolas, monospace",
                                                      }}
                                                    >
                                                      {dt}
                                                    </span>
                                                  ))}
                                                </div>
                                                {remain > 0 && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setShowAllIfaceDates((prev) => ({
                                                        ...prev,
                                                        [dKey]: true,
                                                      }))
                                                    }
                                                    style={{
                                                      alignSelf: "flex-start",
                                                      border: 0,
                                                      background: "transparent",
                                                      padding: 0,
                                                      fontSize: 11.5,
                                                      fontWeight: 600,
                                                      color: "#2563EB",
                                                      cursor: "pointer",
                                                    }}
                                                  >
                                                    展开剩余 {remain} {r.unit}（共 {r.dates.length} {r.unit}）▾
                                                  </button>
                                                )}
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                      {gi.exemptionNote && (
                                        <div style={{ fontSize: 11.5, color: "#475569" }}>
                                          <strong>豁免说明：</strong>
                                          {gi.exemptionNote}
                                        </div>
                                      )}
                                      {gi.rawTrace && (
                                        <div
                                          style={{
                                            fontSize: 11,
                                            fontFamily: "ui-monospace, Consolas, monospace",
                                            color: "#64748B",
                                            background: "#F8FAFC",
                                            borderRadius: 6,
                                            padding: "5px 8px",
                                            border: "1px solid #E2E8F0",
                                            wordBreak: "break-word",
                                          }}
                                        >
                                          {gi.rawTrace}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          ))}
                          {ifaceModel.passedItems.length > 0 && (
                            <div
                              style={{
                                border: "1px solid #A7F3D0",
                                background: "#ECFDF5",
                                borderRadius: 9,
                                padding: "8px 11px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 6,
                              }}
                            >
                              <div style={{ fontSize: 12, fontWeight: 700, color: "#065F46" }}>
                                ✓ 已通过校验项（共 {ifaceModel.passedItems.length} 项）
                              </div>
                              {groupPassedItems(ifaceModel.passedItems).map(([grpName, list]) => (
                                <div key={grpName} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                                  <span style={{ fontSize: 11, color: "#047857", fontWeight: 600 }}>
                                    {grpName}（{list.length}）
                                  </span>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {list.map((p, pIdx) => (
                                      <span
                                        key={`${grpName}-${pIdx}`}
                                        style={{
                                          padding: "2px 7px",
                                          borderRadius: 5,
                                          background: "#FFFFFF",
                                          border: "1px solid #A7F3D0",
                                          color: "#065F46",
                                          fontSize: 11,
                                        }}
                                      >
                                        ✓ {p.label}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          <div style={{ display: "flex", justifyContent: "flex-end" }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onOpenDrawer(f, "rule")}
                              style={{
                                color: "#1D4ED8",
                                borderColor: "#BFDBFE",
                                background: "#EFF6FF",
                                fontWeight: 600,
                              }}
                            >
                              在右侧查看完整门禁明细 ›
                            </button>
                          </div>
                        </div>
                      )}
                      {grouped && isPreOrderView && hitCnt > 1 && f.sub_findings && f.sub_findings.length > 0 && (
                        <div style={{ marginTop: 8, paddingTop: 7, borderTop: "1px dashed #E2E8F0" }}>
                          <button
                            type="button"
                            onClick={() => togglePreOrderGroupExpand(k)}
                            style={{
                              border: 0,
                              background: "transparent",
                              color: "#6D28D9",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                              padding: 0,
                            }}
                          >
                            {expandedPreOrderGroupKeys.has(k)
                              ? `▲ 收起 ${f.sub_findings.length} 笔拦截明细`
                              : `▼ 展开查看全部 ${f.sub_findings.length} 笔拦截明细`}
                          </button>
                          {expandedPreOrderGroupKeys.has(k) && (
                            <div style={{ marginTop: 7, display: "flex", flexDirection: "column", gap: 5 }}>
                              {f.sub_findings.map((sf) => {
                                const sfSevMeta = SEVERITY_META[sf.severity] || { label: sf.severity, cls: "pill-amber" };
                                const sfWoLabel = sf.is_written_off
                                  ? sf.handle_method_label || "已核销"
                                  : "待处理";
                                return (
                                  <div
                                    key={sf.id}
                                    style={{
                                      padding: "6px 10px",
                                      borderRadius: 7,
                                      background: "#F8FAFC",
                                      border: "1px solid #E2E8F0",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "space-between",
                                      gap: 10,
                                      fontSize: 11.5,
                                      flexWrap: "wrap",
                                    }}
                                  >
                                    <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0, flex: 1, flexWrap: "wrap" }}>
                                      <span className="tabular" style={{ color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                                        {formatLocalDateTime(sf.created_at, { empty: "-" })}
                                      </span>
                                      {sf.busi_no && (
                                        <span style={{ color: "#475569", fontFamily: "ui-monospace, monospace" }}>
                                          {sf.busi_no}
                                        </span>
                                      )}
                                      <span className={`pill ${sfSevMeta.cls}`} style={{ fontSize: 10 }}>
                                        {sfSevMeta.label}
                                      </span>
                                      <span className={`pill ${sf.is_written_off ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10 }}>
                                        {sfWoLabel}
                                      </span>
                                      <span style={{ color: "#334155", wordBreak: "break-word" }}>
                                        {sf.interception_reason || sf.rule_memo || "—"}
                                      </span>
                                    </div>
                                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexShrink: 0, flexWrap: "wrap" }}>
                                      {sf.qty && sf.unit_price && (
                                        <span className="tabular" style={{ fontSize: 10.5, color: "#64748B", whiteSpace: "nowrap" }}>
                                          拦截 {fmtQty(sf.qty)}×¥{fmtUnitPrice(sf.unit_price)}
                                        </span>
                                      )}
                                      {sf.his_latest && (
                                        sf.his_latest.status === "removed" ? (
                                          <span className="pill pill-green" style={{ fontSize: 10, padding: "0 6px" }}>
                                            HIS已移除
                                          </span>
                                        ) : sf.his_latest.status === "self_pay" ? (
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
                                            HIS最新 {fmtQty(sf.his_latest.qty)}{sf.his_latest.unit_price ? `×¥${fmtUnitPrice(sf.his_latest.unit_price)}` : ""} (自费)
                                          </span>
                                        ) : sf.his_latest.status === "updated" ? (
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
                                            HIS最新 {fmtQty(sf.his_latest.qty)}{sf.his_latest.unit_price ? `×¥${fmtUnitPrice(sf.his_latest.unit_price)}` : ""}
                                          </span>
                                        ) : (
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
                                            HIS最新 {fmtQty(sf.his_latest.qty)}{sf.his_latest.unit_price ? `×¥${fmtUnitPrice(sf.his_latest.unit_price)}` : ""}
                                          </span>
                                        )
                                      )}
                                      <strong
                                        className="tabular"
                                        style={{
                                          color: sf.is_written_off ? "#94A3B8" : "#DC2626",
                                          textDecoration: sf.is_written_off ? "line-through" : "none",
                                        }}
                                      >
                                        ¥{fmtMoney(sf.violation_amount)}
                                      </strong>
                                      {sf.audit_run_id && onOpenPreOrderRunDetail && (
                                        <button
                                          type="button"
                                          className="btn btn-sm"
                                          style={{ padding: "1px 7px", fontSize: 10.5, color: "#1D4ED8", borderColor: "#BFDBFE", background: "#EFF6FF" }}
                                          onClick={() => onOpenPreOrderRunDetail(sf.audit_run_id!, sf.id)}
                                        >
                                          批次明细
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {!isSceneTransitioning && !wbLoading && rows.length === 0 && (
                  <div
                    className="card"
                    style={{
                      padding: "40px 20px",
                      textAlign: "center",
                      color: "var(--text-muted)",
                      fontSize: 13,
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: 10,
                    }}
                  >
                    <div>{isPreOrderView ? "当前筛选条件下暂无事前开单拦截记录。" : "当前筛选条件下无疑点记录。"}</div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                      {!isPreOrderView && preOrderBadge > 0 && (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          style={{ background: "#7C3AED", borderColor: "#7C3AED" }}
                          onClick={() => onSceneModeChange("pre_order")}
                        >
                          查看 事前开单拦截（{preOrderBadge} 条）→
                        </button>
                      )}
                      {woFilter !== "all" && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onWoFilterChange("all")}
                        >
                          切换为「全部状态」
                        </button>
                      )}
                      {isPreOrderView ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          onClick={() => onSceneModeChange("workbench")}
                        >
                          返回在院/出院审签
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={busy === "recheck"}
                          onClick={onRecheck}
                        >
                          <RefreshCw size={12} /> {busy === "recheck" ? "校验中..." : "重新校验"}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <PaginationBar compact total={totalFiltered} page={findingPage} pageSize={findingPageSize} onPageChange={onFindingPageChange} />

              {/* Sticky Bottom Dark Frosted Batch Action Capsule (shown ONLY when items are selected) */}
              {selectedFindingIdsCount > 0 && (
              <div
                style={{
                  position: "sticky",
                  bottom: 12,
                  zIndex: 20,
                  background: "rgba(15, 23, 42, 0.94)",
                  backdropFilter: "blur(12px)",
                  color: "#FFFFFF",
                  borderRadius: 999,
                  padding: "8px 14px 8px 18px",
                  boxShadow: "0 14px 32px rgba(15, 23, 42, 0.28)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 10,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span className="tabular" style={{ fontSize: 12.5, fontWeight: 700, color: "#FFFFFF" }}>
                    已选 {checkedKeys.length} 组（{selectedFindingIdsCount} 条 ·{" "}
                    <span style={{ color: selectedFindingIdsCount > 0 ? "#FCD34D" : "#94A3B8" }}>
                      ¥{fmtMoney(selectedViolSum)}
                    </span>
                    ）
                  </span>
                  <button type="button" className="va-fb-btn" onClick={onSelectSameKind}>
                    同类
                  </button>
                  <button type="button" className="va-fb-btn" onClick={onClearSelection}>
                    清空
                  </button>
                  {!isPreOrderView && role === "auditor" && (
                    <input
                      className="input"
                      value={quotaAmountInput}
                      onChange={(e) => onQuotaAmountChange(e.target.value)}
                      placeholder="核准额上限(可选)"
                      style={{ width: 126, fontSize: 11.5, padding: "4px 9px", borderRadius: 999, background: "rgba(255,255,255,0.12)", color: "#FFFFFF", borderColor: "rgba(255,255,255,0.22)" }}
                    />
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {isPreOrderView ? (
                    <>
                      {onPreOrderReverifyBatch && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          title={
                            (selectedPreOrderReverifyCount ?? selectedFindingIdsCount) === 0
                              ? "所选记录均已通过弹窗转自费/人工登记闭环，无需重复 HIS 重验"
                              : "从 HIS 实时抓取最新数据批量重验所选记录（自动跳过受保护闭环子项）"
                          }
                          onClick={onPreOrderReverifyBatch}
                          disabled={Boolean(busy) || (selectedPreOrderReverifyCount ?? selectedFindingIdsCount) === 0}
                        >
                          {busy === "po_reverify_batch" ? "重验中..." : "批量重验"}
                        </button>
                      )}
                      {role === "auditor" && onPreOrderManualPassBatch && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ background: "#059669", borderColor: "#059669" }}
                          onClick={onPreOrderManualPassBatch}
                          disabled={Boolean(busy) || selectedFindingIdsCount === 0}
                        >
                          批量登记通过
                        </button>
                      )}
                    </>
                  ) : role === "auditor" ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="单次最多批量校验 20 条疑点（实时核查 HIS 销账状态并逐项重审）"
                        onClick={onVerifyBatch}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0}
                      >
                        {busy === "verify_batch" ? "校验中..." : "批量校验"}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => onRunBatch("revoke")} disabled={Boolean(busy) || selectedFindingIdsCount === 0}>
                        批量撤消
                      </button>
                      {canDeptReview && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
                          onClick={() => onRunBatch("dept_approve")}
                          disabled={Boolean(busy) || selectedFindingIdsCount === 0}
                        >
                          批量科审
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
                        title={!hasNonIfaceSelected ? "接口/整案门禁项不支持转自费或转医保" : undefined}
                        onClick={() => onRunBatch("self_pay")}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0 || !hasNonIfaceSelected}
                      >
                        转成自费
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                        title={!hasNonIfaceSelected ? "接口/整案门禁项不支持转自费或转医保" : undefined}
                        onClick={() => onRunBatch("to_insur")}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0 || !hasNonIfaceSelected}
                      >
                        转成医保
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fef2f2" }}
                        title={
                          hasRejectableSelected
                            ? "驳回已选的申诉 / 科审通过 / 转医保待审条目"
                            : "仅对申诉中 / 科审通过 / 自费转医保待审条目可驳回"
                        }
                        onClick={() => onRunBatch("reject")}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0 || !hasRejectableSelected}
                      >
                        批量驳回
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" onClick={() => onRunBatch("approve")} disabled={Boolean(busy) || selectedFindingIdsCount === 0}>
                        批量通过
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="单次最多批量校验 20 条疑点（实时核查 HIS 销账状态并逐项重审）"
                        onClick={onVerifyBatch}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0}
                      >
                        {busy === "verify_batch" ? "校验中..." : "批量校验"}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => onRunBatch("revoke")} disabled={Boolean(busy) || selectedFindingIdsCount === 0}>
                        批量撤消
                      </button>
                      {canDeptReview && (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ color: "#0f766e", borderColor: "#99f6e4", background: "#f0fdfa" }}
                          onClick={() => onRunBatch("dept_approve")}
                          disabled={Boolean(busy) || selectedFindingIdsCount === 0}
                        >
                          批量科审
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#b45309", borderColor: "#fde68a", background: "#fffbeb" }}
                        title={!hasNonIfaceSelected ? "接口/整案门禁项不支持转自费或转医保" : undefined}
                        onClick={() => onRunBatch("self_pay")}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0 || !hasNonIfaceSelected}
                      >
                        批量转自费 [A]
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                        title={!hasNonIfaceSelected ? "接口/整案门禁项不支持转自费或转医保" : undefined}
                        onClick={() => onRunBatch("apply_insur")}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0 || !hasNonIfaceSelected}
                      >
                        申请自费转医保
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        title={!hasNonIfaceSelected ? "接口/整案门禁项不支持单明细申诉" : undefined}
                        onClick={() => onRunBatch("appeal")}
                        disabled={Boolean(busy) || selectedFindingIdsCount === 0 || !hasNonIfaceSelected}
                      >
                        提交申诉 [S]
                      </button>
                    </>
                  )}
                </div>
              </div>
              )}
            </>
          )}

          {/* TAB 2: 明细审核 (Full Legacy Filter Chips + HIS已销帐 Guard) */}
          {centerTab === "detail" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="card" style={{ padding: "8px 12px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {CHARGE_FILTER_CHIPS.map((ch) => {
                    const active = chargeChip === ch.id;
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => setChargeChip(ch.id)}
                        style={{
                          border: active ? "1px solid #2563eb" : "1px solid var(--border)",
                          background: active ? "#eff6ff" : "#fff",
                          color: active ? "#1d4ed8" : "#475569",
                          borderRadius: 999,
                          padding: "3px 10px",
                          fontSize: 12,
                          fontWeight: active ? 700 : 500,
                          cursor: "pointer",
                        }}
                      >
                        {ch.label}
                      </button>
                    );
                  })}
                </div>
                <input
                  className="input"
                  value={chargeKw}
                  onChange={(e) => setChargeKw(e.target.value)}
                  placeholder="搜项目 / 医保码 / 分类..."
                  style={{ fontSize: 12, padding: "4px 10px", width: 200 }}
                />
              </div>
              <div className="card" style={{ padding: 0, overflowX: "auto" }}>
                {filteredCharges.length === 0 ? (
                  <div style={{ padding: 32, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                    当前筛选下暂无费用明细
                  </div>
                ) : (
                  <table className="table" style={{ width: "100%", fontSize: 12, minWidth: 960 }}>
                    <thead>
                      <tr>
                        <th style={{ width: 38, textAlign: "center" }}>选</th>
                        <th>项目 / 编码</th>
                        <th>医保码</th>
                        <th>分类</th>
                        <th>支付/状态</th>
                        <th style={{ textAlign: "right" }}>单价 × 数量</th>
                        <th style={{ textAlign: "right" }}>最高限价</th>
                        <th style={{ textAlign: "right" }}>金额</th>
                        <th>收费时间</th>
                        {role === "auditor" && onRevertSelfPayToInsur && (
                          <th style={{ textAlign: "right" }}>操作</th>
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCharges.map((c) => {
                        const cancelled = Boolean(c.is_refunded);
                        const over = !cancelled && c.limit_price && Number(c.unit_price) > Number(c.limit_price);
                        const isWarn = !cancelled && openFindingCodes.has(c.item_code);
                        const checked = selectedChargeIds.includes(c.id);
                        return (
                          <tr
                            key={c.id}
                            style={{
                              opacity: cancelled ? 0.52 : 1,
                              background: cancelled ? "#f8fafc" : undefined,
                            }}
                          >
                            <td style={{ textAlign: "center" }}>
                              <input
                                type="checkbox"
                                disabled={cancelled}
                                checked={checked && !cancelled}
                                onChange={() =>
                                  setSelectedChargeIds((prev) =>
                                    prev.includes(c.id) ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                                  )
                                }
                                style={{ accentColor: "#2563eb" }}
                              />
                            </td>
                            <td>
                              <div style={{ fontWeight: 600, textDecoration: cancelled ? "line-through" : "none" }}>
                                {c.item_name}
                              </div>
                              <div style={{ color: "var(--text-muted)", fontFamily: "monospace" }}>{c.item_code}</div>
                            </td>
                            <td style={{ fontFamily: "monospace", color: "var(--text-sub)" }}>{c.insur_code || "-"}</td>
                            <td>{c.item_category || "-"}</td>
                            <td>
                              {cancelled ? (
                                <span className="pill" style={{ fontSize: 11 }}>HIS已销帐</span>
                              ) : isWarn ? (
                                <span className="pill pill-red" style={{ fontSize: 11 }}>预警未审</span>
                              ) : c.is_self_pay ? (
                                <span className="pill pill-amber" style={{ fontSize: 11 }}>自费</span>
                              ) : (
                                <span className="pill pill-blue" style={{ fontSize: 11 }}>医保</span>
                              )}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              ¥{fmtMoney(c.unit_price)} × {c.qty}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", color: over ? "#dc2626" : undefined, fontWeight: over ? 700 : 400 }}>
                              {c.limit_price ? `¥${fmtMoney(c.limit_price)}` : "-"}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", fontWeight: 700 }}>
                              ¥{fmtMoney(c.total_amount)}
                            </td>
                            <td className="tabular" style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                              {formatLocalDateTime(c.charged_at, { includeSeconds: false, empty: "-" })}
                            </td>
                            {role === "auditor" && onRevertSelfPayToInsur && (
                              <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                {!cancelled && c.is_self_pay ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                                    disabled={Boolean(busy)}
                                    onClick={() => onRevertSelfPayToInsur([{ item_code: c.item_code, item_name: c.item_name }])}
                                  >
                                    转医保
                                  </button>
                                ) : (
                                  <span style={{ color: "var(--text-muted)" }}>-</span>
                                )}
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: 自费告知 (SelfPayNotice vs ChargeItem / legacy result=8 comparison) */}
          {centerTab === "selfbill" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="card" style={{ padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12.5, color: "var(--text-sub)" }}>
                  共 <strong>{spTotalCount}</strong> 项自费告知比对 ·{" "}
                  <strong style={{ color: "#059669" }}>已签 {spSignedCount}</strong> /{" "}
                  <strong style={{ color: spUnsignedCount > 0 ? "#dc2626" : "var(--text-muted)" }}>
                    未签 {spUnsignedCount}
                  </strong>
                  {budget?.self_pay_amount && (
                    <>
                      {" "}· 金额合计{" "}
                      <strong className="tabular" style={{ color: "#b45309" }}>
                        ¥{fmtMoney(budget.self_pay_amount)}
                      </strong>
                    </>
                  )}
                </span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="重新校验并刷新自费告知对比清单"
                    disabled={busy === "recheck"}
                    onClick={onRecheck}
                  >
                    <RefreshCw size={12} /> {busy === "recheck" ? "对比中..." : "同步对比"}
                  </button>
                  {spUnsignedCount > 0 && spItems.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                      disabled={Boolean(busy)}
                      onClick={() => onConfirmSelfPayNotices(spItems.filter((x) => x.notice_status !== "signed"))}
                    >
                      批量确认全部已签
                    </button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={onExportCsv}>
                    <FileSpreadsheet size={12} /> 导出 CSV
                  </button>
                  <button type="button" className="btn btn-sm btn-primary" onClick={onPrint}>
                    <Printer size={12} /> 打印自费告知单
                  </button>
                </div>
              </div>
              <div className="card" style={{ padding: 0, overflowX: "auto" }}>
                {spItems.length === 0 ? (
                  <div style={{ padding: 32, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                    当前患者暂无自费告知比对项目
                  </div>
                ) : (
                  <table className="table" style={{ width: "100%", fontSize: 12.5, minWidth: 820 }}>
                    <thead>
                      <tr>
                        <th>项目编码</th>
                        <th>项目名称</th>
                        <th style={{ textAlign: "right" }}>单价 × 数量</th>
                        <th style={{ textAlign: "right" }}>自费金额</th>
                        <th style={{ textAlign: "center" }}>签署状态</th>
                        <th>签署时间 / 操作人</th>
                        <th style={{ textAlign: "right" }}>操作</th>
                      </tr>
                    </thead>
                    <tbody>
                      {spItems.map((it) => {
                        const signed = it.notice_status === "signed";
                        return (
                          <tr key={it.item_code}>
                            <td style={{ fontFamily: "monospace" }}>{it.item_code}</td>
                            <td style={{ fontWeight: 600 }}>
                              <span>{it.item_name}</span>
                              {it.source === "pre_order_confirm" && (
                                <span
                                  className="pill"
                                  style={{
                                    marginLeft: 6,
                                    fontSize: 10.5,
                                    padding: "0 6px",
                                    background: "#F5F3FF",
                                    color: "#6D28D9",
                                    borderColor: "#DDD6FE",
                                  }}
                                >
                                  事前弹窗转自费
                                </span>
                              )}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              ¥{fmtMoney(it.unit_price)} × {it.qty}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", fontWeight: 700, color: "#b45309" }}>
                              ¥{fmtMoney(it.self_pay_amount)}
                            </td>
                            <td style={{ textAlign: "center" }}>
                              {signed ? (
                                <span className="pill pill-green" style={{ fontSize: 11 }}>已签告知书</span>
                              ) : (
                                <span className="pill pill-red" style={{ fontSize: 11 }}>未签告知书</span>
                              )}
                            </td>
                            <td className="tabular" style={{ color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                              {signed
                                ? `${formatLocalDateTime(it.signed_at, { includeSeconds: false, empty: "-" })}${it.actor_name ? ` · ${it.actor_name}` : ""}`
                                : "-"}
                            </td>
                            <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                              <div style={{ display: "inline-flex", gap: 6, alignItems: "center", justifyContent: "flex-end" }}>
                                {!signed ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ color: "#047857", borderColor: "#a7f3d0", background: "#ecfdf5" }}
                                    disabled={Boolean(busy)}
                                    onClick={() => onConfirmSelfPayNotices([it])}
                                  >
                                    确认已签
                                  </button>
                                ) : (
                                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>已归档</span>
                                )}
                                {role === "auditor" && onRevertSelfPayToInsur && (
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    style={{ color: "#1d4ed8", borderColor: "#bfdbfe", background: "#eff6ff" }}
                                    disabled={Boolean(busy)}
                                    onClick={() => onRevertSelfPayToInsur([{ item_code: it.item_code, item_name: it.item_name }])}
                                  >
                                    重新转医保
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: 预算信息 */}
          {centerTab === "budget" && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {[
                { label: "医疗总费用（剔除退费）", val: `¥${fmtMoney(budget?.total_amount ?? wb.encounter.total_amount)}`, color: "#0f172a", note: "按 Decimal 精确汇总" },
                { label: "医保范围金额", val: `¥${fmtMoney(budget?.insur_scope_amount)}`, color: "#1d4ed8", note: "已上报医保费用合计" },
                { label: "自费合计", val: `¥${fmtMoney(budget?.self_pay_amount)}`, color: "#b45309", note: "含医生/审核转自费项" },
                { label: "超最高限价金额", val: `¥${fmtMoney(budget?.over_limit_amount)}`, color: Number(budget?.over_limit_amount || 0) > 0 ? "#dc2626" : "#0f172a", note: "单价超出限价部分" },
                { label: "未核销违规额", val: `¥${fmtMoney(summary?.unwritten_violation_amount)}`, color: Number(summary?.unwritten_violation_amount || 0) > 0 ? "#dc2626" : "#059669", note: `剩 ${blockingCount} 项硬拦截` },
                { label: "HIS 已销帐笔数", val: `${budget?.refunded_count ?? 0} 笔`, color: "#475569", note: "明细审核已自动置灰保护" },
              ].map((card) => (
                <div key={card.label} className="card" style={{ padding: 16 }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{card.label}</div>
                  <div className="tabular" style={{ fontSize: 22, fontWeight: 700, color: card.color, marginTop: 6 }}>
                    {card.val}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>{card.note}</div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 5: 审核日志 */}
          {centerTab === "logs" && (
            <div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
              {eventsLoading ? (
                <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>加载审核日志中...</div>
              ) : events.length === 0 ? (
                <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>暂无操作留痕记录</div>
              ) : (
                events.map((ev) => (
                  <div
                    key={ev.id}
                    style={{
                      padding: "9px 12px",
                      borderRadius: 8,
                      background: "#f8fafc",
                      border: "1px solid var(--border)",
                      fontSize: 12,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                      <strong style={{ color: "#1e293b" }}>{ev.event_type}</strong>
                      <span className="tabular" style={{ color: "var(--text-muted)" }}>
                        {formatLocalDateTime(ev.created_at, { empty: "-" })}
                      </span>
                    </div>
                    <div style={{ color: "#475569" }}>
                      操作员：{ev.actor_name_snapshot || ev.actor_id || "system"}
                      {ev.finding_id ? ` · 疑点 #${ev.finding_id}` : ""}
                    </div>
                    {ev.event_detail && Object.keys(ev.event_detail).length > 0 && (
                      <div style={{ color: "#64748b", marginTop: 3, wordBreak: "break-word" }}>
                        {JSON.stringify(ev.event_detail)}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 6: 同步任务 */}
          {centerTab === "sync" && (
            <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ fontSize: 12.5, color: "var(--text-sub)" }}>
                  展示该患者的 HIS 同步、预出院与校验任务留痕
                </div>
                <button type="button" className="btn btn-sm btn-primary" disabled={busy === "recheck"} onClick={onRecheck}>
                  <RefreshCw size={12} /> {busy === "recheck" ? "执行中..." : "立即重新校验"}
                </button>
              </div>
              {eventsLoading ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)" }}>加载任务记录中...</div>
              ) : syncEvents.length === 0 ? (
                <div style={{ padding: 20, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5 }}>
                  暂无该患者同步/校验任务记录（点击右上角「立即重新校验」可触发最新审签）
                </div>
              ) : (
                <table className="table" style={{ width: "100%", fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th>时间</th>
                      <th>任务类型</th>
                      <th>操作员</th>
                      <th>摘要</th>
                      <th style={{ width: 84, textAlign: "right" }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {syncEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="tabular" style={{ whiteSpace: "nowrap" }}>
                          {formatLocalDateTime(ev.created_at, { empty: "-" })}
                        </td>
                        <td style={{ fontWeight: 600 }}>{ev.event_type}</td>
                        <td>{ev.actor_name_snapshot || ev.actor_id || "system"}</td>
                        <td style={{ color: "var(--text-sub)", wordBreak: "break-word" }}>
                          {JSON.stringify(ev.event_detail || {})}
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={busy === "recheck"}
                            onClick={onRecheck}
                          >
                            执行
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
};
