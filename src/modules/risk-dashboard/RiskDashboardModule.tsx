import React, { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw, Search } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { Dashboard } from "../../views/dashboard/Dashboard";
import { DashboardData } from "../../views/dashboard/dashboardTypes";
import { SelfCheckCard } from "../../views/dashboard/SelfCheckCard";

interface EvalCaseRow {
  id: number;
  eval_suite: string;
  input_payload: Record<string, unknown>;
  expected_output: Record<string, unknown>;
  last_score: string | null;
  last_evaluated_at: string | null;
}

interface FlyingCheckDomain {
  code: string;
  name: string;
  added_year: number;
  focus_points: string[];
  recommended_readmission_days: number;
  qual_score_band: string;
}

interface ConsortiumScanResult {
  org_codes: string[];
  total_encounters_scanned: number;
  cross_org_dup_count: number;
  cross_org_dup_items: Array<{
    patient_name_masked: string;
    item_code: string;
    item_name: string;
    prev_org_code: string;
    cur_org_code: string;
    gap_days: number;
    risk_amount: string;
  }>;
  cross_org_readmission_count: number;
  cross_org_readmissions: Array<{
    patient_name_masked: string;
    primary_diag_code: string;
    prev_org_code: string;
    cur_org_code: string;
    gap_days: number;
    risk_amount: string;
  }>;
  total_risk_amount: string;
  note?: string;
}

