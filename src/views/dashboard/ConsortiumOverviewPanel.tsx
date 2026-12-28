import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowRight, Building2, RefreshCw, ShieldAlert } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { NavTarget } from "../../layout/AppShell";
import { useAuth } from "../../shell/AuthContext";
import { RangeOption, fmtMoney, fmtPct } from "./dashboardTypes";

interface ConsortiumSummary {
  org_count: number;
  active_org_count: number;
  disabled_org_count: number;
  total_encounters: number;
  active_inpatient_count: number;
  total_findings: number;
  total_violation_amount: string;
  total_deduct_amount: string;
  total_block_count: number;
  close_rate: string;
  pending_escalated_count: number;
  total_override_count: number;
}

interface ConsortiumHospitalRow {
  org_code: string;
  org_name: string;
  short_name: string;
  org_role: "primary" | "member" | string;
  org_level: string;
  org_level_label: string;
  region_tag: string;
  status: string;
  budget_share_ratio: string;
  encounter_count: number;
  active_inpatient_count: number;
  finding_count: number;
  violation_amount: string;
  deduct_amount: string;
  block_count: number;
  written_off_count: number;
  close_rate: string;
  violation_per_1k: string;
  appeal_total: number;
  appeal_approved: number;
  appeal_pass_rate: string;
  mapping_total: number;
  mapping_confirmed: number;
  mapping_rate: string;
  override_count: number;
  pending_escalated_count: number;
}

interface ConsortiumOverviewResp {
  range_days: number;
  filters: { org_level: string; region_tag: string };
  summary: ConsortiumSummary;
  hospitals: ConsortiumHospitalRow[];
}

const RANGE_OPTIONS: Array<{ value: RangeOption; label: string }> = [
  { value: 1, label: "今日" },
  { value: 7, label: "近7天" },
  { value: 30, label: "近30天" },
  { value: 90, label: "本季" },
  { value: 0, label: "全部" }
];

const LEVEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "全部等级" },
  { value: "grade_3a", label: "三级甲等" },
  { value: "grade_3b", label: "三级乙等" },
  { value: "grade_2a", label: "二级甲等" },
  { value: "grade_2b", label: "二级乙等" },
  { value: "grade_1", label: "一级医院" },
  { value: "township", label: "乡镇卫生院" },
  { value: "community", label: "社区卫生服务中心" }
];

type SortKey = "violation_amount" | "finding_count" | "pending_escalated_count" | "violation_per_1k";

