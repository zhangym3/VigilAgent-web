import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronDown, ChevronRight, ExternalLink } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { RuleDetail } from "../rule-studio/ruleTypes";
import {
  RuleAstTreeNode,
  SEVERITY_META,
  WorkbenchFinding,
  WorkbenchRuleDetail,
} from "./auditTypes";

const TIER_LABEL: Record<string, string> = {
  national: "国家层",
  province: "省份层",
  city: "地市层",
  hospital: "本院层",
};

const VISIT_LABEL: Record<string, string> = {
  "10": "普通门诊",
  "12": "急诊",
  "13": "门诊慢特病",
  "20": "住院",
};

const PATIENT_LABEL: Record<string, string> = {
  "31": "职工医保",
  "51": "居民医保",
  "41": "离休/特殊",
  "61": "生育保险",
  "10": "其他/自费",
};

const SCENE_LABEL: Record<string, string> = {
  pre_order: "事前开单",
  in_stay: "事中在院",
  pre_discharge: "预出院",
  pre_upload: "上传前校验",
};

const DEPT_MODE_LABEL: Record<string, string> = {
  all: "全院通用",
  include: "仅限指定科室",
  exclude: "排除指定科室",
};

const SELF_PAY_LABEL: Record<string, string> = {
  insur_only: "仅医保项目",
  include_self_pay_items: "医保患者自费项也查",
  all_including_self_pay_patients: "含纯自费患者全查",
};

const STATUS_LABEL: Record<string, string> = {
  verified: "已核验",
  draft: "草稿",
  disabled: "已停用",
};

const _RULE_DETAIL_CACHE = new Map<number, WorkbenchRuleDetail>();

