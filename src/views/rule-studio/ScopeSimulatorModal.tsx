import React, { useState } from "react";
import { CheckCircle2, Search, ShieldAlert, X, XCircle } from "lucide-react";
import { DeptCodePicker } from "../../components/DeptCodePicker";
import { apiFetch } from "../../lib/api";
import {
  AUDIT_SCENE_OPTIONS,
  AuditSceneKey,
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  SKIP_REASON_LABELS,
  ScopeOption,
  severityMeta
} from "./ruleTypes";

interface ScopeSimMatched {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  base_severity: string;
  effective_severity: string;
  is_shadow: boolean;
  specificity_score: number;
  effective_date_used?: string | null;
  winning_binding: {
    id: number;
    target_type: string;
    binding_effect: string;
    item_code: string;
    item_name?: string | null;
    dept_code?: string | null;
    override_severity?: string | null;
  };
  scope_summary_cn: string;
}

interface ScopeSimSkipped {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  skip_reason: string;
  skip_detail?: string | null;
  scope_summary_cn: string;
}

interface ScopeSimResult {
  resolved_item: {
    item_code: string;
    std_code?: string | null;
    insur_code?: string | null;
    item_category?: string | null;
    category_chain: string[];
  };
  matched_rules: ScopeSimMatched[];
  skipped_rules: ScopeSimSkipped[];
  summary: {
    matched_count: number;
    shadow_count: number;
    skipped_count: number;
    skip_breakdown: Record<string, number>;
  };
}

