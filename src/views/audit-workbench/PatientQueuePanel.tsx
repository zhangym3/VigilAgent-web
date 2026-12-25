import React from "react";
import { ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { PaginationBar } from "../../components/PaginationBar";
import {
  DeptOption,
  EncounterCounts,
  EncounterSummary,
  QueueFilter,
  QueueScope,
  ReviewRole,
  fmtMoney,
} from "./auditTypes";

interface PatientQueuePanelProps {
  role: ReviewRole;
  collapsed: boolean;
  onToggleCollapse: () => void;
  scope: QueueScope;
  onScopeChange: (s: QueueScope) => void;
  filterTab: QueueFilter;
  onFilterTabChange: (t: QueueFilter) => void;
  deptCode: string;
  onDeptCodeChange: (d: string) => void;
  depts: DeptOption[];
  searchKw: string;
  onSearchKwChange: (v: string) => void;
  onSearchSubmit: () => void;
  hideZeroFee?: boolean;
  onHideZeroFeeChange?: (v: boolean) => void;
  counts: EncounterCounts;
  total: number;
  encounters: EncounterSummary[];
  encPage: number;
  encPageSize: number;
  onPageChange: (p: number) => void;
  selectedEncId: number | null;
  onSelectEnc: (id: number) => void;
  onSelectEncPreOrder?: (id: number) => void;
  onOpenPullModal: () => void;
  loading?: boolean;
}

const AUDITOR_TABS: Array<{ id: QueueFilter; label: string; countKey: keyof EncounterCounts }> = [
  { id: "all", label: "全部", countKey: "all" },
  { id: "high_risk", label: "有预警", countKey: "high_risk" },
  { id: "blocking", label: "硬拦截", countKey: "blocking" },
  { id: "pre_order", label: "事前拦截", countKey: "pre_order" },
  { id: "pre_discharge", label: "预出院", countKey: "pre_discharge" },
  { id: "appealing", label: "申诉待核", countKey: "appealing" },
];

const DOCTOR_TABS: Array<{ id: QueueFilter; label: string; countKey: keyof EncounterCounts }> = [
  { id: "all", label: "全部", countKey: "all" },
  { id: "high_risk", label: "有预警", countKey: "high_risk" },
  { id: "blocking", label: "硬拦截", countKey: "blocking" },
  { id: "pre_order", label: "事前拦截", countKey: "pre_order" },
  { id: "appealing", label: "申诉待核", countKey: "appealing" },
  { id: "readmission", label: "重复住院", countKey: "readmission" },
];

export const PatientQueuePanel: React.FC<PatientQueuePanelProps> = ({
  role,
  collapsed,
  onToggleCollapse,
  scope,
  onScopeChange,
  filterTab,
  onFilterTabChange,
  deptCode,
  onDeptCodeChange,
  depts,
  searchKw,
  onSearchKwChange,
  onSearchSubmit,
  hideZeroFee = false,
  onHideZeroFeeChange,
  counts,
  total,
  encounters,
  encPage,
  encPageSize,
  onPageChange,
  selectedEncId,
  onSelectEnc,
  onSelectEncPreOrder,
  onOpenPullModal,
  loading,
}) => {
  const filterTabs = role === "auditor" ? AUDITOR_TABS : DOCTOR_TABS;
  const scopeTabs: Array<{ id: QueueScope; label: string }> =
    role === "auditor"
      ? [
          { id: "active", label: "活跃待审" },
          { id: "archived", label: "已审归档" },
          { id: "all", label: "全部" },
        ]
      : [
          { id: "active", label: "在院/预出" },
          { id: "archived", label: "已归档" },
          { id: "all", label: "全部" },
        ];

  return (
    <div
      className="card"
      style={{
        padding: collapsed ? 10 : 12,
        display: "flex",
        flexDirection: "column",
        gap: 10,
        position: "static",
        height: "100%",
        minHeight: 0,
        maxHeight: "100%",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: collapsed ? "center" : "space-between", alignItems: "center", gap: 6 }}>
        {!collapsed && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
            <strong style={{ fontSize: 14, whiteSpace: "nowrap" }}>
              {role === "auditor" ? "医保预审核队列" : "临床事中审核队列"}
            </strong>
            <span className="pill pill-blue tabular" style={{ fontSize: 11, padding: "1px 6px" }}>
              {counts.all}
            </span>
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          {!collapsed && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "3px 7px", fontSize: 12 }}
              onClick={onOpenPullModal}
              title="按住院号从 HIS 实时拉取患者并执行审核"
            >
              <Plus size={12} /> 转入
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "3px 6px" }}
            onClick={onToggleCollapse}
            title={collapsed ? "展开患者队列" : "折叠患者队列"}
          >
            {collapsed ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Scope switch */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 3, background: "#f1f5f9", padding: 3, borderRadius: 8 }}>
            {scopeTabs.map((s) => {
              const active = scope === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onScopeChange(s.id)}
                  style={{
                    border: 0,
                    borderRadius: 6,
                    padding: "4px 4px",
                    fontSize: 12,
                    fontWeight: active ? 700 : 500,
                    background: active ? "#fff" : "transparent",
                    color: active ? "#1d4ed8" : "#475569",
                    boxShadow: active ? "0 1px 2px rgba(15,23,42,0.08)" : "none",
                    cursor: "pointer",
                  }}
                >
                  {s.label}
                </button>
              );
            })}
          </div>

          {/* Dept & Search */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <select
              className="select"
              value={deptCode}
              onChange={(e) => onDeptCodeChange(e.target.value)}
              style={{ fontSize: 12, padding: "5px 8px" }}
            >
              <option value="">全部科室</option>
              {depts.map((d) => (
                <option key={d.dept_code} value={d.dept_code}>
                  {d.dept_name} ({d.count})
                </option>
              ))}
            </select>
            <div style={{ position: "relative" }}>
              <Search size={13} style={{ position: "absolute", left: 8, top: 8, color: "#94a3b8" }} />
              <input
                className="input"
                placeholder="姓名 / 住院号 / 医生 / 诊断（回车）"
                value={searchKw}
                onChange={(e) => onSearchKwChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") onSearchSubmit();
                }}
                style={{ fontSize: 12, padding: "6px 8px 6px 26px", width: "100%" }}
              />
            </div>
          </div>

          {/* 4 Risk Filter Pills */}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
            {filterTabs.map((t) => {
              const active = filterTab === t.id;
              const cnt = counts[t.countKey] ?? 0;
              const isPreOrd = t.id === "pre_order";
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onFilterTabChange(t.id)}
                  style={{
                    border: active
                      ? `1px solid ${isPreOrd ? "#7C3AED" : "#2563EB"}`
                      : isPreOrd && cnt > 0
                        ? "1px solid #DDD6FE"
                        : "1px solid var(--border)",
                    background: active
                      ? isPreOrd
                        ? "#F5F3FF"
                        : "#EFF6FF"
                      : isPreOrd && cnt > 0
                        ? "#FAF5FF"
                        : "#fff",
                    color: active
                      ? isPreOrd
                        ? "#6D28D9"
                        : "#1D4ED8"
                      : isPreOrd && cnt > 0
                        ? "#7C3AED"
                        : "#475569",
                    borderRadius: 999,
                    padding: "2px 8px",
                    fontSize: 12,
                    fontWeight: active || (isPreOrd && cnt > 0) ? 700 : 500,
                    cursor: "pointer",
                  }}
                >
                  {t.label} <span className="tabular">{cnt}</span>
                </button>
              );
            })}
            {onHideZeroFeeChange && (
              <button
                type="button"
                onClick={() => onHideZeroFeeChange(!hideZeroFee)}
                title="隐藏总费用为 ¥0 的空壳/占位记录"
                style={{
                  border: hideZeroFee ? "1px solid #475569" : "1px dashed #cbd5e1",
                  background: hideZeroFee ? "#f1f5f9" : "#fff",
                  color: hideZeroFee ? "#0f172a" : "#64748b",
                  borderRadius: 999,
                  padding: "2px 8px",
                  fontSize: 11.5,
                  fontWeight: hideZeroFee ? 600 : 500,
                  cursor: "pointer",
                }}
              >
                {hideZeroFee ? "已隐藏¥0空壳" : "隐藏¥0空壳"}
              </button>
            )}
          </div>
        </>
      )}

      {/* Patient Cards */}
      <div style={{ display: "flex", flexDirection: "column", gap: 7, flex: 1, minHeight: 0, overflowY: "auto", paddingRight: 2 }}>
        {loading && encounters.length === 0 ? (
          <div style={{ padding: 14, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>加载中...</div>
        ) : encounters.length === 0 ? (
          <div style={{ padding: 14, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
            {collapsed ? "空" : "当前筛选下暂无患者记录"}
          </div>
        ) : (
          encounters.map((p) => {
            const isAct = selectedEncId === p.encounter_id;
            // Strictly display unprocessed pre-order count; never fall back to historical total
            const preOrderCnt =
              p.pre_order_open_count ??
              p.approval_badges?.pre_order_open ??
              0;
            const barColor = p.blocked
              ? "#dc2626"
              : (p.open_appeal_count || 0) > 0
                ? "#2563eb"
                : (p.self_pay_count || 0) > 0
                  ? "#d97706"
                  : p.finding_count > 0
                    ? "#d97706"
                    : preOrderCnt > 0
                      ? "#7c3aed"
                      : "#059669";
            const badgeCls = p.blocked
              ? "pill-red"
              : (p.open_appeal_count || 0) > 0
                ? "pill-blue"
                : (p.self_pay_count || 0) > 0
                  ? "pill-purple"
                  : p.finding_count > 0
                    ? "pill-amber"
                    : "pill-green";

            if (collapsed) {
              return (
                <button
                  key={p.encounter_id}
                  type="button"
                  title={`${p.patient_name_masked} · ${p.dept_name} · ${p.status_badge}`}
                  onClick={() => onSelectEnc(p.encounter_id)}
                  style={{
                    position: "relative",
                    overflow: "hidden",
                    border: isAct ? "1.5px solid #2563eb" : "1px solid var(--border)",
                    background: isAct ? "#eff6ff" : "#fff",
                    borderRadius: 8,
                    padding: "7px 4px",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    gap: 2,
                    flexShrink: 0,
                  }}
                >
                  <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: barColor }} />
                  <strong style={{ fontSize: 12 }}>{(p.patient_name_masked || "患").slice(0, 1)}</strong>
                  <span className="tabular" style={{ fontSize: 11, fontWeight: 700, color: barColor }}>
                    {p.blocking_count ?? 0}
                  </span>
                </button>
              );
            }

            return (
              <div
                key={p.encounter_id}
                onClick={() => onSelectEnc(p.encounter_id)}
                style={{
                  position: "relative",
                  overflow: "hidden",
                  padding: "10px 10px 10px 13px",
                  borderRadius: 10,
                  cursor: "pointer",
                  flexShrink: 0,
                  border: isAct ? "1.5px solid #2563eb" : "1px solid var(--border)",
                  background: isAct ? "#f5f9ff" : "#fff",
                }}
              >
                <span style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: barColor }} />
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <strong style={{ fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {p.patient_name_masked}
                    {(p.gender || p.age_years != null) && (
                      <span style={{ color: "var(--text-muted)", fontWeight: 500, fontSize: 12, marginLeft: 4 }}>
                        {[p.gender, p.age_years != null ? `${p.age_years}岁` : ""].filter(Boolean).join(" ")}
                      </span>
                    )}
                  </strong>
                  {p.stay_days ? (
                    <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>
                      {p.stay_days}天
                    </span>
                  ) : null}
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", margin: "2px 0 4px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {p.dept_name} · {p.visit_no}
                  {p.doctor_name ? ` · ${p.doctor_name}` : ""}
                </div>
                {(p.primary_diag_code || p.primary_diag_name) && (
                  <div
                    style={{
                      fontSize: 12,
                      color: "#334155",
                      marginBottom: 6,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {p.primary_diag_code ? `${p.primary_diag_code} ` : ""}
                    {p.primary_diag_name || ""}
                  </div>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    <span className={`pill ${badgeCls}`} style={{ fontSize: 11, padding: "2px 7px" }}>
                      {p.status_badge}
                    </span>
                    {p.is_zero_fee && p.status === "in_stay" && (
                      <span
                        className="pill"
                        style={{ fontSize: 10.5, padding: "1px 6px", color: "#64748b", background: "#f1f5f9" }}
                        title="在院但总费用为 0 元（疑似空壳或占位记录）"
                      >
                        ¥0空壳
                      </span>
                    )}
                    {(() => {
                      const b = p.approval_badges;
                      const chips: Array<{ lbl: string; color: string; bg: string; bd: string; onClick?: () => void }> = [];
                      if (preOrderCnt > 0) {
                        chips.push({
                          lbl: `事前拦截×${preOrderCnt}`,
                          color: "#6D28D9",
                          bg: "#F5F3FF",
                          bd: "#C4B5FD",
                          onClick: () => {
                            if (onSelectEncPreOrder) onSelectEncPreOrder(p.encounter_id);
                            else onSelectEnc(p.encounter_id);
                          },
                        });
                      }
                      if (b) {
                        if ((b.self_to_insur_pending ?? 0) > 0) chips.push({ lbl: `自费转医保×${b.self_to_insur_pending}`, color: "#7C3AED", bg: "#F5F3FF", bd: "#DDD6FE" });
                        if ((b.dept_review_pending ?? 0) > 0) chips.push({ lbl: `待科审×${b.dept_review_pending}`, color: "#0F766E", bg: "#F0FDFA", bd: "#99F6E4" });
                        if ((b.mid_appeal_pending ?? 0) > 0) chips.push({ lbl: `待医保审×${b.mid_appeal_pending}`, color: "#2563EB", bg: "#EFF6FF", bd: "#BFDBFE" });
                        if ((b.fixed_appr_pending ?? 0) > 0) chips.push({ lbl: `免收待审×${b.fixed_appr_pending}`, color: "#EA580C", bg: "#FFF7ED", bd: "#FED7AA" });
                        if ((b.repeat_hosp_pending ?? 0) > 0) chips.push({ lbl: `重复住院×${b.repeat_hosp_pending}`, color: "#DC2626", bg: "#FEF2F2", bd: "#FECACA" });
                        if ((b.drg_apply_pending ?? 0) > 0) chips.push({ lbl: `DRG特单×${b.drg_apply_pending}`, color: "#059669", bg: "#ECFDF5", bd: "#A7F3D0" });
                        if ((b.self_pay_unsigned ?? 0) > 0) chips.push({ lbl: `未签告知×${b.self_pay_unsigned}`, color: "#D97706", bg: "#FFFBEB", bd: "#FDE68A" });
                      }
                      return chips.slice(0, 4).map((ch) => (
                        <span
                          key={ch.lbl}
                          onClick={
                            ch.onClick
                              ? (e) => {
                                  e.stopPropagation();
                                  ch.onClick?.();
                                }
                              : undefined
                          }
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            padding: "1px 6px",
                            borderRadius: 4,
                            color: ch.color,
                            background: ch.bg,
                            border: `1px solid ${ch.bd}`,
                            cursor: ch.onClick ? "pointer" : "default",
                          }}
                        >
                          {ch.lbl}
                        </span>
                      ));
                    })()}
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div className="tabular" style={{ fontSize: 12.5, fontWeight: 700 }}>
                      ¥{fmtMoney(p.total_amount)}
                    </div>
                    {Number(p.violation_amount) > 0 && (
                      <div className="tabular" style={{ fontSize: 11.5, color: "#dc2626" }}>
                        违规 ¥{fmtMoney(p.violation_amount)}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {!collapsed && (
        <>
          <PaginationBar compact total={total} page={encPage} pageSize={encPageSize} onPageChange={onPageChange} />
          <button
            type="button"
            className="va-btn va-btn-sm"
            style={{ width: "100%", borderRadius: 9, height: 32 }}
            onClick={onOpenPullModal}
          >
            从 HIS 主动拉取即审
          </button>
        </>
      )}
    </div>
  );
};
