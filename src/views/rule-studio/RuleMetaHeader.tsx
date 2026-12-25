import React from "react";
import { BookOpen, Copy, Play, RefreshCw, Save, Trash2 } from "lucide-react";
import {
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  RuleCategoryNode,
  RuleDetail,
  RuleSeverity,
  SEVERITY_META,
  ScopeOption,
  severityMeta
} from "./ruleTypes";

interface RuleMetaHeaderProps {
  ruleForm: RuleDetail;
  categories: RuleCategoryNode[];
  visitScopeOptions?: ScopeOption[];
  patientScopeOptions?: ScopeOption[];
  busy: string;
  activeStep?: "scope" | "logic" | "verify";
  snapshotVersion?: number | null;
  onStepChange?: (step: "scope" | "logic" | "verify") => void;
  onReloadEngine?: () => void;
  onChange: (next: RuleDetail) => void;
  onSave: () => void;
  onChangeStatus: (status: "draft" | "verified" | "disabled") => void;
  onClone: () => void;
  onDelete: () => void;
  onOpenDrawer: () => void;
  onJumpToScope: () => void;
  onOpenWikiDrawer?: (pageId: number) => void;
}

export const RuleMetaHeader: React.FC<RuleMetaHeaderProps> = ({
  ruleForm,
  visitScopeOptions = DEFAULT_VISIT_SCOPES,
  busy,
  activeStep = "logic",
  snapshotVersion,
  onStepChange,
  onReloadEngine,
  onChange,
  onSave,
  onChangeStatus,
  onClone,
  onDelete,
  onOpenDrawer,
  onJumpToScope,
  onOpenWikiDrawer
}) => {
  const sev = severityMeta(ruleForm.severity);
  const vRaw = ruleForm.visit_scopes || [];
  const visitNames =
    vRaw.length === 0 || vRaw.includes("*")
      ? "全就诊场景"
      : vRaw.map((v) => visitScopeOptions.find((x) => x.code === v)?.name || v).join(" / ");
  const isShadow = ruleForm.action_config?.rollout_mode === "shadow";
  const deptMode = ruleForm.action_config?.dept_scope_mode;
  const deptCount = ruleForm.action_config?.dept_scope_codes?.length || 0;

  return (
    <div
      className="va-card"
      style={{
        padding: "11px 16px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 14,
        flexWrap: "wrap"
      }}
    >
      {/* Left: Indigo Rule Code Pill + Editable Name + Status Pills */}
      <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: "1 1 280px" }}>
        <span
          style={{
            fontFamily: "ui-monospace, Consolas, monospace",
            fontSize: 12,
            fontWeight: 800,
            color: "#4338CA",
            background: "#EEF2FF",
            border: "1px solid #C7D2FE",
            borderRadius: 8,
            padding: "5px 10px",
            whiteSpace: "nowrap",
            flexShrink: 0
          }}
        >
          {ruleForm.rule_code}
        </span>
        <div style={{ minWidth: 0, flex: 1 }}>
          <input
            value={ruleForm.rule_name}
            onChange={(e) => onChange({ ...ruleForm, rule_name: e.target.value })}
            placeholder="请输入规则名称..."
            style={{
              width: "100%",
              border: 0,
              outline: 0,
              background: "transparent",
              fontSize: 15,
              fontWeight: 800,
              color: "#0F172A",
              padding: 0
            }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
            <span className={`va-pill ${ruleForm.status === "verified" ? "va-pill-emerald" : ruleForm.status === "draft" ? "va-pill-amber" : "va-pill-slate"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
              {ruleForm.status === "verified" ? "已生效" : ruleForm.status === "draft" ? "草稿" : "已停用"}
            </span>
            <select
              value={ruleForm.severity}
              onChange={(e) => onChange({ ...ruleForm, severity: e.target.value as RuleSeverity })}
              style={{
                border: `1px solid ${sev.color}55`,
                background: sev.bg,
                color: sev.color,
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 10.5,
                fontWeight: 700,
                cursor: "pointer"
              }}
            >
              {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
                <option key={k} value={k}>
                  {SEVERITY_META[k].label}
                </option>
              ))}
            </select>
            <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>{visitNames}</span>
            {isShadow && (
              <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "1px 7px" }}>灰度观察</span>
            )}
            {deptMode && deptMode !== "all" && deptCount > 0 && (
              <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                {deptMode === "include" ? `限${deptCount}科室` : `排${deptCount}科室`}
              </span>
            )}
            {ruleForm.source_wiki_page_id && onOpenWikiDrawer && (
              <button
                type="button"
                className="va-pill va-pill-emerald"
                style={{ cursor: "pointer", fontSize: 10.5, padding: "1px 7px" }}
                onClick={() => onOpenWikiDrawer(ruleForm.source_wiki_page_id!)}
              >
                <BookOpen size={10} /> 政策 #{ruleForm.source_wiki_page_id}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Center: 3-Step Indigo Stepper */}
      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 6,
          background: "#F8FAFC",
          border: "1px solid #E2E8F0",
          padding: 4,
          borderRadius: 999,
          flexShrink: 0
        }}
      >
        {([
          ["scope", "① 适用范围"],
          ["logic", "② AST 判定逻辑"],
          ["verify", "③ 触发动作与回放"]
        ] as const).map(([key, label], idx) => {
          const active = activeStep === key;
          return (
            <React.Fragment key={key}>
              {idx > 0 && <span style={{ color: "#CBD5E1", fontSize: 11 }}>→</span>}
              <button
                type="button"
                onClick={() => (onStepChange ? onStepChange(key) : key === "scope" && onJumpToScope())}
                style={{
                  border: 0,
                  borderRadius: 999,
                  padding: "5px 12px",
                  fontSize: 12,
                  fontWeight: active ? 700 : 600,
                  background: active ? "#4F46E5" : "transparent",
                  color: active ? "#FFFFFF" : "#475569",
                  cursor: "pointer",
                  whiteSpace: "nowrap"
                }}
              >
                {label}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Right: Actions */}
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0, flexWrap: "wrap" }}>
        {onReloadEngine && (
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={onReloadEngine}
            disabled={busy === "reload"}
            title={snapshotVersion !== null && snapshotVersion !== undefined ? `当前引擎快照 v${snapshotVersion}` : "热重载规则引擎"}
          >
            <RefreshCw size={12} /> {snapshotVersion !== null && snapshotVersion !== undefined ? `v${snapshotVersion}` : "重载"}
          </button>
        )}
        {ruleForm.id && (
          <button type="button" className="va-btn va-btn-sm" onClick={onClone} disabled={busy === "clone"} title="复制为新草稿" style={{ padding: "0 8px" }}>
            <Copy size={12} />
          </button>
        )}
        {ruleForm.id && ruleForm.status !== "verified" && (
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={onDelete}
            disabled={busy === "delete"}
            title="删除草稿/停用规则"
            style={{ padding: "0 8px", color: "#DC2626", borderColor: "#FECACA" }}
          >
            <Trash2 size={12} />
          </button>
        )}
        <button type="button" className="va-btn va-btn-sm" onClick={onSave} disabled={busy === "save"}>
          <Save size={12} /> {busy === "save" ? "保存中..." : "保存草稿"}
        </button>
        <button
          type="button"
          className="va-btn va-btn-sm va-btn-soft"
          onClick={onOpenDrawer}
        >
          <Play size={12} /> 沙箱试跑
        </button>
        {ruleForm.status !== "verified" ? (
          <button
            type="button"
            className="va-btn va-btn-sm va-btn-accent"
            onClick={() => onChangeStatus("verified")}
            disabled={busy === "status"}
          >
            发布上线 · Diff
          </button>
        ) : (
          <button
            type="button"
            className="va-btn va-btn-sm"
            style={{ background: "#FFFBEB", borderColor: "#FCD34D", color: "#B45309" }}
            onClick={() => onChangeStatus("disabled")}
            disabled={busy === "status"}
          >
            停用
          </button>
        )}
      </div>
    </div>
  );
};
