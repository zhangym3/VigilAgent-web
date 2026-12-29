export type RuleSeverity = "block" | "self_pay" | "confirm" | "warn" | "info";
export type RuleTrack = "deterministic" | "ai_assisted";
export type RuleKind = "ast" | "operator" | "builtin" | "python_builtin" | "semantic";
export type RuleStatus = "draft" | "verified" | "disabled";
export type BindingTargetType = "item" | "category" | "interface";
export type BindingEffect = "include" | "exclude";
export type AuditSceneKey = "pre_order" | "in_stay" | "pre_discharge" | "pre_upload";
export type RolloutMode = "enforce" | "shadow";
export type UnknownPolicy = "manual_review" | "warn" | "block" | "skip";
export type EffectiveDateBasis = "eval_time" | "charged_at" | "admit_at";
export type DeptScopeMode = "all" | "include" | "exclude";
export type DeptMatchBasis = "encounter_dept" | "order_dept" | "either";
export type SelfPayPolicy = "insur_only" | "include_self_pay_items" | "all_including_self_pay_patients";
export type OrgScopeMode = "all" | "by_level" | "include_orgs" | "exclude_orgs";
export type RuleLockMode = "hard_lock" | "allow_override" | "allow_exempt";
export type RuleOrigin = "local_custom" | "primary_inherited" | "primary_overridden" | "primary_exempted";
export type RuleTier = "national" | "province" | "city" | "hospital";
export type RegionPackTier = "province" | "city";
export type PackActivationMode = "enforce" | "shadow";
export type TierActiveState = "active" | "shadow" | "inactive" | "overridden";

export interface RuleRegionConfig {
  rule_tier: RuleTier;
  region_pack?: string | null;
  overrides_rule_code?: string | null;
  lock_against_override?: boolean;
  skip_for_non_local_patient?: boolean;
  template_reusable?: boolean;
}

export interface RegionPackItem {
  pack_code: string;
  pack_name: string;
  tier: RegionPackTier;
  admdvs: string;
  parent_pack_code?: string | null;
  description: string;
  default_drg_version?: string | null;
  status: "active" | "archived";
  sort_order: number;
  rule_count?: number;
  verified_rule_count?: number;
  group_count?: number;
  pack_policy_count?: number;
  child_pack_count?: number;
  is_active?: boolean;
  active_mode?: PackActivationMode | null;
  active_order?: number | null;
}

export interface RegionPackDeleteBlocker {
  code: string;
  message: string;
}

export interface RegionPackDeleteSampleRule {
  id: number;
  rule_code: string;
  rule_name: string;
  status: string;
}

export interface RegionPackDeletePreview {
  pack: RegionPackItem;
  is_active: boolean;
  is_legacy_policy_target: boolean;
  child_packs: Array<{ pack_code: string; pack_name: string }>;
  rule_count: number;
  verified_rule_count: number;
  binding_count: number;
  group_count: number;
  group_member_count: number;
  pack_policy_count: number;
  pack_policy_keys: string[];
  sample_rules: RegionPackDeleteSampleRule[];
  has_assets: boolean;
  can_delete: boolean;
  blockers: RegionPackDeleteBlocker[];
  required_confirm_code: string;
}

export interface RegionPackDeleteCounts {
  rules: number;
  bindings: number;
  org_rule_overrides: number;
  wiki_links: number;
  resolved_lint_issues: number;
  groups: number;
  group_members: number;
  pack_policies: number;
}

export interface ActiveRegionPackEntry {
  pack_code: string;
  pack_name?: string;
  tier?: string;
  admdvs?: string;
  default_drg_version?: string | null;
  mode: PackActivationMode;
  order?: number;
}

export interface ActiveRegionPacksSummary {
  tenant_org_id?: string;
  hospital_admdvs?: string;
  inheritance_source?: "self" | "primary" | string;
  province_packs: ActiveRegionPackEntry[];
  city_packs: ActiveRegionPackEntry[];
  legacy_untagged_policy: string;
  inherit_from_primary: boolean;
  updated_reason?: string;
  updated_at?: string | null;
  snapshot_version?: number;
  active_rule_count?: number;
  overridden_rule_codes?: Record<string, string>;
  active_group_count?: number;
}

export const RULE_TIER_META: Record<
  RuleTier,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  national: { label: "国家层", shortLabel: "国家", color: "#3730A3", bg: "#EEF2FF", border: "#C7D2FE" },
  province: { label: "省份层", shortLabel: "省份", color: "#047857", bg: "#ECFDF5", border: "#A7F3D0" },
  city: { label: "地市层", shortLabel: "地市", color: "#B45309", bg: "#FFFBEB", border: "#FCD34D" },
  hospital: { label: "院内包", shortLabel: "院内", color: "#6D28D9", bg: "#F5F3FF", border: "#DDD6FE" }
};

export const RULE_KIND_META: Record<
  RuleKind,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  ast: { label: "条件积木", shortLabel: "积木", color: "#4338CA", bg: "#EEF2FF", border: "#C7D2FE" },
  python_builtin: { label: "原生公式", shortLabel: "公式", color: "#0369A1", bg: "#E0F2FE", border: "#7DD3FC" },
  operator: { label: "专项算子", shortLabel: "算子", color: "#0F766E", bg: "#CCFBF1", border: "#99F6E4" },
  builtin: { label: "系统内建", shortLabel: "内建", color: "#047857", bg: "#ECFDF5", border: "#A7F3D0" },
  semantic: { label: "语义规则", shortLabel: "语义", color: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE" }
};

