import { apiFetch } from "../../lib/api";

export interface ApiDocField {
  name: string;
  type: string;
  required: boolean;
  default?: string;
  description?: string;
}

export interface ApiEndpointDocBundle {
  summary: string;
  description: string;
  auth_mode?: "external" | "jwt" | "public";
  auth_summary?: string;
  auth_headers?: Array<{ name: string; required: string; description: string }>;
  parameters: Array<{ name: string; in: string; required: boolean; type: string; description?: string }>;
  request_content_type: string;
  request_fields: ApiDocField[];
  sample_request?: unknown;
  responses: Array<{ status: string; description: string; fields?: ApiDocField[] }>;
  curl_example: string;
  doc_markdown: string;
}

export interface ApiCategoryMeta {
  code: string;
  label: string;
  description: string;
  sort_order: number;
  endpoint_count?: number;
  external_count?: number;
  business_count?: number;
  ops_count?: number;
  disabled_count?: number;
  calls_window?: number;
  errors_window?: number;
  slow_window?: number;
}

export interface ApiCatalogFacets {
  exposure_counts: Record<string, number>;
  category_counts: Record<string, number>;
}

export interface ExposureLevelMeta {
  code: "external" | "business" | "ops";
  label: string;
  description: string;
}

export interface ApiAuthorizedSystemBrief {
  app_id: string;
  system_name: string;
  system_type?: string;
  is_enabled: boolean;
}

export interface ApiClientSystemEndpointBrief {
  endpoint_key: string;
  method: string;
  path_template: string;
  display_name: string;
  category_code: string;
  category_label: string;
}

export interface ApiClientSystemItem {
  app_id: string;
  system_name: string;
  system_type: "his" | "esb" | "emr" | "insur" | "third_party";
  system_type_label: string;
  key_masked: string;
  is_enabled: boolean;
  contact: string;
  remark: string;
  bound_org_code?: string;
  source: string;
  created_at?: string | null;
  updated_at?: string | null;
  authorized_count: number;
  authorized_endpoints: ApiClientSystemEndpointBrief[];
}

export interface ApiClientSystemsResp {
  total: number;
  total_all: number;
  enabled_count: number;
  external_endpoint_count: number;
  unauthorized_external_count: number;
  system_types: Array<{ code: string; label: string }>;
  items: ApiClientSystemItem[];
}

export interface ApiEndpointItem {
  endpoint_key: string;
  method: string;
  path_template: string;
  operation_id: string;
  display_name: string;
  tags: string[];
  deprecated: boolean;
  protocol: string;
  category_code: string;
  category_label: string;
  exposure_level: "external" | "business" | "ops";
  is_enabled: boolean;
  is_protected: boolean;
  is_overridden?: boolean;
  log_level: "full" | "meta_only" | "error_only" | "off";
  sla_ms: number;
  rate_limit_qps: number;
  sample_request?: unknown;
  authorized_app_ids?: string[];
  authorized_systems?: ApiAuthorizedSystemBrief[];
  calls_24h?: number;
  errors_24h?: number;
  slow_24h?: number;
  p95_ms?: number;
  error_rate?: string;
  schema?: {
    summary?: string;
    description?: string;
    parameters?: Array<{ name: string; in: string; required: boolean; description?: string; schema?: unknown }>;
    request_body?: unknown;
    responses?: Record<string, { description?: string }>;
    tags?: string[];
  };
  doc?: ApiEndpointDocBundle;
}

export interface ApiRankItem {
  endpoint_key: string;
  display_name: string;
  category_code: string;
  exposure_level: string;
  calls: number;
  errors: number;
  slow: number;
  avg_ms: number;
  p95_ms: number;
  max_ms: number;
  error_rate: string;
}

export interface ApiOverviewResp {
  hours: number;
  total_endpoints: number;
  external_endpoints: number;
  business_endpoints: number;
  ops_endpoints: number;
  disabled_endpoints: number;
  client_systems_count?: number;
  enabled_systems_count?: number;
  unauthorized_external_count?: number;
  total_calls: number;
  success_calls: number;
  error_calls: number;
  slow_calls: number;
  success_rate: string;
  p50_ms: number;
  p95_ms: number;
  p99_ms: number;
  categories: ApiCategoryMeta[];
  top_slow: ApiRankItem[];
  top_errors: ApiRankItem[];
  hourly_trend: Array<{ bucket: string; total: number; errors: number; slow: number }>;
}

export type ApiLogSource = "http" | "audit_run" | "insur_txn" | "llm" | "patrol";

export interface ApiLogSummary {
  total: number;
  success_count: number;
  failed_count: number;
  status_2xx: number;
  status_4xx: number;
  status_5xx: number;
  slow_count: number;
  success_rate: string;
  avg_ms: number;
  p95_ms: number;
  max_ms: number;
}

export interface ApiLogTimelineBucket {
  bucket: string;
  total: number;
  errors: number;
  slow: number;
}

export interface ApiLogsResp {
  total: number;
  page: number;
  page_size: number;
  items: ApiLogRow[];
  summary?: ApiLogSummary;
  timeline?: ApiLogTimelineBucket[];
}

