import { ApiError, apiDownload, apiFetch, getAccessToken, getActiveOrgId, getHostContext, resolveDelegatedApiPath } from "../lib/api";

export type SingleRulePreset = "rule_only" | "rule_with_deps" | "rule_full_closure";
export type ExchangePreset = "rule_only" | "standard_delivery" | "full_portable_pack" | "same_org_migration";
export type CatalogRefMode = "referenced_only" | "full";
export type PackPolicyMergeMode = "skip_existing" | "merge_into_pack_layer" | "overwrite";
export type DistributionMode = "same_org" | "cross_org";
export type ExportFormat = "auto" | "vrule_json" | "vpkg";
export type ImportMode = "upsert" | "clone_as_new" | "skip_if_exists";
export type PublishPolicy = "force_draft" | "keep_status" | "ready_only_keep_status" | "ready_shadow_rollout";
export type ConflictResolution = "skip_modified" | "force_overwrite";
export type WikiExportFormat = "vpkg" | "wiki_md";
export type WikiStatusFilter = "all" | "verified_only";
export type WikiConflictPolicy = "upsert" | "skip_existing";
export type BundleType = "full_suite" | "rule_bundle" | "catalog_bundle";
export type BundleConflictPolicy = "skip_existing" | "upsert_merge" | "replace_scoped";

export const EXCHANGE_WARNING_LABELS: Record<string, string> = {
  ITEM_MAPPING_SKIPPED_CROSS_ORG: "跨院分发已自动跳过院内对码台账（L0_item_mapping），请在「贯标与目录中心」独立维护对码。",
  RAW_UUID_IN_BINDINGS_OR_GROUPS: "检测到未归一化的裸 UUID 编码，正式发版建议先完成标准码映射。"
};

export function mapExchangeWarningCodes(codes: string[]): string[] {
  return codes.map((c) => EXCHANGE_WARNING_LABELS[c] || c);
}

export interface ExchangeAttachOptions {
  include_bindings: boolean;
  include_terms: boolean;
  include_indicators: boolean;
  include_item_groups: boolean;
  include_contract_datasets: boolean;
  include_raw_his_datasets: boolean;
  include_pack_policies: boolean;
  include_local_dicts: boolean;
  include_esb_custom_field_specs: boolean;
  include_catalog_refs: boolean;
  include_drg_dip_pack: boolean;
  include_approval_policies: boolean;
  include_wiki: boolean;
  policy_keys_filter?: string[] | null;
  catalog_ref_mode?: CatalogRefMode;
  include_wiki_raw_blobs?: boolean;
}

export const DEFAULT_STANDARD_DELIVERY_OPTIONS: ExchangeAttachOptions = {
  include_bindings: true,
  include_terms: true,
  include_indicators: true,
  include_item_groups: true,
  include_contract_datasets: true,
  include_raw_his_datasets: false,
  include_pack_policies: true,
  include_local_dicts: false,
  include_esb_custom_field_specs: false,
  include_catalog_refs: false,
  include_drg_dip_pack: false,
  include_approval_policies: false,
  include_wiki: false,
  policy_keys_filter: null,
  catalog_ref_mode: "referenced_only",
  include_wiki_raw_blobs: false
};

export function presetToExchangeAttachOptions(preset: ExchangePreset): ExchangeAttachOptions {
  if (preset === "rule_only") {
    return {
      ...DEFAULT_STANDARD_DELIVERY_OPTIONS,
      include_bindings: false,
      include_terms: false,
      include_indicators: false,
      include_item_groups: false,
      include_contract_datasets: false,
      include_pack_policies: false
    };
  }
  if (preset === "full_portable_pack") {
    return {
      ...DEFAULT_STANDARD_DELIVERY_OPTIONS,
      include_local_dicts: true,
      include_esb_custom_field_specs: true,
      include_catalog_refs: true,
      include_drg_dip_pack: true,
      include_approval_policies: true,
      include_wiki: true
    };
  }
  if (preset === "same_org_migration") {
    return {
      ...DEFAULT_STANDARD_DELIVERY_OPTIONS,
      include_raw_his_datasets: true,
      include_local_dicts: true,
      include_esb_custom_field_specs: true,
      include_catalog_refs: true,
      include_drg_dip_pack: true,
      include_approval_policies: true,
      include_wiki: true,
      include_wiki_raw_blobs: true
    };
  }
  return { ...DEFAULT_STANDARD_DELIVERY_OPTIONS };
}

