import React, { useState } from "react";
import { ListOrdered, Play, RefreshCw, ScanSearch } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDate } from "../../lib/datetime";
import { PaginationBar } from "../../components/PaginationBar";
import { NavTarget } from "../../layout/AppShell";
import { useAuth } from "../../shell/AuthContext";
import { DashboardData, SelfCheckOrgResult, SelfCheckPlanRow } from "./dashboardTypes";

type FlyTemplate = "high_fee" | "readmit" | "monthly" | "custom";

const TEMPLATES: Array<{ key: FlyTemplate; label: string; desc: string }> = [
  { key: "high_fee", label: "高额病例", desc: "按费用阈值筛选" },
  { key: "readmit", label: "重复住院", desc: "按再入院间隔" },
  { key: "monthly", label: "月度全检", desc: "按时间窗全检" },
  { key: "custom", label: "自定义方案", desc: "联动顶部筛选" }
];

function formatScopeSummary(sf?: Record<string, unknown>): string {
  if (!sf) return "全院";
  const parts: string[] = [];
  if (sf.min_total_amount) parts.push(`费用≥¥${sf.min_total_amount}`);
  if (sf.readmission_days) parts.push(`重住≤${sf.readmission_days}天`);
  if (sf.date_from || sf.date_to) parts.push(`${String(sf.date_from || "")}~${String(sf.date_to || "")}`);
  if (sf.dept_code) parts.push(`科室:${String(sf.dept_code)}`);
  if (sf.visit_type) parts.push(sf.visit_type === "10" ? "门诊" : "住院");
  return parts.length > 0 ? parts.join(" · ") : "全院";
}

