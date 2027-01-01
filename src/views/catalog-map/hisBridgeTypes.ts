export interface DatasourceItem {
  id: number;
  ds_code: string;
  ds_name: string;
  db_type: string;
  timeout_sec: number;
  is_enabled: boolean;
  conn_meta: {
    host: string;
    port: string | number;
    database: string;
    service_name?: string;
    user_masked: string;
    has_password?: boolean;
    has_mongo_uri?: boolean;
    mongo_uri_masked?: string;
    replica_set?: string;
    auth_source?: string;
    collection?: string;
    join_field?: string;
    element_field?: string;
    content_field?: string;
    memo?: string;
  };
  circuit: {
    open: boolean;
    state?: string;
    failures: number;
    retry_after_sec?: number;
    last_error?: string;
  };
}

export interface DatasetParam {
  param: string;
  std_item: string;
  desc: string;
  seq?: number;
  required?: boolean;
  default_value?: string;
}

export interface DatasetOutput {
  column: string;
  std_item: string;
  desc: string;
}

export interface MappingColumnRule {
  source_col: string;
  std_item: string;
  alias?: string;
  desc?: string;
}

export interface MappingFilterRule {
  column: string;
  op: string;
  param: string;
  std_item?: string;
  desc?: string;
  required?: boolean;
  default_value?: string;
}

export interface MappingSpec {
  source_table: string;
  column_mappings: MappingColumnRule[];
  filters: MappingFilterRule[];
  order_by?: { column: string; direction: "ASC" | "DESC" } | null;
  limit_rows?: number | null;
}

export interface ContractFilterRule {
  field: string;
  op: string;
  param: string;
  required?: boolean;
  default_value?: string;
  desc?: string;
  is_const?: boolean;
  const_value?: unknown;
}

export interface ContractOrderBy {
  field: string;
  direction: "ASC" | "DESC";
}

export interface BillingCalcSpec {
  time_window: string;
  item_scope: string;
  monitor_mode: string;
  bill_time_basis: string;
  insur_only: boolean;
  require_insur_network: boolean;
  surgery_only: boolean;
  compound_anesthesia_only: boolean;
  include_current_items: boolean;
  dedup_by_data_id: boolean;
}

export function defaultBillingCalcSpec(raw?: Partial<BillingCalcSpec> | null): BillingCalcSpec {
  return {
    time_window: String(raw?.time_window || "before_bill_time"),
    item_scope: String(raw?.item_scope || "all"),
    monitor_mode: String(raw?.monitor_mode || "1"),
    bill_time_basis: String(raw?.bill_time_basis || "1"),
    insur_only: Boolean(raw?.insur_only ?? false),
    require_insur_network: Boolean(raw?.require_insur_network ?? false),
    surgery_only: Boolean(raw?.surgery_only ?? false),
    compound_anesthesia_only: Boolean(raw?.compound_anesthesia_only ?? false),
    include_current_items: Boolean(raw?.include_current_items ?? true),
    dedup_by_data_id: Boolean(raw?.dedup_by_data_id ?? true)
  };
}

export interface MacroModeConfig {
  ds_code?: string;
  sql_template?: string;
  intake_mode?: string;
  params?: DatasetParam[];
  outputs?: DatasetOutput[];
}

export interface ContractModeConfig {
  contract_code?: string;
  ds_code?: string;
  select_fields?: string[];
  contract_filters?: ContractFilterRule[];
  contract_order_by?: ContractOrderBy | null;
  contract_limit_rows?: number | null;
  calc_spec?: Partial<BillingCalcSpec> | null;
  sql_template?: string;
  params?: DatasetParam[];
  outputs?: DatasetOutput[];
}

