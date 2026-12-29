export type ReviewRole = "auditor" | "doctor";
export type QueueScope = "active" | "archived" | "all";
export type QueueFilter = "all" | "high_risk" | "blocking" | "pre_discharge" | "appealing" | "readmission" | "pre_order";
export type BatchAction = "self_pay" | "appeal" | "dept_approve" | "approve" | "reject" | "revoke" | "apply_insur" | "to_insur";
export type PatientWorkflowAction =
  | "insur_approve"
  | "undo_insur_approve"
  | "pre_discharge"
  | "undo_pre_discharge"
  | "transfer_dept"
  | "undo_transfer_dept"
  | "inp_repeat";
export type CenterTab = "summary" | "special_approvals" | "drg_applies" | "detail" | "selfbill" | "budget" | "logs" | "sync";
export type WorkbenchSceneMode = "workbench" | "pre_order";
export type WorkflowModalMode =
  | "appeal"
  | "dept_approve"
  | "reject"
  | "pass"
  | "self_pay"
  | "apply_insur"
  | "pre_discharge"
  | "undo_pre_discharge"
  | "inp_repeat"
  | "pre_order_manual_pass";

export interface AppealAttachmentRow {
  id: number;
  attachment_id: string;
  finding_id: number | null;
  encounter_id: number | null;
  filename: string;
  content_type: string;
  size_bytes: number;
  category: string;
  note: string;
  uploaded_by: string;
  actor_id: string;
  created_at: string | null;
  download_url: string;
}

export interface AiAppealDraftResult {
  finding_id?: number;
  appeal_id?: number | null;
  ai_draft_reason: string;
  used_llm: boolean;
  wiki_grounded: boolean;
  missing_hard_evidence: boolean;
  evidence_warning?: string | null;
}

export interface HisSyncSummary {
  charges_live?: boolean;
  diagnoses_live?: boolean;
  diag_count?: number;
  emr_attempted?: boolean;
  emr_synced?: boolean;
  emr_new_docs?: number;
  emr_doc_count?: number;
  indicators_live?: boolean;
  degraded?: string[];
}

export interface VerifyFailedCondition {
  label: string;
  source: string;
  detail: string;
}

export interface VerifyFailureDetail {
  finding_id: number;
  item_code?: string | null;
  item_name?: string | null;
  rule_id?: number | null;
  rule_code?: string | null;
  rule_name?: string | null;
  severity: string;
  check_source: string;
  summary: string;
  actual_snapshot?: string | null;
  cross_source_hint?: string | null;
  action_hint?: string | null;
  failed_conditions?: VerifyFailedCondition[];
}

export interface VerifyFeedbackBanner {
  tone: "error" | "warn" | "ok";
  title: string;
  syncBadge: string;
  extraBadges: string[];
  failedDetails: VerifyFailureDetail[];
}

export interface VerifyFindingsResponse {
  encounter_id: number;
  scene: string;
  outcome: "his_refunded_deleted" | "passed" | "still_violating" | "partial";
  message: string;
  his_live: boolean;
  his_sync_summary?: HisSyncSummary | null;
  checked_count: number;
  refunded_item_codes: string[];
  written_off_count: number;
  passed_count: number;
  still_violating_count: number;
  insur_2302_cancelled: number;
  can_discharge: boolean | null;
  violation_messages: string[];
  failed_details?: VerifyFailureDetail[];
  latency_ms: number;
}

export interface PreOrderReverifyResponse {
  encounter_id: number;
  visit_no: string;
  outcome: "passed" | "partial" | "still_violating";
  message: string;
  his_live: boolean;
  his_fetch_summary: {
    his_live?: boolean;
    encounter_fetched?: boolean;
    diag_count?: number;
    charge_count?: number;
    order_count?: number;
    emr_doc_count?: number;
    emr_facts_extracted?: number;
    insur_reg_count?: number;
    degraded_contracts?: string[];
    error?: string | null;
  };
  checked_count: number;
  passed_count: number;
  still_violating_count: number;
  passed_finding_ids: number[];
  still_violating_finding_ids: number[];
  violation_messages: string[];
  failed_details?: VerifyFailureDetail[];
  latency_ms: number;
}

export interface PreOrderManualPassResponse {
  encounter_id: number;
  visit_no: string;
  processed: number;
  skipped: number;
  mark_self_pay?: boolean;
  handle_method?: string | null;
  handle_method_label?: string | null;
  passed_finding_ids: number[];
  appeal_ids: number[];
  self_pay_notice_ids?: number[];
  clearance_synced: boolean;
  message: string;
}

export interface PreOrderToInsurResponse {
  encounter_id: number;
  visit_no: string;
  processed: number;
  skipped: number;
  reverted_finding_ids: number[];
  appeal_ids: number[];
  revoked_notice_count: number;
  updated_charge_count: number;
  clearance_synced: boolean;
  handle_method?: string | null;
  handle_method_label?: string | null;
  his_writeback_status: string;
  message: string;
}

export interface SelfPayRevertToInsurResponse {
  encounter_id: number;
  visit_no: string;
  reverted_item_codes: string[];
  revoked_notice_count: number;
  updated_charge_count: number;
  updated_appeal_count: number;
  updated_pre_order_finding_count: number;
  handle_method?: string | null;
  handle_method_label?: string | null;
  his_writeback_status: string;
  message: string;
}

export interface ApprovalBadges {
  mid_appeal_pending?: number;
  dept_review_pending?: number;
  self_to_insur_pending?: number;
  fixed_appr_pending?: number;
  fixed_appr_approved?: number;
  repeat_hosp_pending?: number;
  repeat_hosp_approved?: number;
  special_item_pending?: number;
  special_item_approved?: number;
  drg_apply_pending?: number;
  drg_apply_approved?: number;
  self_pay_unsigned?: number;
  pre_order_force_pending?: number;
  pre_order_open?: number;
  pre_order_total?: number;
}

export interface ApprovalCategoryDef {
  key: string;
  label: string;
  color: string;
  bg: string;
  border: string;
  legacyRef: string;
}

export const APPROVAL_CATEGORIES: ApprovalCategoryDef[] = [
  { key: "mid_appeal", label: "事中明细申诉", color: "#2563EB", bg: "#EFF6FF", border: "#BFDBFE", legacyRef: "F006/F009" },
  { key: "self_to_insur", label: "自费转医保审批", color: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE", legacyRef: "F008" },
  { key: "pre_order_force", label: "事前强制执行审批", color: "#7C3AED", bg: "#F5F3FF", border: "#DDD6FE", legacyRef: "事前拦截" },
  { key: "fixed_appr", label: "固定费用免收审批", color: "#EA580C", bg: "#FFF7ED", border: "#FED7AA", legacyRef: "F018" },
  { key: "repeat_hospitalization", label: "15天重复住院审批", color: "#DC2626", bg: "#FEF2F2", border: "#FECACA", legacyRef: "重复住院" },
  { key: "special_item_quota", label: "耗材/限用药/病种特批", color: "#92400E", bg: "#FEF3C7", border: "#FDE68A", legacyRef: "特批备案" },
  { key: "drg_apply", label: "DRG高倍率/特例单议", color: "#059669", bg: "#ECFDF5", border: "#A7F3D0", legacyRef: "M008" },
  { key: "self_pay_notice", label: "自费告知书核验", color: "#D97706", bg: "#FFFBEB", border: "#FDE68A", legacyRef: "SelfBill" },
];

export const FIXED_CHARGE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: "100", label: "床位费" },
  { code: "101", label: "诊查费" },
  { code: "110", label: "护理费" },
  { code: "120", label: "常规治疗费" },
  { code: "130", label: "住院诊疗费" },
];

