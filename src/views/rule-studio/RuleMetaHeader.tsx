import React from "react";
import { BookOpen, Copy, Download, History, Play, RefreshCw, Save, ShieldCheck, Trash2 } from "lucide-react";
import { RegionPackTreeSelect } from "./RegionPackTreeSelect";
import {
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  QUAL_SCORE_BAND_META,
  QualScoreBand,
  RULE_KIND_META,
  RULE_TIER_META,
  RULE_TRACK_META,
  RegionPackItem,
  RuleCategoryNode,
  RuleDetail,
  RuleSeverity,
  RuleTier,
  SEVERITY_META,
  ScopeOption,
  resolveBindingTriggerMeta,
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
  onOpenReplay?: () => void;
  onJumpToScope: () => void;
  onOpenWikiDrawer?: (pageId: number) => void;
  onSyncWikiVersion?: () => void;
  onOpenOrgGovernance?: () => void;
  onExportRule?: () => void;
  onOpenRegionPacks?: () => void;
  regionPacks?: RegionPackItem[];
  onChangeRegionPack?: (next: {
    rule_tier: RuleTier;
    region_pack: string | null;
    region_pack_name: string | null;
  }) => void;
}

export const RuleMetaHeader: React.FC<RuleMetaHeaderProps> = ({
  ruleForm,
  categories,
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
  onOpenReplay,
  onJumpToScope,
  onOpenWikiDrawer,
  onSyncWikiVersion,
  onOpenOrgGovernance,
  onExportRule,
  onOpenRegionPacks,
  regionPacks = [],
  onChangeRegionPack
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
  const rawTier = ruleForm.rule_tier || ruleForm.action_config?.region_config?.rule_tier;
  const ruleTier: RuleTier =
    rawTier === "province" || rawTier === "city" || rawTier === "hospital" ? rawTier : "national";
  const tierMeta = RULE_TIER_META[ruleTier];
  const packCode = ruleForm.region_pack || ruleForm.action_config?.region_config?.region_pack || null;
  const packLabel = ruleForm.region_pack_name || packCode;
  const regMeta = ruleForm.action_config?.regulatory_meta;
  const scoreBand = regMeta?.qual_score_band as QualScoreBand | undefined;
  const scoreMeta = scoreBand ? QUAL_SCORE_BAND_META[scoreBand] : undefined;
  const categoryLabel =
    ruleForm.category_name ||
    categories.find((c) => c.code === ruleForm.category_code)?.name ||
    ruleForm.category_code ||
    "未分类";
  const kindMeta = RULE_KIND_META[ruleForm.rule_kind] || {
    label: ruleForm.rule_kind,
    shortLabel: ruleForm.rule_kind,
    color: "#475569",
    bg: "#F1F5F9",
    border: "#CBD5E1"
  };
  const trackMeta = RULE_TRACK_META[ruleForm.rule_track] || {
    label: ruleForm.rule_track,
    shortLabel: ruleForm.rule_track
  };
  const ifaceCodes =
    ruleForm.interface_codes && ruleForm.interface_codes.length > 0
      ? ruleForm.interface_codes
      : (ruleForm.bindings || [])
          .filter((b) => b.target_type === "interface")
          .map((b) => b.item_code);
  const triggerMeta = resolveBindingTriggerMeta(ruleForm.binding_counts_by_type, ifaceCodes);

  return (
    <div
      className="va-card"
      style={{
        padding: "9px 14px",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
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
            <span
              title={`规则类型：${kindMeta.label} · 执行轨道：${trackMeta.label}`}
              style={{
                border: `1px solid ${kindMeta.border}`,
                background: kindMeta.bg,
                color: kindMeta.color,
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 10.5,
                fontWeight: 700,
                whiteSpace: "nowrap"
              }}
            >
              {kindMeta.label}
              {ruleForm.rule_track === "ai_assisted" ? " · AI慢轨" : ""}
            </span>
            <button
              type="button"
              onClick={onJumpToScope}
              title="点击跳转到适用范围与编码绑定"
              style={{
                border: `1px solid ${triggerMeta.border}`,
                background: triggerMeta.bg,
                color: triggerMeta.color,
                borderRadius: 999,
                padding: "1px 7px",
                fontSize: 10.5,
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap"
              }}
            >
              {triggerMeta.label}
            </button>
            <button
              type="button"
              onClick={onJumpToScope}
              title="点击修改所属规则分类"
              className="va-pill va-pill-slate"
              style={{ fontSize: 10.5, padding: "1px 7px", cursor: "pointer", whiteSpace: "nowrap" }}
            >
              分类：{categoryLabel}
            </button>
            <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>{visitNames}</span>
            {onChangeRegionPack ? (
              <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                <RegionPackTreeSelect
                  variant="pill"
                  prefix="归属："
                  ariaLabel="修改规则归属包"
                  value={{ rule_tier: ruleTier, region_pack: packCode, region_pack_name: packLabel }}
                  packs={regionPacks}
                  disabled={Boolean(ruleForm.is_inherited) || busy === "tier_assign"}
                  onChange={onChangeRegionPack}
                />
                {onOpenRegionPacks && (
                  <button
                    type="button"
                    onClick={onOpenRegionPacks}
                    style={{
                      border: 0,
                      background: "transparent",
                      color: "#64748B",
                      fontSize: 10.5,
                      cursor: "pointer",
                      padding: "0 2px",
                      textDecoration: "underline"
                    }}
                    title="前往「地区规则包」管理页"
                  >
                    管理包
                  </button>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={onOpenRegionPacks}
                disabled={!onOpenRegionPacks}
                title={onOpenRegionPacks ? "点击前往「地区规则包」管理该规则归属" : `归属：${tierMeta.label}${packLabel ? ` · ${packLabel}` : ""}`}
                style={{
                  border: `1px solid ${tierMeta.border}`,
                  background: tierMeta.bg,
                  color: tierMeta.color,
                  borderRadius: 999,
                  padding: "3px 10px",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: onOpenRegionPacks ? "pointer" : "default",
                  lineHeight: 1.25
                }}
              >
                归属：{tierMeta.label}
                {packLabel ? ` · ${packLabel}` : ""}
              </button>
            )}
            {isShadow && (
              <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "1px 7px" }}>灰度观察</span>
            )}
            {scoreMeta && (
              <span
                title={[
                  scoreMeta.label,
                  regMeta?.negative_list_code ? `负面清单：${regMeta.negative_list_code}` : "",
                  regMeta?.policy_doc_ref ? `政策依据：${regMeta.policy_doc_ref}` : ""
                ]
                  .filter(Boolean)
                  .join(" · ")}
                style={{
                  border: `1px solid ${scoreMeta.border}`,
                  background: scoreMeta.bg,
                  color: scoreMeta.color,
                  borderRadius: 999,
                  padding: "1px 7px",
                  fontSize: 10.5,
                  fontWeight: 700,
                  whiteSpace: "nowrap"
                }}
              >
                {scoreMeta.shortLabel}
                {regMeta?.negative_list_code ? ` · ${regMeta.negative_list_code}` : ""}
              </span>
            )}
            {deptMode && deptMode !== "all" && deptCount > 0 && (
              <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                {deptMode === "include" ? `限${deptCount}科室` : `排${deptCount}科室`}
              </span>
            )}
            {ruleForm.is_inherited ? (
              <span
                className={`va-pill ${
                  ruleForm.lock_mode === "hard_lock"
                    ? "va-pill-red"
                    : ruleForm.rule_origin === "primary_overridden"
                      ? "va-pill-blue"
                      : ruleForm.rule_origin === "primary_exempted"
                        ? "va-pill-slate"
                        : "va-pill-indigo"
                }`}
                style={{ fontSize: 10.5, padding: "1px 7px" }}
              >
                {ruleForm.lock_mode === "hard_lock"
                  ? "总院硬锁"
                  : ruleForm.rule_origin === "primary_overridden"
                    ? "本院覆写"
                    : ruleForm.rule_origin === "primary_exempted"
                      ? "已豁免"
                      : "总院继承"}
              </span>
            ) : (
              ruleForm.id && (
                <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                  {ruleForm.lock_mode === "hard_lock"
                    ? "硬锁定"
                    : ruleForm.lock_mode === "allow_exempt"
                      ? "可自主豁免"
                      : "允许覆写"}
                </span>
              )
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
            {ruleForm.wiki_version_drifted && ruleForm.latest_wiki_version && onSyncWikiVersion && (
              <button
                type="button"
                className="va-pill va-pill-amber"
                style={{ cursor: "pointer", fontSize: 10.5, padding: "1px 7px", fontWeight: 700 }}
                disabled={busy === "save"}
                onClick={onSyncWikiVersion}
                title="将规则依据版本更新为最新政策版本并保存，自动消除版本漂移告警"
              >
                依据已更新 v{ruleForm.source_wiki_version}→v{ruleForm.latest_wiki_version} · 同步并保存
              </button>
            )}
          </div>
        </div>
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
        {ruleForm.id && onExportRule && (
          <button type="button" className="va-btn va-btn-sm" onClick={onExportRule} title="导出单条规则（可选附带数据配置）">
            <Download size={12} /> 导出
          </button>
        )}
        {ruleForm.id && onOpenOrgGovernance && (
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={onOpenOrgGovernance}
            title={ruleForm.is_inherited ? "配置本院差异化覆写或豁免申请" : "配置医共体下发范围、锁控级别及审批分院覆写"}
          >
            <ShieldCheck size={12} /> {ruleForm.is_inherited ? "本院覆写" : "医共体下发"}
          </button>
        )}
        {ruleForm.id && ruleForm.status !== "verified" && !ruleForm.is_inherited && (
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
        {!ruleForm.is_inherited && (
          <button type="button" className="va-btn va-btn-sm" onClick={onSave} disabled={busy === "save"}>
            <Save size={12} /> {busy === "save" ? "保存中..." : "保存草稿"}
          </button>
        )}
        {onOpenReplay && (
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={onOpenReplay}
          >
            <History size={12} /> 历史回放
          </button>
        )}
        <button
          type="button"
          className="va-btn va-btn-sm va-btn-soft"
          onClick={onOpenDrawer}
        >
          <Play size={12} /> 沙箱试跑
        </button>
        {ruleForm.is_inherited ? null : ruleForm.status !== "verified" ? (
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
