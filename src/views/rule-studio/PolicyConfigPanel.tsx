import React, { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Save, Trash2, X } from "lucide-react";
import { DeptCodePicker, formatDeptLabel, useOrgDeptOptions } from "../../components/DeptCodePicker";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import { RegionPacksPanel } from "./RegionPacksPanel";
import { PolicyAuditLog, PolicyEntry, RuleSeverity, SEVERITY_META } from "./ruleTypes";

type SelfPayPatientMode = "exempt" | "audit_self_pay_rules" | "full";
type PolicyModuleKey = "all" | "pre_order" | "in_stay" | "pre_discharge" | "pre_upload" | "common";

const POLICY_KEY_MODULE: Record<string, Exclude<PolicyModuleKey, "all">> = {
  pre_order_config: "pre_order",
  self_pay_exempt: "in_stay",
  self_pay_notice_scope: "in_stay",
  workflow_guard: "in_stay",
  confirm_required: "in_stay",
  dept_downgrade_blacklist: "in_stay",
  pre_discharge_price_check: "pre_discharge",
  require_self_pay_notice_on_discharge: "pre_discharge",
  skip_audit_complete_depts: "pre_discharge",
  fixed_stay_fee_config: "pre_discharge",
  pre_upload_config: "pre_upload",
  org_profile: "common",
  unmapped_alert_mode: "common"
};

const POLICY_MODULE_META: Record<
  Exclude<PolicyModuleKey, "all">,
  { title: string; codes: string; desc: string; hint?: string }
> = {
  pre_order: {
    title: "医生开单实时校验",
    codes: "1020 / 1022",
    desc: "医生下达医嘱时的查库等待上限、缓存保留时长、观察模式与实时查库开关",
    hint: "病历读取设置位于上方「病历与诊断同步」页签；HIS 计费内码位于『医保贯标对码 → 编辑』"
  },
  in_stay: {
    title: "事中审核与特批",
    codes: "2001",
    desc: "在院计费审核的自费免检/告知范围、特批额度短路、医生确认与科室禁降级保护",
    hint: "定时巡检与自动销账设置位于上方「定时自动巡检」页签"
  },
  pre_discharge: {
    title: "预出院与归档",
    codes: "1010 / 1013 / 2012 / 3000",
    desc: "办理预出院/归档时的物价与血糖精算闸门、告知书硬阻断、免检科室及固定费用精算参数",
    hint: "床位/护理/诊查编码字典、知情同意书与重点监控药清单位于上方「预出院基础字典」页签"
  },
  pre_upload: {
    title: "医保上传前校验",
    codes: "2301 / HISPostInsurCheck",
    desc: "上传医保 2301 前的 7 维硬门禁（备案、禁医保科室、未核销拦截、自费冲突、三要素贯标、金额一致性）与灰度观察策略",
    hint: "不上传编码白名单与病例体检请前往『临床合规智审 → 上传前校验』"
  },
  common: {
    title: "通用基础与对码",
    codes: "全场景",
    desc: "跨事前/事中/预出院共用的医院机构画像与未对码项目默认处置策略"
  }
};

interface PreOrderDeptOverride {
  scope_code: string;
  shadow_only_pass?: boolean;
  self_pay_patient_mode?: SelfPayPatientMode;
  enable_his_cold_fetch?: boolean;
  enable_fast_indicators?: boolean;
}

const SELF_PAY_MODE_OPTIONS: ReadonlyArray<{ k: SelfPayPatientMode; t: string; d: string }> = [
  { k: "exempt", t: "全豁免", d: "纯自费患者直接放行" },
  { k: "audit_self_pay_rules", t: "仅跑自费适用规则", d: "默认按自费标记，仅校验适用规则" },
  { k: "full", t: "全量审核", d: "与医保患者一致执行全部规则" }
];

interface PolicyConfigPanelProps {
  onNotify: (msg: string, isErr?: boolean) => void;
  onSnapshotVersion?: (v: number) => void;
  onSwitchSettingsTab?: (tab: "patrol" | "emr" | "pre_discharge_dict" | "pre_upload") => void;
}

const LOG_TYPE_LABEL: Record<string, string> = {
  policy_setting_update: "策略变更",
  rule_category_tree_update: "分类树更新",
  rule_term_sync: "词条同步",
  "region_pack.created": "新增地区包",
  "region_pack.updated": "更新地区包",
  "region_pack.deleted": "删除地区包",
  "region_pack.active_changed": "切换生效地区",
  "rule.batch_tier_assigned": "批量归属层级"
};