export interface ReadinessReport {
  ready_rules_count: number;
  data_pending_rules_count: number;
  data_pending_rules: Array<{ rule_code: string; missing_reasons: string[] }>;
  missing_contracts: string[];
  missing_emr_buckets: string[];
  missing_dept_attrs: string[];
  policy_shadowed_keys: string[];
}

export interface OverrideConflictItem {
  rule_code: string;
  rule_id: number;
  override_tenant: string;
  override_id: number;
  lock_against_override_before: boolean;
  lock_against_override_after: boolean;
  lock_changed: boolean;
}

export interface DeprecatedRulePreviewItem {
  rule_code: string;
  current_status: string;
  rule_tier: string;
  region_pack?: string | null;
  reason: string;
  replaced_by?: string | null;
  will_disable_if_applied: boolean;
}

export interface ExchangeEstimateReq {
  channel: "region_pack" | "bundle" | "single_rule";
  distribution_mode: DistributionMode;
  pack_codes?: string[];
  include_child_packs?: boolean;
  only_verified?: boolean;
  bundle_type?: BundleType;
  include_item_mapping?: boolean;
  include_org_overrides?: boolean;
  rule_code?: string;
  preset?: ExchangePreset | null;
  single_rule_preset?: SingleRulePreset;
  attach_options?: ExchangeAttachOptions | null;
  single_rule_attach_options?: Partial<SingleRuleAttachOptions> | null;
  strict_release_gate?: boolean;
}

export interface ExchangeEstimateRes {
  channel: string;
  distribution_mode: DistributionMode;
  counts: Record<string, number>;
  total_rows: number;
  skipped_modules: string[];
  warning_codes: string[];
  requirements: Record<string, string[]>;
}

export interface SingleRuleAttachOptions {
  include_bindings: boolean;
  include_terms: boolean;
  include_indicators: boolean;
  include_item_groups: boolean;
  include_catalog_refs: boolean;
  include_policies: boolean;
  include_his_datasets: boolean;
  include_wiki: boolean;
  include_contract_datasets?: boolean;
  include_local_dicts?: boolean;
}

export interface ExchangeModuleInfo {
  code: string;
  layer: string;
  label: string;
  count: number;
}

export interface SingleRuleExportReq {
  preset: SingleRulePreset;
  attach_options?: Partial<SingleRuleAttachOptions>;
  distribution_mode: DistributionMode;
  format: ExportFormat;
  sign?: boolean;
  release_tag?: string | null;
  strict_release_gate?: boolean;
}

export interface UnmatchedDeptItem {
  source_dept_code: string;
  source_dept_name: string;
  suggested_dept_code: string;
}

export interface SingleRuleHealth {
  missing_terms: string[];
  missing_builtins: string[];
  missing_catalog_codes: string[];
  data_readiness_issues: Array<{ indicator: string; mode: string; missing_ref: string }>;
  unmatched_depts: UnmatchedDeptItem[];
  severity_escalation: boolean;
  warnings: Array<{ level: string; code: string; message: string }>;
}

export interface SingleRuleDryRunRes {
  job_code: string;
  status: string;
  format: string;
  diff_summary: {
    source_rule_code: string;
    target_rule_code: string;
    rule_name: string;
    rule_action: "insert" | "update" | "skip";
    mode: ImportMode;
    publish_policy: PublishPolicy;
    available_attachments: Record<string, number>;
    adopted_attachments: SingleRuleAttachOptions;
    health: SingleRuleHealth;
  };
}