export interface EncounterSummary {
  encounter_id: number;
  visit_no: string;
  visit_type: string;
  patient_type: string;
  patient_name_masked: string;
  gender: string | null;
  age_years: number | null;
  dept_code: string;
  dept_name: string;
  doctor_name?: string;
  primary_diag_code: string | null;
  primary_diag_name: string | null;
  total_amount: string;
  is_zero_fee?: boolean;
  status: string;
  status_badge: string;
  blocked: boolean;
  finding_count: number;
  blocking_count?: number;
  self_pay_count?: number;
  unwritten_count?: number;
  open_appeal_count: number;
  pre_order_open_count?: number;
  pre_order_total_count?: number;
  violation_amount: string;
  admit_at?: string | null;
  discharge_at?: string | null;
  stay_days?: number | null;
  approval_badges?: ApprovalBadges;
}

export interface EncounterCounts {
  all: number;
  blocking: number;
  high_risk: number;
  pre_discharge: number;
  appealing: number;
  readmission: number;
  pre_order?: number;
}

export interface DrgApplyRow {
  id: number;
  apply_type: "high_multiplier" | "special_case" | "overrun_note" | "pay_by_day" | string;
  reason_text: string;
  status: string;
  approved_rate?: string | null;
  approved_fund?: string | null;
  insur_comment?: string | null;
  actor_name_snapshot?: string | null;
  reviewed_by_name?: string | null;
  created_at?: string | null;
}

export interface DeptOption {
  dept_code: string;
  dept_name: string;
  count: number;
}

export interface FindingAppeal {
  id: number;
  appeal_kind?: "mid_appeal" | "self_to_insur" | "pre_order_force" | string;
  status: string;
  doctor_reason: string | null;
  ai_draft_reason: string | null;
  auditor_comment: string | null;
  approved_quota_amount: string | null;
  approved_quota_qty?: string | null;
  sla_due_at?: string | null;
}

export interface EvalTraceNode {
  node_type?: string;
  result?: string;
  term_code?: string | null;
  term_name?: string | null;
  field?: string | null;
  detail?: string;
  elapsed_us?: number;
  children?: EvalTraceNode[];
}

export interface WikiBrief {
  page_id: number;
  title: string;
  authority_level: number;
  doc_no?: string | null;
  version?: number;
  summary?: string;
  evidence_hint?: string | null;
  alt_hint?: string | null;
}

export interface FindingWikiAssist {
  finding_id: number;
  item_code: string | null;
  item_name: string | null;
  rule_id: number | null;
  rule_code: string | null;
  policy_citations: Array<{
    wiki_page_id: number;
    title: string;
    authority_level: number;
    version: number;
    doc_no?: string | null;
    summary?: string | null;
    evidence_hint?: string | null;
    alt_hint?: string | null;
    citations: Array<{ id: number; raw_source_id: number; section_ref: string; quote_text: string }>;
  }>;
  evidence_gap: {
    missing_or_failed_nodes: Array<{ node_type: string; field: string; result: string; reason: string }>;
    ready_emr_facts: Array<{ fact_code: string; evidence_quote: string; extractor_type: string }>;
    evidence_hint: string | null;
    has_hard_gap: boolean;
  };
  precedents: {
    appeal_samples: Array<{
      appeal_id: number;
      status: string;
      doctor_reason_masked: string;
      auditor_comment_masked: string;
    }>;
    wiki_precedents: Array<{ wiki_page_id: number; title: string; summary: string }>;
  };
  disposal_guidance: {
    severity: string;
    requires_self_pay_notice: boolean;
    exclude_from_2301_suggested: boolean;
    strict_red_line: boolean;
    alt_hint: string | null;
    suggested_action: string;
  };
}

export interface WorkbenchDispositionItem {
  code: string;
  label: string;
  count: number;
}

export interface HisLatestSnapshot {
  status: "removed" | "self_pay" | "updated" | "unchanged" | string;
  source?: string | null;
  qty?: string | null;
  unit_price?: string | null;
  amount?: string | null;
  is_self_pay?: boolean;
  orig_qty?: string | null;
  order_sheet_no?: string | null;
  checked_at?: string | null;
}

export interface RuleAstTreeNode {
  kind: "and" | "or" | "not" | "leaf";
  node_type?: string;
  label?: string;
  field?: string | null;
  term_code?: string | null;
  term_name?: string | null;
  negated?: boolean;
  children?: RuleAstTreeNode[];
}

export interface WorkbenchRuleDetail {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  category_code?: string | null;
  rule_track: string;
  rule_kind: string;
  severity: string;
  status: string;
  rule_tier: string;
  rule_tier_label: string;
  region_pack?: string | null;
  visit_scopes: string[];
  visit_scope_labels: string[];
  patient_scopes: string[];
  patient_scope_labels: string[];
  scenes: string[];
  scene_labels: string[];
  dept_scope_mode: string;
  dept_scope_label: string;
  dept_scope_codes: string[];
  self_pay_policy: string;
  self_pay_policy_label: string;
  effective_from?: string | null;
  effective_to?: string | null;
  negative_list_code?: string | null;
  qual_score_band?: string | null;
  qual_score_label?: string | null;
  policy_doc_ref?: string | null;
  ast_tree?: RuleAstTreeNode | null;
}

export interface WorkbenchFinding {
  id: number;
  group_key?: string;
  finding_ids?: number[];
  latest_finding_id?: number;
  hit_count?: number;
  open_count?: number;
  written_off_count?: number;
  open_finding_ids?: number[] | null;
  disposition_summary?: WorkbenchDispositionItem[] | null;
  audit_run_id?: number | null;
  busi_no?: string | null;
  created_at?: string | null;
  scene: string;
  rule_id: number | null;
  rule_code: string | null;
  rule_name: string | null;
  source_wiki_page_id?: number | null;
  wiki_brief?: WikiBrief | null;
  rule_track: string;
  severity: string;
  item_code: string | null;
  item_name: string | null;
  unit_price: string | null;
  qty: string | null;
  insur_code?: string | null;
  order_no?: string | null;
  charged_at?: string | null;
  limit_price?: string | null;
  is_self_pay?: boolean;
  is_refunded?: boolean;
  violation_amount: string;
  latest_violation_amount?: string | null;
  cumulative_violation_amount?: string | null;
  deduct_amount: string;
  rule_memo: string | null;
  insur_memo?: string | null;
  rule_formula?: string | null;
  rule_detail?: WorkbenchRuleDetail | null;
  interception_reason?: string | null;
  pre_order_reason?: string | null;
  pre_order_confirm?: {
    confirmed: boolean;
    cancelled?: boolean;
    self_pay: boolean;
    actor_name?: string | null;
    busi_no?: string | null;
    confirmed_at?: string | null;
    reason?: string | null;
  } | null;
  legacy_word_id?: string | null;
  is_written_off: boolean;
  handle_method?: string | null;
  handle_method_label?: string | null;
  handled_at?: string | null;
  handled_by?: string | null;
  writeoff_reason?: string | null;
  his_latest?: HisLatestSnapshot | null;
  sub_findings?: PreOrderSubFinding[] | null;
  eval_trace?: EvalTraceNode | Record<string, unknown>;
  appeal: FindingAppeal | null;
}

