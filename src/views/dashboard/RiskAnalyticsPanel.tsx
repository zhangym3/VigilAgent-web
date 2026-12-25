import React, { useEffect, useRef, useState } from "react";
import { NavTarget } from "../../layout/AppShell";
import { DashboardData, DeptRankItem, fmtMoney } from "./dashboardTypes";

const SEV_META: Record<string, { label: string; color: string }> = {
  block: { label: "硬阻断 (block)", color: "#dc2626" },
  self_pay: { label: "转自费 (self_pay)", color: "#d97706" },
  confirm: { label: "需确认 (confirm)", color: "#2563eb" },
  warn: { label: "提醒 (warn)", color: "#06b6d4" },
  info: { label: "提示 (info)", color: "#64748b" },
  advisory: { label: "AI线索 (advisory)", color: "#7c3aed" }
};

const CAT_COLORS = ["#2563eb", "#7c3aed", "#06b6d4", "#059669", "#d97706"];

export const RiskAnalyticsPanel: React.FC<{
  data: DashboardData | null;
  selectedDept: string;
  rangeLabel: string;
  aiDisabled: boolean;
  onSelectDept: (deptCode: string) => void;
  onNavigate: (target: NavTarget) => void;
}> = ({ data, selectedDept, rangeLabel, aiDisabled, onSelectDept, onNavigate }) => {
  const [trendMode, setTrendMode] = useState<"amount" | "track">("amount");
  const [deptSort, setDeptSort] = useState<"amount" | "block">("amount");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const chartWrapRef = useRef<HTMLDivElement | null>(null);
  const [chartW, setChartW] = useState(720);

  useEffect(() => {
    const el = chartWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      const next = Math.max(520, Math.min(1200, Math.floor(el.clientWidth || 720)));
      setChartW(next);
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [data?.trend_series?.length]);

  const series = data?.trend_series || [];
  const sevList = data?.severity_breakdown || [];
  const catList = data?.category_top5 || [];

  // Trend chart geometry (responsive to container width to prevent wide-screen blank margins)
  const W = chartW;
  const H = 214;
  const padL = 68;
  const padR = 26;
  const padT = 16;
  const padB = 30;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = series.length;

  const isAmount = trendMode === "amount";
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

  const pViol = series.map((s, i) => [xFor(i), yFor(Number(s.violation_amount) || 0)] as const);
  const pDed = series.map((s, i) => [xFor(i), yFor(Number(s.deduct_amount) || 0)] as const);
  const violLine = pViol.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  const violArea =
    pViol.length > 0
      ? `${violLine} L${pViol[n - 1][0].toFixed(1)},${(padT + plotH).toFixed(1)} L${pViol[0][0].toFixed(1)},${(padT + plotH).toFixed(1)} Z`
      : "";
  const dedLine = pDed.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");

  const hovered = hoverIdx !== null && series[hoverIdx] ? series[hoverIdx] : null;
  const hoveredSvgX = hoverIdx !== null ? (isAmount ? xFor(hoverIdx) : padL + (plotW / Math.max(1, n)) * (hoverIdx + 0.5)) : 0;
  const hoverPct = Math.min(84, Math.max(8, (hoveredSvgX / W) * 100));

  // Severity breakdown
  const totalSevCount = Math.max(1, sevList.reduce((acc, s) => acc + s.count, 0));
  const maxCatAmt = Math.max(1, ...catList.map((c) => Number(c.violation_amount) || 0));

  // Department ranking Top 8
  const rawDepts: DeptRankItem[] =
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

  const sortedDepts = [...rawDepts].sort((a, b) => {
    if (deptSort === "block") return b.block_case_count - a.block_case_count;
    return (Number(b.violation_amount) || 0) - (Number(a.violation_amount) || 0);
  });

  const maxDeptVal = Math.max(
    1,
    ...sortedDepts.map((d) =>
      deptSort === "block"
        ? d.block_case_count
        : Number(d.violation_amount) || 0
    )
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
      {/* Upper: Interactive Dual-Track Trend Chart */}
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              {isAmount ? `控费与违规金额趋势（${rangeLabel}）` : `双轨规则命中趋势（${rangeLabel}）`}
            </h3>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              悬停节点查看当日病例数、金额与双轨命中明细
            </div>
          </div>
          <div className="dash-seg">
            <button type="button" className={`dash-seg-btn ${isAmount ? "active" : ""}`} onClick={() => setTrendMode("amount")}>
              金额趋势
            </button>
            <button type="button" className={`dash-seg-btn ${!isAmount ? "active" : ""}`} onClick={() => setTrendMode("track")}>
              双轨命中
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 12, color: "var(--text-sub)", flexWrap: "wrap" }}>
          {isAmount ? (
            <>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 12, height: 3, borderRadius: 2, background: "#2563eb", display: "inline-block" }} />
                违规金额
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 12, height: 3, borderRadius: 2, background: "#059669", display: "inline-block" }} />
                预计/实际挽损
              </span>
            </>
          ) : (
            <>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: "#2563eb", display: "inline-block" }} />
                第一重 · 硬规则命中
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: "#7c3aed", display: "inline-block" }} />
                第二重 · AI 辅助线索 {aiDisabled ? "(已停用)" : ""}
              </span>
            </>
          )}
        </div>

        {series.length > 0 ? (
          <div ref={chartWrapRef} className="dash-chart-wrap" onMouseLeave={() => setHoverIdx(null)}>
            <svg viewBox={`0 0 ${W} ${H}`} style={{ width: "100%", height: H, display: "block" }}>
              <defs>
                <linearGradient id="dashTrendArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#2563eb" stopOpacity="0.20" />
                  <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
                </linearGradient>
              </defs>
              {[0, 0.33, 0.66, 1].map((t) => {
                const y = padT + plotH * (1 - t);
                const val = maxVal * t;
                return (
                  <g key={t}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={W - padR}
                      y2={y}
                      stroke="#e2e8f0"
                      strokeDasharray={t === 0 ? undefined : "3 3"}
                    />
                    <text x={padL - 8} y={y + 4} fontSize="11" fill="#64748b" textAnchor="end">
                      {isAmount ? fmtMoney(val) : Math.round(val).toLocaleString("zh-CN")}
                    </text>
                  </g>
                );
              })}

              {isAmount ? (
                <>
                  <path d={violArea} fill="url(#dashTrendArea)" />
                  <path d={violLine} fill="none" stroke="#2563eb" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                  <path d={dedLine} fill="none" stroke="#059669" strokeWidth="2" strokeDasharray="5 3" strokeLinecap="round" strokeLinejoin="round" />
                  {series.map((s, i) => (
                    <g key={s.date}>
                      <circle cx={pViol[i][0]} cy={pViol[i][1]} r={hoverIdx === i ? 5 : 3.2} fill="#2563eb" stroke="#fff" strokeWidth="1.5" />
                      <circle cx={pDed[i][0]} cy={pDed[i][1]} r={hoverIdx === i ? 4.5 : 2.6} fill="#059669" stroke="#fff" strokeWidth="1.2" />
                    </g>
                  ))}
                </>
              ) : (
                series.map((s, i) => {
                  const slot = plotW / Math.max(1, n);
                  const barW = Math.min(34, Math.max(12, slot * 0.56));
                  const cx = padL + slot * (i + 0.5);
                  const detHits = s.deterministic_hits ?? s.finding_count;
                  const aiHits = s.ai_hits ?? 0;
                  const hDet = (detHits / maxVal) * plotH;
                  const hAi = (aiHits / maxVal) * plotH;
                  const yDet = padT + plotH - hDet;
                  const yAi = yDet - hAi;
                  return (
                    <g key={s.date}>
                      <rect x={cx - barW / 2} y={yDet} width={barW} height={Math.max(1, hDet)} rx={3} fill="#2563eb" />
                      {aiHits > 0 && (
                        <rect x={cx - barW / 2} y={yAi} width={barW} height={Math.max(2, hAi)} rx={3} fill="#7c3aed" />
                      )}
                    </g>
                  );
                })
              )}

              {hovered && (
                <line
                  x1={hoveredSvgX}
                  y1={padT}
                  x2={hoveredSvgX}
                  y2={padT + plotH}
                  stroke="#2563eb"
                  strokeDasharray="3 3"
                  opacity="0.65"
                />
              )}

              {series.map((s, i) => {
                const maxTicks = Math.max(4, Math.floor(plotW / 76));
                const stride = n > maxTicks ? Math.ceil(n / maxTicks) : 1;
                const minGapFromEnd = Math.max(2, Math.ceil(stride * 0.6));
                const showTick = i === n - 1 || (i % stride === 0 && n - 1 - i >= minGapFromEnd);
                if (!showTick) return null;
                const x = isAmount ? xFor(i) : padL + (plotW / Math.max(1, n)) * (i + 0.5);
                return (
                  <text key={`lbl-${s.date}`} x={x} y={H - 8} fontSize="11" fill="#64748b" textAnchor="middle">
                    {s.date.slice(5)}
                  </text>
                );
              })}

              {series.map((s, i) => {
                const slot = plotW / Math.max(1, n);
                const cx = isAmount ? xFor(i) : padL + slot * (i + 0.5);
                return (
                  <rect
                    key={`hit-${s.date}`}
                    x={Math.max(padL, cx - slot / 2)}
                    y={padT}
                    width={Math.max(12, slot)}
                    height={plotH}
                    fill="transparent"
                    style={{ cursor: "crosshair" }}
                    onMouseEnter={() => setHoverIdx(i)}
                  />
                );
              })}
            </svg>

            {hovered && (
              <div
                className="dash-tooltip"
                style={{
                  top: 12,
                  left: hoverPct > 60 ? `calc(${hoverPct}% - 196px)` : `calc(${hoverPct}% + 10px)`
                }}
              >
                <div style={{ fontWeight: 700, borderBottom: "1px solid var(--border-soft)", paddingBottom: 5, marginBottom: 6 }}>
                  {hovered.date} · {hovered.case_count ?? 0} 例
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }} className="tabular">
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                    <span style={{ color: "var(--text-muted)" }}>违规金额</span>
                    <strong>{fmtMoney(hovered.violation_amount, false)}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                    <span style={{ color: "var(--text-muted)" }}>挽损/扣减</span>
                    <strong style={{ color: "var(--success)" }}>{fmtMoney(hovered.deduct_amount ?? 0, false)}</strong>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                    <span style={{ color: "var(--text-muted)" }}>硬规则命中</span>
                    <span style={{ color: "var(--primary)", fontWeight: 600 }}>{hovered.deterministic_hits ?? hovered.finding_count} 条</span>
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 14 }}>
                    <span style={{ color: "var(--text-muted)" }}>AI 辅助线索</span>
                    <span style={{ color: aiDisabled ? "var(--text-muted)" : "var(--purple)", fontWeight: 600 }}>
                      {aiDisabled ? "已停用" : `${hovered.ai_hits ?? 0} 条`}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div style={{ height: 170, display: "flex", alignItems: "center", justifyContent: "center", background: "var(--bg-subtle)", borderRadius: 10, color: "var(--text-muted)", fontSize: 13 }}>
            当前筛选窗口暂无违规趋势数据
          </div>
        )}
      </div>

      {/* Lower: Dual Structure Breakdown */}
      <div className="dash-sub-grid">
        {/* Left: Severity & Category Top 5 */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>违规构成拆解</h4>
            <span className="tabular" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              共 {(data?.kpis.cost_control.finding_count ?? 0).toLocaleString("zh-CN")} 条
            </span>
          </div>

          <div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}>严重级别分布</div>
            <div style={{ height: 10, borderRadius: 999, background: "var(--bg-muted)", overflow: "hidden", display: "flex" }}>
              {sevList.length > 0 ? (
                sevList.map((sv) => {
                  const pct = (sv.count / totalSevCount) * 100;
                  const meta = SEV_META[sv.severity] || { label: sv.severity, color: "#94a3b8" };
                  return (
                    <div
                      key={sv.severity}
                      title={`${meta.label}: ${sv.count} 条`}
                      style={{ width: `${Math.max(2, pct)}%`, background: meta.color }}
                    />
                  );
                })
              ) : (
                <div style={{ width: "100%", background: "#e2e8f0" }} />
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: "6px 10px", marginTop: 9, fontSize: 11.5 }}>
              {sevList.slice(0, 6).map((sv) => {
                const meta = SEV_META[sv.severity] || { label: sv.severity, color: "#94a3b8" };
                const pct = Math.round((sv.count / totalSevCount) * 100);
                return (
                  <div key={sv.severity} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "var(--text-sub)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: meta.color, flexShrink: 0 }} />
                      {meta.label}
                    </span>
                    <strong className="tabular">{pct}%</strong>
                  </div>
                );
              })}
              {sevList.length === 0 && <span style={{ color: "var(--text-muted)" }}>暂无级别分布</span>}
            </div>
          </div>

          <div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 10 }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 8 }}>规则违规大类 Top 5</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {catList.map((c, idx) => {
                const amt = Number(c.violation_amount) || 0;
                const pct = Math.max(4, Math.round((amt / maxCatAmt) * 100));
                return (
                  <div key={c.category_code} style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.category_code}</span>
                      <span className="tabular" style={{ color: "var(--text-muted)", flexShrink: 0 }}>
                        {fmtMoney(amt)} ({c.count})
                      </span>
                    </div>
                    <div style={{ height: 5, borderRadius: 999, background: "var(--bg-muted)", overflow: "hidden" }}>
                      <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: CAT_COLORS[idx % CAT_COLORS.length] }} />
                    </div>
                  </div>
                );
              })}
              {catList.length === 0 && <div style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无规则大类统计</div>}
            </div>
          </div>
        </div>

        {/* Right: Department Ranking Top 8 */}
        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>科室风险排行 Top 8</h4>
            <div className="dash-seg">
              <button type="button" className={`dash-seg-btn ${deptSort === "amount" ? "active" : ""}`} style={{ padding: "2px 8px", fontSize: 11.5 }} onClick={() => setDeptSort("amount")}>
                金额
              </button>
              <button type="button" className={`dash-seg-btn ${deptSort === "block" ? "active" : ""}`} style={{ padding: "2px 8px", fontSize: 11.5 }} onClick={() => setDeptSort("block")}>
                阻断
              </button>
            </div>
          </div>

          <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: -4 }}>
            点击科室行联动筛选全页，点「审签→」直达工作台
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: 1 }}>
            {sortedDepts.map((d, i) => {
              const val =
                deptSort === "block"
                  ? d.block_case_count
                  : Number(d.violation_amount) || 0;
              const pct = val > 0 ? Math.max(5, Math.round((val / maxDeptVal) * 100)) : 0;
              const isAct = selectedDept && selectedDept === d.dept_code;
              const barColor = isAct ? "#2563eb" : deptSort === "block" ? "#dc2626" : "#64748b";
              return (
                <div
                  key={`${d.dept_code}-${d.dept_name}`}
                  className={`dash-dept-row ${isAct ? "active" : ""}`}
                  onClick={() => onSelectDept(isAct ? "" : d.dept_code)}
                >
                  <span className="tabular" style={{ width: 16, color: "var(--text-muted)", fontWeight: 600 }}>{i + 1}</span>
                  <span style={{ width: 92, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>
                    {d.dept_name}
                  </span>
                  <div style={{ flex: 1, height: 7, borderRadius: 999, background: "var(--bg-muted)", overflow: "hidden", minWidth: 40 }}>
                    <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: barColor }} />
                  </div>
                  <span className="tabular" style={{ width: 66, textAlign: "right", fontWeight: 600 }}>
                    {deptSort === "block" ? `${d.block_case_count}例` : fmtMoney(val)}
                  </span>
                  <button
                    type="button"
                    style={{ border: 0, background: "transparent", color: "var(--primary)", fontSize: 11.5, fontWeight: 600, cursor: "pointer", padding: 0, flexShrink: 0 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      onNavigate({ tab: "audit", deptCode: d.dept_code });
                    }}
                  >
                    审签→
                  </button>
                </div>
              );
            })}
            {sortedDepts.length === 0 && (
              <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: "18px 0", textAlign: "center" }}>
                暂无科室风险排行
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
