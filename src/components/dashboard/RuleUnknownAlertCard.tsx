import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { NavTarget, WorkbenchId } from "../../shell/moduleRegistry";

export interface RuleUnknownConfigEntry {
  tab: string;
  subTab: string;
  label: string;
}

export interface RuleUnknownMissingField {
  field_code: string;
  field_label?: string | null;
  contract_code: string | null;
  contract_label?: string | null;
  contract_configured: boolean;
  resolver_mode: string | null;
  hit_count: number;
  config_entry: RuleUnknownConfigEntry;
}

export interface RuleUnknownAlertItem {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  rule_tier: string;
  region_pack: string | null;
  true_count: number;
  false_count: number;
  unknown_count: number;
  total_evals: number;
  true_rate_pct: string;
  false_rate_pct: string;
  unknown_rate_pct: string;
  is_idle_alert: boolean;
  missing_fields: RuleUnknownMissingField[];
}

export interface RuleUnknownContractSummary {
  contract_code: string;
  contract_label?: string | null;
  contract_configured: boolean;
  config_entry: RuleUnknownConfigEntry;
  affected_rule_count: number;
  fields: string[];
}

const CONTRACT_CN_FALLBACK: Record<string, string> = {
  anesthesia: "手术麻醉记录",
  charge_item_ip: "住院费用明细",
  charge_item_op: "门诊费用明细",
  lab_result: "临床检验指标",
  emr_index: "病历文书索引",
  emr_index_op: "门诊病历文书索引",
  encounter: "患者就诊主信息",
  order_ip: "住院临床医嘱",
  order_op: "门诊处方医嘱",
  diagnosis_ip: "住院临床诊断",
  diagnosis_op: "门诊临床诊断",
  insur_reg: "医保联网登记",
  item_catalog: "院内标准目录字典",
  transfer: "入科与转科流水",
  org_dept: "科室字典同步",
  org_staff: "员工字典同步",
  nursing_blood_sugar: "护理血糖监测",
  local_dept_attr: "科室属性字典",
};

function getContractLabel(code: string, serverLabel?: string | null): string {
  const lbl = (serverLabel || "").trim();
  if (lbl && lbl !== code) return lbl;
  return CONTRACT_CN_FALLBACK[code] || code;
}

export interface RuleUnknownReport {
  range_days: number;
  threshold_pct: string;
  min_eval_count: number;
  evaluated_verified_rule_count: number;
  alert_count: number;
  overall_total_evals: number;
  overall_unknown_count: number;
  overall_unknown_rate_pct: string;
  missing_contract_summary: RuleUnknownContractSummary[];
  items: RuleUnknownAlertItem[];
}

