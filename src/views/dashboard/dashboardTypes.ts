export type RangeOption = 0 | 1 | 7 | 30 | 90;

export interface DashboardFilterState {
  rangeDays: RangeOption;
  visitType: "" | "10" | "20";
  deptCode: string;
  excludeSelfPayNotice: boolean;
  onlyOpen: boolean;
}

export interface TrendPoint {
  date: string;
  finding_count: number;
  violation_amount: string;
  deduct_amount?: string;
  case_count?: number;
  deterministic_hits?: number;
  ai_hits?: number;
}

export interface SeverityItem {
  severity: string;
  count: number;
  violation_amount: string;
}

export interface CategoryItem {
  category_code: string;
  count: number;
  violation_amount: string;
}

export interface DeptRankItem {
  dept_code: string;
  dept_name: string;
  finding_count: number;
  violation_amount: string;
  block_case_count: number;
  drg_overrun_amount: string;
}

export interface FindingPreview {
  id: number;
  rule_id: number | null;
  item_name: string | null;
  severity: string;
  violation_amount: string;
  rule_memo: string | null;
}

export interface HighRiskCaseItem {
  encounter_id: number;
  visit_no: string;
  patient_name_masked: string | null;
  gender: string | null;
  age_years: number | null;
  dept_code: string | null;
  dept_name: string;
  visit_type: string;
  primary_diag_code: string | null;
  primary_diag_name: string | null;
  urgency_tag: "pre_discharge" | "appealing" | "blocking" | "high_risk";
  violation_amount: string;
  deduct_amount: string;
  rule_count: number;
  ai_count: number;
  findings_preview: FindingPreview[];
}

export interface TopRuleItem {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  rule_track: string;
  rule_kind: string;
  status: string;
  hit_count: number;
  violation_amount: string;
}

export interface BudgetAlertItem {
  id: number;
  fiscal_year: number;
  dept_code: string;
  dept_name: string | null;
  quota_amount: string;
  used_amount: string;
  usage_ratio: string;
  warn_ratio: string;
  alert_level: "normal" | "warn" | "exceeded";
}

export interface DrgAlertItem {
  evaluation_id: number;
  encounter_id: number;
  visit_no: string;
  dept_code: string | null;
  dept_name: string;
  drg_code: string | null;
  standard_fee: string;
  actual_fee: string;
  profit_loss: string;
  overrun_ratio: string;
  ai_missing_mcc: Array<{ code?: string; name?: string; estimated_gain?: string }>;
  recoverable_estimate: string;
}

export interface LatestSelfCheck {
  id: number;
  plan_id?: number;
  plan_name?: string | null;
  status: string;
  total_encounters: number;
  processed_encounters: number;
  progress_pct: number;
  rule_hits: number;
  ai_advisory_hits: number;
  error_message?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
}

export interface PlatformHealth {
  catalog: {
    total_mappings: number;
    confirmed_count: number;
    pending_count: number;
    confirm_rate: string;
    unmapped_charge_count: number;
  };
  rules: {
    verified_count: number;
    draft_count: number;
    disabled_count: number;
    drifted_count: number;
  };
  wiki: {
    verified_count: number;
    draft_count: number;
    pending_review_count: number;
    open_lint_count: number;
  };
  datasets: {
    datasource_total: number;
    datasource_enabled: number;
    dataset_total: number;
    dataset_enabled: number;
  };
}

