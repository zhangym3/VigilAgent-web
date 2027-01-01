export type FedChannel = "stable" | "canary";
export type FedInstallPolicy = "auto_ready_activate" | "shadow_then_promote" | "manual_approval";
export type FedNodeStatus = "pending" | "active" | "suspended" | "revoked";
export type FedPeriodType = "daily" | "weekly" | "monthly";
export type FedManagementMode = "self_managed" | "delegated";

export interface SpokeReadinessSummary {
  datasource_count?: number;
  enabled_datasource_count?: number;
  dataset_count?: number;
  local_bound_dataset_count?: number;
  indicator_count?: number;
  pending_review_indicators?: number;
  verified_rule_count?: number;
  disabled_by_hub_count?: number;
  hard_lock_ok?: boolean;
  management_mode?: FedManagementMode;
  effective_mode?: FedManagementMode;
  delegated_refused?: boolean;
  capabilities?: string[];
}

export interface SpokeReadonlyHealth {
  enrolled: boolean;
  node_code: string;
  app_version: string;
  management_mode: FedManagementMode;
  effective_mode: FedManagementMode;
  delegated_refused: boolean;
  allow_delegated_manage: boolean;
  force_self_managed: boolean;
  active_release_tag: string;
  capabilities: string[];
  readiness_summary: SpokeReadinessSummary;
}

export interface FedRuleDispatchDelivery {
  node_code: string;
  status: string;
  activated_count: number;
  skipped_count: number;
  gap_summary?: {
    action?: string;
    disabled_count?: number;
    revoked_count?: number;
    revoked_rule_codes?: string[];
    revoked_before_pull?: boolean;
    revoked_by_dispatch?: string;
    revoked_by_dispatches?: string[];
    source_dispatch_code?: string;
    protected_local_count?: number;
    skipped_older_version?: Array<{
      rule_code: string;
      incoming_version: string;
      local_version: string;
    }>;
  };
  error_message?: string | null;
  reported_at?: string | null;
}

export type FedDatasetScope = "referenced" | "referenced_plus_extra" | "all";
export type FedDatasetSqlMode = "skeleton" | "with_sql_template";

export interface FedRuleDispatchCompanionOptions {
  include_bindings: boolean;
  include_features: boolean;
  include_item_groups: boolean;
  include_datasets: boolean;
  dataset_scope: FedDatasetScope;
  extra_dataset_codes: string[];
  dataset_sql_mode: FedDatasetSqlMode;
  include_contracts_and_macros: boolean;
  include_contract_maps: boolean;
  include_emr_pipelines: boolean;
  include_rule_policies: boolean;
  include_chronic_and_exclude: boolean;
}

export interface FedDispatchDatasetSummary {
  dataset_code: string;
  dataset_name: string;
  has_raw_sql: boolean;
  contract_code: string;
  is_enabled?: boolean;
}

export interface FedRuleDispatchPreviewResponse {
  rule_count: number;
  unverified_rule_codes: string[];
  auto_bindings_count: number;
  auto_features: Array<{
    feature_code: string;
    feature_name: string;
    dataset_code: string;
    has_raw_sql: boolean;
  }>;
  auto_item_groups: Array<{
    group_key: string;
    group_name: string;
    group_type: string;
    member_count: number;
  }>;
  auto_datasets: FedDispatchDatasetSummary[];
  auto_contract_codes: string[];
  available_datasets: FedDispatchDatasetSummary[];
  counts: Record<string, number>;
}

export interface FedRuleDispatchItem {
  id: number;
  dispatch_code: string;
  action: "upsert" | "disable" | string;
  rule_items: Array<{
    rule_code: string;
    rule_name: string;
    rule_version: string;
    action: string;
  }>;
  target_node_codes: string[];
  note: string;
  package_sha256?: string | null;
  package_size_bytes: number;
  release_signature?: string | null;
  created_by?: string | null;
  dispatched_at?: string | null;
  deliveries: FedRuleDispatchDelivery[];
  dependency_counts?: Record<string, number>;
  companion_counts?: Record<string, number>;
  dataset_sql_mode?: string;
  source_dispatch_code?: string;
  revoked_nodes?: string[];
  revoked_rule_codes_by_node?: Record<string, string[]>;
  companion_options?: FedRuleDispatchCompanionOptions;
  warnings?: string[];
  dispatch_kind?: string;
  payload_format?: string;
  delivery_mode?: string;
  parent_dispatch_code?: string | null;
  min_app_version?: string;
  asset_manifest?: FedAssetManifest;
}

