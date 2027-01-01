import { apiFetch } from "../../lib/api";
import { formatLocalDate } from "../../lib/datetime";

export type CanonicalCatalogType = string;

export interface CatalogTargetTypeItem {
  code: string;
  label: string;
  short_label: string;
  pill_cls: string;
  sort_order: number;
  is_builtin: boolean;
  is_active: boolean;
  description: string;
  std_item_count?: number;
  mapping_count?: number;
  category_count?: number;
}

export interface CategoryRuleItem {
  binding_id: number;
  rule_id: number;
  rule_code: string;
  rule_name: string;
  severity: string;
  rule_status?: string;
  bound_category_code: string;
  bound_category_name: string;
  is_inherited: boolean;
}

export interface CategoryBreadcrumb {
  category_code: string;
  category_name: string;
  level: number;
  catalog_type: string;
}

export interface CategoryRulesRes {
  category_code: string;
  category_name: string;
  breadcrumbs: CategoryBreadcrumb[];
  direct_rules: CategoryRuleItem[];
  inherited_rules: CategoryRuleItem[];
  all_rules: CategoryRuleItem[];
}

export interface SmartCandidate {
  std_item_id?: number | null;
  catalog_type?: string | null;
  canonical_catalog_type?: string | null;
  std_code: string | null;
  insur_code: string | null;
  rule_std_code?: string | null;
  national_insur_code?: string | null;
  item_name: string;
  generic_name?: string | null;
  spec: string | null;
  dosage_form?: string | null;
  category_code?: string | null;
  category_name?: string | null;
  effective_rule_count?: number;
  category_rules?: CategoryRuleItem[];
  matched_rule_count?: number;
  matched_rules_preview?: Array<{
    rule_id: number;
    rule_code: string;
    rule_name: string;
    severity: string;
  }>;
  bridged_std_codes?: string[];
  item_group_count?: number;
  match_reasons?: string[];
  score: string;
  source: string;
}

export interface SmartMapRes {
  vector_deploy_mode?: string;
  vector_index_state?: string;
  fallback_used: boolean;
  fallback_reason: string | null;
  latency_ms?: number;
  pg_trgm_candidates: SmartCandidate[];
  ai_candidates: SmartCandidate[];
}

export interface CatalogMappingItem {
  id: number | null;
  source_ds_code?: string;
  catalog_type: string;
  canonical_catalog_type: string;
  is_legacy_type?: boolean;
  his_item_code: string;
  his_item_name: string;
  his_spec: string | null;
  std_code: string | null;
  insur_code: string | null;
  std_name: string | null;
  std_category_code?: string | null;
  std_category_name?: string | null;
  his_category_code?: string | null;
  his_category_name?: string | null;
  category_attrs?: {
    insur_class?: string;
    insur_class_label?: string;
    add_fee_class?: string;
    group_class?: string;
    same_class_code?: string;
    dosage_form?: string;
    [key: string]: unknown;
  };
  effective_rule_count?: number;
  matched_rule_count?: number;
  bridged_std_codes?: string[];
  item_group_count?: number;
  match_source: string;
  confidence: string;
  status: string;
  actor_id?: string | null;
  actor_name_snapshot?: string | null;
  updated_at?: string | null;
}

export interface MappingFacets {
  all_total: number;
  todo_count: number;
  high_confidence_count: number;
  confirmed_count: number;
  by_catalog: Record<string, number>;
}

export interface ExcludeMaterialRow {
  id?: number;
  charge_code?: string;
  charge_name?: string | null;
  material_code: string;
  material_name: string;
  max_qty: string | null;
  max_price: string | null;
}

export interface ExcludeMaterialSuggestion {
  material_code: string;
  material_name: string;
  source_charge_code: string;
  source_charge_name: string;
}

export interface StdCategoryItem {
  id: number;
  catalog_type: string;
  canonical_catalog_type: string;
  category_code: string;
  category_name: string;
  parent_code: string | null;
  level: number;
  sort_order?: number;
  std_item_count?: number;
  subtree_std_item_count?: number;
  mapped_count?: number;
  direct_rule_count?: number;
  effective_rule_count?: number;
}