export interface DashboardData {
  latency_ms: number;
  range_days: number;
  violation_type_breakdown?: Array<{
    label: string;
    count: number;
    violation_amount: string;
    pct: string;
  }>;
  urgent_counts?: {
    pre_discharge_blocked: number;
    pending_appeals: number;
    open_lint_count: number;
  };
  kpis: {
    pre_order: {
      total_runs: number;
      intercepted_runs: number;
      interception_rate: string;
      pre_discharge_blocked?: number;
    };
    cost_control: {
      finding_count: number;
      violation_amount: string;
      deduct_amount: string;
      written_off_count?: number;
      close_rate?: string;
      prev_violation_amount?: string | null;
      violation_delta_pct?: string | null;
    };
    self_check: {
      plan_count: number;
      task_count: number;
      rule_hits: number;
      ai_advisory_hits: number;
    };
    insur_2301: {
      uploaded_count: number;
      uploaded_amount: string;
      success_rate?: string;
    };
  };
  drg_summary: {
    stages: Record<string, number>;
    total_cases: number;
    overrun_count: number;
    severe_overrun_count?: number;
    sum_standard_fee?: string;
    sum_actual_fee?: string;
    sum_profit_loss?: string;
    surplus_rate?: string;
    ai_missing_mcc_count?: number;
    recoverable_estimate?: string;
  };
  budget_summary?: {
    warn_count: number;
    exceeded_count: number;
    alert_count: number;
  };
  action_summary?: {
    pre_discharge_pending: number;
    appeal_pending: number;
    high_risk_pending: number;
    total_pending: number;
  };
  scene_distribution?: Array<{ scene: string; count: number }>;
  trend_series?: TrendPoint[];
  severity_breakdown?: SeverityItem[];
  category_top5?: CategoryItem[];
  dept_ranking?: DeptRankItem[];
  dept_top5?: Array<{ dept_name: string; finding_count: number; violation_amount: string }>;
  action_queues?: {
    high_risk_cases: HighRiskCaseItem[];
    top_rules: TopRuleItem[];
    budget_alerts: BudgetAlertItem[];
    drg_alerts: DrgAlertItem[];
  };
  platform_health?: PlatformHealth;
  latest_self_check?: LatestSelfCheck | null;
  ai_governance?: {
    vector_deploy_mode: string;
    llm_deploy_mode: string;
    vector_index_state: string;
    active_vector_dim?: number | null;
    deid_enforced: boolean;
    rerank_enabled: boolean;
    today_llm_calls?: number;
    today_llm_avg_ms?: number;
  };
  meta?: {
    filters: {
      range_days: number;
      visit_type: string | null;
      dept_code: string | null;
      exclude_self_pay_notice: boolean;
      only_open: boolean;
    };
    has_data_in_range: boolean;
    total_history_findings: number | null;
  };
}

export interface SelfCheckOrgResult {
  org_code: string;
  org_name: string;
  total_encounters: number;
  processed_encounters: number;
  rule_hits: number;
  ai_advisory_hits: number;
  violation_amount: string;
}

export interface SelfCheckPlanRow {
  id: number;
  plan_name: string;
  scope_filter?: Record<string, unknown>;
  rule_ids?: number[];
  target_org_codes?: string[];
  enable_ai_agent: boolean;
  actor_name_snapshot: string | null;
  created_at?: string | null;
  latest_task?: {
    id: number;
    status: string;
    total_encounters: number;
    processed_encounters: number;
    rule_hits: number;
    ai_advisory_hits: number;
    error_message: string | null;
    org_results?: SelfCheckOrgResult[];
  } | null;
}

export interface DeptOption {
  dept_code: string;
  dept_name: string;
  case_count?: number;
}

export function fmtMoney(raw: string | number | null | undefined, compact = true): string {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n)) return "¥0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (compact && abs >= 100000000) return `${sign}¥${(abs / 100000000).toFixed(2)}亿`;
  if (compact && abs >= 10000) return `${sign}¥${(abs / 10000).toFixed(abs >= 1000000 ? 1 : 2)}万`;
  return `${sign}¥${Math.round(abs).toLocaleString("zh-CN")}`;
}

export function fmtPct(rawRatio: string | number | null | undefined, digits = 1): string {
  const n = Number(rawRatio ?? 0);
  if (!Number.isFinite(n)) return "0.0%";
  return `${(n * 100).toFixed(digits)}%`;
}