export const RULE_TRACK_META: Record<RuleTrack, { label: string; shortLabel: string }> = {
  deterministic: { label: "确定性快轨", shortLabel: "快轨" },
  ai_assisted: { label: "AI辅助慢轨", shortLabel: "AI慢轨" }
};

export function resolveBindingTriggerMeta(
  counts?: { item: number; category: number; interface: number } | null,
  interfaceCodes?: string[]
): {
  primaryType: "interface" | "category" | "item" | "mixed" | "none";
  label: string;
  shortLabel: string;
  color: string;
  bg: string;
  border: string;
} {
  const iface = counts?.interface ?? 0;
  const cat = counts?.category ?? 0;
  const item = counts?.item ?? 0;
  const codes = Array.isArray(interfaceCodes) ? interfaceCodes.filter(Boolean) : [];
  if (iface > 0 && (item > 0 || cat > 0)) {
    const codesPreview = codes.length > 0 ? codes.slice(0, 2).join("/") + (codes.length > 2 ? "…" : "") : String(iface);
    return {
      primaryType: "mixed",
      label: `接口(${codesPreview})+项目/分类`,
      shortLabel: "接口+项目",
      color: "#0E7490",
      bg: "#ECFEFF",
      border: "#A5F3FC"
    };
  }
  if (iface > 0) {
    return {
      primaryType: "interface",
      label: codes.length > 0 ? `接口触发 · ${codes.slice(0, 3).join("/")}${codes.length > 3 ? "…" : ""}` : "接口触发规则",
      shortLabel: codes.length > 0 ? `接口 ${codes.slice(0, 2).join("/")}` : "接口触发",
      color: "#0E7490",
      bg: "#ECFEFF",
      border: "#A5F3FC"
    };
  }
  if (cat > 0 && item > 0) {
    return {
      primaryType: "mixed",
      label: "分类+项目规则",
      shortLabel: "分类+项目",
      color: "#1D4ED8",
      bg: "#EFF6FF",
      border: "#BFDBFE"
    };
  }
  if (cat > 0) {
    return {
      primaryType: "category",
      label: "目录分类规则",
      shortLabel: "分类规则",
      color: "#1D4ED8",
      bg: "#EFF6FF",
      border: "#BFDBFE"
    };
  }
  if (item > 0) {
    return {
      primaryType: "item",
      label: "具体项目规则",
      shortLabel: "项目规则",
      color: "#334155",
      bg: "#F1F5F9",
      border: "#CBD5E1"
    };
  }
  return {
    primaryType: "none",
    label: "未绑定目标",
    shortLabel: "未绑定",
    color: "#64748B",
    bg: "#F8FAFC",
    border: "#E2E8F0"
  };
}

export interface RuleOrgScope {
  scope_mode: OrgScopeMode;
  allowed_levels: string[];
  target_orgs: string[];
  lock_mode: RuleLockMode;
}

export interface OrgRuleOverrideItem {
  id: number;
  tenant_org_id: string;
  rule_id: number;
  override_enabled: boolean | null;
  override_severity: RuleSeverity | null;
  override_dept_blacklist: string[];
  override_params: Record<string, unknown>;
  reason: string;
  status: "active" | "pending_primary_approval" | "rejected" | "revoked";
  requested_by?: string;
  approved_by?: string;
  review_comment?: string;
  updated_at?: string | null;
  org_name?: string;
  short_name?: string;
  org_level?: string;
  org_level_label?: string;
  rule_code?: string;
  rule_name?: string;
  base_severity?: RuleSeverity;
  lock_mode?: RuleLockMode;
}

export interface AstNode {
  node_type: string;
  term_id?: string;
  term_code?: string;
  term_name?: string;
  field?: string;
  operator?: string;
  operator_name?: string;
  value?: string | number;
  pattern?: string;
  exclude_pattern?: string;
  diag_scope?: "all" | "primary";
  fallback_to_fst_diag?: boolean;
  fact_code?: string;
  match_mode?: string;
  builtin_name?: string;
  raw_expr?: string;
  include_start?: boolean;
  include_end?: boolean;
  negated?: boolean;
  is_agg?: boolean;
  is_merge?: boolean;
  child?: AstNode;
  children?: AstNode[];
}

export interface AstPayload {
  trigger_on?: "true" | "false" | string;
  workflow_guard?: boolean;
  missing_terms?: string[];
  root?: AstNode;
}

export type QualScoreBand = "1-3" | "4-6" | "7-9" | "10-12";

export interface RuleRegulatoryMeta {
  negative_list_code?: string | null;
  qual_score_band?: QualScoreBand | null;
  qual_score_label?: string | null;
  exemption_class?: "fund_only" | "clinical_safety";
  policy_doc_ref?: string | null;
}

export const QUAL_SCORE_BAND_META: Record<
  QualScoreBand,
  { label: string; shortLabel: string; color: string; bg: string; border: string }
