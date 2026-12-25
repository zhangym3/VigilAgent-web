import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Copy, ExternalLink, Play, Save, Sparkles, Wand2, XCircle } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { RuleDetail } from "./ruleTypes";

interface VerifiedWikiOption {
  id: number;
  title: string;
  authority_level: number;
  version: number;
  page_type: string;
}

interface SimilarRuleHint {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  status: string;
  severity?: string;
  category_code?: string | null;
  binding_count?: number;
  similarity_pct?: number;
  source_wiki_page_id?: number | null;
  source_wiki_version?: number | null;
  match_reason: string;
}

interface BlueprintOut {
  blueprint_key?: string;
  rule_name: string;
  rule_kind?: string;
  severity: "block" | "self_pay" | "confirm" | "warn" | "info";
  trigger_on: "true" | "false";
  polarity_reason: string;
  split_reason?: string;
  clause_excerpt?: string;
  recommended_scenes: string[];
  visit_scopes: string[];
  patient_scopes: string[];
  source_wiki_page_id: number | null;
  source_wiki_version: number | null;
  threshold_hint: { operator: string; value: string } | null;
  indicator_items: Array<{
    feature_code: string;
    label: string;
    kind: string;
    readiness: string;
    suggested_resolver: Record<string, unknown> | null;
  }>;
  candidate_catalog_items: Array<{
    std_code: string;
    insur_code?: string | null;
    item_name: string;
    catalog_type: string;
    source: string;
  }>;
  reusable_terms: Array<{
    term_code: string;
    term_id: string;
    feature_name: string;
    operator_type: string;
    std_item: string;
  }>;
  existing_similar_rules?: SimilarRuleHint[];
  recommended_action?: "create_new" | "upgrade_existing";
  selected?: boolean;
  raw_text_excerpt: string;
}

interface CompileVerifyOut {
  rule_draft: RuleDetail;
  ast_validation: {
    valid: boolean;
    warnings: string[];
    used_llm: boolean;
    repair_attempts: number;
  };
  test_cases: Array<{
    case_name: string;
    expected_triggered: boolean | null;
    actual_value: string;
    actual_triggered: boolean;
    matched_expectation: boolean;
    elapsed_us: number;
  }>;
}

interface ReplaySummary {
  total_sampled?: number;
  matched_encounters?: number;
  triggered_count?: number;
  needs_review_count?: number;
  diff_added?: number;
  diff_removed?: number;
  elapsed_ms?: number;
  [k: string]: unknown;
}

