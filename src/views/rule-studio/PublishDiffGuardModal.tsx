import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldCheck, X, XCircle } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PublishCheckIssue, RegionPackItem, RuleDetail, RuleTier } from "./ruleTypes";
import { RegionPackTreeSelect } from "./RegionPackTreeSelect";

interface PublishCheckResult {
  ready: boolean;
  blocking_errors: string[];
  warnings: string[];
  active_binding_count: number;
  missing_terms: string[];
  unconfigured_indicators: string[];
  issues?: PublishCheckIssue[];
}

interface ReplaySampleCase {
  encounter_id: number;
  visit_no: string;
  dept_name: string;
  primary_diag: string;
  new_value: string;
  new_triggered: boolean;
  needs_review: boolean;
  old_triggered: boolean | null;
  changed: boolean;
  skipped_unmatched?: boolean;
  interception_reason?: string | null;
}

interface DiffReplayResult {
  total_sampled: number;
  matched_encounters: number;
  binding_filtered: boolean;
  scope_skipped_count?: number;
  scope_skipped_breakdown?: Record<string, number>;
  triggered_count: number;
  needs_review_count: number;
  short_circuited_count: number;
  diff_added: number;
  diff_removed: number;
  elapsed_ms: number;
  sample_cases: ReplaySampleCase[];
}

interface PublishDiffGuardModalProps {
  open: boolean;
  ruleForm: RuleDetail;
  busyPublish: boolean;
  onClose: () => void;
  onConfirmPublish: (
    allowUnbound: boolean,
    targetRegion: { rule_tier: RuleTier; region_pack: string | null }
  ) => Promise<void>;
  onJumpToScope: () => void;
  onJumpToVerify: () => void;
}