export type FedAssetDomain = "rules" | "data" | "knowledge" | "policy" | "governance";
export type FedDeliveryMode = "online_wake" | "online_pull" | "offline_vpkg";

export interface FedManifestExplicitItem {
  id: string;
  domain: FedAssetDomain | string;
  asset_type: string;
  code: string;
  name: string;
  version: string;
  action?: string;
}

export interface FedAssetManifest {
  domains?: string[];
  explicit_items?: FedManifestExplicitItem[];
  counts?: Record<string, number>;
  is_canary?: boolean;
  install_policy?: string;
  dataset_sql_mode?: string;
  expanded_at?: string;
}

export interface FedWorkbenchCatalogItem {
  id: string;
  domain: FedAssetDomain;
  asset_type: string;
  sub_type_label: string;
  code: string;
  name: string;
  version: string;
  channel: "json" | "vpkg";
  estimated_size_bytes: number;
  min_app_version: string;
  flags: string[];
  meta: Record<string, unknown>;
}

export interface FedWorkbenchSubTypeCount {
  asset_type: string;
  label: string;
  count: number;
}

export interface FedWorkbenchCatalogResponse {
  total: number;
  domain_total?: number;
  page?: number;
  page_size?: number;
  total_pages?: number;
  domain_counts: Record<string, number>;
  sub_type_counts?: FedWorkbenchSubTypeCount[];
  filter_options?: {
    region_packs: string[];
    categories: string[];
  };
  items: FedWorkbenchCatalogItem[];
}

export interface FedWorkbenchRulePackSample {
  id: string;
  code: string;
  name: string;
  version: string;
  severity: string;
}

export interface FedWorkbenchRulePackItem {
  pack_key: string;
  pack_code: string;
  pack_name: string;
  tier: "national" | "province" | "city" | "hospital" | "category" | string;
  parent_pack_code?: string | null;
  parent_pack_name?: string | null;
  child_pack_codes: string[];
  admdvs?: string;
  description: string;
  is_active: boolean;
  rule_count: number;
  block_count: number;
  warn_count: number;
  info_count: number;
  hard_lock_count: number;
  estimated_size_bytes: number;
  asset_ids: string[];
  sample_rules: FedWorkbenchRulePackSample[];
}

export interface FedWorkbenchRuleBrief {
  id: string;
  code: string;
  name: string;
  version: string;
  severity: string;
  rule_tier: string;
  region_pack: string;
  category_code: string;
  flags: string[];
}

export interface FedWorkbenchRulePacksResponse {
  total_rules: number;
  all_rule_asset_ids: string[];
  rules_brief: FedWorkbenchRuleBrief[];
  region_packs: FedWorkbenchRulePackItem[];
  category_packs: FedWorkbenchRulePackItem[];
}

export interface FedWorkbenchOptions {
  dataset_sql_mode: FedDatasetSqlMode;
  block_raw_sql: boolean;
  protect_local: boolean;
  include_closure_bindings: boolean;
  include_closure_features: boolean;
  include_closure_groups: boolean;
  include_closure_datasets: boolean;
  include_closure_datasources: boolean;
  include_closure_contracts: boolean;
  include_wiki_citations: boolean;
}