export interface SingleRuleCommitReq {
  job_code: string;
  mode: ImportMode;
  new_rule_code?: string | null;
  new_rule_name?: string | null;
  adopt_attachments?: SingleRuleAttachOptions;
  publish_policy: PublishPolicy;
  dept_mapping?: Record<string, string>;
  reset_unmapped_depts?: boolean;
}

export interface SingleRuleCommitRes {
  job_code: string;
  status: string;
  rule_id: number;
  rule_code: string;
  rule_action: string;
  rule_status: string;
  counts: Record<string, number>;
  rollback_snapshot_ready: boolean;
}

export interface WikiExportReq {
  format: WikiExportFormat;
  status_filter: WikiStatusFilter;
  distribution_mode: DistributionMode;
  include_raw_blobs: boolean;
  include_revisions: boolean;
  include_lint_issues: boolean;
  sign?: boolean;
  release_tag?: string | null;
}

export interface WikiDryRunRes {
  job_code: string;
  status: string;
  format: string;
  diff_summary: {
    raw_sources: { total: number; insert: number; existing_dedup: number; txt_blobs: number; section_blobs: number };
    wiki_pages: { total: number; insert: number; update: number; skip: number; unchanged: number };
    wiki_citations: number;
    wiki_links: number;
    wiki_revisions: number;
    wiki_lint_issues: number;
    rule_stitch_preview: {
      matched_rule_codes: string[];
      unmatched_rule_codes: string[];
    };
  };
}

export interface WikiCommitReq {
  job_code: string;
  conflict_policy: WikiConflictPolicy;
  publish_policy: PublishPolicy;
  link_rules: boolean;
  adopt_raw_blobs: boolean;
  adopt_revisions: boolean;
  adopt_lint_issues: boolean;
}

export interface WikiCommitRes {
  job_code: string;
  status: string;
  counts: Record<string, number>;
  stitched_rule_codes: string[];
  vector_sync_strategy: string;
  rollback_snapshot_ready: boolean;
}

export interface BundleExportReq {
  bundle_type: BundleType;
  modules?: string[];
  export_mode: "full" | "incremental";
  since?: string | null;
  distribution_mode: DistributionMode;
  format: "vpkg" | "vpkg_enc";
  sign?: boolean;
  encrypt_passphrase?: string | null;
  release_tag?: string | null;
  include_item_mapping: boolean;
  include_org_overrides: boolean;
  rule_tiers?: string[] | null;
  region_packs?: string[] | null;
  include_hospital_tier?: boolean | null;
  exchange_preset?: ExchangePreset | null;
  attach_options?: ExchangeAttachOptions | null;
  strict_release_gate?: boolean;
}

export interface BundleInspectRes {
  job_code: string;
  status: string;
  format: string;
  was_encrypted: boolean;
  manifest: Record<string, unknown>;
  module_counts: Record<string, number>;
}

export interface BundleDryRunRes {
  job_code: string;
  status: string;
  diff_summary: {
    module_diff: Record<string, { total: number; insert?: number; existing?: number }>;
    conflict_policy: BundleConflictPolicy;
    publish_policy: PublishPolicy;
    consortium_catalog_blocked: boolean;
    hospital_protected_count?: number;
    region_admdvs_mismatches?: string[];
    ignored_modules?: string[];
    warnings?: Array<{ code: string; level: string; message: string }>;
  };
}

export interface BundleCommitRes {
  job_code: string;
  status: string;
  bundle_type: string;
  counts: Record<string, number>;
  vector_sync_strategy: string;
  baseline: Record<string, unknown>;
  ignored_modules?: string[];
  retained_shared_assets?: string[];
  rollback_snapshot_ready?: boolean;
  deprecated_disabled_codes?: string[];
  data_pending_downgraded_codes?: string[];
  shadow_rollout_codes?: string[];
}

