import React, { useMemo, useState } from "react";
import { History, Play, X, Zap } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  AUDIT_SCENE_OPTIONS,
  AstPayload,
  AuditSceneKey,
  CanonicalField,
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  IndicatorItem,
  RejectedScopeCandidate,
  ReplayResult,
  RuleActionConfig,
  RuleBindingRow,
  SKIP_REASON_LABELS,
  SandboxOut,
  TraceNode,
  collectUnknownTraceReasons,
  extractAstExtraFields,
  severityMeta
} from "./ruleTypes";

export interface SandboxDraftState {
  ageY: string;
  ageM: string;
  gender: string;
  deptCode: string;
  stayDays: string;
  dosedDays: string;
  qty: string;
  unitPrice: string;
  visitType: string;
  patientType: string;
  scene: AuditSceneKey;
  checkScope: boolean;
  diag: string;
  emrText: string;
  isSelfPay: boolean;
  extraVarsText: string;
}

export const INITIAL_SANDBOX_DRAFT: SandboxDraftState = {
  ageY: "65",
  ageM: "0",
  gender: "男",
  deptCode: "CARDIO",
  stayDays: "10",
  dosedDays: "35",
  qty: "1",
  unitPrice: "120.00",
  visitType: "20",
  patientType: "31",
  scene: "pre_order",
  checkScope: true,
  diag: "E11.9 2型糖尿病",
  emrText: "患者病程记录提示低蛋白血症，需支持治疗。",
  isSelfPay: false,
  extraVarsText: ""
};

const EXTRA_FIELD_PLACEHOLDERS: Record<string, string> = {
  OrgGrade: "如 三级甲等",
  OrgType: "如 综合医院",
  OrgName: "如 协和医院",
  Doctor: "如 张医生",
  PatDept: "如 CARDIO",
  PatDeptType: "如 98(日间)",
  ItemDept: "如 心内科",
  FetusAmt: "如 1",
  TMoneyMax: "如 500.00",
  PayPriceLimit: "如 500.00",
  InsurCode: "如 Z001",
  PrevDayDec: "如 3",
  HCV_Amt: "如 50",
  A000: "如 阳性",
  MA01: "如 1",
  ItemCheck01: "如 10",
  D01: "如 1000",
  D09: "如 500",
  PCAmount: "如 4"
};