export interface FedWorkbenchPreviewResponse {
  total_selected: number;
  domain_counts: Record<string, number>;
  min_app_version: string;
  recommended_channel: "json" | "vpkg";
  estimated_size_bytes: number;
  security_ok: boolean;
  security_note: string;
  raw_sql_items: Array<{ id: string; name: string }>;
  dataset_sql_mode: string;
  delegated_missing_dataset_warning: boolean;
  version_warnings: Array<{
    node_code: string;
    node_name: string;
    current_version: string;
    required_version: string;
    reason: string;
  }>;
  closure: {
    bindings_count: number;
    features: Array<{
      feature_code: string;
      feature_name: string;
      field_code?: string;
      dataset_code?: string;
      has_raw_sql: boolean;
    }>;
    item_groups: Array<{
      group_key: string;
      group_name: string;
      group_type?: string;
      member_count?: number;
    }>;
    datasets: Array<{
      dataset_code: string;
      dataset_name: string;
      contract_code?: string;
      has_raw_sql: boolean;
    }>;
    datasources?: Array<{
      ds_code: string;
      ds_name: string;
      db_type: string;
      timeout_sec?: number;
      dataset_count?: number;
      skeleton_only?: boolean;
    }>;
    contract_specs?: Array<{
      scope_code: string;
      description: string;
    }>;
    contract_codes?: string[];
  };
}

export interface FedFleetAssetItem {
  node_code: string;
  node_name: string;
  asset_id: string;
  domain: FedAssetDomain | string;
  asset_type: string;
  code: string;
  name: string;
  spoke_version: string;
  hub_version: string;
  sync_state: "synced" | "drift" | "pending_pull" | "pending_bind" | "disabled" | "tamper" | string;
  state_note: string;
  dispatch_code: string;
  reported_at?: string | null;
}

export interface FedFleetAssetResponse {
  total: number;
  attention_count: number;
  items: FedFleetAssetItem[];
}

export interface FedDispatchBlueprintItem {
  blueprint_code: string;
  title: string;
  description: string;
  action: "upsert" | "disable" | "revoke" | string;
  dataset_sql_mode: FedDatasetSqlMode;
  asset_ids: string[];
  asset_prefixes?: string[];
  builtin: boolean;
  updated_by?: string;
  updated_at?: string | null;
}

export interface FedActiveDispatchedRuleItem {
  node_code: string;
  node_name: string;
  management_mode: FedManagementMode | string;
  rule_code: string;
  rule_name: string;
  rule_version: string;
  dispatch_code: string;
  delivery_status: string;
  effective_state: "active" | "disabled" | "revoking_pending" | string;
  pending_revoke_dispatch?: string | null;
  dispatched_at?: string | null;
  reported_at?: string | null;
}

export interface FedAuditLogItem {
  id: number;
  event_type: string;
  actor_id?: string | null;
  actor_name?: string | null;
  event_detail: Record<string, unknown>;
  created_at?: string | null;
}

export type FedBatchOpAction = "recheck_readiness" | "sync_now" | "apply_vendor_template";

export interface FedVendorContractEntry {
  contract_code: string;
  source_table: string;
  table_alias?: string;
  joins?: Array<Record<string, unknown>>;
  columns: Record<string, string>;
  base_filters?: Array<Record<string, unknown>>;
  key_types?: Record<string, string>;
  metadata_mappings?: Array<Record<string, unknown>>;
  esb_config?: Record<string, unknown>;
  sync_purpose?: string;
  covered_catalog_types?: string[];
  is_enabled?: boolean;
}

export interface FedVendorDatasetEntry {
  dataset_code: string;
  dataset_name: string;
  sql_template: string;
  effective_from?: string;
  is_enabled?: boolean;
  local_bound?: boolean;
  domain?: string;
  intake_mode?: string;
  desc?: string;
}

export interface FedVendorTemplateItem {
  template_code: string;
  template_name: string;
  vendor_name: string;
  db_type: string;
  description: string;
  source_node_code: string;
  contract_count: number;
  contract_codes: string[];
  contracts: FedVendorContractEntry[];
  dataset_count?: number;
  dataset_codes?: string[];
  datasets?: FedVendorDatasetEntry[];
  updated_by?: string;
  updated_at?: string | null;
}

export interface FedBatchOpNodeResult {
  node_code: string;
  node_name?: string;
  ok: boolean;
  skipped: boolean;
  code?: string;
  status_code?: number;
  error?: string;
  bound_ds_code?: string;
  applied_contracts?: string[];
  failed_contracts?: Array<{ contract_code: string; error: string }>;
  applied_datasets?: string[];
  failed_datasets?: Array<{ dataset_code: string; error: string }>;
  recheck_activated_count?: number;
  activated_count?: number;
  remaining_pending_count?: number;
  synced?: boolean;
  detail?: string;
}

