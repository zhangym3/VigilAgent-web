import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Info, RefreshCw } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { GovernanceBanner, NavTarget } from "../../layout/AppShell";
import { useAuth } from "../../shell/AuthContext";
import { APPROVAL_CATEGORIES } from "../audit-workbench/auditTypes";
import { ConsortiumOverviewPanel } from "./ConsortiumOverviewPanel";
import { KpiStrip } from "./KpiStrip";
import { RuleUnknownAlertCard } from "../../components/dashboard/RuleUnknownAlertCard";
import { DashboardData, DeptOption, RangeOption, fmtMoney } from "./dashboardTypes";

const RANGE_OPTIONS: Array<{ value: RangeOption; label: string }> = [
  { value: 1, label: "今日" },
  { value: 7, label: "近7天" },
  { value: 30, label: "近30天" },
  { value: 90, label: "本季" },
  { value: 0, label: "全部" }
];

const DONUT_COLORS = ["#0284C7", "#4F46E5", "#F59E0B", "#10B981"];

const SEV_LABEL: Record<string, string> = {
  block: "阻断级违规",
  self_pay: "建议转自费",
  confirm: "需人工确认",
  warn: "规范提醒",
  info: "信息提示",
  advisory: "AI辅助线索"
};

function buildSmoothPath(pts: Array<readonly [number, number]>): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  return d;
}