function parseExtraVarsMap(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || !line.includes("=")) continue;
    const eq = line.indexOf("=");
    const k = line.slice(0, eq).trim();
    const v = line.slice(eq + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function setExtraVarLine(raw: string, key: string, value: string): string {
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const nextLines: string[] = [];
  let replaced = false;
  for (const line of lines) {
    const eq = line.indexOf("=");
    if (eq > 0 && line.slice(0, eq).trim() === key) {
      replaced = true;
      if (value !== "") nextLines.push(`${key}=${value}`);
    } else {
      nextLines.push(line);
    }
  }
  if (!replaced && value !== "") nextLines.push(`${key}=${value}`);
  return nextLines.join("\n");
}

function buildFieldLabelMap(
  canonicalFields?: CanonicalField[],
  indicators?: IndicatorItem[]
): Record<string, string> {
  const m: Record<string, string> = {};
  for (const f of canonicalFields || []) m[f.code] = f.name;
  for (const ind of indicators || []) m[ind.code] = ind.name;
  m.ProNoteA02 = "病程记录";
  m.DisNote01 = "患者诊断";
  return m;
}

export function buildSandboxContext(
  draft: SandboxDraftState,
  sampleItemCode?: string,
  sampleItemName?: string
): Record<string, unknown> {
  const diagParts = draft.diag.trim().split(/\s+/);
  const variables = parseExtraVarsMap(draft.extraVarsText);
  if (variables.Doctor && !variables.doctor_name) {
    variables.doctor_name = variables.Doctor;
  }
  const item: Record<string, unknown> = {
    item_code: sampleItemCode || "DRUG_DEMO",
    item_name: sampleItemName || "试算项目",
    unit_price: draft.unitPrice || "120.00",
    qty: draft.qty || "1",
    dosed_days: draft.dosedDays || "1",
    is_self_pay: draft.isSelfPay
  };
  if (variables.TMoneyMax || variables.PayPriceLimit) {
    item.limit_price = variables.TMoneyMax || variables.PayPriceLimit;
  }
  if (variables.InsurCode) {
    item.insur_code = variables.InsurCode;
  }
  const ctx: Record<string, unknown> = {
    visit_type: draft.visitType,
    patient_type: draft.patientType,
    dept_code: variables.PatDept || draft.deptCode,
    age_years: Number(draft.ageY) || 0,
    age_months: Number(draft.ageM) || 0,
    gender: draft.gender,
    stay_days: draft.stayDays || "1",
    primary_diag_code: diagParts[0] || "E11.9",
    diag_codes: [diagParts[0] || "E11.9"],
    diag_names: [draft.diag],
    emr_texts: draft.emrText.trim() ? [draft.emrText.trim()] : [],
    variables,
    items: [item]
  };
  if (variables.FetusAmt) {
    ctx.fetus_amt = variables.FetusAmt;
  }
  return ctx;
}

const SandboxFormBody: React.FC<{
  draft: SandboxDraftState;
  astPayload?: AstPayload;
  fieldLabelMap?: Record<string, string>;
  onChange: (next: SandboxDraftState) => void;
}> = ({ draft, astPayload, fieldLabelMap, onChange }) => {
  const [varsOpen, setVarsOpen] = useState(false);
  const extraFields = useMemo(() => extractAstExtraFields(astPayload), [astPayload]);
  const varsMap = useMemo(() => parseExtraVarsMap(draft.extraVarsText), [draft.extraVarsText]);
  return (
  <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>年龄(岁)</div>
        <input className="input tabular" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.ageY} onChange={(e) => onChange({ ...draft, ageY: e.target.value })} />
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>住院天数</div>
        <input className="input tabular" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.stayDays} onChange={(e) => onChange({ ...draft, stayDays: e.target.value })} />
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>开药天数</div>
        <input className="input tabular" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.dosedDays} onChange={(e) => onChange({ ...draft, dosedDays: e.target.value })} />
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>单次数量</div>
        <input className="input tabular" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.qty} onChange={(e) => onChange({ ...draft, qty: e.target.value })} />
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>单价(元)</div>
        <input className="input tabular" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.unitPrice} onChange={(e) => onChange({ ...draft, unitPrice: e.target.value })} />
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>性别</div>
        <select className="select" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.gender} onChange={(e) => onChange({ ...draft, gender: e.target.value })}>
          <option value="男">男</option>
          <option value="女">女</option>
        </select>
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>就诊类型</div>
        <select className="select" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.visitType} onChange={(e) => onChange({ ...draft, visitType: e.target.value })}>
          {DEFAULT_VISIT_SCOPES.map((o) => (
            <option key={o.code} value={o.code}>{o.name}</option>
          ))}
        </select>
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>参保人群</div>
        <select className="select" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.patientType} onChange={(e) => onChange({ ...draft, patientType: e.target.value })}>
          {DEFAULT_PATIENT_SCOPES.map((o) => (
            <option key={o.code} value={o.code}>{o.name}</option>
          ))}
        </select>
      </div>
      <div>
        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>就诊科室</div>
        <input className="input" style={{ fontSize: 12, padding: "4px 6px" }} value={draft.deptCode} onChange={(e) => onChange({ ...draft, deptCode: e.target.value })} placeholder="如 CARDIO / ICU" />
      </div>
    </div>
    <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5 }}>
        <span style={{ color: "var(--text-muted)" }}>阶段</span>
        <select className="select" style={{ fontSize: 11.5, padding: "2px 6px", width: 110 }} value={draft.scene} onChange={(e) => onChange({ ...draft, scene: e.target.value as AuditSceneKey })}>
          {AUDIT_SCENE_OPTIONS.map((o) => (
            <option key={o.code} value={o.code}>{o.name}</option>
          ))}
        </select>
      </div>
      <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, cursor: "pointer" }}>
        <input type="checkbox" checked={draft.checkScope} onChange={(e) => onChange({ ...draft, checkScope: e.target.checked })} />
        校验适用范围
      </label>
    </div>
    {extraFields.length > 0 && (
      <div
        style={{
          padding: "8px 10px",
          borderRadius: 8,
          background: "#f0f9ff",
          border: "1px solid #bae6fd",
          display: "flex",
          flexDirection: "column",
          gap: 6
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#0369a1" }}>
          当前规则所需扩展指标（自动识别）
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
          {extraFields.map((code) => {
            const label = fieldLabelMap?.[code];
            return (
              <div key={code}>
                <div style={{ fontSize: 10.5, color: "#0c4a6e", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={`${label || code} (${code})`}>
                  {label && label !== code ? `${label} (${code})` : code}
                </div>
                <input
                  className="input"
                  style={{ fontSize: 12, padding: "3px 6px", background: "#fff" }}
                  value={varsMap[code] || ""}
                  placeholder={EXTRA_FIELD_PLACEHOLDERS[code] || `填写 ${code}`}
                  onChange={(e) =>
                    onChange({
                      ...draft,
                      extraVarsText: setExtraVarLine(draft.extraVarsText, code, e.target.value)
                    })
                  }
                />
              </div>
            );
          })}
        </div>
      </div>
    )}
    <div>
      <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>主诊断 (ICD 名称)</div>
      <input className="input" style={{ fontSize: 12, padding: "4px 7px" }} value={draft.diag} onChange={(e) => onChange({ ...draft, diag: e.target.value })} />
    </div>
    <div>
      <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>病程记录文本（留空可模拟缺少依据转复核）</div>
      <textarea className="textarea" rows={2} style={{ fontSize: 12 }} value={draft.emrText} onChange={(e) => onChange({ ...draft, emrText: e.target.value })} />
    </div>
    <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
      <input type="checkbox" checked={draft.isSelfPay} onChange={(e) => onChange({ ...draft, isSelfPay: e.target.checked })} />
      模拟自费项目（验证自费免检逻辑）
    </label>
    <div>
      <button
        type="button"
        onClick={() => setVarsOpen((v) => !v)}
        style={{ border: 0, background: "transparent", padding: 0, color: "var(--primary)", fontSize: 11.5, fontWeight: 500, cursor: "pointer" }}
      >
        {varsOpen ? "▾ 收起" : "▸ 展开"} 扩展指标变量 (variables，每行 变量名=值)
      </button>
      {varsOpen && (
        <textarea
          className="textarea"
          rows={3}
          style={{ marginTop: 5, fontSize: 11.5, fontFamily: "ui-monospace, Consolas, monospace" }}
          value={draft.extraVarsText}
          onChange={(e) => onChange({ ...draft, extraVarsText: e.target.value })}
          placeholder={"例如：\nOrgName=协和医院\nCX01Amt=1\nHCV_Amt=50"}
        />
      )}
    </div>
  </div>
  );
};

const RejectedCandidatesBlock: React.FC<{ candidates?: RejectedScopeCandidate[] }> = ({ candidates }) => {
  if (!candidates || candidates.length === 0) return null;
  return (
    <div
      style={{
        marginTop: 7,
        padding: "7px 9px",
        borderRadius: 7,
        background: "#f8fafc",
        border: "1px solid #e2e8f0",
        fontSize: 11,
        color: "#475569",
        display: "flex",
        flexDirection: "column",
        gap: 3
      }}
    >
      <div style={{ fontWeight: 700, color: "#334155" }}>
        绑定范围筛选诊断链（淘汰候选 {candidates.length} 条）
      </div>
      {candidates.map((c, i) => (
        <div key={`${c.binding_id}-${c.reason}-${i}`} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>绑定 #{c.binding_id}</span>
          <span className="tabular">特异分 {c.score}</span>
          <span>{SKIP_REASON_LABELS[c.reason] || c.reason}</span>
        </div>
      ))}
    </div>
  );
};

function formatEvalValueCn(val?: string): string {
  if (val === "TRUE") return "成立";
  if (val === "FALSE") return "不成立";
  if (val === "UNKNOWN") return "缺少依据";
  if (val === "SHORT_CIRCUIT") return "特批放行";
  return val || "—";
}

const EvalResultCard: React.FC<{
  sandboxOut: SandboxOut | null;
  severity: string;
  memo?: string;
  fieldLabelMap?: Record<string, string>;
}> = ({ sandboxOut, severity, memo, fieldLabelMap }) => {
  if (!sandboxOut) {
    return (
      <div style={{ padding: 12, textAlign: "center", color: "var(--text-muted)", background: "#f8fafc", borderRadius: 8, fontSize: 12 }}>
        点击试算后，积木画布将同步亮起各节点求值结果
      </div>
    );
  }
  const sev = severityMeta(severity);
  const rejectedCandidates = sandboxOut.trace?.rejected_candidates;
  if (sandboxOut.trace?.node_type === "ScopeFiltered") {
    return (
      <div style={{ padding: "10px 12px", borderRadius: 9, background: "#f8fafc", border: "1px solid #cbd5e1", color: "#334155", fontSize: 12.5 }}>
        <strong>○ 未命中适用范围 · 已跳过</strong>（耗时 {sandboxOut.elapsed_us}µs）
        <div style={{ fontSize: 11.5, marginTop: 2, color: "#64748b" }}>
          {sandboxOut.trace.detail || "当前用例不满足该规则的适用范围配置（取消勾选「校验适用范围」可强测 AST）"}
        </div>
        <RejectedCandidatesBlock candidates={rejectedCandidates} />
      </div>
    );
  }
  if (sandboxOut.trace?.node_type === "SelfPayExempt") {
    return (
      <div style={{ padding: "10px 12px", borderRadius: 9, background: "#eff6ff", border: "1px solid #93c5fd", color: "#1e40af", fontSize: 12.5 }}>
        <strong>✓ 自费项目免检放行</strong>（耗时 {sandboxOut.elapsed_us}µs）
        <div style={{ fontSize: 11.5, marginTop: 2 }}>{sandboxOut.trace.detail || "规则未开启 apply_to_self_pay"}</div>
        <RejectedCandidatesBlock candidates={rejectedCandidates} />
      </div>
    );
  }
  if (sandboxOut.short_circuited) {
    return (
      <div style={{ padding: "10px 12px", borderRadius: 9, background: "#f5f3ff", border: "1px solid #c4b5fd", color: "#5b21b6", fontSize: 12.5 }}>
        <strong>✓ 特批额度短路放行</strong>（耗时 {sandboxOut.elapsed_us}µs）
        <RejectedCandidatesBlock candidates={rejectedCandidates} />
      </div>
    );
  }
  if (sandboxOut.needs_review) {
    const reasons = collectUnknownTraceReasons(sandboxOut.trace, fieldLabelMap);
    return (
      <div style={{ padding: "10px 12px", borderRadius: 9, background: "#fffbeb", border: "1px solid #fcd34d", color: "#92400e", fontSize: 12.5 }}>
        <strong>⚠ 需转事中复核（缺少依据）</strong>（耗时 {sandboxOut.elapsed_us}µs）
        {reasons.length > 0 ? (
          <ul style={{ margin: "5px 0 0", paddingLeft: 16, fontSize: 11.5, lineHeight: 1.5 }}>
            {reasons.slice(0, 4).map((r, i) => (
              <li key={`${r.label}-${i}`}>
                <strong>{r.label}</strong>：{r.reason}
              </li>
            ))}
          </ul>
        ) : (
          <div style={{ fontSize: 11.5, marginTop: 2 }}>关键判定依据缺失，三值安全保护不直接误拦。</div>
        )}
        <RejectedCandidatesBlock candidates={rejectedCandidates} />
      </div>
    );
  }
  if (sandboxOut.triggered) {
    return (
      <div style={{ padding: "10px 12px", borderRadius: 9, background: "#fef2f2", border: "1px solid #fca5a5", color: "#991b1b", fontSize: 12.5 }}>
        <strong>✕ 命中违规 · 触发「{sev.label}」</strong>（求值={formatEvalValueCn(sandboxOut.value)}，耗时 {sandboxOut.elapsed_us}µs）
        {memo && <div style={{ fontSize: 11.5, marginTop: 2 }}>{memo}</div>}
        <RejectedCandidatesBlock candidates={rejectedCandidates} />
      </div>
    );
  }
  return (
    <div style={{ padding: "10px 12px", borderRadius: 9, background: "#ecfdf5", border: "1px solid #86efac", color: "#065f46", fontSize: 12.5 }}>
      <strong>✓ 合规通过 · 未触发拦截</strong>（求值={formatEvalValueCn(sandboxOut.value)}，耗时 {sandboxOut.elapsed_us}µs）
      <RejectedCandidatesBlock candidates={rejectedCandidates} />
    </div>
  );
};

interface SandboxVerifyTabProps {
  ruleId?: number;
  severity: string;
  memo?: string;
  astPayload: AstPayload;
  visitScopes?: string[];
  patientScopes?: string[];
  effectiveFrom?: string;
  effectiveTo?: string;
  actionConfig?: RuleActionConfig;
  bindings?: RuleBindingRow[];
  canonicalFields?: CanonicalField[];
  indicators?: IndicatorItem[];
  draft: SandboxDraftState;
  sandboxOut: SandboxOut | null;
  busySandbox: boolean;
  sampleItemCode?: string;
  sampleItemName?: string;
  onDraftChange: (next: SandboxDraftState) => void;
  onRunManualSandbox: (overrideDraft?: SandboxDraftState) => void;
  onApplyTrace?: (trace: TraceNode, triggered: boolean, value: string, needsReview: boolean) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const SandboxVerifyTab: React.FC<SandboxVerifyTabProps> = ({
  ruleId,
  severity,
  memo,
  astPayload,
  visitScopes,
  patientScopes,
  effectiveFrom,
  effectiveTo,
  actionConfig,
  bindings,
  canonicalFields,
  indicators,
  draft,
  sandboxOut,
  busySandbox,
  onDraftChange,
  onRunManualSandbox,
  onApplyTrace,
  onNotify
}) => {
  const fieldLabelMap = useMemo(
    () => buildFieldLabelMap(canonicalFields, indicators),
    [canonicalFields, indicators]
  );
  const [sampleLimit, setSampleLimit] = useState("30");
  const [replayDept, setReplayDept] = useState("");
  const [visitNo, setVisitNo] = useState("");
  const [resolveInds, setResolveInds] = useState(true);
  const [hydrateHis, setHydrateHis] = useState(false);
  const [ignoreBindings, setIgnoreBindings] = useState(false);
  const [ignoreScope, setIgnoreScope] = useState(false);
  const [replayBusy, setReplayBusy] = useState(false);
  const [replayResult, setReplayResult] = useState<ReplayResult | null>(null);

  const runReplay = async () => {
    setReplayBusy(true);
    try {
      const cleanVisit = visitNo.trim();
      const res = await apiFetch<ReplayResult>("/api/v1/audit/sandbox/replay", {
        method: "POST",
        body: JSON.stringify({
          ast_payload: astPayload,
          rule_id: ruleId || null,
          dept_code: cleanVisit ? null : replayDept.trim() || null,
          visit_no: cleanVisit || null,
          resolve_indicators: resolveInds,
          hydrate_from_his: Boolean(cleanVisit && hydrateHis),
          ignore_bindings: ignoreBindings,
          ignore_scope: ignoreScope,
          visit_scopes: visitScopes,
          patient_scopes: patientScopes,
          effective_from: effectiveFrom || undefined,
          effective_to: effectiveTo || undefined,
          action_config: actionConfig || undefined,
          bindings: bindings || undefined,
          sample_limit: Number(sampleLimit) || 30
        })
      });
      setReplayResult(res);
      if (cleanVisit && res.visit_not_found) {
        onNotify(`本地暂未找到住院号「${cleanVisit}」对应的病例`, true);
      } else if (cleanVisit && res.sample_cases[0]) {
        const sc = res.sample_cases[0];
        onNotify(
          `住院号 ${sc.visit_no} 试跑完成：求值=${sc.new_value}，${sc.new_triggered ? "命中拦截" : sc.needs_review ? "转复核" : "合规通过"}`
        );
      } else {
        onNotify(
          `回放完成：抽样 ${res.total_sampled} 例，命中 ${res.triggered_count} 例，转复核 ${res.needs_review_count} 例（新增 ${res.diff_added} / 消失 ${res.diff_removed}）`
        );
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "历史病例回放失败", true);
    } finally {
      setReplayBusy(false);
    }
  };

  const applyPreset = (p: "over_limit" | "missing_emr" | "self_pay") => {
    const next =
      p === "over_limit"
        ? { ...draft, stayDays: "95", dosedDays: "35", emrText: "常规检查无特殊", isSelfPay: false }
        : p === "missing_emr"
          ? { ...draft, emrText: "", isSelfPay: false }
          : { ...draft, isSelfPay: true };
    onDraftChange(next);
    onRunManualSandbox(next);
  };

  return (
    <div className="rs-verify-grid">
      {/* Left: Manual Sandbox */}
      <div className="card" style={{ padding: 14, boxShadow: "none", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <strong style={{ fontSize: 13.5 }}>① 手工临床用例试算</strong>
          <div style={{ display: "flex", gap: 4 }}>
            <button type="button" className="btn btn-sm" style={{ fontSize: 11, padding: "2px 7px" }} onClick={() => applyPreset("over_limit")}>超限</button>
            <button type="button" className="btn btn-sm" style={{ fontSize: 11, padding: "2px 7px" }} onClick={() => applyPreset("missing_emr")}>缺病历</button>
            <button type="button" className="btn btn-sm" style={{ fontSize: 11, padding: "2px 7px" }} onClick={() => applyPreset("self_pay")}>自费</button>
          </div>
        </div>
        <SandboxFormBody draft={draft} astPayload={astPayload} fieldLabelMap={fieldLabelMap} onChange={onDraftChange} />
        <button type="button" className="btn btn-primary" onClick={() => onRunManualSandbox()} disabled={busySandbox}>
          <Play size={13} /> {busySandbox ? "计算中..." : "执行试算并输出结论"}
        </button>
        <EvalResultCard sandboxOut={sandboxOut} severity={severity} memo={memo} fieldLabelMap={fieldLabelMap} />
      </div>

      {/* Right: Historical Encounter Impact Replay */}
      <div className="card" style={{ padding: 14, boxShadow: "none", display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          <strong style={{ fontSize: 13.5 }}>② 历史病例影响面回放（发布前评估）</strong>
          <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
            {ruleId ? `自动与已保存规则 #${ruleId} 对比差异` : "新建规则预览命中面"}
          </span>
        </div>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 8,
            background: "#f8fafc",
            padding: 10,
            borderRadius: 9,
            border: "1px solid var(--border)"
          }}
        >
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              className="input"
              style={{ flex: 1, minWidth: 180, fontSize: 12, fontFamily: "ui-monospace, Consolas, monospace" }}
              value={visitNo}
              onChange={(e) => setVisitNo(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void runReplay();
              }}
              placeholder="输入真实住院号定向试跑（留空则抽样回放）"
            />
            {!visitNo.trim() && (
              <>
                <select className="select" style={{ width: 86, fontSize: 12 }} value={sampleLimit} onChange={(e) => setSampleLimit(e.target.value)}>
                  <option value="20">20 例</option>
                  <option value="30">30 例</option>
                  <option value="50">50 例</option>
                  <option value="100">100 例</option>
                </select>
                <input
                  className="input"
                  style={{ width: 120, fontSize: 12 }}
                  value={replayDept}
                  onChange={(e) => setReplayDept(e.target.value)}
                  placeholder="科室(全院)"
                />
              </>
            )}
            <button type="button" className="btn btn-primary btn-sm" onClick={() => void runReplay()} disabled={replayBusy}>
              <History size={13} /> {replayBusy ? "试跑中..." : visitNo.trim() ? "试跑该病例" : "开始回放对比"}
            </button>
          </div>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 11.5, color: "var(--text-sub)" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={resolveInds} onChange={(e) => setResolveInds(e.target.checked)} />
              自动解析非原生指标
            </label>
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                cursor: visitNo.trim() ? "pointer" : "not-allowed",
                opacity: visitNo.trim() ? 1 : 0.55
              }}
            >
              <input
                type="checkbox"
                checked={hydrateHis}
                disabled={!visitNo.trim()}
                onChange={(e) => setHydrateHis(e.target.checked)}
              />
              实时拉取 HIS 数据（诊断/病历/医嘱）
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={ignoreBindings} onChange={(e) => setIgnoreBindings(e.target.checked)} />
              忽略项目绑定强跑
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
              <input type="checkbox" checked={ignoreScope} onChange={(e) => setIgnoreScope(e.target.checked)} />
              忽略适用范围强跑
            </label>
          </div>
        </div>

        {replayResult ? (
          <>
            {replayResult.visit_not_found && (
              <div style={{ padding: "10px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12 }}>
                未找到住院号 <strong>{replayResult.visit_no_filter}</strong> 对应的本地病例，请确认住院号或先在审签工作台拉取。
              </div>
            )}
            <div className="rs-kpi-grid">
              {[
                { label: "抽样病例", value: replayResult.total_sampled, color: "#2563eb" },
                { label: "范围跳过", value: replayResult.scope_skipped_count ?? 0, color: "#64748b" },
                { label: "新版命中", value: replayResult.triggered_count, color: "#dc2626" },
                { label: "新增命中", value: `+${replayResult.diff_added}`, color: "#dc2626" },
                { label: "不再命中", value: `-${replayResult.diff_removed}`, color: "#059669" },
                { label: "转复核", value: replayResult.needs_review_count, color: "#d97706" },
                { label: "总耗时", value: `${replayResult.elapsed_ms}ms`, color: "#475569" }
              ].map((k) => (
                <div key={k.label} className="rs-kpi-card">
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{k.label}</div>
                  <div className="tabular" style={{ fontSize: 17, fontWeight: 700, color: k.color, marginTop: 2 }}>{k.value}</div>
                </div>
              ))}
            </div>
            {replayResult.visit_no_filter && replayResult.sample_cases[0] && (() => {
              const sc = replayResult.sample_cases[0];
              return (
                <div
                  style={{
                    border: "1px solid #bfdbfe",
                    background: "#eff6ff",
                    borderRadius: 9,
                    padding: "10px 12px",
                    fontSize: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong>
                      真实病例体检：{sc.visit_no}（{sc.dept_name} · {sc.primary_diag}）
                    </strong>
                    {sc.eval_trace && onApplyTrace && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        style={{ padding: "2px 9px", fontSize: 11 }}
                        onClick={() => onApplyTrace(sc.eval_trace!, sc.new_triggered, sc.new_value, sc.needs_review)}
                      >
                        <Zap size={11} /> 同步轨迹到积木画布
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap", color: "#1e3a8a", fontSize: 11.5 }}>
                    <span>医生：{sc.resolved_summary?.doctor_name || "-"}</span>
                    <span>住院天数：{sc.resolved_summary?.stay_days ?? "-"} 天</span>
                    <span>病历文书：{sc.resolved_summary?.emr_doc_count ?? 0} 篇</span>
                    <span>结构化事实：{sc.resolved_summary?.emr_fact_count ?? 0} 项</span>
                  </div>
                  {sc.interception_reason && (
                    <div style={{ color: sc.new_triggered ? "#991b1b" : "#065f46", fontWeight: 600 }}>
                      求值明细：{sc.interception_reason}
                    </div>
                  )}
                </div>
              );
            })()}
            <div style={{ border: "1px solid var(--border)", borderRadius: 9, overflow: "hidden", maxHeight: 280, overflowY: "auto" }}>
              <table className="table" style={{ width: "100%", fontSize: 12 }}>
                <thead>
                  <tr>
                    <th>就诊号</th>
                    <th>科室</th>
                    <th>主诊断</th>
                    <th>明细</th>
                    <th>求值</th>
                    <th>版本对比</th>
                  </tr>
                </thead>
                <tbody>
                  {replayResult.sample_cases.map((c) => (
                    <tr key={c.encounter_id} style={{ background: c.changed ? "#fffbeb" : undefined }}>
                      <td style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{c.visit_no}</td>
                      <td>{c.dept_name}</td>
                      <td>{c.primary_diag}</td>
                      <td className="tabular">{c.item_count}</td>
                      <td>
                        <span className={`pill ${c.new_value === "TRUE" ? "pill-green" : c.new_value === "UNKNOWN" ? "pill-amber" : "pill-gray"}`} style={{ fontSize: 10 }}>
                          {formatEvalValueCn(c.new_value)}
                        </span>
                      </td>
                      <td>
                        {c.skipped_unmatched ? (
                          <span className="pill pill-gray" style={{ fontSize: 10 }} title={c.skip_detail || ""}>
                            {c.skip_reason ? SKIP_REASON_LABELS[c.skip_reason] || c.skip_reason : "跳过"}
                          </span>
                        ) : c.old_triggered === null
                          ? c.new_triggered ? "命中" : c.needs_review ? "复核" : "通过"
                          : c.changed
                            ? <strong style={{ color: c.new_triggered ? "#dc2626" : "#059669" }}>{c.new_triggered ? "新增命中" : "不再命中"}</strong>
                            : "一致"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <div style={{ padding: "36px 16px", textAlign: "center", color: "var(--text-muted)", background: "#f8fafc", border: "1px dashed var(--border)", borderRadius: 9, fontSize: 12.5 }}>
            点击「开始回放对比」，在发布规则前量化评估影响范围，告别“上线即试错”。
          </div>
        )}
      </div>
    </div>
  );
};

interface LiveSandboxDrawerProps {
  open: boolean;
  docked?: boolean;
  ruleCode: string;
  ruleName: string;
  severity: string;
  memo?: string;
  astPayload?: AstPayload;
  canonicalFields?: CanonicalField[];
  indicators?: IndicatorItem[];
  draft: SandboxDraftState;
  sandboxOut: SandboxOut | null;
  busySandbox: boolean;
  onDraftChange: (next: SandboxDraftState) => void;
  onRun: (overrideDraft?: SandboxDraftState) => void;
  onClose: () => void;
}

export const LiveSandboxDrawer: React.FC<LiveSandboxDrawerProps> = ({
  open,
  docked = false,
  ruleCode,
  ruleName,
  severity,
  memo,
  astPayload,
  canonicalFields,
  indicators,
  draft,
  sandboxOut,
  busySandbox,
  onDraftChange,
  onRun,
  onClose
}) => {
  const fieldLabelMap = useMemo(
    () => buildFieldLabelMap(canonicalFields, indicators),
    [canonicalFields, indicators]
  );
  if (!docked && !open) return null;

  const panel = (
      <aside
        className={docked ? "va-card" : "rs-drawer"}
        style={
          docked
            ? {
                position: "static",
                height: "100%",
                maxHeight: "100%",
                minHeight: 0,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                minWidth: 0
              }
            : undefined
        }
      >
        <div
          style={{
            padding: "12px 14px",
            borderBottom: "1px solid var(--va-border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 800, fontSize: 13.5, color: "#0F172A" }}>
            <Zap size={14} style={{ color: "#4F46E5" }} /> 实时沙箱试跑
          </div>
          {docked ? (
            <button
              type="button"
              className="va-btn va-btn-sm"
              style={{ height: 26, fontSize: 11 }}
              onClick={() => onRun()}
              disabled={busySandbox}
            >
              <Play size={11} /> {busySandbox ? "试跑中" : "执行试跑"}
            </button>
          ) : (
            <button type="button" onClick={onClose} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 4 }}>
              <X size={16} />
            </button>
          )}
        </div>
        <div style={{ flex: 1, overflowY: "auto", padding: 13, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ background: "#F8FAFC", padding: "7px 10px", borderRadius: 8, fontSize: 11.5, border: "1px solid #E2E8F0", color: "#334155" }}>
            当前规则：<strong style={{ fontFamily: "ui-monospace, monospace", color: "#4338CA" }}>{ruleCode}</strong> · {ruleName || "未命名规则"}
          </div>
          <div className="rs-chip-row">
            <button
              type="button"
              className="rs-chip"
              onClick={() => {
                const n = { ...draft, stayDays: "95", dosedDays: "35", emrText: "常规复查无特殊", isSelfPay: false };
                onDraftChange(n);
                onRun(n);
              }}
            >
              预设: 超限
            </button>
            <button
              type="button"
              className="rs-chip"
              onClick={() => {
                const n = { ...draft, emrText: "", isSelfPay: false };
                onDraftChange(n);
                onRun(n);
              }}
            >
              预设: 缺病历
            </button>
            <button
              type="button"
              className="rs-chip"
              onClick={() => {
                const n = { ...draft, stayDays: "10", dosedDays: "7", emrText: "患者肌力3级，低蛋白血症", isSelfPay: false };
                onDraftChange(n);
                onRun(n);
              }}
            >
              预设: 合规
            </button>
          </div>
          <SandboxFormBody draft={draft} astPayload={astPayload} fieldLabelMap={fieldLabelMap} onChange={onDraftChange} />
          <EvalResultCard sandboxOut={sandboxOut} severity={severity} memo={memo} fieldLabelMap={fieldLabelMap} />
        </div>
        <div
          style={{
            padding: "9px 14px",
            borderTop: "1px solid var(--va-border)",
            background: "#FAFBFD",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 11,
            color: "#64748B"
          }}
        >
          {docked ? (
            <>
              <span>零副作用演练 · 不污染正式库</span>
              <span style={{ color: "#4F46E5", fontWeight: 700 }}>Diff 检查就绪</span>
            </>
          ) : (
            <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={() => onRun()} disabled={busySandbox}>
              <Play size={13} /> {busySandbox ? "试算中..." : "重新试算并高亮画布积木"}
            </button>
          )}
        </div>
      </aside>
  );

  if (docked) return panel;

  return (
    <>
      <div className="rs-drawer-backdrop" onClick={onClose} />
      {panel}
    </>
  );
};
