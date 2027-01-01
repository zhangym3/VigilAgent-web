import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, BookOpen, Code2, Eye, Sparkles, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  AstNode,
  AstPayload,
  BuiltinOption,
  CanonicalField,
  IndicatorItem,
  RuleActionConfig,
  RuleTermItem,
  TraceNode,
  describeAstInChinese,
  formatTraceDetailCn,
  severityMeta,
  termToAstNode
} from "./ruleTypes";
import { IndicatorPicker } from "./IndicatorPicker";

interface AstTreeCanvasProps {
  ruleCode: string;
  ruleName: string;
  astPayload: AstPayload;
  actionConfig: RuleActionConfig;
  severity: string;
  canonicalFields: CanonicalField[];
  indicators: IndicatorItem[];
  operators: string[];
  builtins: BuiltinOption[];
  viewMode: "visual" | "json";
  jsonText: string;
  traceRoot?: TraceNode;
  busyNl: boolean;
  readOnly?: boolean;
  onAstChange: (next: AstPayload) => void;
  onActionConfigChange: (next: RuleActionConfig) => void;
  onViewModeChange: (mode: "visual" | "json") => void;
  onJsonTextChange: (txt: string) => void;
  onApplyNlDraft: (prompt: string) => void;
  onOpenIndicatorManager: () => void;
}

const NODE_TYPE_TAG: Record<string, { label: string; pill: string; cls: string }> = {
  Compare: { label: "数值比较", pill: "pill-blue", cls: "" },
  Aggregate: { label: "累计指标", pill: "pill-blue", cls: "" },
  Range: { label: "区间判断", pill: "pill-blue", cls: "" },
  Diagnosis: { label: "诊断匹配", pill: "pill-purple", cls: "ai" },
  EmrMatch: { label: "病历核验", pill: "pill-purple", cls: "ai" },
  BuiltinOperator: { label: "原生公式", pill: "pill-blue", cls: "builtin" },
  Operator: { label: "专项分组", pill: "pill-blue", cls: "builtin" }
};

function traceBadgeClass(res?: string): string {
  if (res === "TRUE") return "pill-green";
  if (res === "UNKNOWN") return "pill-amber";
  if (res === "SHORT_CIRCUIT") return "pill-purple";
  if (res === "FALSE") return "pill-gray";
  return "pill-blue";
}

function traceText(res?: string): string {
  if (res === "TRUE") return "成立";
  if (res === "FALSE") return "不成立";
  if (res === "UNKNOWN") return "缺少依据";
  if (res === "SHORT_CIRCUIT") return "特批放行";
  return res || "";
}