export const PolicyConfigPanel: React.FC<PolicyConfigPanelProps> = ({
  onNotify,
  onSnapshotVersion,
  onSwitchSettingsTab
}) => {
  const [selfPayExempt, setSelfPayExempt] = useState(true);
  const [confirmRequired, setConfirmRequired] = useState(false);
  const [workflowGuard, setWorkflowGuard] = useState(true);
  const [unmappedMode, setUnmappedMode] = useState<"pass" | "warn" | "block">("warn");
  const [noticeSeverities, setNoticeSeverities] = useState<string[]>(["self_pay", "block"]);
  const [deptBlacklist, setDeptBlacklist] = useState<string[]>([]);
  const [newDept, setNewDept] = useState("");
  const [preDischargePriceCheck, setPreDischargePriceCheck] = useState(false);
  const [requireSelfPayNotice, setRequireSelfPayNotice] = useState(false);
  const [skipDepts, setSkipDepts] = useState<string[]>([]);
  const [newSkipDept, setNewSkipDept] = useState("");
  const [orgGrade, setOrgGrade] = useState("三级甲等");
  const [orgType, setOrgType] = useState("综合医院");
  const [orgName, setOrgName] = useState("");
  const [admitGraceSec, setAdmitGraceSec] = useState("299");
  const [hourTolerance, setHourTolerance] = useState("0.2");
  const [dischargeDayBillable, setDischargeDayBillable] = useState(false);
  const [daySurgeryBillable, setDaySurgeryBillable] = useState(false);
  const [icuInDailyNursing, setIcuInDailyNursing] = useState(false);
  const [icuOutDailyNursing, setIcuOutDailyNursing] = useState(false);
  const [hourlyCountsAsDaily, setHourlyCountsAsDaily] = useState(true);
  const [rawFixedStayFeeCfg, setRawFixedStayFeeCfg] = useState<Record<string, unknown>>({});
  // Pre-order real-time config (policy_key: pre_order_config)
  const [preShadowOnlyPass, setPreShadowOnlyPass] = useState(false);
  const [preOrderConfigPersisted, setPreOrderConfigPersisted] = useState(false);
  const [preEnableColdFetch, setPreEnableColdFetch] = useState(true);
  const [preEnableFastIndicators, setPreEnableFastIndicators] = useState(true);
  const [preEnableAsyncLog, setPreEnableAsyncLog] = useState(true);
  const [preLiveContractFetch, setPreLiveContractFetch] = useState(false);
  const [preSelfPayMode, setPreSelfPayMode] = useState<SelfPayPatientMode>("audit_self_pay_rules");
  const [preBudgetMs, setPreBudgetMs] = useState("120");
  const [preChargesTtl, setPreChargesTtl] = useState("45");
  const [preDiagTtl, setPreDiagTtl] = useState("900");
  const [preInsurTtl, setPreInsurTtl] = useState("1800");
  const [preIndicatorTtl, setPreIndicatorTtl] = useState("120");
  const [preAdvancedOpen, setPreAdvancedOpen] = useState(false);
  const [preOrderDeptOverrides, setPreOrderDeptOverrides] = useState<PreOrderDeptOverride[]>([]);
  const [newOverrideDept, setNewOverrideDept] = useState("");
  const [newOverrideShadow, setNewOverrideShadow] = useState<"false" | "true">("false");
  const [newOverrideSpMode, setNewOverrideSpMode] = useState<"" | SelfPayPatientMode>("");
  // Pre-upload config (policy_key: pre_upload_config)
  const [upShadowOnlyPass, setUpShadowOnlyPass] = useState(false);
  const [upRequireInsurCode, setUpRequireInsurCode] = useState(true);
  const [upCheckDdMode, setUpCheckDdMode] = useState<"off" | "warn" | "block">("warn");
  const [upBlockOpenFindings, setUpBlockOpenFindings] = useState(true);
  const [upBlockSpConflict, setUpBlockSpConflict] = useState(true);
  const [upCheckAmount, setUpCheckAmount] = useState(true);
  const [upAmountTolerance, setUpAmountTolerance] = useState("0.01");
  const [upRequireInsurReg, setUpRequireInsurReg] = useState(false);
  const [upNoInsurDepts, setUpNoInsurDepts] = useState<string[]>([]);
  const [upNewNoInsurDept, setUpNewNoInsurDept] = useState("");
  const [upNoInsurSev, setUpNoInsurSev] = useState<"warn" | "self_pay" | "block">("block");
  const [upEmitFullDetail, setUpEmitFullDetail] = useState(true);
  const [upFetchTimeoutMs, setUpFetchTimeoutMs] = useState("1500");
  const [upPersistRun, setUpPersistRun] = useState(true);
  const [upBatchConc, setUpBatchConc] = useState("4");
  const [preUploadDeptOverrides, setPreUploadDeptOverrides] = useState<
    Array<{
      scope_code: string;
      shadow_only_pass?: boolean;
      check_dept_doctor_mapping?: "off" | "warn" | "block";
    }>
  >([]);
  const [upNewOverrideDept, setUpNewOverrideDept] = useState("");
  const [upNewOverrideShadow, setUpNewOverrideShadow] = useState<"false" | "true">("false");
  const [upNewOverrideDd, setUpNewOverrideDd] = useState<"" | "off" | "warn" | "block">("");
  const [auditLogs, setAuditLogs] = useState<PolicyAuditLog[]>([]);
  const [activeModule, setActiveModule] = useState<PolicyModuleKey>("all");
  const [busy, setBusy] = useState("");
  const { byCodeMap: deptByCode } = useOrgDeptOptions();

  const loadAll = useCallback(async () => {
    try {
      const [policies, logs] = await Promise.all([
        apiFetch<PolicyEntry[]>("/api/v1/rules/policies"),
        apiFetch<PolicyAuditLog[]>("/api/v1/rules/policies/audit-logs?limit=15")
      ]);
      const deptOverrides: PreOrderDeptOverride[] = [];
      const upDeptOverrides: Array<{
        scope_code: string;
        shadow_only_pass?: boolean;
        check_dept_doctor_mapping?: "off" | "warn" | "block";
      }> = [];
      let hasGlobalPreOrder = false;
      for (const p of policies) {
        const val = p.policy_value || {};
        if (p.policy_key === "self_pay_exempt" && p.scope_code === "ALL") {
          setSelfPayExempt(val.enabled !== false);
        } else if (p.policy_key === "pre_order_config") {
          if (p.scope_code === "ALL") {
            hasGlobalPreOrder = true;
            if (typeof val.shadow_only_pass === "boolean") setPreShadowOnlyPass(val.shadow_only_pass);
            if (typeof val.enable_his_cold_fetch === "boolean") setPreEnableColdFetch(val.enable_his_cold_fetch);
            if (typeof val.enable_fast_indicators === "boolean") setPreEnableFastIndicators(val.enable_fast_indicators);
            if (typeof val.enable_async_log === "boolean") setPreEnableAsyncLog(val.enable_async_log);
            const spm = String(val.self_pay_patient_mode || "");
            if (spm === "exempt" || spm === "audit_self_pay_rules" || spm === "full") {
              setPreSelfPayMode(spm);
            }
            if (val.cold_fetch_budget_ms !== undefined && val.cold_fetch_budget_ms !== null) {
              setPreBudgetMs(String(val.cold_fetch_budget_ms));
            }
            if (val.charges_cache_ttl_sec !== undefined && val.charges_cache_ttl_sec !== null) {
              setPreChargesTtl(String(val.charges_cache_ttl_sec));
            }
            if (val.diag_cache_ttl_sec !== undefined && val.diag_cache_ttl_sec !== null) {
              setPreDiagTtl(String(val.diag_cache_ttl_sec));
            }
            if (val.insur_cache_ttl_sec !== undefined && val.insur_cache_ttl_sec !== null) {
              setPreInsurTtl(String(val.insur_cache_ttl_sec));
            }
            if (val.indicator_cache_ttl_sec !== undefined && val.indicator_cache_ttl_sec !== null) {
              setPreIndicatorTtl(String(val.indicator_cache_ttl_sec));
            }
          } else {
            const ov: PreOrderDeptOverride = { scope_code: p.scope_code };
            if (typeof val.shadow_only_pass === "boolean") ov.shadow_only_pass = val.shadow_only_pass;
            const spm = String(val.self_pay_patient_mode || "");
            if (spm === "exempt" || spm === "audit_self_pay_rules" || spm === "full") {
              ov.self_pay_patient_mode = spm;
            }
            if (typeof val.enable_his_cold_fetch === "boolean") ov.enable_his_cold_fetch = val.enable_his_cold_fetch;
            if (typeof val.enable_fast_indicators === "boolean") ov.enable_fast_indicators = val.enable_fast_indicators;
            deptOverrides.push(ov);
          }
        } else if (p.policy_key === "pre_upload_config") {
          if (p.scope_code === "ALL") {
            if (typeof val.shadow_only_pass === "boolean") setUpShadowOnlyPass(val.shadow_only_pass);
            if (typeof val.require_insur_code === "boolean") setUpRequireInsurCode(val.require_insur_code);
            const ddm = String(val.check_dept_doctor_mapping || "");
            if (ddm === "off" || ddm === "warn" || ddm === "block") setUpCheckDdMode(ddm);
            if (typeof val.block_on_open_findings === "boolean") setUpBlockOpenFindings(val.block_on_open_findings);
            if (typeof val.block_on_self_pay_conflict === "boolean") setUpBlockSpConflict(val.block_on_self_pay_conflict);
            if (typeof val.check_amount_consistency === "boolean") setUpCheckAmount(val.check_amount_consistency);
            if (val.amount_tolerance !== undefined && val.amount_tolerance !== null) setUpAmountTolerance(String(val.amount_tolerance));
            if (typeof val.require_insur_reg === "boolean") setUpRequireInsurReg(val.require_insur_reg);
            if (Array.isArray(val.no_insur_pay_depts)) setUpNoInsurDepts(val.no_insur_pay_depts.map(String));
            const nisev = String(val.no_insur_pay_severity || "");
            if (nisev === "warn" || nisev === "self_pay" || nisev === "block") setUpNoInsurSev(nisev);
            if (typeof val.emit_full_legacy_detail === "boolean") setUpEmitFullDetail(val.emit_full_legacy_detail);
            if (val.his_fetch_timeout_ms !== undefined && val.his_fetch_timeout_ms !== null) setUpFetchTimeoutMs(String(val.his_fetch_timeout_ms));
            if (typeof val.persist_audit_run === "boolean") setUpPersistRun(val.persist_audit_run);
            if (val.batch_max_concurrency !== undefined && val.batch_max_concurrency !== null) setUpBatchConc(String(val.batch_max_concurrency));
          } else {
            const ov: {
              scope_code: string;
              shadow_only_pass?: boolean;
              check_dept_doctor_mapping?: "off" | "warn" | "block";
            } = { scope_code: p.scope_code };
            if (typeof val.shadow_only_pass === "boolean") ov.shadow_only_pass = val.shadow_only_pass;
            const ddm = String(val.check_dept_doctor_mapping || "");
            if (ddm === "off" || ddm === "warn" || ddm === "block") ov.check_dept_doctor_mapping = ddm;
            upDeptOverrides.push(ov);
          }
        } else if (p.policy_key === "pre_order_live_contract_fetch" && p.scope_code === "ALL") {
          setPreLiveContractFetch(Boolean(val.enabled));
        } else if (p.policy_key === "confirm_required" && p.scope_code === "ALL") {
          setConfirmRequired(Boolean(val.enabled));
        } else if (p.policy_key === "workflow_guard" && p.scope_code === "ALL") {
          setWorkflowGuard(val.enabled !== false);
        } else if (p.policy_key === "unmapped_alert_mode" && p.scope_code === "ALL") {
          const m = String(val.mode || "warn");
          if (m === "pass" || m === "warn" || m === "block") setUnmappedMode(m);
        } else if (p.policy_key === "self_pay_notice_scope" && p.scope_code === "ALL") {
          if (Array.isArray(val.severities)) setNoticeSeverities(val.severities.map(String));
        } else if (p.policy_key === "dept_downgrade_blacklist" && p.scope_code === "ALL") {
          if (Array.isArray(val.dept_codes)) setDeptBlacklist(val.dept_codes.map(String));
        } else if (p.policy_key === "pre_discharge_price_check" && p.scope_code === "ALL") {
          setPreDischargePriceCheck(Boolean(val.enabled));
        } else if (p.policy_key === "require_self_pay_notice_on_discharge" && p.scope_code === "ALL") {
          setRequireSelfPayNotice(Boolean(val.enabled));
        } else if (p.policy_key === "skip_audit_complete_depts" && p.scope_code === "ALL") {
          if (Array.isArray(val.dept_codes)) setSkipDepts(val.dept_codes.map(String));
        } else if (p.policy_key === "org_profile" && p.scope_code === "ALL") {
          if (typeof val.org_grade === "string" && val.org_grade.trim()) setOrgGrade(val.org_grade.trim());
          if (typeof val.org_type === "string" && val.org_type.trim()) setOrgType(val.org_type.trim());
          if (typeof val.org_name === "string") setOrgName(val.org_name);
        } else if (p.policy_key === "fixed_stay_fee_config" && p.scope_code === "ALL") {
          setRawFixedStayFeeCfg(val && typeof val === "object" ? { ...val } : {});
          if (val.admit_grace_seconds !== undefined && val.admit_grace_seconds !== null) {
            setAdmitGraceSec(String(val.admit_grace_seconds));
          }
          if (val.hour_tolerance !== undefined && val.hour_tolerance !== null) {
            setHourTolerance(String(val.hour_tolerance));
          }
          if (typeof val.discharge_day_billable === "boolean") setDischargeDayBillable(val.discharge_day_billable);
          if (typeof val.day_surgery_billable === "boolean") setDaySurgeryBillable(val.day_surgery_billable);
          if (typeof val.icu_in_daily_nursing === "boolean") setIcuInDailyNursing(val.icu_in_daily_nursing);
          if (typeof val.icu_out_daily_nursing === "boolean") setIcuOutDailyNursing(val.icu_out_daily_nursing);
          if (typeof val.hourly_counts_as_daily === "boolean") setHourlyCountsAsDaily(val.hourly_counts_as_daily);
        }
      }
      setPreOrderConfigPersisted(hasGlobalPreOrder);
      if (!hasGlobalPreOrder) {
        setPreShadowOnlyPass(false);
      }
      deptOverrides.sort((a, b) => a.scope_code.localeCompare(b.scope_code));
      setPreOrderDeptOverrides(deptOverrides);
      upDeptOverrides.sort((a, b) => a.scope_code.localeCompare(b.scope_code));
      setPreUploadDeptOverrides(upDeptOverrides);
      setAuditLogs(logs || []);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载全局控费策略失败", true);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const savePolicy = async (key: string, value: Record<string, unknown>, description: string) => {
    setBusy(key);
    try {
      const res = await apiFetch<{ snapshot_version: number }>(`/api/v1/rules/policies/${key}`, {
        method: "PUT",
        body: JSON.stringify({ scope_type: "global", scope_code: "ALL", policy_value: value, description })
      });
      onSnapshotVersion?.(res.snapshot_version);
      if (key === "pre_order_config") setPreOrderConfigPersisted(true);
      onNotify(`「${description}」已保存并热刷新引擎 (v${res.snapshot_version})`);
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : `保存策略失败`, true);
    } finally {
      setBusy("");
    }
  };

  const addDept = () => {
    const code = newDept.trim().toUpperCase();
    if (!code || deptBlacklist.includes(code)) return;
    setDeptBlacklist((prev) => [...prev, code]);
    setNewDept("");
  };

  const addSkipDept = () => {
    const code = newSkipDept.trim().toUpperCase();
    if (!code || skipDepts.includes(code)) return;
    setSkipDepts((prev) => [...prev, code]);
    setNewSkipDept("");
  };

  const toggleNoticeSev = (sev: string) => {
    setNoticeSeverities((prev) => (prev.includes(sev) ? prev.filter((s) => s !== sev) : [...prev, sev]));
  };

  const buildPreOrderPayload = (overrides?: Record<string, unknown>): Record<string, unknown> | null => {
    const numFields: Array<[string, string, number, number, string]> = [
      ["cold_fetch_budget_ms", preBudgetMs, 30, 500, "实时查医院库最长等待（毫秒）"],
      ["charges_cache_ttl_sec", preChargesTtl, 15, 300, "历史费用缓存保留时长（秒）"],
      ["diag_cache_ttl_sec", preDiagTtl, 60, 3600, "患者诊断缓存保留时长（秒）"],
      ["insur_cache_ttl_sec", preInsurTtl, 300, 7200, "参保类型缓存保留时长（秒）"],
      ["indicator_cache_ttl_sec", preIndicatorTtl, 30, 600, "审核指标缓存保留时长（秒）"]
    ];
    const parsedNums: Record<string, number> = {};
    for (const [k, raw, lo, hi, label] of numFields) {
      const iv = Number.parseInt(raw, 10);
      if (!Number.isInteger(iv) || iv < lo || iv > hi) {
        onNotify(`${label}必须为 ${lo}~${hi} 的整数`, true);
        return null;
      }
      parsedNums[k] = iv;
    }
    return {
      shadow_only_pass: preShadowOnlyPass,
      enable_his_cold_fetch: preEnableColdFetch,
      enable_fast_indicators: preEnableFastIndicators,
      enable_async_log: preEnableAsyncLog,
      self_pay_patient_mode: preSelfPayMode,
      ...parsedNums,
      ...(overrides || {})
    };
  };

  const savePreOrderGlobal = async (overrides?: Record<string, unknown>, label = "事前开单实时校验策略") => {
    const payload = buildPreOrderPayload(overrides);
    if (!payload) return;
    await savePolicy("pre_order_config", payload, label);
  };

  const savePreOrderDeptOverride = async () => {
    const dept = newOverrideDept.trim().toUpperCase();
    if (!dept || dept === "ALL") {
      onNotify("请输入有效的试点科室编码（不能为 ALL）", true);
      return;
    }
    const val: Record<string, unknown> = { shadow_only_pass: newOverrideShadow === "true" };
    if (newOverrideSpMode) val.self_pay_patient_mode = newOverrideSpMode;
    setBusy(`pre_dept_${dept}`);
    try {
      const res = await apiFetch<{ snapshot_version: number }>("/api/v1/rules/policies/pre_order_config", {
        method: "PUT",
        body: JSON.stringify({
          scope_type: "dept",
          scope_code: dept,
          policy_value: val,
          description: `事前开单科室覆盖 (${dept})`
        })
      });
      onSnapshotVersion?.(res.snapshot_version);
      onNotify(`科室「${dept}」事前开单灰度覆盖已保存 (v${res.snapshot_version})`);
      setNewOverrideDept("");
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存科室覆盖失败", true);
    } finally {
      setBusy("");
    }
  };

  const deletePreOrderDeptOverride = async (dept: string) => {
    setBusy(`pre_del_${dept}`);
    try {
      const res = await apiFetch<{ snapshot_version: number }>(
        `/api/v1/rules/policies/pre_order_config?scope_code=${encodeURIComponent(dept)}`,
        { method: "DELETE" }
      );
      onSnapshotVersion?.(res.snapshot_version);
      onNotify(`已移除科室「${dept}」覆盖，回退为全局策略 (v${res.snapshot_version})`);
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除科室覆盖失败", true);
    } finally {
      setBusy("");
    }
  };

  const savePreUploadGlobal = async (overrides?: Record<string, unknown>, label = "医保上传前校验策略") => {
    const toMs = Number.parseInt(upFetchTimeoutMs, 10);
    if (!Number.isInteger(toMs) || toMs < 200 || toMs > 5000) {
      onNotify("HIS 拉取超时上限必须为 200~5000 的整数", true);
      return;
    }
    const conc = Number.parseInt(upBatchConc, 10);
    if (!Number.isInteger(conc) || conc < 1 || conc > 16) {
      onNotify("批量预检并发上限必须为 1~16 的整数", true);
      return;
    }
    const payload: Record<string, unknown> = {
      shadow_only_pass: upShadowOnlyPass,
      require_insur_code: upRequireInsurCode,
      check_dept_doctor_mapping: upCheckDdMode,
      block_on_open_findings: upBlockOpenFindings,
      block_on_self_pay_conflict: upBlockSpConflict,
      check_amount_consistency: upCheckAmount,
      amount_tolerance: upAmountTolerance.trim() || "0.01",
      require_insur_reg: upRequireInsurReg,
      no_insur_pay_depts: upNoInsurDepts,
      no_insur_pay_severity: upNoInsurSev,
      emit_full_legacy_detail: upEmitFullDetail,
      his_fetch_timeout_ms: toMs,
      persist_audit_run: upPersistRun,
      batch_max_concurrency: conc,
      ...(overrides || {})
    };
    await savePolicy("pre_upload_config", payload, label);
  };

  const addUpNoInsurDept = () => {
    const code = upNewNoInsurDept.trim().toUpperCase();
    if (!code || upNoInsurDepts.includes(code)) return;
    setUpNoInsurDepts((prev) => [...prev, code]);
    setUpNewNoInsurDept("");
  };

  const savePreUploadDeptOverride = async () => {
    const dept = upNewOverrideDept.trim().toUpperCase();
    if (!dept || dept === "ALL") {
      onNotify("请输入有效的试点科室编码（不能为 ALL）", true);
      return;
    }
    const val: Record<string, unknown> = { shadow_only_pass: upNewOverrideShadow === "true" };
    if (upNewOverrideDd) val.check_dept_doctor_mapping = upNewOverrideDd;
    setBusy(`up_dept_${dept}`);
    try {
      const res = await apiFetch<{ snapshot_version: number }>("/api/v1/rules/policies/pre_upload_config", {
        method: "PUT",
        body: JSON.stringify({
          scope_type: "dept",
          scope_code: dept,
          policy_value: val,
          description: `医保上传前校验科室覆盖 (${dept})`
        })
      });
      onSnapshotVersion?.(res.snapshot_version);
      onNotify(`科室「${dept}」上传前校验覆盖已保存 (v${res.snapshot_version})`);
      setUpNewOverrideDept("");
      setUpNewOverrideDd("");
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存科室覆盖失败", true);
    } finally {
      setBusy("");
    }
  };

  const deletePreUploadDeptOverride = async (dept: string) => {
    setBusy(`up_del_${dept}`);
    try {
      const res = await apiFetch<{ snapshot_version: number }>(
        `/api/v1/rules/policies/pre_upload_config?scope_code=${encodeURIComponent(dept)}`,
        { method: "DELETE" }
      );
      onSnapshotVersion?.(res.snapshot_version);
      onNotify(`已移除科室「${dept}」上传前校验覆盖，回退为全局策略 (v${res.snapshot_version})`);
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除科室覆盖失败", true);
    } finally {
      setBusy("");
    }
  };

  const showModule = (m: Exclude<PolicyModuleKey, "all">) => activeModule === "all" || activeModule === m;

  const filteredAuditLogs =
    activeModule === "all"
      ? auditLogs
      : auditLogs.filter((log) => {
          const pk = String((log.event_detail && log.event_detail.policy_key) || "");
          return POLICY_KEY_MODULE[pk] === activeModule;
        });

  const renderSectionHeader = (m: Exclude<PolicyModuleKey, "all">) => {
    const meta = POLICY_MODULE_META[m];
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          gap: 12,
          flexWrap: "wrap",
          paddingBottom: 6,
          borderBottom: "2px solid #e2e8f0"
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 15 }}>{meta.title}</strong>
            <span className="pill pill-blue" style={{ fontSize: 11 }}>{meta.codes}</span>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{meta.desc}</div>
        </div>
        {meta.hint && (
          <div style={{ fontSize: 11.5, color: "var(--text-sub)", maxWidth: 540, textAlign: "right", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <span>{meta.hint}</span>
            {onSwitchSettingsTab && m === "pre_order" && (
              <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => onSwitchSettingsTab("emr")}>
                去病历同步
              </button>
            )}
            {onSwitchSettingsTab && m === "in_stay" && (
              <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => onSwitchSettingsTab("patrol")}>
                去定时巡检
              </button>
            )}
            {onSwitchSettingsTab && m === "pre_discharge" && (
              <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => onSwitchSettingsTab("pre_discharge_dict")}>
                去预出院字典
              </button>
            )}
            {onSwitchSettingsTab && m === "pre_upload" && (
              <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11 }} onClick={() => onSwitchSettingsTab("pre_upload")}>
                去上传前校验
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Business Module Switcher */}
      <div
        className="card"
        style={{
          padding: "10px 14px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap"
        }}
      >
        <div className="rs-seg-group" style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
          {(
            [
              ["all", "全部模块", "5 组"],
              ["pre_order", "事前开单 (1020)", preShadowOnlyPass ? "灰度中" : "正式"],
              ["in_stay", "事中审核 (2001)", selfPayExempt ? "免检开" : "免检关"],
              ["pre_discharge", "预出院与归档", preDischargePriceCheck ? "闸门开" : "闸门关"],
              ["pre_upload", "医保上传前 (2301)", upShadowOnlyPass ? "灰度中" : "正式"],
              ["common", "通用基础与对码", unmappedMode === "warn" ? "警示" : unmappedMode === "block" ? "阻断" : "放行"]
            ] as const
          ).map(([key, label, badge]) => (
            <button
              key={key}
              type="button"
              className={`rs-seg-btn ${activeModule === key ? "active" : ""}`}
              onClick={() => setActiveModule(key)}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <span>{label}</span>
              <span style={{ fontSize: 10.5, opacity: 0.78 }}>{badge}</span>
            </button>
          ))}
        </div>
        <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
          按业务环节分组维护 · 保存后立即生效，无需重启系统
        </div>
      </div>

      {/* Module 1: Pre-order (1020 / 1022) */}
      {showModule("pre_order") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {renderSectionHeader("pre_order")}
          <div className="rs-policy-grid">
            {/* Card 0: Pre-order Real-time Config (full width) */}
            <div
              className="card"
              style={{ gridColumn: "1 / -1", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
            >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 14.5 }}>医生开单实时校验与缓存设置</strong>
                <span className={`pill ${preShadowOnlyPass ? "pill-amber" : "pill-green"}`} style={{ fontSize: 11 }}>
                  {preShadowOnlyPass ? "观察模式（仅记录不弹窗拦截）" : "正式生效模式"}
                </span>
                {!preOrderConfigPersisted && (
                  <span
                    className="pill"
                    style={{ fontSize: 11, background: "#F1F5F9", color: "#475569", border: "1px solid #E2E8F0" }}
                    title="数据库尚无显式全局 pre_order_config 记录，当前按系统默认值运行；首次灰度上线建议显式保存为观察模式"
                  >
                    未显式保存（当前按系统默认运行）
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                全局即时生效，支持按科室单独设置观察模式与纯自费患者审核方式
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 12, color: "var(--text-sub)", fontWeight: 600 }}>观察模式</span>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={preShadowOnlyPass}
                  disabled={busy === "pre_order_config"}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setPreShadowOnlyPass(next);
                    void savePreOrderGlobal(
                      { shadow_only_pass: next },
                      next ? "医生开单观察模式" : "医生开单正式生效模式"
                    );
                  }}
                />
                <span className="toggle-slider blue" />
              </label>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
              gap: 10,
              borderTop: "1px solid #eef2f6",
              paddingTop: 10
            }}
          >
            {(
              [
                [
                  "enable_his_cold_fetch",
                  "缓存没有时实时查医院库",
                  "缓存未命中时限时补齐诊断/险种/历史费用",
                  preEnableColdFetch,
                  setPreEnableColdFetch
                ],
                [
                  "enable_fast_indicators",
                  "启用常用审核指标快速计算",
                  "预算内按需加载检验/麻醉等常用指标",
                  preEnableFastIndicators,
                  setPreEnableFastIndicators
                ],
                [
                  "enable_async_log",
                  "后台异步保存审核记录（不拖慢开单）",
                  "异步批量写入审核日志，不影响医生开医嘱速度",
                  preEnableAsyncLog,
                  setPreEnableAsyncLog
                ]
              ] as const
            ).map(([k, title, desc, checked, setter]) => (
              <div
                key={k}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 10px",
                  border: "1px solid #eef2f6",
                  borderRadius: 8
                }}
              >
                <div>
                  <div style={{ fontSize: 12.5, fontWeight: 600 }}>{title}</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{desc}</div>
                </div>
                <label className="toggle">
                  <input type="checkbox" checked={checked} onChange={(e) => setter(e.target.checked)} />
                  <span className="toggle-slider blue" />
                </label>
              </div>
            ))}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                padding: "8px 10px",
                border: "1px solid #eef2f6",
                borderRadius: 8
              }}
            >
              <div>
                <div style={{ fontSize: 12.5, fontWeight: 600 }}>允许非常用指标实时查医院库</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  开启后，非常用规则指标也可实时查医院库，可能略增开单耗时
                </div>
              </div>
              <label className="toggle">
                <input
                  type="checkbox"
                  checked={preLiveContractFetch}
                  disabled={busy === "pre_order_live_contract_fetch"}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setPreLiveContractFetch(next);
                    void savePolicy("pre_order_live_contract_fetch", { enabled: next }, "非常用指标实时查库");
                  }}
                />
                <span className="toggle-slider blue" />
              </label>
            </div>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)", marginBottom: 6 }}>
              纯自费患者（IsInsure=0）审核策略
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {SELF_PAY_MODE_OPTIONS.map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  className={`rs-choice-card ${preSelfPayMode === opt.k ? "active" : ""}`}
                  style={{ flex: "1 1 180px" }}
                  onClick={() => setPreSelfPayMode(opt.k)}
                >
                  <div style={{ fontWeight: 700, fontSize: 12.5 }}>{opt.t}</div>
                  <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{opt.d}</div>
                </button>
              ))}
            </div>
          </div>

          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 10 }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setPreAdvancedOpen((v) => !v)}
              style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
            >
              {preAdvancedOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              高级性能与缓存参数
            </button>
            {preAdvancedOpen && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                  gap: 8,
                  marginTop: 10
                }}
              >
                {(
                  [
                    ["实时查医院库最长等待（毫秒）", "30~500", preBudgetMs, setPreBudgetMs, 30, 500],
                    ["历史费用缓存保留时长（秒）", "15~300", preChargesTtl, setPreChargesTtl, 15, 300],
                    ["患者诊断缓存保留时长（秒）", "60~3600", preDiagTtl, setPreDiagTtl, 60, 3600],
                    ["参保类型缓存保留时长（秒）", "300~7200", preInsurTtl, setPreInsurTtl, 300, 7200],
                    ["审核指标缓存保留时长（秒）", "30~600", preIndicatorTtl, setPreIndicatorTtl, 30, 600]
                  ] as const
                ).map(([label, hint, val, setter, minV, maxV]) => (
                  <label key={label} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>
                      {label} <span style={{ color: "var(--text-muted)", fontWeight: 400 }}>({hint})</span>
                    </span>
                    <input
                      className="input tabular"
                      type="number"
                      min={minV}
                      max={maxV}
                      step={1}
                      value={val}
                      onChange={(e) => setter(e.target.value)}
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy === "pre_order_config"}
              onClick={() => void savePreOrderGlobal()}
            >
              <Save size={12} /> 保存全局配置
            </button>
          </div>

          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)" }}>
              按科室单独设置（覆盖全院默认）
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <DeptCodePicker
                value={newOverrideDept}
                onChange={setNewOverrideDept}
                placeholder="选择或输入科室..."
                allowClear
                clearLabel="清空"
                width={200}
              />
              <select
                className="select"
                style={{ width: 180 }}
                value={newOverrideShadow}
                onChange={(e) => setNewOverrideShadow(e.target.value as "false" | "true")}
              >
                <option value="false">正式提醒拦截</option>
                <option value="true">仅观察不拦截</option>
              </select>
              <select
                className="select"
                style={{ width: 185 }}
                value={newOverrideSpMode}
                onChange={(e) => setNewOverrideSpMode(e.target.value as "" | SelfPayPatientMode)}
              >
                <option value="">纯自费策略跟随全局</option>
                {SELF_PAY_MODE_OPTIONS.map((o) => (
                  <option key={o.k} value={o.k}>{o.t}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy.startsWith("pre_dept_")}
                onClick={() => void savePreOrderDeptOverride()}
              >
                添加/更新科室覆盖
              </button>
            </div>
            <div className="rs-chip-row" style={{ minHeight: 28 }}>
              {preOrderDeptOverrides.map((ov) => (
                <span
                  key={ov.scope_code}
                  className={`pill ${ov.shadow_only_pass === false ? "pill-green" : "pill-amber"}`}
                  style={{ fontSize: 12, padding: "3px 9px", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <strong>{formatDeptLabel(ov.scope_code, deptByCode)}</strong>
                  <span>{ov.shadow_only_pass === false ? "正式提醒拦截" : "仅观察不拦截"}</span>
                  {ov.self_pay_patient_mode && (
                    <span style={{ opacity: 0.85 }}>
                      · {SELF_PAY_MODE_OPTIONS.find((x) => x.k === ov.self_pay_patient_mode)?.t || ov.self_pay_patient_mode}
                    </span>
                  )}
                  <button
                    type="button"
                    title={`删除科室 ${ov.scope_code} 覆盖`}
                    disabled={busy === `pre_del_${ov.scope_code}`}
                    onClick={() => void deletePreOrderDeptOverride(ov.scope_code)}
                    style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit", padding: 0, display: "inline-flex" }}
                  >
                    <Trash2 size={11} />
                  </button>
                </span>
              ))}
              {preOrderDeptOverrides.length === 0 && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无科室覆盖，全院均跟随全局策略</span>
              )}
            </div>
          </div>
        </div>
          </div>
        </section>
      )}

      {/* Module 2: In-stay Audit & Approvals (2001) */}
      {showModule("in_stay") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {renderSectionHeader("in_stay")}
          <div className="rs-policy-grid">
        {/* Card 1: Self-pay */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 14.5 }}>自费项目免检与告知范围</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                控制自费项目是否默认跳过医保控费提示
              </div>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={selfPayExempt}
                onChange={(e) => {
                  const next = e.target.checked;
                  setSelfPayExempt(next);
                  void savePolicy("self_pay_exempt", { enabled: next }, "自费项目免检");
                }}
              />
              <span className="toggle-slider blue" />
            </label>
          </div>
          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)", marginBottom: 7 }}>
              哪些拦截等级要求患者签署《自费告知书》
            </div>
            <div className="rs-chip-row" style={{ marginBottom: 10 }}>
              {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => {
                const active = noticeSeverities.includes(k);
                return (
                  <button
                    key={k}
                    type="button"
                    className={`rs-chip ${active ? "primary-active" : ""}`}
                    onClick={() => toggleNoticeSev(k)}
                  >
                    {SEVERITY_META[k].label}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy === "self_pay_notice_scope"}
              onClick={() => void savePolicy("self_pay_notice_scope", { severities: noticeSeverities }, "自费告知书触发等级")}
            >
              <Save size={12} /> 保存告知范围
            </button>
          </div>
        </div>

        {/* Card 2: Dept downgrade blacklist */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>科室降级黑名单</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              名单内的科室严禁通过绑定覆写降低规则原始拦截等级
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <DeptCodePicker
              value={newDept}
              onChange={setNewDept}
              onSelectAndCommit={(code) => {
                const c = code.trim().toUpperCase();
                if (c && !deptBlacklist.includes(c)) {
                  setDeptBlacklist((prev) => [...prev, c]);
                  setNewDept("");
                }
              }}
              placeholder="选择或输入科室..."
              allowClear
              clearLabel="清空"
              width={220}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={addDept}>添加</button>
          </div>
          <div className="rs-chip-row" style={{ minHeight: 30 }}>
            {deptBlacklist.map((d) => (
              <span key={d} className="pill pill-red" style={{ fontSize: 12, padding: "3px 9px" }}>
                {formatDeptLabel(d, deptByCode)}
                <button
                  type="button"
                  onClick={() => setDeptBlacklist((prev) => prev.filter((x) => x !== d))}
                  style={{ border: 0, background: "transparent", cursor: "pointer", marginLeft: 4, color: "inherit", padding: 0, display: "inline-flex" }}
                >
                  <X size={11} />
                </button>
              </span>
            ))}
            {deptBlacklist.length === 0 && (
              <span style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无禁降级科室</span>
            )}
          </div>
          <div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy === "dept_downgrade_blacklist"}
              onClick={() => void savePolicy("dept_downgrade_blacklist", { dept_codes: deptBlacklist }, "科室降级黑名单")}
            >
              <Save size={12} /> 保存黑名单
            </button>
          </div>
        </div>

        {/* Card 3: Approval & Confirm */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 14.5 }}>特批额度自动短路</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                医保科审批通过且额度/有效期内的项目自动放行
              </div>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={workflowGuard}
                onChange={(e) => {
                  const next = e.target.checked;
                  setWorkflowGuard(next);
                  void savePolicy("workflow_guard", { enabled: next }, "特批额度自动短路");
                }}
              />
              <span className="toggle-slider blue" />
            </label>
          </div>
          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 12, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 14.5 }}>警示级需医生显式确认</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                触发「警示提醒」时要求临床医生填写说明后方可提交
              </div>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={confirmRequired}
                onChange={(e) => {
                  const next = e.target.checked;
                  setConfirmRequired(next);
                  void savePolicy("confirm_required", { enabled: next }, "警示需医生确认");
                }}
              />
              <span className="toggle-slider" />
            </label>
          </div>
        </div>
          </div>
        </section>
      )}

      {/* Module 3: Pre-discharge & Archive (1010/1013/2012/3000) */}
      {showModule("pre_discharge") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {renderSectionHeader("pre_discharge")}
          <div className="rs-policy-grid">
        {/* Card 5: Pre-discharge Gate & Skip Depts */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 14.5 }}>预出院实时闸门与免检科室</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                办理预出院自动触发物价/血糖精算（1013/2012）
              </div>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={preDischargePriceCheck}
                onChange={(e) => {
                  const next = e.target.checked;
                  setPreDischargePriceCheck(next);
                  void savePolicy("pre_discharge_price_check", { enabled: next }, "预出院物价/血糖精算");
                }}
              />
              <span className="toggle-slider blue" />
            </label>
          </div>
          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 13.5 }}>未签自费告知书硬阻断预出院</strong>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                存在未签署告知书的自费项时阻止办理预出院
              </div>
            </div>
            <label className="toggle">
              <input
                type="checkbox"
                checked={requireSelfPayNotice}
                onChange={(e) => {
                  const next = e.target.checked;
                  setRequireSelfPayNotice(next);
                  void savePolicy("require_self_pay_notice_on_discharge", { enabled: next }, "自费告知书硬阻断预出院");
                }}
              />
              <span className="toggle-slider" />
            </label>
          </div>
          <div style={{ borderTop: "1px solid #eef2f6", paddingTop: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)" }}>
              预出院/结算免检完成度科室白名单
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <DeptCodePicker
                value={newSkipDept}
                onChange={setNewSkipDept}
                onSelectAndCommit={(code) => {
                  const c = code.trim().toUpperCase();
                  if (c && !skipDepts.includes(c)) {
                    setSkipDepts((prev) => [...prev, c]);
                    setNewSkipDept("");
                  }
                }}
                placeholder="选择或输入免检科室..."
                allowClear
                clearLabel="清空"
                width={220}
              />
              <button type="button" className="btn btn-sm btn-primary" onClick={addSkipDept}>添加</button>
            </div>
            <div className="rs-chip-row" style={{ minHeight: 26 }}>
              {skipDepts.map((d) => (
                <span key={d} className="pill pill-blue" style={{ fontSize: 12, padding: "3px 9px" }}>
                  {formatDeptLabel(d, deptByCode)}
                  <button
                    type="button"
                    onClick={() => setSkipDepts((prev) => prev.filter((x) => x !== d))}
                    style={{ border: 0, background: "transparent", cursor: "pointer", marginLeft: 4, color: "inherit", padding: 0, display: "inline-flex" }}
                  >
                    <X size={11} />
                  </button>
                </span>
              ))}
              {skipDepts.length === 0 && (
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无免检科室</span>
              )}
            </div>
            <div>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={busy === "skip_audit_complete_depts"}
                onClick={() => void savePolicy("skip_audit_complete_depts", { dept_codes: skipDepts }, "免检完成度科室白名单")}
              >
                <Save size={12} /> 保存免检科室
              </button>
            </div>
          </div>
        </div>

        {/* Card 7: Fixed Stay Fee Precision Config */}
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <strong style={{ fontSize: 14.5 }}>固定住院费用精算参数（床位 / 护理 / 诊察）</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
              控制预出院固定费用、ICU 转科折算与按小时合并医嘱容差
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>入院宽限秒数</span>
              <input
                className="input tabular"
                type="number"
                min={0}
                step={1}
                value={admitGraceSec}
                onChange={(e) => setAdmitGraceSec(e.target.value)}
              />
            </label>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>转科按小时允许误差（小时）</span>
              <input
                className="input tabular"
                type="text"
                inputMode="decimal"
                value={hourTolerance}
                onChange={(e) => setHourTolerance(e.target.value)}
                placeholder="0.2"
              />
            </label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 12 }}>
            {(
              [
                ["discharge_day_billable", "出院当天收费", dischargeDayBillable, setDischargeDayBillable],
                ["day_surgery_billable", "日间手术收床位", daySurgeryBillable, setDaySurgeryBillable],
                ["icu_in_daily_nursing", "入 ICU 收按日护理", icuInDailyNursing, setIcuInDailyNursing],
                ["icu_out_daily_nursing", "出 ICU 收按日护理", icuOutDailyNursing, setIcuOutDailyNursing],
                ["hourly_counts_as_daily", "按小时折算按日护理", hourlyCountsAsDaily, setHourlyCountsAsDaily]
              ] as const
            ).map(([key, label, checked, setter]) => (
              <label key={key} style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={checked} onChange={(e) => setter(e.target.checked)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={busy === "fixed_stay_fee_config"}
              onClick={() => {
                const parsedGrace = Number.parseInt(admitGraceSec, 10);
                if (!Number.isInteger(parsedGrace) || parsedGrace < 0) {
                  onNotify("入院宽限秒数必须为非负整数", true);
                  return;
                }
                const tolText = hourTolerance.trim();
                if (!/^\d+(?:\.\d+)?$/.test(tolText)) {
                  onNotify("转科按小时允许误差必须为非负十进制数", true);
                  return;
                }
                void savePolicy(
                  "fixed_stay_fee_config",
                  {
                    ...rawFixedStayFeeCfg,
                    admit_grace_seconds: parsedGrace,
                    hour_tolerance: tolText,
                    discharge_day_billable: dischargeDayBillable,
                    day_surgery_billable: daySurgeryBillable,
                    icu_in_daily_nursing: icuInDailyNursing,
                    icu_out_daily_nursing: icuOutDailyNursing,
                    hourly_counts_as_daily: hourlyCountsAsDaily
                  },
                  "固定住院费用精算参数"
                );
              }}
            >
              <Save size={12} /> 保存精算参数
            </button>
          </div>
        </div>
          </div>
        </section>
      )}

      {/* Module 4: Pre-upload (2301 / HISPostInsurCheck) */}
      {showModule("pre_upload") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {renderSectionHeader("pre_upload")}
          <div className="rs-policy-grid">
            <div className="card" style={{ gridColumn: "1 / -1", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 14.5 }}>2301 上传前 7 维硬门禁与兼容性策略</strong>
                    <span className={`pill ${upShadowOnlyPass ? "pill-amber" : "pill-green"}`} style={{ fontSize: 11 }}>
                      {upShadowOnlyPass ? "观察模式（放行但留痕真实判定）" : "正式拦截模式"}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                    医保结算上传前的明细校验与 2301 三要素贯标校验
                  </div>
                </div>
                <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600 }}>
                  <span>观察模式</span>
                  <span className="toggle">
                    <input
                      type="checkbox"
                      checked={upShadowOnlyPass}
                      onChange={(e) => setUpShadowOnlyPass(e.target.checked)}
                    />
                    <span className="toggle-slider blue" />
                  </span>
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                {(
                  [
                    ["require_insur_code", "项目医保贯标码必检 (101)", upRequireInsurCode, setUpRequireInsurCode],
                    ["block_on_open_findings", "存在存量未核销阻断禁传", upBlockOpenFindings, setUpBlockOpenFindings],
                    ["block_on_self_pay_conflict", "自费/告知书标记冲突阻断", upBlockSpConflict, setUpBlockSpConflict],
                    ["check_amount_consistency", "Decimal 金额一致性精算", upCheckAmount, setUpCheckAmount],
                    ["require_insur_reg", "强校验医保入院备案 (iar1)", upRequireInsurReg, setUpRequireInsurReg],
                    ["emit_full_legacy_detail", "兼容层原序全量回传 Detail[]", upEmitFullDetail, setUpEmitFullDetail],
                    ["persist_audit_run", "持久化每次上传前校验记录", upPersistRun, setUpPersistRun]
                  ] as Array<[string, string, boolean, (v: boolean) => void]>
                ).map(([k, lbl, val, setter]) => (
                  <label
                    key={k}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      border: "1px solid #E2E8F0",
                      borderRadius: 8,
                      fontSize: 12
                    }}
                  >
                    <span>{lbl}</span>
                    <input type="checkbox" checked={val} onChange={(e) => setter(e.target.checked)} />
                  </label>
                ))}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>科/医贯标检查 (A01/B01)</span>
                  <select className="input" value={upCheckDdMode} onChange={(e) => setUpCheckDdMode(e.target.value as "off" | "warn" | "block")}>
                    <option value="off">关闭</option>
                    <option value="warn">警示 (warn)</option>
                    <option value="block">硬阻断 (block)</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>禁医保科室处置等级</span>
                  <select className="input" value={upNoInsurSev} onChange={(e) => setUpNoInsurSev(e.target.value as "warn" | "self_pay" | "block")}>
                    <option value="warn">警示 (warn)</option>
                    <option value="self_pay">转自费 (self_pay)</option>
                    <option value="block">硬阻断 (block)</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>金额容差 (0.00~1.00 元)</span>
                  <input className="input" value={upAmountTolerance} onChange={(e) => setUpAmountTolerance(e.target.value)} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>HIS 超时上限 (200~5000ms)</span>
                  <input className="input" value={upFetchTimeoutMs} onChange={(e) => setUpFetchTimeoutMs(e.target.value)} />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>批量并发上限 (1~16)</span>
                  <input className="input" value={upBatchConc} onChange={(e) => setUpBatchConc(e.target.value)} />
                </label>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ fontSize: 12, color: "var(--text-sub)", fontWeight: 600 }}>禁止医保报销科室清单（对齐老参数「不能医保支付科室」）</span>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {upNoInsurDepts.map((d) => (
                    <span key={d} className="pill pill-blue" style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5 }}>
                      {formatDeptLabel(d, deptByCode)}
                      <button
                        type="button"
                        style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, display: "inline-flex" }}
                        onClick={() => setUpNoInsurDepts((prev) => prev.filter((x) => x !== d))}
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                  <DeptCodePicker
                    value={upNewNoInsurDept}
                    onChange={setUpNewNoInsurDept}
                    onSelectAndCommit={(code) => {
                      const c = code.trim().toUpperCase();
                      if (c && !upNoInsurDepts.includes(c)) {
                        setUpNoInsurDepts((prev) => [...prev, c]);
                        setUpNewNoInsurDept("");
                      }
                    }}
                    placeholder="选择或输入科室..."
                    allowClear
                    clearLabel="清空"
                    width={190}
                  />
                  <button type="button" className="btn btn-sm" onClick={addUpNoInsurDept}>添加科室</button>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy === "pre_upload_config"}
                  onClick={() => void savePreUploadGlobal()}
                >
                  <Save size={12} /> 保存上传前校验策略
                </button>
              </div>

              {/* Pilot Department Overrides */}
              <div style={{ borderTop: "1px dashed #E2E8F0", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 13 }}>试点科室覆写（支持灰度逐步放量）</strong>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    可在全局开启观察模式的同时，为试点科室单独切换为正式拦截或调整科/医贯标检查等级
                  </div>
                </div>
                {preUploadDeptOverrides.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {preUploadDeptOverrides.map((ov) => (
                      <div
                        key={ov.scope_code}
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          padding: "6px 10px",
                          background: "#F8FAFC",
                          borderRadius: 6,
                          border: "1px solid #E2E8F0",
                          fontSize: 12
                        }}
                      >
                        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                          <strong style={{ fontFamily: "ui-monospace, monospace" }}>{formatDeptLabel(ov.scope_code, deptByCode)}</strong>
                          {typeof ov.shadow_only_pass === "boolean" && (
                            <span className={`pill ${ov.shadow_only_pass ? "pill-amber" : "pill-green"}`} style={{ fontSize: 10.5 }}>
                              {ov.shadow_only_pass ? "观察模式" : "正式拦截"}
                            </span>
                          )}
                          {ov.check_dept_doctor_mapping && (
                            <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                              科/医贯标：{ov.check_dept_doctor_mapping}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ color: "#DC2626", borderColor: "#FECACA", padding: "2px 8px", fontSize: 11 }}
                          disabled={busy === `up_del_${ov.scope_code}`}
                          onClick={() => void deletePreUploadDeptOverride(ov.scope_code)}
                        >
                          <Trash2 size={11} /> 移除
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <DeptCodePicker
                    value={upNewOverrideDept}
                    onChange={setUpNewOverrideDept}
                    placeholder="选择或输入科室..."
                    allowClear
                    clearLabel="清空"
                    width={190}
                  />
                  <select
                    className="input"
                    style={{ width: 130, height: 30, fontSize: 12 }}
                    value={upNewOverrideShadow}
                    onChange={(e) => setUpNewOverrideShadow(e.target.value as "false" | "true")}
                  >
                    <option value="false">正式拦截</option>
                    <option value="true">观察模式</option>
                  </select>
                  <select
                    className="input"
                    style={{ width: 165, height: 30, fontSize: 12 }}
                    value={upNewOverrideDd}
                    onChange={(e) => setUpNewOverrideDd(e.target.value as "" | "off" | "warn" | "block")}
                  >
                    <option value="">沿用全局科/医贯标</option>
                    <option value="off">关闭</option>
                    <option value="warn">警示 (warn)</option>
                    <option value="block">硬阻断 (block)</option>
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy.startsWith("up_dept_")}
                    onClick={() => void savePreUploadDeptOverride()}
                  >
                    添加/更新覆写
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Module 5: Common Foundation & Mapping (all scenes) */}
      {showModule("common") && (
        <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {renderSectionHeader("common")}
          <div className="rs-policy-grid">
            <RegionPacksPanel onNotify={onNotify} onSnapshotVersion={onSnapshotVersion} />
            {/* Card 6: Org Profile */}
            <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <strong style={{ fontSize: 14.5 }}>医院机构画像（OrgGrade / OrgType）</strong>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  供规则 AST 中的机构等级、机构类型与医院名称条件原生求值
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>机构等级</span>
                  <select className="input" value={orgGrade} onChange={(e) => setOrgGrade(e.target.value)}>
                    {["三级甲等", "三级乙等", "二级甲等", "二级乙等", "一级医院"].map((g) => (
                      <option key={g} value={g}>{g}</option>
                    ))}
                    {!["三级甲等", "三级乙等", "二级甲等", "二级乙等", "一级医院"].includes(orgGrade) && orgGrade && (
                      <option value={orgGrade}>{orgGrade}</option>
                    )}
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>机构类型</span>
                  <select className="input" value={orgType} onChange={(e) => setOrgType(e.target.value)}>
                    {["综合医院", "专科医院", "中医院", "妇幼保健院", "康复医院"].map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                    {!["综合医院", "专科医院", "中医院", "妇幼保健院", "康复医院"].includes(orgType) && orgType && (
                      <option value={orgType}>{orgType}</option>
                    )}
                  </select>
                </label>
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>机构名称</span>
                <input
                  className="input"
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  placeholder="例如：XX市第一人民医院"
                />
              </label>
              <div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busy === "org_profile"}
                  onClick={() =>
                    void savePolicy(
                      "org_profile",
                      { org_grade: orgGrade.trim(), org_type: orgType.trim(), org_name: orgName.trim() },
                      "医院机构画像"
                    )
                  }
                >
                  <Save size={12} /> 保存机构画像
                </button>
              </div>
            </div>

            {/* Card 4: Unmapped */}
            <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <div>
                <strong style={{ fontSize: 14.5 }}>未对码项目处置策略</strong>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  对接系统编码尚未映射至系统编码时的处理方式
                </div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                {(
                  [
                    { k: "pass", t: "静默放行", d: "不提示，仅事后统计" },
                    { k: "warn", t: "警示提醒", d: "黄牌提醒，不阻断开单" },
                    { k: "block", t: "拦截阻断", d: "禁止上传医保结算" }
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    className={`rs-choice-card ${unmappedMode === opt.k ? "active" : ""}`}
                    onClick={() => {
                      setUnmappedMode(opt.k);
                      void savePolicy("unmapped_alert_mode", { mode: opt.k }, "未对码处置策略");
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{opt.t}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>{opt.d}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Audit Log */}
      <div className="card" style={{ padding: "14px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <strong style={{ fontSize: 13.5 }}>
            最近配置变更审计日志
            {activeModule !== "all" && (
              <span style={{ fontSize: 12, fontWeight: 400, color: "var(--text-muted)", marginLeft: 8 }}>
                （已筛选：{POLICY_MODULE_META[activeModule].title}）
              </span>
            )}
          </strong>
        </div>
        <table className="table" style={{ width: "100%", fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ width: 160 }}>时间</th>
              <th style={{ width: 115 }}>类型</th>
              <th style={{ width: 120 }}>操作人</th>
              <th>变更摘要</th>
            </tr>
          </thead>
          <tbody>
            {filteredAuditLogs.map((log) => (
              <tr key={log.id}>
                <td className="tabular">{formatLocalDateTime(log.created_at, { empty: "-" })}</td>
                <td><span className="pill pill-blue" style={{ fontSize: 10.5 }}>{LOG_TYPE_LABEL[log.event_type] || log.event_type}</span></td>
                <td>{log.actor_id || "system"}</td>
                <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11, wordBreak: "break-all" }}>
                  {JSON.stringify(log.event_detail)}
                </td>
              </tr>
            ))}
            {filteredAuditLogs.length === 0 && (
              <tr><td colSpan={4} style={{ textAlign: "center", padding: 14, color: "var(--text-muted)" }}>当前模块暂无策略变更日志</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