> = {
  "1-3": { label: "1–3分（较轻违规/一般责任）", shortLabel: "记分 1–3分", color: "#0369A1", bg: "#E0F2FE", border: "#7DD3FC" },
  "4-6": { label: "4–6分（一般违规/重要责任）", shortLabel: "记分 4–6分", color: "#B45309", bg: "#FEF3C7", border: "#FCD34D" },
  "7-9": { label: "7–9分（较重违规/接近9分暂停红线）", shortLabel: "记分 7–9分", color: "#C2410C", bg: "#FFEDD5", border: "#FDBA74" },
  "10-12": { label: "10–12分（严重违规/终止资格高危）", shortLabel: "记分 10–12分", color: "#B91C1C", bg: "#FEE2E2", border: "#FCA5A5" }
};

export interface RuleActionConfig {
  memo?: string;
  ok_msg?: string;
  fail_msg?: string;
  apply_to_self_pay?: boolean;
  self_pay_policy?: SelfPayPolicy;
  audit_scenes?: AuditSceneKey[];
  rollout_mode?: RolloutMode;
  unknown_policy?: UnknownPolicy | null;
  effective_date_basis?: EffectiveDateBasis;
  dept_scope_mode?: DeptScopeMode;
  dept_scope_codes?: string[];
  dept_match_basis?: DeptMatchBasis;
  fixed_params?: Record<string, unknown> | null;
  limit_mode?: string | null;
  legacy_category_id?: string | null;
  legacy_data_flag?: string | null;
  adjust_data?: unknown;
  level_change?: unknown;
  org_scope?: RuleOrgScope;
  region_config?: RuleRegionConfig;
  regulatory_meta?: RuleRegulatoryMeta;
  [key: string]: unknown;
}

export interface RuleBindingRow {
  id?: number;
  target_type: BindingTargetType;
  binding_effect?: BindingEffect;
  raw_target_type?: string;
  item_code: string;
  item_name?: string | null;
  dept_code?: string | null;
  override_severity?: RuleSeverity | null;
  is_active: boolean;
  his_item_codes?: string[];
  his_item_count?: number;
  his_items?: Array<{ code: string; name?: string | null }>;
}

export interface RuleSummary {
  id: number;
  rule_code: string;
  rule_name: string;
  category_code?: string | null;
  category_name?: string | null;
  rule_track: RuleTrack;
  rule_kind: RuleKind;
  severity: RuleSeverity;
  status: RuleStatus;
  trigger_on?: string;
  binding_count?: number;
  binding_counts_by_type?: { item: number; category: number; interface: number };
  interface_codes?: string[];
  missing_terms_count?: number;
  effective_from?: string;
  effective_to?: string;
  visit_scopes: string[];
  patient_scopes: string[];
  owner_org_id?: string | null;
  rule_origin?: RuleOrigin;
  lock_mode?: RuleLockMode;
  org_scope?: RuleOrgScope | null;
  override_status?: string | null;
  base_severity?: RuleSeverity | null;
  rule_tier?: RuleTier;
  region_pack?: string | null;
  region_pack_name?: string | null;
  overrides_rule_code?: string | null;
  lock_against_override?: boolean;
  skip_for_non_local_patient?: boolean;
  tier_active_state?: TierActiveState;
  overridden_by_rule_code?: string | null;
}

export interface RuleDetail extends Omit<RuleSummary, "id"> {
  id?: number;
  source_wiki_page_id?: number | null;
  source_wiki_version?: number | null;
  latest_wiki_version?: number | null;
  wiki_version_drifted?: boolean;
  ast_payload: AstPayload;
  action_config: RuleActionConfig;
  binding_total?: number;
  binding_counts_by_type?: { item: number; category: number; interface: number };
  exclude_counts_by_type?: { item: number; category: number; interface: number };
  bindings: RuleBindingRow[];
  is_inherited?: boolean;
  org_override?: OrgRuleOverrideItem | null;
}

export interface RuleCategoryNode {
  code: string;
  name: string;
  parent_code?: string | null;
  legacy_id?: string | null;
  direct_count?: number;
  rule_count?: number;
}

export interface CanonicalField {
  code: string;
  name: string;
  data_type: string;
}

export type IndicatorSourceKind = "engine_native" | "contract_dataset" | "context_input";
export type IndicatorConnectionStatus = "native" | "configured" | "unconfigured";
export type ResolverMode = "native" | "request_path" | "contract_agg" | "dataset_col";
export type ResolverAggOp = "latest" | "earliest" | "min" | "max" | "sum" | "count" | "exists" | "duration_min";
export type ResolverFilterOp = "equals" | "not_equals" | "contains" | "regex" | "gt" | "gte" | "lt" | "lte";

export interface ResolverFilter {
  field: string;
  op: ResolverFilterOp;
  value?: string;
}

export interface IndicatorResolver {
  mode: ResolverMode;
  aliases?: string[];
  default_value?: string | null;
  contract_code?: string;
  scope_key?: "visit_no" | "patient_id";
  filters?: ResolverFilter[];
  value_field?: string;
  agg?: ResolverAggOp;
  order_field?: string;
  start_field?: string;
  end_field?: string;
  dataset_code?: string;
  column_name?: string;
  scope?: "encounter" | "item";
}