export interface DatasetFieldMapping {
  legacy_code?: string | null;
  desc?: string;
  plugin_file?: string | null;
  class_name?: string | null;
  query_class?: string;
  visit_scope?: string;
  is_xml?: boolean;
  domain?: string;
  category_code?: string | null;
  intake_mode?: string;
  query_role?: string;
  parent_dataset_code?: string | null;
  is_builtin?: boolean;
  is_code_table?: boolean;
  _local_bound?: boolean;
  mapping_spec?: MappingSpec | null;
  contract_code?: string | null;
  select_fields?: string[];
  contract_filters?: ContractFilterRule[];
  contract_order_by?: ContractOrderBy | null;
  contract_limit_rows?: number | null;
  calc_spec?: Partial<BillingCalcSpec> | null;
  legacy_backup?: Record<string, unknown> | null;
  macro_config?: MacroModeConfig | null;
  contract_config?: ContractModeConfig | null;
  params?: DatasetParam[];
  outputs?: DatasetOutput[];
}

export interface DatasetItem {
  id: number;
  dataset_code: string;
  dataset_name: string;
  ds_code: string;
  is_enabled: boolean;
  effective_from?: string;
  sql_template: string;
  field_mapping: DatasetFieldMapping;
  params_count: number;
  outputs_count: number;
  domain: string;
  category_code: string | null;
  intake_mode: string;
  contract_code?: string | null;
  configured_contract_code?: string | null;
  has_legacy_backup?: boolean;
  has_macro_config?: boolean;
  has_contract_config?: boolean;
  query_role: string;
  parent_dataset_code: string | null;
  is_builtin: boolean;
  is_code_table?: boolean;
  local_bound?: boolean;
  children_count: number;
}

export interface CanonicalFieldMeta {
  std_item: string;
  label: string;
  data_type: string;
  required: boolean;
  default_aliases: string[];
}

export interface DomainSchemaMeta {
  code: string;
  name: string;
  short_name: string;
  description: string;
  target_table: string;
  color: string;
  canonical_fields: CanonicalFieldMeta[];
}

export interface ContractFieldSpec {
  name: string;
  label: string;
  data_type: string;
  required: boolean;
  aliases: string[];
  index_hint: boolean;
  std_item?: string;
  meta_desc?: string;
  is_builtin_field?: boolean;
  pii_sensitive?: boolean;
  storage_mode?: "fixed_column" | "extra_attrs" | "fact_value" | "category_attrs" | "contract_payload" | "passthrough" | string;
  storage_target?: string;
  rule_var_name?: string;
}

export interface ContractSpecMeta {
  contract_code: string;
  name: string;
  logical_group: string;
  category: "clinical" | "org_sync" | "custom" | string;
  domain: string;
  description: string;
  storage_mode?: "none" | "contract_record" | "core_entity" | string | null;
  partition_name?: string | null;
  view_name?: string | null;
  index_keys: string[];
  fields: ContractFieldSpec[];
  is_builtin?: boolean;
  is_overridden?: boolean;
}

export interface ContractJoinRule {
  type: "LEFT JOIN" | "INNER JOIN" | string;
  table: string;
  alias: string;
  on_left: string;
  on_right: string;
}

export interface ContractBaseFilterRule {
  column: string;
  op: string;
  value: unknown;
}

export interface ContractMetadataMappingRule {
  field_name: string;
  std_item: string;
  output_alias?: string;
  transform: "none" | "trim" | "upper" | "lower" | "to_str" | "to_decimal" | "to_date" | string;
  desc?: string;
}

export interface EsbChannelConfig {
  contract_scope: "external_his" | "platform_local" | string;
  esb_ready: boolean;
  ingest_channel: "db_pull" | "esb_push" | "hybrid" | string;
  esb_domain: "ADT" | "ORM" | "DFT" | "ORU" | "MDM" | "MFN" | "CUSTOM" | string;
  event_code: string;
  payload_format: "json" | "xml" | "hl7" | string;
  idempotency_keys: string[];
  action_field: string;
  sink_target: "encounter" | "charge_item" | "emr_document" | "emr_fact" | "std_item" | "org_sync" | "contract_record" | "none" | string;
  trigger_audit_scene: "none" | "in_stay" | "pre_discharge" | "pre_upload" | string;
  field_paths: Record<string, string>;
}

export interface EsbIngestResponse {
  contract_code: string;
  esb_domain: string;
  event_code: string;
  sink_target: string;
  dry_run: boolean;
  received_count: number;
  accepted_count: number;
  duplicate_count: number;
  items: Array<{
    idempotency_key: string;
    action: string;
    sink_status: string;
    normalized: Record<string, unknown>;
    projected: Record<string, unknown>;
  }>;
  audit_result?: {
    scene: string;
    visit_no: string;
    decision: string;
    can_discharge: boolean | null;
    rule_hit_count: number;
    blocking_items: string[];
  } | null;
}