function astPayloadToTree(raw: unknown, depth = 0): RuleAstTreeNode | null {
  if (depth > 6 || !raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  const node =
    depth === 0 && obj.root && typeof obj.root === "object"
      ? (obj.root as Record<string, unknown>)
      : obj;
  const nt = String(node.node_type || "").trim();
  if (nt === "And" || nt === "Or") {
    const rawKids = Array.isArray(node.children) ? node.children : [];
    const kids = rawKids
      .map((c) => astPayloadToTree(c, depth + 1))
      .filter((x): x is RuleAstTreeNode => x !== null);
    if (kids.length === 0) return null;
    if (kids.length === 1) return kids[0];
    return { kind: nt === "And" ? "and" : "or", children: kids };
  }
  if (nt === "Not") {
    const inner = astPayloadToTree(node.child, depth + 1);
    return inner ? { kind: "not", children: [inner] } : null;
  }

  const field = typeof node.field === "string" && node.field.trim() ? node.field.trim() : null;
  const termCode =
    typeof node.term_code === "string" && node.term_code.trim() ? node.term_code.trim() : null;
  const termName =
    typeof node.term_name === "string" && node.term_name.trim() ? node.term_name.trim() : null;
  const op = String(node.operator || node.op || "").trim();
  const valStr = node.value != null && String(node.value).trim() !== "" ? String(node.value).trim() : "";
  const pat = typeof node.pattern === "string" ? node.pattern.trim() : "";
  const excl = typeof node.exclude_pattern === "string" ? node.exclude_pattern.trim() : "";
  const grp = String(node.group_code || node.group_name || "").trim();
  const opName = String(node.operator_name || "").trim();

  const base =
    termName ||
    (typeof node.label === "string" ? node.label.trim() : "") ||
    termCode ||
    field ||
    opName ||
    pat ||
    nt;
  if (!base) return null;

  const parts = [base];
  if ((nt === "Compare" || nt === "Aggregate" || nt === "Range") && op && valStr) {
    if (!termName || (!base.includes(op) && !base.includes(valStr))) {
      parts.push(`${op} ${valStr}`);
    }
  } else if (nt === "EmrMatch" && pat && !termName && !base.includes(pat)) {
    parts.push(`匹配「${pat.slice(0, 40)}」`);
  } else if (nt === "InGroup" && grp && !base.includes(grp)) {
    parts.push(`分组 ${grp}`);
  }
  let label = parts.join(" ");
  if (excl) {
    label = `${label}（排除：${excl.slice(0, 30)}）`;
  }
  return {
    kind: "leaf",
    node_type: nt,
    label,
    field,
    term_code: termCode,
    term_name: termName,
    negated: Boolean(node.negated),
  };
}

function normalizeRuleDetailFromApi(r: RuleDetail): WorkbenchRuleDetail {
  const cfg = (r.action_config || {}) as Record<string, unknown>;
  const regCfg = (cfg.region_config && typeof cfg.region_config === "object"
    ? cfg.region_config
    : {}) as Record<string, unknown>;
  const regMeta = (cfg.regulatory_meta && typeof cfg.regulatory_meta === "object"
    ? cfg.regulatory_meta
    : {}) as Record<string, unknown>;
  const rawScenes = Array.isArray(cfg.audit_scenes) ? cfg.audit_scenes : [];
  const scenes = rawScenes.map((x) => String(x).trim()).filter(Boolean);
  const deptMode = String(cfg.dept_scope_mode || "all").trim();
  const deptCodes = Array.isArray(cfg.dept_scope_codes)
    ? cfg.dept_scope_codes.map((x) => String(x).trim()).filter(Boolean)
    : [];
  const spPolicy = String(cfg.self_pay_policy || "insur_only").trim();
  const tier = String(r.rule_tier || regCfg.rule_tier || "national").trim();
  const visitScopes = (r.visit_scopes || []).map((x) => String(x).trim()).filter(Boolean);
  const patientScopes = (r.patient_scopes || []).map((x) => String(x).trim()).filter(Boolean);
  const band = typeof regMeta.qual_score_band === "string" ? regMeta.qual_score_band.trim() : "";

  return {
    rule_id: Number(r.id || 0),
    rule_code: String(r.rule_code || ""),
    rule_name: String(r.rule_name || ""),
    category_code: r.category_name || r.category_code || null,
    rule_track: String(r.rule_track || "deterministic"),
    rule_kind: String(r.rule_kind || "ast"),
    severity: String(r.severity || "warn"),
    status: String(r.status || "verified"),
    rule_tier: tier,
    rule_tier_label: TIER_LABEL[tier] || tier,
    region_pack: (r.region_pack_name || r.region_pack || (regCfg.region_pack as string) || null) ?? null,
    visit_scopes: visitScopes,
    visit_scope_labels: visitScopes.map((v) => VISIT_LABEL[v] || v),
    patient_scopes: patientScopes,
    patient_scope_labels: patientScopes.map((p) => PATIENT_LABEL[p] || p),
    scenes,
    scene_labels: scenes.map((s) => SCENE_LABEL[s] || s),
    dept_scope_mode: deptMode,
    dept_scope_label: DEPT_MODE_LABEL[deptMode] || deptMode,
    dept_scope_codes: deptCodes,
    self_pay_policy: spPolicy,
    self_pay_policy_label: SELF_PAY_LABEL[spPolicy] || spPolicy,
    effective_from: r.effective_from || null,
    effective_to: r.effective_to || null,
    negative_list_code:
      typeof regMeta.negative_list_code === "string" && regMeta.negative_list_code.trim()
        ? regMeta.negative_list_code.trim()
        : null,
    qual_score_band: band || null,
    qual_score_label: band ? `${band}分` : null,
    policy_doc_ref:
      typeof regMeta.policy_doc_ref === "string" && regMeta.policy_doc_ref.trim()
        ? regMeta.policy_doc_ref.trim()
        : null,
    ast_tree: astPayloadToTree(r.ast_payload),
  };
}

/**
 * Recursive parser for legacy Chinese formula strings like:
 * `住院患者 [且] 儿童 [且] (营养风险总评估值 [或] 营养风险筛查-病程记录)`
 */
export function parseFormulaToAstTree(formula: string): RuleAstTreeNode | null {
  const src = formula.trim();
  if (!src) return null;

  const splitTopLevel = (expr: string, token: string): string[] => {
    const parts: string[] = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (ch === "(" || ch === "（") depth++;
      else if ((ch === ")" || ch === "）") && depth > 0) depth--;
      else if (depth === 0 && expr.startsWith(token, i)) {
        parts.push(expr.slice(start, i).trim());
        start = i + token.length;
        i += token.length - 1;
      }
    }
    parts.push(expr.slice(start).trim());
    return parts.filter(Boolean);
  };

  const stripOuterParens = (expr: string): string => {
    let cur = expr.trim();
    while (
      cur.length >= 2 &&
      ((cur[0] === "(" && cur[cur.length - 1] === ")") ||
        (cur[0] === "（" && cur[cur.length - 1] === "）"))
    ) {
      let depth = 0;
      let wrapsAll = true;
      for (let i = 0; i < cur.length; i++) {
        if (cur[i] === "(" || cur[i] === "（") depth++;
        else if (cur[i] === ")" || cur[i] === "）") {
          depth--;
          if (depth === 0 && i < cur.length - 1) {
            wrapsAll = false;
            break;
          }
        }
      }
      if (!wrapsAll) break;
      cur = cur.slice(1, -1).trim();
    }
    return cur;
  };

  const parse = (raw: string, depth: number): RuleAstTreeNode | null => {
    if (depth > 8) return null;
    const expr = stripOuterParens(raw);
    if (!expr) return null;

    const orParts = splitTopLevel(expr, "[或]");
    if (orParts.length > 1) {
      const children = orParts
        .map((p) => parse(p, depth + 1))
        .filter((x): x is RuleAstTreeNode => x !== null);
      if (children.length === 1) return children[0];
      return { kind: "or", children };
    }

    const andParts = splitTopLevel(expr, "[且]");
    if (andParts.length > 1) {
      const children = andParts
        .map((p) => parse(p, depth + 1))
        .filter((x): x is RuleAstTreeNode => x !== null);
      if (children.length === 1) return children[0];
      return { kind: "and", children };
    }

    if (expr.startsWith("[非]")) {
      const inner = stripOuterParens(expr.slice(3));
      if (inner) {
        return { kind: "leaf", label: inner, negated: true };
      }
    }
    return { kind: "leaf", label: expr, negated: false };
  };

  return parse(src, 0);
}