export interface PreOrderSubFinding {
  id: number;
  audit_run_id: number | null;
  busi_no: string | null;
  created_at: string | null;
  severity: string;
  unit_price?: string | null;
  qty?: string | null;
  total_amount?: string | null;
  order_no?: string | null;
  violation_amount: string;
  deduct_amount: string;
  rule_memo: string | null;
  interception_reason: string | null;
  is_written_off: boolean;
  handle_method?: string | null;
  handle_method_label?: string | null;
  writeoff_reason?: string | null;
  his_popup_confirm?: {
    busi_no?: string | null;
    actor_id?: string | null;
    actor_name?: string | null;
    self_pay?: boolean;
    reason?: string | null;
    confirmed_at?: string | null;
  } | null;
  manual_pass?: {
    reason?: string | null;
    actor_name?: string | null;
    passed_at?: string | null;
    grant_clearance?: boolean;
    mark_self_pay?: boolean;
    reverted_from_self_pay?: boolean;
  } | null;
  last_verified_at?: string | null;
  verify_result?: string | null;
  reverify_clear_reason?: string | null;
  his_latest?: HisLatestSnapshot | null;
  his_live?: boolean | null;
}

export interface PreOrderRunOrderItem {
  no: number;
  item_code: string | null;
  item_name: string | null;
  insur_code: string | null;
  unit_price: string | null;
  qty: string | null;
  amount: string | null;
  pay_type: string | null;
  is_self_pay: boolean;
  result_code: number | null;
  result_label: string;
  rule_code: string | null;
  rule_name: string | null;
  message: string | null;
  insur_memo: string | null;
  violation_amount: string | null;
}

export interface PreOrderRunDetailFinding {
  id: number;
  audit_run_id: number;
  created_at: string | null;
  rule_id: number | null;
  rule_code: string | null;
  rule_name: string | null;
  rule_track: string;
  rule_formula: string | null;
  source_wiki_page_id: number | null;
  wiki_brief: WikiBrief | null;
  severity: string;
  item_code: string | null;
  item_name: string | null;
  insur_code: string | null;
  order_no: string | null;
  unit_price: string | null;
  qty: string | null;
  total_amount: string | null;
  limit_price: string | null;
  violation_amount: string;
  deduct_amount: string;
  rule_memo: string | null;
  insur_memo: string | null;
  interception_reason: string | null;
  is_written_off: boolean;
  is_self_pay: boolean;
  handle_method: string | null;
  handle_method_label: string | null;
  handled_at: string | null;
  handled_by: string | null;
  writeoff_reason: string | null;
  verify_result: string | null;
  last_verified_at: string | null;
  his_live: boolean | null;
  manual_pass: {
    reason?: string | null;
    actor_name?: string | null;
    passed_at?: string | null;
    grant_clearance?: boolean;
    mark_self_pay?: boolean;
    reverted_from_self_pay?: boolean;
  } | null;
  his_popup_confirm: {
    busi_no?: string | null;
    actor_id?: string | null;
    actor_name?: string | null;
    self_pay?: boolean;
    reason?: string | null;
    confirmed_at?: string | null;
  } | null;
  pre_order_item: {
    item_code?: string | null;
    item_name?: string | null;
    insur_code?: string | null;
    unit_price?: string | null;
    qty?: string | null;
    total_amount?: string | null;
    order_no?: string | null;
    dosed_days?: string | null;
    is_self_pay?: boolean;
    charged_at?: string | null;
    fn_code?: string | null;
    oper_id?: string | null;
    oper_name?: string | null;
    oper_dept_name?: string | null;
    busi_no?: string | null;
  } | null;
  eval_trace: EvalTraceNode | Record<string, unknown>;
}

export interface PreOrderRunDetailResp {
  run: {
    id: number;
    busi_no: string | null;
    fn_code: string;
    inter_name: string | null;
    decision: string;
    shadow_mode: boolean;
    rule_hit_count: number;
    latency_ms: number;
    created_at: string | null;
    oper_id: string | null;
    oper_name: string | null;
    oper_dept_name: string | null;
    open_finding_count: number;
    written_off_count: number;
    handle_status: string;
  };
  encounter: {
    id: number;
    visit_no: string;
    visit_type: string | null;
    patient_type: string | null;
    status: string | null;
    is_real_inpatient: boolean;
    patient_name_masked: string | null;
    gender: string | null;
    age_years: number | null;
    dept_code: string | null;
    dept_name: string | null;
    doctor_name: string | null;
    primary_diag_code: string | null;
    primary_diag_name: string | null;
    diag_entries: DiagEntry[];
  };
  order_items_source: "popup_snapshot" | "findings_fallback" | string;
  order_items: PreOrderRunOrderItem[];
  findings: PreOrderRunDetailFinding[];
  popup_confirm: {
    id: number;
    busi_no: string;
    confirm: unknown;
    reason: string | null;
    actor_id: string | null;
    actor_name: string | null;
    confirmed_at: string | null;
    detail: Array<Record<string, unknown>>;
  } | null;
  emr_facts: EmrFactRow[];
  emr_documents: EmrDocumentRow[];
  events: AuditEventItem[];
}

export interface DiagEntry {
  diag_code: string;
  diag_name: string;
  is_main: boolean;
  diag_time?: string | null;
  diag_type?: string | null;
}

export interface WorkbenchBudget {
  total_amount: string;
  insur_scope_amount: string;
  self_pay_amount: string;
  over_limit_amount: string;
  refunded_count: number;
  total_charges_count?: number;
}

export interface ChargeRow {
  id: number;
  order_no?: string | null;
  item_code: string;
  insur_code?: string | null;
  item_name: string;
  item_category: string | null;
  unit_price: string;
  qty: string;
  total_amount: string;
  insur_amount?: string;
  self_pay_amount?: string;
  limit_price?: string | null;
  is_self_pay: boolean;
  is_refunded?: boolean;
  charged_at?: string | null;
}

export interface EmrFactRow {
  id: number;
  fact_code: string;
  fact_value: Record<string, unknown>;
  evidence_quote: string;
  extractor_type: string;
  confidence: string;
}

export interface EmrDocumentRow {
  id: number;
  doc_type: string;
  doc_title: string | null;
  content_text: string;
  recorded_at: string | null;
}

export interface SpecialApprovalRow {
  id: number;
  approval_type: string;
  item_or_diag_code: string | null;
  scope_items?: string[];
  reason_text: string;
  status: string;
  auditor_comment?: string | null;
  valid_until?: string | null;
  actor_name_snapshot?: string | null;
  reviewed_by_name?: string | null;
}