export interface StdCatalogItem {
  id: number;
  catalog_type: string;
  canonical_catalog_type: string;
  std_code: string;
  insur_code: string | null;
  rule_std_code: string | null;
  national_insur_code: string | null;
  item_name: string;
  generic_name: string | null;
  dosage_form: string | null;
  spec: string | null;
  unit: string | null;
  manufacturer: string | null;
  category_code: string | null;
  category_name?: string | null;
  effective_rule_count?: number;
  ref_price: string;
  limit_scope_text: string | null;
  attributes?: Record<string, unknown>;
  is_active?: boolean;
  his_mapped_count: number;
}

export interface HisSourceSummary {
  source_ds_code: string;
  ds_name: string;
  total: number;
  auto_confirmed: number;
  manual_confirmed: number;
  confirmed_count: number;
  todo_count: number;
  high_confidence_count: number;
  completion_pct: number;
  by_catalog?: Record<string, number>;
}

export interface ImportHisRow {
  source_ds_code?: string | null;
  catalog_type: string;
  his_item_code: string;
  his_item_name: string;
  his_spec: string | null;
  his_insur_code: string | null;
  his_std_code: string | null;
}

export interface BatchImportRes {
  ok: boolean;
  detail?: string;
  total: number;
  created: number;
  updated: number;
  skipped: number;
  l1_auto_confirmed: number;
  l2_high_conf: number;
  l3_candidate: number;
  l4_unmapped: number;
}

export interface HisCatalogContractSlot {
  contract_code: string;
  source_table: string;
  cursor_field: string | null;
  covered_catalog_types: string[];
}

export interface HisCatalogMatrixEntry {
  ds_code: string;
  ds_name: string;
  db_type: string;
  contracts: HisCatalogContractSlot[];
  covered_catalog_types: string[];
}

export interface HisCatalogConflict {
  catalog_type: string;
  ds_codes: string[];
  authoritative_ds_code?: string | null;
}

export interface HisLibraryPrefs {
  disease_pass_through: boolean;
  operation_pass_through: boolean;
  shared_his_mode: "independent" | "inherit_parent";
  auth_sources: Record<string, string>;
}

export interface HisCatalogCountSummary {
  total: number;
  confirmed: number;
  todo: number;
  high: number;
  completion_pct: number;
}

export interface HisCategoryTreeNode {
  code: string;
  name: string;
  count: number;
}

export interface HisOrgDeptItem {
  id: number;
  dept_code: string;
  dept_name: string;
  dept_type: string;
  his_dept_code: string | null;
  status: string;
}

export interface HisMetadataDictGroup {
  key: string;
  name: string;
  contract_code: string;
  field: string;
  configured: boolean;
  source_column: string | null;
  source_table: string;
  pairs: Array<{ std: string; raw: string[] }>;
}

export interface HisLibraryOverviewRes {
  prefs: HisLibraryPrefs;
  sync_status: HisSyncStatusRes;
  counts_by_catalog: Record<string, HisCatalogCountSummary>;
  his_categories_by_catalog: Record<string, HisCategoryTreeNode[]>;
  consortium: {
    tenant_org_id: string;
    parent_org_code: string | null;
    org_level: string;
    std_catalog_owner: string;
    golden_mapping_count: number;
  };
  org_dept: {
    configured: boolean;
    ds_code: string;
    source_table: string;
    total_count: number;
    mapped_count: number;
    items: HisOrgDeptItem[];
  };
  metadata_dicts: HisMetadataDictGroup[];
}

export interface HisDeptSyncRes {
  ok: boolean;
  configured: boolean;
  ds_code?: string;
  created: number;
  updated: number;
  total: number;
  detail: string;
}

export interface HisSyncTaskRes {
  ok?: boolean;
  task_id: string;
  tenant_org_id: string;
  status: "running" | "cancelling" | "completed" | "failed" | "cancelled" | string;
  stage: string;
  batches_fetched: number;
  fetched_total: number;
  total: number;
  created: number;
  updated: number;
  l1_auto_confirmed: number;
  l2_high_conf: number;
  l4_unmapped: number;
  result: HisSyncRunRes | null;
  error: string | null;
  created_at: string;
  updated_at: string;
}

export interface HisSyncStatusRes {
  configured: boolean;
  contract_code: string;
  ds_code: string | null;
  ds_name: string;
  db_type: string;
  source_table: string;
  cursor_field: string | null;
  mapped_fields: string[];
  last_sync: {
    event_type: string;
    created_at: string | null;
    actor_name: string | null;
    ds_code: string | null;
    detail: string | null;
    total: number | null;
    truncated: boolean;
  } | null;
  matrix?: HisCatalogMatrixEntry[];
  conflicts?: HisCatalogConflict[];
}

