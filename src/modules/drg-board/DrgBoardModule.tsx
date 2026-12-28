import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Layers, FlaskConical, FileText, CheckCircle2, XCircle } from "lucide-react";
import { apiFetch, getHostContext } from "../../lib/api";

interface DrgSummary {
  total_cases: number;
  sum_standard_fee: string;
  sum_actual_fee: string;
  sum_profit_loss: string;
  surplus_rate: string;
  overrun_count: number;
  severe_overrun_count: number;
  ai_missing_mcc_count: number;
  recoverable_estimate: string;
}

interface DrgVersion {
  version_code: string;
  version_name: string;
  is_default: boolean;
  is_active: boolean;
}

interface DrgEvaluationItem {
  id: number;
  encounter_id: number;
  patient_name_masked: string | null;
  visit_no: string | null;
  version_code: string;
  stage: string;
  mdc_code: string | null;
  adrg_code: string | null;
  drg_code: string | null;
  rw_weight: string;
  standard_fee: string;
  actual_fee: string;
  profit_loss: string;
  ai_missing_mcc: unknown[];
}

interface DrgSpecialApplyItem {
  id: number;
  encounter_id: number;
  visit_no: string | null;
  patient_name_masked: string | null;
  dept_name: string | null;
  apply_type: string;
  reason_text: string;
  status: string;
  drg_code: string | null;
  standard_fee: string | null;
  actual_fee: string | null;
  profit_loss: string | null;
  insur_comment: string | null;
}

interface DrgGroupResult {
  version_code?: string;
  mdc_code?: string;
  adrg_code?: string;
  drg_code?: string;
  rw_weight?: string;
  standard_fee?: string;
  actual_fee?: string;
  profit_loss?: string;
  cost_ratio?: string;
  commercial_innov_exempt?: boolean;
  outlier_type?: string;
  special_case_recommended?: boolean;
  message?: string;
  [k: string]: unknown;
}

const OUTLIER_BADGE: Record<string, { label: string; bg: string; color: string; border: string }> = {
  low: { label: "低倍率预警（防轻症高编）", bg: "#FEF3C7", color: "#92400E", border: "#FCD34D" },
  normal: { label: "正常倍率", bg: "#ECFDF5", color: "#047857", border: "#A7F3D0" },
  high: { label: "高倍率异常", bg: "#FFEDD5", color: "#C2410C", border: "#FDBA74" },
  exempt_innov_drug: { label: "商保创新药豁免", bg: "#EEF2FF", color: "#3730A3", border: "#C7D2FE" }
};

const APPLY_TYPE_LABEL: Record<string, string> = {
  high_multiplier: "高倍率特例",
  special_case: "特例单议",
  overrun_note: "超支说明",
  pay_by_day: "按床日结算"
};

const STATUS_LABEL: Record<string, { label: string; bg: string; color: string }> = {
  submitted: { label: "待审核", bg: "#FEF3C7", color: "#92400E" },
  pending: { label: "待审核", bg: "#FEF3C7", color: "#92400E" },
  approved: { label: "已通过", bg: "#DCFCE7", color: "#166534" },
  rejected: { label: "已驳回", bg: "#FEE2E2", color: "#991B1B" },
  revoked: { label: "已撤回", bg: "#F1F5F9", color: "#475569" }
};