interface ScopeSimulatorModalProps {
  open: boolean;
  ruleId?: number;
  defaultItemCode?: string;
  visitScopeOptions?: ScopeOption[];
  patientScopeOptions?: ScopeOption[];
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const ScopeSimulatorModal: React.FC<ScopeSimulatorModalProps> = ({
  open,
  ruleId,
  defaultItemCode = "",
  visitScopeOptions = DEFAULT_VISIT_SCOPES,
  patientScopeOptions = DEFAULT_PATIENT_SCOPES,
  onClose,
  onNotify
}) => {
  const today = new Date().toISOString().slice(0, 10);
  const [itemCode, setItemCode] = useState(defaultItemCode);
  const [deptCode, setDeptCode] = useState("");
  const [orderDeptCode, setOrderDeptCode] = useState("");
  const [visitType, setVisitType] = useState("20");
  const [patientType, setPatientType] = useState("31");
  const [scene, setScene] = useState<AuditSceneKey>("pre_order");
  const [fnCode, setFnCode] = useState("");
  const [insuplcAdmdvs, setInsuplcAdmdvs] = useState("");
  const [isSelfPay, setIsSelfPay] = useState(false);
  const [chargedDate, setChargedDate] = useState(today);
  const [evalDate, setEvalDate] = useState(today);
  const [onlyCurrentRule, setOnlyCurrentRule] = useState(Boolean(ruleId));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ScopeSimResult | null>(null);
  const [picks, setPicks] = useState<Array<{ code: string; name: string }>>([]);

  if (!open) return null;

  const searchItems = async (kw: string) => {
    if (!kw.trim()) {
      setPicks([]);
      return;
    }
    try {
      const res = await apiFetch<{
        items: Array<{
          std_code: string;
          item_name?: string;
          std_name?: string;
          generic_name?: string | null;
        }>;
      }>(
        `/api/v1/catalog/std-items?limit=8&keyword=${encodeURIComponent(kw.trim())}`
      );
      setPicks(
        (res.items || []).map((i) => ({
          code: i.std_code,
          name: (i.item_name || i.std_name || i.generic_name || "").trim()
        }))
      );
    } catch {
      setPicks([]);
    }
  };

  const handleSimulate = async () => {
    if (!itemCode.trim() && !fnCode.trim()) {
      onNotify("请输入项目编码或业务触发环节码后再诊断", true);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<ScopeSimResult>("/api/v1/rules/scope-simulate", {
        method: "POST",
        body: JSON.stringify({
          item_code: itemCode.trim(),
          dept_code: deptCode.trim() || null,
          order_dept_code: orderDeptCode.trim() || null,
          visit_type: visitType,
          patient_type: patientType,
          scene,
          fn_code: fnCode.trim() || null,
          is_self_pay: isSelfPay,
          charged_date: chargedDate || null,
          eval_date: evalDate || null,
          insuplc_admdvs: insuplcAdmdvs.trim() || null,
          rule_id: onlyCurrentRule && ruleId ? ruleId : null
        })
      });
      setResult(res);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "范围诊断模拟失败", true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1150,
        background: "rgba(15, 23, 42, 0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16
      }}
      onClick={onClose}
    >
      <div
        className="card"
        style={{
          width: "min(880px, 96vw)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          padding: 0
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "12px 18px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <div>
            <strong style={{ fontSize: 15 }}>适用范围诊断模拟器</strong>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              模拟指定项目/科室/人群/日期，查看哪些已生效规则命中、精确度优先级中标绑定，以及被范围跳过的原因
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose} aria-label="关闭">
            <X size={14} />
          </button>
        </div>

        <div style={{ padding: 16, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: 12,
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 10
            }}
          >
            <div style={{ position: "relative" }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>项目编码（院内/标准/国码）</div>
              <input
                className="input"
                value={itemCode}
                onChange={(e) => {
                  setItemCode(e.target.value);
                  void searchItems(e.target.value);
                }}
                placeholder="输入项目编码或名称搜索"
                style={{ fontSize: 12 }}
              />
              {picks.length > 0 && (
                <div
                  className="card"
                  style={{
                    position: "absolute",
                    top: 52,
                    left: 0,
                    right: 0,
                    maxHeight: 160,
                    overflowY: "auto",
                    zIndex: 40,
                    padding: 4
                  }}
                >
                  {picks.map((p, idx) => (
                    <div
                      key={`${p.code}-${idx}`}
                      title={[p.name, p.code].filter(Boolean).join(" | ")}
                      onClick={() => {
                        setItemCode(p.code);
                        setPicks([]);
                      }}
                      style={{
                        padding: "5px 6px",
                        fontSize: 11.5,
                        cursor: "pointer",
                        borderRadius: 4,
                        display: "flex",
                        flexDirection: "column",
                        gap: 1,
                        borderBottom: "1px solid #f1f5f9"
                      }}
                    >
                      <strong
                        style={{
                          color: "#0f172a",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {p.name || p.code}
                      </strong>
                      {p.name && p.name !== p.code && (
                        <span
                          style={{
                            fontSize: 10.5,
                            color: "var(--text-muted)",
                            fontFamily: "ui-monospace, Consolas, monospace",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {p.code}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>就诊科室</div>
              <DeptCodePicker value={deptCode} onChange={setDeptCode} placeholder="留空表示未传入" allowClear clearLabel="未指定" compact />
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>开单科室（可选）</div>
              <DeptCodePicker value={orderDeptCode} onChange={setOrderDeptCode} placeholder="留空同就诊科室" allowClear clearLabel="未指定" compact />
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>就诊类型</div>
              <select className="select" style={{ fontSize: 12 }} value={visitType} onChange={(e) => setVisitType(e.target.value)}>
                {visitScopeOptions.map((o) => (
                  <option key={o.code} value={o.code}>{o.code} · {o.name}</option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>参保人群</div>
              <select className="select" style={{ fontSize: 12 }} value={patientType} onChange={(e) => setPatientType(e.target.value)}>
                {patientScopeOptions.map((o) => (
                  <option key={o.code} value={o.code}>{o.code} · {o.name}</option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>审核阶段</div>
              <select className="select" style={{ fontSize: 12 }} value={scene} onChange={(e) => setScene(e.target.value as AuditSceneKey)}>
                {AUDIT_SCENE_OPTIONS.map((o) => (
                  <option key={o.code} value={o.code}>{o.name}</option>
                ))}
              </select>
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>计费发生日</div>
              <input type="date" className="input" style={{ fontSize: 12 }} value={chargedDate} onChange={(e) => setChargedDate(e.target.value)} />
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>审核执行日</div>
              <input type="date" className="input" style={{ fontSize: 12 }} value={evalDate} onChange={(e) => setEvalDate(e.target.value)} />
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>触发环节码（可选）</div>
              <input className="input" style={{ fontSize: 12 }} value={fnCode} onChange={(e) => setFnCode(e.target.value)} placeholder="如 1013 / 1020" />
            </div>

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>参保地区划码（异地模拟）</div>
              <input className="input" style={{ fontSize: 12 }} value={insuplcAdmdvs} onChange={(e) => setInsuplcAdmdvs(e.target.value)} placeholder="如 220100 / 230100" />
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", gap: 14, fontSize: 12 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                <input type="checkbox" checked={isSelfPay} onChange={(e) => setIsSelfPay(e.target.checked)} />
                模拟自费项目
              </label>
              {ruleId && (
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input type="checkbox" checked={onlyCurrentRule} onChange={(e) => setOnlyCurrentRule(e.target.checked)} />
                  仅诊断当前规则 (#{ruleId})
                </label>
              )}
            </div>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleSimulate()} disabled={busy}>
              <Search size={13} /> {busy ? "诊断中..." : "执行范围诊断"}
            </button>
          </div>

          {result && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  gap: 10,
                  flexWrap: "wrap",
                  fontSize: 12,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#eff6ff",
                  border: "1px solid #bfdbfe"
                }}
              >
                <span>标准码：<strong>{result.resolved_item.std_code || "-"}</strong></span>
                <span>医保码：<strong>{result.resolved_item.insur_code || "-"}</strong></span>
                <span>分类链：<strong>{result.resolved_item.category_chain.join(" → ") || "无"}</strong></span>
                <span className="pill pill-green" style={{ fontSize: 10.5 }}>生效命中 {result.summary.matched_count}</span>
                {result.summary.shadow_count > 0 && (
                  <span className="pill pill-amber" style={{ fontSize: 10.5 }}>灰度观察 {result.summary.shadow_count}</span>
                )}
                <span className="pill pill-gray" style={{ fontSize: 10.5 }}>范围跳过 {result.summary.skipped_count}</span>
              </div>

              <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
                <div style={{ padding: "6px 10px", background: "#f0fdf4", borderBottom: "1px solid #bbf7d0", fontSize: 12, fontWeight: 700, color: "#166534", display: "flex", alignItems: "center", gap: 5 }}>
                  <CheckCircle2 size={13} /> 适用并生效的规则（{result.matched_rules.length}）
                </div>
                {result.matched_rules.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 12, color: "var(--text-muted)" }}>当前模拟条件下无已生效规则命中（仅扫描已发布 verified 规则）。</div>
                ) : (
                  <table className="table" style={{ width: "100%", fontSize: 11.5, margin: 0 }}>
                    <thead>
                      <tr>
                        <th>规则</th>
                        <th style={{ width: 95 }}>生效级别</th>
                        <th style={{ width: 170 }}>中标绑定 (优先级分)</th>
                        <th>范围摘要</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.matched_rules.map((m) => {
                        const sm = severityMeta(m.effective_severity);
                        return (
                          <tr key={m.rule_id}>
                            <td>
                              <strong>{m.rule_name}</strong>
                              <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>
                                {m.rule_code} {m.is_shadow ? "· 灰度观察" : ""}
                              </div>
                            </td>
                            <td>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: sm.color, background: sm.bg, padding: "2px 6px", borderRadius: 999 }}>
                                {sm.label}
                              </span>
                            </td>
                            <td>
                              <div style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                                [{m.winning_binding.target_type}] {m.winning_binding.item_code}
                              </div>
                              <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                                科室:{m.winning_binding.dept_code || "全院"} · 权重:{m.specificity_score}
                              </div>
                            </td>
                            <td style={{ fontSize: 11, color: "var(--text-sub)" }}>{m.scope_summary_cn}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>

              <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
                <div style={{ padding: "6px 10px", background: "#fef2f2", borderBottom: "1px solid #fecaca", fontSize: 12, fontWeight: 700, color: "#991b1b", display: "flex", alignItems: "center", gap: 5 }}>
                  <XCircle size={13} /> 已绑定但被范围跳过的规则（{result.skipped_rules.length}）
                </div>
                {result.skipped_rules.length === 0 ? (
                  <div style={{ padding: 12, fontSize: 12, color: "var(--text-muted)" }}>无被范围跳过的规则。</div>
                ) : (
                  <table className="table" style={{ width: "100%", fontSize: 11.5, margin: 0 }}>
                    <thead>
                      <tr>
                        <th>规则</th>
                        <th style={{ width: 130 }}>跳过原因</th>
                        <th>详细说明</th>
                      </tr>
                    </thead>
                    <tbody>
                      {result.skipped_rules.map((s) => (
                        <tr key={s.rule_id}>
                          <td>
                            <strong>{s.rule_name}</strong>
                            <div style={{ fontSize: 10.5, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>{s.rule_code}</div>
                          </td>
                          <td>
                            <span className="pill pill-amber" style={{ fontSize: 10.5, display: "inline-flex", alignItems: "center", gap: 3 }}>
                              <ShieldAlert size={10} /> {SKIP_REASON_LABELS[s.skip_reason] || s.skip_reason}
                            </span>
                          </td>
                          <td style={{ fontSize: 11.5, color: "var(--text-sub)" }}>{s.skip_detail || "-"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