export interface HisSyncPreviewItem {
  catalog_type: string;
  his_item_code: string;
  his_item_name: string;
  his_spec: string | null;
  his_fee_item_id: string | null;
  his_insur_code: string | null;
  insur_class: string | null;
  biz_class: string | null;
  sub_class: string | null;
  match_level: string;
  match_source: string;
  confidence: string;
  std_code: string | null;
  std_name: string | null;
  matched_insur_code: string | null;
}

export interface HisSyncPreviewRes {
  ok: boolean;
  configured: boolean;
  contract_code: string;
  ds_code?: string | null;
  ds_name?: string;
  db_type?: string;
  source_table?: string;
  cursor_field?: string | null;
  cursor_unique_ok?: boolean | null;
  source_total_estimate?: number | null;
  sample_count?: number;
  insur_code_fill_rate?: number;
  fee_id_fill_rate?: number;
  insur_class_fill_rate?: number;
  sample_l1_count?: number;
  sample_l2_count?: number;
  sample_l4_count?: number;
  by_catalog?: Record<string, number>;
  warnings?: string[];
  sample_items: HisSyncPreviewItem[];
  detail?: string;
}

export interface HisSyncRunRes extends BatchImportRes {
  contract_code?: string;
  ds_code?: string | null;
  batches_fetched?: number;
  fetched_total?: number;
  has_more?: boolean;
  truncated?: boolean;
  next_cursor?: string | null;
  by_catalog?: Record<string, number>;
  duration_ms?: number;
  update_mode?: string;
}

export interface HisResetRes {
  ok: boolean;
  mode: "reinit" | "clear_only" | string;
  ds_code: string;
  aborted_reason?: string;
  fetched_total?: number;
  has_more?: boolean;
  truncated?: boolean;
  next_cursor?: string | null;
  deleted_count?: number;
  preserved_count?: number;
  created?: number;
  inherited_confirmed_count?: number;
  l1_auto_confirmed?: number;
  l2_high_conf?: number;
  l4_unmapped?: number;
  by_catalog?: Record<string, number>;
  duration_ms?: number;
  detail?: string;
}

export type ImportTargetType =
  | "his"
  | "std_drug"
  | "std_herb"
  | "std_material"
  | "std_charge"
  | "std_disease"
  | "std_operation"
  | "std_category"
  | "rule_group";

export interface ImportFieldDef {
  key: string;
  label: string;
  required: boolean;
  hint: string;
}

export interface ImportProfileItem {
  scope_code: string;
  target: ImportTargetType | string;
  profile_name: string;
  column_mapping: Record<string, string>;
  options: Record<string, unknown>;
  updated_at?: string | null;
}

export interface ImportInspectRes {
  ok: boolean;
  upload_token: string;
  filename: string;
  effective_filename: string;
  target: ImportTargetType;
  target_label: string;
  file_type: string;
  encoding: string;
  delimiter: string;
  sheets: string[];
  selected_sheet: string | null;
  header_row: number;
  total_rows: number;
  headers: string[];
  preview_rows: string[][];
  fields: ImportFieldDef[];
  suggested_mapping: Record<string, string>;
  profiles: ImportProfileItem[];
}

export interface ImportImpactItem {
  mapping_id: number;
  source_ds_code: string;
  his_item_code: string;
  his_item_name: string;
  std_code: string | null;
  insur_code: string | null;
  impact_type: "deactivated_std" | "category_changed" | "name_changed" | string;
  impact_label: string;
  old_value: string;
  new_value: string;
}

export interface ImportRunResult {
  ok: boolean;
  dry_run: boolean;
  target: ImportTargetType;
  catalog_type?: string;
  import_mode?: string;
  filename?: string;
  total_rows: number;
  valid_rows: number;
  created: number;
  updated: number;
  protected_skipped?: number;
  unchanged?: number;
  deactivated?: number;
  new_his_fee_categories?: number;
  exclude_material_pairs?: number;
  l1_auto_confirmed?: number;
  l2_high_conf?: number;
  l3_candidate?: number;
  l4_unmapped?: number;
  legacy_confirmed?: number;
  error_count: number;
  impact_count?: number;
  impact_items?: ImportImpactItem[];
  impact_report_token?: string | null;
  error_report_token?: string | null;
  preview_samples?: Array<Record<string, unknown>>;
  error_samples?: Array<{ row_no: number; code: string; name: string; reason: string }>;
}