export const AstTreeCanvas: React.FC<AstTreeCanvasProps> = ({
  ruleCode,
  ruleName,
  astPayload,
  actionConfig,
  severity,
  canonicalFields,
  indicators,
  operators,
  builtins,
  viewMode,
  jsonText,
  traceRoot,
  busyNl,
  readOnly = false,
  onAstChange,
  onActionConfigChange,
  onViewModeChange,
  onJsonTextChange,
  onApplyNlDraft,
  onOpenIndicatorManager
}) => {
  const [aiPrompt, setAiPrompt] = useState("");
  const [aiBarOpen, setAiBarOpen] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const aiInputRef = useRef<HTMLInputElement | null>(null);
  const [termPickerOpen, setTermPickerOpen] = useState(false);
  const [termKeyword, setTermKeyword] = useState("");
  const [termResults, setTermResults] = useState<RuleTermItem[]>([]);
  const [replacePath, setReplacePath] = useState<number[] | null>(null);
  const [termBusy, setTermBusy] = useState(false);

  useEffect(() => {
    if (aiBarOpen) {
      window.setTimeout(() => aiInputRef.current?.focus(), 20);
    }
  }, [aiBarOpen]);

  useEffect(() => {
    if (!previewModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewModalOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewModalOpen]);

  const fieldLabelMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const f of canonicalFields) m[f.code] = f.name;
    for (const ind of indicators) m[ind.code] = ind.name;
    m.ProNoteA02 = "病程记录";
    m.DisNote01 = "患者诊断";
    return m;
  }, [canonicalFields, indicators]);

  const triggerOn = String(astPayload?.trigger_on ?? "true").toLowerCase();
  const rootNode: AstNode = astPayload?.root || { node_type: "And", children: [] };
  const sev = severityMeta(severity);

  const missingCount = useMemo(() => {
    let c = 0;
    const walk = (n?: AstNode) => {
      if (!n) return;
      if (n.node_type === "MissingTerm") c += 1;
      if (n.child) walk(n.child);
      for (const ch of n.children || []) walk(ch);
    };
    walk(rootNode);
    return c;
  }, [rootNode]);

  const searchTerms = async (kw: string) => {
    setTermBusy(true);
    try {
      const res = await apiFetch<{ items: RuleTermItem[] }>(
        `/api/v1/rules/terms?limit=30&is_active=true&keyword=${encodeURIComponent(kw)}`
      );
      setTermResults(res.items || []);
    } catch {
      setTermResults([]);
    } finally {
      setTermBusy(false);
    }
  };

  const openTermPicker = (targetReplacePath: number[] | null) => {
    setReplacePath(targetReplacePath);
    setTermPickerOpen(true);
    void searchTerms(termKeyword);
  };

  const updateAtPath = (root: AstNode, path: number[], updater: (n: AstNode) => AstNode | null): AstNode => {
    if (path.length === 0) {
      return updater(root) || { node_type: "And", children: [] };
    }
    const [idx, ...rest] = path;
    if (root.node_type === "Not" && root.child) {
      const nextChild = updateAtPath(root.child, rest, updater);
      return { ...root, child: nextChild };
    }
    const kids = [...(root.children || [])];
    if (rest.length === 0) {
      const updated = updater(kids[idx]);
      if (updated === null) kids.splice(idx, 1);
      else kids[idx] = updated;
    } else {
      kids[idx] = updateAtPath(kids[idx], rest, updater);
    }
    return { ...root, children: kids };
  };

  const setRoot = (nextRoot: AstNode) => {
    const missingTerms: string[] = [];
    const scanMissing = (n?: AstNode) => {
      if (!n) return;
      if (n.node_type === "MissingTerm") missingTerms.push(n.term_name || "未知词条");
      if (n.child) scanMissing(n.child);
      for (const ch of n.children || []) scanMissing(ch);
    };
    scanMissing(nextRoot);
    onAstChange({ ...astPayload, root: nextRoot, missing_terms: missingTerms });
  };

  const appendToGroup = (path: number[], node: AstNode) => {
    const copy = JSON.parse(JSON.stringify(node)) as AstNode;
    if (path.length === 0 && rootNode.node_type !== "And" && rootNode.node_type !== "Or") {
      setRoot(
        rootNode.node_type === "Empty"
          ? { node_type: "And", children: [copy] }
          : { node_type: "And", children: [rootNode, copy] }
      );
      return;
    }
    setRoot(
      updateAtPath(rootNode, path, (cur) => ({
        ...cur,
        children: [...(cur.children || []), copy]
      }))
    );
  };

  const handlePickTerm = (term: RuleTermItem) => {
    const newNode = termToAstNode(term);
    if (replacePath) {
      setRoot(updateAtPath(rootNode, replacePath, () => newNode));
    } else {
      appendToGroup([], newNode);
    }
    setTermPickerOpen(false);
    setReplacePath(null);
  };

  const getTraceAtPath = (tr: TraceNode | undefined, path: number[]): TraceNode | undefined => {
    let cur = tr;
    for (const idx of path) {
      cur = cur?.children?.[idx];
    }
    return cur;
  };

  const renderNode = (node: AstNode, path: number[], depth: number): React.ReactNode => {
    const tr = getTraceAtPath(traceRoot, path);
    const isGroup = node.node_type === "And" || node.node_type === "Or";
    const isNot = node.node_type === "Not";
    const isMissing = node.node_type === "MissingTerm";

    if (isGroup) {
      const isOr = node.node_type === "Or";
      const kids = node.children || [];
      return (
        <div
          key={path.join("-") || "root"}
          className={`rs-logic-group ${depth > 0 ? "nested" : ""} ${isOr ? "or" : ""}`}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className={`rs-logic-toggle ${isOr ? "or" : ""}`}
                onClick={() =>
                  setRoot(
                    updateAtPath(rootNode, path, (cur) => ({
                      ...cur,
                      node_type: cur.node_type === "And" ? "Or" : "And"
                    }))
                  )
                }
                title="点击切换「全部满足 / 任一满足」"
              >
                {isOr ? "任一满足 (OR)" : "全部满足 (AND)"}
              </button>
              {tr && <span className={`pill ${traceBadgeClass(tr.result)}`}>{traceText(tr.result)}</span>}
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{kids.length} 个条件</span>
            </div>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={() =>
                  appendToGroup(path, {
                    node_type: "Compare",
                    term_name: "数值条件",
                    field: "DosedDay",
                    operator: "大于",
                    value: "30"
                  })
                }
              >
                + 数值
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={() =>
                  appendToGroup(path, {
                    node_type: "EmrMatch",
                    term_name: "病历文本核验",
                    fact_code: "ProNoteA02",
                    pattern: "低蛋白血症"
                  })
                }
              >
                + 病历
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={() =>
                  appendToGroup(path, {
                    node_type: "Diagnosis",
                    term_name: "诊断匹配",
                    pattern: "E11|糖尿病",
                    negated: false
                  })
                }
              >
                + 诊断
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={() =>
                  appendToGroup(path, {
                    node_type: "Range",
                    term_name: "数值区间",
                    field: "FeeAgeY",
                    value: "3,12",
                    include_start: true,
                    include_end: true
                  })
                }
              >
                + 区间
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={() =>
                  appendToGroup(path, {
                    node_type: "BuiltinOperator",
                    term_name: builtins[0]?.term_name || "3-12岁-患者年龄",
                    builtin_name: builtins[0]?.builtin_name || "AgeSpecOperator"
                  })
                }
              >
                + 公式
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11, background: "#eff6ff", borderColor: "#bfdbfe", color: "#1d4ed8" }}
                onClick={() =>
                  appendToGroup(path, {
                    node_type: isOr ? "And" : "Or",
                    children: []
                  })
                }
              >
                + 子组
              </button>
              {path.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRoot(updateAtPath(rootNode, path, () => null))}
                  style={{ border: 0, background: "transparent", color: "#94a3b8", cursor: "pointer", padding: "2px 4px", fontSize: 11.5 }}
                >
                  删除组
                </button>
              )}
            </div>
          </div>

          <div className="rs-logic-children">
            {kids.map((ch, idx) => renderNode(ch, [...path, idx], depth + 1))}
            {kids.length === 0 && (
              <div
                style={{
                  fontSize: 12,
                  color: "var(--text-muted)",
                  padding: 12,
                  textAlign: "center",
                  border: "1px dashed #cbd5e1",
                  borderRadius: 8,
                  background: "#fff"
                }}
              >
                当前条件组为空，请点击上方按钮添加条件积木或「插入复用词条」
              </div>
            )}
          </div>
        </div>
      );
    }

    if (isNot) {
      return (
        <div
          key={path.join("-") || "not"}
          style={{ border: "1px solid #fca5a5", borderRadius: 10, padding: 10, background: "#fef2f2" }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span className="pill pill-red">不满足以下条件（整体取反）</span>
            {path.length > 0 && (
              <button
                type="button"
                onClick={() => setRoot(updateAtPath(rootNode, path, () => null))}
                style={{ border: 0, background: "transparent", color: "#b91c1c", cursor: "pointer" }}
              >
                <Trash2 size={13} />
              </button>
            )}
          </div>
          {node.child ? renderNode(node.child, [...path, 0], depth + 1) : null}
        </div>
      );
    }

    if (isMissing) {
      const detailCn = tr ? formatTraceDetailCn(tr, fieldLabelMap) : "";
      return (
        <div key={path.join("-") || "missing"} className="rs-cond-block missing">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span className="pill pill-red">
                <AlertTriangle size={11} /> 断链词条
              </span>
              <strong style={{ color: "#991b1b" }}>{node.term_name || "未知词条"}</strong>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              {tr && (
                <span className={`pill ${traceBadgeClass(tr.result)}`} style={{ fontSize: 10.5 }} title={detailCn || undefined}>
                  {tr.result}{tr.elapsed_us !== undefined ? ` · ${tr.elapsed_us}µs` : ""}
                </span>
              )}
              <button type="button" className="btn btn-sm btn-primary" onClick={() => openTermPicker(path)}>
                选择词条一键替换
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: "#fef2f2", borderColor: "#fecaca", color: "#dc2626" }}
                onClick={() => setRoot(updateAtPath(rootNode, path, () => null))}
              >
                删除
              </button>
            </div>
          </div>
          <div style={{ fontSize: 11.5, color: "#991b1b" }}>
            {detailCn || "按名称引用的规则词条已缺失，修复前建议不要直接发布生效。"}
          </div>
        </div>
      );
    }

    const detailCn = tr ? formatTraceDetailCn(tr, fieldLabelMap) : "";
    const tag = NODE_TYPE_TAG[node.node_type] || { label: node.node_type, pill: "pill-gray", cls: "" };
    return (
      <div key={path.join("-") || "leaf"} className={`rs-cond-block ${tag.cls}`}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 160 }}>
            <span className={`pill ${tag.pill}`} style={{ fontSize: 10.5 }}>{tag.label}</span>
            <input
              className="input"
              value={node.term_name || tag.label}
              onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, term_name: e.target.value })))}
              style={{ fontWeight: 600, fontSize: 12.5, padding: "2px 6px", background: "transparent", borderColor: "transparent", flex: 1 }}
            />
            {node.term_code && (
              <span className="pill pill-gray" style={{ fontSize: 10, fontFamily: "ui-monospace, Consolas, monospace" }}>
                {node.term_code}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <label style={{ fontSize: 11.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 3, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(node.negated)}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, negated: e.target.checked })))}
              />
              取反
            </label>
            {tr && (
              <span className={`pill ${traceBadgeClass(tr.result)}`} style={{ fontSize: 10.5 }} title={detailCn || undefined}>
                {tr.result}{tr.elapsed_us !== undefined ? ` · ${tr.elapsed_us}µs` : ""}
              </span>
            )}
            {path.length > 0 && (
              <button
                type="button"
                onClick={() => setRoot(updateAtPath(rootNode, path, () => null))}
                style={{ border: 0, background: "transparent", color: "#94a3b8", cursor: "pointer", padding: 2 }}
                title="移除条件"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          {(node.node_type === "Compare" || node.node_type === "Aggregate") && (
            <>
              <IndicatorPicker
                value={node.field || "DosedDay"}
                indicators={indicators}
                onChange={(code) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, field: code })))}
                onOpenManager={onOpenIndicatorManager}
              />
              <select
                className="select"
                value={node.operator || "大于"}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, operator: e.target.value })))}
                style={{ width: 96, fontSize: 12, padding: "4px 7px" }}
              >
                {operators.map((op) => (
                  <option key={op} value={op}>{op}</option>
                ))}
              </select>
              <input
                className="input tabular"
                value={String(node.value ?? "")}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, value: e.target.value })))}
                placeholder="目标值"
                style={{ width: 130, fontSize: 12, padding: "4px 8px" }}
              />
            </>
          )}

          {node.node_type === "Range" && (
            <>
              <IndicatorPicker
                value={node.field || "FeeAgeY"}
                indicators={indicators}
                onChange={(code) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, field: code })))}
                onOpenManager={onOpenIndicatorManager}
              />
              <label style={{ fontSize: 11.5, display: "flex", alignItems: "center", gap: 3 }}>
                <input
                  type="checkbox"
                  checked={node.include_start !== false}
                  onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, include_start: e.target.checked })))}
                />
                含下界
              </label>
              <input
                className="input"
                value={String(node.value ?? "")}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, value: e.target.value })))}
                placeholder="如 3,12"
                style={{ width: 120, fontSize: 12, padding: "4px 8px", fontFamily: "ui-monospace, Consolas, monospace" }}
              />
              <label style={{ fontSize: 11.5, display: "flex", alignItems: "center", gap: 3 }}>
                <input
                  type="checkbox"
                  checked={node.include_end !== false}
                  onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, include_end: e.target.checked })))}
                />
                含上界
              </label>
            </>
          )}

          {node.node_type === "Diagnosis" && (
            <>
              <select
                className="select"
                value={node.diag_scope || "all"}
                onChange={(e) =>
                  setRoot(
                    updateAtPath(rootNode, path, (cur) => ({
                      ...cur,
                      diag_scope: e.target.value === "primary" ? "primary" : "all"
                    }))
                  )
                }
                style={{ width: 108, fontSize: 12, padding: "4px 6px" }}
              >
                <option value="all">全部诊断</option>
                <option value="primary">仅主诊断</option>
              </select>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>白名单</span>
              <input
                className="input"
                value={node.pattern || ""}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, pattern: e.target.value })))}
                placeholder="如 B18.2|丙型肝炎"
                style={{ flex: 1, minWidth: 130, maxWidth: "100%", fontSize: 12, padding: "4px 8px" }}
              />
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>排除词</span>
              <input
                className="input"
                value={node.exclude_pattern || ""}
                onChange={(e) =>
                  setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, exclude_pattern: e.target.value })))
                }
                placeholder="可选，如 急性|疫苗"
                style={{ flex: "0 1 140px", minWidth: 110, maxWidth: "100%", fontSize: 12, padding: "4px 8px" }}
              />
            </>
          )}

          {node.node_type === "EmrMatch" && (
            <>
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>病程文本包含</span>
              <input
                className="input"
                value={node.pattern || ""}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, pattern: e.target.value })))}
                placeholder="关键词或正则，用 | 分隔"
                style={{ flex: 1, minWidth: 140, maxWidth: "100%", fontSize: 12, padding: "4px 8px" }}
              />
              <input
                className="input"
                value={node.fact_code || ""}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, fact_code: e.target.value })))}
                placeholder="字段(默认 ProNoteA02)"
                style={{ flex: "0 1 135px", minWidth: 110, maxWidth: "100%", fontSize: 11.5, padding: "4px 7px", fontFamily: "ui-monospace, Consolas, monospace" }}
              />
            </>
          )}

          {node.node_type === "BuiltinOperator" && (
            <select
              className="select"
              value={node.term_name || ""}
              onChange={(e) => {
                const hit = builtins.find((b) => b.term_name === e.target.value);
                setRoot(
                  updateAtPath(rootNode, path, (cur) => ({
                    ...cur,
                    term_name: e.target.value,
                    builtin_name: hit?.builtin_name || cur.builtin_name || "RatioLimitOperator"
                  }))
                );
              }}
              style={{ flex: 1, minWidth: 150, maxWidth: "100%", fontSize: 12, padding: "4px 7px" }}
            >
              <option value="">-- 选择 28 个原生公式之一 --</option>
              {builtins.map((b) => (
                <option key={b.term_name} value={b.term_name}>
                  [{b.family}] {b.term_name}
                </option>
              ))}
            </select>
          )}

          {node.node_type === "Operator" && (
            <>
              <select
                className="select"
                value={node.operator_name || "duplicate_drug"}
                onChange={(e) => setRoot(updateAtPath(rootNode, path, (cur) => ({ ...cur, operator_name: e.target.value })))}
                style={{ flex: "0 1 240px", minWidth: 150, maxWidth: "100%", fontSize: 12, padding: "4px 7px" }}
              >
                <option value="duplicate_drug">重复开药分组 (duplicate_drug)</option>
                <option value="item_exclusive">项目排斥 (item_exclusive)</option>
                <option value="diag_exclusive">诊疗排斥 (diag_exclusive)</option>
                <option value="same_incision">同切口减收 (same_incision)</option>
                <option value="item_merge">项目合并 (item_merge)</option>
                <option value="item_union">联合使用 (item_union)</option>
                <option value="item_split">分解收费 (item_split)</option>
                <option value="item_depend">项目依赖 (item_depend)</option>
                <option value="limit_price">项目限价 (limit_price)</option>
                <option value="limit_qty">项目限量 (limit_qty)</option>
                <option value="pay_limit">支付限制 (pay_limit)</option>
                <option value="single_herb_nopay">单味饮片不支付 (single_herb_nopay)</option>
              </select>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                明细请在对码中心「控费业务分组」维护
              </span>
            </>
          )}
        </div>

        {tr && detailCn && (tr.result === "UNKNOWN" || tr.result === "FALSE" || tr.result === "TRUE") && (
          <div
            style={{
              marginTop: 2,
              padding: "4px 8px",
              borderRadius: 6,
              fontSize: 11,
              lineHeight: 1.4,
              background: tr.result === "UNKNOWN" ? "#fffbeb" : tr.result === "TRUE" ? "#ecfdf5" : "#f8fafc",
              border: `1px solid ${tr.result === "UNKNOWN" ? "#fcd34d" : tr.result === "TRUE" ? "#a7f3d0" : "#e2e8f0"}`,
              color: tr.result === "UNKNOWN" ? "#92400e" : tr.result === "TRUE" ? "#065f46" : "#475569",
              overflowWrap: "anywhere"
            }}
          >
            {tr.result === "UNKNOWN" ? "缺少依据：" : "求值明细："}
            {detailCn}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }}>
      {/* White-label natural-language banner (slim, readable) */}
      <div className={`rs-nl-banner ${triggerOn === "false" ? "compat" : ""}`}>
        <div style={{ fontSize: 12.5, lineHeight: 1.45, flex: "1 1 200px", minWidth: 0 }}>
          <strong>白话翻译：</strong>
          {describeAstInChinese(astPayload, severity, fieldLabelMap)}
        </div>
      </div>

      {/* Canvas Heading & Compact Trigger Toolbar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 13.5 }}>条件积木编排画布</strong>
          {missingCount > 0 ? (
            <span className="pill pill-red">有 {missingCount} 处断链待替换</span>
          ) : (
            <span className="pill pill-green">逻辑结构完整</span>
          )}
          <div className="rs-mode-switch">
            <button
              type="button"
              disabled={readOnly}
              className={`rs-mode-btn ${triggerOn === "false" ? "active-amber" : ""}`}
              title="准入型：满足放行（不满足拦截）"
              onClick={() => onAstChange({ ...astPayload, trigger_on: "false" })}
            >
              准入型
            </button>
            <button
              type="button"
              disabled={readOnly}
              className={`rs-mode-btn ${triggerOn !== "false" ? "active-red" : ""}`}
              title="禁止型：命中即拦截"
              onClick={() => onAstChange({ ...astPayload, trigger_on: "true" })}
            >
              禁止型
            </button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {!readOnly && (
            <>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => setAiBarOpen((v) => !v)}
                style={
                  aiBarOpen
                    ? { background: "#f5f3ff", borderColor: "#c4b5fd", color: "#6d28d9", fontWeight: 700 }
                    : undefined
                }
                title="展开/收起 AI 自然语言生成积木"
              >
                <Sparkles size={13} /> AI 生成
              </button>
              <button type="button" className="btn btn-sm" onClick={() => openTermPicker(null)}>
                <BookOpen size={13} /> 插入复用词条
              </button>
            </>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onViewModeChange(viewMode === "visual" ? "json" : "visual")}
          >
            <Code2 size={13} /> {viewMode === "visual" ? "{ } JSON" : "积木视图"}
          </button>
        </div>
      </div>

      {/* On-demand AI Prompt Bar (hidden by default) */}
      {!readOnly && aiBarOpen && (
        <div className="rs-ai-bar">
          <Sparkles size={15} style={{ color: "#7c3aed", flexShrink: 0 }} />
          <input
            ref={aiInputRef}
            className="input"
            value={aiPrompt}
            onChange={(e) => setAiPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && aiPrompt.trim()) onApplyNlDraft(aiPrompt.trim());
              if (e.key === "Escape") setAiBarOpen(false);
            }}
            placeholder="用一句中文描述政策，例如：单次开药天数大于30天且诊断限糖尿病..."
            style={{ flex: 1, minWidth: 0, borderColor: "transparent", background: "#fff" }}
          />
          <button
            type="button"
            className="rs-btn-ai"
            disabled={busyNl || !aiPrompt.trim()}
            onClick={() => onApplyNlDraft(aiPrompt.trim())}
          >
            {busyNl ? "拆解中..." : "生成积木"}
          </button>
          <button
            type="button"
            onClick={() => setAiBarOpen(false)}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748b", padding: 3, display: "inline-flex" }}
            title="收起 AI 输入条"
            aria-label="收起 AI 输入条"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Visual Canvas or JSON */}
      <div className="va-dot-grid rs-ast-canvas" style={{ flex: 1, minHeight: 220 }}>
        {viewMode === "json" ? (
          <textarea
            className="textarea"
            rows={14}
            readOnly={readOnly}
            value={jsonText}
            onChange={(e) => onJsonTextChange(e.target.value)}
            style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12.5, background: "#fff", minHeight: 260 }}
          />
        ) : readOnly ? (
          <div style={{ pointerEvents: "none", opacity: 0.96 }}>
            {renderNode(rootNode, [], 0)}
          </div>
        ) : (
          renderNode(rootNode, [], 0)
        )}
      </div>

      {/* Compact Single-Row Memo Bar + Trigger for Full HIS Popup Preview Modal */}
      <div className="rs-memo-bar">
        <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-sub)", whiteSpace: "nowrap", flexShrink: 0 }}>
          拦截话术
        </span>
        <input
          className="input"
          readOnly={readOnly}
          value={String(actionConfig?.memo || "")}
          onChange={(e) => onActionConfigChange({ ...(actionConfig || {}), memo: e.target.value })}
          placeholder="向医生说明违规原因及处理建议（留空默认显示规则名称）..."
          style={{ flex: "1 1 220px", minWidth: 160, height: 28, fontSize: 12, padding: "0 9px" }}
        />
        <button
          type="button"
          className="btn btn-sm"
          style={{ height: 28, flexShrink: 0 }}
          onClick={() => setPreviewModalOpen(true)}
          title="编辑多行话术、通过提示语并预览医生端 HIS 弹窗效果"
        >
          <Eye size={12} /> 弹窗预览与话术
        </button>
      </div>

      {/* Memo & Live HIS Doctor Popup Preview Modal */}
      {previewModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.42)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16
          }}
          onClick={() => setPreviewModalOpen(false)}
        >
          <div
            className="card"
            style={{ width: "min(740px, 94vw)", maxHeight: "86vh", overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>医生端 HIS 弹窗预览与话术编辑</strong>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "0 8px" }}
                onClick={() => setPreviewModalOpen(false)}
                aria-label="关闭弹窗预览"
              >
                <X size={14} />
              </button>
            </div>
            <div className="rs-preview-grid" style={{ paddingTop: 0, borderTop: 0 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-sub)" }}>
                  拦截提醒话术（实时推送到医生工作站）
                </div>
                <textarea
                  className="textarea"
                  rows={4}
                  readOnly={readOnly}
                  value={String(actionConfig?.memo || "")}
                  onChange={(e) => onActionConfigChange({ ...(actionConfig || {}), memo: e.target.value })}
                  placeholder="向医生清晰说明违规原因及处理建议（留空则默认显示规则名称）..."
                />
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-sub)", marginTop: 2 }}>
                  合规通过提示语（可选）
                </div>
                <input
                  className="input"
                  readOnly={readOnly}
                  value={String(actionConfig?.ok_msg || "")}
                  onChange={(e) => onActionConfigChange({ ...(actionConfig || {}), ok_msg: e.target.value })}
                  placeholder="可选：合规通过时的说明提示语..."
                  style={{ fontSize: 12 }}
                />
              </div>
              <div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-sub)", marginBottom: 6 }}>
                  医生端 HIS 提醒弹窗实时预览
                </div>
                <div className="rs-his-popup">
                  <div className="rs-his-popup-head" style={{ background: sev.color }}>
                    <span>医保合规 · {sev.label}</span>
                    <span style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 400, fontSize: 11 }}>
                      {ruleCode}
                    </span>
                  </div>
                  <div className="rs-his-popup-body">
                    <div style={{ fontWeight: 700, color: "var(--text-main)" }}>{ruleName}</div>
                    <div
                      style={{
                        color: "var(--text-sub)",
                        background: sev.bg,
                        padding: "7px 10px",
                        borderRadius: 6,
                        border: `1px solid ${sev.color}28`
                      }}
                    >
                      {String(actionConfig?.memo || "").trim() || ruleName}
                    </div>
                  </div>
                  <div className="rs-his-popup-foot">
                    <button type="button" className="btn btn-sm" style={{ pointerEvents: "none", fontSize: 11 }}>
                      提交申诉
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ pointerEvents: "none", fontSize: 11, background: sev.color, color: "#fff", borderColor: sev.color }}
                    >
                      {sev.doctorBtn}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Term Picker Modal */}
      {termPickerOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.4)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000
          }}
          onClick={() => setTermPickerOpen(false)}
        >
          <div
            className="card"
            style={{ width: 650, maxWidth: "92vw", maxHeight: "80vh", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>
                {replacePath ? "选择词条一键替换断链节点" : "从复用词条库插入条件积木"}
              </strong>
              <button
                type="button"
                onClick={() => setTermPickerOpen(false)}
                style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: 16 }}
              >
                ✕
              </button>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="input"
                value={termKeyword}
                onChange={(e) => setTermKeyword(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void searchTerms(termKeyword);
                }}
                placeholder="输入词条名称、编码或正则关键词..."
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void searchTerms(termKeyword)}>
                搜索
              </button>
            </div>
            <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 6, maxHeight: 400 }}>
              {termBusy && <div style={{ padding: 16, textAlign: "center", color: "var(--text-muted)" }}>检索中...</div>}
              {!termBusy &&
                termResults.map((t) => (
                  <div
                    key={t.id}
                    onClick={() => handlePickTerm(t)}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 8,
                      padding: "8px 11px",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 10,
                      background: "#fff"
                    }}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                        {t.feature_name}{" "}
                        <span className="pill pill-blue" style={{ fontSize: 10 }}>{t.operator_type}</span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {t.term_code} · 数据项: {fieldLabelMap[t.std_item] || t.std_item || "-"} · {t.pattern_expr || "-"}
                      </div>
                    </div>
                    <span className="pill pill-gray" style={{ fontSize: 10.5, flexShrink: 0 }}>
                      被 {t.ref_rule_count} 条引用
                    </span>
                  </div>
                ))}
              {!termBusy && termResults.length === 0 && (
                <div style={{ padding: 16, textAlign: "center", color: "var(--text-muted)" }}>无匹配词条</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