export interface AuditRunLogItem {
  id: number;
  source: "audit_run";
  encounter_id: number | null;
  scene: string;
  decision: string;
  rule_hit_count: number;
  latency_ms: number;
  legacy_run_id?: string | null;
  created_at: string | null;
}

export interface InsurTxnLogItem {
  id: number;
  source: "insur_txn";
  txn_code: string;
  idempotency_key: string;
  encounter_id: number | null;
  status: string;
  total_amount: string;
  request_preview: string;
  response_preview: string;
  error_message: string;
  created_at: string | null;
}

export interface LlmLogItem {
  id: number;
  source: "llm";
  scene_code: string;
  provider_code: string;
  model_name: string;
  deid_applied: boolean;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  status: string;
  request_masked_preview: string;
  error_message: string;
  created_at: string | null;
}

export interface PatrolLogItem {
  id: number;
  source: "patrol";
  event_type: string;
  job_type: string;
  encounter_id: number | null;
  visit_no: string;
  dry_run: boolean;
  scanned: number;
  checked_encounters: number;
  total_findings: number;
  written_off_count: number;
  failed: number;
  sql_error_count: number;
  duration_ms: number;
  skipped_reason: string;
  error_message: string;
  actor_id: string;
  actor_name: string;
  summary: Record<string, unknown>;
  created_at: string | null;
}

export type MultiSourceLogItem = AuditRunLogItem | InsurTxnLogItem | LlmLogItem | PatrolLogItem;

export interface MultiSourceLogsResp {
  source: Exclude<ApiLogSource, "http">;
  total: number;
  page: number;
  page_size: number;
  items: Array<Record<string, unknown>>;
  summary?: Record<string, unknown>;
}

export interface RuleChainEvidenceItem {
  node_type: string;
  field: string;
  field_cn: string;
  term_name: string;
  label: string;
  source: string;
  detail_raw: string;
  detail_cn: string;
  pattern: string;
}

export interface RuleChainFinding {
  finding_id: number;
  rule_id: number | null;
  rule_code: string;
  rule_name: string;
  rule_track: string;
  rule_track_cn: string;
  severity: string;
  severity_cn: string;
  item_code: string;
  item_name: string;
  violation_amount: string;
  deduct_amount: string;
  rule_memo_cn: string;
  insur_memo: string;
  trace_summary_cn: string;
  exemption_note_cn: string;
  evidence_items: RuleChainEvidenceItem[];
  is_written_off: boolean;
  handle_method: string;
  disposition_cn: string;
  handled_at: string | null;
  handled_by: string;
  eval_trace: Record<string, unknown>;
}

export interface RuleChainAuditRun {
  id: number;
  encounter_id: number | null;
  visit_no: string;
  scene: string;
  scene_cn: string;
  decision: string;
  decision_cn: string;
  rule_hit_count: number;
  block_count: number;
  warn_count: number;
  latency_ms: number;
  legacy_run_id: string;
  created_at: string | null;
}

export interface RuleChainBundle {
  matched_by: "audit_run_id" | "response_busi_no" | "encounter_time_window" | "direct_run" | string;
  audit_run: RuleChainAuditRun;
  findings: RuleChainFinding[];
}

export interface ApiLogRow {
  id: number;
  created_at: string | null;
  encounter_id: number | null;
  actor_id: string | null;
  actor_name: string | null;
  trace_id: string;
  endpoint_key: string;
  category_code: string;
  exposure_level: string;
  method: string;
  raw_path: string;
  client_ip: string;
  visit_no: string;
  fn_code: string;
  http_status: number;
  biz_code: string;
  is_success: boolean;
  latency_ms: number;
  is_slow: boolean;
  error_message: string;
  audit_run_id?: number | null;
  audit_scene?: string;
  audit_decision?: string;
  rule_hit_count?: number | null;
}

export interface ApiLogDetail extends ApiLogRow {
  query?: string;
  request_summary?: string;
  response_summary?: string;
  rule_chain?: RuleChainBundle | null;
  linked?: {
    audit_runs: Array<{ id: number; scene: string; decision: string; rule_hit_count: number; latency_ms: number; created_at: string | null }>;
    insur_txns: Array<{ id: number; txn_code: string; status: string; total_amount: string; created_at: string | null }>;
    llm_calls: Array<{ id: number; scene_code: string; model_name: string; status: string; latency_ms: number; deid_applied: boolean; created_at: string | null }>;
    biz_events: Array<{ id: number; event_type: string; actor_name: string | null; created_at: string | null }>;
  };
}

export interface DebugPreset {
  id: string;
  label: string;
  group: string;
  method: string;
  path: string;
  contentType: "application/json" | "application/xml";
  body: string;
  desc: string;
}