export interface AuditEventItem {
  id: number;
  encounter_id: number | null;
  finding_id: number | null;
  event_type: string;
  event_detail: Record<string, unknown>;
  actor_id: string | null;
  actor_name_snapshot: string | null;
  created_at: string | null;
}

export interface WorkbenchSummary {
  total_findings: number;
  unwritten_findings: number;
  workbench_total_count?: number;
  workbench_open_count?: number;
  blocking_count: number;
  self_pay_notice_count?: number;
  self_pay_count: number;
  warn_count: number;
  open_appeal_count: number;
  pre_order_total_count?: number;
  pre_order_open_count?: number;
  total_violation_amount: string;
  unwritten_violation_amount: string;
  unwritten_deduct_amount?: string;
}

export interface SelfPayComparisonRow {
  item_code: string;
  item_name: string;
  unit_price: string;
  qty: string;
  self_pay_amount: string;
  charged_at?: string | null;
  notice_status: "signed" | "unsigned" | string;
  notice_id?: number | null;
  signed_at?: string | null;
  actor_name?: string | null;
  source?: string | null;
}

export interface SelfPayComparison {
  items: SelfPayComparisonRow[];
  total_count: number;
  signed_count: number;
  unsigned_count: number;
}

export interface DrgPreview {
  version_code: string;
  stage: string;
  mdc_code: string | null;
  adrg_code: string | null;
  drg_code: string | null;
  drg_name: string;
  rw_weight: string;
  standard_fee: string;
  actual_fee: string;
  profit_loss: string;
  cost_ratio: string;
  overrun_flag: boolean;
  evaluated_at?: string | null;
}

export interface RiskSignal {
  code: string;
  severity: "high" | "medium" | "info" | string;
  title: string;
  detail: string;
  metrics?: Record<string, unknown>;
}

export interface EmrStatus {
  doc_count: number;
  fact_count: number;
  missing_emr: boolean;
}

export interface WorkbenchData {
  approval_badges?: ApprovalBadges;
  drg_applies?: DrgApplyRow[];
  clinical_vitals?: {
    stay_days: number | null;
    total_amount: string;
    pending_deduct: string;
    pending_violation?: string;
    is_pre_discharge_blocked: boolean;
    key_facts: Array<{ code: string; value: string }>;
  };
  drg_preview?: DrgPreview | null;
  risk_signals?: RiskSignal[];
  emr_status?: EmrStatus;
  encounter: {
    id: number;
    visit_no: string;
    visit_type?: string;
    patient_type?: string;
    patient_name_masked: string | null;
    gender: string | null;
    age_years: number | null;
    dept_code?: string | null;
    dept_name: string | null;
    doctor_name?: string | null;
    primary_diag_code: string | null;
    primary_diag_name: string | null;
    diag_codes?: string[];
    diag_entries?: DiagEntry[];
    total_amount: string;
    status: string;
    admit_at?: string | null;
    discharge_at?: string | null;
    stay_days?: number | null;
  };
  summary?: WorkbenchSummary;
  budget?: WorkbenchBudget;
  self_pay_comparison?: SelfPayComparison;
  pagination?: { page: number; page_size: number; total: number; grouped: boolean };
  charges?: ChargeRow[];
  findings: WorkbenchFinding[];
  finding_groups?: WorkbenchFinding[];
  emr_facts: EmrFactRow[];
  emr_documents?: EmrDocumentRow[];
  special_approvals: SpecialApprovalRow[];
}

export const SEVERITY_META: Record<string, { label: string; cls: string }> = {
  block: { label: "硬规则·拦截", cls: "pill-red" },
  violation: { label: "硬规则·拦截", cls: "pill-red" },
  self_pay: { label: "建议转自费", cls: "pill-purple" },
  warn: { label: "硬规则·警示", cls: "pill-amber" },
  info: { label: "告知提示", cls: "pill-blue" },
};

export const APPEAL_STATUS_LABEL: Record<string, string> = {
  open: "待处置",
  appealing: "申诉中",
  doctor_appealed: "申诉中",
  dept_approved: "科室已批",
  insur_approved: "已核准",
  rejected: "已驳回",
  doctor_self_pay: "已转自费",
};

export const SPECIAL_TYPE_LABEL: Record<string, string> = {
  repeat_hospitalization: "非计划再入院/重复住院特批",
  repeat_admission: "重复住院特批(历史)",
  special_item: "高值耗材/限用药品特批",
  fixed_appr: "定点特批备案(历史)",
  disease_quota: "特定病种超限额特批",
};

export const QUICK_REASONS_DOCTOR = ["符合二线指征", "危重抢救必需", "已签自费告知"];
export const QUICK_REASONS_AUDITOR = ["病历指征充分，准予通过", "证据不足，驳回重申", "不符合报销范围，转自费"];
export const QUICK_REASONS_REJECT = [
  "证据不足，驳回重申",
  "不符合报销范围，转自费",
  "缺少客观检验/检查依据",
  "超限定适应症用药/诊疗",
];
export const QUICK_REASONS_PRE_ORDER_PASS = [
  "临床指征充分，登记通过",
  "已核实 HIS 诊断/病历，登记通过",
  "不符合报销条件，登记通过并转自费",
];

export const QUICK_REASONS_PASS = [
  "病历指征充分，准予通过",
  "危重抢救必需",
  "符合二线用药指征",
];
export const QUICK_REASONS_SELF_PAY = [
  "不符合医保限定支付范围，已与患者沟通转自费",
  "超限价/自费目录项目，患者知情同意自费",
  "患者自愿要求使用自费项目",
];
export const QUICK_REASONS_APPLY_INSUR = [
  "属临床抢救/治疗必需",
  "已补齐相关诊断及检查依据",
  "误转自费申请恢复医保",
];
export const QUICK_REASONS_APPEAL = [
  "符合二线用药/诊疗临床指征",
  "危重抢救必需，病历已有客观记录",
  "已补齐相关检验/检查依据",
];
export const QUICK_REASONS_DEPT_APPROVE = [
  "科主任初审同意，符合临床指南指征",
  "危重/疑难病例科室讨论通过，呈报医保办复核",
  "已核查病历客观依据完整，同意上报",
];
export const QUICK_REASONS_INP_REPEAT = [
  "病情急性加重再入院",
  "分期手术计划再入院",
  "不同病种入院",
];

export interface TraceCheckItem {
  ok: boolean;
  label: string;
  detail: string;
  source?: string;
}

export interface EvalTraceSummary {
  summaryText: string;
  tone: "fail" | "ok" | "warn";
  checks: TraceCheckItem[];
}

const NODE_TYPE_CN: Record<string, string> = {
  Diagnosis: "诊断核验",
  EmrMatch: "病历核验",
  Compare: "条件校验",
  Range: "区间校验",
  Aggregate: "累计核验",
  BuiltinOperator: "精算核验",
  Operator: "算子核验",
  Not: "否定条件",
  WorkflowGuard: "特批豁免",
};

