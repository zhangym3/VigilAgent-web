import React, { useCallback, useEffect, useState } from "react";
import { Check, Lock, ShieldCheck, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { ORG_LEVEL_LABELS, OrgItem } from "../../modules/iam-center/iamTypes";
import {
  OrgRuleOverrideItem,
  OrgScopeMode,
  RuleDetail,
  RuleLockMode,
  RuleSeverity,
  SEVERITY_META
} from "./ruleTypes";

const LOCK_LABELS: Record<RuleLockMode, { label: string; desc: string }> = {
  hard_lock: { label: "硬锁定（红线）", desc: "禁止分院豁免、降级或参数调整" },
  allow_override: { label: "允许覆写（默认）", desc: "分院可调整严重度/科室黑名单；豁免停用须总院审批" },
  allow_exempt: { label: "允许自主豁免", desc: "分院可自主豁免或调参并填写理由备案" }
};

export const OrgRuleGovernanceDrawer: React.FC<{
  open: boolean;
  rule: RuleDetail;
  onClose: () => void;
  onSaved: (msg: string) => void;
}> = ({ open, rule, onClose, onSaved }) => {
  const { homeOrgId, activeOrgId, accessibleOrgs } = useAuth();
  const isMemberView = Boolean(rule.is_inherited);
  const [orgs, setOrgs] = useState<OrgItem[]>([]);
  const [scopeMode, setScopeMode] = useState<OrgScopeMode>("all");
  const [allowedLevels, setAllowedLevels] = useState<Set<string>>(new Set());
  const [targetOrgs, setTargetOrgs] = useState<Set<string>>(new Set());
  const [lockMode, setLockMode] = useState<RuleLockMode>("allow_override");
  const [overrides, setOverrides] = useState<OrgRuleOverrideItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // Member override state
  const [ovMode, setOvMode] = useState<"inherit" | "tune" | "exempt">("inherit");
  const [ovSeverity, setOvSeverity] = useState<RuleSeverity | "">("");
  const [ovDeptBl, setOvDeptBl] = useState("");
  const [ovReason, setOvReason] = useState("");

  const loadData = useCallback(async () => {
    if (!open || !rule.id) return;
    setErr("");
    try {
      const [oRes, ovRes] = await Promise.all([
        apiFetch<{ items: OrgItem[] }>("/api/v1/orgs/accessible").catch(() => ({ items: [] })),
        apiFetch<{ items: OrgRuleOverrideItem[] }>(`/api/v1/rules/${rule.id}/org-overrides`).catch(() => ({ items: [] }))
      ]);
      const mems = (oRes.items || []).filter((o) => o.org_role !== "primary");
      setOrgs(mems);
      setOverrides(ovRes.items || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载医共体治理信息失败");
    }
  }, [open, rule.id]);

  useEffect(() => {
    if (!open) return;
    const sc = rule.org_scope || rule.action_config?.org_scope;
    setScopeMode(sc?.scope_mode || "all");
    setAllowedLevels(new Set(sc?.allowed_levels || []));
    setTargetOrgs(new Set(sc?.target_orgs || []));
    setLockMode(sc?.lock_mode || rule.lock_mode || "allow_override");
    if (rule.org_override) {
      if (rule.org_override.override_enabled === false) setOvMode("exempt");
      else if (rule.org_override.override_severity || (rule.org_override.override_dept_blacklist || []).length > 0) {
        setOvMode("tune");
      } else {
        setOvMode("inherit");
      }
      setOvSeverity(rule.org_override.override_severity || "");
      setOvDeptBl((rule.org_override.override_dept_blacklist || []).join(", "));
      setOvReason(rule.org_override.reason || "");
    } else {
      setOvMode("inherit");
      setOvSeverity("");
      setOvDeptBl("");
      setOvReason("");
    }
    void loadData();
  }, [open, rule, loadData]);

  if (!open || !rule.id) return null;

  const isHardLocked = (rule.lock_mode || rule.org_scope?.lock_mode) === "hard_lock";

  const saveOrgScope = async () => {
    if (!rule.id) return;
    setBusy(true);
    setErr("");
    try {
      await apiFetch(`/api/v1/rules/${rule.id}/org-scope`, {
        method: "PUT",
        body: JSON.stringify({
          scope_mode: scopeMode,
          allowed_levels: scopeMode === "by_level" ? Array.from(allowedLevels) : [],
          target_orgs:
            scopeMode === "include_orgs" || scopeMode === "exclude_orgs"
              ? Array.from(targetOrgs)
              : [],
          lock_mode: lockMode
        })
      });
      onSaved("已更新规则下发范围与锁控级别，并级联刷新分院快照");
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存下发范围失败");
    } finally {
      setBusy(false);
    }
  };

  const submitMemberOverride = async () => {
    if (!rule.id) return;
    setBusy(true);
    setErr("");
    try {
      const deptCodes = ovDeptBl
        .replace(/，/g, ",")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await apiFetch<OrgRuleOverrideItem>(`/api/v1/rules/${rule.id}/override`, {
        method: "PUT",
        body: JSON.stringify({
          override_enabled: ovMode === "exempt" ? false : true,
          override_severity: ovMode === "tune" && ovSeverity ? ovSeverity : null,
          override_dept_blacklist: ovMode === "tune" ? deptCodes : [],
          override_params: {},
          reason: ovReason.trim()
        })
      });
      onSaved(
        res.status === "pending_primary_approval"
          ? "豁免申请已提交，等待牵头总院审批"
          : "本院差异化覆写已即时生效并刷新本院快照"
      );
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提交覆写失败");
    } finally {
      setBusy(false);
    }
  };

  const decideOverride = async (ovId: number, decision: "approve" | "reject") => {
    setBusy(true);
    setErr("");
    try {
      await apiFetch(`/api/v1/rules/overrides/${ovId}/decide`, {
        method: "POST",
        body: JSON.stringify({ decision, comment: decision === "approve" ? "总院审核同意" : "总院驳回" })
      });
      await loadData();
      onSaved(decision === "approve" ? "已批准分院覆写/豁免" : "已驳回分院覆写申请");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "审批操作失败");
    } finally {
      setBusy(false);
    }
  };

  const curOrgLabel =
    accessibleOrgs.find((o) => o.org_code === (activeOrgId || homeOrgId))?.short_name || activeOrgId || homeOrgId;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,.38)",
        zIndex: 90,
        display: "flex",
        justifyContent: "flex-end"
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: 520,
          maxWidth: "95vw",
          height: "100%",
          background: "#FFFFFF",
          display: "flex",
          flexDirection: "column",
          boxShadow: "-8px 0 32px rgba(15,23,42,.16)"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 16, fontWeight: 800 }}>
              <ShieldCheck size={18} color="#4F46E5" />
              <span>{isMemberView ? `本院规则覆写 · ${curOrgLabel}` : "医共体下发范围与分院覆写审批"}</span>
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              {rule.rule_code} · {rule.rule_name}
            </div>
          </div>
          <button type="button" className="va-icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 16 }}>
          {err && (
            <div style={{ padding: "8px 12px", borderRadius: 8, background: "#FEF2F2", color: "#B91C1C", fontSize: 12.5 }}>
              {err}
            </div>
          )}

          {isMemberView ? (
            <>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  background: isHardLocked ? "#FEF2F2" : "#EEF2FF",
                  border: `1px solid ${isHardLocked ? "#FECACA" : "#C7D2FE"}`,
                  fontSize: 12.5,
                  color: isHardLocked ? "#991B1B" : "#312E81"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  {isHardLocked && <Lock size={13} />}
                  总院锁控策略：{LOCK_LABELS[rule.lock_mode || "allow_override"].label}
                </div>
                <div style={{ marginTop: 3, opacity: 0.9 }}>
                  {LOCK_LABELS[rule.lock_mode || "allow_override"].desc}
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ fontSize: 13, fontWeight: 700 }}>处置方式</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                  {([
                    ["inherit", "沿用总院规则"],
                    ["tune", "局部调级/豁免科室"],
                    ["exempt", "申请整条豁免"]
                  ] as const).map(([val, lbl]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={isHardLocked}
                      className={`va-btn va-btn-sm ${ovMode === val ? "va-btn-accent" : ""}`}
                      onClick={() => setOvMode(val)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {ovMode === "tune" && (
                <>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 5 }}>
                      覆盖严重度（留空沿用总院：{SEVERITY_META[(rule.base_severity || rule.severity) as RuleSeverity]?.label || rule.severity}）
                    </div>
                    <select
                      className="input"
                      disabled={isHardLocked}
                      style={{ width: "100%" }}
                      value={ovSeverity}
                      onChange={(e) => setOvSeverity(e.target.value as RuleSeverity | "")}
                    >
                      <option value="">沿用总院级别</option>
                      {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
                        <option key={k} value={k}>
                          {SEVERITY_META[k].label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 5 }}>
                      本院免拦截科室代码（逗号分隔）
                    </div>
                    <input
                      className="input"
                      disabled={isHardLocked}
                      style={{ width: "100%" }}
                      placeholder="如 ORTHO, ICU"
                      value={ovDeptBl}
                      onChange={(e) => setOvDeptBl(e.target.value)}
                    />
                  </div>
                </>
              )}

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 5 }}>调整 / 豁免理由</div>
                <textarea
                  className="input"
                  disabled={isHardLocked}
                  rows={3}
                  style={{ width: "100%", height: "auto", padding: 10 }}
                  placeholder="请说明本院因地制宜调整或豁免的政策/临床依据"
                  value={ovReason}
                  onChange={(e) => setOvReason(e.target.value)}
                />
              </div>

              {rule.org_override && (
                <div style={{ fontSize: 12, color: "#64748B", background: "#F8FAFC", padding: 10, borderRadius: 8 }}>
                  当前覆写状态：<strong>{rule.org_override.status}</strong>
                  {rule.org_override.review_comment ? ` · 总院意见：${rule.org_override.review_comment}` : ""}
                </div>
              )}
            </>
          ) : (
            <>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>1. 下发范围模式</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {([
                    ["all", "全医共体医院"],
                    ["by_level", "按医院等级下发"],
                    ["include_orgs", "仅指定成员医院"],
                    ["exclude_orgs", "排除指定成员医院"]
                  ] as const).map(([m, lbl]) => (
                    <button
                      key={m}
                      type="button"
                      className={`va-btn va-btn-sm ${scopeMode === m ? "va-btn-accent" : ""}`}
                      onClick={() => setScopeMode(m)}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>

              {scopeMode === "by_level" && (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {Object.entries(ORG_LEVEL_LABELS).map(([code, lbl]) => (
                    <label
                      key={code}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "7px 10px",
                        border: "1px solid #E2E8F0",
                        borderRadius: 8,
                        fontSize: 12.5
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={allowedLevels.has(code)}
                        onChange={() => {
                          setAllowedLevels((prev) => {
                            const next = new Set(prev);
                            if (next.has(code)) next.delete(code);
                            else next.add(code);
                            return next;
                          });
                        }}
                      />
                      <span>{lbl}</span>
                    </label>
                  ))}
                </div>
              )}

              {(scopeMode === "include_orgs" || scopeMode === "exclude_orgs") && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {orgs.length === 0 ? (
                    <div style={{ fontSize: 12, color: "#64748B" }}>暂未接入成员分院</div>
                  ) : (
                    orgs.map((o) => (
                      <label
                        key={o.org_code}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          padding: "7px 10px",
                          border: "1px solid #E2E8F0",
                          borderRadius: 8,
                          fontSize: 12.5
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={targetOrgs.has(o.org_code)}
                          onChange={() => {
                            setTargetOrgs((prev) => {
                              const next = new Set(prev);
                              if (next.has(o.org_code)) next.delete(o.org_code);
                              else next.add(o.org_code);
                              return next;
                            });
                          }}
                        />
                        <span style={{ fontWeight: 600 }}>{o.short_name || o.org_name}</span>
                        <span style={{ marginLeft: "auto", fontSize: 11, color: "#64748B" }}>{o.org_level_label}</span>
                      </label>
                    ))
                  )}
                </div>
              )}

              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>2. 分院锁控级别</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                  {(["hard_lock", "allow_override", "allow_exempt"] as RuleLockMode[]).map((lm) => (
                    <label
                      key={lm}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 8,
                        padding: "9px 11px",
                        border: `1px solid ${lockMode === lm ? "#6366F1" : "#E2E8F0"}`,
                        background: lockMode === lm ? "#EEF2FF" : "#FFFFFF",
                        borderRadius: 9,
                        cursor: "pointer"
                      }}
                    >
                      <input
                        type="radio"
                        name="lock_mode"
                        checked={lockMode === lm}
                        onChange={() => setLockMode(lm)}
                        style={{ marginTop: 3 }}
                      />
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700 }}>{LOCK_LABELS[lm].label}</div>
                        <div style={{ fontSize: 11.5, color: "#64748B" }}>{LOCK_LABELS[lm].desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                  3. 成员医院覆写与豁免记录 ({overrides.length})
                </div>
                {overrides.length === 0 ? (
                  <div style={{ fontSize: 12, color: "#64748B", padding: 12, background: "#F8FAFC", borderRadius: 8 }}>
                    暂无分院提交覆写或豁免申请
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {overrides.map((ov) => (
                      <div
                        key={ov.id}
                        style={{
                          padding: 10,
                          borderRadius: 9,
                          border: "1px solid #E2E8F0",
                          fontSize: 12
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong>{ov.short_name || ov.org_name || ov.tenant_org_id}</strong>
                          <span
                            className={`va-pill ${
                              ov.status === "pending_primary_approval"
                                ? "va-pill-amber"
                                : ov.status === "active"
                                  ? "va-pill-emerald"
                                  : "va-pill-slate"
                            }`}
                            style={{ fontSize: 10.5 }}
                          >
                            {ov.status === "pending_primary_approval"
                              ? "待总院审批"
                              : ov.status === "active"
                                ? "生效中"
                                : ov.status === "rejected"
                                  ? "已驳回"
                                  : ov.status}
                          </span>
                        </div>
                        <div style={{ color: "#475569", marginTop: 4 }}>
                          {ov.override_enabled === false ? "申请豁免停用" : `调整级别：${ov.override_severity || "沿用"}`}
                          {ov.override_dept_blacklist?.length ? ` · 免拦科室：${ov.override_dept_blacklist.join(",")}` : ""}
                        </div>
                        {ov.reason && <div style={{ color: "#64748B", marginTop: 3 }}>依据：{ov.reason}</div>}
                        {ov.status === "pending_primary_approval" && (
                          <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                            <button
                              type="button"
                              className="va-btn va-btn-sm va-btn-accent"
                              disabled={busy}
                              onClick={() => void decideOverride(ov.id, "approve")}
                            >
                              <Check size={12} /> 批准
                            </button>
                            <button
                              type="button"
                              className="va-btn va-btn-sm"
                              style={{ color: "#DC2626" }}
                              disabled={busy}
                              onClick={() => void decideOverride(ov.id, "reject")}
                            >
                              驳回
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        <div
          style={{
            padding: "12px 18px",
            borderTop: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "flex-end",
            gap: 8
          }}
        >
          <button type="button" className="va-btn" onClick={onClose}>
            取消
          </button>
          {isMemberView ? (
            <button
              type="button"
              className="va-btn va-btn-accent"
              disabled={busy || isHardLocked}
              onClick={() => void submitMemberOverride()}
            >
              {busy ? "提交中..." : ovMode === "exempt" ? "提交豁免申请" : "保存本院覆写"}
            </button>
          ) : (
            <button
              type="button"
              className="va-btn va-btn-accent"
              disabled={busy}
              onClick={() => void saveOrgScope()}
            >
              {busy ? "保存中..." : "保存下发与锁控策略"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