export const Dashboard: React.FC<{
  gov?: GovernanceBanner;
  onNavigate: (target: NavTarget) => void;
}> = ({ onNavigate }) => {
  const { activeOrgId, isConsortiumAggregate, canViewAll, accessibleOrgs, switchActiveOrg } = useAuth();
  const [rangeDays, setRangeDays] = useState<RangeOption>(30);
  const [visitType, setVisitType] = useState<"" | "10" | "20">("");
  const [deptCode, setDeptCode] = useState("");
  const [excludeSelfPayNotice, setExcludeSelfPayNotice] = useState(true);
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [caliberOpen, setCaliberOpen] = useState(false);
  const [trendMode, setTrendMode] = useState<"amount" | "track">("amount");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const [depts, setDepts] = useState<DeptOption[]>([]);
  const [data, setData] = useState<DashboardData | null>(null);
  const [approvalCats, setApprovalCats] = useState<Array<{ key: string; label: string; color: string; pending_count: number; overdue_count: number }>>([]);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState("");
  const [err, setErr] = useState("");

  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [chartW, setChartW] = useState(560);
  const [chartH, setChartH] = useState(250);

  useEffect(() => {
    if (isConsortiumAggregate) return;
    void apiFetch<DeptOption[]>("/api/v1/audit/depts?scope=all")
      .then((rows) => setDepts(rows || []))
      .catch(() => setDepts([]));
    void apiFetch<{ categories?: Array<{ key: string; label: string; color: string; pending_count: number; overdue_count: number }> }>("/api/v1/approvals/inbox?page_size=1")
      .then((res) => setApprovalCats(res?.categories || []))
      .catch(() => setApprovalCats([]));
  }, [activeOrgId, isConsortiumAggregate]);

  const loadDashboard = useCallback(
    async (forceRefresh = false) => {
      if (isConsortiumAggregate) return;
      setLoading(true);
      setErr("");
      try {
        const qs = new URLSearchParams({
          range_days: String(rangeDays),
          exclude_self_pay_notice: String(excludeSelfPayNotice),
          only_open: String(onlyOpen),
          include_legacy: "false"
        });
        if (visitType) qs.set("visit_type", visitType);
        if (deptCode) qs.set("dept_code", deptCode);
        if (forceRefresh) qs.set("refresh", "true");
        const res = await apiFetch<DashboardData>(`/api/v1/analytics/dashboard?${qs.toString()}`);
        setData(res);
        const now = new Date();
        const pad = (n: number) => String(n).padStart(2, "0");
        setLastUpdated(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "加载风控驾驶舱数据失败");
      } finally {
        setLoading(false);
      }
    },
    [rangeDays, visitType, deptCode, excludeSelfPayNotice, onlyOpen, activeOrgId, isConsortiumAggregate]
  );

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      setChartW(Math.max(420, Math.min(1400, Math.floor(el.clientWidth || 560))));
      setChartH(Math.max(230, Math.min(320, Math.floor(el.clientHeight || 250))));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [data?.trend_series?.length]);

  const series = data?.trend_series || [];
  const isAmount = trendMode === "amount";
  const W = chartW;
  const H = chartH;
  const padL = 56;
  const padR = 18;
  const padT = 18;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = series.length;
  const maxVal =
    Math.max(
      10,
      ...series.map((s) =>
        isAmount
          ? Math.max(Number(s.violation_amount) || 0, Number(s.deduct_amount) || 0)
          : (s.deterministic_hits ?? s.finding_count) + (s.ai_hits ?? 0)
      )
    ) * 1.15;

  const xFor = (i: number) => (n <= 1 ? padL + plotW / 2 : padL + (i / Math.max(1, n - 1)) * plotW);
  const yFor = (v: number) => padT + plotH - (v / maxVal) * plotH;

  const pViol = series.map((s, i) => [xFor(i), yFor(isAmount ? Number(s.violation_amount) || 0 : s.deterministic_hits ?? s.finding_count)] as const);
  const pDed = series.map((s, i) => [xFor(i), yFor(isAmount ? Number(s.deduct_amount) || 0 : s.ai_hits ?? 0)] as const);
  const violLine = buildSmoothPath(pViol);
  const dedLine = buildSmoothPath(pDed);
  const violArea = pViol.length ? `${violLine} L${pViol[n - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} L${pViol[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z` : "";
  const dedArea = pDed.length ? `${dedLine} L${pDed[n - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} L${pDed[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z` : "";

  const hovered = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : null;
  const hoveredX = hoverIdx !== null && pViol[hoverIdx] ? pViol[hoverIdx][0] : 0;

  // Donut breakdown: prefer violation_type_breakdown, fallback to severity_breakdown
  const breakdown = useMemo(() => {
    const vtb = data?.violation_type_breakdown || [];
    if (vtb.length > 0) {
      return vtb.slice(0, 4).map((b) => ({
        label: b.label,
        count: b.count,
        violation_amount: b.violation_amount,
        pct: b.pct
      }));
    }
    const sev = data?.severity_breakdown || [];
    const total = sev.reduce((acc, s) => acc + s.count, 0);
    return sev.slice(0, 4).map((s) => ({
      label: SEV_LABEL[s.severity] || s.severity,
      count: s.count,
      violation_amount: s.violation_amount,
      pct: total > 0 ? ((s.count / total) * 100).toFixed(1) : "0.0"
    }));
  }, [data]);
  const totalBreakdown = breakdown.reduce((acc, b) => acc + b.count, 0);

  // Dept top 5
  const deptTop5 = useMemo(() => {
    const raw =
      data?.dept_ranking && data.dept_ranking.length > 0
        ? data.dept_ranking
        : (data?.dept_top5 || []).map((d) => ({
            dept_code: d.dept_name,
            dept_name: d.dept_name,
            finding_count: d.finding_count,
            violation_amount: d.violation_amount,
            block_case_count: 0,
            drg_overrun_amount: "0"
          }));
    return [...raw]
      .sort((a, b) => (Number(b.violation_amount) || 0) - (Number(a.violation_amount) || 0))
      .slice(0, 5);
  }, [data]);
  const maxDeptAmt = Math.max(1, ...deptTop5.map((d) => Number(d.violation_amount) || 0));

  // Urgent todos
  const preBlocked = data?.urgent_counts?.pre_discharge_blocked ?? data?.action_summary?.pre_discharge_pending ?? 0;
  const appealCount = data?.urgent_counts?.pending_appeals ?? data?.action_summary?.appeal_pending ?? 0;
  const lintCount = data?.urgent_counts?.open_lint_count ?? data?.platform_health?.wiki?.open_lint_count ?? 0;
  const urgentItemsCount = (preBlocked > 0 ? 1 : 0) + (appealCount > 0 ? 1 : 0) + (lintCount > 0 ? 1 : 0);

  const latestSc = data?.latest_self_check;
  const scPct = Math.min(100, Math.max(0, latestSc?.progress_pct ?? 0));

  const rangeLabel = RANGE_OPTIONS.find((r) => r.value === rangeDays)?.label || `近${rangeDays}天`;
  const activeDeptName = depts.find((d) => d.dept_code === deptCode)?.dept_name || deptCode;
  const showHistoryHint =
    rangeDays > 0 &&
    data?.meta?.has_data_in_range === false &&
    (data?.meta?.total_history_findings ?? 0) > 0;

  const exportReport = () => {
    const lines = [
      "维度,指标,数值",
      `时间窗口,范围,${rangeLabel}`,
      `核心KPI,违规总金额,${data?.kpis.cost_control.violation_amount ?? "0"}`,
      `核心KPI,核减挽回金额,${data?.kpis.cost_control.deduct_amount ?? "0"}`,
      `核心KPI,审签闭环率,${data?.kpis.cost_control.close_rate ?? "0"}`,
      `核心KPI,阻断拦截病例,${preBlocked}`,
      ...deptTop5.map((d, i) => `科室TOP5,${i + 1}. ${d.dept_name},${d.violation_amount}`)
    ];
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vigilagent_risk_report_${rangeDays}d.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (isConsortiumAggregate) {
    return (
      <div className="va-page-fill">
        <ConsortiumOverviewPanel
          rangeDays={rangeDays}
          onRangeDaysChange={setRangeDays}
          onNavigate={onNavigate}
        />
      </div>
    );
  }

  return (
    <div className="va-page-fill">
      {/* Row 0: Single-Row v5 Filter Bar */}
      <div
        className="va-card"
        style={{
          padding: "10px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="va-seg" role="tablist" aria-label="时间窗口">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`va-seg-btn ${rangeDays === opt.value ? "active" : ""}`}
                onClick={() => setRangeDays(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="va-seg" role="tablist" aria-label="就诊场景">
            {([
              ["", "全院"],
              ["20", "住院"],
              ["10", "门诊"]
            ] as const).map(([val, lbl]) => (
              <button
                key={lbl}
                type="button"
                className={`va-seg-btn ${visitType === val ? "active-white" : ""}`}
                onClick={() => setVisitType(val)}
              >
                {lbl}
              </button>
            ))}
          </div>

          <select
            className="select"
            style={{ width: "auto", minWidth: 112, height: 32, padding: "0 10px", fontSize: 12.5, borderRadius: 8 }}
            value={deptCode}
            onChange={(e) => setDeptCode(e.target.value)}
          >
            <option value="">全部科室</option>
            {depts.map((d) => (
              <option key={d.dept_code} value={d.dept_code}>
                {d.dept_name}
              </option>
            ))}
          </select>

          <label className="va-switch">
            <input
              type="checkbox"
              checked={excludeSelfPayNotice}
              onChange={(e) => setExcludeSelfPayNotice(e.target.checked)}
            />
            <span className="va-switch-track" />
            <span>排除自费告知</span>
          </label>

          <label className="va-switch">
            <input
              type="checkbox"
              checked={onlyOpen}
              onChange={(e) => setOnlyOpen(e.target.checked)}
            />
            <span className="va-switch-track" />
            <span>仅看未销账</span>
          </label>

          {deptCode && (
            <button
              type="button"
              className="va-pill va-pill-sky"
              style={{ cursor: "pointer" }}
              onClick={() => setDeptCode("")}
            >
              {activeDeptName} ✕
            </button>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: "#64748B" }} className="tabular">
            {lastUpdated ? `数据截止 ${lastUpdated}` : "待连接后端"}
            {data?.latency_ms ? ` · ${data.latency_ms}ms` : ""}
          </span>
          <button
            type="button"
            className="va-btn va-btn-sm"
            style={{ border: 0, background: "transparent", color: "#0284C7" }}
            onClick={() => setCaliberOpen((v) => !v)}
          >
            <Info size={13} /> 口径
          </button>
          <button type="button" className="va-btn va-btn-sm" onClick={() => void loadDashboard(true)} disabled={loading}>
            <RefreshCw size={12} /> {loading ? "刷新" : "刷新"}
          </button>
          <button type="button" className="va-btn va-btn-sm" onClick={exportReport}>
            <Download size={13} /> 导出报告
          </button>
          {canViewAll && accessibleOrgs.length > 1 && (
            <button
              type="button"
              className="va-btn va-btn-sm"
              style={{ borderColor: "#7DD3FC", background: "#F0F9FF", color: "#0369A1", fontWeight: 700 }}
              onClick={() => void switchActiveOrg("ALL")}
            >
              医共体全局对比
            </button>
          )}
        </div>
      </div>

      {caliberOpen && (
        <div
          className="va-card"
          style={{
            padding: "10px 14px",
            background: "#F0F9FF",
            borderColor: "#BAE6FD",
            fontSize: 12.5,
            color: "#0C4A6E",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12
          }}
        >
          <span>
            <strong>统计口径：</strong>默认排除历史放行记录与无规则告警；勾选「排除自费告知」进一步剔除常规签收记录；全部金额采用 <code>Decimal</code> 精度。
          </span>
          <button type="button" className="va-btn va-btn-sm" onClick={() => setCaliberOpen(false)}>收起</button>
        </div>
      )}

      {err && (
        <div
          className="va-card"
          style={{
            padding: "9px 14px",
            background: "#FEF2F2",
            borderColor: "#FECACA",
            color: "#B91C1C",
            fontSize: 12.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>{err}</span>
          <button type="button" onClick={() => setErr("")} style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}>✕</button>
        </div>
      )}

      {showHistoryHint && (
        <div
          className="va-card"
          style={{
            padding: "9px 14px",
            background: "#F0F9FF",
            borderColor: "#BAE6FD",
            fontSize: 12.5,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>
            {rangeLabel}暂无违规明细，全库共有{" "}
            <strong className="tabular">{(data?.meta?.total_history_findings ?? 0).toLocaleString("zh-CN")}</strong> 条历史有效违规记录。
          </span>
          <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => setRangeDays(0)}>
            查看全部历史
          </button>
        </div>
      )}

      {/* Row 1: 4 Clean v5 KPI Cards */}
      <KpiStrip data={data} deptCode={deptCode} onlyOpen={onlyOpen} onNavigate={onNavigate} />

      {/* Prominent 7-Category Approval Quick Bar */}
      <div className="va-card" style={{ padding: "8px 12px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginRight: 2 }}>8类审核待审速览</span>
        {(approvalCats.length > 0 ? approvalCats : APPROVAL_CATEGORIES.map((c) => ({ key: c.key, label: c.label, color: c.color, pending_count: 0, overdue_count: 0 }))).map((c) => {
          const def = APPROVAL_CATEGORIES.find((x) => x.key === c.key);
          const hasTodo = c.pending_count > 0;
          return (
            <button
              key={c.key}
              type="button"
              onClick={() => {
                if (c.key === "fixed_appr" || c.key === "repeat_hospitalization" || c.key === "special_item_quota") {
                  onNavigate({ tab: "audit", subTab: "ledgers" });
                } else if (c.key === "pre_order_force") {
                  onNavigate({ tab: "audit", subTab: "workbench", queueFilter: "pre_order", scene: "pre_order" });
                } else if (c.key === "mid_appeal" || c.key === "self_to_insur") {
                  onNavigate({ tab: "audit", subTab: "workbench", queueFilter: "appealing" });
                } else {
                  onNavigate({ tab: "audit", subTab: "workbench" });
                }
              }}
              style={{
                border: `1px solid ${hasTodo ? def?.border || "#CBD5E1" : "#E2E8F0"}`,
                background: hasTodo ? def?.bg || "#F8FAFC" : "#F8FAFC",
                color: hasTodo ? c.color : "#64748B",
                borderRadius: 999,
                padding: "3px 10px",
                fontSize: 11.5,
                fontWeight: hasTodo ? 700 : 500,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
              }}
            >
              <span style={{ width: 6, height: 6, borderRadius: "50%", background: hasTodo ? c.color : "#CBD5E1" }} />
              <span>{c.label}</span>
              <strong className="tabular">{c.pending_count}</strong>
              {c.overdue_count > 0 && <span style={{ color: "#DC2626", fontSize: 10 }}>超时{c.overdue_count}</span>}
            </button>
          );
        })}
      </div>

      {/* Row 2: 3-Column Bento (Trend | Donut | Urgent Todos) */}
      <div style={{ display: "grid", gridTemplateColumns: "1.45fr 1.05fr 0.92fr", gap: 14, alignItems: "stretch", flex: "1 1 350px", minHeight: 330, maxHeight: 400 }}>
        {/* Left: Smooth Dual-Area Trend Chart */}
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, minHeight: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
            <div>
              <div className="va-card-title">{rangeLabel}风险与核减趋势</div>
              <div className="va-card-sub">
                {isAmount
                  ? `按自然日聚合 · ${maxVal >= 10000 ? "万元" : "元"}（Y轴升序）`
                  : "第一重硬规则 vs 第二重 AI 线索"}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
                <i style={{ width: 10, height: 3, borderRadius: 2, background: "#0284C7", display: "inline-block" }} />
                {isAmount ? "违规触发金额" : "硬规则命中"}
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
                <i style={{ width: 10, height: 3, borderRadius: 2, background: "#059669", display: "inline-block" }} />
                {isAmount ? "闭环核减金额" : "AI线索"}
              </span>
              <div className="va-seg" style={{ padding: 2 }}>
                <button type="button" className={`va-seg-btn ${isAmount ? "active-white" : ""}`} style={{ height: 22, padding: "0 8px", fontSize: 11 }} onClick={() => setTrendMode("amount")}>金额</button>
                <button type="button" className={`va-seg-btn ${!isAmount ? "active-white" : ""}`} style={{ height: 22, padding: "0 8px", fontSize: 11 }} onClick={() => setTrendMode("track")}>双轨</button>
              </div>
            </div>
          </div>

          <div ref={chartWrapRef} style={{ flex: 1, display: "flex", flexDirection: "column", position: "relative", minHeight: 230 }}>
            {series.length > 0 ? (
              <>
                <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: H, display: "block" }} onMouseLeave={() => setHoverIdx(null)}>
                  <defs>
                    <linearGradient id="v5TrendBlue" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#0284C7" stopOpacity="0.18" />
                      <stop offset="100%" stopColor="#0284C7" stopOpacity="0.01" />
                    </linearGradient>
                    <linearGradient id="v5TrendGreen" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#059669" stopOpacity="0.20" />
                      <stop offset="100%" stopColor="#059669" stopOpacity="0.01" />
                    </linearGradient>
                  </defs>
                  {[0, 0.25, 0.5, 0.75, 1].map((t) => {
                    const y = padT + plotH * (1 - t);
                    const val = maxVal * t;
                    const label = isAmount ? (val >= 10000 ? `¥${(val / 10000).toFixed(0)}万` : `¥${Math.round(val)}`) : `${Math.round(val)}`;
                    return (
                      <g key={t}>
                        <line x1={padL} x2={W - padR} y1={y} y2={y} stroke="#EEF2F6" strokeWidth="1" />
                        <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10.5" fill="#94A3B8">
                          {label}
                        </text>
                      </g>
                    );
                  })}
                  <path d={violArea} fill="url(#v5TrendBlue)" />
                  <path d={dedArea} fill="url(#v5TrendGreen)" />
                  <path d={violLine} fill="none" stroke="#0284C7" strokeWidth="2.6" strokeLinecap="round" />
                  <path d={dedLine} fill="none" stroke="#059669" strokeWidth="2.3" strokeLinecap="round" />
                  {hoverIdx !== null && pViol[hoverIdx] && (
                    <line x1={hoveredX} x2={hoveredX} y1={padT} y2={padT + plotH} stroke="#94A3B8" strokeDasharray="3 3" strokeWidth="1" />
                  )}
                  {series.map((s, i) => {
                    const showTick = n <= 6 || i === 0 || i === n - 1 || i % Math.ceil(n / 5) === 0;
                    return (
                      <g key={s.date}>
                        {showTick && (
                          <text x={xFor(i)} y={H - 8} textAnchor="middle" fontSize="10.5" fill="#94A3B8">
                            {s.date.slice(5)}
                          </text>
                        )}
                        <rect
                          x={xFor(i) - Math.max(8, plotW / Math.max(1, n * 2))}
                          y={padT}
                          width={Math.max(16, plotW / Math.max(1, n))}
                          height={plotH}
                          fill="transparent"
                          onMouseEnter={() => setHoverIdx(i)}
                        />
                        {hoverIdx === i && (
                          <>
                            <circle cx={pViol[i][0]} cy={pViol[i][1]} r="4.5" fill="#0284C7" stroke="#FFFFFF" strokeWidth="2" />
                            <circle cx={pDed[i][0]} cy={pDed[i][1]} r="4" fill="#059669" stroke="#FFFFFF" strokeWidth="2" />
                          </>
                        )}
                      </g>
                    );
                  })}
                </svg>
                {hovered && (
                  <div
                    style={{
                      position: "absolute",
                      top: 8,
                      left: `${Math.min(72, Math.max(10, (hoveredX / W) * 100))}%`,
                      transform: "translateX(-50%)",
                      background: "#0F172A",
                      color: "#FFFFFF",
                      padding: "7px 12px",
                      borderRadius: 9,
                      fontSize: 11.5,
                      pointerEvents: "none",
                      boxShadow: "0 8px 20px rgba(15,23,42,.24)",
                      whiteSpace: "nowrap"
                    }}
                  >
                    <div style={{ color: "#94A3B8", fontSize: 10.5 }}>{hovered.date}</div>
                    <div className="tabular" style={{ fontWeight: 700, marginTop: 2 }}>
                      {isAmount
                        ? `触发 ${fmtMoney(hovered.violation_amount)} · 核减 ${fmtMoney(hovered.deduct_amount)}`
                        : `硬规则 ${hovered.deterministic_hits ?? hovered.finding_count} · AI ${hovered.ai_hits ?? 0}`}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div style={{ flex: 1, minHeight: 228, display: "flex", alignItems: "center", justifyContent: "center", color: "#94A3B8", fontSize: 13, background: "#F8FAFC", borderRadius: 10, border: "1px dashed #E2E8F0" }}>
                {data ? "当前筛选窗口暂无趋势数据" : "连接后端后展示实时风险与核减趋势"}
              </div>
            )}
          </div>
        </div>

        {/* Center: Donut Breakdown */}
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0, minHeight: 0 }}>
          <div>
            <div className="va-card-title">违规类型构成</div>
            <div className="va-card-sub">{rangeLabel}触发条目占比</div>
          </div>

          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", padding: "2px 0", flex: 1, minHeight: 0 }}>
            <svg width="172" height="172" viewBox="0 0 140 140" style={{ display: "block", maxHeight: "100%" }}>
              <circle cx="70" cy="70" r="50" fill="none" stroke="#F1F5F9" strokeWidth="18" />
              {(() => {
                const circ = 2 * Math.PI * 50;
                let offset = 0;
                return breakdown.map((b, idx) => {
                  if (totalBreakdown === 0) return null;
                  const len = (b.count / totalBreakdown) * circ;
                  const seg = (
                    <circle
                      key={b.label}
                      cx="70"
                      cy="70"
                      r="50"
                      fill="none"
                      stroke={DONUT_COLORS[idx % DONUT_COLORS.length]}
                      strokeWidth="18"
                      strokeDasharray={`${Math.max(2, len - 2.5)} ${circ}`}
                      strokeDashoffset={-offset}
                      transform="rotate(-90 70 70)"
                    />
                  );
                  offset += len;
                  return seg;
                });
              })()}
              <text x="70" y="66" textAnchor="middle" fontSize="22" fontWeight="800" fill="#0F172A">
                {data ? totalBreakdown.toLocaleString("zh-CN") : "--"}
              </text>
              <text x="70" y="84" textAnchor="middle" fontSize="11" fill="#64748B">
                违规总条目
              </text>
            </svg>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            {breakdown.length > 0 ? (
              breakdown.map((b, idx) => {
                const pctNum = Math.min(100, Math.max(0, Number(b.pct) || 0));
                const color = DONUT_COLORS[idx % DONUT_COLORS.length];
                return (
                  <div key={b.label} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, fontSize: 12 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 7, color: "#334155", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <i style={{ width: 9, height: 9, borderRadius: 3, background: color, display: "inline-block", flexShrink: 0 }} />
                        <span title={b.label} style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{b.label}</span>
                      </span>
                      <span className="tabular" style={{ display: "inline-flex", alignItems: "center", gap: 8, whiteSpace: "nowrap", flexShrink: 0 }}>
                        <span style={{ color: "#64748B", fontSize: 11.5 }}>{b.count.toLocaleString("zh-CN")} 条</span>
                        <span style={{ color: "#475569", fontSize: 11.5 }}>{fmtMoney(b.violation_amount)}</span>
                        <strong style={{ color: "#0F172A", minWidth: 40, textAlign: "right" }}>{b.pct}%</strong>
                      </span>
                    </div>
                    <div style={{ height: 3, borderRadius: 999, background: "#F1F5F9", overflow: "hidden" }}>
                      <div style={{ width: `${pctNum}%`, height: "100%", borderRadius: 999, background: color }} />
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ textAlign: "center", fontSize: 12, color: "#94A3B8", padding: "6px 0" }}>
                暂无构成明细
              </div>
            )}
          </div>
        </div>

        {/* Right: Urgent Todo Supervision */}
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, minHeight: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div className="va-card-title">闭环待办督办</div>
            <span className="va-pill va-pill-red" style={{ fontSize: 11 }}>{urgentItemsCount} 项待处理</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 9, flex: 1, minHeight: 0 }}>
            <div
              onClick={() => onNavigate({ tab: "audit", queueFilter: "pre_discharge", deptCode: deptCode || undefined })}
              style={{
                flex: 1,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "11px 13px",
                borderRadius: 10,
                border: "1px solid #E6EAF2",
                borderLeft: "3.5px solid #DC2626",
                background: "#FFFFFF",
                cursor: "pointer"
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>预出院阻断待放行</div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>需审签放行或转自费确认</div>
              </div>
              <span className="tabular" style={{ fontSize: 13.5, fontWeight: 800, color: "#DC2626", whiteSpace: "nowrap" }}>
                {preBlocked} 例 →
              </span>
            </div>

            <div
              onClick={() => onNavigate({ tab: "audit", queueFilter: "appealing", deptCode: deptCode || undefined })}
              style={{
                flex: 1,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "11px 13px",
                borderRadius: 10,
                border: "1px solid #E6EAF2",
                borderLeft: "3.5px solid #D97706",
                background: "#FFFFFF",
                cursor: "pointer"
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>待复核申诉病例</div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>临床已提交依据待审核员裁决</div>
              </div>
              <span className="tabular" style={{ fontSize: 13.5, fontWeight: 800, color: "#D97706", whiteSpace: "nowrap" }}>
                {appealCount} 例 →
              </span>
            </div>

            <div
              onClick={() => onNavigate({ tab: "wiki", subTab: "lint" })}
              style={{
                flex: 1,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "11px 13px",
                borderRadius: 10,
                border: "1px solid #E6EAF2",
                borderLeft: "3.5px solid #059669",
                background: "#FFFFFF",
                cursor: "pointer"
              }}
            >
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>政策冲突体检待消警</div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>来自 医保政策 Wiki</div>
              </div>
              <span className="tabular" style={{ fontSize: 13.5, fontWeight: 800, color: "#059669", whiteSpace: "nowrap" }}>
                {lintCount} 项 →
              </span>
            </div>
          </div>

          <div
            style={{
              background: "#F0F9FF",
              border: "1px solid #BAE6FD",
              borderRadius: 9,
              padding: "9px 12px",
              fontSize: 11.5,
              color: "#0369A1",
              lineHeight: 1.5
            }}
          >
            <strong>提示：</strong>点击任意督办项可一键钻取至对应模块预筛选队列。
          </div>
        </div>
      </div>

      {/* Row 3: 2-Column Bottom (Dept Top 5 | Self-Check Progress) */}
      <div style={{ display: "grid", gridTemplateColumns: "1.22fr 1fr", gap: 14, alignItems: "stretch" }}>
        {/* Dept Top 5 Horizontal Bars */}
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div className="va-card-title">科室违规金额 TOP 5</div>
            <span className="va-card-sub">按累计金额降序</span>
          </div>

          {deptTop5.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 11 }}>
              {deptTop5.map((d, idx) => {
                const amt = Number(d.violation_amount) || 0;
                const pct = Math.max(4, (amt / maxDeptAmt) * 100);
                const selected = deptCode === d.dept_code;
                return (
                  <div
                    key={d.dept_code}
                    onClick={() => setDeptCode(selected ? "" : d.dept_code)}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "126px minmax(0, 1fr) 138px",
                      alignItems: "center",
                      gap: 12,
                      cursor: "pointer"
                    }}
                  >
                    <span title={d.dept_name} style={{ fontSize: 12.5, fontWeight: selected ? 800 : 600, color: selected ? "#0284C7" : "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {idx + 1}. {d.dept_name}
                    </span>
                    <div style={{ height: 10, borderRadius: 999, background: "#F1F5F9", overflow: "hidden" }}>
                      <div
                        style={{
                          height: "100%",
                          width: `${pct}%`,
                          borderRadius: 999,
                          background: selected ? "#0369A1" : "linear-gradient(90deg, #0284C7, #38BDF8)",
                          transition: "width 0.3s ease"
                        }}
                      />
                    </div>
                    <span className="tabular" style={{ textAlign: "right", fontSize: 12.5, fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>
                      <span style={{ color: "#64748B", fontWeight: 500, fontSize: 11.5, marginRight: 8 }}>{d.finding_count} 条</span>
                      {fmtMoney(d.violation_amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ padding: "24px 0", textAlign: "center", color: "#94A3B8", fontSize: 12.5 }}>
              {data ? "当前筛选下暂无科室违规排行" : "等待后端返回科室排行"}
            </div>
          )}
        </div>

        {/* Self-Check Progress Summary Card */}
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
            <div>
              <div className="va-card-title">专项飞检自查进度</div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>
                {latestSc?.plan_name || "暂无执行中的飞检计划"}
              </div>
              <div className="va-card-sub" style={{ marginTop: 2 }}>
                {latestSc
                  ? `累计计划 ${data?.kpis.self_check.plan_count ?? 0} 个 · 硬规则命中 ${latestSc.rule_hits} 条 · AI线索 ${latestSc.ai_advisory_hits} 条`
                  : "点击右下角进入专项飞检自查发起回溯批跑"}
              </div>
            </div>
            <span className={`va-pill ${latestSc?.status === "running" ? "va-pill-sky" : latestSc?.status === "completed" ? "va-pill-emerald" : "va-pill-slate"}`}>
              {latestSc?.status === "running" ? "● 批跑中" : latestSc?.status === "completed" ? "已完成" : latestSc?.status || "空闲"}
            </span>
          </div>

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>
                已扫描 <strong className="tabular">{(latestSc?.processed_encounters ?? 0).toLocaleString("zh-CN")}</strong> / {(latestSc?.total_encounters ?? 0).toLocaleString("zh-CN")} 份病历
              </span>
              <span className="tabular" style={{ fontWeight: 800, color: "#0284C7" }}>{scPct}%</span>
            </div>
            <div style={{ height: 10, borderRadius: 999, background: "#F1F5F9", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${scPct}%`,
                  borderRadius: 999,
                  background: "linear-gradient(90deg, #0284C7, #38BDF8)",
                  transition: "width 0.3s ease"
                }}
              />
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 12, color: "#64748B" }}>
              命中疑似 <strong className="tabular" style={{ color: "#DC2626" }}>{latestSc ? latestSc.rule_hits + latestSc.ai_advisory_hits : 0}</strong> 条
            </span>
            <button
              type="button"
              className="va-btn va-btn-sm"
              onClick={() => onNavigate({ tab: "risk_dashboard", subTab: "self_check" })}
            >
              查看进度明细 →
            </button>
          </div>
        </div>
      </div>

      {/* Row 4: Verified Rule 7/30-Day UNKNOWN Idle-Rate Monitoring (Phase 4 additive) */}
      <RuleUnknownAlertCard onNavigate={onNavigate} />
    </div>
  );
};