export interface ExchangeJobItem {
  job_code: string;
  tenant_org_id: string;
  direction: "export" | "import" | "rollback";
  bundle_type: string;
  format: string;
  distribution_mode: string;
  status: string;
  release_tag?: string | null;
  baseline_fingerprint?: string | null;
  file_sha256?: string | null;
  file_size_bytes: number;
  rollback_snapshot_ready: boolean;
  parent_job_code?: string | null;
  result_summary: Record<string, unknown>;
  actor_id?: string | null;
  actor_name_snapshot?: string | null;
  created_at?: string | null;
  finished_at?: string | null;
}

export interface RollbackDryRunRes {
  job_code: string;
  can_rollback: boolean;
  restorable_rules: string[];
  removable_rules: string[];
  restorable_wiki_pages: string[];
  removable_wiki_pages: string[];
  protected_by_audit: Array<{ rule_code: string; rule_id: number; audit_finding_count: number; action: string }>;
  modified_conflicts: Array<{ entity: string; code: string; reason: string }>;
}

export interface BaselineStatusRes {
  tenant_org_id: string;
  org_role: string;
  baseline: {
    release_tag?: string | null;
    baseline_fingerprint?: string | null;
    job_code?: string | null;
    bundle_type?: string | null;
    imported_at?: string | null;
    imported_by?: string | null;
  } | null;
  members: Array<{
    org_code: string;
    org_name: string;
    release_tag?: string | null;
    baseline_fingerprint?: string | null;
    imported_at?: string | null;
    is_aligned: boolean;
  }>;
}

export interface TabularRuleImportRes {
  dry_run: boolean;
  updated_count: number;
  not_found: string[];
  warnings: string[];
  preview: Array<{ rule_code: string; changes: Record<string, unknown> }>;
}

function buildAuthHeaders(isJson: boolean): Record<string, string> {
  const ctx = getHostContext();
  const activeOrg = getActiveOrgId();
  const bearer = getAccessToken() || ctx.jwtToken;
  const headers: Record<string, string> = {
    ...(isJson ? { "Content-Type": "application/json" } : {}),
    "X-Tenant-Org": ctx.tenantOrgId,
    ...(activeOrg ? { "X-Active-Org": activeOrg } : {}),
    "X-Dept-Code": ctx.deptCode,
    "X-Actor-Id": ctx.actorId,
    "X-Actor-Role": ctx.actorRole,
    "X-Actor-Name": encodeURIComponent(ctx.actorName)
  };
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  return headers;
}

function parseFilename(res: Response, fallback: string): string {
  const disp = res.headers.get("Content-Disposition") || "";
  const utfMatch = disp.match(/filename\*=UTF-8''([^;]+)/i);
  const asciiMatch = disp.match(/filename="?([^"]+)"?/i);
  if (utfMatch?.[1]) return decodeURIComponent(utfMatch[1]);
  if (asciiMatch?.[1]) return asciiMatch[1];
  return fallback;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface DownloadExportRes {
  filename: string;
  jobCode: string;
  format: string;
  sha256: string;
  warningCodes: string[];
  warningMessages: string[];
}

export async function postDownload(
  path: string,
  body: unknown,
  fallbackFilename: string
): Promise<DownloadExportRes> {
  const resolved = resolveDelegatedApiPath(path);
  const rawHeaders = buildAuthHeaders(true);
  if (resolved.delegatedNode) {
    rawHeaders["X-Expected-Delegated-Node"] = resolved.delegatedNode;
  }
  const res = await fetch(resolved.url, {
    method: "POST",
    headers: rawHeaders,
    body: JSON.stringify(body),
    signal: resolved.signal
  });
  if (!res.ok) {
    const txt = await res.text();
    let msg = txt || res.statusText || "导出失败";
    let code = `HTTP_${res.status}`;
    try {
      const parsed = JSON.parse(txt) as { message?: string; detail?: string; code?: string };
      msg = parsed.message || (typeof parsed.detail === "string" ? parsed.detail : msg);
      code = parsed.code || code;
    } catch {
      // keep raw
    }
    throw new ApiError(res.status, code, msg);
  }
  const blob = await res.blob();
  const filename = parseFilename(res, fallbackFilename);
  triggerBlobDownload(blob, filename);
  const rawWarn = res.headers.get("X-Vigil-Exchange-Warnings") || "";
  const warningCodes = rawWarn
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return {
    filename,
    jobCode: res.headers.get("X-Vigil-Job-Code") || res.headers.get("X-Exchange-Job-Code") || "",
    format: res.headers.get("X-Exchange-Format") || "",
    sha256: res.headers.get("X-Exchange-Sha256") || "",
    warningCodes,
    warningMessages: mapExchangeWarningCodes(warningCodes)
  };
}

