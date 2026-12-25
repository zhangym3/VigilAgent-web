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
    }
    if (subTab === "eval") void loadEvalCases();
  }, [subTab, loadSelfCheck, loadEmrReviews, loadEvalCases]);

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
              承接老系统 F16 风险筛查病历核查能力：检索病历证据片段、勾选依据并保存核查裁决。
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