export interface ImportJobRes {
  job_id: string;
  tenant_org_id?: string;
  target: ImportTargetType;
  filename: string;
  status: "running" | "completed" | "failed";
  total_rows: number;
  processed_rows: number;
  progress_pct: number;
  result: ImportRunResult | null;
  error: string | null;
  created_at?: number;
  finished_at?: number | null;
}

export interface ImportHistoryItem {
  id: number;
  event_type: string;
  target: string;
  target_label: string;
  catalog_type?: string | null;
  import_mode?: string | null;
  source_ds_code?: string | null;
  filename?: string | null;
  stats: Record<string, number>;
  impact_items: ImportImpactItem[];
  actor_id?: string | null;
  actor_name?: string | null;
  created_at?: string | null;
}

export const STD_IMPORT_PRESETS: Array<{
  target: Exclude<ImportTargetType, "his">;
  title: string;
  desc: string;
}> = [
  { target: "std_drug", title: "国家药品目录", desc: "27位国码与14位规则码自动对齐" },
  { target: "std_herb", title: "中药饮片 / 颗粒", desc: "自动识别 □ 单味不予支付标识" },
  { target: "std_material", title: "国家医用耗材", desc: "按 C 码前缀自动挂接耗材树" },
  { target: "std_charge", title: "省级诊疗 / 服务", desc: "同步解析「除外内容」耗材关联" },
  { target: "std_disease", title: "ICD-10 疾病诊断", desc: "按 3 位类目前缀自动挂接树" },
  { target: "std_operation", title: "ICD-9 手术操作", desc: "按 4/2 位编码前缀自动挂接树" },
  { target: "std_category", title: "标准分类树", desc: "批量维护分类层级与环路校验" },
  { target: "rule_group", title: "控费业务分组", desc: "重复开药/排斥/同切口/限价分组" }
];

export interface ItemGroupSummary {
  code: string;
  label: string;
  desc: string;
  group_count: number;
  member_count: number;
  active_group_count: number;
}

export interface ItemGroupHeader {
  group_type: string;
  group_type_label: string;
  group_key: string;
  group_name: string;
  member_count: number;
  effective_from: string;
  effective_to: string;
  is_active: boolean;
  rule_tier?: string;
  rule_tier_label?: string;
  region_pack?: string | null;
  region_pack_name?: string | null;
  overrides_group_key?: string | null;
  sample_members: Array<{ item_code: string; item_name: string }>;
}

export interface ItemGroupMember {
  id: number;
  group_type: string;
  group_key: string;
  group_name: string;
  item_code: string;
  item_name: string;
  item_category?: string | null;
  member_role: string;
  hierarchy_meta: Record<string, unknown>;
  effective_from: string;
  effective_to: string;
  is_active: boolean;
}

export interface ItemGroupBadge {
  group_type: string;
  group_type_label: string;
  group_key: string;
  group_name: string;
  member_role: string;
}

export const CAT_PILLS: Array<{ label: string; value: "" | CanonicalCatalogType }> = [
  { label: "全部", value: "" },
  { label: "药品", value: "drug" },
  { label: "耗材 NMPA", value: "material" },
  { label: "诊疗收费", value: "charge" },
  { label: "疾病 ICD", value: "disease" },
  { label: "手术操作", value: "operation" }
];

export const FORM_CATALOG_OPTIONS: Array<{ value: CanonicalCatalogType; label: string }> = [
  { value: "drug", label: "药品 (drug)" },
  { value: "material", label: "耗材 NMPA (material)" },
  { value: "charge", label: "诊疗收费 (charge)" },
  { value: "disease", label: "疾病 ICD (disease)" },
  { value: "operation", label: "手术操作 (operation)" }
];

export const DRUG_SUBSCOPES: Array<{ code: string; label: string }> = [
  { code: "drug", label: "药监全库" },
  { code: "drug_yb", label: "医保药品" },
  { code: "herb_yb", label: "中药饮片" }
];

export const CAT_BADGE_META: Record<string, { label: string; cls: string }> = {
  drug: { label: "药品", cls: "pill-blue" },
  drug_yb: { label: "医保药", cls: "pill-blue" },
  herb_yb: { label: "饮片", cls: "pill-green" },
  material: { label: "耗材", cls: "pill-amber" },
  charge: { label: "诊疗", cls: "pill-green" },
  disease: { label: "疾病", cls: "pill-red" },
  operation: { label: "手术", cls: "pill-purple" },
  his_fee: { label: "院内收费", cls: "pill-gray" }
};