export interface FedBatchOpResponse {
  action: FedBatchOpAction;
  template_code?: string | null;
  total: number;
  succeeded: number;
  failed: number;
  skipped: number;
  results: FedBatchOpNodeResult[];
}

export interface FedNodeItem {
  id: number;
  node_code: string;
  node_name: string;
  org_level: string;
  channel: FedChannel;
  install_policy: FedInstallPolicy;
  telemetry_enabled: boolean;
  service_scheme?: "http" | "https" | null;
  service_host?: string | null;
  service_port?: number | null;
  service_url?: string | null;
  management_mode?: FedManagementMode;
  visible_modules?: string[] | null;
  effective_visible_modules?: string[] | null;
  delegated_write_scopes?: string[];
  readiness_summary?: SpokeReadinessSummary;
  capabilities?: string[];
  tags: string[];
  status: FedNodeStatus;
  has_secret: boolean;
  has_pending_enroll_token: boolean;
  enroll_token_expires_at?: string | null;
  app_version?: string | null;
  active_release_tag?: string | null;
  hard_lock_ok: boolean;
  hard_lock_fingerprint?: string | null;
  last_heartbeat_at?: string | null;
  last_sync_status?: string | null;
  last_error?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
  enrollment_token?: string;
}

export interface FedReleaseItem {
  id: number;
  release_tag: string;
  channel: FedChannel;
  status: "published" | "revoked" | string;
  install_policy_override?: FedInstallPolicy | null;
  target_selector?: Record<string, unknown>;
  exchange_job_code?: string | null;
  package_sha256?: string | null;
  package_size_bytes: number;
  release_signature?: string | null;
  hard_lock_manifest_hash?: string;
  deprecated_rule_codes: string[];
  rollback_target_tag?: string | null;
  min_app_version: string;
  attach_options?: Record<string, unknown>;
  release_notes: string;
  created_by?: string | null;
  published_at?: string | null;
}

export interface FedSyncLogItem {
  id: number;
  node_code: string;
  release_tag: string;
  delivery_mode: string;
  status: string;
  effective_install_policy?: string | null;
  activated_count: number;
  shadow_count: number;
  draft_count: number;
  skipped_count: number;
  gap_summary?: Record<string, unknown>;
  error_message?: string | null;
  reported_at?: string | null;
}

