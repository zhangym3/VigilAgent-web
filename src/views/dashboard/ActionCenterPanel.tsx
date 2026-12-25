import React, { useState } from "react";
import { NavTarget } from "../../layout/AppShell";
import {
  DashboardData,
  HighRiskCaseItem,
  TopRuleItem,
  fmtMoney
} from "./dashboardTypes";

const URGENCY_META: Record<string, { label: string; cls: string }> = {
  pre_discharge: { label: "预出院阻断", cls: "pill-red" },
  appealing: { label: "待终审申诉", cls: "pill-amber" },
  blocking: { label: "阻断违规", cls: "pill-blue" },
  high_risk: { label: "高额待审", cls: "pill-gray" }
};

export const ActionCenterPanel: React.FC<{
  data: DashboardData | null;
  deptCode: string;
  aiDisabled: boolean;
  onNavigate: (target: NavTarget) => void;
}> = ({ data, deptCode, aiDisabled, onNavigate }) => {
  const [tab, setTab] = useState<"cases" | "rules">("cases");
  const [previewCase, setPreviewCase] = useState<HighRiskCaseItem | null>(null);
  const [previewRule, setPreviewRule] = useState<TopRuleItem | null>(null);

  const cases: HighRiskCaseItem[] = data?.action_queues?.high_risk_cases || [];
  const rules: TopRuleItem[] = (data?.action_queues?.top_rules || []).filter(
    (r) => !aiDisabled || r.rule_track !== "ai_assisted"
  );

  const urgentCount = cases.filter((c) => c.urgency_tag === "pre_discharge").length;
  const deptParam = deptCode || undefined;

  const handleFooterNav = () => {
    if (tab === "cases") onNavigate({ tab: "audit", deptCode: deptParam });
    else onNavigate({ tab: "rules" });
  };

  return (
    <>
      <div className="card" style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>实时风险行动队列</h3>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              点击行预览详情并带条件直达处置
            </div>
          </div>
          <span className={`pill ${urgentCount > 0 ? "pill-red" : "pill-gray"} tabular`} style={{ fontSize: 11 }}>
            急办 {urgentCount}
          </span>
        </div>

        <div className="u-tabs" style={{ marginBottom: 2, gap: 16 }}>
          <button type="button" className={`u-tab ${tab === "cases" ? "active" : ""}`} style={{ fontSize: 12.5, padding: "8px 2px" }} onClick={() => setTab("cases")}>
            高危病例 <span className={`pill ${tab === "cases" ? "pill-blue" : "pill-gray"} tabular`} style={{ fontSize: 11, padding: "1px 6px", marginLeft: 3 }}>{cases.length}</span>
          </button>
          <button type="button" className={`u-tab ${tab === "rules" ? "active" : ""}`} style={{ fontSize: 12.5, padding: "8px 2px" }} onClick={() => setTab("rules")}>
            高频规则 <span className={`pill ${tab === "rules" ? "pill-blue" : "pill-gray"} tabular`} style={{ fontSize: 11, padding: "1px 6px", marginLeft: 3 }}>{rules.length}</span>
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
          {tab === "cases" &&
            (cases.length > 0 ? (
              cases.map((c) => {
                const um = URGENCY_META[c.urgency_tag] || URGENCY_META.high_risk;
                return (
                  <div key={c.encounter_id} className="dash-action-item" onClick={() => setPreviewCase(c)}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <strong className="tabular" style={{ fontSize: 12.5, fontFamily: "ui-monospace, monospace" }}>{c.visit_no}</strong>
                        <span style={{ fontSize: 12.5 }}>{c.patient_name_masked || "脱敏患者"}</span>
                        <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{c.dept_name}</span>
                      </div>
                      <span className={`pill ${um.cls}`} style={{ fontSize: 11, padding: "2px 7px" }}>{um.label}</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
                      <span style={{ color: "var(--text-sub)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {c.primary_diag_code ? `${c.primary_diag_code} ` : ""}{c.primary_diag_name || "未填主诊断"}
                      </span>
                      <strong className="tabular" style={{ color: "var(--danger)", flexShrink: 0 }}>
                        {fmtMoney(c.violation_amount, false)}
                      </strong>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)" }}>
                      <span>硬规则 {c.rule_count} 条{!aiDisabled && c.ai_count > 0 ? ` · AI线索 ${c.ai_count}` : ""}</span>
                      <span style={{ color: "var(--primary)", fontWeight: 600 }}>预览 / 处置 →</span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-subtle)", borderRadius: 10 }}>
                当前筛选条件下暂无高危病例
              </div>
            ))}

          {tab === "rules" &&
            (rules.length > 0 ? (
              rules.map((r) => (
                <div key={r.rule_id} className="dash-action-item" onClick={() => setPreviewRule(r)}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 12, fontFamily: "ui-monospace, monospace" }}>{r.rule_code}</strong>
                    <span className={`pill ${r.rule_track === "ai_assisted" ? "pill-purple" : r.rule_kind === "operator" ? "pill-amber" : "pill-blue"}`} style={{ fontSize: 11, padding: "2px 7px" }}>
                      {r.rule_track === "ai_assisted" ? "AI语义" : r.rule_kind === "operator" ? "专项算子" : "确定性AST"}
                    </span>
                  </div>
                  <div style={{ fontSize: 12.5, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.rule_name}
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "var(--text-muted)" }} className="tabular">
                    <span>命中 {r.hit_count.toLocaleString("zh-CN")} 次</span>
                    <strong style={{ color: "var(--text-main)" }}>{fmtMoney(r.violation_amount)}</strong>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ padding: 28, textAlign: "center", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-subtle)", borderRadius: 10 }}>
                当前筛选条件下暂无高频触发规则
              </div>
            ))}
        </div>

        <div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 9, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 12 }}>
          <span style={{ color: "var(--text-muted)" }}>
            {tab === "cases" ? "已按 预出院 > 申诉 > 金额 排序" : "高涉违规则建议沙箱回放调优"}
          </span>
          <button
            type="button"
            style={{ border: 0, background: "transparent", color: "var(--primary)", fontWeight: 600, fontSize: 12, cursor: "pointer", flexShrink: 0 }}
            onClick={handleFooterNav}
          >
            {tab === "cases" ? "进入合规审核 →" : "进入规则设置 →"}
          </button>
        </div>
      </div>

      {/* Case Quick Preview Drawer */}
      {previewCase && (
        <div className="dash-drawer-backdrop" onClick={() => setPreviewCase(null)}>
          <div className="dash-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="dash-drawer-head">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>高危病例快速预览 · {previewCase.visit_no}</div>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>
                  {previewCase.patient_name_masked || "脱敏患者"} · {previewCase.dept_name}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setPreviewCase(null)}>关闭</button>
            </div>
            <div className="dash-drawer-body">
              <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span className={`pill ${(URGENCY_META[previewCase.urgency_tag] || URGENCY_META.high_risk).cls}`}>
                    {(URGENCY_META[previewCase.urgency_tag] || URGENCY_META.high_risk).label}
                  </span>
                  <strong className="tabular" style={{ color: "var(--danger)", fontSize: 15 }}>
                    涉违 {fmtMoney(previewCase.violation_amount, false)}
                  </strong>
                </div>
                <div><strong>主诊断：</strong>{previewCase.primary_diag_code} {previewCase.primary_diag_name || "-"}</div>
                <div style={{ color: "var(--text-muted)" }} className="tabular">
                  扣减估算：{fmtMoney(previewCase.deduct_amount, false)} · 就诊：{previewCase.visit_type === "10" ? "门诊" : "住院"}
                </div>
              </div>

              <div style={{ fontWeight: 700, fontSize: 13 }}>命中违规摘要（前 {previewCase.findings_preview.length} 条）</div>
              {previewCase.findings_preview.map((f) => (
                <div key={f.id} style={{ background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: 9, padding: 10, fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong>{f.item_name || `违规 #${f.id}`}</strong>
                    <span className={`pill ${f.severity === "block" ? "pill-red" : f.severity === "self_pay" ? "pill-amber" : "pill-blue"}`} style={{ fontSize: 11, padding: "1px 6px" }}>
                      {f.severity}
                    </span>
                  </div>
                  {f.rule_memo && <div style={{ color: "var(--text-sub)" }}>{f.rule_memo}</div>}
                  <div className="tabular" style={{ textAlign: "right", fontWeight: 600 }}>{fmtMoney(f.violation_amount, false)}</div>
                </div>
              ))}
            </div>
            <div className="dash-drawer-foot">
              <button type="button" className="btn" onClick={() => setPreviewCase(null)}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const target: NavTarget = {
                    tab: "audit",
                    entityId: previewCase.encounter_id,
                    deptCode: previewCase.dept_code || undefined,
                    queueFilter: previewCase.urgency_tag === "pre_discharge" || previewCase.urgency_tag === "appealing" || previewCase.urgency_tag === "blocking"
                      ? previewCase.urgency_tag
                      : "high_risk"
                  };
                  setPreviewCase(null);
                  onNavigate(target);
                }}
              >
                进入合规审核定位该病例 →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rule Quick Preview Drawer */}
      {previewRule && (
        <div className="dash-drawer-backdrop" onClick={() => setPreviewRule(null)}>
          <div className="dash-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="dash-drawer-head">
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>高频规则预览 · {previewRule.rule_code}</div>
                <div style={{ fontSize: 16, fontWeight: 700, marginTop: 2 }}>{previewRule.rule_name}</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setPreviewRule(null)}>关闭</button>
            </div>
            <div className="dash-drawer-body">
              <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 12.5 }} className="tabular">
                <div><span style={{ color: "var(--text-muted)" }}>命中次数：</span><strong>{previewRule.hit_count}</strong></div>
                <div><span style={{ color: "var(--text-muted)" }}>涉违总额：</span><strong>{fmtMoney(previewRule.violation_amount)}</strong></div>
                <div><span style={{ color: "var(--text-muted)" }}>规则轨道：</span><strong>{previewRule.rule_track}</strong></div>
                <div><span style={{ color: "var(--text-muted)" }}>规则状态：</span><strong>{previewRule.status}</strong></div>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--text-sub)", background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 9, padding: 12 }}>
                建议进入「规则设置」查看 AST 条件树、历史回放命中分布与关联政策 Wiki 依据，及时调整误报规则阈值。
              </div>
            </div>
            <div className="dash-drawer-foot">
              <button type="button" className="btn" onClick={() => setPreviewRule(null)}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const id = previewRule.rule_id;
                  setPreviewRule(null);
                  onNavigate({ tab: "rules", entityId: id });
                }}
              >
                打开规则设置定位该规则 →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