export interface ContractFieldOption {
  name: string;
  label: string;
  data_type: string;
}

export interface ContractOption {
  contract_code: string;
  name: string;
  fields: ContractFieldOption[];
}

export interface IndicatorItem {
  id: number | null;
  feature_code?: string;
  code: string;
  name: string;
  category: string;
  data_type: "number" | "string" | "date" | "boolean";
  source_kind: IndicatorSourceKind;
  source_label: string;
  resolver?: IndicatorResolver | null;
  dataset_mode?: string | null;
  connection_status?: IndicatorConnectionStatus;
  is_connected?: boolean;
  usage_count: number;
  description?: string;
  is_active: boolean;
  is_custom?: boolean;
}

export interface BuiltinOption {
  builtin_name: string;
  term_name: string;
  family: string;
  description: string;
}

export interface InterfaceOption {
  code: string;
  name: string;
  category: string;
}

export interface ScopeOption {
  code: string;
  name: string;
}

export interface RuleTermItem {
  id: number;
  feature_code: string;
  term_code: string;
  feature_name: string;
  operator_type: string;
  data_type: string;
  pattern_expr: string;
  builtin_name?: string | null;
  std_item: string;
  std_item_desc: string;
  category_code: string;
  limit_mode: string;
  is_agg: boolean;
  is_merge: boolean;
  include_start: boolean;
  include_end: boolean;
  negated: boolean;
  ok_msg: string;
  fail_msg: string;
  legacy_term_id?: string | null;
  is_active: boolean;
  ref_rule_count: number;
}

export interface PublishCheckIssue {
  code: string;
  path: string;
  message: string;
  severity: "error" | "warning" | string;
}

export interface RejectedScopeCandidate {
  binding_id: number;
  score: number;
  reason: string;
}

export interface TraceNode {
  node_type: string;
  result: string;
  term_code?: string;
  term_name?: string;
  field?: string;
  detail?: string;
  skip_reason?: string | null;
  elapsed_us?: number;
  children?: TraceNode[];
  rejected_candidates?: RejectedScopeCandidate[];
}

export interface SandboxOut {
  value: string;
  triggered: boolean;
  short_circuited: boolean;
  needs_review: boolean;
  elapsed_us: number;
  trace?: TraceNode;
}

export interface ReplaySampleCase {
  encounter_id: number;
  visit_no: string;
  dept_name: string;
  primary_diag: string;
  new_value: string;
  new_triggered: boolean;
  needs_review: boolean;
  old_triggered: boolean | null;
  changed: boolean;
  item_count: number;
  skipped_unmatched?: boolean;
  skip_reason?: string | null;
  skip_detail?: string | null;
  interception_reason?: string | null;
  eval_trace?: TraceNode | null;
  resolved_summary?: {
    stay_days?: string | null;
    doctor_name?: string | null;
    emr_doc_count?: number;
    emr_fact_count?: number;
  };
}

export interface ReplayResult {
  total_sampled: number;
  matched_encounters?: number;
  binding_filtered?: boolean;
  scope_skipped_count?: number;
  scope_skipped_breakdown?: Record<string, number>;
  triggered_count: number;
  needs_review_count: number;
  short_circuited_count: number;
  diff_added: number;
  diff_removed: number;
  elapsed_ms: number;
  visit_no_filter?: string | null;
  visit_not_found?: boolean;
  sample_cases: ReplaySampleCase[];
}

export interface PolicyEntry {
  id: number;
  policy_key: string;
  scope_type: string;
  scope_code: string;
  policy_value: Record<string, unknown>;
  description?: string | null;
  updated_at?: string | null;
}

export interface PolicyAuditLog {
  id: number;
  event_type: string;
  event_detail: Record<string, unknown>;
  actor_id?: string | null;
  created_at?: string | null;
}

export const SEVERITY_META: Record<
  RuleSeverity,
  { label: string; short: string; pill: string; color: string; bg: string; doctorBtn: string }
> = {
  block: { label: "拦截阻断", short: "阻断", pill: "pill-red", color: "#dc2626", bg: "#fef2f2", doctorBtn: "返回修改医嘱" },
  self_pay: { label: "转自费", short: "转自费", pill: "pill-amber", color: "#b45309", bg: "#fffbeb", doctorBtn: "签署自费告知书" },
  confirm: { label: "医生确认", short: "确认", pill: "pill-purple", color: "#7c3aed", bg: "#f5f3ff", doctorBtn: "填写理由并确认" },
  warn: { label: "警示提醒", short: "警示", pill: "pill-amber", color: "#d97706", bg: "#fffbeb", doctorBtn: "已知晓并继续" },
  info: { label: "告知提示", short: "告知", pill: "pill-blue", color: "#2563eb", bg: "#eff6ff", doctorBtn: "关闭提示" }
};

export function severityMeta(sev?: string | null) {
  const s = (sev || "warn").toLowerCase();
  if (s === "violation") return SEVERITY_META.block;
  if (s === "warning") return SEVERITY_META.warn;
  return SEVERITY_META[s as RuleSeverity] || SEVERITY_META.warn;
}

export function severityPillClass(sev?: string | null): string {
  const s = (sev || "warn").toLowerCase();
  if (s === "block" || s === "violation") return "pill-red";
  if (s === "confirm") return "pill-purple";
  if (s === "info") return "pill-blue";
  return "pill-amber";
}