export interface FedComplianceSummary {
  total_nodes: number;
  active_nodes: number;
  tampered_nodes: number;
  latest_release_tag?: string | null;
  nodes_on_latest?: number;
  coverage_pct?: string;
  alert_events?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface TelemetryAuditSummary {
  total_runs: number;
  block_count: number;
  warn_count: number;
  pass_count: number;
  violation_amount_yuan: string;
  deduct_amount_yuan: string;
}

export interface TelemetryRuleHit {
  rule_code: string;
  hit_count: number;
  block_count: number;
  warn_count: number;
  appeal_overturn_count: number;
  overturn_rate_pct: string;
  reporting_nodes?: number;
}

export interface TelemetryReadinessGaps {
  data_pending_count: number;
  unmapped_code_count: number;
  shadow_rule_count: number;
}

export interface TelemetryDrgSummary {
  evaluated_count: number;
  overrun_count: number;
  total_standard_fee_yuan: string;
  total_actual_fee_yuan: string;
  total_profit_loss_yuan: string;
}

export interface TelemetryRollupPayload {
  period_type: FedPeriodType;
  period_key: string;
  active_release_tag?: string | null;
  hard_lock_ok: boolean;
  audit_summary: TelemetryAuditSummary;
  rule_top_hits: TelemetryRuleHit[];
  readiness_gaps: TelemetryReadinessGaps;
  drg_summary: TelemetryDrgSummary;
}

export interface FedDashboardNodeRollup {
  node_code: string;
  node_name: string;
  org_level: string;
  channel: string;
  telemetry_enabled: boolean;
  period_key: string;
  active_release_tag?: string | null;
  hard_lock_ok: boolean;
  audit_summary: TelemetryAuditSummary;
  readiness_gaps: TelemetryReadinessGaps;
  drg_summary: TelemetryDrgSummary;
  received_at?: string | null;
}

export interface FedDashboardResponse {
  privacy_mode: string;
  period_type: FedPeriodType;
  selected_period_key: string;
  available_periods: string[];
  reporting_node_count: number;
  compliance: FedComplianceSummary;
  audit_totals: TelemetryAuditSummary;
  drg_totals: TelemetryDrgSummary;
  readiness_gap_totals: TelemetryReadinessGaps;
  top_rules: TelemetryRuleHit[];
  high_overturn_rules: TelemetryRuleHit[];
  node_rollups: FedDashboardNodeRollup[];
}

export interface SpokeStagedMeta {
  job_code?: string;
  install_policy?: string;
  staged_at_ms?: number;
  [key: string]: unknown;
}

export interface SpokeHistoryMeta {
  job_code?: string;
  previous_release_tag?: string;
  shadow_codes?: string[];
  downgraded_codes?: string[];
  installed_at_ms?: number;
  [key: string]: unknown;
}

export interface SpokeConfigView {
  hub_url: string;
  node_code: string;
  org_level: string;
  hub_signing_public_key?: string;
  telemetry_opt_in: boolean;
  hub_telemetry_enabled?: boolean;
  last_telemetry_push?: {
    period_type: string;
    period_key: string;
    pushed_at_ms: number;
  } | null;
  sync_interval_sec: number;
  active_release_tag: string;
  last_effective_install_policy: string;
  pinned_excluded_releases: string[];
  staged_releases: Record<string, SpokeStagedMeta>;
  release_history: Record<string, SpokeHistoryMeta>;
  ack_history: Record<string, Record<string, unknown>>;
  has_node_secret: boolean;
  enrolled: boolean;
}

export interface SpokeOverrideItem {
  id?: number;
  rule_id: number;
  rule_code?: string;
  rule_name?: string;
  lock_mode?: string;
  override_enabled?: boolean | null;
  override_severity?: string | null;
  override_dept_blacklist?: string[];
  override_params?: Record<string, unknown>;
  reason?: string;
  needs_review?: boolean;
  updated_at?: string | null;
}

export interface SpokeHardLockAudit {
  ok: boolean;
  hard_lock_count: number;
  hard_lock_fingerprint: string;
  tampered_rule_codes: string[];
  missing_rule_codes?: string[];
  [key: string]: unknown;
}

export interface FedNodeProbeResult {
  node_code: string;
  service_url: string;
  reachable: boolean;
  status_code?: number | null;
  latency_ms: number;
  remote_role?: string | null;
  remote_app_version?: string | null;
  role_matched: boolean;
  error?: string | null;
}

export interface FedNodeWakeResult {
  node_code: string;
  service_url: string;
  triggered: boolean;
  status_code?: number | null;
  spoke_response?: Record<string, unknown> | null;
  error?: string | null;
}

export interface HubFoundationAudit {
  portable_ok: boolean;
  summary: {
    verified_rules: number;
    portable_contract_datasets: number;
    portable_local_vigil_datasets: number;
    non_portable_raw_sql_datasets: number;
    blocking_raw_sql_datasets: number;
    indicators: number;
    rule_terms: number;
    item_groups: number;
    esb_custom_field_specs: number;
    local_dicts: number;
    required_contracts: number;
  };
  required_contracts: string[];
  required_emr_buckets: string[];
  required_dept_attrs: string[];
  esb_custom_fields: string[];
  portable_datasets: Array<{
    dataset_code: string;
    dataset_name: string;
    kind: "contract" | "local_vigil";
    contract_code: string;
    referenced_rule_count: number;
  }>;
  non_portable_raw_sql_datasets: Array<{
    dataset_code: string;
    dataset_name: string;
    ds_code: string;
    referenced_by_indicators: string[];
    referenced_by_rules: string[];
    blocking: boolean;
  }>;
}

export interface SpokeFoundationReadiness {
  summary: {
    hub_managed_rules: number;
    total_datasets: number;
    ready_datasets: number;
    pending_datasets: number;
    required_contracts: number;
    missing_contracts: number;
    has_local_dept_attr_dict: boolean;
    pending_rules_count: number;
    now_ready_to_activate_count: number;
  };
  contracts: Array<{
    contract_code: string;
    configured: boolean;
    blocked_rule_codes: string[];
  }>;
  missing_contracts: string[];
  missing_emr_buckets: string[];
  missing_dept_attrs: string[];
  datasets: Array<{
    dataset_code: string;
    dataset_name: string;
    ds_code: string;
    contract_code: string | null;
    binding_status:
      | "ready_local_vigil"
      | "ready_local_bound"
      | "ready_contract_mapped"
      | "pending_contract_map"
      | "pending_local_binding";
    upgrade_protected: boolean;
    dependent_rule_codes: string[];
  }>;
  pending_rules: Array<{
    rule_id: number;
    rule_code: string;
    rule_name: string;
    can_activate_now: boolean;
    missing_reasons: string[];
  }>;
  now_ready_rule_codes: string[];
  still_blocked_rule_codes: string[];
}

export interface SpokeRecheckResult {
  activated_count: number;
  activated_rule_codes: string[];
  remaining_pending_count: number;
  readiness: SpokeFoundationReadiness;
}

export const INSTALL_POLICY_LABELS: Record<string, string> = {
  auto_ready_activate: "自动激活就绪规则",
  shadow_then_promote: "先影子运行再转正",
  manual_approval: "人工审批后生效"
};

export const ORG_LEVEL_LABELS: Record<string, string> = {
  grade_3a: "三级甲等",
  grade_3b: "三级乙等",
  grade_2a: "二级甲等",
  grade_2b: "二级乙等",
  primary_care: "基层卫生院"
};

export const NODE_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  active: { label: "在线已激活", bg: "#ECFDF5", color: "#047857" },
  pending: { label: "待入网", bg: "#FFFBEB", color: "#B45309" },
  suspended: { label: "已暂停", bg: "#F1F5F9", color: "#475569" },
  revoked: { label: "已吊销", bg: "#FEF2F2", color: "#B91C1C" }
};