export const RuleUnknownAlertCard: React.FC<{
  onNavigate: (target: NavTarget) => void;
  compact?: boolean;
}> = ({ onNavigate, compact = false }) => {
  const [rangeDays, setRangeDays] = useState<7 | 30>(7);
  const [report, setReport] = useState<RuleUnknownReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(false);
  const [expanded, setExpanded] = useState(!compact);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await apiFetch<RuleUnknownReport>(
        `/api/v1/analytics/rule-unknown-alerts?range_days=${rangeDays}&limit=20`
      );
      setReport(res);
      setHidden(false);
      if (compact && res.alert_count > 0) {
        setExpanded(true);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "加载规则空转监控失败";
      if (compact && (msg.includes("403") || msg.includes("未启用") || msg.includes("disabled"))) {
        setHidden(true);
        return;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [rangeDays, compact]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (compact && hidden) {
    return null;
  }

  const alertCount = report?.alert_count ?? 0;
  const items = report?.items ?? [];
  const summary = report?.missing_contract_summary ?? [];
  const jumpEntry = (entry: RuleUnknownConfigEntry) => {
    onNavigate({ tab: entry.tab as WorkbenchId, subTab: entry.subTab });
  };

  if (compact && report && alertCount === 0 && !expanded) {
    return (
      <div
        className="card"
        style={{
          padding: "8px 14px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          background: "#F0FDF4",
          border: "1px solid #BBF7D0",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#166534" }}>
          <CheckCircle2 size={14} />
          <span>
            近 {rangeDays} 天已评估 <strong>{report.evaluated_verified_rule_count}</strong> 条已发布规则，无
            「依据不足 &gt; 90%」空转告警（综合依据不足率{" "}
            <strong className="tabular">{report.overall_unknown_rate_pct}%</strong>）
          </span>
        </div>
        <button
          type="button"
          className="va-btn va-btn-sm"
          onClick={() => setExpanded(true)}
          style={{ fontSize: 11 }}
        >
          展开详情
        </button>
      </div>
    );
  }

  return (
    <div
      className="va-card va-card-pad"
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        borderLeft: alertCount > 0 ? "3.5px solid #DC2626" : "3.5px solid #059669",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {alertCount > 0 ? (
            <AlertTriangle size={16} color="#DC2626" />
          ) : (
            <CheckCircle2 size={16} color="#059669" />
          )}
          <span className="va-card-title">
            规则空转率监控（依据不足 &gt; 90% 告警）
          </span>
          <span
            className={`va-pill ${alertCount > 0 ? "va-pill-red" : "va-pill-emerald"}`}
            style={{ fontSize: 11 }}
          >
            {alertCount > 0 ? `告警 ${alertCount} 条` : "无空转告警"}
          </span>
          {report && (
            <span className="va-card-sub tabular">
              已评估 {report.evaluated_verified_rule_count} 条 · 共{" "}
              {report.overall_total_evals.toLocaleString("zh-CN")} 次 · 综合依据不足{" "}
              {report.overall_unknown_rate_pct}%
            </span>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {([7, 30] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`va-btn va-btn-sm ${rangeDays === d ? "va-btn-primary" : ""}`}
              onClick={() => setRangeDays(d)}
              style={{ fontSize: 11.5 }}
            >
              近{d}天
            </button>
          ))}
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => void loadReport()}
            disabled={loading}
            title="刷新"
          >
            <RefreshCw size={12} />
          </button>
          {compact && (
            <button
              type="button"
              className="va-btn va-btn-sm"
              onClick={() => setExpanded(false)}
              style={{ fontSize: 11 }}
            >
              收起
            </button>
          )}
        </div>
      </div>

      {error && (
        <div
          style={{
            padding: "7px 10px",
            borderRadius: 7,
            background: "#FEF2F2",
            color: "#B91C1C",
            fontSize: 12,
          }}
        >
          {error}
        </div>
      )}

      {/* Missing contract summary strip */}
      {summary.length > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>
            主要缺失数据契约：
          </span>
          {summary.map((cs) => {
            const cLabel = getContractLabel(cs.contract_code, cs.contract_label);
            return (
              <button
                key={cs.contract_code}
                type="button"
                onClick={() => jumpEntry(cs.config_entry)}
                title={`契约编码：${cs.contract_code}${cs.fields?.length ? ` · 涉及字段：${cs.fields.join("、")}` : ""}`}
                style={{
                  border: cs.contract_configured ? "1px solid #FCD34D" : "1px solid #FECACA",
                  background: cs.contract_configured ? "#FFFBEB" : "#FEF2F2",
                  color: cs.contract_configured ? "#92400E" : "#B91C1C",
                  borderRadius: 999,
                  padding: "3px 10px",
                  fontSize: 11.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                {cs.contract_configured ? "契约已配但缺值" : "缺契约"} {cLabel}（影响{" "}
                {cs.affected_rule_count} 条规则）→ 去配置
              </button>
            );
          })}
        </div>
      )}

      {/* Rule rows */}
      {items.length > 0 ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
          {items.slice(0, compact ? 5 : 10).map((it) => {
            const total = Math.max(1, it.total_evals);
            const tW = (it.true_count / total) * 100;
            const fW = (it.false_count / total) * 100;
            const uW = (it.unknown_count / total) * 100;
            const firstMf = it.missing_fields[0];
            return (
              <div
                key={it.rule_id}
                style={{
                  display: "grid",
                  gridTemplateColumns: "minmax(180px, 1.4fr) 195px minmax(180px, 1.2fr) auto",
                  alignItems: "center",
                  gap: 10,
                  padding: "8px 10px",
                  borderRadius: 8,
                  border: it.is_idle_alert ? "1px solid #FECACA" : "1px solid #E2E8F0",
                  background: it.is_idle_alert ? "#FFFBFB" : "#F8FAFC",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate({ tab: "rules", subTab: "editor", entityId: it.rule_id })
                    }
                    style={{
                      background: "none",
                      border: "none",
                      padding: 0,
                      textAlign: "left",
                      cursor: "pointer",
                      color: "#0F172A",
                      fontSize: 12.5,
                      fontWeight: 700,
                      maxWidth: "100%",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                      display: "block",
                    }}
                    title={`${it.rule_name} (${it.rule_code})`}
                  >
                    {it.rule_name}
                  </button>
                  <div style={{ fontSize: 11, color: "#64748B" }}>
                    <code>{it.rule_code}</code>
                    {it.region_pack ? ` · ${it.region_pack}` : ""}
                  </div>
                </div>

                {/* Mini stacked bar */}
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <div
                    style={{
                      display: "flex",
                      height: 7,
                      borderRadius: 999,
                      overflow: "hidden",
                      background: "#E2E8F0",
                    }}
                  >
                    <div style={{ width: `${tW}%`, background: "#DC2626" }} title={`命中违规 ${it.true_count} 次`} />
                    <div style={{ width: `${fW}%`, background: "#059669" }} title={`合规通过 ${it.false_count} 次`} />
                    <div style={{ width: `${uW}%`, background: "#F59E0B" }} title={`依据不足 ${it.unknown_count} 次`} />
                  </div>
                  <div
                    className="tabular"
                    style={{ fontSize: 10.5, color: "#475569", display: "flex", gap: 6, flexWrap: "nowrap" }}
                  >
                    <span style={{ color: "#DC2626" }}>命中 {it.true_count}</span>
                    <span style={{ color: "#059669" }}>合规 {it.false_count}</span>
                    <span style={{ color: "#B45309", fontWeight: 700 }}>
                      缺依据 {it.unknown_count} ({it.unknown_rate_pct}%)
                    </span>
                  </div>
                </div>

                {/* Missing fields */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {it.missing_fields.length > 0 ? (
                    (() => {
                      const seenLabels = new Set<string>();
                      const deduped = it.missing_fields.filter((mf) => {
                        const lbl = (mf.field_label || "").trim() || mf.field_code;
                        if (seenLabels.has(lbl)) return false;
                        seenLabels.add(lbl);
                        return true;
                      });
                      return deduped.slice(0, 4).map((mf) => {
                        const displayLabel = (mf.field_label || "").trim() || mf.field_code;
                        const isCn = displayLabel !== mf.field_code;
                        return (
                          <span
                            key={mf.field_code}
                            style={{
                              fontSize: 10.5,
                              padding: "2px 6px",
                              borderRadius: 5,
                              background: mf.contract_configured ? "#FEF3C7" : "#FEE2E2",
                              color: mf.contract_configured ? "#92400E" : "#991B1B",
                              fontFamily: isCn ? "inherit" : "monospace",
                            }}
                            title={`${mf.field_code} · ${mf.config_entry.label} · 缺失 ${mf.hit_count} 次`}
                          >
                            {displayLabel}
                          </span>
                        );
                      });
                    })()
                  ) : (
                    <span style={{ fontSize: 11, color: "#94A3B8" }}>无缺失字段</span>
                  )}
                </div>

                {/* Action button */}
                <div>
                  {firstMf ? (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      style={{ fontSize: 11, whiteSpace: "nowrap" }}
                      onClick={() => jumpEntry(firstMf.config_entry)}
                    >
                      去配置 →
                    </button>
                  ) : (
                    <span
                      className={`va-pill ${it.is_idle_alert ? "va-pill-red" : "va-pill-emerald"}`}
                      style={{ fontSize: 10.5 }}
                    >
                      {it.is_idle_alert ? "空转" : "正常"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div
          style={{
            padding: "12px 10px",
            textAlign: "center",
            fontSize: 12,
            color: "#64748B",
            background: "#F8FAFC",
            borderRadius: 8,
          }}
        >
          {loading
            ? "正在统计规则执行结果分布..."
            : `近 ${rangeDays} 天暂无已发布规则的评估记录`}
        </div>
      )}
    </div>
  );
};