export interface ContractMappingRecord {
  contract_code?: string;
  ds_code: string;
  source_table: string;
  table_alias?: string;
  joins?: ContractJoinRule[];
  columns: Record<string, string>;
  base_filters?: ContractBaseFilterRule[];
  key_types?: Record<string, string>;
  metadata_mappings?: ContractMetadataMappingRule[];
  esb_config?: EsbChannelConfig;
  sync_purpose?: "business" | "catalog" | "org_dept" | "org_staff" | string;
  covered_catalog_types?: string[];
  is_enabled?: boolean;
}

export interface ContractItemResp extends ContractSpecMeta {
  contract_scope?: "external_his" | "platform_local" | string;
  esb_ready?: boolean;
  ingest_channel?: "db_pull" | "esb_push" | "hybrid" | string;
  esb_domain?: string;
  event_code?: string;
  esb_config?: EsbChannelConfig;
  default_esb_config?: EsbChannelConfig;
  sync_purpose?: "business" | "catalog" | "org_dept" | "org_staff" | string;
  covered_catalog_types?: string[];
  configured: boolean;
  is_enabled: boolean;
  ds_code: string | null;
  mapping: ContractMappingRecord | null;
  metadata_mappings?: ContractMetadataMappingRule[];
  metadata_mapped_count?: number;
  suggested_metadata_mappings?: ContractMetadataMappingRule[];
  required_total: number;
  required_covered: number;
  preview_sql: string;
  param_types: Record<string, string>;
}

export interface ContractStorageStatusResp {
  contract_code: string;
  dialect: string;
  partition_name: string;
  partition_exists: boolean;
  view_name: string;
  view_exists: boolean;
  row_count: number;
  deleted_count: number;
  partition_size_bytes: number;
  expression_indexes: string[];
  last_updated_at: string | null;
  capacity_warning: string | null;
}

export interface ContractStoragePreviewItem {
  id: number;
  biz_key: string;
  visit_no: string | null;
  patient_id: string | null;
  item_code: string | null;
  event_time: string | null;
  source_ds_code: string;
  source_channel: string;
  updated_at: string | null;
  payload: Record<string, unknown>;
}

export interface ContractStoragePreviewResp {
  contract_code: string;
  total: number;
  items: ContractStoragePreviewItem[];
}

export interface ContractCheckItem {
  contract_code: string;
  name: string;
  status: "pass" | "warn" | "failed" | "unconfigured";
  ds_code: string | null;
  schema_ok: boolean;
  explain_supported: boolean;
  has_seq_scan: boolean;
  seq_scan_tables: string[];
  plan_summary: string;
  latency_ms: number;
  sample_rows: number;
  error: string | null;
}

export interface ContractCheckResponse {
  total: number;
  configured: number;
  passed: number;
  warned: number;
  failed: number;
  items: ContractCheckItem[];
}

export interface MigrationPlanItem {
  dataset_code: string;
  dataset_name: string;
  is_enabled: boolean;
  current_mode: string;
  batch: string;
  target_contract: string | null;
  calc_spec: Record<string, unknown> | null;
  reason: string;
}

export interface MigrationPlanResponse {
  total: number;
  summary: Record<string, number>;
  items: MigrationPlanItem[];
}

export interface MigrationExecResponse {
  dry_run: boolean;
  rollback: boolean;
  affected_count: number;
  skipped_count?: number;
  affected: Array<{ dataset_code: string; dataset_name: string; batch?: string; target_contract?: string; action: string }>;
  skipped: Array<{ dataset_code: string; reason: string }>;
}

export interface StdItemCatalogEntry {
  code: string;
  name: string;
  group: "std" | "rule" | "custom" | string;
  domain: string;
  data_type: string;
  consumers: string;
}

