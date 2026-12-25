import React from "react";
import { NavTarget } from "../../layout/AppShell";
import { DashboardData, fmtMoney, fmtPct } from "./dashboardTypes";

const MiniSparkline: React.FC<{ values: number[]; color: string; gradId: string }> = ({
  values,
  color,
  gradId
}) => {
  const clean = values.length >= 2 ? values : values.length === 1 ? [values[0], values[0]] : [1, 1];
  const w = 96;
  const h = 40;
  const pad = 3;
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = Math.max(1, max - min);
  const pts = clean.map((v, i) => {
    const x = pad + (i / Math.max(1, clean.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return [x, y] as const;
  });
  const line = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ flexShrink: 0 }} aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradId})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const KpiStrip: React.FC<{
  data: DashboardData | null;
  deptCode: string;
  onlyOpen: boolean;
  aiDisabled?: boolean;
  onNavigate: (target: NavTarget) => void;
}> = ({ data, deptCode, onlyOpen, onNavigate }) => {
  const deptParam = deptCode ? deptCode : undefined;
  const cc = data?.kpis.cost_control;
  const pre = data?.kpis.pre_order;
  const act = data?.action_summary;

  const violValues = (data?.trend_series || []).map((t) => Number(t.violation_amount) || 0);
  const deductValues = (data?.trend_series || []).map((t) => Number(t.deduct_amount) || 0);
  const hitValues = (data?.trend_series || []).map((t) => Number(t.finding_count) || 0);
  const closeValues = (data?.trend_series || []).map((t) => {
    const f = Number(t.finding_count) || 0;
    const v = Number(t.violation_amount) || 0;
    const d = Number(t.deduct_amount) || 0;
    return v > 0 ? Math.min(100, (d / v) * 100) : f > 0 ? 0 : 0;
  });

  const deltaPctRaw = cc?.violation_delta_pct;
  const deltaPctNum = deltaPctRaw !== null && deltaPctRaw !== undefined ? Number(deltaPctRaw) : null;
  const blockedCount = pre?.pre_discharge_blocked ?? act?.pre_discharge_pending ?? 0;
  const appealPending = act?.appeal_pending ?? data?.urgent_counts?.pending_appeals ?? 0;
  const closeRateNum = Number(cc?.close_rate ?? 0) * 100;

  const cardStyle: React.CSSProperties = {
    padding: "16px 18px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: 10,
    minWidth: 0
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 14 }}>
      {/* Card 1: 违规总金额 */}
      <div
        className="va-card"
        style={{ ...cardStyle, cursor: "pointer" }}
        onClick={() => onNavigate({ tab: "audit", deptCode: deptParam })}
      >
        <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748B" }}>违规总金额</div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
          <div className="tabular" style={{ fontSize: 28, fontWeight: 800, color: "#0F172A", lineHeight: 1.1, letterSpacing: "-0.5px" }}>
            {data ? fmtMoney(cc?.violation_amount, false) : "--"}
          </div>
          <MiniSparkline values={violValues} color="#0284C7" gradId="v5SpViol" />
        </div>
        <div>
          {deltaPctNum !== null ? (
            <span className={`va-pill ${deltaPctNum <= 0 ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
              {deltaPctNum <= 0 ? "↓" : "↑"} {Math.abs(deltaPctNum).toFixed(1)}% 环比
            </span>
          ) : (
            <span className="va-pill va-pill-slate" style={{ fontSize: 11, padding: "2px 8px" }}>
              {data ? (data.range_days === 0 ? "全量基线" : "无上期基准") : "等待数据"}
            </span>
          )}
        </div>
      </div>

      {/* Card 2: 阻断拦截病例 */}
      <div
        className="va-card"
        style={{ ...cardStyle, cursor: "pointer" }}
        onClick={() => onNavigate({ tab: "audit", queueFilter: "blocking", deptCode: deptParam })}
      >
        <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748B" }}>阻断拦截病例</div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
          <div className="tabular" style={{ fontSize: 28, fontWeight: 800, color: "#0F172A", lineHeight: 1.1, letterSpacing: "-0.5px" }}>
            {data ? blockedCount.toLocaleString("zh-CN") : "--"}
            <span style={{ fontSize: 13.5, fontWeight: 600, color: "#64748B", marginLeft: 4 }}>例</span>
          </div>
          <MiniSparkline values={hitValues} color="#D97706" gradId="v5SpBlock" />
        </div>
        <div>
          <span className={`va-pill ${appealPending > 0 ? "va-pill-amber" : "va-pill-emerald"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
            {data ? (appealPending > 0 ? `↑ ${appealPending} 例 待复核` : "无积压复核") : "等待数据"}
          </span>
        </div>
      </div>

      {/* Card 3: 审签闭环率 */}
      <div
        className="va-card"
        style={{ ...cardStyle, cursor: "pointer" }}
        onClick={() => onNavigate({ tab: "audit", queueFilter: "all", deptCode: deptParam })}
      >
        <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748B" }}>审签闭环率</div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
          <div className="tabular" style={{ fontSize: 28, fontWeight: 800, color: "#0F172A", lineHeight: 1.1, letterSpacing: "-0.5px" }}>
            {data ? fmtPct(cc?.close_rate) : "--"}
          </div>
          <MiniSparkline values={closeValues} color="#059669" gradId="v5SpClose" />
        </div>
        <div>
          <span className={`va-pill ${closeRateNum >= 80 ? "va-pill-emerald" : "va-pill-sky"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
            {data ? (onlyOpen ? "仅开放风险" : `已核销 ${(cc?.written_off_count ?? 0).toLocaleString("zh-CN")} 条`) : "等待数据"}
          </span>
        </div>
      </div>

      {/* Card 4: 核减挽回金额 */}
      <div
        className="va-card"
        style={{ ...cardStyle, cursor: "pointer" }}
        onClick={() => onNavigate({ tab: "audit", deptCode: deptParam })}
      >
        <div style={{ fontSize: 12.5, fontWeight: 600, color: "#64748B" }}>核减挽回金额</div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 8 }}>
          <div className="tabular" style={{ fontSize: 28, fontWeight: 800, color: "#0F172A", lineHeight: 1.1, letterSpacing: "-0.5px" }}>
            {data ? fmtMoney(cc?.deduct_amount, false) : "--"}
          </div>
          <MiniSparkline values={deductValues} color="#2563EB" gradId="v5SpDeduct" />
        </div>
        <div>
          <span className="va-pill va-pill-blue" style={{ fontSize: 11, padding: "2px 8px" }}>
            {data ? `明细 ${(cc?.finding_count ?? 0).toLocaleString("zh-CN")} 条` : "等待数据"}
          </span>
        </div>
      </div>
    </div>
  );
};