/**
 * Extract measured discrepancy hints from interception reason, e.g.:
 * `（实测：儿童：患者年龄(岁)实测 36，需满足 ≤ 14）` -> Map { "儿童" => "患者年龄(岁)实测 36，需满足 ≤ 14" }
 */
function parseMeasuredDiscrepancies(reason: string): Map<string, string> {
  const map = new Map<string, string>();
  const m = reason.match(/[（(]实测[：:]\s*([^）)]+)[）)]/);
  if (!m) return map;
  const segs = m[1].split(/[;；]/).map((s) => s.trim()).filter(Boolean);
  for (const seg of segs) {
    const colonIdx = seg.search(/[：:]/);
    if (colonIdx > 0) {
      const key = seg.slice(0, colonIdx).trim();
      const val = seg.slice(colonIdx + 1).trim();
      if (key && val) map.set(key, val);
    }
  }
  return map;
}

const LogicTreeRenderer: React.FC<{
  node: RuleAstTreeNode;
  failedKeys: Set<string>;
  measuredMap: Map<string, string>;
  connector?: "and" | "or" | "not" | null;
  depth?: number;
}> = ({ node, failedKeys, measuredMap, connector = null, depth = 0 }) => {
  if (node.kind === "leaf") {
    const labelStr = (node.label || node.term_name || node.field || "").trim();
    if (!labelStr) return null;

    let measuredDetail: string | undefined;
    for (const [k, v] of measuredMap.entries()) {
      if (labelStr === k || labelStr.includes(k) || (node.term_name && node.term_name.includes(k))) {
        measuredDetail = v;
        break;
      }
    }
    const isFailed =
      Boolean(measuredDetail) ||
      (node.field ? failedKeys.has(node.field) : false) ||
      (node.term_code ? failedKeys.has(node.term_code) : false) ||
      (node.term_name ? failedKeys.has(node.term_name) : false) ||
      failedKeys.has(labelStr);

    const effConn = node.negated ? "not" : connector || "and";
    const badgeCfg = isFailed
      ? { text: effConn === "or" ? "或" : effConn === "not" ? "非" : "且", bg: "#FEE2E2", border: "#FCA5A5", color: "#B91C1C" }
      : effConn === "or"
        ? { text: "或", bg: "#F5F3FF", border: "#DDD6FE", color: "#6D28D9" }
        : effConn === "not"
          ? { text: "非", bg: "#FEF2F2", border: "#FECACA", color: "#B91C1C" }
          : { text: "且", bg: "#EFF6FF", border: "#BFDBFE", color: "#1D4ED8" };

    return (
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 7,
          padding: isFailed ? "6px 8px" : "4px 6px",
          borderRadius: 7,
          background: isFailed ? "#FEF2F2" : "#FFFFFF",
          border: `1px solid ${isFailed ? "#FECACA" : "#EEF2F6"}`,
        }}
      >
        <span
          style={{
            fontSize: 10.5,
            fontWeight: 700,
            padding: "1px 6px",
            borderRadius: 4,
            background: badgeCfg.bg,
            border: `1px solid ${badgeCfg.border}`,
            color: badgeCfg.color,
            flexShrink: 0,
            lineHeight: "16px",
            marginTop: 1,
          }}
        >
          {badgeCfg.text}
        </span>
        <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 3 }}>
          <span
            style={{
              fontSize: 12,
              lineHeight: 1.45,
              color: isFailed ? "#991B1B" : "#1E293B",
              fontWeight: isFailed ? 600 : 500,
              wordBreak: "break-word",
            }}
          >
            {labelStr}
          </span>
          {measuredDetail && (
            <span
              className="tabular"
              style={{
                alignSelf: "flex-start",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
                fontSize: 11,
                fontWeight: 600,
                color: "#B91C1C",
                background: "#FFFFFF",
                border: "1px solid #FECACA",
                borderRadius: 5,
                padding: "1px 6px",
              }}
            >
              <AlertCircle size={11} />
              {measuredDetail}
            </span>
          )}
        </div>
      </div>
    );
  }

  const children = node.children || [];
  if (children.length === 0) return null;
  const isOr = node.kind === "or";
  const isNot = node.kind === "not";
  const childConn: "and" | "or" | "not" = isOr ? "or" : isNot ? "not" : "and";

  if (depth === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
        {children.map((ch, idx) => (
          <LogicTreeRenderer
            key={idx}
            node={ch}
            failedKeys={failedKeys}
            measuredMap={measuredMap}
            connector={childConn}
            depth={depth + 1}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      style={{
        borderRadius: 8,
        background: isOr ? "#FAF5FF" : isNot ? "#FFFBFB" : "#F8FAFC",
        border: `1px solid ${isOr ? "#E9D5FF" : isNot ? "#FECACA" : "#E2E8F0"}`,
        borderLeft: `3px solid ${isOr ? "#8B5CF6" : isNot ? "#DC2626" : "#3B82F6"}`,
        padding: "7px 8px",
        display: "flex",
        flexDirection: "column",
        gap: 5,
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 700,
          color: isOr ? "#6D28D9" : isNot ? "#B91C1C" : "#1D4ED8",
        }}
      >
        {isOr ? "满足以下任一项（或）" : isNot ? "排除以下条件（非）" : "同时满足以下条件（且）"}
      </div>
      {children.map((ch, idx) => (
        <LogicTreeRenderer
          key={idx}
          node={ch}
          failedKeys={failedKeys}
          measuredMap={measuredMap}
          connector={childConn}
          depth={depth + 1}
        />
      ))}
    </div>
  );
};

interface RuleDefinitionCardProps {
  finding: WorkbenchFinding;
  fullInterceptionReason: string;
  failedTraceKeys: Set<string>;
  defaultExpanded?: boolean;
  onOpenRule?: (ruleId: number) => void;
}

export const RuleDefinitionCard: React.FC<RuleDefinitionCardProps> = ({
  finding,
  fullInterceptionReason,
  failedTraceKeys,
  defaultExpanded = true,
  onOpenRule,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [hydrated, setHydrated] = useState<WorkbenchRuleDetail | null>(() => {
    if (finding.rule_detail) return finding.rule_detail;
    if (finding.rule_id && _RULE_DETAIL_CACHE.has(finding.rule_id)) {
      return _RULE_DETAIL_CACHE.get(finding.rule_id) || null;
    }
    return null;
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (finding.rule_detail) {
      setHydrated(finding.rule_detail);
      if (finding.rule_id) _RULE_DETAIL_CACHE.set(finding.rule_id, finding.rule_detail);
      return;
    }
    const rid = finding.rule_id;
    if (!rid) {
      setHydrated(null);
      return;
    }
    if (_RULE_DETAIL_CACHE.has(rid)) {
      setHydrated(_RULE_DETAIL_CACHE.get(rid) || null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void apiFetch<RuleDetail>(`/api/v1/rules/${rid}`)
      .then((res) => {
        if (cancelled || !res) return;
        const norm = normalizeRuleDetailFromApi(res);
        _RULE_DETAIL_CACHE.set(rid, norm);
        setHydrated(norm);
      })
      .catch(() => {
        if (!cancelled) setHydrated(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [finding.rule_id, finding.rule_detail]);

  const legacyWordId = useMemo(() => {
    const raw =
      finding.eval_trace && typeof finding.eval_trace === "object"
        ? (finding.eval_trace as Record<string, unknown>)
        : null;
    return String(finding.legacy_word_id || raw?.legacy_word_id || "").trim();
  }, [finding]);

  const measuredMap = useMemo(
    () => parseMeasuredDiscrepancies(fullInterceptionReason),
    [fullInterceptionReason]
  );

  const treeNode = useMemo(() => {
    if (hydrated?.ast_tree) return hydrated.ast_tree;
    if (finding.rule_formula) return parseFormulaToAstTree(finding.rule_formula);
    return null;
  }, [hydrated?.ast_tree, finding.rule_formula]);

  if (!hydrated && !finding.rule_code && !finding.rule_formula && !legacyWordId) {
    return null;
  }

  const ruleCode = hydrated?.rule_code || finding.rule_code || "";
  const sevKey = hydrated?.severity || finding.severity;
  const sevLabel = SEVERITY_META[sevKey]?.label || sevKey;
  const statusLabel = hydrated ? STATUS_LABEL[hydrated.status] || hydrated.status : "";

  return (
    <div
      style={{
        border: "1px solid #E2E8F0",
        borderRadius: 11,
        overflow: "hidden",
        background: "#FFFFFF",
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: "9px 12px",
          background: "#F8FAFC",
          borderBottom: expanded ? "1px solid #E2E8F0" : "none",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          style={{
            border: 0,
            background: "transparent",
            padding: 0,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontWeight: 700,
            fontSize: 12.5,
            color: "#0F172A",
          }}
        >
          {expanded ? <ChevronDown size={14} color="#64748B" /> : <ChevronRight size={14} color="#64748B" />}
          <span>规则定义明细</span>
          {hydrated?.rule_tier_label && (
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                padding: "1px 6px",
                borderRadius: 999,
                background: "#FFFFFF",
                border: "1px solid #CBD5E1",
                color: "#475569",
              }}
            >
              {hydrated.rule_tier_label}
              {hydrated.region_pack ? ` · ${hydrated.region_pack}` : ""}
            </span>
          )}
        </button>

        {finding.rule_id && onOpenRule && (
          <button
            type="button"
            onClick={() => onOpenRule(finding.rule_id!)}
            style={{
              border: 0,
              background: "transparent",
              color: "#2563EB",
              fontSize: 11.5,
              fontWeight: 700,
              cursor: "pointer",
              padding: 0,
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              whiteSpace: "nowrap",
            }}
          >
            规则工作室
            <ExternalLink size={11} />
          </button>
        )}
      </div>

      {/* Body */}
      {expanded && (
        <div style={{ padding: 11, display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Tiled 2-column Metadata Grid */}
          {hydrated ? (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
              <div style={{ padding: "7px 9px", borderRadius: 7, background: "#F8FAFC", border: "1px solid #EEF2F6" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>规则编码 / 分类</div>
                <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  <code
                    style={{
                      fontFamily: "ui-monospace, Consolas, monospace",
                      fontSize: 11.5,
                      fontWeight: 700,
                      color: "#1D4ED8",
                      background: "#EFF6FF",
                      border: "1px solid #DBEAFE",
                      borderRadius: 4,
                      padding: "0 5px",
                    }}
                  >
                    {hydrated.rule_code}
                  </code>
                  {hydrated.category_code && (
                    <span style={{ fontSize: 11.5, color: "#334155", fontWeight: 500 }}>
                      {hydrated.category_code}
                    </span>
                  )}
                </div>
              </div>

              <div style={{ padding: "7px 9px", borderRadius: 7, background: "#F8FAFC", border: "1px solid #EEF2F6" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>状态 / 处置等级</div>
                <div style={{ marginTop: 3, display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  <span className="pill pill-green" style={{ fontSize: 10.5, padding: "0 6px" }}>
                    {statusLabel}
                  </span>
                  <span className={`pill ${SEVERITY_META[sevKey]?.cls || "pill-amber"}`} style={{ fontSize: 10.5, padding: "0 6px" }}>
                    {sevLabel}
                  </span>
                </div>
              </div>

              <div style={{ padding: "7px 9px", borderRadius: 7, background: "#F8FAFC", border: "1px solid #EEF2F6" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>适用就诊 / 人群</div>
                <div style={{ marginTop: 3, display: "flex", flexWrap: "wrap", gap: 4 }}>
                  {(hydrated.visit_scope_labels.length > 0 ? hydrated.visit_scope_labels : ["不限"]).map((lbl) => (
                    <span
                      key={`v-${lbl}`}
                      style={{
                        fontSize: 11,
                        padding: "0 5px",
                        borderRadius: 4,
                        background: "#FFFFFF",
                        border: "1px solid #E2E8F0",
                        color: "#334155",
                        fontWeight: 500,
                      }}
                    >
                      {lbl}
                    </span>
                  ))}
                  {hydrated.patient_scope_labels.slice(0, 3).map((lbl) => (
                    <span
                      key={`p-${lbl}`}
                      style={{
                        fontSize: 11,
                        padding: "0 5px",
                        borderRadius: 4,
                        background: "#FFFFFF",
                        border: "1px solid #E2E8F0",
                        color: "#475569",
                      }}
                    >
                      {lbl}
                    </span>
                  ))}
                </div>
              </div>

              <div style={{ padding: "7px 9px", borderRadius: 7, background: "#F8FAFC", border: "1px solid #EEF2F6" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>生效审核阶段</div>
                <div style={{ marginTop: 3, fontSize: 11.5, fontWeight: 600, color: "#0F172A", lineHeight: 1.4 }}>
                  {hydrated.scene_labels.length > 0 ? hydrated.scene_labels.join(" / ") : "全审核阶段"}
                </div>
              </div>

              <div style={{ padding: "7px 9px", borderRadius: 7, background: "#F8FAFC", border: "1px solid #EEF2F6" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>适用科室 / 自费口径</div>
                <div style={{ marginTop: 3, fontSize: 11.5, fontWeight: 600, color: "#0F172A", lineHeight: 1.4 }}>
                  {hydrated.dept_scope_label} · {hydrated.self_pay_policy_label}
                </div>
              </div>

              <div style={{ padding: "7px 9px", borderRadius: 7, background: "#F8FAFC", border: "1px solid #EEF2F6" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>生效周期</div>
                <div className="tabular" style={{ marginTop: 3, fontSize: 11.5, fontWeight: 600, color: "#0F172A", lineHeight: 1.4 }}>
                  {hydrated.effective_from || "—"} ~ {hydrated.effective_to || "长期"}
                </div>
              </div>

              {(hydrated.qual_score_label || hydrated.negative_list_code || hydrated.policy_doc_ref) && (
                <div
                  style={{
                    gridColumn: "1 / -1",
                    padding: "6px 9px",
                    borderRadius: 7,
                    background: "#FFFBEB",
                    border: "1px solid #FDE68A",
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 6,
                    alignItems: "center",
                  }}
                >
                  {hydrated.qual_score_label && (
                    <span className="pill pill-amber" style={{ fontSize: 10.5 }}>
                      记分 {hydrated.qual_score_label}
                    </span>
                  )}
                  {hydrated.negative_list_code && (
                    <span className="pill pill-red" style={{ fontSize: 10.5 }}>
                      负面清单 {hydrated.negative_list_code}
                    </span>
                  )}
                  {hydrated.policy_doc_ref && (
                    <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                      文号 {hydrated.policy_doc_ref}
                    </span>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
              {ruleCode && (
                <code
                  style={{
                    fontFamily: "ui-monospace, Consolas, monospace",
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: "#1D4ED8",
                    background: "#EFF6FF",
                    border: "1px solid #DBEAFE",
                    borderRadius: 4,
                    padding: "1px 6px",
                  }}
                >
                  {ruleCode}
                </code>
              )}
              {legacyWordId && !ruleCode && (
                <span style={{ color: "#475569" }}>条件词条：{legacyWordId}</span>
              )}
              {loading && (
                <span style={{ fontSize: 11.5, color: "#94A3B8" }}>正在加载规则适用范围...</span>
              )}
            </div>
          )}

          {/* Visual Chinese Logic Tree */}
          {treeNode && (
            <div
              style={{
                padding: "9px 10px",
                borderRadius: 8,
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                display: "flex",
                flexDirection: "column",
                gap: 7,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>
                  触发条件结构
                </span>
                {measuredMap.size > 0 && (
                  <span style={{ fontSize: 10.5, color: "#B91C1C", fontWeight: 600 }}>
                    红色项为本次未满足条件
                  </span>
                )}
              </div>
              <LogicTreeRenderer
                node={treeNode}
                failedKeys={failedTraceKeys}
                measuredMap={measuredMap}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