export function severityShortLabel(sev?: string | null): string {
  const s = (sev || "warn").toLowerCase();
  if (s === "violation") return "阻断";
  if (s === "warning") return "警示";
  return SEVERITY_META[s as RuleSeverity]?.short || s;
}

export const DEFAULT_VISIT_SCOPES: ScopeOption[] = [
  { code: "10", name: "普通门诊" },
  { code: "12", name: "急诊" },
  { code: "13", name: "门诊特定病种" },
  { code: "20", name: "住院" }
];

export const DEFAULT_PATIENT_SCOPES: ScopeOption[] = [
  { code: "31", name: "职工医保" },
  { code: "51", name: "居民医保" },
  { code: "41", name: "离休/特殊" },
  { code: "61", name: "生育保险" },
  { code: "10", name: "其他/自费" }
];

export const AUDIT_SCENE_OPTIONS: Array<{ code: AuditSceneKey; name: string }> = [
  { code: "pre_order", name: "事前开单" },
  { code: "in_stay", name: "事中在院" },
  { code: "pre_discharge", name: "预出院" },
  { code: "pre_upload", name: "上传前校验" }
];

export const SELF_PAY_POLICY_OPTIONS: Array<{ code: SelfPayPolicy; label: string; desc: string }> = [
  { code: "insur_only", label: "仅医保项目", desc: "跳过自费项目（默认）" },
  { code: "include_self_pay_items", label: "医保患者自费项也查", desc: "适合部分物价规范规则" },
  { code: "all_including_self_pay_patients", label: "含纯自费患者全查", desc: "物价红线规则，忽略人群自费限制" }
];

export const DATE_BASIS_OPTIONS: Array<{ code: EffectiveDateBasis; label: string }> = [
  { code: "eval_time", label: "按审核日期" },
  { code: "charged_at", label: "按计费发生日" },
  { code: "admit_at", label: "按入院日期" }
];

export const UNKNOWN_POLICY_OPTIONS: Array<{
  code: UnknownPolicy | "";
  label: string;
  shortLabel: string;
  desc: string;
}> = [
  { code: "", label: "缺依据：默认联动", shortLabel: "缺依据:默认", desc: "按监管分类与审核阶段自动推导（事前绝不默认阻断）" },
  { code: "manual_review", label: "缺依据：转人工复核", shortLabel: "缺依据:复核", desc: "保留三值安全保护，计入待复核" },
  { code: "warn", label: "缺依据：降级警示", shortLabel: "缺依据:警示", desc: "证据缺失时输出 warn 提醒，不扣款阻断" },
  { code: "block", label: "缺依据：从严阻断", shortLabel: "缺依据:阻断", desc: "高危底线规则，证据缺失时按 block 处理（灰度期进 shadow）" },
  { code: "skip", label: "缺依据：静默跳过", shortLabel: "缺依据:跳过", desc: "低风险告知类规则，证据缺失时跳过不计复核" }
];

export const SKIP_REASON_LABELS: Record<string, string> = {
  scene_excluded: "审核阶段未启用",
  effective_date_out_of_range: "不在生效日期内",
  visit_scope_mismatch: "就诊类型不适用",
  patient_scope_mismatch: "参保人群不适用",
  dept_scope_mismatch: "规则科室不适用",
  self_pay_exempt: "自费免检豁免",
  binding_dept_mismatch: "绑定科室不匹配",
  binding_excluded: "命中例外排除",
  binding_unmatched: "未命中绑定",
  region_pack_inactive: "所属省/市地区规则包未激活",
  overridden_by_higher_tier: "已被更高层级规则覆盖",
  non_local_patient_skipped: "异地参保患者跳过本地待遇规则",
  tier_override_locked: "上级底线锁定，不可被覆写",
  lower_specificity: "匹配特异性低于胜出绑定",
  tiebreak_lost: "同分优先级低于胜出绑定"
};

export function resolveSelfPayPolicy(ac?: RuleActionConfig | null): SelfPayPolicy {
  const sp = ac?.self_pay_policy;
  if (sp === "insur_only" || sp === "include_self_pay_items" || sp === "all_including_self_pay_patients") {
    return sp;
  }
  return ac?.apply_to_self_pay ? "include_self_pay_items" : "insur_only";
}