export const DrgBoardModule: React.FC<{ subTab: string }> = ({ subTab }) => {
  const [versions, setVersions] = useState<DrgVersion[]>([]);
  const [versionCode, setVersionCode] = useState<string>("");
  const [stage, setStage] = useState<string>("");
  const [onlyOverrun, setOnlyOverrun] = useState<boolean>(false);
  const [summary, setSummary] = useState<DrgSummary | null>(null);
  const [evals, setEvals] = useState<DrgEvaluationItem[]>([]);
  const [evalTotal, setEvalTotal] = useState<number>(0);
  const [offset, setOffset] = useState<number>(0);
  const [applies, setApplies] = useState<DrgSpecialApplyItem[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [err, setErr] = useState<string>("");
  const [msg, setMsg] = useState<string>("");

  // Simulator state
  const [simMode, setSimMode] = useState<"drg" | "dip">("drg");
  const [simPrimary, setSimPrimary] = useState<string>("I21.400");
  const [simOthers, setSimOthers] = useState<string>("J96.000");
  const [simOpers, setSimOpers] = useState<string>("");
  const [simFee, setSimFee] = useState<string>("18500.00");
  const [simAge, setSimAge] = useState<string>("68");
  const [simDays, setSimDays] = useState<string>("9");
  const [simInnovDrug, setSimInnovDrug] = useState<boolean>(false);
  const [simGroupRes, setSimGroupRes] = useState<DrgGroupResult | null>(null);
  const [simWhatIfRes, setSimWhatIfRes] = useState<Record<string, unknown> | null>(null);

  // DIP 2.0 simulator state
  const [dipCode, setDipCode] = useState<string>("J18.900+000");
  const [dipName, setDipName] = useState<string>("肺炎");
  const [dipVersion, setDipVersion] = useState<string>("JL_LY_DIP_20");
  const [dipPoints, setDipPoints] = useState<string>("1000");
  const [dipPointVal, setDipPointVal] = useState<string>("10");
  const [dipOrgFactor, setDipOrgFactor] = useState<string>("1.0000");
  const [dipFee, setDipFee] = useState<string>("12500.00");
  const [dipDays, setDipDays] = useState<string>("7");
  const [dipInnovDrug, setDipInnovDrug] = useState<boolean>(false);
  const [dipRes, setDipRes] = useState<Record<string, unknown> | null>(null);

  // Special apply creation state
  const [newEncId, setNewEncId] = useState<string>("");
  const [newApplyType, setNewApplyType] = useState<string>("special_case");
  const [newReason, setNewReason] = useState<string>("");

  const loadVersions = useCallback(async () => {
    try {
      const list = await apiFetch<DrgVersion[]>("/api/v1/drg/versions");
      setVersions(list || []);
    } catch {
      // ignore if empty
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const qs = new URLSearchParams();
      if (versionCode) qs.set("version_code", versionCode);
      if (stage) qs.set("stage", stage);
      const qList = new URLSearchParams(qs);
      if (onlyOverrun) qList.set("only_overrun", "true");
      qList.set("limit", "30");
      qList.set("offset", String(offset));

      const [sumRes, listRes] = await Promise.all([
        apiFetch<DrgSummary>(`/api/v1/drg/summary?${qs.toString()}`),
        apiFetch<{ total: number; items: DrgEvaluationItem[] }>(`/api/v1/drg/evaluations?${qList.toString()}`)
      ]);
      setSummary(sumRes);
      setEvals(listRes.items || []);
      setEvalTotal(listRes.total || 0);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载 DRG 数据失败");
    } finally {
      setLoading(false);
    }
  }, [versionCode, stage, onlyOverrun, offset]);

  const loadApplies = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const list = await apiFetch<DrgSpecialApplyItem[]>("/api/v1/drg/special-applies?limit=100");
      setApplies(list || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载特例单议列表失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadVersions();
  }, [loadVersions]);

  useEffect(() => {
    if (subTab === "overview") void loadOverview();
    if (subTab === "special") void loadApplies();
  }, [subTab, loadOverview, loadApplies]);

  const handleRunGroup = async (mode: "group" | "what_if") => {
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const payload = {
        primary_diag_code: simPrimary.trim(),
        other_diag_codes: simOthers.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean),
        oper_codes: simOpers.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean),
        age_years: simAge ? Number(simAge) : null,
        stay_days: simDays || null,
        actual_fee: simFee || "0",
        version_code: versionCode || null,
        has_commercial_innov_drug: simInnovDrug
      };
      if (mode === "group") {
        const res = await apiFetch<DrgGroupResult>("/api/v1/drg/group", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setSimGroupRes(res);
      } else {
        const res = await apiFetch<Record<string, unknown>>("/api/v1/drg/what-if", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setSimWhatIfRes(res);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "DRG 试算失败");
    } finally {
      setLoading(false);
    }
  };

  const handleRunDip = async () => {
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<Record<string, unknown>>("/api/v1/drg/dip/evaluate", {
        method: "POST",
        body: JSON.stringify({
          dip_code: dipCode.trim(),
          dip_name: dipName.trim() || undefined,
          version_code: dipVersion.trim() || "JL_LY_DIP_20",
          score_points: dipPoints.trim() || null,
          point_value: dipPointVal.trim() || null,
          org_factor: dipOrgFactor.trim() || "1.0000",
          actual_fee: dipFee.trim() || "0",
          stay_days: dipDays.trim() || null,
          has_commercial_innov_drug: dipInnovDrug
        })
      });
      setDipRes(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "DIP 2.0 试算失败");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateApply = async () => {
    if (!newEncId.trim() || !newReason.trim()) {
      setErr("请填写就诊ID（encounter_id）与申请理由");
      return;
    }
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      if (newApplyType === "overrun_note") {
        await apiFetch("/api/v1/drg/overrun-notes", {
          method: "POST",
          body: JSON.stringify({ encounter_id: Number(newEncId), reason_text: newReason.trim() })
        });
      } else {
        await apiFetch("/api/v1/drg/special-applies", {
          method: "POST",
          body: JSON.stringify({
            encounter_id: Number(newEncId),
            apply_type: newApplyType,
            reason_text: newReason.trim()
          })
        });
      }
      setMsg("已提交申请");
      setNewEncId("");
      setNewReason("");
      await loadApplies();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提交失败");
    } finally {
      setLoading(false);
    }
  };

  const handleDecide = async (id: number, approved: boolean) => {
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const ctx = getHostContext();
      await apiFetch(`/api/v1/drg/special-applies/${id}/decide`, {
        method: "POST",
        headers: { "X-Actor-Role": ctx.actorRole || "insur_admin" },
        body: JSON.stringify({ approved, insur_comment: approved ? "审核通过" : "退回补充资料" })
      });
      setMsg(approved ? "已审核通过" : "已驳回");
      await loadApplies();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "审核操作失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {err && (
        <div className="card" style={{ padding: "10px 14px", background: "#FEF2F2", borderColor: "#FECACA", color: "#991B1B", fontSize: 13 }}>
          {err}
        </div>
      )}
      {msg && (
        <div className="card" style={{ padding: "10px 14px", background: "#F0FDF4", borderColor: "#BBF7D0", color: "#166534", fontSize: 13 }}>
          {msg}
        </div>
      )}

      {subTab === "overview" && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 14 }}>
            {[
              { label: "入组病例总数", value: summary ? `${summary.total_cases.toLocaleString()} 例` : "--", sub: `超支 ${summary?.overrun_count ?? 0} 例` },
              { label: "DRG 标准总费用", value: summary ? `¥${summary.sum_standard_fee}` : "--", sub: `实际 ¥${summary?.sum_actual_fee ?? "0.00"}` },
              { label: "总盈亏结余", value: summary ? `¥${summary.sum_profit_loss}` : "--", sub: `结余率 ${summary?.surplus_rate ?? "0"}` },
              { label: "疑似漏编 MCC 提示", value: summary ? `${summary.ai_missing_mcc_count} 例` : "--", sub: `估可追回 ¥${summary?.recoverable_estimate ?? "0.00"}` }
            ].map((k) => (
              <div key={k.label} className="card" style={{ padding: "16px 18px" }}>
                <div style={{ fontSize: 12, color: "#64748B", marginBottom: 6 }}>{k.label}</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", fontVariantNumeric: "tabular-nums" }}>{k.value}</div>
                <div style={{ fontSize: 12, color: "#7C3AED", marginTop: 4 }}>{k.sub}</div>
              </div>
            ))}
          </div>

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <Layers size={16} color="#7C3AED" />
                <span style={{ fontWeight: 700, fontSize: 14 }}>DRG 分组病例列表（共 {evalTotal} 条）</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <select
                  value={versionCode}
                  onChange={(e) => { setVersionCode(e.target.value); setOffset(0); }}
                  style={{ height: 32, borderRadius: 8, border: "1px solid #CBD5E1", padding: "0 10px", fontSize: 12.5 }}
                >
                  <option value="">全部版本</option>
                  {versions.map((v) => (
                    <option key={v.version_code} value={v.version_code}>{v.version_name || v.version_code}</option>
                  ))}
                </select>
                <select
                  value={stage}
                  onChange={(e) => { setStage(e.target.value); setOffset(0); }}
                  style={{ height: 32, borderRadius: 8, border: "1px solid #CBD5E1", padding: "0 10px", fontSize: 12.5 }}
                >
                  <option value="">全部阶段</option>
                  <option value="in_stay">在院预分组</option>
                  <option value="pre_discharge">预出院</option>
                  <option value="discharged">出院正式</option>
                </select>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "#334155", cursor: "pointer" }}>
                  <input type="checkbox" checked={onlyOverrun} onChange={(e) => { setOnlyOverrun(e.target.checked); setOffset(0); }} />
                  仅看超支
                </label>
                <button type="button" className="btn btn-sm" onClick={() => void loadOverview()} disabled={loading}>
                  <RefreshCw size={13} /> 刷新
                </button>
              </div>
            </div>

            <div style={{ overflowX: "auto" }}>
              <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 10px" }}>住院号 / 患者</th>
                    <th style={{ padding: "8px 10px" }}>版本 / 阶段</th>
                    <th style={{ padding: "8px 10px" }}>MDC / ADRG / DRG</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>RW</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>标准费用</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>实际费用</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>盈亏结余</th>
                  </tr>
                </thead>
                <tbody>
                  {evals.map((row) => {
                    const isLoss = row.profit_loss.startsWith("-");
                    return (
                      <tr key={row.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ fontWeight: 600, color: "#0F172A" }}>{row.visit_no || `#${row.encounter_id}`}</div>
                          <div style={{ fontSize: 11.5, color: "#64748B" }}>{row.patient_name_masked || "-"}</div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>{row.version_code} · {row.stage}</td>
                        <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                          {row.mdc_code || "-"} / {row.adrg_code || "-"} / <strong>{row.drg_code || "QY"}</strong>
                        </td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{row.rw_weight}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{row.standard_fee}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{row.actual_fee}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontWeight: 700, color: isLoss ? "#DC2626" : "#059669", fontVariantNumeric: "tabular-nums" }}>
                          ¥{row.profit_loss}
                        </td>
                      </tr>
                    );
                  })}
                  {evals.length === 0 && (
                    <tr><td colSpan={7} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>{loading ? "加载中..." : "暂无 DRG 病例"}</td></tr>
                  )}
                </tbody>
              </table>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
              <button type="button" className="btn btn-sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>上一页</button>
              <button type="button" className="btn btn-sm" disabled={offset + 30 >= evalTotal} onClick={() => setOffset(offset + 30)}>下一页</button>
            </div>
          </div>
        </>
      )}

      {subTab === "simulator" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            style={{
              padding: "9px 14px",
              borderRadius: 10,
              background: "#FFFBEB",
              border: "1px solid #FCD34D",
              color: "#92400E",
              fontSize: 12.5,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 10
            }}
          >
            <span>
              <strong>政策红线：</strong>DRG/DIP 支付标准仅用于编码质控与特例单议推荐，不阻断临床救治，不得作为单纯限额直接考核医务人员。
            </span>
            <div style={{ display: "inline-flex", gap: 6 }}>
              <button
                type="button"
                className={`btn btn-sm ${simMode === "drg" ? "btn-primary" : ""}`}
                onClick={() => setSimMode("drg")}
              >
                DRG 2.0 分组与 What-If
              </button>
              <button
                type="button"
                className={`btn btn-sm ${simMode === "dip" ? "btn-primary" : ""}`}
                onClick={() => setSimMode("dip")}
              >
                DIP 2.0（9,520 病种）分值试算
              </button>
            </div>
          </div>

          {simMode === "drg" ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div className="card" style={{ padding: 18 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                  <FlaskConical size={16} color="#7C3AED" />
                  <span style={{ fontWeight: 700, fontSize: 14 }}>DRG 入组与 What-If 漏编试算</span>
                  <span style={{ fontSize: 11, background: "#FEF3C7", color: "#92400E", padding: "2px 8px", borderRadius: 999 }}>仅试算 · 不改首页诊断</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    主诊断 ICD-10
                    <input className="input" value={simPrimary} onChange={(e) => setSimPrimary(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    其他诊断（逗号分隔）
                    <input className="input" value={simOthers} onChange={(e) => setSimOthers(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    手术操作编码（可选）
                    <input className="input" value={simOpers} onChange={(e) => setSimOpers(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    实际总费用（元）
                    <input className="input" value={simFee} onChange={(e) => setSimFee(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    年龄（岁）
                    <input className="input" value={simAge} onChange={(e) => setSimAge(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    住院天数
                    <input className="input" value={simDays} onChange={(e) => setSimDays(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                </div>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 12.5, color: "#334155", cursor: "pointer" }}>
                  <input type="checkbox" checked={simInnovDrug} onChange={(e) => setSimInnovDrug(e.target.checked)} />
                  含商保创新药目录药品（豁免常规 DRG 控费，推荐特例单议）
                </label>
                <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
                  <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void handleRunGroup("group")}>确定性分组测算</button>
                  <button type="button" className="btn" disabled={loading} onClick={() => void handleRunGroup("what_if")}>What-If 漏编模拟</button>
                </div>
              </div>

              <div className="card" style={{ padding: 18 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>试算结果输出</div>
                {simGroupRes && (
                  <div style={{ marginBottom: 12, padding: 12, borderRadius: 10, background: "#F5F3FF", border: "1px solid #DDD6FE", fontSize: 12.5 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700, color: "#5B21B6" }}>标准入组路径</span>
                      <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                        {(() => {
                          const oKey = String(simGroupRes.outlier_type || "normal");
                          const b = OUTLIER_BADGE[oKey] || OUTLIER_BADGE.normal;
                          return (
                            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: b.bg, color: b.color, border: `1px solid ${b.border}` }}>
                              {b.label}
                            </span>
                          );
                        })()}
                        {simGroupRes.special_case_recommended && (
                          <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#FEE2E2", color: "#991B1B", border: "1px solid #FCA5A5" }}>
                            推荐申报特例单议 · DRG ≤ 5%
                          </span>
                        )}
                      </div>
                    </div>
                    <div>MDC: <strong>{String(simGroupRes.mdc_code ?? "-")}</strong> → ADRG: <strong>{String(simGroupRes.adrg_code ?? "-")}</strong> → DRG: <strong>{String(simGroupRes.drg_code ?? "-")}</strong></div>
                    <div style={{ marginTop: 4 }}>
                      RW: {String(simGroupRes.rw_weight ?? "-")} · 标准费用: ¥{String(simGroupRes.standard_fee ?? "0")} · 盈亏: ¥{String(simGroupRes.profit_loss ?? "0")} · 倍率: {String(simGroupRes.cost_ratio ?? "-")}
                    </div>
                  </div>
                )}
                {simWhatIfRes && (
                  <pre style={{ margin: 0, maxHeight: 280, overflow: "auto", background: "#0F172A", color: "#E2E8F0", padding: 12, borderRadius: 10, fontSize: 11.5 }}>
                    {JSON.stringify(simWhatIfRes, null, 2)}
                  </pre>
                )}
                {!simGroupRes && !simWhatIfRes && (
                  <div style={{ color: "#94A3B8", fontSize: 13, padding: "24px 0" }}>点击左侧按钮执行实时确定性分组或 What-If 模拟。</div>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
              <div className="card" style={{ padding: 18 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
                  <Layers size={16} color="#7C3AED" />
                  <span style={{ fontWeight: 700, fontSize: 14 }}>DIP 2.0 病种分值试算（辽源等 DIP 统筹区）</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    病种编码（ICD-10+手术）
                    <input className="input" value={dipCode} onChange={(e) => setDipCode(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    病种名称
                    <input className="input" value={dipName} onChange={(e) => setDipName(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    DIP 版本编码
                    <input className="input" value={dipVersion} onChange={(e) => setDipVersion(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    医疗机构调整系数
                    <input className="input" value={dipOrgFactor} onChange={(e) => setDipOrgFactor(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    病种分值（score_points）
                    <input className="input" value={dipPoints} onChange={(e) => setDipPoints(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    统筹区点值（元/分）
                    <input className="input" value={dipPointVal} onChange={(e) => setDipPointVal(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    实际总费用（元）
                    <input className="input" value={dipFee} onChange={(e) => setDipFee(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                  <label style={{ fontSize: 12, color: "#475569" }}>
                    住院天数
                    <input className="input" value={dipDays} onChange={(e) => setDipDays(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
                  </label>
                </div>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 12, fontSize: 12.5, color: "#334155", cursor: "pointer" }}>
                  <input type="checkbox" checked={dipInnovDrug} onChange={(e) => setDipInnovDrug(e.target.checked)} />
                  含商保创新药目录药品（豁免常规 DIP 控费，推荐特例单议）
                </label>
                <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
                  <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void handleRunDip()}>
                    执行 DIP 2.0 测算
                  </button>
                </div>
              </div>

              <div className="card" style={{ padding: 18 }}>
                <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 10 }}>DIP 2.0 试算结果</div>
                {dipRes ? (
                  <div style={{ padding: 14, borderRadius: 10, background: "#F5F3FF", border: "1px solid #DDD6FE", fontSize: 12.5, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <strong>{String(dipRes.dip_code ?? "-")} · {String(dipRes.dip_name ?? "")}</strong>
                      <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
                        {(() => {
                          const oKey = String(dipRes.outlier_type || "normal");
                          const b = OUTLIER_BADGE[oKey] || OUTLIER_BADGE.normal;
                          return (
                            <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: b.bg, color: b.color, border: `1px solid ${b.border}` }}>
                              {b.label}
                            </span>
                          );
                        })()}
                        {Boolean(dipRes.special_case_recommended) && (
                          <span style={{ fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#FEE2E2", color: "#991B1B", border: "1px solid #FCA5A5" }}>
                            推荐申报特例单议 · {String(dipRes.special_case_quota_hint || "DIP ≤ 5‰")}
                          </span>
                        )}
                      </div>
                    </div>
                    <div>标准支付：<strong>¥{String(dipRes.standard_fee ?? "0")}</strong> ｜ 实际费用：<strong>¥{String(dipRes.actual_fee ?? "0")}</strong> ｜ 盈亏：<strong>¥{String(dipRes.profit_loss ?? "0")}</strong></div>
                    <div>费用倍率：{String(dipRes.cost_ratio ?? "-")} ｜ 日均费用：¥{String(dipRes.per_diem_actual ?? "0")} ｜ 机构系数：{String(dipRes.org_factor ?? "1.0000")}</div>
                  </div>
                ) : (
                  <div style={{ color: "#94A3B8", fontSize: 13, padding: "24px 0" }}>输入分值、点值与实际费用后点击左侧按钮执行 DIP 2.0 测算。</div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "special" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <FileText size={16} color="#7C3AED" />
              <span style={{ fontWeight: 700, fontSize: 14 }}>登记超支说明 / 特例单议</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "180px 180px 1fr auto", gap: 10, alignItems: "end" }}>
              <label style={{ fontSize: 12, color: "#475569" }}>
                就诊 ID (encounter_id)
                <input className="input" value={newEncId} onChange={(e) => setNewEncId(e.target.value)} style={{ width: "100%", marginTop: 4 }} placeholder="例如 1001" />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                申报类型
                <select value={newApplyType} onChange={(e) => setNewApplyType(e.target.value)} style={{ width: "100%", height: 34, marginTop: 4, borderRadius: 8, border: "1px solid #CBD5E1", padding: "0 8px" }}>
                  <option value="special_case">特例单议</option>
                  <option value="overrun_note">超支说明</option>
                  <option value="high_multiplier">高倍率特例</option>
                  <option value="pay_by_day">按床日结算</option>
                </select>
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                申报理由说明
                <input className="input" value={newReason} onChange={(e) => setNewReason(e.target.value)} style={{ width: "100%", marginTop: 4 }} placeholder="请输入临床超支原因与佐证依据..." />
              </label>
              <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void handleCreateApply()}>提交申报</button>
            </div>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <div style={{ fontWeight: 700, fontSize: 14, marginBottom: 12 }}>历史与待审申报（{applies.length} 条）</div>
            <div style={{ overflowX: "auto" }}>
              <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 10px" }}>住院号 / 科室</th>
                    <th style={{ padding: "8px 10px" }}>类型</th>
                    <th style={{ padding: "8px 10px" }}>DRG / 盈亏</th>
                    <th style={{ padding: "8px 10px" }}>申报理由</th>
                    <th style={{ padding: "8px 10px" }}>状态</th>
                    <th style={{ padding: "8px 10px" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {applies.map((a) => {
                    const st = STATUS_LABEL[a.status] || { label: a.status, bg: "#F1F5F9", color: "#475569" };
                    const canDecide = a.status === "submitted" || a.status === "pending";
                    return (
                      <tr key={a.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                        <td style={{ padding: "8px 10px" }}>
                          <div style={{ fontWeight: 600 }}>{a.visit_no || `#${a.encounter_id}`}</div>
                          <div style={{ fontSize: 11.5, color: "#64748B" }}>{a.dept_name || "-"}</div>
                        </td>
                        <td style={{ padding: "8px 10px" }}>{APPLY_TYPE_LABEL[a.apply_type] || a.apply_type}</td>
                        <td style={{ padding: "8px 10px", fontVariantNumeric: "tabular-nums" }}>
                          {a.drg_code || "-"} {a.profit_loss ? ` / ¥${a.profit_loss}` : ""}
                        </td>
                        <td style={{ padding: "8px 10px", maxWidth: 320 }}>{a.reason_text}</td>
                        <td style={{ padding: "8px 10px" }}>
                          <span style={{ background: st.bg, color: st.color, padding: "2px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 600 }}>{st.label}</span>
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          {canDecide ? (
                            <div style={{ display: "inline-flex", gap: 6 }}>
                              <button type="button" className="btn btn-sm" onClick={() => void handleDecide(a.id, true)}><CheckCircle2 size={13} color="#059669" /> 通过</button>
                              <button type="button" className="btn btn-sm" onClick={() => void handleDecide(a.id, false)}><XCircle size={13} color="#DC2626" /> 驳回</button>
                            </div>
                          ) : (
                            <span style={{ fontSize: 11.5, color: "#94A3B8" }}>{a.insur_comment || "-"}</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {applies.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>暂无记录</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DrgBoardModule;