export type FedDeployProfile = "full" | "lite";
export type FedSeedProfile = "auto" | "empty" | "catalog_only" | "full";
export type FedLifecycleAction = "status" | "start" | "stop" | "restart" | "logs";
export type FedMiddlewareMode = "managed" | "external" | "disabled";
export type FedDeployTaskStatus = "queued" | "running" | "succeeded" | "failed" | "rolled_back";
export type FedDeployStepStatus = "pending" | "running" | "done" | "skipped" | "failed" | "rolled_back";

export interface FedContainerStatus {
  service: string;
  name: string;
  state: string;
  status: string;
}

export interface FedDeployTaskStepMetrics {
  transport_mode?: string;
  transferred_bytes?: number;
  total_bytes?: number;
  speed_kbps?: number;
  loaded_images_count?: number;
  containers?: FedContainerStatus[];
}

export interface FedDeployTaskStep {
  step_index: number;
  step_key: string;
  stage: string;
  title: string;
  status: FedDeployStepStatus;
  progress_pct: number;
  duration_sec: number;
  summary: string;
  sub_metrics?: FedDeployTaskStepMetrics;
}

export interface FedDeployTaskLogLine {
  seq: number;
  ts: string;
  step_key: string;
  level: string;
  text: string;
}

export interface FedDeployTask {
  task_id: string;
  node_code: string;
  task_type: string;
  status: FedDeployTaskStatus;
  overall_progress_pct: number;
  current_step_index: number;
  total_steps: number;
  actor_id?: string;
  started_at?: string | null;
  updated_at?: string | null;
  finished_at?: string | null;
  elapsed_sec: number;
  error_code?: string | null;
  error_message?: string | null;
  result?: Record<string, unknown> | null;
  steps: FedDeployTaskStep[];
  log_lines: FedDeployTaskLogLine[];
  next_seq: number;
}