export interface ContractPreviewResponse {
  contract_code: string;
  compiled_sql: string;
  param_types: Record<string, string>;
  raw_rows: Array<Record<string, unknown>>;
  projected_rows: Array<Record<string, unknown>>;
  row_count: number;
  latency_ms: number;
  explain: {
    supported: boolean;
    has_seq_scan: boolean;
    seq_scan_tables: string[];
    plan_summary: string;
  } | null;
  error: string | null;
}

export interface HubSchemaResponse {
  domains: DomainSchemaMeta[];
  modes: Array<{ code: string; label: string; desc: string }>;
  query_roles: Array<{ code: string; label: string; desc: string }>;
  visit_scopes: Array<{ code: string; label: string }>;
  max_category_depth: number;
  contracts?: ContractSpecMeta[];
  contract_presets?: Array<{ code: string; label: string; db_type: string }>;
  std_item_catalog?: StdItemCatalogEntry[];
}

export interface CategoryNode {
  id: number;
  category_code: string;
  category_name: string;
  parent_code: string | null;
  domain?: string;
  level: number;
  sort_order: number;
  is_active: boolean;
  dataset_count: number;
  recursive_dataset_count: number;
  disabled_count: number;
  children?: CategoryNode[];
}

export interface CategoryTreeResponse {
  total: number;
  total_datasets: number;
  uncategorized_count: number;
  items: CategoryNode[];
  tree: CategoryNode[];
}

export interface MacroItem {
  id?: number;
  var_name: string;
  code: string;
  macro_script: string;
  macro_type: string;
  memo: string;
  read_only?: boolean;
  is_enabled: boolean;
  source: "builtin" | "custom";
}

export interface DataFeatureItem {
  feature_code: string;
  feature_name: string;
  data_type: string;
}

export interface DryRunResult {
  dataset_code: string;
  readonly_valid: boolean;
  expanded_sql: string;
  resolved_macros?: string[];
  detected_params?: string[];
  executed: boolean;
  latency_ms?: number;
  columns?: string[];
  row_count: number;
  rows: Array<Record<string, unknown>>;
}

export interface BatchDryRunResponse {
  total: number;
  passed: number;
  failed: number;
  results: Array<{
    dataset_code: string;
    dataset_name: string;
    ok: boolean;
    latency_ms: number;
    row_count: number;
    error: string | null;
    missing_macros: string[];
  }>;
}

export interface DatasetFormState {
  isNew: boolean;
  dataset_code: string;
  dataset_name: string;
  ds_code: string;
  sql_template: string;
  effective_from: string;
  is_enabled: boolean;
  legacy_code: string;
  desc: string;
  query_class: string;
  visit_scope: string;
  is_xml: boolean;
  plugin_file: string;
  class_name: string;
  domain: string;
  category_code: string;
  intake_mode: "legacy_macro" | "table_mapping";
  query_role: string;
  parent_dataset_code: string;
  is_builtin: boolean;
  is_code_table: boolean;
  is_code_table_touched: boolean;
  local_bound: boolean;
  mapping_spec: MappingSpec;
  contract_code: string;
  select_fields: string[];
  contract_filters: ContractFilterRule[];
  contract_order_by: ContractOrderBy | null;
  contract_limit_rows: number | null;
  calc_spec: BillingCalcSpec | null;
  has_legacy_backup: boolean;
  macro_config: MacroModeConfig | null;
  contract_config: ContractModeConfig | null;
  params: DatasetParam[];
  outputs: DatasetOutput[];
}

export interface DatasourceFormState {
  isNew: boolean;
  ds_code: string;
  ds_name: string;
  db_type: string;
  host: string;
  port: string;
  database: string;
  service_name: string;
  user: string;
  password: string;
  mongo_uri?: string;
  replica_set?: string;
  auth_source?: string;
  collection?: string;
  join_field?: string;
  element_field?: string;
  content_field?: string;
  memo: string;
  timeout_sec: number;
  is_enabled: boolean;
}

export interface EmrPipelineConfig {
  mode: "legacy_compat" | "hybrid" | "modern_esb";
  legacy_index_ds_code: string;
  legacy_mongo_ds_code: string;
  legacy_index_table: string;
  legacy_mongo_database: string;
  legacy_mongo_collection: string;
  legacy_join_field: string;
  legacy_element_field: string;
  legacy_content_field: string;
  esb_contract_code: string;
  cache_ttl_sec: number;
  pre_order_cache_timeout_ms: number;
  progress_note_limit: number;
  enable_semantic_fallback: boolean;
}

