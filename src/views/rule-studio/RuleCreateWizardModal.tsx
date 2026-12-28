import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Layers,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import { DeptCodePicker, formatDeptLabel, useOrgDeptOptions } from "../../components/DeptCodePicker";
import { apiFetch } from "../../lib/api";
import { RegionPackTreeSelect } from "./RegionPackTreeSelect";
import {
  AUDIT_SCENE_OPTIONS,
  AstPayload,
  AuditSceneKey,
  BindingTargetType,
  DATE_BASIS_OPTIONS,
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  DeptMatchBasis,
  DeptScopeMode,
  EffectiveDateBasis,
  IndicatorItem,
  InterfaceOption,
  RULE_TIER_META,
  RegionPackItem,
  RolloutMode,
  RuleBindingRow,
  RuleCategoryNode,
  RuleDetail,
  RuleSeverity,
  RuleStatus,
  RuleSummary,
  RuleTier,
  SELF_PAY_POLICY_OPTIONS,
  SEVERITY_META,
  ScopeOption,
  SelfPayPolicy,
  describeAstInChinese,
  describeRuleScopeCn,
  severityMeta
} from "./ruleTypes";

interface StdHit {
  std_code: string;
  std_name?: string;
  item_name?: string;
  insur_code?: string;
}

interface CatHit {
  category_code: string;
  category_name: string;
  catalog_type?: string;
}

interface WikiOption {
  id: number;
  title: string;
  authority_level?: number;
  version: number;
  page_type?: string;
}

interface TemplateMeta {
  template_key: string;
  title: string;
  subtitle: string;
  prefix?: string;
  group?: string;
  default_target_type?: BindingTargetType;
  recommended_interfaces?: string[];
  default_visit_scopes?: string[];
  default_patient_scopes?: string[];
  default_audit_scenes?: AuditSceneKey[];
  default_self_pay_policy?: SelfPayPolicy;
}

interface KeyMonitorDrugOpt {
  code: string;
  name: string;
  suffix?: string;
}

interface RatioFormulaOpt {
  name: string;
  builtin_name: string;
}

interface CompilePreviewResponse {
  rule_code: string;
  rule_name: string;
  rule_kind: string;
  severity: RuleSeverity;
  ast_payload: AstPayload;
  action_config: Record<string, unknown>;
  scope_summary_cn?: string;
  effective_bindings_preview?: RuleBindingRow[];
  item_group_spec?: {
    group_type: string;
    group_key: string;
    group_name: string;
    members: Array<{
      item_code: string;
      item_name?: string;
      member_role?: string;
      hierarchy_meta?: Record<string, unknown>;
    }>;
  } | null;
}

interface RuleCreateWizardModalProps {
  open: boolean;
  categories: RuleCategoryNode[];
  interfaces?: InterfaceOption[];
  visitScopeOptions?: ScopeOption[];
  patientScopeOptions?: ScopeOption[];
  indicators?: IndicatorItem[];
  defaultRegionConfig?: {
    rule_tier: RuleTier;
    region_pack?: string | null;
    pack_name?: string | null;
  };
  allowRegionSelect?: boolean;
  regionPacks?: RegionPackItem[];
  onClose: () => void;
  onRuleCreated: (rule: RuleDetail & { snapshot_version?: number; created_group_key?: string | null }) => void;
  onRuleCreatedAndPublish?: (
    rule: RuleDetail & { snapshot_version?: number; created_group_key?: string | null }
  ) => void;
  onOpenAiAuthoring: () => void;
  onCreateBlankExpert: (regionConfig?: { rule_tier: RuleTier; region_pack?: string | null }) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

type WizardTab = "template" | "clone" | "advanced";
type TemplateStep = 1 | 2 | 3 | 4;

const FALLBACK_TEMPLATES: TemplateMeta[] = [
  {
    template_key: "indication_evidence",
    title: "限适应症 / 病历证据",
    subtitle: "必须命中指定诊断或病历文书表述，否则拦截",
    group: "临床适应症",
    default_target_type: "item",
    recommended_interfaces: [],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "in_stay", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "population_scope",
    title: "限人群 / 性别 / 年龄 / 资质",
    subtitle: "限定患者性别、年龄区间、医生资质、医院等级或科室",
    group: "人群与资质",
    default_target_type: "item",
    recommended_interfaces: [],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "in_stay", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "frequency_cap",
    title: "限频次 / 天数 / 金额封顶",
    subtitle: "单日/住院/同一疾病过程或合并组的数量、天数、金额上限",
    group: "频次与封顶",
    default_target_type: "item",
    recommended_interfaces: [],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "in_stay", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "item_relation",
    title: "排斥 / 重复 / 合并 / 主从依赖",
    subtitle: "勾选对端项目，保存时自动联动写入规则绑定与项目分组",
    group: "项目关系",
    default_target_type: "item",
    recommended_interfaces: [],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "in_stay", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "pricing_reconcile",
    title: "物价与固定费用精算",
    subtitle: "床位/护理/诊查/医废/血糖/按小时合并医嘱/麻醉配比/单侧多部位",
    group: "物价与精算",
    default_target_type: "interface",
    recommended_interfaces: ["1010", "1013"],
    default_visit_scopes: ["20"],
    default_patient_scopes: [],
    default_audit_scenes: ["pre_discharge"],
    default_self_pay_policy: "all_including_self_pay_patients"
  },
  {
    template_key: "high_value_notice",
    title: "高值耗材 / 自费告知提醒",
    subtitle: "大型检查输血知情同意书核查，或单价/金额达到阈值提醒",
    group: "高值与告知",
    default_target_type: "item",
    recommended_interfaces: ["1010"],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "interval_repeat",
    title: "限间隔 / 同日重复 / 短期再入院",
    subtitle: "同日重复开立检测、两次计费最小间隔天数或 15 日内重复住院",
    group: "间隔与重复",
    default_target_type: "item",
    recommended_interfaces: [],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "in_stay", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "compliance_gate",
    title: "医保贯标 / 重点监控 / 前置核查",
    subtitle: "国家贯标编码非空、19 种重点监控药品预出院核查、二线前置项目",
    group: "医保合规门禁",
    default_target_type: "interface",
    recommended_interfaces: ["1010"],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_discharge"],
    default_self_pay_policy: "insur_only"
  },
  {
    template_key: "clinical_lab_ratio",
    title: "检验指标 / 住院配比 / 胎儿限额",
    subtitle: "内置住院时长/胎儿数配比公式、检验结果或任意指标自定义阈值",
    group: "检验与配比",
    default_target_type: "item",
    recommended_interfaces: [],
    default_visit_scopes: ["20"],
    default_patient_scopes: ["31", "51"],
    default_audit_scenes: ["pre_order", "in_stay", "pre_discharge"],
    default_self_pay_policy: "insur_only"
  }
];

const FALLBACK_KEY_DRUGS: KeyMonitorDrugOpt[] = [
  { code: "107X01", name: "七叶皂苷注射液" },
  { code: "107X02", name: "银杏达莫注射液" },
  { code: "107X03", name: "银杏叶提取物注射液" },
  { code: "107X04", name: "奥扎格雷注射液" },
  { code: "107X05", name: "注射用重组人脑利钠肽" },
  { code: "107X06", name: "葛根素注射液" },
  { code: "107X07", name: "川芎嗪注射液" },
  { code: "107X08", name: "曲克芦丁注射液" },
  { code: "107X10", name: "吡拉西坦注射液" },
  { code: "107X11", name: "丁苯酞软胶囊" },
  { code: "107X12", name: "丁苯酞氯化钠注射液" },
  { code: "107X13", name: "天麻素注射液" },
  { code: "107X14", name: "注射用尤瑞克林" },
  { code: "107X15", name: "依达拉奉右莰醇注射用浓溶液" },
  { code: "107X16", name: "注射用益气复脉冻干" },
  { code: "107X17", name: "注射用丹参多酚酸" },
  { code: "107X18", name: "银杏内酯注射液" },
  { code: "107X19", name: "银杏二萜内酯葡胺注射液" },
  { code: "107X20", name: "注射用黄芪多糖" }
];

const FALLBACK_RATIO_FORMULAS: RatioFormulaOpt[] = [
  { name: "项目已使用天数与住院天数", builtin_name: "RatioLimitOperator" },
  { name: "累计次数与住院时间允许的次数", builtin_name: "RatioLimitOperator" },
  { name: "微量泵累计次数与住院时间允许的次数", builtin_name: "RatioLimitOperator" },
  { name: "每30天不超过5次", builtin_name: "RatioLimitOperator" },
  { name: "物价-每胎儿一天计费不超过2次", builtin_name: "RatioLimitOperator" },
  { name: "物价-每胎儿住院计费不超过1次", builtin_name: "RatioLimitOperator" },
  { name: "每胎儿每次计费不超过1次", builtin_name: "RatioLimitOperator" },
  { name: "一周不超过6次", builtin_name: "CapAndPairOperator" },
  { name: "物价-项目收费封顶", builtin_name: "CapAndPairOperator" },
  { name: "输血一袋做一次不规则抗体筛查", builtin_name: "CapAndPairOperator" }
];

const PRICING_CHECK_META: Array<{ key: string; label: string; hint: string; iface: string[] }> = [
  { key: "bed_fee", label: "床位费合规", hint: "计入不计出 + 日间病房免收床位费", iface: ["1010", "1013"] },
  { key: "nursing_fee", label: "护理费合规", hint: "ICU 转科按日/小时折算 + 医嘱等级对账", iface: ["1010", "1013"] },
  { key: "consult_fee", label: "诊查费合规", hint: "按在院自然日计入不计出核查", iface: ["1010", "1013"] },
  { key: "waste_fee", label: "医疗废物处置费合规", hint: "按在院自然日固定费用对账", iface: ["1010", "1013"] },
  { key: "blood_sugar", label: "电脑血糖监测对账（A100_1）", hint: "计费次数与护理血糖评估记录对账", iface: ["1013"] },
  { key: "hourly_order", label: "按小时收费合并医嘱核查（ItemCheck13）", hint: "重叠小时医嘱自动合并时长核查", iface: [] },
  { key: "anesthesia_ratio", label: "麻醉主附配比核查（1+(n-1)×0.3）", hint: "麻醉主项目、附加部位与时长配比核查", iface: [] },
  { key: "unilateral_part", label: "眼/耳鼻喉单侧多部位核查（PartAmt）", hint: "同日多计需有双侧或多部位病历依据", iface: [] }
];

const QUICK_INTERFACE_CODES = ["1010", "1013", "1020", "1022", "2001"];

const EMR_BUCKETS = [
  { code: "ProNoteA02", name: "病程记录（全量）" },
  { code: "FstDisB01", name: "入院记录 / 首次病程" },
  { code: "ProNoteA07", name: "仅日常病程记录" },
  { code: "ProNodeA03", name: "会诊记录" },
  { code: "ProNodeA08", name: "收费当日病程" },
  { code: "ProNoteA10", name: "转科记录" }
];

const COMPARE_OPS = ["等于", "不等于", "大于", "大于等于", "小于", "小于等于", "相对包含", "绝对包含", "包含", "不包含", "非空"];

const GROUP_TYPE_LABEL: Record<string, string> = {
  item_exclusive: "项目排斥组",
  duplicate_drug: "重复用药组",
  item_merge: "项目合并组",
  item_depend: "主从依赖组"
};

const TARGET_BADGE: Record<BindingTargetType, { label: string; cls: string }> = {
  item: { label: "项目", cls: "va-pill va-pill-blue" },
  category: { label: "分类", cls: "va-pill va-pill-cyan" },
  interface: { label: "接口", cls: "va-pill va-pill-indigo" }
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  height: 32,
  borderRadius: 8,
  border: "1px solid #CBD5E1",
  background: "#FFFFFF",
  padding: "0 10px",
  fontSize: 12.5,
  color: "#0F172A",
  outline: "none",
  boxSizing: "border-box"
};

const selectStyle: React.CSSProperties = {
  ...inputStyle,
  padding: "0 8px",
  cursor: "pointer"
};

const fieldLabelStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: 4,
  fontSize: 12,
  color: "#475569"
};

const sectionCardStyle: React.CSSProperties = {
  background: "#F8FAFC",
  border: "1px solid #E2E8F0",
  borderRadius: 10,
  padding: 12,
  display: "flex",
  flexDirection: "column",
  gap: 9
};