const FIELD_CN_LABELS: Record<string, string> = {
  DisNote01: "HIS结构化诊断",
  FstDisB01: "入院诊断(病历)",
  ProNoteA02: "病程/入院病历",
  ProNodeA03: "会诊记录",
  ProNoteA05: "病程记录",
  ProNoteA07: "日常病程",
  ProNoteA09: "入院/转科记录",
  ProNoteA17: "入院/转科记录",
  ProNoteA10: "转科记录",
  ProNodeA08: "收费当日病历",
  CAmount: "当日用量",
  TAmount: "住院累计用量",
  Amount: "单次用量",
  MergeTotalAmt: "合并项累计用量",
  MCAmount_1: "同日合并用量",
  AAmount: "病程累计用量",
  ADosedDay: "用药天数",
  MADosedDay: "合并用药天数",
  PatDay: "住院天数",
  HosDays: "住院天数",
  FeeAgeY: "患者年龄(岁)",
  PatAgeY: "患者年龄(岁)",
  FeeAgeM: "患者年龄(月)",
  PatAgeM: "患者年龄(月)",
  FeeAgeD: "患者年龄(天)",
  PatSex: "患者性别",
  Gender: "患者性别",
  Sex: "患者性别",
  ItemPrice: "项目单价",
  Price: "项目单价",
  Money: "单笔金额",
  CMoney: "当日金额",
  TMoney: "累计金额",
  PayPriceLimit: "最高限价",
  TMoneyMax: "最高限价",
  SelfPayFlag: "自费标志",
  ItemCheck17: "主从依赖核查",
  ItemCheck19: "主项目必配加收",
  ItemCheck23: "按日护理费核对",
  ItemCheck49: "限量核查",
};

const OP_CN_SYMBOLS: Record<string, string> = {
  "<=": "≤",
  "小于等于": "≤",
  ">=": "≥",
  "大于等于": "≥",
  "==": "=",
  "=": "=",
  "等于": "=",
  "!=": "≠",
  "<>": "≠",
  "不等于": "≠",
  "<": "<",
  "小于": "<",
  ">": ">",
  "大于": ">",
  "包含": "包含",
  "不包含": "不包含",
};

function cleanScalarRepr(raw: string): string {
  let s = raw.trim();
  if (!s || s === "None") return "空";
  const decMatch = s.match(/^Decimal\(\s*['"]([^'"]+)['"]\s*\)$/);
  if (decMatch) {
    s = decMatch[1].trim();
  } else if (s.length >= 2 && s[0] === s[s.length - 1] && (s[0] === "'" || s[0] === '"')) {
    s = s.slice(1, -1).trim();
  }
  if (!s) return "空";
  if (/^-?\d+\.\d+$/.test(s)) {
    return s.replace(/\.?0+$/, "") || "0";
  }
  return s;
}

function resolveTraceSourceLabel(nt: string, field?: string | null, detail?: string | null): string {
  const f = String(field || "").trim();
  const det = String(detail || "").trim();
  if (nt === "Diagnosis") {
    return det.startsWith("fallback_fst_diag|") ? "入院诊断(病历)" : "HIS结构化诊断";
  }
  if (nt === "EmrMatch") return "EMR病历文书";
  if (
    nt === "Aggregate" ||
    ["CAmount", "TAmount", "Amount", "MergeTotalAmt", "MCAmount_1", "AAmount", "ADosedDay", "MADosedDay", "Money", "CMoney", "TMoney", "ItemPrice", "Price", "PayPriceLimit", "TMoneyMax", "ItemCheck23", "ItemCheck49"].includes(f)
  ) {
    return "费用/用量核查";
  }
  if (nt === "Operator" || nt === "BuiltinOperator" || f === "ItemCheck17" || f === "ItemCheck19") {
    return "排斥/依赖核查";
  }
  if (nt === "Compare" || nt === "Range") return "临床/指标核查";
  return "规则条件核验";
}

export function humanizeAstDetailCn(detail: string, field?: string | null): string {
  const cleaned = detail.replace(/\|semantic_fallback_eligible/g, "").trim();
  if (!cleaned) return "未满足核验条件";
  if (cleaned.startsWith("fallback_fst_diag|")) {
    return `入院诊断兜底：${humanizeAstDetailCn(cleaned.slice("fallback_fst_diag|".length), "FstDisB01")}`;
  }
  let m = cleaned.match(/matched=False(?:\s+pattern='([^']*)')?\s+across\s+(\d+)\s+diagnosis\s+entries/);
  if (m) {
    return m[1]
      ? `未命中所需诊断【${m[1]}】(共核验${m[2]}条诊断)`
      : `未命中所需诊断(共核验${m[2]}条诊断)`;
  }
  m = cleaned.match(/excluded_by='([^']*)'\s+unit='([^']*)'\s+across\s+(\d+)\s+diagnosis\s+entries/);
  if (m) {
    return `诊断【${m[2]}】命中排除词【${m[1]}】(共核验${m[3]}条诊断)`;
  }
  m = cleaned.match(/regex matched=False(?:\s+pattern='([^']*)')?\s+across\s+(\d+)\s+EMR\s+texts/);
  if (m) {
    return m[1]
      ? `病历文书未检出【${m[1]}】(共核验${m[2]}份文书)`
      : `病历文书未检出所需临床描述(共核验${m[2]}份文书)`;
  }
  m = cleaned.match(/negated_in_emr_text(?:\s+pattern='([^']*)')?\s+across\s+(\d+)\s+EMR\s+texts/);
  if (m) {
    return m[1]
      ? `病历中对【${m[1]}】为否定描述（排除阳性指征，共核验${m[2]}份文书）`
      : `病历中为否定描述（排除阳性指征，共核验${m[2]}份文书）`;
  }
  m = cleaned.match(/no_docs_for_bucket=([^\s|]+)/);
  if (m) return `缺少对应病历文书(${m[1]})`;
  m = cleaned.match(/no_docs_for_date=([^\s|]+)/);
  if (m) return `收费当日(${m[1]})缺少病历记录`;
  m = cleaned.match(/^actual=(.+?)\s+(非空|not_empty|is_not_empty)\s*(?:None|''|"")?$/);
  if (m) {
    const actualS = cleanScalarRepr(m[1]);
    return actualS === "空" ? "实测为空，要求非空" : `实测 ${actualS}（要求非空）`;
  }
  m = cleaned.match(/^actual=(.+?)\s+(<=|>=|!=|<>|==|=|<|>|小于等于|大于等于|不等于|等于|小于|大于|区间|range|between|包含|不包含|非空|not_empty|is_not_empty)\s+(.+)$/);
  if (m) {
    const actualS = cleanScalarRepr(m[1]);
    const opRaw = m[2].trim();
    const targetS = cleanScalarRepr(m[3]);
    const fLabel = field && FIELD_CN_LABELS[field] ? FIELD_CN_LABELS[field] : "";
    const opLow = opRaw.toLowerCase();
    if (opLow === "非空" || opLow === "not_empty" || opLow === "is_not_empty") {
      return actualS === "空" ? `${fLabel}实测为空，要求非空` : `${fLabel}实测 ${actualS}（要求非空）`;
    }
    if (opLow === "区间" || opLow === "range" || opLow === "between") {
      return `${fLabel}实测 ${actualS}，不在允许区间 ${targetS} 内`;
    }
    const opSym = OP_CN_SYMBOLS[opRaw] || opRaw;
    return `${fLabel}实测 ${actualS}，需满足 ${opSym} ${targetS}`;
  }
  m = cleaned.match(/^op=([^\s]+)\s+hits=(\d+)$/);
  if (m) {
    return `命中内置算子规则(${m[1]})，检出 ${m[2]} 处冲突`;
  }
  if (cleaned.includes("no emr_facts or emr_texts available")) return "病历文书尚未同步/无可用文本";
  if (cleaned.includes("no diagnosis info in context")) return "上下文缺少诊断信息";
  if (cleaned === "unresolved term") return "未解析的规则词条";
  return cleaned;
}