export const INSUR_CLASS_OPTIONS: Array<{ value: string; label: string; cls: string }> = [
  { value: "1", label: "甲类", cls: "pill-green" },
  { value: "2", label: "乙类", cls: "pill-blue" },
  { value: "3", label: "丙类", cls: "pill-amber" }
];

export function formatInsurClassBadge(attrs?: CatalogMappingItem["category_attrs"]): { label: string; cls: string } | null {
  const ic = String(attrs?.insur_class || "").trim();
  if (!ic) return null;
  const hit = INSUR_CLASS_OPTIONS.find((x) => x.value === ic || x.label === ic || x.label.startsWith(ic));
  if (hit) return { label: hit.label, cls: hit.cls };
  return { label: String(attrs?.insur_class_label || ic), cls: "pill-gray" };
}

export function isTodoStatus(status: string): boolean {
  return status === "pending" || status === "candidate" || status === "unmapped";
}

export const PILL_COLOR_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "pill-blue", label: "蓝色" },
  { value: "pill-amber", label: "琥珀" },
  { value: "pill-green", label: "翠绿" },
  { value: "pill-red", label: "珊瑚红" },
  { value: "pill-purple", label: "紫罗兰" },
  { value: "pill-gray", label: "中性灰" }
];

export const BUILTIN_CATALOG_TYPE_ITEMS: CatalogTargetTypeItem[] = [
  { code: "drug", label: "药品 (drug)", short_label: "药品", pill_cls: "pill-blue", sort_order: 10, is_builtin: true, is_active: true, description: "国家医保药品 / 药监全库 / 中药饮片" },
  { code: "material", label: "耗材 NMPA (material)", short_label: "耗材", pill_cls: "pill-amber", sort_order: 20, is_builtin: true, is_active: true, description: "国家医用耗材分类与代码 (C码)" },
  { code: "charge", label: "诊疗收费 (charge)", short_label: "诊疗", pill_cls: "pill-green", sort_order: 30, is_builtin: true, is_active: true, description: "省级医疗服务价格项目与诊疗项目" },
  { code: "disease", label: "疾病 ICD (disease)", short_label: "疾病", pill_cls: "pill-red", sort_order: 40, is_builtin: true, is_active: true, description: "ICD-10 临床版 / 医保版疾病诊断" },
  { code: "operation", label: "手术操作 (operation)", short_label: "手术", pill_cls: "pill-purple", sort_order: 50, is_builtin: true, is_active: true, description: "ICD-9-CM-3 手术与操作编码" }
];

export async function fetchCatalogTargetTypes(includeInactive = true): Promise<CatalogTargetTypeItem[]> {
  try {
    const res = await apiFetch<{ items: CatalogTargetTypeItem[] }>(
      `/api/v1/catalog/catalog-types?include_inactive=${includeInactive ? "true" : "false"}`
    );
    if (Array.isArray(res.items) && res.items.length > 0) {
      return res.items;
    }
  } catch {
    // offline fallback to built-ins
  }
  return BUILTIN_CATALOG_TYPE_ITEMS;
}

export function getCatalogBadgeMeta(
  code: string | null | undefined,
  customTypes?: CatalogTargetTypeItem[]
): { label: string; cls: string } {
  const k = (code || "").trim().toLowerCase();
  if (customTypes && customTypes.length > 0) {
    const hit = customTypes.find((t) => t.code === k);
    if (hit) return { label: hit.short_label || hit.label, cls: hit.pill_cls || "pill-gray" };
  }
  return CAT_BADGE_META[k] || { label: k || "未知", cls: "pill-gray" };
}

export function normalizeCanonicalCat(raw: string | null | undefined): CanonicalCatalogType {
  const k = (raw || "").trim().toLowerCase();
  if (!k) return "charge";
  if (k === "1" || k === "drug" || k === "drug_yb" || k === "herb_yb") return "drug";
  if (k === "2" || k === "charge") return "charge";
  if (k === "3" || k === "material" || k === "auto_legacy" || k === "material_scope") return "material";
  if (k === "disease" || k === "icd" || k === "icd10") return "disease";
  if (k === "operation" || k === "surgery" || k === "icd9") return "operation";
  return k;
}

