import React, { useEffect, useRef, useState } from "react";
import {
  Copy,
  Download,
  History,
  Lock,
  MoreHorizontal,
  Play,
  RefreshCw,
  Save,
  Settings2,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { RegionPackTreeSelect } from "./RegionPackTreeSelect";
import {
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  RULE_TIER_META,
  RegionPackItem,
  RuleCategoryNode,
  RuleDetail,
  RuleSeverity,
  RuleTier,
  SEVERITY_META,
  ScopeOption,
  UNKNOWN_POLICY_OPTIONS,
  UnknownPolicy
} from "./ruleTypes";

interface RuleMetaHeaderProps {
  ruleForm: RuleDetail;
  categories: RuleCategoryNode[];
  visitScopeOptions?: ScopeOption[];
  patientScopeOptions?: ScopeOption[];
  busy: string;
  readOnly?: boolean;
  federationRole?: "standalone" | "hub" | "spoke";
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
  busy,
  readOnly = false,
  federationRole,
  snapshotVersion,
  onReloadEngine,
  onChange,
  onSave,
  onChangeStatus,
  onClone,
  onDelete,
  onOpenDrawer,
  onOpenReplay,
  onSyncWikiVersion,
  onOpenOrgGovernance,
  onExportRule,
  onOpenRegionPacks,
  regionPacks = [],
  onChangeRegionPack
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMoreOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("keydown", onKey);
    };
  }, [moreOpen]);

  const sev = (SEVERITY_META[ruleForm.severity] || SEVERITY_META.warn);
  const isShadow = ruleForm.action_config?.rollout_mode === "shadow";
  const unknownPolicy: UnknownPolicy | "" =
    ruleForm.action_config?.unknown_policy === "manual_review" ||
    ruleForm.action_config?.unknown_policy === "warn" ||
    ruleForm.action_config?.unknown_policy === "block" ||
    ruleForm.action_config?.unknown_policy === "skip"
      ? ruleForm.action_config.unknown_policy
      : "";
  const unknownPolicyMeta =
    UNKNOWN_POLICY_OPTIONS.find((opt) => opt.code === unknownPolicy) || UNKNOWN_POLICY_OPTIONS[0];
  const rawTier = ruleForm.rule_tier || ruleForm.action_config?.region_config?.rule_tier;
  const ruleTier: RuleTier =
    rawTier === "province" || rawTier === "city" || rawTier === "hospital" ? rawTier : "national";
  const tierMeta = RULE_TIER_META[ruleTier];
  const packCode = ruleForm.region_pack || ruleForm.action_config?.region_config?.region_pack || null;
  const packLabel = ruleForm.region_pack_name || packCode;
  const hubGov = ruleForm.action_config?.hub_governance;
  const isHubManaged = hubGov?.origin === "hub_managed";
  const isHubHardLock = isHubManaged && hubGov?.lock_mode === "hard_lock";
  const isSpokeHardLocked = federationRole === "spoke" && isHubHardLock;
  const isLocked = Boolean(readOnly || ruleForm.is_inherited);
  const spokeLockTip = readOnly
    ? "总院托管规则只读查看，不可本地修改"
    : "总院红线锁定规则，分院不可直接编辑、停用或删除";

  const hasMoreItems = !readOnly && Boolean(
    onOpenReplay ||
      onReloadEngine ||
      onOpenRegionPacks ||
      (ruleForm.id && (onOpenOrgGovernance || onExportRule || true))
  );

  // Keep unused imported defaults referenced cleanly
  void DEFAULT_VISIT_SCOPES;
  void DEFAULT_PATIENT_SCOPES;

  return (
    <div className="va-card rs-meta-header-v2">
      {/* Left: Code + Name + Core Identity Pills + Conditional Exception Alerts */}
      <div className="rs-meta-left-v2">
        <span
          style={{
            fontFamily: "ui-monospace, Consolas, monospace",
            fontSize: 11.5,
            fontWeight: 800,
            color: "#4338CA",
            background: "#EEF2FF",
            border: "1px solid #C7D2FE",
            borderRadius: 7,
            padding: "3px 8px",
            whiteSpace: "nowrap",
            flexShrink: 0
          }}
        >
          {ruleForm.rule_code}
        </span>
        <input
          value={ruleForm.rule_name}
          disabled={isLocked || isSpokeHardLocked}
          title={isLocked || isSpokeHardLocked ? spokeLockTip : undefined}
          onChange={(e) => onChange({ ...ruleForm, rule_name: e.target.value })}
          placeholder="请输入规则名称..."
          style={{
            flex: "1 1 160px",
            minWidth: 120,
            border: 0,
            outline: 0,
            background: "transparent",
            fontSize: 14.5,
            fontWeight: 800,
            color: "#0F172A",
            padding: "1px 2px"
          }}
        />
        <span
          className={`va-pill ${ruleForm.status === "verified" ? "va-pill-emerald" : ruleForm.status === "draft" ? "va-pill-amber" : "va-pill-slate"}`}
          style={{ fontSize: 10.5, padding: "2px 7px", flexShrink: 0 }}
        >
          {ruleForm.status === "verified" ? "已生效" : ruleForm.status === "draft" ? "草稿" : "已停用"}
        </span>
        <select
          value={ruleForm.severity}
          disabled={isLocked || isSpokeHardLocked}
          title={isLocked || isSpokeHardLocked ? spokeLockTip : undefined}
          onChange={(e) => onChange({ ...ruleForm, severity: e.target.value as RuleSeverity })}
          aria-label="规则严重级别"
          style={{
            border: `1px solid ${sev.color}55`,
            background: sev.bg,
            color: sev.color,
            borderRadius: 999,
            padding: "2px 7px",
            fontSize: 10.5,
            fontWeight: 700,
            cursor: "pointer",
            flexShrink: 0
          }}
        >
          {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
            <option key={k} value={k}>
              {SEVERITY_META[k].label}
            </option>
          ))}
        </select>
        <select
          value={unknownPolicy}
          disabled={isLocked}
          aria-label="证据缺失处理策略"
          title={unknownPolicyMeta.desc}
          onChange={(e) => {
            const val = e.target.value;
            const nextCfg = { ...(ruleForm.action_config || {}) };
            if (!val) {
              delete nextCfg.unknown_policy;
            } else {
              nextCfg.unknown_policy = val as UnknownPolicy;
            }
            onChange({ ...ruleForm, action_config: nextCfg });
          }}
          style={{
            border: unknownPolicy === "block" ? "1px solid #FCA5A5" : unknownPolicy === "warn" ? "1px solid #FCD34D" : "1px solid #CBD5E1",
            background: unknownPolicy === "block" ? "#FEF2F2" : unknownPolicy === "warn" ? "#FFFBEB" : "#F8FAFC",
            color: unknownPolicy === "block" ? "#B91C1C" : unknownPolicy === "warn" ? "#B45309" : "#475569",
            borderRadius: 999,
            padding: "2px 7px",
            fontSize: 10.5,
            fontWeight: 600,
            cursor: isLocked ? "not-allowed" : "pointer",
            flexShrink: 0
          }}
        >
          {UNKNOWN_POLICY_OPTIONS.map((opt) => (
            <option key={opt.code || "default"} value={opt.code}>
              {opt.shortLabel}
            </option>
          ))}
        </select>
        {onChangeRegionPack ? (
          <RegionPackTreeSelect
            variant="pill"
            prefix=""
            ariaLabel="修改规则归属包"
            value={{ rule_tier: ruleTier, region_pack: packCode, region_pack_name: packLabel }}
            packs={regionPacks}
            disabled={isLocked || busy === "tier_assign"}
            onChange={onChangeRegionPack}
          />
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
              padding: "2px 8px",
              fontSize: 10.5,
              fontWeight: 700,
              cursor: onOpenRegionPacks ? "pointer" : "default",
              lineHeight: 1.25,
              flexShrink: 0
            }}
          >
            {packLabel || tierMeta.shortLabel}
          </button>
        )}

        {/* Exception-only badges (hidden in normal state) */}
        {isShadow && (
          <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "2px 7px", flexShrink: 0 }}>
            灰度观察
          </span>
        )}
        {isHubHardLock ? (
          <span
            className="va-pill va-pill-red"
            style={{ fontSize: 10.5, padding: "2px 7px", flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 4 }}
            title={`总院红线·锁定${hubGov?.hub_release_tag ? ` · 基线版本 ${hubGov.hub_release_tag}` : ""}`}
          >
            <Lock size={10} /> 总院红线·锁定
          </span>
        ) : isHubManaged ? (
          <span
            className="va-pill va-pill-indigo"
            style={{ fontSize: 10.5, padding: "2px 7px", flexShrink: 0 }}
            title={`总院托管规则${hubGov?.hub_release_tag ? ` · 基线版本 ${hubGov.hub_release_tag}` : ""}`}
          >
            总院托管
          </span>
        ) : null}
        {ruleForm.is_inherited && (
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
            style={{ fontSize: 10.5, padding: "2px 7px", flexShrink: 0 }}
          >
            {ruleForm.lock_mode === "hard_lock"
              ? "总院硬锁"
              : ruleForm.rule_origin === "primary_overridden"
                ? "本院覆写"
                : ruleForm.rule_origin === "primary_exempted"
                  ? "已豁免"
                  : "总院继承"}
          </span>
        )}
        {ruleForm.wiki_version_drifted && ruleForm.latest_wiki_version && onSyncWikiVersion && (
          <button
            type="button"
            className="va-pill va-pill-amber"
            style={{ cursor: "pointer", fontSize: 10.5, padding: "2px 7px", fontWeight: 700, flexShrink: 0 }}
            disabled={busy === "save"}
            onClick={onSyncWikiVersion}
            title="将规则依据版本更新为最新政策版本并保存，自动消除版本漂移告警"
          >
            依据更新 v{ruleForm.source_wiki_version}→v{ruleForm.latest_wiki_version} · 同步
          </button>
        )}
      </div>

      {/* Right: 3 Primary Actions + Overflow "More" Popover (or read-only badge) */}
      <div className="rs-meta-actions-v2" ref={moreRef}>
        {readOnly ? (
          <span
            className="va-pill va-pill-indigo"
            style={{ fontSize: 11, padding: "4px 10px", display: "inline-flex", alignItems: "center", gap: 5 }}
          >
            <Lock size={11} /> 总院托管 · 只读
          </span>
        ) : (
          <>
            {!ruleForm.is_inherited && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={onSave}
                disabled={busy === "save" || isSpokeHardLocked}
                title={isSpokeHardLocked ? spokeLockTip : undefined}
              >
                <Save size={12} /> {busy === "save" ? "保存中..." : "保存草稿"}
              </button>
            )}
            <button type="button" className="va-btn va-btn-sm va-btn-soft" onClick={onOpenDrawer}>
              <Play size={12} /> 沙箱试跑
            </button>
            {ruleForm.is_inherited ? null : ruleForm.status !== "verified" ? (
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-accent"
                onClick={() => onChangeStatus("verified")}
                disabled={busy === "status" || isSpokeHardLocked}
                title={isSpokeHardLocked ? spokeLockTip : undefined}
              >
                发布上线 · Diff
              </button>
            ) : (
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ background: "#FFFBEB", borderColor: "#FCD34D", color: "#B45309" }}
                onClick={() => onChangeStatus("disabled")}
                disabled={busy === "status" || isSpokeHardLocked}
                title={isSpokeHardLocked ? spokeLockTip : undefined}
              >
                停用
              </button>
            )}
          </>
        )}

        {hasMoreItems && (
          <button
            type="button"
            className="va-btn va-btn-sm"
            style={{ width: 30, padding: 0 }}
            onClick={() => setMoreOpen((v) => !v)}
            title="更多操作"
            aria-label="更多操作"
            aria-expanded={moreOpen}
          >
            <MoreHorizontal size={15} />
          </button>
        )}

        {moreOpen && (
          <div className="rs-more-menu" role="menu">
            {onOpenReplay && (
              <button
                type="button"
                className="rs-more-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenReplay();
                }}
              >
                <History size={13} /> 历史病例回放
              </button>
            )}
            {ruleForm.id && onOpenOrgGovernance && (
              <button
                type="button"
                className="rs-more-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenOrgGovernance();
                }}
              >
                <ShieldCheck size={13} /> {ruleForm.is_inherited ? "本院覆写 / 豁免" : "医共体下发与锁控"}
              </button>
            )}
            {ruleForm.id && (
              <button
                type="button"
                className="rs-more-item"
                role="menuitem"
                disabled={busy === "clone"}
                onClick={() => {
                  setMoreOpen(false);
                  onClone();
                }}
              >
                <Copy size={13} /> 复制为新草稿
              </button>
            )}
            {ruleForm.id && onExportRule && (
              <button
                type="button"
                className="rs-more-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onExportRule();
                }}
              >
                <Download size={13} /> 导出单条规则
              </button>
            )}
            {(onReloadEngine || onOpenRegionPacks) && <div className="rs-more-divider" />}
            {onReloadEngine && (
              <button
                type="button"
                className="rs-more-item"
                role="menuitem"
                disabled={busy === "reload"}
                onClick={() => {
                  setMoreOpen(false);
                  onReloadEngine();
                }}
              >
                <RefreshCw size={13} /> 热重载引擎{snapshotVersion !== null && snapshotVersion !== undefined ? ` (v${snapshotVersion})` : ""}
              </button>
            )}
            {onOpenRegionPacks && (
              <button
                type="button"
                className="rs-more-item"
                role="menuitem"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenRegionPacks();
                }}
              >
                <Settings2 size={13} /> 管理地区规则包
              </button>
            )}
            {ruleForm.id && ruleForm.status !== "verified" && !ruleForm.is_inherited && (
              <>
                <div className="rs-more-divider" />
                <button
                  type="button"
                  className="rs-more-item danger"
                  role="menuitem"
                  disabled={busy === "delete" || isSpokeHardLocked}
                  title={isSpokeHardLocked ? spokeLockTip : undefined}
                  onClick={() => {
                    setMoreOpen(false);
                    onDelete();
                  }}
                >
                  <Trash2 size={13} /> 删除草稿/停用规则
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