const DEGRADED_DIM_LABELS: Record<string, string> = {
  charges: "收费",
  diagnoses: "诊断",
  emr: "病历",
  indicators: "指标",
};

export function humanizeVerifyMessage(raw: string | null | undefined): string {
  const txt = String(raw || "").trim();
  if (!txt) return "";
  return txt.replace(/[（(]实测[：:]\s*([^）)]*(?:[（(][^）)]*[）)][^）)]*)*)[）)]/g, (_all, inner: string) => {
    const parts = inner
      .split("；")
      .map((clause) => {
        const c = clause.trim();
        if (!c) return "";
        const sepIdx = c.indexOf("：");
        if (sepIdx > 0 && sepIdx < c.length - 1) {
          const term = c.slice(0, sepIdx).trim();
          const body = c.slice(sepIdx + 1).trim();
          const translated = humanizeAstDetailCn(body);
          return translated === body ? c : `${term}：${translated}`;
        }
        return humanizeAstDetailCn(c);
      })
      .filter(Boolean);
    return parts.length > 0 ? `（${parts.join("；")}）` : "";
  });
}

export function formatHisSyncBadge(hisLive: boolean, summary?: HisSyncSummary | null): string {
  if (!summary) {
    return hisLive ? "HIS实时核验" : "本地核验（HIS未连接）";
  }
  const degraded = Array.isArray(summary.degraded)
    ? summary.degraded.map((d) => DEGRADED_DIM_LABELS[d] || d).filter(Boolean)
    : [];
  const details: string[] = [];
  if (summary.diagnoses_live) {
    details.push(`诊断 ${Number(summary.diag_count || 0)} 条`);
  }
  if (summary.emr_attempted) {
    const newDocs = Number(summary.emr_new_docs || 0);
    const totalDocs = Number(summary.emr_doc_count || 0);
    if (newDocs > 0) {
      details.push(`病历新增 ${newDocs} 份/共 ${totalDocs} 份`);
    } else if (summary.emr_synced || totalDocs > 0) {
      details.push(`病历 ${totalDocs} 份`);
    }
  }
  if (degraded.length > 0) {
    const base = summary.charges_live || summary.diagnoses_live || hisLive ? "HIS部分降级" : "本地核验";
    const info = [...details, `${degraded.join("/")}未连接`].join(" · ");
    return `${base}（${info}）`;
  }
  if (hisLive || summary.charges_live || summary.diagnoses_live) {
    return details.length > 0 ? `HIS实时核验（${details.join(" · ")}）` : "HIS实时核验";
  }
  return "本地核验（HIS未连接）";
}