export function getAlignedTargetCodes(cand: {
  catalog_type?: string | null;
  std_code?: string | null;
  insur_code?: string | null;
  rule_std_code?: string | null;
  national_insur_code?: string | null;
}): { std_code: string; insur_code: string } {
  if (cand.rule_std_code || cand.national_insur_code) {
    return {
      std_code: cand.rule_std_code || cand.std_code || "",
      insur_code: cand.national_insur_code || cand.insur_code || ""
    };
  }
  const sc = (cand.std_code || "").trim();
  const ic = (cand.insur_code || "").trim();
  const canon = normalizeCanonicalCat(cand.catalog_type);
  if (canon === "drug" && sc.length >= 20 && ic.length > 0 && ic.length < sc.length && sc.startsWith(ic)) {
    return { std_code: ic, insur_code: sc };
  }
  return { std_code: sc, insur_code: ic };
}

export function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

export function parseCatalogImportText(rawText: string): ImportHisRow[] {
  const lines = rawText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const delimiter = lines[0].includes("\t") ? "\t" : ",";
  const firstCells = parseCsvLine(lines[0], delimiter);
  const headerLower = firstCells.map((c) => c.toLowerCase());
  const hasHeader = headerLower.some((h) =>
    ["code", "his_item_code", "院内编码", "机构编码", "项目编码", "name", "his_item_name", "院内名称", "项目名称"].some(
      (kw) => h.includes(kw)
    )
  );

  const findCol = (candidates: string[], fallbackIdx: number): number => {
    if (!hasHeader) return fallbackIdx;
    const idx = headerLower.findIndex((h) => candidates.some((c) => h.includes(c)));
    return idx >= 0 ? idx : fallbackIdx;
  };

  const idxCat = hasHeader ? findCol(["catalog", "分类", "目录", "类别", "type"], -1) : -1;
  const idxCode = findCol(["his_item_code", "院内编码", "机构编码", "项目编码", "item_code", "code"], 0);
  const idxName = findCol(["his_item_name", "院内名称", "机构名称", "项目名称", "item_name", "name"], 1);
  const idxSpec = hasHeader ? findCol(["his_spec", "spec", "规格"], 2) : 2;
  const idxInsur = hasHeader ? findCol(["insur", "医保码", "医保编码", "国码", "贯标"], 3) : 3;
  const idxStd = hasHeader ? findCol(["std_code", "标准码", "标准编码"], 4) : 4;

  const dataLines = hasHeader ? lines.slice(1) : lines;
  const parsed: ImportHisRow[] = [];
  for (const line of dataLines) {
    const cols = parseCsvLine(line, delimiter);
    const code = (cols[idxCode] || "").trim();
    const name = (cols[idxName] || "").trim();
    if (!code || !name) continue;
    const rawCat = idxCat >= 0 ? (cols[idxCat] || "charge").trim() : "charge";
    parsed.push({
      catalog_type: normalizeCanonicalCat(rawCat),
      his_item_code: code,
      his_item_name: name,
      his_spec: (cols[idxSpec] || "").trim() || null,
      his_insur_code: (cols[idxInsur] || "").trim() || null,
      his_std_code: (cols[idxStd] || "").trim() || null
    });
  }
  return parsed;
}