export async function estimateExchangeExport(req: ExchangeEstimateReq): Promise<ExchangeEstimateRes> {
  return apiFetch("/api/v1/data-exchange/estimate", {
    method: "POST",
    body: JSON.stringify(req)
  });
}

export async function fetchExchangeModules(): Promise<{ tenant_org_id: string; modules: ExchangeModuleInfo[] }> {
  return apiFetch("/api/v1/data-exchange/modules");
}

export async function fetchExchangeBaseline(): Promise<BaselineStatusRes> {
  return apiFetch("/api/v1/data-exchange/baseline");
}

export async function fetchExchangeJobs(params?: {
  direction?: string;
  status?: string;
  limit?: number;
  offset?: number;
}): Promise<{ total: number; items: ExchangeJobItem[] }> {
  const qs = new URLSearchParams();
  if (params?.direction) qs.set("direction", params.direction);
  if (params?.status) qs.set("status", params.status);
  qs.set("limit", String(params?.limit ?? 30));
  qs.set("offset", String(params?.offset ?? 0));
  return apiFetch(`/api/v1/data-exchange/jobs?${qs.toString()}`);
}

export async function downloadExportJob(jobCode: string, fallback = "export.vpkg.zip"): Promise<void> {
  await apiDownload(`/api/v1/data-exchange/exports/${encodeURIComponent(jobCode)}/download`, fallback);
}

export async function exportSingleRule(ruleCode: string, req: SingleRuleExportReq) {
  return postDownload(
    `/api/v1/data-exchange/rules/${encodeURIComponent(ruleCode)}/export`,
    req,
    `rule_${ruleCode}.vrule.json`
  );
}

export async function dryRunSingleRuleJson(req: {
  vrule_json: string;
  filename?: string;
  distribution_mode: DistributionMode;
  mode: ImportMode;
  new_rule_code?: string | null;
  new_rule_name?: string | null;
  publish_policy: PublishPolicy;
}): Promise<SingleRuleDryRunRes> {
  return apiFetch("/api/v1/data-exchange/rules/import/dry-run", {
    method: "POST",
    body: JSON.stringify(req)
  });
}

export async function dryRunSingleRuleUpload(formData: FormData): Promise<SingleRuleDryRunRes> {
  return apiFetch("/api/v1/data-exchange/rules/import/dry-run-upload", {
    method: "POST",
    body: formData
  });
}

export async function commitSingleRule(req: SingleRuleCommitReq): Promise<SingleRuleCommitRes> {
  return apiFetch("/api/v1/data-exchange/rules/import/commit", {
    method: "POST",
    body: JSON.stringify(req)
  });
}

export async function exportWikiFull(req: WikiExportReq) {
  return postDownload(
    "/api/v1/data-exchange/wiki/export",
    req,
    req.format === "wiki_md" ? "wiki_archive.wiki-md.zip" : "wiki_full.vpkg.zip"
  );
}

export async function dryRunWikiUpload(formData: FormData): Promise<WikiDryRunRes> {
  return apiFetch("/api/v1/data-exchange/wiki/import/dry-run-upload", {
    method: "POST",
    body: formData
  });
}