function parseLegacyMessageChecks(legacyMsg: string, legacyWordId: string): TraceCheckItem[] {
  const words = legacyWordId
    .split(/[,\uFF0C]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parts = legacyMsg
    .split(/\[且\]|\[或\]|[;；\n]+/)
    .map((s) => s.replace(/^[(\uFF08\s]+|[)\uFF09\s]+$/g, "").trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return [{ ok: false, label: legacyWordId || "拦截原因", detail: legacyMsg }];
  }
  return parts.map((part, idx) => {
    const inferredLabel = part.includes("-") ? part.split("-", 1)[0].trim() : "";
    const wordLabel = words[idx] || "";
    const label = wordLabel || (inferredLabel ? `${inferredLabel}核验` : "规则条件");
    return { ok: false, label, detail: part };
  });
}

export function summarizeEvalTrace(
  trace: EvalTraceNode | Record<string, unknown> | null | undefined,
  ruleMemo?: string | null,
  isWrittenOff?: boolean,
  interceptionReason?: string | null
): EvalTraceSummary {
  const checks: TraceCheckItem[] = [];
  const raw = trace && typeof trace === "object" ? (trace as Record<string, unknown>) : null;

  // Handle legacy ETL non-AST traces (`{"level": "1", "result": "2", "legacy_message": "...", "legacy_word_id": "..."}`)
  if (raw && !raw.node_type && ("result" in raw || "legacy_batch_id" in raw || "data_id" in raw)) {
    const code = String(raw.result ?? "").trim();
    const memo = (ruleMemo || "").trim();
    const legacyMsg = String(raw.legacy_message ?? interceptionReason ?? "").trim();
    const legacyWordId = String(raw.legacy_word_id ?? "").trim();
    if (isWrittenOff) {
      return {
        summaryText: "✓ 已核销豁免：已完成人工审核/转自费处置",
        tone: "ok",
        checks: legacyMsg
          ? parseLegacyMessageChecks(legacyMsg, legacyWordId).map((c) => ({ ...c, ok: true }))
          : [{ ok: true, label: "核销状态", detail: memo || "已完成人工核销" }],
      };
    }
    if (legacyMsg) {
      const clipped = legacyMsg.length > 96 ? `${legacyMsg.slice(0, 96)}…` : legacyMsg;
      return {
        summaryText: `✕ ${clipped}`,
        tone: code === "8" || code === "4" ? "warn" : "fail",
        checks: parseLegacyMessageChecks(legacyMsg, legacyWordId),
      };
    }
    if (code === "8") {
      const detail = memo || "请核对《自费项目告知书》签署情况";
      return {
        summaryText: `⚠ 自费告知核查：${detail}`.slice(0, 88),
        tone: "warn",
        checks: [{ ok: false, label: "自费项目告知书核查", detail: memo || "审核标识：自费项目告知核查 (result=8)" }],
      };
    }
    if (code === "0") {
      const detail = memo || "禁止医保支付，请核查临床依据或转自费";
      return {
        summaryText: `✕ 硬规则拦截：${detail}`.slice(0, 88),
        tone: "fail",
        checks: [{ ok: false, label: "硬规则拦截", detail: memo || "审核标识：禁止/硬拦截 (result=0)" }],
      };
    }
    if (code === "2") {
      const detail = memo || "触发规则预警，请核查病历/诊断依据";
      return {
        summaryText: `⚠ 合规规则预警：${detail}`.slice(0, 88),
        tone: "fail",
        checks: [{ ok: false, label: "合规规则预警", detail: memo || "审核标识：规则预警 (result=2)" }],
      };
    }
    if (code === "4") {
      const detail = memo || "建议转自费支付并签署告知书";
      return {
        summaryText: `⚠ 建议转自费：${detail}`.slice(0, 88),
        tone: "warn",
        checks: [{ ok: false, label: "建议转自费", detail: memo || "审核标识：建议转自费 (result=4)" }],
      };
    }
    if (code === "1") {
      return {
        summaryText: memo ? `ℹ 历史留痕：${memo}`.slice(0, 88) : "✓ 历史校验通过（正常计费留痕）",
        tone: "ok",
        checks: [{ ok: true, label: "历史校验状态", detail: memo || "历史审核状态：校验通过 (result=1)" }],
      };
    }
    return {
      summaryText: memo ? `⚠ ${memo}`.slice(0, 88) : "⚠ 点击查看规则详情与病历证据",
      tone: "warn",
      checks: memo ? [{ ok: false, label: "审核提示", detail: memo }] : [],
    };
  }

  const walk = (node: EvalTraceNode | null | undefined, negated = false): void => {
    if (!node || typeof node !== "object") return;
    const nt = String(node.node_type || "");
    if (nt === "Not") {
      const child = (node as unknown as { child?: EvalTraceNode }).child;
      if (child) {
        walk(child, !negated);
        return;
      }
      if (Array.isArray(node.children)) {
        node.children.forEach((ch) => walk(ch, !negated));
        return;
      }
    }
    if (Array.isArray(node.children) && node.children.length > 0 && (nt === "And" || nt === "Or")) {
      node.children.forEach((ch) => walk(ch, negated));
      return;
    }
    const res = String(node.result || "");
    if (!nt && !res) return;
    const isHit = res === "TRUE" || res === "SHORT_CIRCUIT";
    const ok = negated ? !isHit : isHit;
    const rawField = String(node.field || "").trim();
    const fieldCn = rawField ? FIELD_CN_LABELS[rawField] || "" : "";
    const baseLabel = node.term_name || fieldCn || NODE_TYPE_CN[nt] || nt;
    const rawDetail = String(node.detail || res || "");
    const cnDetail = humanizeAstDetailCn(rawDetail, rawField || null);
    const detail = negated && isHit ? `命中了禁止/排除条件（${cnDetail}）` : cnDetail;
    const source = resolveTraceSourceLabel(nt, rawField || null, rawDetail);
    checks.push({ ok, label: baseLabel, detail, source });
  };

  if (trace && typeof trace === "object") {
    walk(trace as EvalTraceNode);
  }

  if (isWrittenOff) {
    const woReason = String(raw?.writeoff_reason ?? "").trim();
    if (woReason === "pre_order_his_reverify_passed") {
      const clearReason = String(raw?.reverify_clear_reason ?? "").trim();
      return {
        summaryText:
          clearReason === "order_removed_in_his"
            ? "✓ HIS重验通过：原医嘱/费用已移除或退费（HIS 无当日有效记录）"
            : "✓ HIS重验通过：已从 HIS 抓取最新数据重新校验通过",
        tone: "ok",
        checks,
      };
    }
    if (woReason === "pre_order_manual_pass" || woReason === "pre_order_manual_self_pay") {
      const mp = raw?.manual_pass && typeof raw.manual_pass === "object"
        ? (raw.manual_pass as Record<string, unknown>)
        : null;
      const mpReason = String(mp?.reason ?? "").trim();
      const revertedFromSelfPay = woReason === "pre_order_manual_pass" && mp?.reverted_from_self_pay === true;
      const prefix = woReason === "pre_order_manual_self_pay"
        ? "登记通过（转自费）"
        : revertedFromSelfPay
          ? "登记通过（已由自费转回医保）"
          : "登记通过";
      return {
        summaryText: mpReason ? `✓ ${prefix}：${mpReason}`.slice(0, 96) : `✓ ${prefix}：已人工核销放行`,
        tone: "ok",
        checks,
      };
    }
    if (woReason === "his_popup_cancelled") {
      return {
        summaryText: "✓ 医生弹窗放弃开单：未执行该医嘱，已自动闭环",
        tone: "ok",
        checks,
      };
    }
    if (woReason === "special_approval" || raw?.approval_id) {
      return {
        summaryText: "✓ 已通过特批/免收审核豁免",
        tone: "ok",
        checks,
      };
    }
    if (woReason === "item_verify_passed") {
      return {
        summaryText: "✓ 核验通过：重新核验已消除风险",
        tone: "ok",
        checks,
      };
    }
    return {
      summaryText: "✓ 已核销豁免：已完成人工审核/转自费处置",
      tone: "ok",
      checks,
    };
  }

  const cleanReason = (interceptionReason || "").trim();
  const failed = checks.find((c) => !c.ok);
  if (failed) {
    const rawSum = cleanReason || `${failed.label}：${failed.detail || "未满足条件"}`;
    const clipped = rawSum.length > 96 ? `${rawSum.slice(0, 96)}…` : rawSum;
    return {
      summaryText: `✕ ${clipped}`,
      tone: "fail",
      checks,
    };
  }

  if (cleanReason) {
    const clipped = cleanReason.length > 96 ? `${cleanReason.slice(0, 96)}…` : cleanReason;
    return {
      summaryText: `✕ ${clipped}`,
      tone: "fail",
      checks,
    };
  }

  const passed = checks.find((c) => c.ok);
  if (passed) {
    return {
      summaryText: `✓ ${passed.label}：${passed.detail || "条件命中"}`.slice(0, 88),
      tone: "warn",
      checks,
    };
  }

  return {
    summaryText: ruleMemo ? `⚠ ${ruleMemo}`.slice(0, 88) : "⚠ 点击查看规则详情与病历证据",
    tone: "warn",
    checks,
  };
}

export function isBlockingSeverity(severity: string): boolean {
  return severity === "block" || severity === "violation";
}

export function fmtMoney(val: string | number | null | undefined): string {
  const num = Number(val ?? 0);
  if (Number.isNaN(num)) return "0.00";
  return num.toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtQty(val: string | number | null | undefined): string {
  const num = Number(val ?? 0);
  if (val === null || val === undefined || val === "" || Number.isNaN(num)) return "-";
  return num.toLocaleString("zh-CN", { minimumFractionDigits: 0, maximumFractionDigits: 4 });
}

export function fmtUnitPrice(val: string | number | null | undefined): string {
  const num = Number(val ?? 0);
  if (val === null || val === undefined || val === "" || Number.isNaN(num)) return "0.00";
  const rounded4 = Math.round(num * 10000) / 10000;
  const hasSubCent = Math.abs(rounded4 * 100 - Math.round(rounded4 * 100)) > 1e-6;
  return num.toLocaleString("zh-CN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: hasSubCent ? 4 : 2,
  });
}

export interface AmountBasisSummary {
  mode: "excess" | "exclusive_conflict" | "aggregated" | "single" | "fallback";
  shortLabel: string;
  detailText: string;
  lineCount: number;
  totalQty: string | null;
  unitPrice: string | null;
  matchedCharges: ChargeRow[];
}

export function summarizeViolationAmountBasis(
  f: WorkbenchFinding,
  charges?: ChargeRow[]
): AmountBasisSummary {
  const matchedCharges = (charges || []).filter(
    (c) => Boolean(f.item_code) && c.item_code === f.item_code && !c.is_refunded
  );
  const et = (f.eval_trace && typeof f.eval_trace === "object"
    ? f.eval_trace
    : {}) as Record<string, unknown>;
  const ex =
    et.excess_calc && typeof et.excess_calc === "object"
      ? (et.excess_calc as Record<string, unknown>)
      : undefined;
  const agg =
    et.aggregated_lines && typeof et.aggregated_lines === "object"
      ? (et.aggregated_lines as Record<string, unknown>)
      : undefined;

  const rawUnitPrice = ex?.unit_price ?? f.unit_price ?? matchedCharges[0]?.unit_price ?? null;
  const unitPrice = rawUnitPrice !== null && rawUnitPrice !== undefined && String(rawUnitPrice).trim() !== ""
    ? String(rawUnitPrice)
    : null;

  // 1. Cumulative upper-bound excess quantity rule
  if (ex && ex.excess_qty !== undefined && ex.excess_qty !== null && String(ex.excess_qty).trim() !== "") {
    const exQty = fmtQty(ex.excess_qty as string | number);
    const actQty = fmtQty(ex.actual_qty as string | number);
    const limQty = fmtQty(ex.limit_qty as string | number);
    const pricePart = unitPrice ? ` × ¥${fmtUnitPrice(unitPrice)}` : "";
    return {
      mode: "excess",
      shortLabel: `超限 ${exQty}${pricePart}`,
      detailText: `按超限部分计费：实测 ${actQty}，上限 ${limQty}，超限 ${exQty}${unitPrice ? ` × 单价 ¥${fmtUnitPrice(unitPrice)}` : ""} = ¥${fmtMoney((ex.excess_amount as string | number | undefined) ?? f.violation_amount)}`,
      lineCount: matchedCharges.length || 1,
      totalQty: String(ex.excess_qty),
      unitPrice,
      matchedCharges,
    };
  }

  // 1b. Pre-order interception uses pre_order_item (never sums unrelated historical in-stay charges)
  if (f.scene === "pre_order") {
    const poi =
      et.pre_order_item && typeof et.pre_order_item === "object"
        ? (et.pre_order_item as Record<string, unknown>)
        : undefined;
    const poQtyRaw = (poi?.qty ?? f.qty ?? null) as string | number | null | undefined;
    const poPriceRaw = (poi?.unit_price ?? f.unit_price ?? matchedCharges[0]?.unit_price ?? null) as
      | string
      | number
      | null
      | undefined;
    const hitCnt = f.hit_count || 1;
    const cumAmt = f.cumulative_violation_amount;
    const hasQty = poQtyRaw !== null && poQtyRaw !== undefined && String(poQtyRaw).trim() !== "";
    const hasPrice = poPriceRaw !== null && poPriceRaw !== undefined && String(poPriceRaw).trim() !== "";
    const shortLabel =
      hasQty && hasPrice
        ? `${fmtQty(poQtyRaw)} × ¥${fmtUnitPrice(poPriceRaw)}${hitCnt > 1 ? ` · 共${hitCnt}次` : ""}`
        : hitCnt > 1
          ? `单次 · 共${hitCnt}次`
          : "";
    const baseText =
      hasQty && hasPrice
        ? `本次开单：数量 ${fmtQty(poQtyRaw)} × 单价 ¥${fmtUnitPrice(poPriceRaw)} = ¥${fmtMoney(f.violation_amount)}`
        : `单次拦截额 ¥${fmtMoney(f.violation_amount)}`;
    const cumSuffix =
      hitCnt > 1 && cumAmt
        ? `（历史共拦截 ${hitCnt} 次，累计金额 ¥${fmtMoney(cumAmt)}）`
        : "";
    return {
      mode: "single",
      shortLabel,
      detailText: `${baseText}${cumSuffix}`,
      lineCount: hitCnt,
      totalQty: hasQty ? String(poQtyRaw) : null,
      unitPrice: hasPrice ? String(poPriceRaw) : null,
      matchedCharges,
    };
  }

  // 2. Aggregated lines from backend eval_trace (including exclusive_conflict_only)
  const aggLineCount = Number(agg?.line_count ?? 0);
  if (agg && aggLineCount > 0) {
    const totalQtyRaw = agg.total_qty !== undefined && agg.total_qty !== null ? String(agg.total_qty) : null;
    const qtyStr = fmtQty(totalQtyRaw);
    const isExcl = agg.scope === "exclusive_conflict_only";
    const pricePart = unitPrice ? ` × ¥${fmtUnitPrice(unitPrice)}` : "";
    const detailAmt = (agg.total_amount as string | number | undefined) ?? f.violation_amount;
    return {
      mode: isExcl ? "exclusive_conflict" : "aggregated",
      shortLabel: `${isExcl ? "冲突" : ""}${aggLineCount}笔 · 共${qtyStr}${pricePart}`,
      detailText: isExcl
        ? `按实际排斥/重复冲突行计费：${aggLineCount} 笔共 ${qtyStr}${unitPrice ? ` × 单价 ¥${fmtUnitPrice(unitPrice)}` : ""} = ¥${fmtMoney(detailAmt)}`
        : `整项累计 ${aggLineCount} 笔有效收费：共 ${qtyStr}${unitPrice ? ` × 单价 ¥${fmtUnitPrice(unitPrice)}` : ""} = ¥${fmtMoney(detailAmt)}`,
      lineCount: aggLineCount,
      totalQty: totalQtyRaw,
      unitPrice,
      matchedCharges,
    };
  }

  // 3. Matched active charge rows from wb.charges
  if (matchedCharges.length > 0) {
    const totQty = matchedCharges.reduce((acc, c) => acc + (Number(c.qty) || 0), 0);
    const totAmt = matchedCharges.reduce((acc, c) => acc + (Number(c.total_amount) || 0), 0);
    const lc = matchedCharges.length;
    const pricePart = unitPrice ? ` × ¥${fmtUnitPrice(unitPrice)}` : "";
    return {
      mode: lc > 1 ? "aggregated" : "single",
      shortLabel: `${lc}笔 · 共${fmtQty(totQty)}${pricePart}`,
      detailText: `本项目 ${lc} 笔有效收费：共 ${fmtQty(totQty)}${unitPrice ? ` × 单价 ¥${fmtUnitPrice(unitPrice)}` : ""} = ¥${fmtMoney(totAmt)}`,
      lineCount: lc,
      totalQty: String(totQty),
      unitPrice,
      matchedCharges,
    };
  }

  // 4. Single-line fallback from finding fields
  if (f.qty !== null && f.qty !== undefined && String(f.qty).trim() !== "" || unitPrice) {
    const qStr = fmtQty(f.qty);
    const pStr = fmtUnitPrice(unitPrice ?? f.unit_price);
    return {
      mode: "single",
      shortLabel: `${qStr} × ¥${pStr}`,
      detailText: `单笔计费：数量 ${qStr} × 单价 ¥${pStr} = ¥${fmtMoney(f.violation_amount)}`,
      lineCount: 1,
      totalQty: f.qty ?? null,
      unitPrice: unitPrice ?? f.unit_price ?? null,
      matchedCharges,
    };
  }

  // 5. Fallback
  return {
    mode: "fallback",
    shortLabel: "",
    detailText: `违规金额 ¥${fmtMoney(f.violation_amount)}`,
    lineCount: 0,
    totalQty: null,
    unitPrice: null,
    matchedCharges,
  };
}