export function describeRuleScopeCn(
  rule: Pick<RuleDetail, "visit_scopes" | "patient_scopes" | "effective_from" | "effective_to" | "action_config">,
  visitOpts: ScopeOption[] = DEFAULT_VISIT_SCOPES,
  patientOpts: ScopeOption[] = DEFAULT_PATIENT_SCOPES
): string {
  const ac = rule.action_config || {};
  const scenes = Array.isArray(ac.audit_scenes) ? ac.audit_scenes : [];
  const sceneTxt =
    scenes.length > 0
      ? scenes.map((s) => AUDIT_SCENE_OPTIONS.find((x) => x.code === s)?.name || s).join("、")
      : "全部审核阶段";

  const vRaw = (rule.visit_scopes || []).filter(Boolean);
  const visitTxt =
    vRaw.length === 0 || vRaw.includes("*")
      ? "全部就诊类型"
      : vRaw.map((c) => visitOpts.find((x) => x.code === c)?.name || c).join("、");

  const pRaw = (rule.patient_scopes || []).filter(Boolean);
  const patTxt =
    pRaw.length === 0 || pRaw.includes("*")
      ? "全部人群"
      : pRaw.map((c) => patientOpts.find((x) => x.code === c)?.name || c).join("、");

  const sp = resolveSelfPayPolicy(ac);
  const spTxt = SELF_PAY_POLICY_OPTIONS.find((x) => x.code === sp)?.label || sp;

  const deptMode = ac.dept_scope_mode || "all";
  const deptCodes = Array.isArray(ac.dept_scope_codes) ? ac.dept_scope_codes.filter(Boolean) : [];
  const deptBasis =
    ac.dept_match_basis === "order_dept"
      ? "开单科室"
      : ac.dept_match_basis === "either"
        ? "就诊或开单科室"
        : "就诊科室";
  const deptTxt =
    deptMode === "include" && deptCodes.length > 0
      ? `仅限${deptBasis}：${deptCodes.join("、")}`
      : deptMode === "exclude" && deptCodes.length > 0
        ? `全院除${deptBasis}(${deptCodes.join("、")})外`
        : "全院科室通用";

  const basisLbl = DATE_BASIS_OPTIONS.find((x) => x.code === (ac.effective_date_basis || "eval_time"))?.label || "按审核日期";
  const modePrefix = ac.rollout_mode === "shadow" ? "【灰度观察·不拦截】" : "";
  return `${modePrefix}在【${sceneTxt}】对【${visitTxt}】的【${patTxt}】患者（${spTxt}），${deptTxt}，${basisLbl} ${rule.effective_from || "2020-01-01"} ~ ${rule.effective_to || "2099-12-31"} 生效。`;
}

export const DEFAULT_CANONICAL_FIELDS: CanonicalField[] = [
  { code: "DosedDay", name: "单次开药天数", data_type: "number" },
  { code: "FeeAgeY", name: "患者年龄(岁)", data_type: "number" },
  { code: "FeeAgeM", name: "患者月龄(月)", data_type: "number" },
  { code: "Gender", name: "患者性别", data_type: "string" },
  { code: "PatDept", name: "就诊科室编码", data_type: "string" },
  { code: "PatDay", name: "住院天数", data_type: "number" },
  { code: "FetusAmt", name: "胎儿数量", data_type: "number" },
  { code: "CAmount", name: "单次数量", data_type: "number" },
  { code: "TAmount", name: "累计数量", data_type: "number" },
  { code: "Money", name: "单次金额", data_type: "number" },
  { code: "TMoney", name: "累计金额", data_type: "number" },
  { code: "PayPriceLimit", name: "医保限价", data_type: "number" },
  { code: "InsurCode", name: "国家医保编码", data_type: "string" },
  { code: "SelfPayFlag", name: "自费标识(0/1)", data_type: "string" },
  { code: "PersonInsurType", name: "参保人群类别", data_type: "string" }
];

export const DEFAULT_OPS = ["等于", "不等于", "大于", "大于等于", "小于", "小于等于", "相对包含", "绝对包含", "区间", "非空"];

export function makeBlankRule(regionConfig?: {
  rule_tier: RuleTier;
  region_pack?: string | null;
}): RuleDetail {
  const normTier = regionConfig?.rule_tier;
  const normPack =
    normTier === "province" || normTier === "city" ? regionConfig?.region_pack || null : null;
  return {
    rule_code: `RULE_${Date.now().toString().slice(-6)}`,
    rule_name: "新建自定义规则",
    category_code: "",
    rule_track: "deterministic",
    rule_kind: "ast",
    severity: "block",
    status: "draft",
    trigger_on: "true",
    visit_scopes: ["20"],
    patient_scopes: ["31", "51"],
    effective_from: "2020-01-01",
    effective_to: "2099-12-31",
    ...(normTier ? { rule_tier: normTier, region_pack: normPack } : {}),
    ast_payload: {
      trigger_on: "true",
      workflow_guard: true,
      root: {
        node_type: "And",
        children: [
          {
            node_type: "Compare",
            term_name: "单次开药天数大于30天",
            field: "DosedDay",
            operator: "大于",
            value: "30"
          }
        ]
      }
    },
    action_config: {
      memo: "",
      ok_msg: "",
      apply_to_self_pay: false,
      ...(normTier ? { region_config: { rule_tier: normTier, region_pack: normPack } } : {})
    },
    binding_total: 0,
    binding_counts_by_type: { item: 0, category: 0, interface: 0 },
    bindings: []
  };
}