export function exportMappingsCsv(rows: CatalogMappingItem[]): void {
  const headers = [
    "来源 HIS (source_ds_code)",
    "目录大类",
    "院内编码(HIS)",
    "院内名称",
    "规格",
    "规则标准码(std_code)",
    "国家医保贯标码(insur_code)",
    "标准名称",
    "匹配来源",
    "置信度",
    "状态",
    "审核人"
  ];
  const escCsv = (val: unknown) => {
    const s = String(val ?? "");
    return /[,"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const body = rows.map((r) =>
    [
      r.source_ds_code || "DEFAULT",
      r.canonical_catalog_type || normalizeCanonicalCat(r.catalog_type),
      r.his_item_code,
      r.his_item_name,
      r.his_spec || "",
      r.std_code || "",
      r.insur_code || "",
      r.std_name || "",
      r.match_source,
      r.confidence,
      r.status,
      r.actor_name_snapshot || ""
    ]
      .map(escCsv)
      .join(",")
  );
  const csv = "\uFEFF" + [headers.join(","), ...body].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `his_catalog_mappings_${formatLocalDate(new Date())}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export interface StdCodeBridgeItem {
  scope_code: string;
  source_code: string;
  source_name: string;
  target_code: string;
  target_name: string;
  catalog_type: string;
  direction: "bidirectional" | "forward";
  source_label: string;
  policy_ref: string;
  is_active: boolean;
  is_inherited: boolean;
  local_overridden: boolean;
  updated_at: string;
  updated_by: string;
  source_rule_count: number;
  target_rule_count: number;
  mapped_his_count: number;
}

export interface StdCodeBridgeListRes {
  items: StdCodeBridgeItem[];
  total: number;
  page: number;
  page_size: number;
  summary: {
    total_bridge_count: number;
    active_bridge_count: number;
    bridged_rule_count: number;
    total_01_bindings: number;
  };
}

export interface StdCodeBridgeLookupHit extends StdCodeBridgeItem {
  matched_side: "source" | "target";
  peer_code: string;
  peer_name: string;
  peer_rule_count: number;
}

export interface StdCodeBridgeLookupRes {
  code: string;
  items: StdCodeBridgeLookupHit[];
}

export interface StdCodeBridgeImportPreviewRes {
  dry_run: boolean;
  total_rows: number;
  valid_count: number;
  error_count: number;
  written_count: number;
  errors: Array<{ row_no: number; reason: string; source_code: string; target_code: string }>;
  preview: Array<{
    row_no: number;
    source_code: string;
    source_name: string;
    target_code: string;
    target_name: string;
    catalog_type: string;
    direction: string;
    policy_ref: string;
    source_in_std: boolean;
    target_in_std: boolean;
    source_rule_count: number;
    target_rule_count: number;
    mapped_his_count: number;
  }>;
}

export interface RuleUnmappedBoundRule {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  severity: string;
  rule_track?: string;
}

export interface RuleUnmappedItem {
  item_code: string;
  std_code: string | null;
  insur_code: string | null;
  rule_std_code: string | null;
  national_insur_code: string | null;
  item_name: string;
  spec: string | null;
  unit: string | null;
  ref_price: string | null;
  catalog_type: string;
  category_code: string | null;
  category_name: string | null;
  in_std_catalog: boolean;
  pending_mapping_count: number;
  rule_count: number;
  highest_severity: string;
  rules: RuleUnmappedBoundRule[];
}

export interface RuleUnmappedResponse {
  total: number;
  total_rule_bound_items: number;
  total_unmapped: number;
  by_catalog: Record<string, number>;
  by_severity: Record<string, number>;
  items: RuleUnmappedItem[];
}

export interface TodoBucketCounts {
  all: number;
  high: number;
  candidate: number;
  unmatched: number;
}

export interface PresetStdTarget {
  std_code?: string | null;
  insur_code?: string | null;
  std_name?: string | null;
  std_category_code?: string | null;
  catalog_type?: string | null;
}

export interface RuleUnmappedHisCandidate {
  origin: "item_mapping" | "unmapped_charge";
  mapping_id: number | null;
  source_ds_code: string;
  catalog_type: string;
  canonical_catalog_type: string;
  his_item_code: string;
  his_item_name: string;
  his_spec: string | null;
  status: string;
  current_std_code: string | null;
  current_insur_code: string | null;
  current_std_name: string | null;
  current_alt_std_codes: string[];
  score: string;
  source: string;
  match_reasons: string[];
  recommended_action: "bind" | "bridge";
}

export interface RuleUnmappedSmartMapRes {
  item_code: string;
  item_name: string;
  ai_rerank_used: boolean;
  fallback_reason: string | null;
  candidates: RuleUnmappedHisCandidate[];
}

export interface ConfirmedMappingRuleItem {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  severity: string;
  rule_track: string;
  match_origin: "direct_item" | "bridged" | "category";
  matched_code: string;
}

export interface ConfirmedMappingDetailRes {
  mapping: CatalogMappingItem;
  std_item: {
    id: number;
    catalog_type: string;
    std_code: string;
    insur_code: string | null;
    item_name: string;
    generic_name: string | null;
    dosage_form: string | null;
    spec: string | null;
    unit: string | null;
    manufacturer?: string | null;
    ref_price: string | null;
    limit_scope_text: string | null;
    category_code: string | null;
    category_name: string | null;
  } | null;
  bridges: StdCodeBridgeLookupHit[];
  alt_std_codes: string[];
  effective_rules: ConfirmedMappingRuleItem[];
  item_groups: ItemGroupBadge[];
  excluded_materials: ExcludeMaterialRow[];
}