interface AiRuleAuthoringPanelProps {
  initialWikiPageId?: number;
  onApplyDraft: (draft: RuleDetail) => void;
  onBatchSaved?: (firstRuleId?: number) => void;
  onOpenExistingRule?: (ruleId: number) => void;
  onCloneExistingRule?: (
    ruleId: number,
    wikiPageId?: number | null,
    wikiVersion?: number | null
  ) => Promise<void> | void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const AiRuleAuthoringPanel: React.FC<AiRuleAuthoringPanelProps> = ({
  initialWikiPageId,
  onApplyDraft,
  onBatchSaved,
  onOpenExistingRule,
  onCloneExistingRule,
  onNotify
}) => {
  const [wikiOptions, setWikiOptions] = useState<VerifiedWikiOption[]>([]);
  const [selectedWikiId, setSelectedWikiId] = useState<string>(
    initialWikiPageId ? String(initialWikiPageId) : ""
  );
  const [prompt, setPrompt] = useState("");
  const [blueprints, setBlueprints] = useState<BlueprintOut[]>([]);
  const [selectedCodesByIdx, setSelectedCodesByIdx] = useState<Record<number, string[]>>({});
  const [compiledList, setCompiledList] = useState<CompileVerifyOut[]>([]);
  const [replayMap, setReplayMap] = useState<Record<number, ReplaySummary>>({});
  const [busy, setBusy] = useState("");

  useEffect(() => {
    void apiFetch<{ items: VerifiedWikiOption[] }>("/api/v1/wiki/pages?status=verified&limit=50")
      .then(async (res) => {
        const list = res.items || [];
        if (initialWikiPageId && !list.some((w) => w.id === initialWikiPageId)) {
          try {
            const detail = await apiFetch<VerifiedWikiOption>(`/api/v1/wiki/pages/${initialWikiPageId}`);
            list.unshift({
              id: detail.id,
              title: detail.title,
              authority_level: detail.authority_level,
              version: detail.version,
              page_type: detail.page_type
            });
          } catch {
            // ignore missing
          }
        }
        setWikiOptions(list);
      })
      .catch(() => setWikiOptions([]));
  }, [initialWikiPageId]);

  const generateBlueprints = useCallback(async (overrideWikiId?: string) => {
    const wid = overrideWikiId ?? selectedWikiId;
    if (!wid && !prompt.trim()) {
      onNotify("请先选择一篇已核验政策 Wiki 或输入自然语言需求", true);
      return;
    }
    setBusy("blueprint");
    setCompiledList([]);
    setReplayMap({});
    try {
      const res = await apiFetch<{
        blueprint_count: number;
        blueprints: BlueprintOut[];
      }>("/api/v1/rules/ai-authoring/blueprints", {
        method: "POST",
        body: JSON.stringify({
          wiki_page_id: wid ? Number(wid) : null,
          prompt: prompt.trim() || null
        })
      });
      const list = (res.blueprints || []).map((bp) => ({ ...bp, selected: bp.selected !== false }));
      setBlueprints(list);
      const initCodes: Record<number, string[]> = {};
      list.forEach((bp, idx) => {
        initCodes[idx] = (bp.candidate_catalog_items || []).slice(0, 10).map((c) => c.std_code);
      });
      setSelectedCodesByIdx(initCodes);
      onNotify(`已拆解出 ${list.length} 张规则蓝图（含极性推断、指标体检与存量查重），请核对后批量编译`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "拆解规则蓝图失败", true);
    } finally {
      setBusy("");
    }
  }, [selectedWikiId, prompt, onNotify]);

  useEffect(() => {
    if (initialWikiPageId) {
      const widStr = String(initialWikiPageId);
      setSelectedWikiId(widStr);
      void generateBlueprints(widStr);
    }
  }, [initialWikiPageId]); // eslint-disable-line react-hooks/exhaustive-deps

  const compileBatchAndVerify = async () => {
    const activeEntries = blueprints
      .map((bp, idx) => ({ bp, idx }))
      .filter(({ bp }) => bp.selected !== false);
    if (activeEntries.length === 0) {
      onNotify("请至少勾选 1 张规则蓝图", true);
      return;
    }
    setBusy("compile");
    setReplayMap({});
    try {
      const res = await apiFetch<{
        total: number;
        all_valid: boolean;
        results: CompileVerifyOut[];
      }>("/api/v1/rules/ai-authoring/compile-batch", {
        method: "POST",
        body: JSON.stringify({
          items: activeEntries.map(({ bp, idx }) => ({
            blueprint: bp,
            selected_item_codes: selectedCodesByIdx[idx] || []
          }))
        })
      });
      setCompiledList(res.results || []);
      onNotify(`已完成 ${res.total} 条规则 AST 编译与边界自测（${res.all_valid ? "全部通过Schema校验" : "存在自动修复项"}）`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "批量编译与边界自测失败", true);
    } finally {
      setBusy("");
    }
  };

  const runHistoryReplay = async (idx: number, draft: RuleDetail) => {
    setBusy(`replay:${idx}`);
    try {
      const res = await apiFetch<ReplaySummary>("/api/v1/audit/sandbox/replay", {
        method: "POST",
        body: JSON.stringify({
          ast_payload: draft.ast_payload,
          bindings: draft.bindings || [],
          sample_limit: 30,
          resolve_indicators: false
        })
      });
      setReplayMap((prev) => ({ ...prev, [idx]: res }));
      onNotify(`规则 #${idx + 1} 历史回放完成`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "历史病例回放失败", true);
    } finally {
      setBusy("");
    }
  };

  const batchSaveDrafts = async () => {
    if (compiledList.length === 0) return;
    setBusy("batch-save");
    try {
      const res = await apiFetch<{
        created_count: number;
        rules: Array<{ id: number; rule_code: string }>;
      }>("/api/v1/rules/batch-create", {
        method: "POST",
        body: JSON.stringify({
          rules: compiledList.map((c) => ({
            ...c.rule_draft,
            status: "draft"
          }))
        })
      });
      onNotify(`已批量入库 ${res.created_count} 条草稿规则并同步建立 Wiki 血缘边`);
      onBatchSaved?.(res.rules?.[0]?.id);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "批量保存草稿失败", true);
    } finally {
      setBusy("");
    }
  };

  const updateBlueprint = (idx: number, patch: Partial<BlueprintOut>) => {
    setBlueprints((prev) => prev.map((bp, i) => (i === idx ? { ...bp, ...patch } : bp)));
  };