export function describeNode(node?: AstNode | null, fieldLabelMap?: Record<string, string>): string {
  if (!node) return "（空）";
  const prefix = node.negated ? "不" : "";
  if (node.node_type === "Empty") return "（空规则）";
  if (node.node_type === "MissingTerm") return `【断链缺失: ${node.term_name || "未知词条"}】`;
  if (node.node_type === "Not") return `不满足(${describeNode(node.child, fieldLabelMap)})`;
  if (node.node_type === "And" || node.node_type === "Or") {
    const ch = node.children || [];
    if (ch.length === 0) return node.node_type === "And" ? "（空AND组）" : "（空OR组）";
    const sep = node.node_type === "And" ? " 且 " : " 或 ";
    return `(${ch.map((c) => describeNode(c, fieldLabelMap)).join(sep)})`;
  }
  if (node.node_type === "Diagnosis") {
    const scopeTxt = node.diag_scope === "primary" ? "主诊断" : "诊断";
    const exclTxt = node.exclude_pattern ? `且排除「${node.exclude_pattern}」` : "";
    return `${scopeTxt}${node.negated ? "不含" : "匹配"}「${node.pattern || node.term_name || ""}」${exclTxt}`;
  }
  if (node.node_type === "EmrMatch") {
    return `病历${node.negated ? "不含" : "包含"}「${node.term_name || node.pattern || node.fact_code || ""}」`;
  }
  if (node.node_type === "BuiltinOperator") {
    return `${prefix}满足公式「${node.term_name || node.builtin_name || ""}」`;
  }
  if (node.node_type === "Operator") {
    return `${prefix}命中专项「${node.term_name || node.operator_name || "all"}」`;
  }
  const fLabel = (node.field && fieldLabelMap?.[node.field]) || node.field || node.term_name || "指标";
  if (node.node_type === "Range") {
    const l = node.include_start === false ? "(" : "[";
    const r = node.include_end === false ? ")" : "]";
    return `${fLabel}${prefix}在区间 ${l}${node.value ?? ""}${r}`;
  }
  return `${fLabel}${prefix} ${node.operator || "等于"} ${node.value ?? ""}`;
}

export function describeAstInChinese(
  ast: AstPayload | undefined,
  severity: string,
  fieldLabelMap?: Record<string, string>
): string {
  const triggerOn = String(ast?.trigger_on ?? "true").toLowerCase();
  const body = describeNode(ast?.root, fieldLabelMap);
  const sevLabel = severityMeta(severity).label;
  if (triggerOn === "false") {
    return `当患者不满足合规条件 ${body} 时 → 自动触发「${sevLabel}」（病历依据缺失则转事中复核）`;
  }
  return `当患者满足违规条件 ${body} 时 → 自动触发「${sevLabel}」（病历依据缺失则转事中复核）`;
}

export function termToAstNode(term: RuleTermItem): AstNode {
  const base: Partial<AstNode> = {
    term_id: term.legacy_term_id || String(term.id),
    term_code: term.term_code || term.feature_code,
    term_name: term.feature_name,
    field: term.std_item || undefined,
    negated: Boolean(term.negated)
  };
  if (term.operator_type === "诊断") {
    return { node_type: "Diagnosis", pattern: term.pattern_expr || term.feature_name, ...base };
  }
  if (["正则", "全量指征", "评估指征"].includes(term.operator_type)) {
    return {
      node_type: "EmrMatch",
      match_mode: term.operator_type,
      pattern: term.pattern_expr || "",
      fact_code: term.std_item || term.term_code || term.feature_code,
      ...base
    };
  }
  if (term.operator_type === "自定义") {
    return {
      node_type: "BuiltinOperator",
      builtin_name: term.builtin_name || "RatioLimitOperator",
      raw_expr: term.pattern_expr || "",
      ...base
    };
  }
  if (term.operator_type === "区间") {
    return {
      node_type: "Range",
      value: term.pattern_expr || "",
      include_start: term.include_start,
      include_end: term.include_end,
      ...base
    };
  }
  if (term.is_agg || term.is_merge) {
    return {
      node_type: "Aggregate",
      operator: term.operator_type || "等于",
      value: term.pattern_expr || "",
      is_agg: term.is_agg,
      is_merge: term.is_merge,
      ...base
    };
  }
  return {
    node_type: "Compare",
    operator: term.operator_type || "等于",
    value: term.pattern_expr || "",
    ...base
  };
}

const SANDBOX_BASIC_OR_COMPUTED_FIELDS = new Set([
  "FeeAgeY", "PatAgeY", "A14", "FeeAgeM", "PatAgeM", "FeeAgeD",
  "PatDay", "HosDays", "DosedDay", "ADosedDay", "MADosedDay",
  "CAmount", "Amount", "TAmount", "MergeTotalAmt", "MCAmount_1", "AAmount",
  "ItemPrice", "Price", "Money", "CMoney", "TMoney",
  "PatSex", "Gender", "Sex", "SelfPayFlag", "CSPattern", "CSType",
  "PersonInsurType", "EqualFeeName", "FNCode",
  "ItemCheck49", "ExclusiveItem", "ItemCheck17", "ItemCheck19", "PartAmt",
  "是否主收费项目", "OutAmount", "A100_1", "CX01Amt", "NoteCheckAmt", "ItemCheck13"
]);