export const DEBUG_PRESETS: DebugPreset[] = [
  {
    id: "pre_order_json",
    label: "事前开单快通道 (FN1020)",
    group: "实时审核网关",
    method: "POST",
    path: "/api/v1/audit/pre-order",
    contentType: "application/json",
    desc: "原「临床合规智审 → 事前网关」已统一收编至此。",
    body: JSON.stringify(
      {
        visit_no: "TEST_001",
        primary_diag_code: "J18.9",
        items: [{ item_code: "D001", item_name: "人血白蛋白", qty: "1", unit_price: "420.00" }]
      },
      null,
      2
    )
  },
  {
    id: "his_post_front_xml",
    label: "HIS 事前校验 (XML)",
    group: "HIS 适配网关",
    method: "POST",
    path: "/api/compat/his/HISPostFront",
    contentType: "application/xml",
    desc: "标准 HIS 事前审方 XML 入参适配接口。",
    body: `<Root>
  <FNCode>1020</FNCode>
  <OrgCode>DEFAULT</OrgCode>
  <VisitNo>ZY20260001</VisitNo>
  <VisitType>20</VisitType>
  <DeptCode>CARDIO</DeptCode>
  <DiagCodes>J18.9</DiagCodes>
  <Items>
    <Item>
      <ItemCode>D001</ItemCode>
      <ItemName>人血白蛋白</ItemName>
      <Qty>1</Qty>
      <Price>420.00</Price>
    </Item>
  </Items>
</Root>`
  },
  {
    id: "his_gate_json",
    label: "统一 HIS 出院门禁",
    group: "实时审核网关",
    method: "POST",
    path: "/api/v1/audit/his-gate",
    contentType: "application/json",
    desc: "校验指定住院号是否允许出院/转科/结算。",
    body: JSON.stringify({ visit_no: "TEST_001", fn_code: "1010" }, null, 2)
  },
  {
    id: "his_pre_out_json",
    label: "HIS 预出院审核 (JSON)",
    group: "HIS 适配网关",
    method: "POST",
    path: "/api/compat/his/HISPostPreOut",
    contentType: "application/json",
    desc: "对应 ERuleJudgeType.PreOut 预出院阻断校验。",
    body: JSON.stringify(
      {
        FNCode: "1010",
        OrgCode: "DEFAULT",
        VisitNo: "ZY20260001",
        VisitType: "20",
        DeptCode: "RESP",
        DiagCodes: "J18.9",
        Items: []
      },
      null,
      2
    )
  },
  {
    id: "esb_ingest_json",
    label: "ESB 实时推送事件 (dry_run)",
    group: "ESB 推送网关",
    method: "POST",
    path: "/api/v1/his-bridge/esb/ingest/encounter",
    contentType: "application/json",
    desc: "默认 dry_run=true，仅校验标准化转换而不落库。",
    body: JSON.stringify(
      {
        event_id: "EVT_ENC_TEST_001",
        event_action: "UPSERT",
        dry_run: true,
        events: [{ visit_no: "ZY20260001", dept_code: "CARDIO", primary_diag_code: "I25.1" }]
      },
      null,
      2
    )
  },
  {
    id: "rules_ping_get",
    label: "确定性规则快通道探活",
    group: "运维探针",
    method: "GET",
    path: "/api/v1/rules/ping",
    contentType: "application/json",
    desc: "探测规则引擎 L1 确定性轨道连通性。",
    body: ""
  }
];

export const EXPOSURE_LABEL: Record<string, string> = {
  external: "L1 外部集成",
  business: "L2 业务 API",
  ops: "L3 运维探针"
};

export const LOG_LEVEL_LABEL: Record<string, string> = {
  full: "全量脱敏",
  meta_only: "仅元数据",
  error_only: "仅错误/慢请求",
  off: "不记录"
};

export function methodBadgeStyle(method: string): { bg: string; color: string } {
  const m = method.toUpperCase();
  if (m === "GET") return { bg: "#ECFDF5", color: "#047857" };
  if (m === "POST") return { bg: "#EFF6FF", color: "#1D4ED8" };
  if (m === "PUT" || m === "PATCH") return { bg: "#FFFBEB", color: "#B45309" };
  if (m === "DELETE") return { bg: "#FEF2F2", color: "#B91C1C" };
  return { bg: "#F1F5F9", color: "#475569" };
}

export interface ExportApiDocParams {
  export_scope: "all" | "selected" | "filtered";
  format: "markdown" | "openapi_json";
  categories?: string[];
  exposure_levels?: string[];
  endpoint_keys?: string[];
  include_details?: boolean;
}

export async function exportAndDownloadApiDocs(
  params: ExportApiDocParams,
  doDownload = true
): Promise<{ filename: string; endpoint_count: number; text: string; format: string }> {
  const res = await apiFetch<{
    format: string;
    filename: string;
    endpoint_count: number;
    content: string | Record<string, unknown>;
  }>("/api/v1/api-center/export-doc", {
    method: "POST",
    body: JSON.stringify(params)
  });
  const text = typeof res.content === "string" ? res.content : JSON.stringify(res.content, null, 2);
  if (doDownload) {
    const mime =
      params.format === "markdown"
        ? "text/markdown;charset=utf-8"
        : "application/json;charset=utf-8";
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = res.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
  return { filename: res.filename, endpoint_count: res.endpoint_count, text, format: res.format };
}