export interface EmrPipelineStatusResp {
  config: EmrPipelineConfig;
  status: {
    local_emr_docs: number;
    local_emr_facts: number;
    pymongo_installed: boolean;
    legacy_index_ds_ready: boolean;
    legacy_mongo_ds_ready: boolean;
    legacy_mongo_ds_db_type: string | null;
    esb_contract_ready: boolean;
    doc_type_distribution: Record<string, number>;
  };
}

export interface EmrPipelineProbeResp {
  visit_no: string;
  mode_used: string;
  channel_used: string;
  hop1_count: number;
  hop2_elements: number;
  doc_type_counts: Record<string, number>;
  matched_summary: {
    field_code: string;
    pattern: string;
    result: string;
    detail: string;
  } | null;
  documents: Array<{
    doc_type: string;
    doc_title: string;
    write_time: string | null;
    char_len: number;
    element_count: number;
    preview: string;
  }>;
  warnings: string[];
}

export const DEFAULT_PORTS: Record<string, string> = {
  postgresql: "5432",
  oracle: "1521",
  sqlserver: "1433",
  mysql: "3306",
  mongodb: "27017"
};

export const ENGINE_META: Array<{ value: string; label: string; color: string; hint: string }> = [
  { value: "postgresql", label: "PostgreSQL", color: "#2563eb", hint: "5432 · asyncpg" },
  { value: "oracle", label: "Oracle", color: "#dc2626", hint: "1521 · Thin" },
  { value: "sqlserver", label: "SQL Server", color: "#7c3aed", hint: "1433 · MSSQL" },
  { value: "mysql", label: "MySQL", color: "#0891b2", hint: "3306 · MariaDB" },
  { value: "mongodb", label: "MongoDB", color: "#16a34a", hint: "27017 · EMR 文档库" }
];

export function normalizeDatasetMode(mode?: string | null): "legacy_macro" | "table_mapping" {
  const m = String(mode || "").trim().toLowerCase();
  if (m === "table_mapping" || m === "contract" || m === "contract_mode" || m === "contract_view") {
    return "table_mapping";
  }
  return "legacy_macro";
}

export const MODE_BADGE_META: Record<string, { label: string; cls: string }> = {
  legacy_macro: { label: "宏 SQL", cls: "pill-amber" },
  custom_sql: { label: "宏 SQL", cls: "pill-amber" },
  table_mapping: { label: "标准契约", cls: "pill-green" },
  contract_view: { label: "标准契约", cls: "pill-green" }
};

export const QUERY_ROLE_LABELS: Record<string, string> = {
  primary: "主查询",
  subquery: "关联子查询",
  union: "合并查询",
  parallel: "并列查询",
  status_helper: "状态辅助"
};

export const VISIT_SCOPE_LABELS: Record<string, string> = {
  "20": "住院",
  "10": "门诊",
  "12": "急诊",
  "13": "慢特病",
  "30": "预出院",
  ALL: "全院"
};

export function formatVisitScope(scope: string | undefined): string {
  const raw = (scope || "").trim();
  if (!raw) return "通用";
  if (raw === "ALL") return "全院";
  const parts = raw
    .split(",")
    .map((s) => VISIT_SCOPE_LABELS[s.trim()] || s.trim())
    .filter(Boolean);
  return parts.join("/") || "通用";
}

export function getEngineColor(dbType: string): string {
  const t = (dbType || "").toLowerCase();
  if (t.includes("oracle")) return "#dc2626";
  if (t.includes("sqlserver") || t.includes("mssql")) return "#7c3aed";
  if (t.includes("mysql") || t.includes("mariadb")) return "#0891b2";
  return "#2563eb";
}

export function shortCode(code: string, maxLen = 18): string {
  if (!code || code.length <= maxLen) return code;
  return `${code.slice(0, 10)}…${code.slice(-4)}`;
}