export function extractAstExtraFields(ast: AstPayload | undefined): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const add = (raw?: string | null) => {
    const f = String(raw || "").trim();
    if (!f || seen.has(f) || SANDBOX_BASIC_OR_COMPUTED_FIELDS.has(f)) return;
    seen.add(f);
    found.push(f);
  };
  const walk = (node?: AstNode | null) => {
    if (!node) return;
    const nt = node.node_type;
    if (nt === "Compare" || nt === "Aggregate" || nt === "Range") {
      add(node.field);
    } else if (nt === "EmrMatch") {
      const f = String(node.field || "").trim();
      if (f && ["PatDept", "ItemDept", "Doctor", "OrgGrade", "OrgType", "OrgName"].includes(f)) {
        add(f);
      }
    } else if (nt === "BuiltinOperator") {
      const t = String(node.term_name || "").trim();
      const b = String(node.builtin_name || "").trim();
      if (t.includes("胎儿")) add("FetusAmt");
      else if (t === "总费用") {
        add("D01");
        add("D09");
      } else if (t === "物价-住院周期金额封顶" || t === "物价-项目收费封顶") {
        add("TMoneyMax");
      } else if (t === "输血一袋做一次不规则抗体筛查") {
        add("PCAmount");
      } else if (t === "加收时有主项目" || b === "AddOnMainItemCheck") {
        add("MA01");
      } else if (t === "医保项目贯标" || b === "InsurCodePresentCheck") {
        add("InsurCode");
      } else if (t === "一般细菌培养阳性") {
        add("A000");
      } else if (t === "丙肝病毒载量小于100UI") {
        add("HCV_Amt");
      } else if (t === "前置收费项目核查" || b === "PreChargeItemCheck") {
        add("ItemCheck01");
      }
    }
    if (node.child) walk(node.child);
    for (const ch of node.children || []) walk(ch);
  };
  walk(ast?.root);
  return found;
}

export function formatTraceDetailCn(
  tr: TraceNode | undefined,
  fieldLabelMap?: Record<string, string>
): string {
  if (!tr) return "";
  const raw = String(tr.detail || "").replace("|semantic_fallback_eligible", "").trim();
  if (!raw) return "";
  const field = String(tr.field || "").trim();
  const fieldLabel = field ? fieldLabelMap?.[field] || field : "";

  if (raw === "unresolved term") {
    return "存在未解析的断链词条，请先替换或删除";
  }
  if (raw === "unsupported node_type") {
    return `暂不支持的节点类型（${tr.node_type}）`;
  }
  if (raw === "no emr_facts or emr_texts available") {
    return "病程记录文本为空，无法核验病历指征";
  }
  if (raw === "no diagnosis info in context") {
    return "未填写患者诊断信息";
  }
  if (raw === "empty emr pattern" || raw === "empty diagnosis pattern") {
    return "规则匹配关键词为空";
  }
  const mNoBucket = raw.match(/^no_docs_for_bucket=([^\s|]+)/);
  if (mNoBucket) {
    return `缺少对应病历文书类型（${mNoBucket[1]}）`;
  }
  const mNoDate = raw.match(/^no_docs_for_date=([^\s|]+)/);
  if (mNoDate) {
    return `收费当日（${mNoDate[1]}）缺少病历记录`;
  }
  if (raw.startsWith("actual=None")) {
    const targetEmpty = /(?:\s+None|\s+''|\s+""|\s+'系统生成'|\s+"系统生成")\s*$/.test(raw);
    if (targetEmpty) {
      return `目标阈值为空或为「系统生成」${fieldLabel ? `（指标：${fieldLabel}）` : ""}`;
    }
    return `缺少指标「${fieldLabel || field || "未知字段"}${fieldLabel && field && fieldLabel !== field ? `(${field})` : ""}」的值，请在右侧沙箱补充`;
  }
  if (raw.startsWith("actual=")) {
    return `实际值 ${raw.slice("actual=".length)}`;
  }
  if (/^matched=False/.test(raw)) {
    const mPat = raw.match(/pattern='([^']*)'/);
    const mCnt = raw.match(/across\s+(\d+)\s+diagnosis/);
    return `未命中诊断${mPat ? `【${mPat[1]}】` : ""}${mCnt ? `（共核验 ${mCnt[1]} 条）` : ""}`;
  }
  if (/^regex matched=False/.test(raw)) {
    const mPat = raw.match(/pattern='([^']*)'/);
    const mCnt = raw.match(/across\s+(\d+)\s+EMR/);
    return `病历未检出${mPat ? `【${mPat[1]}】` : "所需描述"}${mCnt ? `（共核验 ${mCnt[1]} 份）` : ""}`;
  }
  if (/^negated_in_emr_text/.test(raw)) {
    const mPat = raw.match(/pattern='([^']*)'/);
    return `病历中对${mPat ? `【${mPat[1]}】` : "关键词"}为否定描述`;
  }
  return raw;
}

export function collectUnknownTraceReasons(
  tr: TraceNode | undefined,
  fieldLabelMap?: Record<string, string>
): Array<{ label: string; reason: string; field?: string }> {
  const out: Array<{ label: string; reason: string; field?: string }> = [];
  const seen = new Set<string>();
  const walk = (node?: TraceNode) => {
    if (!node) return;
    const kids = node.children || [];
    if (kids.length > 0) {
      for (const ch of kids) walk(ch);
      return;
    }
    if (node.result !== "UNKNOWN") return;
    const label = node.term_name || (node.field ? fieldLabelMap?.[node.field] || node.field : "") || node.node_type;
    const reason = formatTraceDetailCn(node, fieldLabelMap) || "缺少判定所需依据";
    const key = `${label}::${reason}`;
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ label, reason, field: node.field });
    }
  };
  walk(tr);
  return out;
}