export const PublishDiffGuardModal: React.FC<PublishDiffGuardModalProps> = ({
  open,
  ruleForm,
  busyPublish,
  onClose,
  onConfirmPublish,
  onJumpToScope,
  onJumpToVerify
}) => {
  const [loading, setLoading] = useState(false);
  const [checkRes, setCheckRes] = useState<PublishCheckResult | null>(null);
  const [replayRes, setReplayRes] = useState<DiffReplayResult | null>(null);
  const [preflightErr, setPreflightErr] = useState("");
  const [allowUnbound, setAllowUnbound] = useState(false);
  const [packs, setPacks] = useState<RegionPackItem[]>([]);
  const [targetPackKey, setTargetPackKey] = useState<string>("hospital::");

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setPreflightErr("");
    setAllowUnbound(false);
    setCheckRes(null);
    setReplayRes(null);

    const initTier = ruleForm.rule_tier || ruleForm.action_config?.region_config?.rule_tier || "hospital";
    const initPack = ruleForm.region_pack || ruleForm.action_config?.region_config?.region_pack || "";
    if ((initTier === "province" || initTier === "city") && initPack) {
      setTargetPackKey(`${initTier}::${initPack}`);
    } else if (initTier === "national") {
      setTargetPackKey("national::");
    } else {
      setTargetPackKey("hospital::");
    }

    void apiFetch<{ packs: RegionPackItem[] }>("/api/v1/rules/region-packs")
      .then((res) => {
        if (!cancelled) setPacks(res.packs || []);
      })
      .catch(() => {
        if (!cancelled) setPacks([]);
      });

    const runPreflight = async () => {
      try {
        const checkPromise = ruleForm.id
          ? apiFetch<PublishCheckResult>(`/api/v1/rules/${ruleForm.id}/publish-check`, {
              method: "POST",
              body: JSON.stringify({ ast_payload: ruleForm.ast_payload })
            })
          : Promise.resolve<PublishCheckResult>({
              ready: (ruleForm.bindings || []).some((b) => b.is_active !== false),
              blocking_errors: (ruleForm.bindings || []).some((b) => b.is_active !== false)
                ? []
                : ["规则尚未绑定任何有效项目/分类/接口事件，禁止发布上线"],
              warnings: ["当前为未保存新规则，确认发布时将先创建草稿并切换为生效状态"],
              active_binding_count: (ruleForm.bindings || []).filter((b) => b.is_active !== false).length,
              missing_terms: [],
              unconfigured_indicators: [],
              issues: []
            });

        const replayPromise = apiFetch<DiffReplayResult>("/api/v1/audit/sandbox/replay", {
          method: "POST",
          body: JSON.stringify({
            rule_id: ruleForm.id || undefined,
            ast_payload: ruleForm.ast_payload,
            visit_scopes: ruleForm.visit_scopes,
            patient_scopes: ruleForm.patient_scopes,
            effective_from: ruleForm.effective_from || undefined,
            effective_to: ruleForm.effective_to || undefined,
            action_config: ruleForm.action_config || undefined,
            bindings: ruleForm.id ? undefined : ruleForm.bindings,
            sample_limit: 30,
            resolve_indicators: false
          })
        });

        const [chk, rep] = await Promise.all([checkPromise, replayPromise]);
        if (cancelled) return;
        setCheckRes(chk);
        setReplayRes(rep);
      } catch (e) {
        if (cancelled) return;
        setPreflightErr(e instanceof Error ? e.message : "发布前影响面体检失败");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void runPreflight();
    return () => {
      cancelled = true;
    };
  }, [open, ruleForm.id, ruleForm.ast_payload, ruleForm.bindings, ruleForm.visit_scopes, ruleForm.patient_scopes, ruleForm.effective_from, ruleForm.effective_to, ruleForm.action_config]);

  if (!open) return null;

  const isOnlyBindingBlocker = Boolean(
    checkRes &&
      !checkRes.ready &&
      checkRes.missing_terms.length === 0 &&
      checkRes.unconfigured_indicators.length === 0 &&
      checkRes.active_binding_count === 0 &&
      checkRes.blocking_errors.length === 1 &&
      checkRes.blocking_errors[0].includes("绑定")
  );

  const effectiveBlocked = Boolean(
    preflightErr || (checkRes && !checkRes.ready && !(isOnlyBindingBlocker && allowUnbound))
  );

  const parseTargetPack = (): { rule_tier: RuleTier; region_pack: string | null } => {
    const [rawTier, rawPack] = targetPackKey.split("::");
    const tier: RuleTier =
      rawTier === "province" || rawTier === "city" || rawTier === "national" ? rawTier : "hospital";
    return {
      rule_tier: tier,
      region_pack: tier === "province" || tier === "city" ? rawPack || null : null
    };
  };
  const parsedTarget = parseTargetPack();
  const selectedRegionMeta = parsedTarget.region_pack
    ? packs.find((p) => p.pack_code === parsedTarget.region_pack)
    : undefined;
  const targetIsActive =
    parsedTarget.rule_tier === "hospital" ||
    parsedTarget.rule_tier === "national" ||
    Boolean(selectedRegionMeta?.is_active);
  const targetMissingPack =
    (parsedTarget.rule_tier === "province" || parsedTarget.rule_tier === "city") && !parsedTarget.region_pack;

  const changedCases = (replayRes?.sample_cases || []).filter((c) => c.changed);
  const displayCases =
    changedCases.length > 0
      ? changedCases.slice(0, 8)
      : (replayRes?.sample_cases || []).filter((c) => c.new_triggered && !c.skipped_unmatched).slice(0, 5);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 1100,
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
          width: "min(860px, 96vw)",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 20px 50px rgba(15, 23, 42, 0.25)"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <ShieldCheck size={18} style={{ color: "#2563eb", flexShrink: 0 }} />
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 700 }}>发布前影响面体检与版本差异回放</div>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {ruleForm.rule_code} · {ruleForm.rule_name}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{ border: 0, background: "transparent", cursor: "pointer", padding: 4, color: "var(--text-muted)" }}
            aria-label="关闭弹窗"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 18, overflowY: "auto", display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Target package selector */}
          <div
            style={{
              padding: "10px 14px",
              borderRadius: 8,
              background: "#F5F3FF",
              border: "1px solid #DDD6FE",
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              fontSize: 12.5
            }}
          >
            <strong style={{ color: "#5B21B6" }}>发布目标规则包 *</strong>
            <RegionPackTreeSelect
              variant="input"
              width={270}
              ariaLabel="选择发布目标规则包"
              value={parsedTarget}
              packs={packs}
              onChange={(next) =>
                setTargetPackKey(
                  next.rule_tier === "province" || next.rule_tier === "city"
                    ? `${next.rule_tier}::${next.region_pack || ""}`
                    : `${next.rule_tier}::`
                )
              }
            />
            {targetIsActive ? (
              <span className="pill pill-green" style={{ fontSize: 11 }}>发布后立即生效</span>
            ) : (
              <span className="pill pill-amber" style={{ fontSize: 11 }}>
                提示：该包当前未激活，发布后需在「地区规则包」启用才会生效
              </span>
            )}
          </div>

          {loading ? (
            <div style={{ padding: "36px 0", textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              正在并发执行发布门禁体检与近 30 例历史病例版本差异回放...
            </div>
          ) : preflightErr ? (
            <div style={{ padding: "12px 14px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 13 }}>
              {preflightErr}
            </div>
          ) : (
            <>
              {/* Section 1: Publish Gate Readiness */}
              <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong style={{ fontSize: 13.5, display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {checkRes?.ready ? (
                      <CheckCircle2 size={15} style={{ color: "#15803d" }} />
                    ) : (
                      <XCircle size={15} style={{ color: "#dc2626" }} />
                    )}
                    ① 发布门禁体检
                  </strong>
                  <span className="pill pill-gray" style={{ fontSize: 11 }}>
                    当前有效绑定：{checkRes?.active_binding_count ?? 0} 项
                  </span>
                </div>

                {checkRes && checkRes.blocking_errors.length > 0 && (
                  <div style={{ padding: "9px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 12.5, display: "flex", flexDirection: "column", gap: 4 }}>
                    {checkRes.blocking_errors.map((errMsg, idx) => (
                      <div key={idx}>• {errMsg}</div>
                    ))}
                    {isOnlyBindingBlocker && (
                      <div style={{ marginTop: 4, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            onClose();
                            onJumpToScope();
                          }}
                        >
                          去配置绑定 →
                        </button>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "#7f1d1d", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={allowUnbound}
                            onChange={(e) => setAllowUnbound(e.target.checked)}
                          />
                          我已了解未绑定风险，仍允许无绑定发布
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {checkRes && checkRes.warnings.length > 0 && (
                  <div style={{ padding: "8px 12px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 12 }}>
                    {checkRes.warnings.map((w, idx) => (
                      <div key={idx}>提醒：{w}</div>
                    ))}
                  </div>
                )}

                {checkRes && checkRes.issues && checkRes.issues.length > 0 && (
                  <div style={{ padding: "8px 12px", borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: 5 }}>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: "#334155" }}>
                      AST 结构校验明细（{checkRes.issues.length} 项）
                    </div>
                    {checkRes.issues.map((iss, idx) => {
                      const isErr = iss.severity === "error";
                      return (
                        <div
                          key={`${iss.code}-${iss.path}-${idx}`}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 6,
                            fontSize: 11.5,
                            color: isErr ? "#991b1b" : "#92400e"
                          }}
                        >
                          <span
                            className={`pill ${isErr ? "pill-red" : "pill-amber"}`}
                            style={{ fontSize: 10, padding: "1px 6px", flexShrink: 0 }}
                          >
                            {isErr ? "错误" : "警告"}
                          </span>
                          <span style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600, flexShrink: 0 }}>
                            [{iss.code}]
                          </span>
                          <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#64748b", flexShrink: 0 }}>
                            {iss.path}
                          </span>
                          <span style={{ minWidth: 0 }}>{iss.message}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                {checkRes && checkRes.ready && checkRes.warnings.length === 0 && (
                  <div style={{ fontSize: 12, color: "#166534", background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "7px 12px" }}>
                    所有硬性门禁均已通过（无空条件、无断链词条、无未配置指标、绑定齐全）。
                  </div>
                )}
              </div>

              {/* Section 2: Diff Replay KPIs */}
              {replayRes && (
                <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <strong style={{ fontSize: 13.5 }}>② 历史病例版本差异回放（近 {replayRes.total_sampled} 例）</strong>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }} className="tabular">
                      需复核 {replayRes.needs_review_count} 例 · 耗时 {replayRes.elapsed_ms}ms
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 8 }}>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "#f8fafc", border: "1px solid var(--border)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>抽样病例</div>
                      <div style={{ fontSize: 18, fontWeight: 700 }} className="tabular">{replayRes.total_sampled}</div>
                    </div>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "#f8fafc", border: "1px solid var(--border)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>范围跳过</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: "#64748b" }} className="tabular">{replayRes.scope_skipped_count ?? 0}</div>
                    </div>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "#f8fafc", border: "1px solid var(--border)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>匹配绑定</div>
                      <div style={{ fontSize: 18, fontWeight: 700 }} className="tabular">{replayRes.matched_encounters}</div>
                    </div>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: "#eff6ff", border: "1px solid #bfdbfe" }}>
                      <div style={{ fontSize: 11, color: "#1d4ed8" }}>新版命中</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: "#1e40af" }} className="tabular">{replayRes.triggered_count}</div>
                    </div>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: replayRes.diff_added > 0 ? "#fef2f2" : "#f8fafc", border: `1px solid ${replayRes.diff_added > 0 ? "#fecaca" : "var(--border)"}` }}>
                      <div style={{ fontSize: 11, color: replayRes.diff_added > 0 ? "#b91c1c" : "var(--text-muted)" }}>新增拦截</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: replayRes.diff_added > 0 ? "#dc2626" : "#334155" }} className="tabular">
                        +{replayRes.diff_added}
                      </div>
                    </div>
                    <div style={{ padding: "8px 10px", borderRadius: 8, background: replayRes.diff_removed > 0 ? "#f0fdf4" : "#f8fafc", border: `1px solid ${replayRes.diff_removed > 0 ? "#bbf7d0" : "var(--border)"}` }}>
                      <div style={{ fontSize: 11, color: replayRes.diff_removed > 0 ? "#15803d" : "var(--text-muted)" }}>不再拦截</div>
                      <div style={{ fontSize: 18, fontWeight: 700, color: replayRes.diff_removed > 0 ? "#16a34a" : "#334155" }} className="tabular">
                        -{replayRes.diff_removed}
                      </div>
                    </div>
                  </div>

                  {replayRes.diff_added >= 5 && (
                    <div style={{ padding: "8px 12px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fcd34d", color: "#92400e", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                      <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                      <span>较线上现行版新增拦截 <strong>{replayRes.diff_added}</strong> 例，请核对下方变化病例谨防误杀。</span>
                    </div>
                  )}

                  {displayCases.length > 0 ? (
                    <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
                      <div style={{ padding: "6px 10px", background: "#f8fafc", fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)", borderBottom: "1px solid var(--border)" }}>
                        {changedCases.length > 0 ? `差异变化病例（显示前 ${displayCases.length} 条）` : `新版命中样本（无差异基线，显示前 ${displayCases.length} 条）`}
                      </div>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: "#f8fafc", textAlign: "left", color: "var(--text-muted)", borderBottom: "1px solid var(--border)" }}>
                            <th style={{ padding: "6px 10px", fontWeight: 600 }}>住院号</th>
                            <th style={{ padding: "6px 10px", fontWeight: 600 }}>科室</th>
                            <th style={{ padding: "6px 10px", fontWeight: 600 }}>主诊断</th>
                            <th style={{ padding: "6px 10px", fontWeight: 600 }}>现行版 → 新版</th>
                            <th style={{ padding: "6px 10px", fontWeight: 600 }}>拦截/放行摘要</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayCases.map((c) => {
                            const oldLabel = c.old_triggered === null ? "无基线" : c.old_triggered ? "拦截" : "放行";
                            const newLabel = c.new_triggered ? "拦截" : c.needs_review ? "需复核" : "放行";
                            return (
                              <tr key={`${c.encounter_id}-${c.visit_no}`} style={{ borderBottom: "1px solid var(--border)" }}>
                                <td style={{ padding: "6px 10px" }} className="tabular">{c.visit_no}</td>
                                <td style={{ padding: "6px 10px" }}>{c.dept_name}</td>
                                <td style={{ padding: "6px 10px", maxWidth: 180, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.primary_diag}</td>
                                <td style={{ padding: "6px 10px", whiteSpace: "nowrap" }}>
                                  <span className="pill pill-gray" style={{ fontSize: 10.5 }}>{oldLabel}</span>
                                  {" → "}
                                  <span className={`pill ${c.new_triggered ? "pill-red" : c.needs_review ? "pill-amber" : "pill-green"}`} style={{ fontSize: 10.5 }}>
                                    {newLabel}
                                  </span>
                                </td>
                                <td style={{ padding: "6px 10px", color: "var(--text-sub)", maxWidth: 240, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {c.interception_reason || "-"}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "6px 2px" }}>
                      当前抽样范围内未出现版本结果差异或新增命中病例。
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid var(--border)",
            background: "#f8fafc",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8
          }}
        >
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                onClose();
                onJumpToVerify();
              }}
            >
              打开完整回放页
            </button>
            {checkRes && checkRes.active_binding_count === 0 && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  onClose();
                  onJumpToScope();
                }}
              >
                去配置绑定
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn" onClick={onClose} disabled={busyPublish}>
              返回修改
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={loading || busyPublish || effectiveBlocked || targetMissingPack}
              onClick={() => void onConfirmPublish(allowUnbound, parsedTarget)}
            >
              <ShieldCheck size={14} /> {busyPublish ? "保存发布中..." : "确认无误杀，保存并发布生效"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