export const ConsortiumOverviewPanel: React.FC<{
  rangeDays: RangeOption;
  onRangeDaysChange: (v: RangeOption) => void;
  onNavigate: (target: NavTarget) => void;
}> = ({ rangeDays, onRangeDaysChange, onNavigate }) => {
  const { homeOrgId, switchActiveOrg } = useAuth();
  const [orgLevel, setOrgLevel] = useState("");
  const [regionTag, setRegionTag] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("violation_amount");
  const [data, setData] = useState<ConsortiumOverviewResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [drillingCode, setDrillingCode] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams({ range_days: String(rangeDays) });
      if (orgLevel) qs.set("org_level", orgLevel);
      if (regionTag.trim()) qs.set("region_tag", regionTag.trim());
      const res = await apiFetch<ConsortiumOverviewResp>(`/api/v1/analytics/consortium/overview?${qs.toString()}`);
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载医共体全局驾驶舱失败");
    } finally {
      setLoading(false);
    }
  }, [rangeDays, orgLevel, regionTag]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const sortedHospitals = useMemo(() => {
    const rows = [...(data?.hospitals || [])];
    rows.sort((a, b) => {
      if (sortKey === "finding_count") return b.finding_count - a.finding_count;
      if (sortKey === "pending_escalated_count") return b.pending_escalated_count - a.pending_escalated_count;
      if (sortKey === "violation_per_1k") return (Number(b.violation_per_1k) || 0) - (Number(a.violation_per_1k) || 0);
      return (Number(b.violation_amount) || 0) - (Number(a.violation_amount) || 0);
    });
    return rows;
  }, [data, sortKey]);

  const maxViolAmt = useMemo(
    () => Math.max(1, ...sortedHospitals.map((h) => Number(h.violation_amount) || 0)),
    [sortedHospitals]
  );

  const handleDrillDown = async (orgCode: string, target: NavTarget) => {
    setDrillingCode(orgCode);
    setErr("");
    try {
      await switchActiveOrg(orgCode);
      onNavigate(target);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "切换机构视图失败");
    } finally {
      setDrillingCode(null);
    }
  };

  const s = data?.summary;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header Banner */}
      <div
        className="va-card"
        style={{
          padding: "14px 16px",
          background: "linear-gradient(90deg, #F0F9FF 0%, #FFFFFF 65%)",
          borderColor: "#BAE6FD",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 36, height: 36, borderRadius: 10, background: "#E0F2FE", color: "#0369A1", display: "grid", placeItems: "center" }}>
            <Building2 size={18} />
          </div>
          <div>
            <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F172A" }}>
              医共体全局风控总览 · 一主多从横向对比
            </div>
            <div style={{ fontSize: 12, color: "#475569", marginTop: 2 }}>
              汇总展示牵头总院与全部成员分院的核心风险指标，支持一键下钻至任意院区工作台
            </div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => void switchActiveOrg(homeOrgId)}
          >
            返回总院单院视图
          </button>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => void loadOverview()}
            disabled={loading}
          >
            <RefreshCw size={13} /> 刷新
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="va-card" style={{ padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div className="va-seg" role="tablist" aria-label="时间窗口">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                className={`va-seg-btn ${rangeDays === opt.value ? "active" : ""}`}
                onClick={() => onRangeDaysChange(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <select className="va-select" value={orgLevel} onChange={(e) => setOrgLevel(e.target.value)}>
            {LEVEL_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          <input
            className="input"
            style={{ width: 150, padding: "5px 10px", fontSize: 12.5 }}
            placeholder="片区标签筛选..."
            value={regionTag}
            onChange={(e) => setRegionTag(e.target.value)}
          />
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#475569" }}>
          <span>排序：</span>
          <select className="va-select" value={sortKey} onChange={(e) => setSortKey(e.target.value as SortKey)}>
            <option value="violation_amount">按违规金额</option>
            <option value="finding_count">按违规条数</option>
            <option value="violation_per_1k">按千人次违规率</option>
            <option value="pending_escalated_count">按待终审上浮件</option>
          </select>
        </div>
      </div>

      {err && (
        <div className="va-card" style={{ padding: "10px 14px", background: "#FEF2F2", borderColor: "#FECACA", color: "#991B1B", fontSize: 13 }}>
          {err}
        </div>
      )}

      {/* 6-Card KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 12 }}>
        <div className="va-card va-card-pad">
          <div style={{ fontSize: 12, color: "#64748B" }}>纳管机构总数</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>{s?.org_count ?? 0}</div>
          <div style={{ fontSize: 11.5, color: "#059669", marginTop: 2 }}>启用 {s?.active_org_count ?? 0} · 停用 {s?.disabled_org_count ?? 0}</div>
        </div>
        <div className="va-card va-card-pad">
          <div style={{ fontSize: 12, color: "#64748B" }}>累计就诊量</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>{(s?.total_encounters ?? 0).toLocaleString("zh-CN")}</div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>在院 {s?.active_inpatient_count ?? 0} 例</div>
        </div>
        <div className="va-card va-card-pad">
          <div style={{ fontSize: 12, color: "#64748B" }}>累计违规金额</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#DC2626", marginTop: 4 }}>{fmtMoney(s?.total_violation_amount)}</div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>已核减 {fmtMoney(s?.total_deduct_amount)}</div>
        </div>
        <div className="va-card va-card-pad">
          <div style={{ fontSize: 12, color: "#64748B" }}>阻断级违规</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#B91C1C", marginTop: 4 }}>{s?.total_block_count ?? 0}</div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>总命中 {s?.total_findings ?? 0} 条 · 闭环率 {fmtPct(s?.close_rate)}</div>
        </div>
        <div className="va-card va-card-pad">
          <div style={{ fontSize: 12, color: "#64748B" }}>待总院终审上浮</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#D97706", marginTop: 4 }}>{s?.pending_escalated_count ?? 0}</div>
          <div style={{ fontSize: 11.5, color: "#92400E", marginTop: 2 }}>分院大额/复杂病例</div>
        </div>
        <div className="va-card va-card-pad">
          <div style={{ fontSize: 12, color: "#64748B" }}>分院特例规则</div>
          <div className="tabular" style={{ fontSize: 24, fontWeight: 800, color: "#0284C7", marginTop: 4 }}>{s?.total_override_count ?? 0}</div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>生效中的差异化覆写</div>
        </div>
      </div>

      {/* Member Hospital Comparison Leaderboard */}
      <div className="va-card va-card-pad">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldAlert size={16} color="#0284C7" />
            <div className="va-card-title">成员医院横向对比榜单（{sortedHospitals.length} 家）</div>
          </div>
          <span className="va-card-sub">点击「下钻查看」自动切换上下文并进入该院驾驶舱</span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "9px 10px" }}>排名 / 机构</th>
                <th style={{ padding: "9px 10px" }}>定位与等级</th>
                <th style={{ padding: "9px 10px", textAlign: "right" }}>就诊 / 在院</th>
                <th style={{ padding: "9px 10px", minWidth: 190 }}>违规金额占比</th>
                <th style={{ padding: "9px 10px", textAlign: "right" }}>千人次违规率</th>
                <th style={{ padding: "9px 10px", textAlign: "right" }}>申诉通过率</th>
                <th style={{ padding: "9px 10px", textAlign: "right" }}>目录对码率</th>
                <th style={{ padding: "9px 10px", textAlign: "right" }}>特例/上浮</th>
                <th style={{ padding: "9px 10px", textAlign: "right" }}>下钻操作</th>
              </tr>
            </thead>
            <tbody>
              {sortedHospitals.map((h, idx) => {
                const violVal = Number(h.violation_amount) || 0;
                const barPct = Math.max(violVal > 0 ? 4 : 0, (violVal / maxViolAmt) * 100);
                return (
                  <tr key={h.org_code} style={{ borderTop: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "10px 10px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span
                          className="tabular"
                          style={{
                            width: 22,
                            height: 22,
                            borderRadius: 6,
                            display: "grid",
                            placeItems: "center",
                            fontSize: 11.5,
                            fontWeight: 800,
                            background: idx < 3 ? "#FEF2F2" : "#F1F5F9",
                            color: idx < 3 ? "#DC2626" : "#475569"
                          }}
                        >
                          {idx + 1}
                        </span>
                        <div>
                          <div style={{ fontWeight: 700, color: "#0F172A" }}>{h.org_name}</div>
                          <div style={{ fontSize: 11, color: "#94A3B8" }}>
                            {h.org_code} {h.region_tag ? `· ${h.region_tag}` : ""}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: "10px 10px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        <span
                          style={{
                            padding: "2px 7px",
                            borderRadius: 999,
                            fontSize: 11,
                            fontWeight: 700,
                            background: h.org_role === "primary" ? "#E0F2FE" : "#F1F5F9",
                            color: h.org_role === "primary" ? "#0369A1" : "#475569"
                          }}
                        >
                          {h.org_role === "primary" ? "牵头总院" : "成员分院"}
                        </span>
                        <span style={{ fontSize: 11.5, color: "#475569" }}>{h.org_level_label}</span>
                      </div>
                    </td>
                    <td className="tabular" style={{ padding: "10px 10px", textAlign: "right" }}>
                      <strong>{h.encounter_count.toLocaleString("zh-CN")}</strong>
                      <div style={{ fontSize: 11, color: "#94A3B8" }}>在院 {h.active_inpatient_count}</div>
                    </td>
                    <td style={{ padding: "10px 10px" }}>
                      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                        <span className="tabular" style={{ fontWeight: 700, color: "#0F172A" }}>{fmtMoney(h.violation_amount)}</span>
                        <span className="tabular" style={{ color: "#64748B", fontSize: 11 }}>{h.finding_count} 条 / 阻断 {h.block_count}</span>
                      </div>
                      <div style={{ height: 7, borderRadius: 999, background: "#F1F5F9", overflow: "hidden" }}>
                        <div
                          style={{
                            height: "100%",
                            width: `${barPct}%`,
                            borderRadius: 999,
                            background: h.block_count > 0 ? "linear-gradient(90deg, #DC2626, #F87171)" : "linear-gradient(90deg, #0284C7, #38BDF8)"
                          }}
                        />
                      </div>
                    </td>
                    <td className="tabular" style={{ padding: "10px 10px", textAlign: "right", fontWeight: 600 }}>
                      {Number(h.violation_per_1k).toFixed(1)}
                    </td>
                    <td className="tabular" style={{ padding: "10px 10px", textAlign: "right" }}>
                      {h.appeal_total > 0 ? fmtPct(h.appeal_pass_rate) : "—"}
                      <div style={{ fontSize: 11, color: "#94A3B8" }}>{h.appeal_approved}/{h.appeal_total}</div>
                    </td>
                    <td className="tabular" style={{ padding: "10px 10px", textAlign: "right" }}>
                      {h.mapping_total > 0 ? fmtPct(h.mapping_rate) : "—"}
                      <div style={{ fontSize: 11, color: "#94A3B8" }}>{h.mapping_confirmed}/{h.mapping_total}</div>
                    </td>
                    <td className="tabular" style={{ padding: "10px 10px", textAlign: "right" }}>
                      <span style={{ color: "#0284C7", fontWeight: 600 }}>{h.override_count}</span>
                      {" / "}
                      <span style={{ color: h.pending_escalated_count > 0 ? "#D97706" : "#64748B", fontWeight: h.pending_escalated_count > 0 ? 800 : 500 }}>
                        {h.pending_escalated_count}
                      </span>
                    </td>
                    <td style={{ padding: "10px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          disabled={drillingCode === h.org_code}
                          onClick={() => void handleDrillDown(h.org_code, { tab: "risk_dashboard", subTab: "overview" })}
                        >
                          下钻查看 <ArrowRight size={12} />
                        </button>
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          disabled={drillingCode === h.org_code}
                          onClick={() => void handleDrillDown(h.org_code, { tab: "audit" })}
                        >
                          审签
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && sortedHospitals.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>
                    暂无符合条件的医共体成员机构
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