export function emptyDatasetForm(defaultDsCode: string, defaultDomain = "DOM_BILLING", defaultCategory = ""): DatasetFormState {
  return {
    isNew: true,
    dataset_code: "",
    dataset_name: "",
    ds_code: defaultDsCode,
    sql_template: "",
    effective_from: "2020-01-01",
    is_enabled: true,
    legacy_code: "",
    desc: "",
    query_class: "",
    visit_scope: "20",
    is_xml: false,
    plugin_file: "",
    class_name: "",
    domain: defaultDomain || "DOM_BILLING",
    category_code: defaultCategory,
    intake_mode: "table_mapping",
    query_role: "primary",
    parent_dataset_code: "",
    is_builtin: false,
    is_code_table: defaultDomain === "DOM_CATALOG",
    is_code_table_touched: false,
    local_bound: false,
    mapping_spec: {
      source_table: "",
      column_mappings: [],
      filters: [
        {
          column: "visit_no",
          op: "=",
          param: "visit_no",
          std_item: "STD_VISIT_NO",
          desc: "住院号/就诊号",
          required: true,
          default_value: "ZY20260001"
        }
      ],
      order_by: { column: "id", direction: "DESC" }
    },
    contract_code: "",
    select_fields: [],
    contract_filters: [],
    contract_order_by: null,
    contract_limit_rows: null,
    calc_spec: null,
    has_legacy_backup: false,
    macro_config: null,
    contract_config: null,
    params: [],
    outputs: []
  };
}