export async function commitWikiImport(req: WikiCommitReq): Promise<WikiCommitRes> {
  return apiFetch("/api/v1/data-exchange/wiki/import/commit", {
    method: "POST",
    body: JSON.stringify(req)
  });
}

export async function exportBundle(req: BundleExportReq) {
  return postDownload(
    "/api/v1/data-exchange/exports",
    req,
    `${req.bundle_type}.${req.format === "vpkg_enc" ? "vpkg.enc" : "vpkg.zip"}`
  );
}

export async function inspectBundleUpload(formData: FormData): Promise<BundleInspectRes> {
  return apiFetch("/api/v1/data-exchange/imports/inspect-upload", {
    method: "POST",
    body: formData
  });
}

export async function dryRunBundle(
  jobCode: string,
  req: { conflict_policy: BundleConflictPolicy; publish_policy: PublishPolicy; decryption_key?: string | null }
): Promise<BundleDryRunRes> {
  return apiFetch(`/api/v1/data-exchange/imports/${encodeURIComponent(jobCode)}/dry-run`, {
    method: "POST",
    body: JSON.stringify(req)
  });
}

export async function commitBundle(
  jobCode: string,
  req: { conflict_policy: BundleConflictPolicy; publish_policy: PublishPolicy; decryption_key?: string | null }
): Promise<BundleCommitRes> {
  return apiFetch(`/api/v1/data-exchange/imports/${encodeURIComponent(jobCode)}/commit`, {
    method: "POST",
    body: JSON.stringify(req)
  });
}

export async function downloadTabularExport(
  target: string,
  fmt: "xlsx" | "csv",
  keyword?: string
): Promise<void> {
  const qs = new URLSearchParams({ fmt });
  if (keyword && keyword.trim()) qs.set("keyword", keyword.trim());
  await apiDownload(
    `/api/v1/data-exchange/tabular/export/${encodeURIComponent(target)}?${qs.toString()}`,
    `export_${target}.${fmt}`
  );
}

export async function importRuleLedgerTabular(file: File, dryRun: boolean): Promise<TabularRuleImportRes> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("dry_run", dryRun ? "true" : "false");
  return apiFetch("/api/v1/data-exchange/tabular/rules/import", {
    method: "POST",
    body: fd
  });
}

export async function dryRunRollback(jobCode: string): Promise<RollbackDryRunRes> {
  return apiFetch(`/api/v1/data-exchange/jobs/${encodeURIComponent(jobCode)}/rollback/dry-run`, {
    method: "POST"
  });
}

export async function executeRollback(
  jobCode: string,
  conflictResolution: ConflictResolution
): Promise<Record<string, unknown>> {
  return apiFetch(`/api/v1/data-exchange/jobs/${encodeURIComponent(jobCode)}/rollback`, {
    method: "POST",
    body: JSON.stringify({ conflict_resolution: conflictResolution })
  });
}

// ---------------------------------------------------------------------------
// Region Pack Convenience Export / Preview / Install
// ---------------------------------------------------------------------------
export interface RegionPackExportReq {
  pack_codes: string[];
  include_child_packs: boolean;
  include_item_groups: boolean;
  include_data_features: boolean;
  only_verified: boolean;
  distribution_mode: DistributionMode;
  format: "vpkg" | "vpkg_enc";
  encrypt_passphrase?: string | null;
  release_tag?: string | null;
  preset?: ExchangePreset | null;
  attach_options?: ExchangeAttachOptions | null;
  strict_release_gate?: boolean;
}

export interface RegionPackPreviewPackItem {
  pack_code: string;
  pack_name: string;
  tier: "province" | "city";
  admdvs: string;
  parent_pack_code?: string | null;
  default_drg_version?: string | null;
  description?: string;
  status: "active" | "archived";
  install_action: "register_new" | "update_existing";
  rule_count_in_pkg: number;
  group_count_in_pkg: number;
  already_active: boolean;
  parent_missing: boolean;
}