export interface FedActiveTaskSummary {
  task_id: string;
  node_code: string;
  task_type: string;
  status: FedDeployTaskStatus;
  overall_progress_pct: number;
  current_step_index: number;
  total_steps: number;
  current_step_title?: string;
  updated_at?: string | null;
  elapsed_sec: number;
}

export interface FedNodeDeployConfig {
  node_code: string;
  ssh_host: string;
  ssh_port: number;
  ssh_username: string;
  has_ssh_password: boolean;
  has_ssh_private_key: boolean;
  has_sudo_password?: boolean;
  deploy_dir: string;
  data_root_dir?: string;
  docker_data_root?: string;
  api_port: number;
  web_port: number;
  hub_public_url: string;
  target_app_version?: string;
  deploy_profile: FedDeployProfile;
  seed_profile?: FedSeedProfile;
  effective_seed_profile?: "empty" | "catalog_only" | "full";
  auto_install_docker: boolean;
  offline_only?: boolean;
  auto_open_firewall: boolean;
  pg_mode?: "managed" | "external";
  has_external_pg_dsn?: boolean;
  redis_mode?: "managed" | "external";
  has_external_redis_cache_url?: boolean;
  has_external_redis_queue_url?: boolean;
  minio_mode?: FedMiddlewareMode;
  external_minio_endpoint?: string;
  external_minio_access_key?: string;
  has_external_minio_secret_key?: boolean;
  external_minio_bucket?: string;
  external_minio_use_ssl?: boolean;
  milvus_mode?: FedMiddlewareMode;
  external_milvus_uri?: string;
  external_milvus_db?: string;
  has_external_milvus_token?: boolean;
  enable_minio: boolean;
  enable_milvus: boolean;
  enable_ai_worker: boolean;
  allow_delegated_manage: boolean;
  api_image: string;
  web_image: string;
  pg_image: string;
  redis_image: string;
  minio_image: string;
  mc_image: string;
  etcd_image: string;
  milvus_image: string;
  offline_tar_path: string;
  offline_docker_tgz_path: string;
  bundle_download_base_url?: string;
  bootstrap_admin_username?: string;
  current_software_version?: string;
  previous_software_version?: string;
  last_deploy_status: string;
  last_deploy_at?: string | null;
  last_deploy_log: string;
  last_runtime_status?: {
    checked_at?: string;
    action?: string;
    containers?: FedContainerStatus[];
  } | null;
}

export interface FedSshTestResult {
  ok: boolean;
  ssh_host: string;
  ssh_port: number;
  os_info: string;
  arch?: string;
  kernel?: string;
  selinux?: string;
  is_root?: boolean;
  docker_version: string;
  compose_cmd: string;
  disk_summary: string;
  preflight_warnings?: string[];
  error?: string | null;
}

export interface FedRemoteDeployResult {
  ok?: boolean;
  task_id?: string;
  node_code: string;
  status: string;
  enrolled_triggered?: boolean;
  deployed_at?: string;
  log?: string;
  task?: FedDeployTask;
}

export interface FedLifecycleResult {
  ok: boolean;
  node_code: string;
  action: FedLifecycleAction;
  containers: FedContainerStatus[];
  output: string;
  error?: string | null;
}

export type FedSoftwareReleaseStatus = "published" | "deprecated" | "yanked";

export interface FedSoftwareReleaseItem {
  version: string;
  api_image: string;
  web_image: string;
  arch: "x86_64" | "aarch64" | "multi" | string;
  status: FedSoftwareReleaseStatus;
  release_bundle_dir?: string;
  docker_runtime_path?: string;
  offline_app_tar_path?: string;
  bundle_download_url?: string;
  package_sha256?: string;
  requires_db_migration: boolean;
  rollback_safe: boolean;
  min_from_version?: string;
  release_notes?: string;
  published_by?: string;
  published_at?: string;
  deployed_node_count?: number;
}

export interface FedSoftwareReleaseListResponse {
  latest_version?: string | null;
  total: number;
  items: FedSoftwareReleaseItem[];
}

export interface FedBatchSoftwareUpgradeResponse {
  target_version: string;
  max_concurrency: number;
  total: number;
  tasks: Array<{ node_code: string; task_id: string; status: string }>;
}
