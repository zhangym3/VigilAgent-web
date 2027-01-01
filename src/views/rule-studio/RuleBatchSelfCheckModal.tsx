import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, RefreshCw, ShieldAlert, Stethoscope, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  BatchRuleSelfCheckResponse,
  CATEGORY_LABELS,
  SelfCheckStatus
} from "./RuleSelfCheckBanner";

interface RuleBatchSelfCheckModalProps {
  open: boolean;
  isDelegatedSpoke?: boolean;
  onClose: () => void;
  onSelectRule: (ruleId: number) => void;
}

export const RuleBatchSelfCheckModal: React.FC<RuleBatchSelfCheckModalProps> = ({
  open,
  isDelegatedSpoke = false,
  onClose,
  onSelectRule
}) => {
  const [data, setData] = useState<BatchRuleSelfCheckResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [ruleStatusFilter, setRuleStatusFilter] = useState<"" | "verified" | "draft">("verified");
  const [usabilityFilter, setUsabilityFilter] = useState<"all" | SelfCheckStatus>("all");
  const [catFilter, setCatFilter] = useState<string>("");

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams({ limit: "300" });
      if (ruleStatusFilter) qs.set("status", ruleStatusFilter);
      const res = await apiFetch<BatchRuleSelfCheckResponse>(
        `/api/v1/rules/self-check/summary?${qs.toString()}`
      );
      setData(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载全院规则自检失败");
    } finally {
      setLoading(false);
    }
  }, [ruleStatusFilter]);

  useEffect(() => {
    if (open) void loadSummary();
  }, [open, loadSummary]);

  const filteredItems = useMemo(() => {
    const list = data?.items || [];
    return list.filter((it) => {
      if (usabilityFilter !== "all" && it.usability_status !== usabilityFilter) return false;
      if (catFilter && !it.issues.some((iss) => iss.category === catFilter)) return false;
      return true;
    });
  }, [data, usabilityFilter, catFilter]);

  if (!open) return null;

  const ov = data?.foundation_overview;
  const sum = data?.summary;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 1100,
        padding: 16
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: "min(980px, 95vw)",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          padding: 0
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 9,
                background: "#EEF2FF",
                color: "#4338CA",
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <Stethoscope size={17} />
            </div>
            <div>
              <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F172A" }}>
                全院规则可用性自检报告
              </div>
              <div style={{ fontSize: 12, color: "#64748B" }}>
                逐条核验 AST 逻辑、触发绑定、HIS 对码、指标取数器、数据集 SQL、数据源连接串与契约映射
              </div>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <div style={{ display: "inline-flex", gap: 4 }}>
              {([
                { key: "verified" as const, label: "已发布规则" },
                { key: "draft" as const, label: "草稿" },
                { key: "" as const, label: "全部" }
              ]).map((st) => (
                <button
                  key={st.key || "all"}
                  type="button"
                  className="btn btn-sm"
                  style={
                    ruleStatusFilter === st.key
                      ? { background: "#EFF6FF", borderColor: "#93C5FD", color: "#1D4ED8", fontWeight: 700 }
                      : undefined
                  }
                  onClick={() => setRuleStatusFilter(st.key)}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void loadSummary()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
            <button type="button" className="btn btn-sm" style={{ padding: "0 8px" }} onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        <div style={{ padding: 16, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          {err && (
            <div style={{ padding: 12, borderRadius: 8, background: "#FEF2F2", color: "#B91C1C", fontSize: 12.5 }}>
              {err}
            </div>
          )}

          {/* KPI Strip */}
          {sum && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
              {[
                { label: "检测规则总数", val: sum.total, color: "#0F172A", bg: "#F8FAFC", border: "#E2E8F0" },
                { label: "真实可用", val: sum.usable, color: "#047857", bg: "#ECFDF5", border: "#A7F3D0" },
                { label: "存在预警（降级可用）", val: sum.degraded, color: "#B45309", bg: "#FFFBEB", border: "#FCD34D" },
                { label: "不可用（缺基础数据）", val: sum.blocked, color: "#B91C1C", bg: "#FEF2F2", border: "#FECACA" }
              ].map((k) => (
                <div
                  key={k.label}
                  style={{
                    background: k.bg,
                    border: `1px solid ${k.border}`,
                    borderRadius: 10,
                    padding: "10px 14px"
                  }}
                >
                  <div style={{ fontSize: 11.5, color: "#475569", fontWeight: 600 }}>{k.label}</div>
                  <div className="tabular" style={{ fontSize: 22, fontWeight: 800, color: k.color, marginTop: 2 }}>
                    {k.val}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Foundation Readiness Overview */}
          {ov && (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                alignItems: "center",
                padding: "9px 12px",
                borderRadius: 9,
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                fontSize: 12
              }}
            >
              <strong style={{ color: "#334155" }}>本院基础底座就绪：</strong>
              <span
                className={`pill ${ov.enabled_datasources === 0 ? "pill-red" : "pill-green"}`}
                style={{ fontSize: 11 }}
              >
                已启用数据源 {ov.enabled_datasources}/{ov.total_datasources}
              </span>
              <span
                className={`pill ${ov.total_datasets > 0 && ov.ready_datasets === 0 ? "pill-red" : ov.enabled_datasets === 0 ? "pill-amber" : "pill-green"}`}
                style={{ fontSize: 11 }}
              >
                就绪数据集 {ov.ready_datasets}/{ov.total_datasets}
              </span>
              <span className={`pill ${ov.contract_maps === 0 ? "pill-gray" : "pill-blue"}`} style={{ fontSize: 11 }}>
                HIS契约映射 {ov.contract_maps}
              </span>
              <span
                className={`pill ${ov.item_mapping_total === 0 ? "pill-amber" : "pill-green"}`}
                style={{ fontSize: 11 }}
              >
                HIS项目对码 {ov.item_mapping_total}
              </span>
              <span className="pill pill-gray" style={{ fontSize: 11 }}>
                EMR管线 {ov.emr_pipelines}
              </span>
              <span className="pill pill-gray" style={{ fontSize: 11 }}>
                专项分组成员 {ov.item_group_members}
              </span>
              {isDelegatedSpoke && (
                <span style={{ marginLeft: "auto", fontSize: 11, color: "#64748B" }}>
                  缺失底座项请联系牵头总院在远程代管台补齐
                </span>
              )}
            </div>
          )}

          {/* Filter Pills */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {([
                { key: "all" as const, label: "全部状态" },
                { key: "blocked" as const, label: `仅不可用 (${sum?.blocked ?? 0})` },
                { key: "degraded" as const, label: `仅预警 (${sum?.degraded ?? 0})` },
                { key: "usable" as const, label: `真实可用 (${sum?.usable ?? 0})` }
              ]).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  className="btn btn-sm"
                  style={
                    usabilityFilter === f.key
                      ? { background: "#0F172A", borderColor: "#0F172A", color: "#FFFFFF", fontWeight: 700, padding: "2px 9px", fontSize: 11.5 }
                      : { padding: "2px 9px", fontSize: 11.5 }
                  }
                  onClick={() => setUsabilityFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {Object.entries(data?.category_counts || {})
                .filter(([, cnt]) => cnt > 0)
                .map(([cat, cnt]) => {
                  const act = catFilter === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      className="btn btn-sm"
                      style={
                        act
                          ? { background: "#EEF2FF", borderColor: "#818CF8", color: "#3730A3", fontWeight: 700, padding: "1px 7px", fontSize: 11 }
                          : { padding: "1px 7px", fontSize: 11 }
                      }
                      onClick={() => setCatFilter(act ? "" : cat)}
                    >
                      {CATEGORY_LABELS[cat] || cat} ({cnt})
                    </button>
                  );
                })}
            </div>
          </div>

          {/* Results Table */}
          <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.2 }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                  <th style={{ padding: "8px 12px" }}>规则编码 / 版本</th>
                  <th style={{ padding: "8px 10px" }}>规则名称</th>
                  <th style={{ padding: "8px 10px" }}>可用状态</th>
                  <th style={{ padding: "8px 12px" }}>缺失与预警说明</th>
                </tr>
              </thead>
              <tbody>
                {loading && !data ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>
                      正在执行全院规则自检...
                    </td>
                  </tr>
                ) : filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>
                      当前筛选条件下无匹配规则
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((it) => (
                    <tr
                      key={it.rule_id}
                      style={{ borderBottom: "1px solid #F1F5F9", cursor: "pointer" }}
                      onClick={() => onSelectRule(it.rule_id)}
                      title="点击跳转查看该规则详情"
                    >
                      <td style={{ padding: "8px 12px", fontFamily: "ui-monospace, monospace", fontWeight: 700, whiteSpace: "nowrap" }}>
                        {it.rule_code}
                        {it.rule_version && (
                          <span style={{ marginLeft: 5, fontSize: 10.5, color: "#4338CA", fontWeight: 600 }}>
                            v{it.rule_version}
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "8px 10px", color: "#0F172A", maxWidth: 280 }}>
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {it.rule_name}
                        </div>
                      </td>
                      <td style={{ padding: "8px 10px", whiteSpace: "nowrap" }}>
                        {it.usability_status === "blocked" ? (
                          <span className="pill pill-red" style={{ fontSize: 11 }}>
                            <ShieldAlert size={11} /> 不可用 ({it.blocking_count})
                          </span>
                        ) : it.usability_status === "degraded" ? (
                          <span className="pill pill-amber" style={{ fontSize: 11 }}>
                            <AlertTriangle size={11} /> 预警 ({it.warning_count})
                          </span>
                        ) : (
                          <span className="pill pill-green" style={{ fontSize: 11 }}>
                            <CheckCircle2 size={11} /> 真实可用
                          </span>
                        )}
                      </td>
                      <td style={{ padding: "8px 12px", color: "#475569" }}>
                        {it.issues.length === 0 ? (
                          <span style={{ color: "#059669" }}>全部基础数据就绪</span>
                        ) : (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {it.issues.slice(0, 3).map((iss, idx) => (
                              <span
                                key={idx}
                                title={iss.detail}
                                style={{
                                  fontSize: 11,
                                  padding: "1px 6px",
                                  borderRadius: 5,
                                  background: iss.severity === "blocking" ? "#FEF2F2" : "#FFFBEB",
                                  color: iss.severity === "blocking" ? "#B91C1C" : "#B45309",
                                  border: `1px solid ${iss.severity === "blocking" ? "#FECACA" : "#FDE68A"}`
                                }}
                              >
                                {iss.title}
                              </span>
                            ))}
                            {it.issues.length > 3 && (
                              <span style={{ fontSize: 11, color: "#64748B" }}>+{it.issues.length - 3}</span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