  const toggleCode = (idx: number, code: string) => {
    setSelectedCodesByIdx((prev) => {
      const cur = prev[idx] || [];
      return {
        ...prev,
        [idx]: cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code]
      };
    });
  };

  const selectedCount = blueprints.filter((bp) => bp.selected !== false).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Step 0: Input */}
      <div className="card" style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
          <Sparkles size={16} style={{ color: "#7c3aed" }} />
          <strong style={{ fontSize: 15 }}>AI 编排模式（1 政策 Wiki → M 条规则 · 批量装配确认单）</strong>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr auto", gap: 10, alignItems: "start" }}>
          <div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>来源一：选择已核验政策 Wiki</div>
            <select
              className="select"
              value={selectedWikiId}
              onChange={(e) => setSelectedWikiId(e.target.value)}
              style={{ width: "100%", fontSize: 12.5 }}
            >
              <option value="">-- 不选（纯文本输入） --</option>
              {wikiOptions.map((w) => (
                <option key={w.id} value={String(w.id)}>
                  [L{w.authority_level}] {w.title} (V{w.version})
                </option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>来源二：自然语言 / 补充政策条文</div>
            <textarea
              className="textarea"
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="例如：人血白蛋白限抢救、重症或低蛋白血症≤30g/L使用；禁止门诊单次超2瓶；不得同日重复开立..."
              style={{ fontSize: 12.5 }}
            />
          </div>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 20 }}
            onClick={() => void generateBlueprints()}
            disabled={busy === "blueprint"}
          >
            <Wand2 size={14} /> {busy === "blueprint" ? "拆解中..." : "1. 拆解规则蓝图"}
          </button>
        </div>
      </div>

      {/* Step 1: Multi-Blueprint Cards */}
      {blueprints.length > 0 && (
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: 14.5 }}>
              拆解确认单（已勾选 {selectedCount}/{blueprints.length} 条蓝图）
            </strong>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => void compileBatchAndVerify()}
              disabled={busy === "compile" || selectedCount === 0}
            >
              <Play size={13} /> {busy === "compile" ? "批量编译自测中..." : `2. 批量编译 AST 并跑边界自测 (${selectedCount})`}
            </button>
          </div>

          {blueprints.map((bp, idx) => {
            const selCodes = selectedCodesByIdx[idx] || [];
            const isSelected = bp.selected !== false;
            return (
              <div
                key={bp.blueprint_key || idx}
                style={{
                  padding: 14,
                  borderRadius: 10,
                  border: isSelected ? "1px solid #93c5fd" : "1px solid var(--border)",
                  background: isSelected ? "#fbfdff" : "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  opacity: isSelected ? 1 : 0.72
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13.5, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={(e) => updateBlueprint(idx, { selected: e.target.checked })}
                    />
                    蓝图 #{idx + 1}
                    <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                      {bp.rule_kind === "builtin" ? "专项分组算子" : "AST 规则"}
                    </span>
                  </label>
                  {bp.recommended_action === "upgrade_existing" && bp.existing_similar_rules && bp.existing_similar_rules.length > 0 && (
                    <span className="pill pill-amber" style={{ fontSize: 11 }}>
                      <AlertTriangle size={11} /> 发现 {bp.existing_similar_rules.length} 条相似存量规则（建议核对避免重复）
                    </span>
                  )}
                </div>

                {bp.existing_similar_rules && bp.existing_similar_rules.length > 0 && (
                  <div
                    style={{
                      padding: "10px 12px",
                      borderRadius: 8,
                      background: "#fffbeb",
                      border: "1px solid #fcd34d",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#92400e", display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <AlertTriangle size={13} /> 存量规则查重命中 · 推荐优先复用
                      </span>
                      {!isSelected && (
                        <span style={{ fontSize: 11, color: "#b45309" }}>
                          已默认取消新建勾选以防重复规则，可直接复用上方已有规则；确需新建可手动勾选
                        </span>
                      )}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {bp.existing_similar_rules.map((r) => {
                        const sim = r.similarity_pct ?? 60;
                        const statusLabel =
                          r.status === "verified" ? "生效中" : r.status === "disabled" ? "已停用" : "草稿";
                        const statusPill =
                          r.status === "verified" ? "pill-green" : r.status === "disabled" ? "pill-gray" : "pill-amber";
                        return (
                          <div
                            key={r.rule_id}
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 10,
                              flexWrap: "wrap",
                              padding: "7px 10px",
                              borderRadius: 6,
                              background: "#fff",
                              border: "1px solid #fde68a"
                            }}
                          >
                            <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0, flex: 1 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                <span
                                  className={`pill ${sim >= 70 ? "pill-red" : "pill-amber"}`}
                                  style={{ fontSize: 10.5, fontWeight: 700 }}
                                >
                                  相似度 {sim}%
                                </span>
                                <span className={`pill ${statusPill}`} style={{ fontSize: 10.5 }}>
                                  {statusLabel}
                                </span>
                                <code style={{ fontSize: 11, color: "#334155", fontWeight: 600 }}>{r.rule_code}</code>
                                <strong style={{ fontSize: 12.5, color: "#0f172a" }}>{r.rule_name}</strong>
                              </div>
                              <div style={{ fontSize: 11, color: "#64748b", display: "flex", gap: 10, flexWrap: "wrap" }}>
                                <span>已绑 {r.binding_count ?? 0} 项</span>
                                <span>命中依据：{r.match_reason}</span>
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                              {onOpenExistingRule && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  onClick={() => onOpenExistingRule(r.rule_id)}
                                >
                                  <ExternalLink size={12} /> 打开原规则
                                </button>
                              )}
                              {onCloneExistingRule && (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  onClick={() => {
                                    setBusy(`clone:${r.rule_id}`);
                                    void Promise.resolve(
                                      onCloneExistingRule(r.rule_id, bp.source_wiki_page_id, bp.source_wiki_version)
                                    ).finally(() => setBusy(""));
                                  }}
                                  disabled={busy === `clone:${r.rule_id}`}
                                >
                                  <Copy size={12} /> {busy === `clone:${r.rule_id}` ? "克隆中..." : "克隆并微调"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 1fr", gap: 10 }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 3 }}>规则名称</div>
                    <input
                      className="input"
                      value={bp.rule_name}
                      onChange={(e) => updateBlueprint(idx, { rule_name: e.target.value })}
                      style={{ fontSize: 12.5 }}
                    />
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 3 }}>处置等级</div>
                    <select
                      className="select"
                      value={bp.severity}
                      onChange={(e) => updateBlueprint(idx, { severity: e.target.value as BlueprintOut["severity"] })}
                      style={{ width: "100%", fontSize: 12.5 }}
                    >
                      <option value="block">block (硬拦截)</option>
                      <option value="self_pay">self_pay (转自费)</option>
                      <option value="confirm">confirm (确认)</option>
                      <option value="warn">warn (警示)</option>
                      <option value="info">info (提示)</option>
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 3 }}>真值极性 (trigger_on)</div>
                    <select
                      className="select"
                      value={bp.trigger_on}
                      onChange={(e) => updateBlueprint(idx, { trigger_on: e.target.value as "true" | "false" })}
                      style={{ width: "100%", fontSize: 12.5 }}
                    >
                      <option value="false">false（合规准入：满足放行）</option>
                      <option value="true">true（违规断言：命中触发）</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: 11.5 }}>
                  <span className="pill pill-blue">{bp.split_reason || bp.polarity_reason}</span>
                  <span className="pill pill-green">场景：{bp.recommended_scenes.join(" / ")}</span>
                  <span className="pill pill-gray">范围：visit={bp.visit_scopes.join(",")}</span>
                  {bp.threshold_hint && (
                    <span className="pill pill-purple">
                      阈值：{bp.threshold_hint.operator} {bp.threshold_hint.value}
                    </span>
                  )}
                </div>

                {bp.clause_excerpt && (
                  <div style={{ fontSize: 11.5, color: "#475569", padding: "6px 10px", background: "#f1f5f9", borderRadius: 6 }}>
                    对应原句：{bp.clause_excerpt}
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div style={{ padding: 8, borderRadius: 8, background: "#f8fafc", border: "1px solid var(--border)" }}>
                    <div style={{ fontWeight: 700, fontSize: 11.5, marginBottom: 4 }}>指标就绪度 ({bp.indicator_items.length})</div>
                    {bp.indicator_items.length > 0 ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {bp.indicator_items.map((it) => (
                          <span key={it.feature_code} className="pill pill-blue" style={{ fontSize: 10.5 }}>
                            {it.label} ({it.readiness})
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>无额外指标依赖</span>
                    )}
                  </div>
                  <div style={{ padding: 8, borderRadius: 8, background: "#f8fafc", border: "1px solid var(--border)" }}>
                    <div style={{ fontWeight: 700, fontSize: 11.5, marginBottom: 4 }}>复用原子词条 ({bp.reusable_terms.length})</div>
                    {bp.reusable_terms.length > 0 ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                        {bp.reusable_terms.map((t) => (
                          <span key={t.term_code} className="pill pill-purple" style={{ fontSize: 10.5 }}>
                            {t.feature_name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>将生成标准 AST 节点</span>
                    )}
                  </div>
                </div>

                {bp.candidate_catalog_items.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5, maxHeight: 84, overflowY: "auto" }}>
                    <span style={{ fontSize: 11, color: "var(--text-muted)", alignSelf: "center" }}>
                      绑定编码 ({selCodes.length}/{bp.candidate_catalog_items.length})：
                    </span>
                    {bp.candidate_catalog_items.map((c) => {
                      const checked = selCodes.includes(c.std_code);
                      return (
                        <label
                          key={c.std_code}
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            padding: "2px 7px",
                            borderRadius: 6,
                            fontSize: 11,
                            cursor: "pointer",
                            background: checked ? "#eff6ff" : "#fff",
                            border: checked ? "1px solid #2563eb" : "1px solid var(--border)"
                          }}
                        >
                          <input type="checkbox" checked={checked} onChange={() => toggleCode(idx, c.std_code)} />
                          {c.std_code} · {c.item_name.slice(0, 14)}
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Step 2: Compiled Batch AST & Boundary Self-Tests + Replay */}
      {compiledList.length > 0 && (
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <strong style={{ fontSize: 14.5 }}>
              AST 编译校验与边界自测报告 ({compiledList.length} 条)
            </strong>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void batchSaveDrafts()}
              disabled={busy === "batch-save"}
            >
              <Save size={14} /> {busy === "batch-save" ? "批量保存中..." : `3. 一键批量保存为草稿规则 (${compiledList.length} 条)`}
            </button>
          </div>

          {compiledList.map((compiled, idx) => {
            const passed = compiled.test_cases.filter((c) => c.matched_expectation).length;
            const replay = replayMap[idx];
            return (
              <div
                key={compiled.rule_draft.rule_code}
                style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "#fff", display: "flex", flexDirection: "column", gap: 10 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 13.5 }}>{compiled.rule_draft.rule_name}</strong>
                    <code style={{ fontSize: 11, color: "#475569" }}>{compiled.rule_draft.rule_code}</code>
                    <span className={`pill ${compiled.ast_validation.valid ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10.5 }}>
                      {compiled.ast_validation.valid ? "Schema 通过" : `修复 ${compiled.ast_validation.warnings.length} 处`}
                    </span>
                    <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                      自测通过 {passed}/{compiled.test_cases.length}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void runHistoryReplay(idx, compiled.rule_draft)}
                      disabled={busy === `replay:${idx}`}
                    >
                      {busy === `replay:${idx}` ? "回放中..." : "近30天回放"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onApplyDraft(compiled.rule_draft)}
                    >
                      载入编辑器微调 →
                    </button>
                  </div>
                </div>

                {replay && (
                  <div style={{ fontSize: 12, padding: "6px 10px", borderRadius: 6, background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534" }}>
                    历史回放完成：抽样 {replay.total_sampled ?? 0} 例 · 命中 {replay.triggered_count ?? 0} 例 · 需复核 {replay.needs_review_count ?? 0} 例 · 耗时 {replay.elapsed_ms ?? 0}ms
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 8 }}>
                  {compiled.test_cases.map((tc, cidx) => (
                    <div
                      key={cidx}
                      style={{
                        padding: 8,
                        borderRadius: 8,
                        border: `1px solid ${tc.matched_expectation ? "#bbf7d0" : "#fecaca"}`,
                        background: tc.matched_expectation ? "#f0fdf4" : "#fef2f2",
                        fontSize: 11.5
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {tc.matched_expectation ? (
                            <CheckCircle2 size={12} style={{ color: "#15803d" }} />
                          ) : (
                            <XCircle size={12} style={{ color: "#dc2626" }} />
                          )}
                          {tc.case_name}
                        </span>
                        <span className="tabular" style={{ fontSize: 10, color: "var(--text-muted)" }}>{tc.elapsed_us}μs</span>
                      </div>
                      <div style={{ marginTop: 3, color: "var(--text-sub)" }}>
                        值：<code>{tc.actual_value}</code> · {tc.actual_triggered ? "触发" : "放行"}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