export function toDatasetForm(item: DatasetItem): DatasetFormState {
  const fm = item.field_mapping || {};
  const mode = normalizeDatasetMode(item.intake_mode || fm.intake_mode);
  const spec = fm.mapping_spec;
  const macroCfg = fm.macro_config && typeof fm.macro_config === "object" ? fm.macro_config : null;
  const contractCfg = fm.contract_config && typeof fm.contract_config === "object" ? fm.contract_config : null;
  const ccode = String(item.contract_code || fm.contract_code || contractCfg?.contract_code || "").trim();
  const isBillingContract = ccode === "charge_item_ip" || ccode === "charge_item_op";
  const effectiveSelectFields = Array.isArray(fm.select_fields)
    ? fm.select_fields
    : Array.isArray(contractCfg?.select_fields)
      ? contractCfg.select_fields
      : [];
  const rawFilters = Array.isArray(fm.contract_filters)
    ? fm.contract_filters
    : Array.isArray(contractCfg?.contract_filters)
      ? contractCfg.contract_filters
      : [];
  const rawOrderBy = fm.contract_order_by ?? contractCfg?.contract_order_by ?? null;
  const rawLimitRows = fm.contract_limit_rows ?? contractCfg?.contract_limit_rows ?? null;
  const rawCalcSpec = fm.calc_spec ?? contractCfg?.calc_spec ?? null;
  return {
    isNew: false,
    dataset_code: item.dataset_code,
    dataset_name: item.dataset_name,
    ds_code: item.ds_code,
    sql_template: item.sql_template || "",
    effective_from: item.effective_from || "2020-01-01",
    is_enabled: item.is_enabled,
    legacy_code: fm.legacy_code || "",
    desc: fm.desc || "",
    query_class: fm.query_class || "",
    visit_scope: fm.visit_scope || "20",
    is_xml: Boolean(fm.is_xml),
    plugin_file: fm.plugin_file || "",
    class_name: fm.class_name || "",
    domain: item.domain || fm.domain || "DOM_CUSTOM",
    category_code: item.category_code || fm.category_code || "",
    intake_mode: mode,
    query_role: item.query_role || fm.query_role || "primary",
    parent_dataset_code: item.parent_dataset_code || fm.parent_dataset_code || "",
    is_builtin: Boolean(item.is_builtin ?? fm.is_builtin),
    is_code_table: Boolean(item.is_code_table ?? fm.is_code_table),
    is_code_table_touched: typeof fm.is_code_table === "boolean",
    local_bound: Boolean(item.local_bound ?? fm._local_bound),
    mapping_spec:
      spec && typeof spec === "object"
        ? {
            source_table: spec.source_table || "",
            column_mappings: Array.isArray(spec.column_mappings) ? spec.column_mappings : [],
            filters: Array.isArray(spec.filters) ? spec.filters : [],
            order_by: spec.order_by ?? null,
            limit_rows: spec.limit_rows ?? null
          }
        : {
            source_table: "",
            column_mappings: [],
            filters: [],
            order_by: null
          },
    contract_code: ccode,
    select_fields: effectiveSelectFields,
    contract_filters: rawFilters.map((f) => {
      const isConst = Boolean(f.is_const || (f.const_value !== undefined && f.const_value !== null));
      return {
        field: f.field || "",
        op: f.op || "=",
        param: isConst ? "" : f.param || f.field || "",
        required: isConst ? false : (f.required ?? true),
        default_value: f.default_value || "",
        desc: f.desc || "",
        is_const: isConst,
        const_value: f.const_value
      };
    }),
    contract_order_by:
      rawOrderBy && typeof rawOrderBy === "object" && rawOrderBy.field
        ? {
            field: rawOrderBy.field,
            direction: rawOrderBy.direction === "ASC" ? "ASC" : "DESC"
          }
        : null,
    contract_limit_rows: rawLimitRows,
    calc_spec: rawCalcSpec ? defaultBillingCalcSpec(rawCalcSpec) : isBillingContract ? defaultBillingCalcSpec() : null,
    has_legacy_backup: Boolean(item.has_legacy_backup || (fm.legacy_backup && typeof fm.legacy_backup === "object")),
    macro_config:
      macroCfg ||
      (fm.legacy_backup && typeof fm.legacy_backup === "object"
        ? {
            ds_code: String((fm.legacy_backup as Record<string, unknown>).ds_code || item.ds_code || ""),
            sql_template: String((fm.legacy_backup as Record<string, unknown>).sql_template || ""),
            params: Array.isArray((fm.legacy_backup as Record<string, unknown>).params)
              ? ((fm.legacy_backup as Record<string, unknown>).params as DatasetParam[])
              : [],
            outputs: Array.isArray((fm.legacy_backup as Record<string, unknown>).outputs)
              ? ((fm.legacy_backup as Record<string, unknown>).outputs as DatasetOutput[])
              : []
          }
        : mode === "legacy_macro"
          ? {
              ds_code: item.ds_code,
              sql_template: item.sql_template || "",
              params: Array.isArray(fm.params) ? fm.params : [],
              outputs: Array.isArray(fm.outputs) ? fm.outputs : []
            }
          : null),
    contract_config: contractCfg,
    params: (Array.isArray(fm.params) ? fm.params : []).map((p, idx) => ({
      param: p.param || "",
      std_item: p.std_item || "",
      desc: p.desc || "",
      seq: p.seq ?? idx + 1,
      required: Boolean(p.required),
      default_value: p.default_value || ""
    })),
    outputs: (Array.isArray(fm.outputs) ? fm.outputs : []).map((o) => ({
      column: o.column || "",
      std_item: o.std_item || "",
      desc: o.desc || ""
    }))
  };
}

export function serializeFormSnapshot(form: DatasetFormState): string {
  return JSON.stringify({
    dataset_code: form.dataset_code,
    dataset_name: form.dataset_name,
    ds_code: form.ds_code,
    sql_template: form.sql_template,
    effective_from: form.effective_from,
    is_enabled: form.is_enabled,
    legacy_code: form.legacy_code,
    desc: form.desc,
    query_class: form.query_class,
    visit_scope: form.visit_scope,
    is_xml: form.is_xml,
    plugin_file: form.plugin_file,
    class_name: form.class_name,
    domain: form.domain,
    category_code: form.category_code,
    intake_mode: form.intake_mode,
    query_role: form.query_role,
    parent_dataset_code: form.parent_dataset_code,
    is_builtin: form.is_builtin,
    is_code_table: form.is_code_table,
    local_bound: form.local_bound,
    mapping_spec: form.mapping_spec,
    contract_code: form.contract_code,
    select_fields: form.select_fields,
    contract_filters: form.contract_filters,
    contract_order_by: form.contract_order_by,
    contract_limit_rows: form.contract_limit_rows,
    calc_spec: form.calc_spec,
    params: form.params,
    outputs: form.outputs
  });
}