export const SelfCheckCard: React.FC<{
  data: DashboardData | null;
  deptCode: string;
  visitType: "" | "10" | "20";
  aiDisabled: boolean;
  onAfterRun: () => Promise<void>;
  onNotify: (msg: string, isErr?: boolean) => void;
  onNavigate: (target: NavTarget) => void;
}> = ({ data, deptCode, visitType, aiDisabled, onAfterRun, onNotify, onNavigate }) => {
  const { canSwitchOrg, accessibleOrgs, activeOrgId } = useAuth();
  const [tpl, setTpl] = useState<FlyTemplate>("high_fee");
  const [minAmount, setMinAmount] = useState("20000");
  const [readmitDays, setReadmitDays] = useState("15");
  const [dateFrom, setDateFrom] = useState(() => {
    const d = new Date(Date.now() - 30 * 24 * 3600 * 1000);
    return formatLocalDate(d);
  });
  const [dateTo, setDateTo] = useState(() => formatLocalDate(new Date()));
  const [enableAi, setEnableAi] = useState(true);
  const [loading, setLoading] = useState(false);
  const [selectedTargetOrgs, setSelectedTargetOrgs] = useState<string[]>([]);
  const [lastOrgResults, setLastOrgResults] = useState<SelfCheckOrgResult[]>([]);

  const [plansOpen, setPlansOpen] = useState(false);
  const [plans, setPlans] = useState<SelfCheckPlanRow[]>([]);
  const [planPage, setPlanPage] = useState(1);
  const [planPageSize, setPlanPageSize] = useState(10);

  const latest = data?.latest_self_check;
  const scProgPct = latest?.progress_pct ?? 0;
  const canResume = Boolean(latest && (latest.status === "failed" || latest.status === "paused") && latest.plan_id);

  const buildScopeFilter = (): Record<string, unknown> => {
    const sf: Record<string, unknown> = {};
    if (deptCode) sf.dept_code = deptCode;
    if (visitType) sf.visit_type = visitType;
    if (tpl === "high_fee" && Number(minAmount) > 0) sf.min_total_amount = Number(minAmount);
    if (tpl === "readmit" && Number(readmitDays) > 0) sf.readmission_days = Number(readmitDays);
    if (tpl === "monthly") {
      if (dateFrom) sf.date_from = dateFrom;
      if (dateTo) sf.date_to = dateTo;
    }
    return sf;
  };

  const showJointPicker = canSwitchOrg && accessibleOrgs.length > 1;

  const toggleTargetOrg = (code: string) => {
    setSelectedTargetOrgs((prev) =>
      prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]
    );
  };

  const launchFlyCheck = async () => {
    setLoading(true);
    try {
      const label = TEMPLATES.find((t) => t.key === tpl)?.label || "专项飞检";
      const sf = buildScopeFilter();
      const body: Record<string, unknown> = {
        plan_name:
          selectedTargetOrgs.length > 1
            ? `医共体联合飞检·${label} (${selectedTargetOrgs.length}院)`
            : `驾驶舱飞检·${label}`,
        scope_filter: sf,
        enable_ai_agent: enableAi && !aiDisabled
      };
      if (selectedTargetOrgs.length > 0) {
        body.target_org_codes = selectedTargetOrgs;
      }
      const plan = await apiFetch<{ id: number }>("/api/v1/self-check/plans", {
        method: "POST",
        body: JSON.stringify(body)
      });
      const res = await apiFetch<{
        processed_encounters: number;
        rule_hits: number;
        ai_advisory_hits: number;
        org_results?: SelfCheckOrgResult[];
      }>(
        `/api/v1/self-check/plans/${plan.id}/run`,
        { method: "POST", body: JSON.stringify({ batch_size: 50 }) }
      );
      setLastOrgResults(Array.isArray(res.org_results) ? res.org_results : []);
      onNotify(
        `已完成「${label}」自查（${formatScopeSummary(sf)}）：扫描 ${res.processed_encounters} 例，硬规则命中 ${res.rule_hits} 条，AI 线索 ${res.ai_advisory_hits} 条`
      );
      await onAfterRun();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "自查任务执行失败", true);
    } finally {
      setLoading(false);
    }
  };

  const resumeTask = async (planId: number, taskId: number) => {
    setLoading(true);
    try {
      const res = await apiFetch<{ processed_encounters: number; rule_hits: number; ai_advisory_hits: number }>(
        `/api/v1/self-check/plans/${planId}/run`,
        { method: "POST", body: JSON.stringify({ batch_size: 50, resume_task_id: taskId }) }
      );
      onNotify(`已断点续传任务 #${taskId}：累计扫描 ${res.processed_encounters} 例，硬规则命中 ${res.rule_hits} 条`);
      await onAfterRun();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "断点续传失败", true);
    } finally {
      setLoading(false);
    }
  };

  const openPlansModal = async () => {
    try {
      const rows = await apiFetch<SelfCheckPlanRow[]>("/api/v1/self-check/plans");
      setPlans(rows);
      setPlanPage(1);
      setPlansOpen(true);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "读取历史飞检方案失败", true);
    }
  };

  const totalPages = Math.max(1, Math.ceil(plans.length / planPageSize));
  const safePage = Math.min(planPage, totalPages);
  const pagedPlans = plans.slice((safePage - 1) * planPageSize, safePage * planPageSize);

  return (
    <>
      <div className="card" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ScanSearch size={18} style={{ color: "var(--primary)" }} />
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>专项飞检自查引擎</h3>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>参数化 scope_filter 真实过滤，支持断点续传</div>
              </div>
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void openPlansModal()}>
              <ListOrdered size={12} /> 历史方案 ({data?.kpis.self_check.plan_count ?? 0})
            </button>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
            {TEMPLATES.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`dash-fly-tpl ${tpl === t.key ? "active" : ""}`}
                onClick={() => setTpl(t.key)}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700 }}>{t.label}</div>
                <div style={{ fontSize: 11, opacity: 0.8, marginTop: 2 }}>{t.desc}</div>
              </button>
            ))}
          </div>

          <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 9, padding: "9px 12px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
            {tpl === "high_fee" && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span>总费用 ≥</span>
                <input
                  className="input tabular"
                  style={{ width: 96, padding: "4px 8px", fontSize: 12 }}
                  type="number"
                  min={0}
                  step={5000}
                  value={minAmount}
                  onChange={(e) => setMinAmount(e.target.value)}
                />
                <span>元</span>
              </label>
            )}
            {tpl === "readmit" && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span>再入院间隔 ≤</span>
                <input
                  className="input tabular"
                  style={{ width: 64, padding: "4px 8px", fontSize: 12 }}
                  type="number"
                  min={1}
                  max={90}
                  value={readmitDays}
                  onChange={(e) => setReadmitDays(e.target.value)}
                />
                <span>天</span>
              </label>
            )}
            {tpl === "monthly" && (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <input className="input" style={{ width: 132, padding: "4px 8px", fontSize: 12 }} type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
                <span>~</span>
                <input className="input" style={{ width: 132, padding: "4px 8px", fontSize: 12 }} type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
            )}
            {tpl === "custom" && (
              <span style={{ color: "var(--text-sub)" }}>
                沿用顶部筛选：{deptCode ? `科室 ${deptCode}` : "全院"} · {visitType === "10" ? "门诊" : visitType === "20" ? "住院" : "全就诊"}
              </span>
            )}

            <label className="dash-chk-label" style={{ marginLeft: "auto", opacity: aiDisabled ? 0.55 : 1 }}>
              <input
                type="checkbox"
                checked={enableAi && !aiDisabled}
                disabled={aiDisabled}
                onChange={(e) => setEnableAi(e.target.checked)}
              />
              <span>{aiDisabled ? "AI 深挖（纯规则模式下禁用）" : "启用 AI 深挖线索"}</span>
            </label>
          </div>

          {showJointPicker && (
            <div style={{ background: "#F0F9FF", border: "1px solid #BAE6FD", borderRadius: 9, padding: "9px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#0369A1" }}>
                  医共体联合飞检医院范围（{selectedTargetOrgs.length > 0 ? `已选 ${selectedTargetOrgs.length} 家` : `默认仅当前院 ${activeOrgId}`}）
                </span>
                <div style={{ display: "inline-flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedTargetOrgs(accessibleOrgs.map((o) => o.org_code))}
                  >
                    全选医共体
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedTargetOrgs([])}
                  >
                    仅当前院
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {accessibleOrgs.map((org) => {
                  const picked = selectedTargetOrgs.includes(org.org_code);
                  return (
                    <button
                      key={org.org_code}
                      type="button"
                      onClick={() => toggleTargetOrg(org.org_code)}
                      style={{
                        border: `1px solid ${picked ? "#0284C7" : "#CBD5E1"}`,
                        background: picked ? "#0284C7" : "#FFFFFF",
                        color: picked ? "#FFFFFF" : "#334155",
                        borderRadius: 999,
                        padding: "3px 10px",
                        fontSize: 11.5,
                        fontWeight: 600,
                        cursor: "pointer"
                      }}
                    >
                      {org.short_name || org.org_name}
                      {org.org_role === "primary" ? " (总院)" : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12.5, marginBottom: 6, gap: 8 }}>
              <span style={{ fontWeight: 600 }}>
                {latest ? `${latest.plan_name || `任务 #${latest.id}`} (${latest.status})` : "尚无自查任务"}
              </span>
              <span className="tabular" style={{ color: "var(--primary)", fontWeight: 700 }}>
                {latest ? `${latest.processed_encounters}/${latest.total_encounters} 例 · ${scProgPct}%` : "0%"}
              </span>
            </div>
            <div style={{ height: 9, background: "#e2e8f0", borderRadius: 999, overflow: "hidden" }}>
              <div
                style={{
                  width: `${scProgPct}%`,
                  height: "100%",
                  background: latest?.status === "failed" ? "var(--danger)" : latest?.status === "succeeded" ? "var(--success)" : "linear-gradient(90deg, #2563eb, #3b82f6)",
                  borderRadius: 999
                }}
              />
            </div>
          </div>

          <div className="grid-2" style={{ gap: 12 }}>
            <div style={{ padding: 13, borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-subtle)" }}>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>第一重：硬规则违规 (累计)</div>
              <div className="tabular" style={{ fontSize: 26, fontWeight: 800, marginTop: 4 }}>
                {(data?.kpis.self_check.rule_hits ?? 0).toLocaleString("zh-CN")}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>AST + 专项算子 · 可入审签扣减</div>
            </div>
            <div
              className={aiDisabled ? "" : "ai-soft-box"}
              style={{
                padding: 13,
                borderRadius: 10,
                border: aiDisabled ? "1px dashed var(--border)" : undefined,
                background: aiDisabled ? "var(--bg-subtle)" : undefined,
                opacity: aiDisabled ? 0.72 : 1
              }}
            >
              <div style={{ fontSize: 12, color: aiDisabled ? "var(--text-muted)" : "#6d28d9" }}>
                第二重：AI 深挖线索 (累计)
              </div>
              <div className="tabular" style={{ fontSize: 26, fontWeight: 800, marginTop: 4, color: aiDisabled ? "var(--text-muted)" : "#7c3aed" }}>
                {aiDisabled ? "—" : (data?.kpis.self_check.ai_advisory_hits ?? 0).toLocaleString("zh-CN")}
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                {aiDisabled ? "纯规则独立运行" : "仅辅助提示，不作扣款依据"}
              </div>
            </div>
          </div>

          {lastOrgResults.length > 0 && (
            <div style={{ border: "1px solid #BAE6FD", borderRadius: 9, overflow: "hidden" }}>
              <div style={{ background: "#F0F9FF", padding: "6px 10px", fontSize: 12, fontWeight: 700, color: "#0369A1" }}>
                最近一次联合飞检分院命中明细
              </div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "5px 10px" }}>机构</th>
                    <th style={{ padding: "5px 10px", textAlign: "right" }}>扫描病例</th>
                    <th style={{ padding: "5px 10px", textAlign: "right" }}>规则命中</th>
                    <th style={{ padding: "5px 10px", textAlign: "right" }}>疑似金额</th>
                  </tr>
                </thead>
                <tbody>
                  {lastOrgResults.map((r) => (
                    <tr key={r.org_code} style={{ borderTop: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "5px 10px", fontWeight: 600 }}>{r.org_name} <span style={{ color: "#94A3B8", fontSize: 11 }}>({r.org_code})</span></td>
                      <td className="tabular" style={{ padding: "5px 10px", textAlign: "right" }}>{r.processed_encounters}/{r.total_encounters}</td>
                      <td className="tabular" style={{ padding: "5px 10px", textAlign: "right", color: r.rule_hits > 0 ? "#DC2626" : "#64748B", fontWeight: 700 }}>{r.rule_hits}</td>
                      <td className="tabular" style={{ padding: "5px 10px", textAlign: "right" }}>¥{r.violation_amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", borderTop: "1px solid var(--border-soft)", paddingTop: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button type="button" className="btn btn-primary" onClick={() => void launchFlyCheck()} disabled={loading}>
              {loading ? <RefreshCw size={14} /> : <Play size={14} />}
              {loading ? "执行中..." : `立即执行「${TEMPLATES.find((t) => t.key === tpl)?.label}」飞检`}
            </button>
            {canResume && latest?.plan_id && (
              <button
                type="button"
                className="btn"
                style={{ borderColor: "#fcd34d", background: "var(--warn-soft)", color: "var(--warn)" }}
                onClick={() => void resumeTask(latest.plan_id!, latest.id)}
                disabled={loading}
              >
                断点续传
              </button>
            )}
          </div>
          <button
            type="button"
            style={{ border: 0, background: "transparent", color: "var(--primary)", fontSize: 12, fontWeight: 600, cursor: "pointer" }}
            onClick={() => onNavigate({ tab: "audit", scene: "self_check", deptCode: deptCode || undefined })}
          >
            查看命中明细 →
          </button>
        </div>
      </div>

      {plansOpen && (
        <div className="modal-backdrop" onClick={() => setPlansOpen(false)}>
          <div className="modal-box" style={{ width: "min(820px, 94vw)" }} onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 16 }}>历史飞检自查方案 ({plans.length})</strong>
            <div style={{ overflowX: "auto", marginTop: 12 }}>
              <table>
                <thead>
                  <tr>
                    <th>ID / 方案</th>
                    <th>筛选条件</th>
                    <th>AI</th>
                    <th>最近任务</th>
                    <th>硬规则 / AI</th>
                    <th>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {pagedPlans.map((p) => {
                    const lt = p.latest_task;
                    return (
                      <tr key={p.id}>
                        <td>
                          <strong>#{p.id} {p.plan_name}</strong>
                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            {p.actor_name_snapshot || "-"}
                            {p.target_org_codes && p.target_org_codes.length > 0 ? ` · 联合 ${p.target_org_codes.length} 院` : ""}
                          </div>
                        </td>
                        <td style={{ fontSize: 12, color: "var(--text-sub)" }}>{formatScopeSummary(p.scope_filter)}</td>
                        <td>{p.enable_ai_agent ? "开启" : "纯规则"}</td>
                        <td className="tabular">
                          {lt ? (
                            <span className={`pill ${lt.status === "succeeded" ? "pill-green" : lt.status === "failed" ? "pill-red" : "pill-amber"}`} style={{ fontSize: 11 }}>
                              {lt.status} {lt.processed_encounters}/{lt.total_encounters}
                            </span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>未运行</span>
                          )}
                        </td>
                        <td className="tabular">
                          {lt ? `${lt.rule_hits} / ${lt.ai_advisory_hits}` : "-"}
                        </td>
                        <td>
                          {lt && lt.status === "failed" ? (
                            <button type="button" className="btn btn-sm" onClick={() => { setPlansOpen(false); void resumeTask(p.id, lt.id); }}>
                              续传
                            </button>
                          ) : (
                            <button type="button" className="btn btn-sm" onClick={() => { setPlansOpen(false); onNavigate({ tab: "audit", scene: "self_check" }); }}>
                              看明细
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {plans.length === 0 && <tr><td colSpan={6} style={{ color: "var(--text-muted)" }}>暂无历史方案</td></tr>}
                </tbody>
              </table>
            </div>
            <PaginationBar
              total={plans.length}
              page={safePage}
              pageSize={planPageSize}
              pageSizeOptions={[10, 20, 50]}
              onPageChange={setPlanPage}
              onPageSizeChange={(sz) => {
                setPlanPageSize(sz);
                setPlanPage(1);
              }}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="btn" onClick={() => setPlansOpen(false)}>关闭</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