export interface RegionPackInstallPreviewRes {
  job_code: string;
  status: string;
  format: string;
  was_encrypted: boolean;
  release_tag?: string | null;
  source_tenant?: string | null;
  target_admdvs: string;
  packs: RegionPackPreviewPackItem[];
  summary: {
    packs_total: number;
    packs_new: number;
    packs_update: number;
    rules_total: number;
    rules_insert: number;
    rules_update: number;
    rules_skip: number;
    bindings_total: number;
    groups_total: number;
    features_total: number;
    features_insert: number;
    hospital_protected_count: number;
    datasets_total?: number;
    local_dicts_total?: number;
  };
  available_attachments?: Record<string, number>;
  ignored_attachments?: string[];
  shared_assets_in_package?: string[];
  consortium_catalog_blocked?: boolean;
  readiness_report?: ReadinessReport;
  override_conflicts?: OverrideConflictItem[];
  deprecated_rules_preview?: DeprecatedRulePreviewItem[];
  pack_policy_merge_mode?: PackPolicyMergeMode;
  region_admdvs_mismatches: string[];
  warnings: Array<{ code: string; level: string; message: string }>;
  can_keep_status: boolean;
  can_activate: boolean;
}

export interface RegionPackInstallCommitReq {
  job_code: string;
  conflict_policy: BundleConflictPolicy;
  publish_policy: PublishPolicy;
  decryption_key?: string | null;
  activate_after_install: boolean;
  selected_pack_codes?: string[];
  adopt_attachments?: ExchangeAttachOptions | null;
  pack_policy_merge_mode?: PackPolicyMergeMode;
  apply_deprecations?: boolean;
}

export interface RegionPackInstallCommitRes {
  job_code: string;
  status: string;
  installed_packs: string[];
  activated_packs: string[];
  counts: Record<string, number>;
  hospital_protected_skipped: number;
  ignored_attachments?: string[];
  retained_shared_assets?: string[];
  deprecated_disabled_codes?: string[];
  data_pending_downgraded_codes?: string[];
  shadow_rollout_codes?: string[];
  rollback_snapshot_ready?: boolean;
  snapshot_version: number;
}

export async function exportRegionPacks(
  req: RegionPackExportReq
): Promise<DownloadExportRes> {
  const ext = req.format === "vpkg_enc" ? "vpkg.enc" : "vpkg.zip";
  const fallback =
    req.pack_codes.length === 1
      ? `rpack_${req.pack_codes[0]}.${ext}`
      : `rpack_bundle_${req.pack_codes.length}packs.${ext}`;
  return postDownload("/api/v1/data-exchange/region-packs/export", req, fallback);
}

export async function previewRegionPackInstall(
  file: File,
  opts?: {
    decryptionKey?: string;
    conflictPolicy?: BundleConflictPolicy;
    publishPolicy?: PublishPolicy;
    adoptAttachments?: ExchangeAttachOptions | null;
    packPolicyMergeMode?: PackPolicyMergeMode;
  }
): Promise<RegionPackInstallPreviewRes> {
  const fd = new FormData();
  fd.append("file", file);
  if (opts?.decryptionKey) fd.append("decryption_key", opts.decryptionKey);
  fd.append("conflict_policy", opts?.conflictPolicy || "upsert_merge");
  fd.append("publish_policy", opts?.publishPolicy || "force_draft");
  if (opts?.adoptAttachments) fd.append("adopt_attachments_json", JSON.stringify(opts.adoptAttachments));
  if (opts?.packPolicyMergeMode) fd.append("pack_policy_merge_mode", opts.packPolicyMergeMode);
  return apiFetch("/api/v1/data-exchange/region-packs/install/preview", {
    method: "POST",
    body: fd
  });
}

export async function commitRegionPackInstall(
  req: RegionPackInstallCommitReq
): Promise<RegionPackInstallCommitRes> {
  return apiFetch("/api/v1/data-exchange/region-packs/install/commit", {
    method: "POST",
    body: JSON.stringify(req)
  });
}