export const RuleCreateWizardModal: React.FC<RuleCreateWizardModalProps> = ({
  open,
  categories,
  interfaces = [],
  visitScopeOptions = DEFAULT_VISIT_SCOPES,
  patientScopeOptions = DEFAULT_PATIENT_SCOPES,
  indicators = [],
  defaultRegionConfig,
  allowRegionSelect = false,
  regionPacks = [],
  onClose,
  onRuleCreated,
  onRuleCreatedAndPublish,
  onOpenAiAuthoring,
  onCreateBlankExpert,
  onNotify
}) => {
  const { byCodeMap: deptByCode } = useOrgDeptOptions();
  const [tab, setTab] = useState<WizardTab>("template");
  const [step, setStep] = useState<TemplateStep>(1);
  const sec1Ref = useRef<HTMLDivElement | null>(null);
  const sec2Ref = useRef<HTMLDivElement | null>(null);
  const sec3Ref = useRef<HTMLDivElement | null>(null);
  const sec4Ref = useRef<HTMLDivElement | null>(null);
  const scrollToWizSec = useCallback((target: TemplateStep) => {
    setStep(target);
    const map: Record<TemplateStep, React.RefObject<HTMLDivElement | null>> = {
      1: sec1Ref,
      2: sec2Ref,
      3: sec3Ref,
      4: sec4Ref
    };
    window.requestAnimationFrame(() => {
      map[target].current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  }, []);
  const [busy, setBusy] = useState<"" | "draft" | "publish" | "clone">("");
  const [stepErr, setStepErr] = useState("");
  const [targetTier, setTargetTier] = useState<RuleTier | "">(defaultRegionConfig?.rule_tier || "");
  const [targetPack, setTargetPack] = useState<string>(defaultRegionConfig?.region_pack || "");
  const [loadedPacks, setLoadedPacks] = useState<RegionPackItem[]>([]);
  const effectivePacks = regionPacks.length > 0 ? regionPacks : loadedPacks;

  useEffect(() => {
    if (!open) return;
    setTargetTier(defaultRegionConfig?.rule_tier || "");
    setTargetPack(defaultRegionConfig?.region_pack || "");
    if (allowRegionSelect && regionPacks.length === 0) {
      void apiFetch<{ packs: RegionPackItem[] }>("/api/v1/rules/region-packs")
        .then((res) => setLoadedPacks(res.packs || []))
        .catch(() => setLoadedPacks([]));
    }
  }, [open, allowRegionSelect, regionPacks.length, defaultRegionConfig?.rule_tier, defaultRegionConfig?.region_pack]);

  // Server metadata
  const [templates, setTemplates] = useState<TemplateMeta[]>(FALLBACK_TEMPLATES);
  const [keyDrugs, setKeyDrugs] = useState<KeyMonitorDrugOpt[]>(FALLBACK_KEY_DRUGS);
  const [ratioFormulas, setRatioFormulas] = useState<RatioFormulaOpt[]>(FALLBACK_RATIO_FORMULAS);
  const [wikiOptions, setWikiOptions] = useState<WikiOption[]>([]);

  // Template state
  const [tplKey, setTplKey] = useState("indication_evidence");

  // 1. indication_evidence
  const [diagPattern, setDiagPattern] = useState("");
  const [diagExclude, setDiagExclude] = useState("");
  const [diagScope, setDiagScope] = useState<"all" | "primary">("all");
  const [fallbackFstDiag, setFallbackFstDiag] = useState(false);
  const [emrPattern, setEmrPattern] = useState("");
  const [emrBucket, setEmrBucket] = useState("ProNoteA02");
  const [combineMode, setCombineMode] = useState<"or" | "and">("or");

  // 2. population_scope
  const [gender, setGender] = useState("");
  const [ageMin, setAgeMin] = useState("");
  const [ageMax, setAgeMax] = useState("");
  const [orgGrade, setOrgGrade] = useState("");
  const [doctorPattern, setDoctorPattern] = useState("");
  const [deptPattern, setDeptPattern] = useState("");
  const [showDeptRegex, setShowDeptRegex] = useState(false);

  // 3. frequency_cap
  const [freqMetric, setFreqMetric] = useState("daily_qty");
  const [freqMax, setFreqMax] = useState("1");

  // 4. item_relation (+ shared peerItems for merge freq cap)
  const [relType, setRelType] = useState("item_exclusive");
  const [exclusiveMode, setExclusiveMode] = useState<"two_sided" | "pairwise">("two_sided");
  const [maxMergeQty, setMaxMergeQty] = useState("1");
  const [maxGapMinutes, setMaxGapMinutes] = useState("");
  const [bindPeerItems, setBindPeerItems] = useState(true);
  const [peerItems, setPeerItems] = useState<Array<{ item_code: string; item_name: string }>>([]);
  const [peerKw, setPeerKw] = useState("");
  const [peerHits, setPeerHits] = useState<StdHit[]>([]);

  // 5. pricing_reconcile
  const [pricingKind, setPricingKind] = useState("bed_fee");

  // 6. high_value_notice
  const [noticeMode, setNoticeMode] = useState<"consent" | "unit_price" | "amount">("consent");
  const [minUnitPrice, setMinUnitPrice] = useState("500");
  const [minAmount, setMinAmount] = useState("1000");

  // 7. interval_repeat
  const [intervalMode, setIntervalMode] = useState<"same_day_duplicate" | "min_interval_days" | "short_readmission">(
    "same_day_duplicate"
  );
  const [minIntervalDays, setMinIntervalDays] = useState("7");
  const [requireNoApproval, setRequireNoApproval] = useState(true);

  // 8. compliance_gate
  const [gateKind, setGateKind] = useState<
    "insur_code_present" | "trace_code_check" | "key_monitor_drug" | "pre_charge_item"
  >("insur_code_present");
  const [monitorDrugCode, setMonitorDrugCode] = useState("107X01");

  // 9. clinical_lab_ratio
  const [labMode, setLabMode] = useState<"ratio_formula" | "lab_builtin" | "indicator_threshold">("ratio_formula");
  const [formulaName, setFormulaName] = useState("项目已使用天数与住院天数");
  const [labTerm, setLabTerm] = useState("一般细菌培养阳性");
  const [indFieldCode, setIndFieldCode] = useState("");
  const [indOperator, setIndOperator] = useState("大于等于");
  const [indThreshold, setIndThreshold] = useState("");
  const [indTriggerOn, setIndTriggerOn] = useState<"false" | "true">("false");

  // Step 3: 3D bindings + scope
  const [bindTypeTab, setBindTypeTab] = useState<BindingTargetType>("item");
  const [boundRows, setBoundRows] = useState<RuleBindingRow[]>([]);
  const [itemKw, setItemKw] = useState("");
  const [itemHits, setItemHits] = useState<StdHit[]>([]);
  const [catKw, setCatKw] = useState("");
  const [catHits, setCatHits] = useState<CatHit[]>([]);
  const [ifaceKw, setIfaceKw] = useState("");

  const [visitScopes, setVisitScopes] = useState<string[]>(["20"]);
  const [patientScopes, setPatientScopes] = useState<string[]>(["31", "51"]);
  const [auditScenes, setAuditScenes] = useState<AuditSceneKey[]>(["pre_order", "in_stay", "pre_discharge"]);
  const [advScopeOpen, setAdvScopeOpen] = useState(false);
  const [deptScopeMode, setDeptScopeMode] = useState<DeptScopeMode>("all");
  const [deptScopeCodes, setDeptScopeCodes] = useState<string[]>([]);
  const [deptMatchBasis, setDeptMatchBasis] = useState<DeptMatchBasis>("encounter_dept");
  const [newScopeDept, setNewScopeDept] = useState("");
  const [selfPayPolicy, setSelfPayPolicy] = useState<SelfPayPolicy>("insur_only");
  const [effectiveFrom, setEffectiveFrom] = useState("2020-01-01");
  const [effectiveTo, setEffectiveTo] = useState("2099-12-31");
  const [effectiveDateBasis, setEffectiveDateBasis] = useState<EffectiveDateBasis>("eval_time");
  const [rolloutMode, setRolloutMode] = useState<RolloutMode>("enforce");

  // Step 4: Meta + Wiki + Live Preview
  const [ruleName, setRuleName] = useState("");
  const [ruleCode, setRuleCode] = useState("");
  const [severity, setSeverity] = useState<RuleSeverity>("warn");
  const [categoryCode, setCategoryCode] = useState("");
  const [memo, setMemo] = useState("");
  const [sourceWikiId, setSourceWikiId] = useState("");

  const [preview, setPreview] = useState<CompilePreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewErr, setPreviewErr] = useState("");
  const previewSeqRef = useRef(0);

  // Tab 2: Clone existing rule (2-column with preview)
  const [cloneKw, setCloneKw] = useState("");
  const [cloneCategory, setCloneCategory] = useState("");
  const [cloneStatus, setCloneStatus] = useState<"" | RuleStatus>("verified");
  const [cloneList, setCloneList] = useState<RuleSummary[]>([]);
  const [cloneLoading, setCloneLoading] = useState(false);
  const [selectedCloneId, setSelectedCloneId] = useState<number | null>(null);
  const [selectedCloneDetail, setSelectedCloneDetail] = useState<RuleDetail | null>(null);
  const [cloneDetailLoading, setCloneDetailLoading] = useState(false);
  const [includeBindings, setIncludeBindings] = useState(true);
  const [cloneNewName, setCloneNewName] = useState("");
  const [cloneWikiId, setCloneWikiId] = useState("");

  const fieldLabelMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const ind of indicators) map[ind.code] = ind.name;
    return map;
  }, [indicators]);

  const currentTpl = useMemo(
    () => templates.find((t) => t.template_key === tplKey) || FALLBACK_TEMPLATES[0],
    [templates, tplKey]
  );

  const resetAllState = useCallback(() => {
    setTab("template");
    setStep(1);
    setBusy("");
    setStepErr("");
    setTplKey("indication_evidence");

    setDiagPattern("");
    setDiagExclude("");
    setDiagScope("all");
    setFallbackFstDiag(false);
    setEmrPattern("");
    setEmrBucket("ProNoteA02");
    setCombineMode("or");

    setGender("");
    setAgeMin("");
    setAgeMax("");
    setOrgGrade("");
    setDoctorPattern("");
    setDeptPattern("");
    setShowDeptRegex(false);

    setFreqMetric("daily_qty");
    setFreqMax("1");

    setRelType("item_exclusive");
    setExclusiveMode("two_sided");
    setMaxMergeQty("1");
    setMaxGapMinutes("");
    setBindPeerItems(true);
    setPeerItems([]);
    setPeerKw("");
    setPeerHits([]);

    setPricingKind("bed_fee");

    setNoticeMode("consent");
    setMinUnitPrice("500");
    setMinAmount("1000");

    setIntervalMode("same_day_duplicate");
    setMinIntervalDays("7");
    setRequireNoApproval(true);

    setGateKind("insur_code_present");
    setMonitorDrugCode("107X01");

    setLabMode("ratio_formula");
    setFormulaName("项目已使用天数与住院天数");
    setLabTerm("一般细菌培养阳性");
    setIndFieldCode("");
    setIndOperator("大于等于");
    setIndThreshold("");
    setIndTriggerOn("false");

    setBindTypeTab("item");
    setBoundRows([]);
    setItemKw("");
    setItemHits([]);
    setCatKw("");
    setCatHits([]);
    setIfaceKw("");

    setVisitScopes(["20"]);
    setPatientScopes(["31", "51"]);
    setAuditScenes(["pre_order", "in_stay", "pre_discharge"]);
    setAdvScopeOpen(false);
    setDeptScopeMode("all");
    setDeptScopeCodes([]);
    setDeptMatchBasis("encounter_dept");
    setNewScopeDept("");
    setSelfPayPolicy("insur_only");
    setEffectiveFrom("2020-01-01");
    setEffectiveTo("2099-12-31");
    setEffectiveDateBasis("eval_time");
    setRolloutMode("enforce");

    setRuleName("");
    setRuleCode("");
    setSeverity("warn");
    setCategoryCode("");
    setMemo("");
    setSourceWikiId("");
    setPreview(null);
    setPreviewErr("");

    setCloneKw("");
    setCloneCategory("");
    setCloneStatus("verified");
    setSelectedCloneId(null);
    setSelectedCloneDetail(null);
    setIncludeBindings(true);
    setCloneNewName("");
    setCloneWikiId("");
  }, []);

  // Reset state and load metadata whenever modal opens
  useEffect(() => {
    if (!open) return;
    resetAllState();
    void apiFetch<{
      items?: TemplateMeta[];
      key_monitor_drugs?: KeyMonitorDrugOpt[];
      ratio_formulas?: RatioFormulaOpt[];
    }>("/api/v1/rules/templates")
      .then((res) => {
        if (res.items?.length) setTemplates(res.items);
        if (res.key_monitor_drugs?.length) setKeyDrugs(res.key_monitor_drugs);
        if (res.ratio_formulas?.length) setRatioFormulas(res.ratio_formulas);
      })
      .catch(() => {
        setTemplates(FALLBACK_TEMPLATES);
      });
    void apiFetch<{ items: WikiOption[] }>("/api/v1/wiki/pages?status=verified&limit=50")
      .then((res) => setWikiOptions(res.items || []))
      .catch(() => setWikiOptions([]));
  }, [open, resetAllState]);

  const applyTemplateDefaults = useCallback((meta: TemplateMeta) => {
    setTplKey(meta.template_key);
    setStepErr("");
    setBindTypeTab(meta.default_target_type || "item");
    if (meta.default_visit_scopes) setVisitScopes([...meta.default_visit_scopes]);
    if (meta.default_patient_scopes) setPatientScopes([...meta.default_patient_scopes]);
    if (meta.default_audit_scenes) setAuditScenes([...meta.default_audit_scenes]);
    if (meta.default_self_pay_policy) setSelfPayPolicy(meta.default_self_pay_policy);
    if (meta.template_key === "high_value_notice") {
      setNoticeMode("consent");
    }
    if (meta.template_key === "pricing_reconcile") {
      setAdvScopeOpen(true);
    }
  }, []);

  // Search standard items for Step 3 binding
  useEffect(() => {
    if (!open || bindTypeTab !== "item" || !itemKw.trim()) {
      setItemHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      void apiFetch<{ items: StdHit[] }>(
        `/api/v1/catalog/std-items?limit=12&keyword=${encodeURIComponent(itemKw.trim())}`
      )
        .then((res) => setItemHits(res.items || []))
        .catch(() => setItemHits([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [open, bindTypeTab, itemKw]);

  // Search standard categories for Step 3 binding
  useEffect(() => {
    if (!open || bindTypeTab !== "category" || !catKw.trim()) {
      setCatHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      void apiFetch<CatHit[] | { items: CatHit[] }>(
        `/api/v1/catalog/std-categories?limit=25&keyword=${encodeURIComponent(catKw.trim())}`
      )
        .then((res) => {
          const list = Array.isArray(res) ? res : res.items || [];
          setCatHits(list.slice(0, 15));
        })
        .catch(() => setCatHits([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [open, bindTypeTab, catKw]);

  // Search peer items (Step 2 for item_relation & merge frequency_cap)
  useEffect(() => {
    if (!open || !peerKw.trim()) {
      setPeerHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      void apiFetch<{ items: StdHit[] }>(
        `/api/v1/catalog/std-items?limit=10&keyword=${encodeURIComponent(peerKw.trim())}`
      )
        .then((res) => setPeerHits(res.items || []))
        .catch(() => setPeerHits([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [open, peerKw]);

  // Clone tab list search
  useEffect(() => {
    if (!open || tab !== "clone") return;
    const t = window.setTimeout(() => {
      setCloneLoading(true);
      const qs = new URLSearchParams({ limit: "30" });
      if (cloneStatus) qs.set("status", cloneStatus);
      if (cloneCategory) qs.set("category_code", cloneCategory);
      if (cloneKw.trim()) qs.set("keyword", cloneKw.trim());
      void apiFetch<{ items: RuleSummary[] }>(`/api/v1/rules?${qs.toString()}`)
        .then((res) => setCloneList(res.items || []))
        .catch(() => setCloneList([]))
        .finally(() => setCloneLoading(false));
    }, 180);
    return () => window.clearTimeout(t);
  }, [open, tab, cloneKw, cloneCategory, cloneStatus]);

  // Clone tab detail preview
  useEffect(() => {
    if (!open || tab !== "clone" || !selectedCloneId) {
      setSelectedCloneDetail(null);
      return;
    }
    let cancelled = false;
    setCloneDetailLoading(true);
    void apiFetch<RuleDetail>(`/api/v1/rules/${selectedCloneId}`)
      .then((detail) => {
        if (cancelled) return;
        setSelectedCloneDetail(detail);
        setCloneNewName(`${detail.rule_name} (副本)`);
        setCloneWikiId(detail.source_wiki_page_id ? String(detail.source_wiki_page_id) : "");
      })
      .catch(() => {
        if (!cancelled) setSelectedCloneDetail(null);
      })
      .finally(() => {
        if (!cancelled) setCloneDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, tab, selectedCloneId]);

  const buildTemplateParams = useCallback((): Record<string, unknown> => {
    if (tplKey === "indication_evidence") {
      return {
        diag_pattern: diagPattern.trim(),
        diag_exclude: diagExclude.trim(),
        diag_scope: diagScope,
        fallback_to_fst_diag: fallbackFstDiag,
        emr_pattern: emrPattern.trim(),
        emr_bucket: emrBucket,
        combine_mode: combineMode
      };
    }
    if (tplKey === "population_scope") {
      return {
        gender,
        age_min: ageMin.trim(),
        age_max: ageMax.trim(),
        org_grade: orgGrade.trim(),
        doctor_pattern: doctorPattern.trim(),
        dept_pattern: deptPattern.trim()
      };
    }
    if (tplKey === "frequency_cap") {
      return {
        metric: freqMetric,
        max_value: freqMax.trim(),
        peer_items: ["merge_stay_qty", "merge_daily_qty"].includes(freqMetric) ? peerItems : []
      };
    }
    if (tplKey === "item_relation") {
      return {
        relation_type: relType,
        exclusive_mode: exclusiveMode,
        max_merge_qty: maxMergeQty.trim(),
        max_gap_minutes: maxGapMinutes.trim(),
        peer_items: peerItems
      };
    }
    if (tplKey === "pricing_reconcile") {
      return { check_kind: pricingKind, self_pay_policy: selfPayPolicy };
    }
    if (tplKey === "high_value_notice") {
      return {
        notice_mode: noticeMode,
        require_consent: noticeMode === "consent",
        min_unit_price: noticeMode === "unit_price" ? minUnitPrice.trim() : "",
        min_amount: noticeMode === "amount" ? minAmount.trim() : ""
      };
    }
    if (tplKey === "interval_repeat") {
      return {
        check_mode: intervalMode,
        min_days: minIntervalDays.trim(),
        require_no_approval: requireNoApproval
      };
    }
    if (tplKey === "compliance_gate") {
      return { gate_kind: gateKind, monitor_drug_code: monitorDrugCode };
    }
    return {
      mode: labMode,
      formula_name: formulaName,
      lab_term: labTerm,
      field_code: indFieldCode.trim(),
      operator: indOperator,
      threshold_value: indThreshold.trim(),
      trigger_on: indTriggerOn
    };
  }, [
    tplKey,
    diagPattern,
    diagExclude,
    diagScope,
    fallbackFstDiag,
    emrPattern,
    emrBucket,
    combineMode,
    gender,
    ageMin,
    ageMax,
    orgGrade,
    doctorPattern,
    deptPattern,
    freqMetric,
    freqMax,
    peerItems,
    relType,
    exclusiveMode,
    maxMergeQty,
    maxGapMinutes,
    pricingKind,
    selfPayPolicy,
    noticeMode,
    minUnitPrice,
    minAmount,
    intervalMode,
    minIntervalDays,
    requireNoApproval,
    gateKind,
    monitorDrugCode,
    labMode,
    formulaName,
    labTerm,
    indFieldCode,
    indOperator,
    indThreshold,
    indTriggerOn
  ]);

  const validateStep2 = (): string => {
    if (tplKey === "indication_evidence") {
      if (!diagPattern.trim() && !emrPattern.trim()) {
        return "请至少填写「诊断关键词」或「病历证据关键词」之一";
      }
    } else if (tplKey === "population_scope") {
      if (!gender && !ageMin.trim() && !ageMax.trim() && !orgGrade.trim() && !doctorPattern.trim() && !deptPattern.trim()) {
        return "请至少填写一项人群或资质限制条件（或建议先切到其他模板）";
      }
      if (ageMin.trim() && (isNaN(Number(ageMin)) || Number(ageMin) < 0)) return "最小年龄必须为非负数字";
      if (ageMax.trim() && (isNaN(Number(ageMax)) || Number(ageMax) < 0)) return "最大年龄必须为非负数字";
      if (ageMin.trim() && ageMax.trim() && Number(ageMin) > Number(ageMax)) return "最小年龄不能大于最大年龄";
    } else if (tplKey === "frequency_cap") {
      if (!freqMax.trim() || isNaN(Number(freqMax)) || Number(freqMax) <= 0) {
        return "上限值必须为大于 0 的数字";
      }
    } else if (tplKey === "item_relation") {
      if (peerItems.length === 0) {
        return relType === "item_depend"
          ? "请至少选择 1 个「必须存在的主项目」"
          : "请至少选择 1 个对端项目以自动创建项目分组";
      }
      if (relType === "item_merge" && (!maxMergeQty.trim() || isNaN(Number(maxMergeQty)) || Number(maxMergeQty) <= 0)) {
        return "合并上限次数必须为大于 0 的数字";
      }
      if (relType === "item_depend" && maxGapMinutes.trim() && (isNaN(Number(maxGapMinutes)) || Number(maxGapMinutes) <= 0)) {
        return "最大时间间隔(分钟)必须为大于 0 的数字";
      }
    } else if (tplKey === "high_value_notice") {
      if (noticeMode === "unit_price" && (!minUnitPrice.trim() || isNaN(Number(minUnitPrice)) || Number(minUnitPrice) <= 0)) {
        return "单价提醒阈值必须为大于 0 的数字";
      }
      if (noticeMode === "amount" && (!minAmount.trim() || isNaN(Number(minAmount)) || Number(minAmount) <= 0)) {
        return "单笔金额提醒阈值必须为大于 0 的数字";
      }
    } else if (tplKey === "interval_repeat") {
      if (intervalMode === "min_interval_days" && (!minIntervalDays.trim() || isNaN(Number(minIntervalDays)) || Number(minIntervalDays) <= 0)) {
        return "最小间隔天数必须为大于 0 的数字";
      }
    } else if (tplKey === "clinical_lab_ratio") {
      if (labMode === "indicator_threshold") {
        if (!indFieldCode.trim()) return "请选择或填写指标编码";
        if (indOperator !== "非空" && !indThreshold.trim()) return "请填写阈值";
      }
    }
    return "";
  };

  const buildCompileRequestBody = useCallback(
    (save: boolean) => {
      const selectedWiki = sourceWikiId ? wikiOptions.find((w) => String(w.id) === sourceWikiId) : undefined;
      return {
        template_key: tplKey,
        params: buildTemplateParams(),
        rule_name: ruleName.trim() || null,
        rule_code: ruleCode.trim() || null,
        severity,
        category_code: categoryCode || null,
        visit_scopes: visitScopes,
        patient_scopes: patientScopes,
        effective_from: effectiveFrom || "2020-01-01",
        effective_to: effectiveTo || "2099-12-31",
        audit_scenes: auditScenes,
        rollout_mode: rolloutMode,
        effective_date_basis: effectiveDateBasis,
        dept_scope_mode: deptScopeMode,
        dept_scope_codes: deptScopeMode === "all" ? [] : deptScopeCodes,
        dept_match_basis: deptMatchBasis,
        self_pay_policy: selfPayPolicy,
        memo: memo.trim() || null,
        bindings: boundRows.map((b) => ({
          target_type: b.target_type,
          binding_effect: b.binding_effect || "include",
          item_code: b.item_code,
          item_name: b.item_name || b.item_code,
          is_active: true
        })),
        bind_peer_items:
          (tplKey === "item_relation" && relType !== "item_depend" && bindPeerItems) ||
          (tplKey === "frequency_cap" && ["merge_stay_qty", "merge_daily_qty"].includes(freqMetric) && bindPeerItems),
        source_wiki_page_id: selectedWiki ? selectedWiki.id : null,
        source_wiki_version: selectedWiki ? selectedWiki.version : null,
        ...(targetTier
          ? {
              rule_tier: targetTier,
              region_pack: targetTier === "province" || targetTier === "city" ? targetPack || null : null
            }
          : {}),
        save,
        status: "draft" as const
      };
    },
    [
      sourceWikiId,
      wikiOptions,
      tplKey,
      targetTier,
      targetPack,
      buildTemplateParams,
      ruleName,
      ruleCode,
      severity,
      categoryCode,
      visitScopes,
      patientScopes,
      effectiveFrom,
      effectiveTo,
      auditScenes,
      rolloutMode,
      effectiveDateBasis,
      deptScopeMode,
      deptScopeCodes,
      deptMatchBasis,
      selfPayPolicy,
      memo,
      boundRows,
      relType,
      bindPeerItems,
      freqMetric
    ]
  );

  // Live preview (save=false) automatically compiled as user fills Section 2-4
  useEffect(() => {
    if (!open || tab !== "template") return;
    const vErr = validateStep2();
    if (vErr) {
      setPreview(null);
      setPreviewErr("");
      setPreviewLoading(false);
      return;
    }
    const seq = ++previewSeqRef.current;
    const t = window.setTimeout(() => {
      setPreviewLoading(true);
      setPreviewErr("");
      void apiFetch<CompilePreviewResponse>("/api/v1/rules/compile-template", {
        method: "POST",
        body: JSON.stringify(buildCompileRequestBody(false))
      })
        .then((res) => {
          if (seq !== previewSeqRef.current) return;
          setPreview(res);
        })
        .catch((e) => {
          if (seq !== previewSeqRef.current) return;
          setPreview(null);
          setPreviewErr(e instanceof Error ? e.message : "预览编译失败");
        })
        .finally(() => {
          if (seq === previewSeqRef.current) setPreviewLoading(false);
        });
    }, 350);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, tab, buildCompileRequestBody]);

  if (!open) return null;

  const addBindingRow = (row: RuleBindingRow) => {
    setBoundRows((prev) => {
      if (prev.some((x) => x.target_type === row.target_type && x.item_code === row.item_code)) return prev;
      return [...prev, { ...row, binding_effect: "include", is_active: true }];
    });
  };

  const removeBindingRow = (targetType: BindingTargetType, code: string) => {
    setBoundRows((prev) => prev.filter((x) => !(x.target_type === targetType && x.item_code === code)));
  };

  const toggleScopeList = (
    current: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>,
    code: string
  ) => {
    const clean = current.filter((c) => c !== "*");
    const next = clean.includes(code) ? clean.filter((c) => c !== code) : [...clean, code];
    setter(next);
  };

  const toggleAuditScene = (sc: AuditSceneKey) => {
    setAuditScenes((prev) => (prev.includes(sc) ? prev.filter((x) => x !== sc) : [...prev, sc]));
  };

  const addDeptScope = (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    setDeptScopeCodes((prev) => (prev.includes(code) ? prev : [...prev, code]));
    setNewScopeDept("");
  };

  const handleApplyRecommendedIfaces = (codes: string[]) => {
    let added = 0;
    for (const c of codes) {
      const hit = interfaces.find((it) => it.code === c);
      if (!boundRows.some((x) => x.target_type === "interface" && x.item_code === c)) {
        addBindingRow({
          target_type: "interface",
          item_code: c,
          item_name: hit?.name || `接口 ${c}`,
          is_active: true
        });
        added += 1;
      }
    }
    if (added > 0) onNotify(`已添加 ${added} 个推荐接口事件绑定`);
  };

  const handleSubmitDraft = async (openPublishGuard: boolean) => {
    const vErr = validateStep2();
    if (vErr) {
      setStepErr(vErr);
      scrollToWizSec(2);
      return;
    }
    if ((targetTier === "province" || targetTier === "city") && !targetPack) {
      onNotify("省份层 / 地市层规则必须指定所属地区包", true);
      return;
    }
    setBusy(openPublishGuard ? "publish" : "draft");
    try {
      const saved = await apiFetch<
        RuleDetail & { snapshot_version?: number; created_group_key?: string | null }
      >("/api/v1/rules/compile-template", {
        method: "POST",
        body: JSON.stringify(buildCompileRequestBody(true))
      });
      const grpNote = saved.created_group_key ? `（已联动建组 ${saved.created_group_key}）` : "";
      onNotify(
        openPublishGuard
          ? `规则 [${saved.rule_code}] 已存为草稿${grpNote}，正在打开上线体检与历史回放...`
          : `规则 [${saved.rule_code}] 已保存为草稿${grpNote}，可继续在画布微调与沙箱试跑`
      );
      if (openPublishGuard && onRuleCreatedAndPublish) {
        onRuleCreatedAndPublish(saved);
      } else {
        onRuleCreated(saved);
      }
      onClose();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存模板规则失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleCloneSubmit = async () => {
    if (!selectedCloneId) return;
    if ((targetTier === "province" || targetTier === "city") && !targetPack) {
      onNotify("省份层 / 地市层规则必须指定所属地区包", true);
      return;
    }
    setBusy("clone");
    try {
      const qs = new URLSearchParams({ include_bindings: includeBindings ? "true" : "false" });
      if (cloneNewName.trim()) qs.set("new_rule_name", cloneNewName.trim());
      if (cloneWikiId) {
        const w = wikiOptions.find((x) => String(x.id) === cloneWikiId);
        if (w) {
          qs.set("source_wiki_page_id", String(w.id));
          qs.set("source_wiki_version", String(w.version));
        }
      }
      const cloned = await apiFetch<RuleDetail & { snapshot_version?: number }>(
        `/api/v1/rules/${selectedCloneId}/clone?${qs.toString()}`,
        { method: "POST" }
      );
      if (targetTier && cloned.id) {
        const normPack = targetTier === "province" || targetTier === "city" ? targetPack || null : null;
        await apiFetch("/api/v1/rules/batch-tier-assign", {
          method: "POST",
          body: JSON.stringify({
            rule_ids: [cloned.id],
            rule_tier: targetTier,
            region_pack: normPack
          })
        });
        cloned.rule_tier = targetTier;
        cloned.region_pack = normPack;
      }
      onNotify(`已复用规则生成草稿 [${cloned.rule_code}]`);
      onRuleCreated(cloned);
      onClose();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "复用已有规则失败", true);
    } finally {
      setBusy("");
    }
  };

  const pricingMeta = PRICING_CHECK_META.find((p) => p.key === pricingKind) || PRICING_CHECK_META[0];
  const recommendedIfaces =
    tplKey === "pricing_reconcile"
      ? pricingMeta.iface
      : tplKey === "high_value_notice"
        ? noticeMode === "consent"
          ? ["1010"]
          : []
        : currentTpl.recommended_interfaces || [];

  const filteredInterfaces = interfaces.filter((it) => {
    const kw = ifaceKw.trim().toLowerCase();
    if (!kw) return true;
    return it.code.toLowerCase().includes(kw) || it.name.toLowerCase().includes(kw);
  });

  const effectivePreviewBindings = preview?.effective_bindings_preview || boundRows;
  const previewBindCounts = effectivePreviewBindings.reduce(
    (acc, b) => {
      acc[b.target_type] = (acc[b.target_type] || 0) + 1;
      return acc;
    },
    { item: 0, category: 0, interface: 0 } as Record<BindingTargetType, number>
  );

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 85,
        background: "rgba(15, 23, 42, 0.48)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16
      }}
      onClick={onClose}
    >
      <div
        className="va-card"
        style={{
          width: "min(1320px, 96vw)",
          maxHeight: "94vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          boxShadow: "0 24px 60px rgba(15, 23, 42, 0.25)"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "13px 18px",
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 15.5, color: "#0F172A" }}>新建规则向导</strong>
              <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5 }}>v2 · 安全门禁对齐</span>
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              9 大高频模板填空自动编译 AST · 支持三维绑定、完整适用范围与上线前 Diff 体检
            </div>
          </div>
          <button type="button" className="va-btn va-btn-sm" onClick={onClose} aria-label="关闭" style={{ padding: "0 8px" }}>
            <X size={14} />
          </button>
        </div>

        {/* Optional Target Package Bar (unified single grouped selector) */}
        {allowRegionSelect && (
          <div
            style={{
              padding: "8px 18px",
              borderBottom: "1px solid #E2E8F0",
              background: "#F5F3FF",
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexWrap: "wrap",
              fontSize: 12
            }}
          >
            <strong style={{ color: "#5B21B6" }}>目标规则包：</strong>
            <RegionPackTreeSelect
              variant="input"
              width={260}
              ariaLabel="选择目标规则包"
              value={{
                rule_tier: (targetTier || "hospital") as RuleTier,
                region_pack: targetPack || null
              }}
              packs={effectivePacks}
              onChange={(next) => {
                setTargetTier(next.rule_tier);
                setTargetPack(next.region_pack || "");
              }}
            />
            <span style={{ color: "#5B21B6", fontSize: 11.5 }}>
              新建或复用后将自动归入所选规则包
            </span>
          </div>
        )}

        {/* Mode Tabs */}
        <div
          style={{
            padding: "10px 18px",
            borderBottom: "1px solid #E2E8F0",
            background: "#F8FAFC",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap"
          }}
        >
          <div className="va-seg">
            <button
              type="button"
              className={`va-seg-btn ${tab === "template" ? "active" : ""}`}
              onClick={() => setTab("template")}
            >
              ① 场景模板向导（9 大高频）
            </button>
            <button
              type="button"
              className={`va-seg-btn ${tab === "clone" ? "active" : ""}`}
              onClick={() => setTab("clone")}
            >
              ② 复用已有规则微调
            </button>
            <button
              type="button"
              className={`va-seg-btn ${tab === "advanced" ? "active" : ""}`}
              onClick={() => setTab("advanced")}
            >
              ③ AI 政策蓝图 / 专家画布
            </button>
          </div>
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          {/* ================= TAB 1: 9-TEMPLATE 4-STEP WIZARD ================= */}
          {tab === "template" && (
            <>
              {stepErr && (
                <div
                  style={{
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "#FEF2F2",
                    border: "1px solid #FECACA",
                    color: "#B91C1C",
                    fontSize: 12.5,
                    display: "flex",
                    alignItems: "center",
                    gap: 6
                  }}
                >
                  <AlertTriangle size={14} /> {stepErr}
                </div>
              )}

              {/* SECTION 1: Compact Horizontal Template Pill Strip */}
              <div ref={sec1Ref} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginRight: 2 }}>模板：</span>
                  {templates.map((t, idx) => {
                    const active = tplKey === t.template_key;
                    return (
                      <button
                        key={t.template_key}
                        type="button"
                        onClick={() => applyTemplateDefaults(t)}
                        style={{
                          padding: "5px 10px",
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: active ? 700 : 500,
                          border: `1px solid ${active ? "#4F46E5" : "#CBD5E1"}`,
                          background: active ? "#4F46E5" : "#FFFFFF",
                          color: active ? "#FFFFFF" : "#334155",
                          cursor: "pointer",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {idx + 1}. {t.title}
                      </button>
                    );
                  })}
                </div>
                <div style={{ fontSize: 11.5, color: "#64748B", paddingLeft: 2 }}>
                  当前模板：<strong>{currentTpl.title}</strong> — {currentTpl.subtitle}
                </div>
              </div>

              {/* Wide 2-column grid: S2 (left top) | S3 (right top) / Meta (left bottom) | Preview (right bottom) */}
              <div className="va-wiz-2col">
              {/* SECTION 2: Template Business Params */}
              <div ref={sec2Ref} className="va-wiz-s2" style={sectionCardStyle}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                  <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
                    2. {currentTpl.title} · 填写业务限制条件
                  </strong>
                  <span style={{ fontSize: 11.5, color: "#64748B" }}>自动推导极性与 AST</span>
                </div>

                  {/* 1. indication_evidence */}
                  {tplKey === "indication_evidence" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <label style={fieldLabelStyle}>
                          <span>诊断关键词（多个用 | 分隔）</span>
                          <input
                            style={inputStyle}
                            value={diagPattern}
                            onChange={(e) => setDiagPattern(e.target.value)}
                            placeholder="如：消化道出血|食管静脉曲张"
                          />
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>诊断排除词（可选）</span>
                          <input
                            style={inputStyle}
                            value={diagExclude}
                            onChange={(e) => setDiagExclude(e.target.value)}
                            placeholder="如：轻度|疑诊|排除"
                          />
                        </label>
                      </div>
                      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span style={{ color: "#475569" }}>诊断范围：</span>
                          <button
                            type="button"
                            className={`va-btn va-btn-sm ${diagScope === "all" ? "va-btn-soft" : ""}`}
                            onClick={() => setDiagScope("all")}
                          >
                            全部诊断
                          </button>
                          <button
                            type="button"
                            className={`va-btn va-btn-sm ${diagScope === "primary" ? "va-btn-soft" : ""}`}
                            onClick={() => setDiagScope("primary")}
                          >
                            仅限主诊断
                          </button>
                        </div>
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", color: "#334155" }}>
                          <input
                            type="checkbox"
                            checked={fallbackFstDiag}
                            onChange={(e) => setFallbackFstDiag(e.target.checked)}
                          />
                          无结构化诊断时兜底查入院/转科记录
                        </label>
                      </div>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 190px 110px", gap: 10 }}>
                        <label style={fieldLabelStyle}>
                          <span>病历证据关键词（多个用 | 分隔）</span>
                          <input
                            style={inputStyle}
                            value={emrPattern}
                            onChange={(e) => setEmrPattern(e.target.value)}
                            placeholder="如：活动受限|关节僵硬|黑便"
                          />
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>病历文书范围</span>
                          <select style={selectStyle} value={emrBucket} onChange={(e) => setEmrBucket(e.target.value)}>
                            {EMR_BUCKETS.map((b) => (
                              <option key={b.code} value={b.code}>{b.name}</option>
                            ))}
                          </select>
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>组合逻辑</span>
                          <select
                            style={selectStyle}
                            value={combineMode}
                            onChange={(e) => setCombineMode(e.target.value as "or" | "and")}
                          >
                            <option value="or">满足其一（或）</option>
                            <option value="and">同时满足（且）</option>
                          </select>
                        </label>
                      </div>
                    </div>
                  )}

                  {/* 2. population_scope */}
                  {tplKey === "population_scope" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                        <label style={fieldLabelStyle}>
                          <span>限性别</span>
                          <select style={selectStyle} value={gender} onChange={(e) => setGender(e.target.value)}>
                            <option value="">不限</option>
                            <option value="男">仅限男性</option>
                            <option value="女">仅限女性</option>
                          </select>
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>最小年龄（岁）</span>
                          <input style={inputStyle} value={ageMin} onChange={(e) => setAgeMin(e.target.value)} placeholder="如：18" />
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>最大年龄（岁）</span>
                          <input style={inputStyle} value={ageMax} onChange={(e) => setAgeMax(e.target.value)} placeholder="如：14" />
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>限医院等级</span>
                          <input style={inputStyle} value={orgGrade} onChange={(e) => setOrgGrade(e.target.value)} placeholder="如：三级 / 二级" />
                        </label>
                        <label style={{ ...fieldLabelStyle, gridColumn: "span 2" }}>
                          <span>限开单医师（多个用 | 分隔）</span>
                          <input style={inputStyle} value={doctorPattern} onChange={(e) => setDoctorPattern(e.target.value)} placeholder="医师姓名或工号关键词" />
                        </label>
                      </div>
                      <div
                        style={{
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "#EEF2FF",
                          border: "1px solid #C7D2FE",
                          fontSize: 12,
                          color: "#4338CA"
                        }}
                      >
                        限科室建议在下方「3. 绑定对象与适用范围 → 高级范围」中使用结构化科室选择器（支持包含 / 排除与就诊/开单口径）。
                        <button
                          type="button"
                          onClick={() => setShowDeptRegex((v) => !v)}
                          style={{ border: 0, background: "transparent", color: "#4338CA", fontWeight: 700, cursor: "pointer", marginLeft: 8, textDecoration: "underline" }}
                        >
                          {showDeptRegex ? "收起名称模糊匹配" : "仍需按科室名正则匹配"}
                        </button>
                      </div>
                      {showDeptRegex && (
                        <label style={fieldLabelStyle}>
                          <span>科室名称关键词（正则兜底，用 | 分隔）</span>
                          <input style={inputStyle} value={deptPattern} onChange={(e) => setDeptPattern(e.target.value)} placeholder="如：重症|ICU|康复" />
                        </label>
                      )}
                    </div>
                  )}

                  {/* 3. frequency_cap */}
                  {tplKey === "frequency_cap" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 180px", gap: 10 }}>
                        <label style={fieldLabelStyle}>
                          <span>限制维度</span>
                          <select style={selectStyle} value={freqMetric} onChange={(e) => setFreqMetric(e.target.value)}>
                            <option value="daily_qty">每日累计数量（CAmount）</option>
                            <option value="stay_qty">本次住院累计数量（TAmount）</option>
                            <option value="stay_days">本次住院用药天数（DosedDay）</option>
                            <option value="disease_days">同一疾病过程天数（ADosedDay）</option>
                            <option value="disease_qty">同一疾病过程次数（AAmount）</option>
                            <option value="daily_money">每日累计金额（CMoney）</option>
                            <option value="stay_money">本次住院累计金额（TMoney）</option>
                            <option value="merge_stay_qty">合并组本次住院上限（MergeTotalAmt）</option>
                            <option value="merge_daily_qty">合并组每日上限（MCAmount_1）</option>
                          </select>
                        </label>
                        <label style={fieldLabelStyle}>
                          <span>上限值</span>
                          <input
                            style={inputStyle}
                            value={freqMax}
                            onChange={(e) => setFreqMax(e.target.value)}
                            placeholder="如：1 / 90"
                          />
                        </label>
                      </div>
                      {["merge_stay_qty", "merge_daily_qty"].includes(freqMetric) && (
                        <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 7 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                            <strong style={{ fontSize: 12, color: "#0F172A" }}>联动创建合并项目组（可选）</strong>
                            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, cursor: "pointer" }}>
                              <input type="checkbox" checked={bindPeerItems} onChange={(e) => setBindPeerItems(e.target.checked)} />
                              同时为同组项目创建规则绑定
                            </label>
                          </div>
                          <input
                            style={inputStyle}
                            value={peerKw}
                            onChange={(e) => setPeerKw(e.target.value)}
                            placeholder="搜索同组需要合并计数的项目..."
                          />
                          {peerHits.length > 0 && (
                            <div style={{ border: "1px solid #E2E8F0", borderRadius: 6, maxHeight: 130, overflowY: "auto" }}>
                              {peerHits.map((h) => (
                                <button
                                  key={h.std_code}
                                  type="button"
                                  onClick={() => {
                                    if (!peerItems.some((x) => x.item_code === h.std_code)) {
                                      setPeerItems((prev) => [...prev, { item_code: h.std_code, item_name: h.std_name || h.item_name || h.std_code }]);
                                    }
                                    setPeerKw("");
                                    setPeerHits([]);
                                  }}
                                  style={{ width: "100%", textAlign: "left", border: 0, borderBottom: "1px solid #F1F5F9", background: "#fff", padding: "6px 10px", fontSize: 12, cursor: "pointer", display: "flex", justifyContent: "space-between" }}
                                >
                                  <span>{h.std_name || h.item_name || h.std_code}</span>
                                  <span style={{ color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11 }}>{h.std_code}</span>
                                </button>
                              ))}
                            </div>
                          )}
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {peerItems.map((it) => (
                              <span key={it.item_code} className="va-pill va-pill-indigo" style={{ fontSize: 11 }}>
                                {it.item_name}
                                <button type="button" onClick={() => setPeerItems((prev) => prev.filter((x) => x.item_code !== it.item_code))} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", marginLeft: 3 }}>
                                  <X size={10} />
                                </button>
                              </span>
                            ))}
                            {peerItems.length === 0 && <span style={{ fontSize: 11.5, color: "#64748B" }}>不选则只创建规则，后续可去项目分组补齐成员</span>}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 4. item_relation */}
                  {tplKey === "item_relation" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "1fr 190px", gap: 10 }}>
                        <label style={fieldLabelStyle}>
                          <span>关系类型</span>
                          <select style={selectStyle} value={relType} onChange={(e) => setRelType(e.target.value)}>
                            <option value="item_exclusive">项目排斥（不得同时收）</option>
                            <option value="duplicate_drug">重复用药</option>
                            <option value="item_merge">项目合并计数上限</option>
                            <option value="item_depend">加收依赖主项目（sub → main）</option>
                          </select>
                        </label>
                        {relType === "item_merge" && (
                          <label style={fieldLabelStyle}>
                            <span>合并上限次数</span>
                            <input style={inputStyle} value={maxMergeQty} onChange={(e) => setMaxMergeQty(e.target.value)} />
                          </label>
                        )}
                        {relType === "item_depend" && (
                          <label style={fieldLabelStyle}>
                            <span>最大时间间隔(分钟，可选)</span>
                            <input style={inputStyle} value={maxGapMinutes} onChange={(e) => setMaxGapMinutes(e.target.value)} placeholder="如：60" />
                          </label>
                        )}
                        {relType === "item_exclusive" && (
                          <label style={fieldLabelStyle}>
                            <span>排斥分组语义</span>
                            <select
                              style={selectStyle}
                              value={exclusiveMode}
                              onChange={(e) => setExclusiveMode(e.target.value as "two_sided" | "pairwise")}
                            >
                              <option value="two_sided">双侧互斥（绑定项 vs 对端项）</option>
                              <option value="pairwise">全员组内两两互斥</option>
                            </select>
                          </label>
                        )}
                      </div>

                      {relType === "item_depend" ? (
                        <div style={{ padding: "8px 10px", borderRadius: 8, background: "#ECFDF5", border: "1px solid #A7F3D0", color: "#065F46", fontSize: 12 }}>
                          主从方向说明：<strong>下方「3. 绑定对象与适用范围」绑定的项目是「加收/从属子项目（sub）」</strong>；此处选择的是<strong>「必须同时存在的主项目（main）」</strong>。
                        </div>
                      ) : (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", color: "#334155" }}>
                          <input type="checkbox" checked={bindPeerItems} onChange={(e) => setBindPeerItems(e.target.checked)} />
                          同时为对端项目自动创建规则绑定（推荐，确保任意一侧先开单都能触发拦截）
                        </label>
                      )}

                      <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 7 }}>
                        <strong style={{ fontSize: 12, color: "#0F172A" }}>
                          {relType === "item_depend" ? "选择必须存在的主项目（main）*" : "选择对端排斥 / 重复 / 合并项目 *"}
                        </strong>
                        <input
                          style={inputStyle}
                          value={peerKw}
                          onChange={(e) => setPeerKw(e.target.value)}
                          placeholder="搜索标准目录药品 / 诊疗 / 耗材名称或编码..."
                        />
                        {peerHits.length > 0 && (
                          <div style={{ border: "1px solid #E2E8F0", borderRadius: 6, maxHeight: 140, overflowY: "auto" }}>
                            {peerHits.map((h) => (
                              <button
                                key={h.std_code}
                                type="button"
                                onClick={() => {
                                  if (!peerItems.some((x) => x.item_code === h.std_code)) {
                                    setPeerItems((prev) => [...prev, { item_code: h.std_code, item_name: h.std_name || h.item_name || h.std_code }]);
                                  }
                                  setPeerKw("");
                                  setPeerHits([]);
                                }}
                                style={{ width: "100%", textAlign: "left", border: 0, borderBottom: "1px solid #F1F5F9", background: "#fff", padding: "6px 10px", fontSize: 12, cursor: "pointer", display: "flex", justifyContent: "space-between" }}
                              >
                                <span>{h.std_name || h.item_name || h.std_code}</span>
                                <span style={{ color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11 }}>{h.std_code}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {peerItems.map((it) => (
                            <span key={it.item_code} className={`va-pill ${relType === "item_depend" ? "va-pill-emerald" : "va-pill-indigo"}`} style={{ fontSize: 11 }}>
                              {relType === "item_depend" ? "主 · " : ""}{it.item_name}
                              <button type="button" onClick={() => setPeerItems((prev) => prev.filter((x) => x.item_code !== it.item_code))} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", marginLeft: 3 }}>
                                <X size={10} />
                              </button>
                            </span>
                          ))}
                          {peerItems.length === 0 && <span style={{ fontSize: 11.5, color: "#94A3B8" }}>尚未选择对端项目（必填）</span>}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 5. pricing_reconcile */}
                  {tplKey === "pricing_reconcile" && (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                      {PRICING_CHECK_META.map((pm) => {
                        const active = pricingKind === pm.key;
                        return (
                          <button
                            key={pm.key}
                            type="button"
                            className={`va-mode-card ${active ? "active" : ""}`}
                            style={{ textAlign: "left", padding: "9px 11px", cursor: "pointer" }}
                            onClick={() => setPricingKind(pm.key)}
                          >
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{pm.label}</div>
                            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>{pm.hint}</div>
                            {pm.iface.length > 0 && (
                              <div style={{ fontSize: 10.5, color: "#0E7490", marginTop: 4 }}>
                                推荐绑定接口事件：{pm.iface.join(" / ")}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 6. high_value_notice */}
                  {tplKey === "high_value_notice" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                        {([
                          ["consent", "知情同意书核查", "大型检查/输血同意书（NoteCheckAmt）"],
                          ["unit_price", "按单价阈值提醒", "单价 ≥ X 元触发告知（ItemPrice）"],
                          ["amount", "按单笔金额提醒", "单笔金额 ≥ X 元触发告知（Money）"]
                        ] as const).map(([mode, title, desc]) => (
                          <button
                            key={mode}
                            type="button"
                            className={`va-mode-card ${noticeMode === mode ? "active" : ""}`}
                            style={{ textAlign: "left", padding: "10px 11px", cursor: "pointer" }}
                            onClick={() => {
                              setNoticeMode(mode);
                              setBindTypeTab(mode === "consent" ? "interface" : "item");
                            }}
                          >
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{title}</div>
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{desc}</div>
                          </button>
                        ))}
                      </div>
                      {noticeMode === "unit_price" && (
                        <label style={{ ...fieldLabelStyle, maxWidth: 260 }}>
                          <span>单价提醒阈值（元）</span>
                          <input style={inputStyle} value={minUnitPrice} onChange={(e) => setMinUnitPrice(e.target.value)} placeholder="如：500" />
                        </label>
                      )}
                      {noticeMode === "amount" && (
                        <label style={{ ...fieldLabelStyle, maxWidth: 260 }}>
                          <span>单笔金额提醒阈值（元）</span>
                          <input style={inputStyle} value={minAmount} onChange={(e) => setMinAmount(e.target.value)} placeholder="如：1000" />
                        </label>
                      )}
                    </div>
                  )}

                  {/* 7. interval_repeat */}
                  {tplKey === "interval_repeat" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                        {([
                          ["same_day_duplicate", "同日重复开立检测", "同自然日内重复开立同一项目"],
                          ["min_interval_days", "两次计费最小间隔天数", "基于 PrevDayDec 核查疗程/复查间隔"],
                          ["short_readmission", "15日内重复住院核查", "基于 InpRepeat01 筛查短期再入院"]
                        ] as const).map(([mode, title, desc]) => (
                          <button
                            key={mode}
                            type="button"
                            className={`va-mode-card ${intervalMode === mode ? "active" : ""}`}
                            style={{ textAlign: "left", padding: "10px 11px", cursor: "pointer" }}
                            onClick={() => setIntervalMode(mode)}
                          >
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{title}</div>
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{desc}</div>
                          </button>
                        ))}
                      </div>
                      {intervalMode === "min_interval_days" && (
                        <label style={{ ...fieldLabelStyle, maxWidth: 240 }}>
                          <span>两次计费最小间隔（天）</span>
                          <input style={inputStyle} value={minIntervalDays} onChange={(e) => setMinIntervalDays(e.target.value)} placeholder="如：7 / 30" />
                        </label>
                      )}
                      {intervalMode === "short_readmission" && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", color: "#334155" }}>
                          <input type="checkbox" checked={requireNoApproval} onChange={(e) => setRequireNoApproval(e.target.checked)} />
                          已通过重复住院审批（InpRepeat03=1）时自动放行
                        </label>
                      )}
                    </div>
                  )}

                  {/* 8. compliance_gate */}
                  {tplKey === "compliance_gate" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
                        {([
                          ["insur_code_present", "国家医保贯标核查", "收费金额 > 0 时必须存在医保编码"],
                          ["trace_code_check", "药品追溯码扫码防重核查", "缺码拦截 / 疑似回流药重复扫码（TraceCodeCheck）"],
                          ["key_monitor_drug", "重点监控药品预出院核查", "19 种重点监控品种（CX01Amt）"],
                          ["pre_charge_item", "前置收费项目核查", "二线/前置项目状态核查（ItemCheck01）"]
                        ] as const).map(([mode, title, desc]) => (
                          <button
                            key={mode}
                            type="button"
                            className={`va-mode-card ${gateKind === mode ? "active" : ""}`}
                            style={{ textAlign: "left", padding: "10px 11px", cursor: "pointer" }}
                            onClick={() => {
                              setGateKind(mode);
                              setBindTypeTab(mode === "key_monitor_drug" ? "interface" : "item");
                            }}
                          >
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{title}</div>
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{desc}</div>
                          </button>
                        ))}
                      </div>
                      {gateKind === "key_monitor_drug" && (
                        <label style={{ ...fieldLabelStyle, maxWidth: 380 }}>
                          <span>选择国家重点监控药品</span>
                          <select style={selectStyle} value={monitorDrugCode} onChange={(e) => setMonitorDrugCode(e.target.value)}>
                            {keyDrugs.map((d) => (
                              <option key={d.code} value={d.code}>{d.code} · {d.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                    </div>
                  )}

                  {/* 9. clinical_lab_ratio */}
                  {tplKey === "clinical_lab_ratio" && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                        {([
                          ["ratio_formula", "住院时长 / 胎儿配比公式", "10 个引擎内置配比与封顶算子"],
                          ["lab_builtin", "内置检验结果条件", "细菌培养阳性 / 丙肝病毒载量"],
                          ["indicator_threshold", "任意指标自定义阈值", "从指标字典选择字段 + 比较符"]
                        ] as const).map(([mode, title, desc]) => (
                          <button
                            key={mode}
                            type="button"
                            className={`va-mode-card ${labMode === mode ? "active" : ""}`}
                            style={{ textAlign: "left", padding: "10px 11px", cursor: "pointer" }}
                            onClick={() => setLabMode(mode)}
                          >
                            <div style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{title}</div>
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{desc}</div>
                          </button>
                        ))}
                      </div>

                      {labMode === "ratio_formula" && (
                        <label style={{ ...fieldLabelStyle, maxWidth: 420 }}>
                          <span>内置配比 / 限额公式</span>
                          <select style={selectStyle} value={formulaName} onChange={(e) => setFormulaName(e.target.value)}>
                            {ratioFormulas.map((f) => (
                              <option key={f.name} value={f.name}>{f.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      {labMode === "lab_builtin" && (
                        <label style={{ ...fieldLabelStyle, maxWidth: 320 }}>
                          <span>内置检验判定</span>
                          <select style={selectStyle} value={labTerm} onChange={(e) => setLabTerm(e.target.value)}>
                            <option value="一般细菌培养阳性">一般细菌培养阳性（A000=阳性）</option>
                            <option value="丙肝病毒载量小于100UI">丙肝病毒载量小于 100UI（HCV_Amt）</option>
                          </select>
                        </label>
                      )}
                      {labMode === "indicator_threshold" && (
                        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 130px 1fr 150px", gap: 8 }}>
                          <label style={fieldLabelStyle}>
                            <span>指标字段（可手填编码）</span>
                            <input
                              style={inputStyle}
                              list="wizard-ind-list"
                              value={indFieldCode}
                              onChange={(e) => setIndFieldCode(e.target.value)}
                              placeholder="选择或输入指标编码"
                            />
                            <datalist id="wizard-ind-list">
                              {indicators.map((ind) => (
                                <option key={ind.code} value={ind.code}>{ind.name}</option>
                              ))}
                            </datalist>
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>比较符</span>
                            <select style={selectStyle} value={indOperator} onChange={(e) => setIndOperator(e.target.value)}>
                              {COMPARE_OPS.map((op) => (
                                <option key={op} value={op}>{op}</option>
                              ))}
                            </select>
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>阈值</span>
                            <input
                              style={inputStyle}
                              disabled={indOperator === "非空"}
                              value={indThreshold}
                              onChange={(e) => setIndThreshold(e.target.value)}
                              placeholder={indOperator === "非空" ? "无需填写" : "如：100"}
                            />
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>触发极性</span>
                            <select
                              style={selectStyle}
                              value={indTriggerOn}
                              onChange={(e) => setIndTriggerOn(e.target.value as "false" | "true")}
                            >
                              <option value="false">不满足即触发（合规）</option>
                              <option value="true">满足即触发（违规）</option>
                            </select>
                          </label>
                        </div>
                      )}
                    </div>
                  )}
                </div>

              {/* SECTION 3: 3D Bindings & Applicability Scope */}
              <div ref={sec3Ref} className="va-wiz-s3" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 13.5, color: "#0F172A" }}>3. 绑定对象与适用范围</strong>
                  <span style={{ fontSize: 11.5, color: "#64748B" }}>支持项目 / 分类 / 接口三维绑定与就诊/参保/科室范围</span>
                </div>
                  {/* 3D Bindings */}
                  <div style={sectionCardStyle}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <strong style={{ fontSize: 13, color: "#0F172A" }}>
                        {tplKey === "item_relation" && relType === "item_depend"
                          ? "A · 绑定加收 / 从属子项目（sub）"
                          : "A · 绑定适用对象（支持项目 / 分类 / 接口事件，可选）"}
                      </strong>
                      {recommendedIfaces.length > 0 && (
                        <button
                          type="button"
                          className="va-btn va-btn-sm va-btn-soft"
                          onClick={() => handleApplyRecommendedIfaces(recommendedIfaces)}
                        >
                          <Plus size={12} /> 一键添加推荐接口（{recommendedIfaces.join(" / ")}）
                        </button>
                      )}
                    </div>

                    <div className="va-seg" style={{ width: "fit-content" }}>
                      {([
                        ["item", "标准项目"],
                        ["category", "目录分类"],
                        ["interface", "接口事件"]
                      ] as const).map(([tk, lbl]) => (
                        <button
                          key={tk}
                          type="button"
                          className={`va-seg-btn ${bindTypeTab === tk ? "active" : ""}`}
                          onClick={() => setBindTypeTab(tk)}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    {bindTypeTab === "item" && (
                      <>
                        <input
                          style={inputStyle}
                          value={itemKw}
                          onChange={(e) => setItemKw(e.target.value)}
                          placeholder="搜索标准目录药品 / 诊疗 / 耗材名称或编码..."
                        />
                        {itemHits.length > 0 && (
                          <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, background: "#FFFFFF", maxHeight: 150, overflowY: "auto" }}>
                            {itemHits.map((h) => (
                              <button
                                key={h.std_code}
                                type="button"
                                onClick={() => {
                                  addBindingRow({
                                    target_type: "item",
                                    item_code: h.std_code,
                                    item_name: h.std_name || h.item_name || h.std_code,
                                    is_active: true
                                  });
                                  setItemKw("");
                                  setItemHits([]);
                                }}
                                style={{ width: "100%", textAlign: "left", border: 0, borderBottom: "1px solid #F1F5F9", background: "#fff", padding: "6px 10px", fontSize: 12, cursor: "pointer", display: "flex", justifyContent: "space-between" }}
                              >
                                <span>{h.std_name || h.item_name || h.std_code}</span>
                                <span style={{ color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11 }}>{h.std_code}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {bindTypeTab === "category" && (
                      <>
                        <input
                          style={inputStyle}
                          value={catKw}
                          onChange={(e) => setCatKw(e.target.value)}
                          placeholder="搜索标准目录分类名称或编码..."
                        />
                        {catHits.length > 0 && (
                          <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, background: "#FFFFFF", maxHeight: 150, overflowY: "auto" }}>
                            {catHits.map((c) => (
                              <button
                                key={c.category_code}
                                type="button"
                                onClick={() => {
                                  addBindingRow({
                                    target_type: "category",
                                    item_code: c.category_code,
                                    item_name: c.category_name,
                                    is_active: true
                                  });
                                  setCatKw("");
                                  setCatHits([]);
                                }}
                                style={{ width: "100%", textAlign: "left", border: 0, borderBottom: "1px solid #F1F5F9", background: "#fff", padding: "6px 10px", fontSize: 12, cursor: "pointer", display: "flex", justifyContent: "space-between" }}
                              >
                                <span>{c.category_name}</span>
                                <span style={{ color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11 }}>{c.category_code}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    )}

                    {bindTypeTab === "interface" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                          <span style={{ fontSize: 11.5, color: "#64748B" }}>常用事件：</span>
                          {QUICK_INTERFACE_CODES.map((code) => {
                            const hit = interfaces.find((x) => x.code === code);
                            const selected = boundRows.some((x) => x.target_type === "interface" && x.item_code === code);
                            return (
                              <button
                                key={code}
                                type="button"
                                className={`va-btn va-btn-sm ${selected ? "va-btn-soft" : ""}`}
                                onClick={() =>
                                  selected
                                    ? removeBindingRow("interface", code)
                                    : addBindingRow({
                                        target_type: "interface",
                                        item_code: code,
                                        item_name: hit?.name || code,
                                        is_active: true
                                      })
                                }
                              >
                                {code} · {hit?.name || "事件"}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          style={inputStyle}
                          value={ifaceKw}
                          onChange={(e) => setIfaceKw(e.target.value)}
                          placeholder="筛选全部接口事件编码或名称..."
                        />
                        {filteredInterfaces.length > 0 && (
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxHeight: 96, overflowY: "auto" }}>
                            {filteredInterfaces.map((it) => {
                              const selected = boundRows.some((x) => x.target_type === "interface" && x.item_code === it.code);
                              return (
                                <button
                                  key={it.code}
                                  type="button"
                                  className={`va-pill ${selected ? "va-pill-indigo" : "va-pill-slate"}`}
                                  style={{ cursor: "pointer", fontSize: 11 }}
                                  onClick={() =>
                                    selected
                                      ? removeBindingRow("interface", it.code)
                                      : addBindingRow({ target_type: "interface", item_code: it.code, item_name: it.name, is_active: true })
                                  }
                                >
                                  {selected ? "✓ " : "+ "}{it.code} {it.name}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    )}

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      {boundRows.map((b) => {
                        const badge = TARGET_BADGE[b.target_type];
                        return (
                          <span key={`${b.target_type}:${b.item_code}`} className={badge.cls} style={{ fontSize: 11 }}>
                            {badge.label} · {b.item_name || b.item_code}
                            <button
                              type="button"
                              onClick={() => removeBindingRow(b.target_type, b.item_code)}
                              style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", marginLeft: 3 }}
                            >
                              <X size={10} />
                            </button>
                          </span>
                        );
                      })}
                      {boundRows.length === 0 && (
                        <span style={{ fontSize: 11.5, color: "#94A3B8" }}>暂未绑定（可先存草稿后续补充，但上线体检会提示无绑定风险）</span>
                      )}
                    </div>
                  </div>

                  {/* Scope Config */}
                  <div style={sectionCardStyle}>
                    <strong style={{ fontSize: 13, color: "#0F172A" }}>B · 适用范围配置</strong>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                        <span style={{ fontSize: 12, color: "#475569" }}>就诊类型（留空表示全部）</span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={`va-pill ${visitScopes.length === 0 || visitScopes.includes("*") ? "va-pill-dark" : "va-pill-slate"}`}
                            style={{ cursor: "pointer", fontSize: 11 }}
                            onClick={() => setVisitScopes(visitScopes.length === 0 ? ["20"] : [])}
                          >
                            全部
                          </button>
                          {visitScopeOptions.map((vs) => {
                            const on = visitScopes.includes(vs.code);
                            return (
                              <button
                                key={vs.code}
                                type="button"
                                className={`va-pill ${on ? "va-pill-indigo" : "va-pill-slate"}`}
                                style={{ cursor: "pointer", fontSize: 11 }}
                                onClick={() => toggleScopeList(visitScopes, setVisitScopes, vs.code)}
                              >
                                {vs.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                        <span style={{ fontSize: 12, color: "#475569" }}>参保人群（默认职工+居民，留空全部）</span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={`va-pill ${patientScopes.length === 0 || patientScopes.includes("*") ? "va-pill-dark" : "va-pill-slate"}`}
                            style={{ cursor: "pointer", fontSize: 11 }}
                            onClick={() => setPatientScopes(patientScopes.length === 0 ? ["31", "51"] : [])}
                          >
                            全部
                          </button>
                          {patientScopeOptions.map((ps) => {
                            const on = patientScopes.includes(ps.code);
                            return (
                              <button
                                key={ps.code}
                                type="button"
                                className={`va-pill ${on ? "va-pill-emerald" : "va-pill-slate"}`}
                                style={{ cursor: "pointer", fontSize: 11 }}
                                onClick={() => toggleScopeList(patientScopes, setPatientScopes, ps.code)}
                              >
                                {ps.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <span style={{ fontSize: 12, color: "#475569" }}>启用审核阶段（留空表示全部阶段）</span>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {AUDIT_SCENE_OPTIONS.map((sc) => {
                          const on = auditScenes.includes(sc.code);
                          return (
                            <button
                              key={sc.code}
                              type="button"
                              className={`va-pill ${on ? "va-pill-blue" : "va-pill-slate"}`}
                              style={{ cursor: "pointer", fontSize: 11 }}
                              onClick={() => toggleAuditScene(sc.code)}
                            >
                              {on ? "✓ " : ""}{sc.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        onClick={() => setAdvScopeOpen((v) => !v)}
                      >
                        {advScopeOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        高级范围（科室包含/排除 · 自费策略 · 有效期 · 灰度观察）
                      </button>
                    </div>

                    {advScopeOpen && (
                      <div style={{ background: "#FFFFFF", border: "1px solid #CBD5E1", borderRadius: 8, padding: 11, display: "flex", flexDirection: "column", gap: 10 }}>
                        <div style={{ display: "grid", gridTemplateColumns: "160px 160px 1fr", gap: 8, alignItems: "end" }}>
                          <label style={fieldLabelStyle}>
                            <span>科室范围模式</span>
                            <select
                              style={selectStyle}
                              value={deptScopeMode}
                              onChange={(e) => setDeptScopeMode(e.target.value as DeptScopeMode)}
                            >
                              <option value="all">全院通用</option>
                              <option value="include">仅限指定科室</option>
                              <option value="exclude">全院排除指定科室</option>
                            </select>
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>科室匹配口径</span>
                            <select
                              style={selectStyle}
                              value={deptMatchBasis}
                              onChange={(e) => setDeptMatchBasis(e.target.value as DeptMatchBasis)}
                            >
                              <option value="encounter_dept">就诊科室</option>
                              <option value="order_dept">开单科室</option>
                              <option value="either">就诊或开单任一</option>
                            </select>
                          </label>
                          {deptScopeMode !== "all" && (
                            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                              <DeptCodePicker
                                value={newScopeDept}
                                onChange={setNewScopeDept}
                                onSelectAndCommit={addDeptScope}
                                placeholder="搜索添加科室..."
                                compact
                              />
                              <button type="button" className="va-btn va-btn-sm" onClick={() => addDeptScope(newScopeDept)}>
                                添加
                              </button>
                            </div>
                          )}
                        </div>
                        {deptScopeMode !== "all" && deptScopeCodes.length > 0 && (
                          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                            {deptScopeCodes.map((dc) => (
                              <span key={dc} className="va-pill va-pill-indigo" style={{ fontSize: 11 }}>
                                {formatDeptLabel(dc, deptByCode)}
                                <button
                                  type="button"
                                  onClick={() => setDeptScopeCodes((prev) => prev.filter((x) => x !== dc))}
                                  style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", marginLeft: 3 }}
                                >
                                  <X size={10} />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 140px 140px 150px 150px", gap: 8 }}>
                          <label style={fieldLabelStyle}>
                            <span>自费策略</span>
                            <select
                              style={selectStyle}
                              value={selfPayPolicy}
                              onChange={(e) => setSelfPayPolicy(e.target.value as SelfPayPolicy)}
                            >
                              {SELF_PAY_POLICY_OPTIONS.map((sp) => (
                                <option key={sp.code} value={sp.code}>{sp.label}</option>
                              ))}
                            </select>
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>生效起期</span>
                            <input type="date" style={inputStyle} value={effectiveFrom} onChange={(e) => setEffectiveFrom(e.target.value)} />
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>生效止期</span>
                            <input type="date" style={inputStyle} value={effectiveTo} onChange={(e) => setEffectiveTo(e.target.value)} />
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>日期判定口径</span>
                            <select
                              style={selectStyle}
                              value={effectiveDateBasis}
                              onChange={(e) => setEffectiveDateBasis(e.target.value as EffectiveDateBasis)}
                            >
                              {DATE_BASIS_OPTIONS.map((db) => (
                                <option key={db.code} value={db.code}>{db.label}</option>
                              ))}
                            </select>
                          </label>
                          <label style={fieldLabelStyle}>
                            <span>运行模式</span>
                            <select
                              style={selectStyle}
                              value={rolloutMode}
                              onChange={(e) => setRolloutMode(e.target.value as RolloutMode)}
                            >
                              <option value="enforce">正式执行</option>
                              <option value="shadow">灰度观察（不拦截）</option>
                            </select>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

              {/* SECTION 4: Meta (left bottom) & Live Preview (right bottom) via va-wiz-2col */}
              <div ref={sec4Ref} style={{ display: "contents" }}>
                  {/* Left: Meta Form */}
                  <div className="va-wiz-meta" style={sectionCardStyle}>
                    <strong style={{ fontSize: 13, color: "#0F172A" }}>规则元信息与依据</strong>
                    <label style={fieldLabelStyle}>
                      <span>规则名称（留空使用自动生成名称）</span>
                      <input
                        style={inputStyle}
                        value={ruleName}
                        onChange={(e) => setRuleName(e.target.value)}
                        placeholder={preview?.rule_name || "留空由编译器自动生成中文名称"}
                      />
                    </label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <label style={fieldLabelStyle}>
                        <span>规则编码（可选）</span>
                        <input
                          style={{ ...inputStyle, fontFamily: "ui-monospace, Consolas, monospace" }}
                          value={ruleCode}
                          onChange={(e) => setRuleCode(e.target.value)}
                          placeholder="留空自动生成 TPL_*"
                        />
                      </label>
                      <label style={fieldLabelStyle}>
                        <span>拦截级别</span>
                        <select style={selectStyle} value={severity} onChange={(e) => setSeverity(e.target.value as RuleSeverity)}>
                          {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
                            <option key={k} value={k}>{SEVERITY_META[k].label}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <label style={fieldLabelStyle}>
                        <span>规则分类</span>
                        <select style={selectStyle} value={categoryCode} onChange={(e) => setCategoryCode(e.target.value)}>
                          <option value="">未分类</option>
                          {categories.map((c) => (
                            <option key={c.code} value={c.code}>{c.code} · {c.name}</option>
                          ))}
                        </select>
                      </label>
                      <label style={fieldLabelStyle}>
                        <span>关联政策 Wiki（可选）</span>
                        <select style={selectStyle} value={sourceWikiId} onChange={(e) => setSourceWikiId(e.target.value)}>
                          <option value="">不关联</option>
                          {wikiOptions.map((w) => (
                            <option key={w.id} value={String(w.id)}>#{w.id} · {w.title} (v{w.version})</option>
                          ))}
                        </select>
                      </label>
                    </div>
                    <label style={fieldLabelStyle}>
                      <span>临床提示语 / 违规说明（memo）</span>
                      <textarea
                        value={memo}
                        onChange={(e) => setMemo(e.target.value)}
                        rows={3}
                        placeholder="留空则默认与规则名称相同；命中时向临床医生展示"
                        style={{ ...inputStyle, height: "auto", padding: "8px 10px", resize: "vertical" }}
                      />
                    </label>
                  </div>

                  {/* Right: Live Compile Preview */}
                  <div className="va-wiz-preview" style={{ ...sectionCardStyle, background: "#FFFFFF", borderColor: "#C7D2FE" }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <strong style={{ fontSize: 13, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <CheckCircle2 size={14} style={{ color: "#4F46E5" }} /> 实时编译预览（所见即所得）
                      </strong>
                      {preview && (
                        <span
                          className={`va-pill ${String(preview.ast_payload?.trigger_on) === "false" ? "va-pill-emerald" : "va-pill-amber"}`}
                          style={{ fontSize: 10.5 }}
                        >
                          {String(preview.ast_payload?.trigger_on) === "false" ? "不满足即触发（合规约束）" : "命中即触发（违规拦截）"}
                        </span>
                      )}
                    </div>

                    {previewLoading && (
                      <div style={{ fontSize: 12, color: "#64748B", padding: "12px 0" }}>正在实时编译预览...</div>
                    )}
                    {!previewLoading && !previewErr && !preview && (
                      <div style={{ fontSize: 12, color: "#64748B", padding: "12px 0" }}>
                        完善上方「2. 填写业务限制条件」后将自动生成实时编译预览。
                      </div>
                    )}
                    {previewErr && (
                      <div style={{ padding: "8px 10px", borderRadius: 8, background: "#FEF2F2", border: "1px solid #FECACA", color: "#B91C1C", fontSize: 12 }}>
                        {previewErr}
                      </div>
                    )}
                    {preview && !previewLoading && (
                      <>
                        <div style={{ padding: "9px 11px", borderRadius: 8, background: "#EEF2FF", border: "1px solid #C7D2FE", fontSize: 12.5, color: "#1E293B", lineHeight: 1.55 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#4338CA", marginBottom: 3 }}>中文判定逻辑</div>
                          {describeAstInChinese(preview.ast_payload, severity, fieldLabelMap)}
                        </div>
                        <div style={{ padding: "9px 11px", borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", fontSize: 12, color: "#334155", lineHeight: 1.5 }}>
                          <div style={{ fontSize: 11, fontWeight: 700, color: "#475569", marginBottom: 3 }}>适用范围摘要</div>
                          {preview.scope_summary_cn}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11.5 }}>
                          <span style={{ color: "#475569", fontWeight: 600 }}>将创建绑定：</span>
                          <span className="va-pill va-pill-blue">项目 {previewBindCounts.item}</span>
                          <span className="va-pill va-pill-cyan">分类 {previewBindCounts.category}</span>
                          <span className="va-pill va-pill-indigo">接口 {previewBindCounts.interface}</span>
                        </div>
                        {preview.item_group_spec && (
                          <div style={{ padding: "8px 10px", borderRadius: 8, background: "#ECFDF5", border: "1px solid #A7F3D0", fontSize: 11.5, color: "#065F46" }}>
                            <div style={{ fontWeight: 700, marginBottom: 4 }}>
                              联动创建 {GROUP_TYPE_LABEL[preview.item_group_spec.group_type] || preview.item_group_spec.group_type}（{preview.item_group_spec.members.length} 个成员）
                            </div>
                            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                              {preview.item_group_spec.members.map((m) => {
                                const side = m.hierarchy_meta?.exclude_group_no;
                                const tag =
                                  m.member_role === "main"
                                    ? "主"
                                    : m.member_role === "sub"
                                      ? "子"
                                      : side
                                        ? `侧${side}`
                                        : "";
                                return (
                                  <span key={`${m.member_role}:${m.item_code}`} className="va-pill va-pill-emerald" style={{ fontSize: 10.5 }}>
                                    {tag ? `[${tag}] ` : ""}{m.item_name || m.item_code}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        )}
                        {effectivePreviewBindings.length === 0 && (
                          <div style={{ padding: "8px 10px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12 }}>
                            提示：当前尚未绑定任何项目/分类/接口。建议先存为草稿并在编辑画布补充绑定，或进入发布体检确认。
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* ================= TAB 2: CLONE EXISTING RULE ================= */}
          {tab === "clone" && (
            <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr", gap: 14, minHeight: 380 }}>
              {/* Left: Search & List */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 130px 100px", gap: 6 }}>
                  <div style={{ position: "relative" }}>
                    <Search size={13} style={{ position: "absolute", left: 9, top: 9.5, color: "#94A3B8" }} />
                    <input
                      style={{ ...inputStyle, paddingLeft: 28 }}
                      value={cloneKw}
                      onChange={(e) => setCloneKw(e.target.value)}
                      placeholder="搜索规则名称或编码..."
                    />
                  </div>
                  <select style={selectStyle} value={cloneCategory} onChange={(e) => setCloneCategory(e.target.value)}>
                    <option value="">全部分类</option>
                    {categories.map((c) => (
                      <option key={c.code} value={c.code}>{c.name}</option>
                    ))}
                  </select>
                  <select
                    style={selectStyle}
                    value={cloneStatus}
                    onChange={(e) => setCloneStatus(e.target.value as "" | RuleStatus)}
                  >
                    <option value="verified">已生效</option>
                    <option value="draft">草稿</option>
                    <option value="disabled">已停用</option>
                    <option value="">全部状态</option>
                  </select>
                </div>

                <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, maxHeight: 360, overflowY: "auto", background: "#FFFFFF" }}>
                  {cloneLoading ? (
                    <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "#64748B" }}>搜索中...</div>
                  ) : cloneList.length === 0 ? (
                    <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "#64748B" }}>未匹配到规则</div>
                  ) : (
                    <table className="va-table" style={{ width: "100%", fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th style={{ width: 105 }}>编码</th>
                          <th>规则名称</th>
                          <th style={{ width: 64 }}>级别</th>
                          <th style={{ width: 52 }}>绑定</th>
                        </tr>
                      </thead>
                      <tbody>
                        {cloneList.map((r) => {
                          const sm = severityMeta(r.severity);
                          const active = selectedCloneId === r.id;
                          return (
                            <tr
                              key={r.id}
                              onClick={() => setSelectedCloneId(r.id)}
                              style={{ cursor: "pointer", background: active ? "#EEF2FF" : undefined }}
                            >
                              <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11 }}>{r.rule_code}</td>
                              <td style={{ fontWeight: active ? 700 : 500 }}>{r.rule_name}</td>
                              <td>
                                <span style={{ fontSize: 10.5, fontWeight: 700, color: sm.color, background: sm.bg, padding: "2px 6px", borderRadius: 999 }}>
                                  {sm.short}
                                </span>
                              </td>
                              <td>{r.binding_count ?? 0}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Right: Preview & Clone Options */}
              <div style={sectionCardStyle}>
                <strong style={{ fontSize: 13, color: "#0F172A" }}>原规则预览与克隆配置</strong>
                {!selectedCloneId ? (
                  <div style={{ padding: "40px 16px", textAlign: "center", fontSize: 12.5, color: "#94A3B8" }}>
                    点击左侧任意规则，预览其白话逻辑与适用范围后再克隆微调
                  </div>
                ) : cloneDetailLoading ? (
                  <div style={{ padding: 24, textAlign: "center", fontSize: 12, color: "#64748B" }}>加载规则详情...</div>
                ) : selectedCloneDetail ? (
                  <>
                    <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 7, fontSize: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, fontFamily: "ui-monospace, Consolas, monospace" }}>
                          {selectedCloneDetail.rule_code}
                        </span>
                        <span className={`va-pill ${selectedCloneDetail.status === "verified" ? "va-pill-emerald" : "va-pill-slate"}`} style={{ fontSize: 10.5 }}>
                          {selectedCloneDetail.status === "verified" ? "已生效" : selectedCloneDetail.status === "draft" ? "草稿" : "已停用"}
                        </span>
                        <span className="va-pill va-pill-slate" style={{ fontSize: 10.5 }}>
                          绑定 {selectedCloneDetail.binding_total ?? selectedCloneDetail.bindings.length}
                        </span>
                        {selectedCloneDetail.source_wiki_page_id && (
                          <span className="va-pill va-pill-emerald" style={{ fontSize: 10.5 }}>
                            <BookOpen size={10} /> Wiki #{selectedCloneDetail.source_wiki_page_id}
                          </span>
                        )}
                      </div>
                      <div style={{ color: "#1E293B", lineHeight: 1.5 }}>
                        {describeAstInChinese(selectedCloneDetail.ast_payload, selectedCloneDetail.severity, fieldLabelMap)}
                      </div>
                      <div style={{ color: "#64748B", fontSize: 11.5, lineHeight: 1.45 }}>
                        {describeRuleScopeCn(selectedCloneDetail, visitScopeOptions, patientScopeOptions)}
                      </div>
                    </div>

                    <label style={fieldLabelStyle}>
                      <span>新规则名称（可选）</span>
                      <input
                        style={inputStyle}
                        value={cloneNewName}
                        onChange={(e) => setCloneNewName(e.target.value)}
                        placeholder={`${selectedCloneDetail.rule_name} (副本)`}
                      />
                    </label>
                    <label style={fieldLabelStyle}>
                      <span>重新关联政策 Wiki（可选）</span>
                      <select style={selectStyle} value={cloneWikiId} onChange={(e) => setCloneWikiId(e.target.value)}>
                        <option value="">跟随原规则</option>
                        {wikiOptions.map((w) => (
                          <option key={w.id} value={String(w.id)}>#{w.id} · {w.title} (v{w.version})</option>
                        ))}
                      </select>
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer", color: "#334155" }}>
                      <input type="checkbox" checked={includeBindings} onChange={(e) => setIncludeBindings(e.target.checked)} />
                      同时复制原项目 / 分类 / 接口绑定
                    </label>
                    <button
                      type="button"
                      className="va-btn va-btn-accent"
                      style={{ marginTop: 4, justifyContent: "center" }}
                      disabled={busy === "clone"}
                      onClick={() => void handleCloneSubmit()}
                    >
                      <Copy size={13} /> {busy === "clone" ? "克隆中..." : "复用生成可微调草稿"}
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: 12, color: "#B91C1C" }}>加载规则详情失败</div>
                )}
              </div>
            </div>
          )}

          {/* ================= TAB 3: AI / EXPERT CANVAS ================= */}
          {tab === "advanced" && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, padding: "10px 0" }}>
              <button
                type="button"
                className="va-mode-card"
                style={{ textAlign: "left", padding: 20, display: "flex", flexDirection: "column", gap: 8, cursor: "pointer" }}
                onClick={() => {
                  onOpenAiAuthoring();
                  onClose();
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14.5, color: "#6D28D9" }}>
                  <Sparkles size={17} /> AI 政策蓝图编排（1 文 → M 条规则）
                </div>
                <div style={{ fontSize: 12.5, color: "#64748B", lineHeight: 1.55 }}>
                  选择已核验政策 Wiki 或粘贴整段红头文件，由 AI 自动拆解为多张规则蓝图、查重存量规则并批量边界自测。
                </div>
              </button>
              <button
                type="button"
                className="va-mode-card"
                style={{ textAlign: "left", padding: 20, display: "flex", flexDirection: "column", gap: 8, cursor: "pointer" }}
                onClick={() => {
                  if ((targetTier === "province" || targetTier === "city") && !targetPack) {
                    onNotify("省份层 / 地市层规则必须指定所属地区包", true);
                    return;
                  }
                  onCreateBlankExpert(
                    targetTier
                      ? {
                          rule_tier: targetTier,
                          region_pack: targetTier === "province" || targetTier === "city" ? targetPack || null : null
                        }
                      : undefined
                  );
                  onClose();
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14.5, color: "#0F172A" }}>
                  <Layers size={17} /> 创建空白 AST 规则（专家模式）
                </div>
                <div style={{ fontSize: 12.5, color: "#64748B", lineHeight: 1.55 }}>
                  面向资深规则工程师，直接进入自由积木画布 / JSON 编辑器手工编排多层嵌套逻辑、自定义指标与词条库。
                </div>
              </button>
            </div>
          )}
        </div>

        {/* Footer for Template Tab */}
        {tab === "template" && (
          <div
            style={{
              padding: "11px 18px",
              borderTop: "1px solid #E2E8F0",
              background: "#F8FAFC",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
              flexWrap: "wrap"
            }}
          >
            <div style={{ fontSize: 11.5, color: "#64748B" }}>
              安全策略：向导不跳过发布门禁；上线前须经「发布体检 + 30 例历史 Diff 回放」。
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" onClick={onClose}>
                取消
              </button>
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-soft"
                disabled={busy !== "" || previewLoading || Boolean(previewErr)}
                onClick={() => void handleSubmitDraft(false)}
              >
                <Plus size={12} /> {busy === "draft" ? "保存中..." : "保存为草稿"}
              </button>
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-accent"
                disabled={busy !== "" || previewLoading || Boolean(previewErr)}
                onClick={() => void handleSubmitDraft(true)}
              >
                <ShieldCheck size={12} /> {busy === "publish" ? "准备体检..." : "保存并进入发布体检（Diff）"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