export const RiskDashboardModule: React.FC<{
  subTab: string;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const { gov, isEnabled } = useModules();
  const [dashData, setDashData] = useState<DashboardData | null>(null);
  const [evalCases, setEvalCases] = useState<EvalCaseRow[]>([]);
  const [evalMsg, setEvalMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // P2 Post-hoc EMR evidence review state (legacy F16 / his.charge_appr)
  const [emrEncId, setEmrEncId] = useState("");
  const [emrKw, setEmrKw] = useState("");
  const [emrHits, setEmrHits] = useState<Array<{ source: string; id: number; title: string; excerpt: string }>>([]);
  const [emrSelected, setEmrSelected] = useState<string[]>([]);
  const [emrVerdict, setEmrVerdict] = useState<"compliant" | "violation" | "deduct">("compliant");
  const [emrComment, setEmrComment] = useState("");
  const [emrReviews, setEmrReviews] = useState<Array<{ id: number; encounter_id: number | null; detail: { verdict?: string; keyword?: string; comment?: string }; actor_name_snapshot?: string; created_at?: string }>>([]);

  // 12-domain flying-check presets & consortium cross-org scanner
  const [domains, setDomains] = useState<FlyingCheckDomain[]>([]);
  const [domainYearFilter, setDomainYearFilter] = useState<"all" | 2024 | 2025 | 2026>("all");
  const [consortiumOrgs, setConsortiumOrgs] = useState("DEFAULT");
  const [dupWindowDays, setDupWindowDays] = useState("14");
  const [readmitWindowDays, setReadmitWindowDays] = useState("15");
  const [consortiumBusy, setConsortiumBusy] = useState(false);
  const [consortiumRes, setConsortiumRes] = useState<ConsortiumScanResult | null>(null);

  const loadDomains = useCallback(async () => {
    try {
      const res = await apiFetch<{ domains?: FlyingCheckDomain[] }>("/api/v1/self-check/flying-check-domains");
      setDomains(Array.isArray(res.domains) ? res.domains : []);
    } catch {
      setDomains([]);
    }
  }, []);

  const runConsortiumScan = async () => {
    const orgs = consortiumOrgs
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    setConsortiumBusy(true);
    setEvalMsg("");
    try {
      const res = await apiFetch<ConsortiumScanResult>("/api/v1/self-check/consortium-scan", {
        method: "POST",
        body: JSON.stringify({
          org_codes: orgs,
          dup_drug_window_days: Number(dupWindowDays) || 14,
          readmission_window_days: Number(readmitWindowDays) || 15
        })
      });
      setConsortiumRes(res);
    } catch (e) {
      setEvalMsg(e instanceof Error ? e.message : "跨成员院联合稽核失败");
    } finally {
      setConsortiumBusy(false);
    }
  };

  const loadEmrReviews = useCallback(async () => {
    try {
      const r = await apiFetch<typeof emrReviews>("/api/v1/self-check/emr-reviews?limit=20");
      setEmrReviews(Array.isArray(r) ? r : []);
    } catch {
      setEmrReviews([]);
    }
  }, []);

  const searchEmr = async () => {
    if (!emrEncId.trim() || !emrKw.trim()) return;
    try {
      const r = await apiFetch<{ items: typeof emrHits }>(`/api/v1/self-check/emr-search?encounter_id=${encodeURIComponent(emrEncId.trim())}&keyword=${encodeURIComponent(emrKw.trim())}`);
      setEmrHits(r.items || []);
      setEmrSelected([]);
    } catch (e) {
      setEvalMsg(e instanceof Error ? e.message : "病历检索失败");
    }
  };

  const submitEmrReview = async () => {
    if (!emrEncId.trim() || !emrComment.trim()) return;
    try {
      await apiFetch("/api/v1/self-check/emr-review", {
        method: "POST",
        body: JSON.stringify({
          encounter_id: Number(emrEncId.trim()),
          verdict: emrVerdict,
          keyword: emrKw.trim(),
          matched_snippets: emrSelected,
          comment: emrComment.trim(),
        }),
      });
      setEmrComment("");
      setEmrHits([]);
      setEmrSelected([]);
      setEvalMsg("已保存事后病历证据核查记录");
      await loadEmrReviews();
    } catch (e) {
      setEvalMsg(e instanceof Error ? e.message : "保存核查记录失败");
    }
  };

  const loadSelfCheck = useCallback(async () => {
    try {
      const res = await apiFetch<DashboardData>("/api/v1/analytics/dashboard?range_days=30&include_legacy=false");
      setDashData(res);
    } catch {
      setDashData(null);
    }
  }, []);

  const loadEvalCases = useCallback(async () => {
    try {
      const rows = await apiFetch<EvalCaseRow[]>("/api/v1/analytics/eval/cases?limit=50");
      setEvalCases(rows || []);
    } catch {
      setEvalCases([]);
    }
  }, []);

  useEffect(() => {
    if (subTab === "self_check") {
      void loadSelfCheck();
      void loadEmrReviews();
      void loadDomains();
    }
    if (subTab === "eval") void loadEvalCases();
  }, [subTab, loadSelfCheck, loadEmrReviews, loadDomains, loadEvalCases]);

  const runEval = async () => {
    setBusy(true);
    setEvalMsg("");
    try {
      const res = await apiFetch<{ total_cases?: number; avg_score?: string }>("/api/v1/analytics/eval/run", {
        method: "POST",
        body: JSON.stringify({})
      });
      setEvalMsg(`回归评测完成：共 ${res.total_cases ?? evalCases.length} 条用例，均分 ${res.avg_score ?? "--"}`);
      await loadEvalCases();
    } catch (e) {
      setEvalMsg(e instanceof Error ? e.message : "运行评测失败");
    } finally {
      setBusy(false);
    }
  };

  if (subTab === "self_check") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>专项飞检自查计划</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 2 }}>
              按时间段、科室与规则集发起回溯批跑，支持断点续跑与可选 AI 语义辅助筛查。
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadSelfCheck()}>
            <RefreshCw size={13} /> 刷新状态
          </button>
        </div>
        <SelfCheckCard
          data={dashData}
          deptCode=""
          visitType=""
          aiDisabled={!isEnabled("ai_hub")}
          onAfterRun={loadSelfCheck}
          onNotify={(m) => setEvalMsg(m)}
          onNavigate={onNavigate}
        />
        {evalMsg && <div className="card" style={{ padding: "10px 14px", fontSize: 13 }}>{evalMsg}</div>}

        {/* P2 Post-hoc EMR Evidence Review (replaces legacy F16 / his.charge_appr) */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>事后病历抽审（EMR 关键词定位与证据留痕）</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              风险筛查病历核查能力：检索病历证据片段、勾选依据并保存核查裁决。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input className="input" style={{ width: 150 }} placeholder="就诊ID (encounter_id)" value={emrEncId} onChange={(e) => setEmrEncId(e.target.value)} />
            <input className="input" style={{ width: 220 }} placeholder="病历检索关键词（如：过敏/出血）" value={emrKw} onChange={(e) => setEmrKw(e.target.value)} />
            <button type="button" className="btn btn-sm" onClick={() => void searchEmr()}>
              <Search size={13} /> 检索病历
            </button>
          </div>
          {emrHits.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 180, overflowY: "auto" }}>
              {emrHits.map((h) => {
                const picked = emrSelected.includes(h.excerpt);
                return (
                  <label key={`${h.source}-${h.id}`} style={{ display: "flex", gap: 8, padding: "6px 10px", background: picked ? "#EFF6FF" : "#F8FAFC", border: `1px solid ${picked ? "#93C5FD" : "#E2E8F0"}`, borderRadius: 8, fontSize: 12, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={picked}
                      onChange={() => setEmrSelected((prev) => (picked ? prev.filter((x) => x !== h.excerpt) : [...prev, h.excerpt]))}
                    />
                    <span><strong>[{h.title}]</strong> {h.excerpt}</span>
                  </label>
                );
              })}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select className="select" value={emrVerdict} onChange={(e) => setEmrVerdict(e.target.value as typeof emrVerdict)}>
              <option value="compliant">合规放行</option>
              <option value="violation">确认违规</option>
              <option value="deduct">建议自查扣款</option>
            </select>
            <input className="input" style={{ flex: 1, minWidth: 220 }} placeholder="核查结论与病历依据说明..." value={emrComment} onChange={(e) => setEmrComment(e.target.value)} />
            <button type="button" className="btn btn-primary btn-sm" disabled={!emrEncId.trim() || !emrComment.trim()} onClick={() => void submitEmrReview()}>
              保存核查判定
            </button>
          </div>
          {emrReviews.length > 0 && (
            <div style={{ borderTop: "1px solid #EEF2F6", paddingTop: 8, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "#475569" }}>最近核查记录</div>
              {emrReviews.slice(0, 5).map((r) => (
                <div key={r.id} style={{ fontSize: 12, display: "flex", justifyContent: "space-between", background: "#F8FAFC", padding: "5px 9px", borderRadius: 6 }}>
                  <span>病案#{r.encounter_id} · <strong>{r.detail?.verdict}</strong> · {r.detail?.comment}</span>
                  <span style={{ color: "#94A3B8" }}>{r.actor_name_snapshot} · {formatLocalDateTime(r.created_at, { includeSeconds: false })}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 12-Domain Flying-Check Preset Board (2024-2026) */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 700 }}>国家飞检 12 大重点领域（2024–2026）</div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                涵盖既有 6 大领域 + 2025 新增 3 大（肿瘤/麻醉/重症）+ 2026 新增 3 大（口腔/内分泌/精神医学）
              </div>
            </div>
            <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
              {([
                ["all", `全部 (${domains.length || 12})`],
                [2024, "2024 基础 (6)"],
                [2025, "2025 新增 (3)"],
                [2026, "2026 新增 (3)"]
              ] as const).map(([yr, lbl]) => (
                <button
                  key={String(yr)}
                  type="button"
                  className={`btn btn-sm ${domainYearFilter === yr ? "btn-primary" : ""}`}
                  onClick={() => setDomainYearFilter(yr)}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 10 }}>
            {domains
              .filter((d) => domainYearFilter === "all" || d.added_year === domainYearFilter)
              .map((d) => (
                <div
                  key={d.code}
                  style={{
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    padding: "10px 12px",
                    background: "#F8FAFC",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 13.5, color: "#0F172A" }}>{d.name}</strong>
                    <div style={{ display: "inline-flex", gap: 4 }}>
                      <span className="pill pill-gray" style={{ fontSize: 10 }}>{d.added_year}</span>
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "1px 6px",
                          borderRadius: 999,
                          background: d.qual_score_band === "7-9" ? "#FFEDD5" : "#FEF3C7",
                          color: d.qual_score_band === "7-9" ? "#C2410C" : "#92400E"
                        }}
                      >
                        记分 {d.qual_score_band}分
                      </span>
                    </div>
                  </div>
                  <div style={{ fontSize: 11.5, color: "#475569", display: "flex", flexDirection: "column", gap: 2 }}>
                    {d.focus_points.map((pt, i) => (
                      <div key={i}>• {pt}</div>
                    ))}
                  </div>
                  <div style={{ fontSize: 10.5, color: "#64748B", marginTop: "auto" }}>
                    建议再入院回溯窗口：{d.recommended_readmission_days} 天
                  </div>
                </div>
              ))}
          </div>
        </div>

        {/* Consortium 1+N Cross-Hospital Joint Audit Scanner */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700 }}>医共体「1+N」跨成员院联合稽核</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              依据《国卫基层发〔2023〕41号》，筛查跨成员机构短期转诊式分解住院与重复开药/重复检查。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "end" }}>
            <label style={{ fontSize: 11.5, color: "#475569", display: "flex", flexDirection: "column", gap: 3 }}>
              成员机构编码（逗号分隔，至少 2 家）
              <input
                className="input"
                style={{ width: 280, height: 32, padding: "0 10px", lineHeight: "normal", fontSize: 12 }}
                value={consortiumOrgs}
                onChange={(e) => setConsortiumOrgs(e.target.value)}
                placeholder="如：HOSP_A, HOSP_B"
              />
            </label>
            <label style={{ fontSize: 11.5, color: "#475569", display: "flex", flexDirection: "column", gap: 3 }}>
              重复用药窗口（天）
              <input
                className="input"
                style={{ width: 110, height: 32, padding: "0 10px", lineHeight: "normal", fontSize: 12 }}
                value={dupWindowDays}
                onChange={(e) => setDupWindowDays(e.target.value)}
              />
            </label>
            <label style={{ fontSize: 11.5, color: "#475569", display: "flex", flexDirection: "column", gap: 3 }}>
              分解住院窗口（天）
              <input
                className="input"
                style={{ width: 110, height: 32, padding: "0 10px", lineHeight: "normal", fontSize: 12 }}
                value={readmitWindowDays}
                onChange={(e) => setReadmitWindowDays(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ height: 32 }}
              disabled={consortiumBusy}
              onClick={() => void runConsortiumScan()}
            >
              <Play size={12} /> {consortiumBusy ? "扫描中..." : "执行跨院稽核"}
            </button>
          </div>
          {consortiumRes && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
              {consortiumRes.note && (
                <div style={{ fontSize: 12, color: "#B45309", background: "#FFFBEB", border: "1px solid #FCD34D", padding: "6px 10px", borderRadius: 6 }}>
                  {consortiumRes.note}
                </div>
              )}
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12.5 }}>
                <span className="pill pill-gray">扫描就诊：{consortiumRes.total_encounters_scanned} 例</span>
                <span className="pill pill-amber">跨院分解住院：{consortiumRes.cross_org_readmission_count} 例</span>
                <span className="pill pill-red">跨院重复药/项目：{consortiumRes.cross_org_dup_count} 条</span>
                <span className="pill pill-indigo">涉及风险金额：¥{consortiumRes.total_risk_amount}</span>
              </div>
              {consortiumRes.cross_org_readmissions.length > 0 && (
                <div style={{ overflowX: "auto" }}>
                  <table className="table" style={{ width: "100%", fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>患者</th>
                        <th>主诊断</th>
                        <th>前次机构 → 本次机构</th>
                        <th>间隔天数</th>
                        <th>风险金额</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consortiumRes.cross_org_readmissions.slice(0, 10).map((it, i) => (
                        <tr key={i}>
                          <td>{it.patient_name_masked}</td>
                          <td>{it.primary_diag_code}</td>
                          <td>{it.prev_org_code} → {it.cur_org_code}</td>
                          <td>{it.gap_days} 天</td>
                          <td>¥{it.risk_amount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {consortiumRes.cross_org_dup_items.length > 0 && (
                <div style={{ overflowX: "auto" }}>
                  <table className="table" style={{ width: "100%", fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>患者</th>
                        <th>重复项目</th>
                        <th>前次机构 → 本次机构</th>
                        <th>间隔天数</th>
                        <th>风险金额</th>
                      </tr>
                    </thead>
                    <tbody>
                      {consortiumRes.cross_org_dup_items.slice(0, 10).map((it, i) => (
                        <tr key={i}>
                          <td>{it.patient_name_masked}</td>
                          <td>{it.item_name} ({it.item_code})</td>
                          <td>{it.prev_org_code} → {it.cur_org_code}</td>
                          <td>{it.gap_days} 天</td>
                          <td>¥{it.risk_amount}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (subTab === "eval") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: "14px 18px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>效果回归评测（黄金评测集）</div>
            <div style={{ fontSize: 12.5, color: "#64748B", marginTop: 2 }}>
              针对 AI 语义筛查与智能对码场景的回归打分基线（来自 AI 智算扩展插槽）。
            </div>
          </div>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void runEval()}>
            <Play size={13} /> {busy ? "评测中..." : "一键运行回归"}
          </button>
        </div>
        {evalMsg && <div className="card" style={{ padding: "10px 14px", fontSize: 13, background: "#F0F9FF", borderColor: "#BAE6FD" }}>{evalMsg}</div>}
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left" }}>
                <th style={{ padding: "10px 14px" }}>ID</th>
                <th style={{ padding: "10px 14px" }}>评测套件</th>
                <th style={{ padding: "10px 14px" }}>最近得分</th>
                <th style={{ padding: "10px 14px" }}>最近评估时间</th>
              </tr>
            </thead>
            <tbody>
              {evalCases.map((c) => (
                <tr key={c.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "10px 14px" }}>#{c.id}</td>
                  <td style={{ padding: "10px 14px", fontWeight: 600 }}>{c.eval_suite}</td>
                  <td style={{ padding: "10px 14px" }} className="tabular">{c.last_score ?? "未运行"}</td>
                  <td style={{ padding: "10px 14px", color: "#64748B" }}>{formatLocalDateTime(c.last_evaluated_at)}</td>
                </tr>
              ))}
              {evalCases.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>
                    暂无黄金评测用例
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return <Dashboard gov={gov} onNavigate={onNavigate} />;
};

export default RiskDashboardModule;
