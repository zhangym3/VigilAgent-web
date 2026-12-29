import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Database,
  Edit3,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  ContractBaseFilterRule,
  ContractCheckItem,
  ContractCheckResponse,
  ContractFieldSpec,
  ContractItemResp,
  ContractJoinRule,
  ContractMetadataMappingRule,
  DataFeatureItem,
  DatasourceItem,
  DomainSchemaMeta,
  EsbChannelConfig,
  EsbIngestResponse,
  MigrationExecResponse,
  MigrationPlanResponse
} from "./hisBridgeTypes";

interface ContractMappingTabProps {
  datasources: DatasourceItem[];
  features: DataFeatureItem[];
  domains: DomainSchemaMeta[];
  onNotify: (msg: string, isError?: boolean) => void;
  onDatasetsChanged?: () => Promise<void> | void;
}

interface IntrospectCol {
  column_name: string;
  data_type: string;
  is_nullable: string;
  comment: string;
}

interface EditDraft {
  contract: ContractItemResp;
  activeTab: "table" | "metadata" | "esb";
  ds_code: string;
  source_table: string;
  table_alias: string;
  joins: ContractJoinRule[];
  columns: Record<string, string>;
  base_filters_json: string;
  key_types: Record<string, string>;
  metadata_mappings: Record<string, ContractMetadataMappingRule>;
  esb_config: EsbChannelConfig;
  is_enabled: boolean;
}

interface SpecDraft {
  isNew: boolean;
  isBuiltin: boolean;
  isOverridden: boolean;
  contract_code: string;
  name: string;
  logical_group: string;
  logicalGroupDirty: boolean;
  category: string;
  domain: string;
  description: string;
  fields: Array<ContractFieldSpec & { aliases_str: string }>;
}

interface QuickFieldDraft {
  name: string;
  label: string;
  data_type: string;
  required: boolean;
  index_hint: boolean;
  pii_sensitive: boolean;
  register_indicator: boolean;
  indicator_category: string;
  std_item: string;
  aliases_str: string;
  meta_desc: string;
  physical_column: string;
  esb_field_path: string;
  output_alias: string;
  transform: string;
}

const FIELD_NAME_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

const createEmptyQuickFieldDraft = (): QuickFieldDraft => ({
  name: "",
  label: "",
  data_type: "varchar",
  required: false,
  index_hint: false,
  pii_sensitive: false,
  register_indicator: false,
  indicator_category: "扩展指标",
  std_item: "",
  aliases_str: "",
  meta_desc: "",
  physical_column: "",
  esb_field_path: "",
  output_alias: "",
  transform: "none"
});

const CONTRACT_CODE_REGEX = /^[A-Za-z][A-Za-z0-9_]{1,47}$/;

const SPEC_STARTER_TEMPLATES: Array<{
  key: string;
  title: string;
  subtitle: string;
  category: string;
  domain: string;
  description: string;
  fields: Array<ContractFieldSpec & { aliases_str: string }>;
}> = [
  {
    key: "visit_detail",
    title: "就诊明细型",
    subtitle: "按 visit_no 关联住院/门诊临床明细（检查、病理、处方等）",
    category: "clinical",
    domain: "DOM_CUSTOM",
    description: "按就诊标识关联院内单次临床事件明细表，推荐为 visit_no 与 event_time 建索引。",
    fields: [
      {
        name: "visit_no",
        label: "就诊标识",
        data_type: "int8",
        required: true,
        aliases: ["visit_no", "vaa07", "zyh", "mzh"],
        aliases_str: "visit_no, vaa07, zyh, mzh",
        index_hint: true,
        std_item: "STD_VISIT_NO",
        meta_desc: "就诊唯一标识"
      },
      {
        name: "record_id",
        label: "明细主键ID",
        data_type: "varchar",
        required: true,
        aliases: ["id", "record_id", "data_id"],
        aliases_str: "id, record_id, data_id",
        index_hint: false,
        std_item: "",
        meta_desc: "明细记录主键"
      },
      {
        name: "item_name",
        label: "项目/指标名称",
        data_type: "varchar",
        required: true,
        aliases: ["item_name", "xmmc", "name"],
        aliases_str: "item_name, xmmc, name",
        index_hint: false,
        std_item: "STD_ITEM_NAME",
        meta_desc: "项目/报告名称"
      },
      {
        name: "event_time",
        label: "业务发生时间",
        data_type: "timestamp",
        required: false,
        aliases: ["event_time", "report_time", "oper_time"],
        aliases_str: "event_time, report_time, oper_time",
        index_hint: true,
        std_item: "STD_EVENT_TIME",
        meta_desc: "报告/发生时间"
      }
    ]
  },
  {
    key: "patient_archive",
    title: "患者主索引/档案型",
    subtitle: "按 patient_id 关联慢病备案、历史主诉或长期评估表",
    category: "clinical",
    domain: "DOM_ENCOUNTER",
    description: "按患者主索引关联跨就诊历史档案或专病评估信息。",
    fields: [
      {
        name: "patient_id",
        label: "患者主索引ID",
        data_type: "int8",
        required: true,
        aliases: ["patient_id", "vaa01", "brid"],
        aliases_str: "patient_id, vaa01, brid",
        index_hint: true,
        std_item: "STD_PATIENT_ID",
        meta_desc: "患者主索引ID"
      },
      {
        name: "visit_no",
        label: "就诊标识",
        data_type: "int8",
        required: false,
        aliases: ["visit_no", "vaa07", "zyh"],
        aliases_str: "visit_no, vaa07, zyh",
        index_hint: true,
        std_item: "STD_VISIT_NO",
        meta_desc: "关联就诊号"
      },
      {
        name: "diag_code",
        label: "诊断/备案编码",
        data_type: "varchar",
        required: false,
        aliases: ["diag_code", "icd_code", "code"],
        aliases_str: "diag_code, icd_code, code",
        index_hint: false,
        std_item: "STD_DIAG_CODE",
        meta_desc: "ICD或备案编码"
      }
    ]
  },
  {
    key: "dict_sync",
    title: "字典/目录同步型",
    subtitle: "低频增量或全量同步科室、药品、特批字典表",
    category: "org_sync",
    domain: "DOM_CATALOG",
    description: "用于定期同步 HIS 基础目录/组织字典至平台缓存库。",
    fields: [
      {
        name: "code",
        label: "目录/字典编码",
        data_type: "varchar",
        required: true,
        aliases: ["code", "bm", "item_code"],
        aliases_str: "code, bm, item_code",
        index_hint: true,
        std_item: "STD_ITEM_CODE",
        meta_desc: "字典唯一编码"
      },
      {
        name: "name",
        label: "目录/字典名称",
        data_type: "varchar",
        required: true,
        aliases: ["name", "mc", "item_name"],
        aliases_str: "name, mc, item_name",
        index_hint: false,
        std_item: "STD_ITEM_NAME",
        meta_desc: "字典中文名称"
      },
      {
        name: "is_active",
        label: "启用状态",
        data_type: "varchar",
        required: false,
        aliases: ["state", "status", "delete_flag", "is_active"],
        aliases_str: "state, status, delete_flag, is_active",
        index_hint: false,
        std_item: "STD_IS_ACTIVE",
        meta_desc: "有效状态标识"
      }
    ]
  },
  {
    key: "blank_custom",
    title: "空白自定义契约",
    subtitle: "从单个基础标识字段开始自由设计契约结构",
    category: "custom",
    domain: "DOM_CUSTOM",
    description: "",
    fields: [
      {
        name: "visit_no",
        label: "就诊标识",
        data_type: "varchar",
        required: true,
        aliases: ["visit_no", "zyh", "vaa07"],
        aliases_str: "visit_no, zyh, vaa07",
        index_hint: true,
        std_item: "STD_VISIT_NO",
        meta_desc: "就诊唯一标识"
      }
    ]
  }
];

const QUICK_ADD_FIELD_PRESETS: Array<ContractFieldSpec & { aliases_str: string }> = [
  {
    name: "visit_no",
    label: "就诊标识",
    data_type: "int8",
    required: true,
    aliases: ["visit_no", "vaa07", "zyh", "mzh"],
    aliases_str: "visit_no, vaa07, zyh, mzh",
    index_hint: true,
    std_item: "STD_VISIT_NO",
    meta_desc: "就诊唯一标识"
  },
  {
    name: "patient_id",
    label: "患者主索引ID",
    data_type: "int8",
    required: false,
    aliases: ["patient_id", "vaa01", "brid"],
    aliases_str: "patient_id, vaa01, brid",
    index_hint: true,
    std_item: "STD_PATIENT_ID",
    meta_desc: "患者主索引ID"
  },
  {
    name: "item_id",
    label: "项目标识",
    data_type: "varchar",
    required: false,
    aliases: ["item_id", "bbx01", "ypid"],
    aliases_str: "item_id, bbx01, ypid",
    index_hint: true,
    std_item: "STD_ITEM_CODE",
    meta_desc: "院内项目标识"
  },
  {
    name: "event_time",
    label: "业务时间",
    data_type: "timestamp",
    required: false,
    aliases: ["event_time", "bill_time", "oper_time"],
    aliases_str: "event_time, bill_time, oper_time",
    index_hint: true,
    std_item: "STD_EVENT_TIME",
    meta_desc: "业务发生时间"
  },
  {
    name: "dept_id",
    label: "科室标识",
    data_type: "varchar",
    required: false,
    aliases: ["dept_id", "bck01", "ksbm"],
    aliases_str: "dept_id, bck01, ksbm",
    index_hint: false,
    std_item: "STD_DEPT_CODE",
    meta_desc: "开单/就诊科室"
  },
  {
    name: "amount",
    label: "金额",
    data_type: "numeric",
    required: false,
    aliases: ["amount", "money", "je", "zje"],
    aliases_str: "amount, money, je, zje",
    index_hint: false,
    std_item: "TMoney",
    meta_desc: "金额(元)"
  }
];

const BATCH_META: Array<{ key: string; label: string; desc: string }> = [
  { key: "batch_1_direct", label: "Batch 1 · 直查数据集", desc: "检验/诊断/手麻/转科/就诊/标准目录，直接切至契约单表查询" },
  { key: "batch_2_emr_order", label: "Batch 2 · 病历与医嘱", desc: "病历索引+Mongo抽取 & 住院/门诊医嘱时段计算" },
  { key: "batch_3_billing_assembler", label: "Batch 3 · 费用联合审", desc: "复杂聚合场景，切至原生单表拉取 + BillingContextAssembler 内存融合" },
  { key: "org_sync", label: "组织字典同步", desc: "科室字典、员工字典定时同步" }
];

const TRANSFORM_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "none", label: "原样透传 (none)" },
  { value: "trim", label: "去首尾空格 (trim)" },
  { value: "upper", label: "转大写 (upper)" },
  { value: "lower", label: "转小写 (lower)" },
  { value: "to_str", label: "转字符串 (to_str)" },
  { value: "to_decimal", label: "转高精度数值 (to_decimal)" },
  { value: "to_date", label: "转日期 YYYY-MM-DD (to_date)" }
];

export const ContractMappingTab: React.FC<ContractMappingTabProps> = ({
  datasources,
  features,
  domains,
  onNotify,
  onDatasetsChanged
}) => {
  const [contracts, setContracts] = useState<ContractItemResp[]>([]);
  const [configuredCount, setConfiguredCount] = useState(0);
  const [presetDsCode, setPresetDsCode] = useState("");
  const [sampleVisitNo, setSampleVisitNo] = useState("");
  const [checkRes, setCheckRes] = useState<ContractCheckResponse | null>(null);
  const [migPlan, setMigPlan] = useState<MigrationPlanResponse | null>(null);
  const [lastMigExec, setLastMigExec] = useState<MigrationExecResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | "esb_std" | "platform_local" | "clinical" | "org_sync" | "custom"
  >("all");

  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [quickFieldDraft, setQuickFieldDraft] = useState<QuickFieldDraft | null>(null);
  const [quickFieldErr, setQuickFieldErr] = useState("");
  const [esbSimJson, setEsbSimJson] = useState("");
  const [esbSimRes, setEsbSimRes] = useState<EsbIngestResponse | null>(null);
  const [specDraft, setSpecDraft] = useState<SpecDraft | null>(null);
  const [specTemplateKey, setSpecTemplateKey] = useState<string>("visit_detail");
  const [specErr, setSpecErr] = useState("");
  const [introspectTables, setIntrospectTables] = useState<Array<{ full_name: string; table_type: string }>>([]);
  const [introspectCols, setIntrospectCols] = useState<IntrospectCol[]>([]);
  const specFieldInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pendingFocusSpecIdxRef = useRef<number | null>(null);

  const featureNameMap = useMemo(() => {
    const mp = new Map<string, string>();
    for (const f of features) {
      if (f.feature_code) mp.set(f.feature_code, f.feature_name);
    }
    return mp;
  }, [features]);

  const existingContractCodes = useMemo(
    () => new Set(contracts.map((c) => c.contract_code.toLowerCase())),
    [contracts]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (specDraft && !busy) setSpecDraft(null);
        else if (editDraft && !busy) {
          setQuickFieldDraft(null);
          setEditDraft(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [specDraft, editDraft, busy]);

  useEffect(() => {
    const idx = pendingFocusSpecIdxRef.current;
    if (idx === null || !specDraft) return;
    pendingFocusSpecIdxRef.current = null;
    const el = specFieldInputRefs.current[idx];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus();
    }
  }, [specDraft]);

  const loadContracts = useCallback(async () => {
    try {
      const res = await apiFetch<{ total: number; configured_count: number; items: ContractItemResp[] }>(
        "/api/v1/his-bridge/contracts"
      );
      setContracts(res.items || []);
      setConfiguredCount(res.configured_count || 0);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载契约映射失败", true);
    }
  }, [onNotify]);

  const loadMigrationPlan = useCallback(async () => {
    try {
      const plan = await apiFetch<MigrationPlanResponse>("/api/v1/his-bridge/datasets/migration-plan", {
        method: "POST"
      });
      setMigPlan(plan);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "获取数据集迁移规划失败", true);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadContracts();
    void loadMigrationPlan();
  }, [loadContracts, loadMigrationPlan]);

  useEffect(() => {
    if (!presetDsCode && datasources.length > 0) {
      const enabled = datasources.find((d) => d.is_enabled);
      setPresetDsCode((enabled || datasources[0]).ds_code);
    }
  }, [datasources, presetDsCode]);

  const checkByCode = useMemo(() => {
    const m = new Map<string, ContractCheckItem>();
    for (const it of checkRes?.items || []) {
      m.set(it.contract_code, it);
    }
    return m;
  }, [checkRes]);

  const platformLocalCount = useMemo(
    () => contracts.filter((c) => c.contract_scope === "platform_local" || c.contract_code.startsWith("local_")).length,
    [contracts]
  );

  useEffect(() => {
    if (categoryFilter === "platform_local" && platformLocalCount === 0) {
      setCategoryFilter("all");
    }
  }, [categoryFilter, platformLocalCount]);

  const visibleContracts = useMemo(() => {
    if (categoryFilter === "all") return contracts;
    if (categoryFilter === "esb_std") return contracts.filter((c) => c.esb_ready !== false && c.contract_scope !== "platform_local");
    if (categoryFilter === "platform_local") return contracts.filter((c) => c.contract_scope === "platform_local" || c.contract_code.startsWith("local_"));
    if (categoryFilter === "custom") return contracts.filter((c) => !c.is_builtin || c.category === "custom");
    return contracts.filter((c) => c.category === categoryFilter);
  }, [contracts, categoryFilter]);

  const applyZhonglianPreset = async (overwrite: boolean) => {
    if (!presetDsCode) {
      onNotify("请先选择一个 HIS 数据源", true);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ applied: number; skipped: number }>("/api/v1/his-bridge/contracts/apply-preset", {
        method: "POST",
        body: JSON.stringify({ ds_code: presetDsCode, preset: "zhonglian_pg", overwrite })
      });
      onNotify(`中联 PG 契约预置完成：写入 ${res.applied} 项，跳过 ${res.skipped} 项`);
      await loadContracts();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "应用预置失败", true);
    } finally {
      setBusy(false);
    }
  };

  const runContractCheck = async (targetCodes?: string[]) => {
    setBusy(true);
    try {
      const res = await apiFetch<ContractCheckResponse>("/api/v1/his-bridge/contracts/check", {
        method: "POST",
        body: JSON.stringify({
          contract_codes: targetCodes || null,
          sample_visit_no: sampleVisitNo.trim() || null,
          check_explain: true
        })
      });
      setCheckRes(res);
      onNotify(
        `契约验收完成：通过 ${res.passed}，全表扫预警 ${res.warned}，失败 ${res.failed}（已配置 ${res.configured}/${res.total}）`,
        res.failed > 0
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "契约验收失败", true);
    } finally {
      setBusy(false);
    }
  };

  // --- Spec Editor (Create / Edit Contract & Fields) ---
  const applySpecTemplate = (tplKey: string) => {
    const tpl = SPEC_STARTER_TEMPLATES.find((t) => t.key === tplKey) || SPEC_STARTER_TEMPLATES[0];
    setSpecTemplateKey(tpl.key);
    setSpecDraft((prev) =>
      prev
        ? {
            ...prev,
            category: tpl.category,
            domain: domains.some((d) => d.code === tpl.domain) ? tpl.domain : prev.domain,
            description: tpl.description,
            fields: tpl.fields.map((f) => ({ ...f, aliases: [...f.aliases] }))
          }
        : null
    );
  };

  const openCreateSpec = () => {
    const tpl = SPEC_STARTER_TEMPLATES[0];
    setSpecTemplateKey(tpl.key);
    setSpecErr("");
    setSpecDraft({
      isNew: true,
      isBuiltin: false,
      isOverridden: false,
      contract_code: "",
      name: "",
      logical_group: "",
      logicalGroupDirty: false,
      category: tpl.category,
      domain: domains.some((d) => d.code === tpl.domain) ? tpl.domain : domains[0]?.code || "DOM_CUSTOM",
      description: tpl.description,
      fields: tpl.fields.map((f) => ({ ...f, aliases: [...f.aliases] }))
    });
  };

  const openEditSpec = (c: ContractItemResp) => {
    setSpecErr("");
    setSpecDraft({
      isNew: false,
      isBuiltin: Boolean(c.is_builtin),
      isOverridden: Boolean(c.is_overridden),
      contract_code: c.contract_code,
      name: c.name,
      logical_group: c.logical_group,
      logicalGroupDirty: true,
      category: c.category,
      domain: c.domain,
      description: c.description,
      fields: c.fields.map((f) => ({
        ...f,
        std_item: f.std_item || "",
        meta_desc: f.meta_desc || f.label,
        aliases_str: (f.aliases || []).join(", ")
      }))
    });
  };

  const specValidation = useMemo(() => {
    if (!specDraft) return { errors: [] as string[], dupNames: new Set<string>(), badNames: new Set<string>() };
    const errors: string[] = [];
    const code = specDraft.contract_code.trim();
    if (!code) {
      errors.push("请输入契约编码");
    } else if (!CONTRACT_CODE_REGEX.test(code)) {
      errors.push("契约编码需以字母开头，仅含字母/数字/下划线（2~48位）");
    } else if (specDraft.isNew && existingContractCodes.has(code.toLowerCase())) {
      errors.push(`契约编码 ${code} 已存在`);
    }
    if (!specDraft.name.trim()) {
      errors.push("请输入契约名称");
    }
    if (specDraft.fields.length === 0) {
      errors.push("至少需要定义 1 个契约字段");
    }
    const seen = new Set<string>();
    const dupNames = new Set<string>();
    const badNames = new Set<string>();
    for (const f of specDraft.fields) {
      const fn = f.name.trim();
      if (!fn || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(fn)) {
        badNames.add(fn || "__EMPTY__");
      } else if (seen.has(fn)) {
        dupNames.add(fn);
      } else {
        seen.add(fn);
      }
    }
    if (badNames.size > 0) errors.push("存在空字段或非法字段标识（仅允许字母/数字/下划线）");
    if (dupNames.size > 0) errors.push(`存在重复字段标识：${Array.from(dupNames).join(", ")}`);
    return { errors, dupNames, badNames };
  }, [specDraft, existingContractCodes]);

  const saveSpecDraft = async () => {
    if (!specDraft) return;
    if (specValidation.errors.length > 0) {
      setSpecErr(specValidation.errors[0]);
      onNotify(specValidation.errors[0], true);
      return;
    }
    setSpecErr("");
    setBusy(true);
    try {
      const payload = {
        contract_code: specDraft.contract_code.trim(),
        name: specDraft.name.trim(),
        logical_group: specDraft.logical_group.trim() || `v_his_${specDraft.contract_code.trim()}`,
        category: specDraft.category,
        domain: specDraft.domain,
        description: specDraft.description.trim(),
        index_keys: specDraft.fields.filter((f) => f.index_hint && f.name.trim()).map((f) => f.name.trim()),
        fields: specDraft.fields
          .filter((f) => f.name.trim())
          .map((f) => ({
            name: f.name.trim(),
            label: f.label.trim() || f.name.trim(),
            data_type: f.data_type,
            required: Boolean(f.required),
            aliases: f.aliases_str
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            index_hint: Boolean(f.index_hint),
            std_item: (f.std_item || "").trim(),
            meta_desc: (f.meta_desc || f.label || f.name).trim(),
            pii_sensitive: Boolean(f.pii_sensitive)
          }))
      };
      if (specDraft.isNew) {
        await apiFetch("/api/v1/his-bridge/contracts/specs", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        onNotify(`已新增基础契约 ${payload.name} (${payload.contract_code})`);
      } else {
        await apiFetch(`/api/v1/his-bridge/contracts/specs/${encodeURIComponent(payload.contract_code)}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        onNotify(`基础契约 ${payload.name} 定义与字段已更新`);
      }
      setSpecDraft(null);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
    } catch (e) {
      const errText = e instanceof Error ? e.message : "保存契约定义失败";
      setSpecErr(errText);
      onNotify(errText, true);
    } finally {
      setBusy(false);
    }
  };

  const resetOrDeleteSpec = async (c: ContractItemResp | SpecDraft) => {
    const code = c.contract_code;
    const isBuiltin = "isBuiltin" in c ? c.isBuiltin : Boolean(c.is_builtin);
    const tip = isBuiltin
      ? `确定将内置契约 ${code} 恢复为系统默认字段定义吗？`
      : `确定永久删除自定义契约 ${code} 及其映射配置吗？`;
    if (!window.confirm(tip)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/his-bridge/contracts/specs/${encodeURIComponent(code)}`, {
        method: "DELETE"
      });
      onNotify(isBuiltin ? `契约 ${code} 已恢复默认定义` : `已删除自定义契约 ${code}`);
      setSpecDraft(null);
      await loadContracts();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "操作契约定义失败", true);
    } finally {
      setBusy(false);
    }
  };

  const moveSpecField = (idx: number, delta: -1 | 1) => {
    if (!specDraft) return;
    const target = idx + delta;
    if (target < 0 || target >= specDraft.fields.length) return;
    const next = [...specDraft.fields];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    setSpecDraft({ ...specDraft, fields: next });
  };

  // --- Physical Table + Metadata Mapping Editor ---
  const buildDefaultEsbConfig = (c: ContractItemResp): EsbChannelConfig => {
    const raw = c.esb_config || c.mapping?.esb_config || c.default_esb_config;
    if (raw) {
      return {
        ...raw,
        idempotency_keys: [...(raw.idempotency_keys || [])],
        field_paths: { ...(raw.field_paths || {}) }
      };
    }
    const isLocal = c.contract_code.startsWith("local_");
    return {
      contract_scope: isLocal ? "platform_local" : "external_his",
      esb_ready: !isLocal,
      ingest_channel: "db_pull",
      esb_domain: isLocal ? "CUSTOM" : "ADT",
      event_code: c.contract_code.toUpperCase(),
      payload_format: "json",
      idempotency_keys: c.index_keys.slice(0, 2),
      action_field: "action",
      sink_target: isLocal ? "none" : "emr_fact",
      trigger_audit_scene: "none",
      field_paths: {}
    };
  };

  const buildSampleEsbEventJson = (c: ContractItemResp, cfg: EsbChannelConfig): string => {
    const ev: Record<string, unknown> = {};
    for (const f of c.fields) {
      const key = cfg.field_paths?.[f.name] || f.name;
      if (!f.required && !cfg.field_paths?.[f.name]) continue;
      if (f.name === "visit_no") ev[key] = "2026121801";
      else if (f.name === "data_id") ev[key] = "ESB_FEE_9001";
      else if (f.name === "order_id") ev[key] = "ESB_ORD_5001";
      else if (f.name === "doc_id") ev[key] = "ESB_DOC_1001";
      else if (f.data_type.includes("int")) ev[key] = 1;
      else if (f.data_type === "numeric") ev[key] = "10.00";
      else if (f.data_type === "timestamp") ev[key] = "2026-12-18 09:30:00";
      else if (f.data_type === "date") ev[key] = "2026-12-18";
      else ev[key] = `SAMPLE_${f.name.toUpperCase()}`;
    }
    if (cfg.sink_target === "charge_item" && !ev.itemName && !ev.item_name) {
      ev[cfg.field_paths?.item_name || "itemName"] = "常规住院诊疗示例";
    }
    if (cfg.sink_target === "emr_document" && !ev.contentText) {
      ev[cfg.field_paths?.content_text || "contentText"] = "入院记录：患者一般情况尚可，血红蛋白 125g/L。";
    }
    return JSON.stringify(
      {
        event_id: `EVT_${c.contract_code.toUpperCase()}_001`,
        event_action: "UPSERT",
        events: [ev]
      },
      null,
      2
    );
  };

  const openEdit = async (c: ContractItemResp, initialTab: "table" | "metadata" | "esb" = "table") => {
    const defaultDs = c.ds_code || presetDsCode || datasources[0]?.ds_code || "";
    const mp = c.mapping;
    const defaultKeyTypes: Record<string, string> = {};
    for (const k of c.index_keys) {
      const f = c.fields.find((x) => x.name === k);
      defaultKeyTypes[k] = mp?.key_types?.[k] || f?.data_type || "varchar";
    }
    const metaMap: Record<string, ContractMetadataMappingRule> = {};
    for (const m of c.metadata_mappings || mp?.metadata_mappings || []) {
      if (m.field_name) metaMap[m.field_name] = { ...m };
    }
    const esbCfg = buildDefaultEsbConfig(c);
    setEsbSimJson(buildSampleEsbEventJson(c, esbCfg));
    setEsbSimRes(null);
    setQuickFieldDraft(null);
    setQuickFieldErr("");
    setEditDraft({
      contract: c,
      activeTab: initialTab,
      ds_code: defaultDs,
      source_table: mp?.source_table || "",
      table_alias: mp?.table_alias || "",
      joins: mp?.joins ? [...mp.joins] : [],
      columns: mp?.columns ? { ...mp.columns } : {},
      base_filters_json: JSON.stringify(mp?.base_filters || [], null, 2),
      key_types: defaultKeyTypes,
      metadata_mappings: metaMap,
      esb_config: esbCfg,
      is_enabled: mp?.is_enabled ?? true
    });
    setIntrospectCols([]);
    if (defaultDs) {
      try {
        const res = await apiFetch<{ tables?: Array<{ full_name: string; table_type: string }> }>(
          `/api/v1/his-bridge/datasources/${encodeURIComponent(defaultDs)}/introspect`
        );
        setIntrospectTables(res.tables || []);
      } catch {
        setIntrospectTables([]);
      }
    }
  };

  const autoMatchDraftColumns = async () => {
    if (!editDraft || !editDraft.ds_code || !editDraft.source_table.trim()) {
      onNotify("请先选择数据源并填写源表名", true);
      return;
    }
    try {
      const res = await apiFetch<{ columns: IntrospectCol[]; matched_columns: Record<string, string> }>(
        `/api/v1/his-bridge/contracts/auto-match?ds_code=${encodeURIComponent(editDraft.ds_code)}&table_name=${encodeURIComponent(editDraft.source_table.trim())}&contract_code=${encodeURIComponent(editDraft.contract.contract_code)}`,
        { method: "POST" }
      );
      setIntrospectCols(res.columns || []);
      const prefix = editDraft.table_alias.trim() ? `${editDraft.table_alias.trim()}.` : "";
      const nextCols = { ...editDraft.columns };
      let hitCount = 0;
      for (const [k, colName] of Object.entries(res.matched_columns || {})) {
        if (!nextCols[k]) {
          nextCols[k] = `${prefix}${colName}`;
          hitCount += 1;
        }
      }
      setEditDraft({ ...editDraft, columns: nextCols });
      onNotify(`自动匹配到 ${Object.keys(res.matched_columns || {}).length} 个字段（新填充 ${hitCount} 项）`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "列自省与匹配失败", true);
    }
  };

  const fillSuggestedMetadata = () => {
    if (!editDraft) return;
    const next = { ...editDraft.metadata_mappings };
    let filled = 0;
    for (const s of editDraft.contract.suggested_metadata_mappings || []) {
      if (!next[s.field_name] || !next[s.field_name].std_item) {
        next[s.field_name] = { ...s };
        filled += 1;
      }
    }
    for (const f of editDraft.contract.fields) {
      if (f.std_item && (!next[f.name] || !next[f.name].std_item)) {
        next[f.name] = {
          field_name: f.name,
          std_item: f.std_item,
          output_alias: next[f.name]?.output_alias || "",
          transform: next[f.name]?.transform || "none",
          desc: f.meta_desc || f.label
        };
        filled += 1;
      }
    }
    setEditDraft({ ...editDraft, metadata_mappings: next });
    onNotify(`已自动填充 ${filled} 项推荐元数据映射`);
  };

  const saveEditDraft = async () => {
    if (!editDraft) return;
    let parsedFilters: ContractBaseFilterRule[] = [];
    try {
      const raw = JSON.parse(editDraft.base_filters_json || "[]");
      if (!Array.isArray(raw)) throw new Error("base_filters 必须为 JSON 数组");
      parsedFilters = raw as ContractBaseFilterRule[];
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "基础过滤 JSON 格式错误", true);
      return;
    }
    const validFieldNames = new Set(editDraft.contract.fields.map((f) => f.name));
    const metadataList = Object.values(editDraft.metadata_mappings).filter(
      (m) =>
        m.field_name &&
        validFieldNames.has(m.field_name) &&
        (m.std_item.trim() || (m.output_alias || "").trim() || m.transform !== "none")
    );
    setBusy(true);
    try {
      await apiFetch(`/api/v1/his-bridge/contracts/${encodeURIComponent(editDraft.contract.contract_code)}`, {
        method: "PUT",
        body: JSON.stringify({
          ds_code: editDraft.ds_code,
          source_table: editDraft.source_table.trim(),
          table_alias: editDraft.table_alias.trim(),
          joins: editDraft.joins.filter((j) => j.table.trim() && j.alias.trim()),
          columns: editDraft.columns,
          base_filters: parsedFilters,
          key_types: editDraft.key_types,
          metadata_mappings: metadataList,
          esb_config: editDraft.esb_config,
          is_enabled: editDraft.is_enabled
        })
      });
      onNotify(`契约 ${editDraft.contract.name} 映射、元数据与 ESB 通道保存成功`);
      setQuickFieldDraft(null);
      setEditDraft(null);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存契约映射失败", true);
    } finally {
      setBusy(false);
    }
  };

  const openQuickAddField = () => {
    setQuickFieldErr("");
    setQuickFieldDraft(createEmptyQuickFieldDraft());
  };

  const submitQuickField = async () => {
    if (!editDraft || !quickFieldDraft) return;
    const fname = quickFieldDraft.name.trim();
    const flabel = quickFieldDraft.label.trim();
    if (!fname || !FIELD_NAME_REGEX.test(fname)) {
      setQuickFieldErr("字段标识必填，需以字母或下划线开头，仅含字母/数字/下划线");
      return;
    }
    if (editDraft.contract.fields.some((f) => f.name.toLowerCase() === fname.toLowerCase())) {
      setQuickFieldErr(`契约中已存在字段标识：${fname}`);
      return;
    }
    if (!flabel) {
      setQuickFieldErr("请输入中文名称");
      return;
    }
    setQuickFieldErr("");
    setBusy(true);
    try {
      const updated = await apiFetch<
        ContractItemResp & {
          added_field?: ContractFieldSpec;
          registered_indicator?: { code: string; feature_code: string; created: boolean };
        }
      >(
        `/api/v1/his-bridge/contracts/specs/${encodeURIComponent(editDraft.contract.contract_code)}/fields`,
        {
          method: "POST",
          body: JSON.stringify({
            name: fname,
            label: flabel,
            data_type: quickFieldDraft.data_type,
            required: quickFieldDraft.required,
            index_hint: quickFieldDraft.index_hint,
            pii_sensitive: quickFieldDraft.pii_sensitive,
            register_indicator: quickFieldDraft.register_indicator,
            indicator_category: quickFieldDraft.indicator_category.trim() || "扩展指标",
            std_item: quickFieldDraft.std_item.trim(),
            aliases: quickFieldDraft.aliases_str
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
            meta_desc: quickFieldDraft.meta_desc.trim() || flabel,
            physical_column: quickFieldDraft.physical_column.trim(),
            esb_field_path: quickFieldDraft.esb_field_path.trim(),
            output_alias: quickFieldDraft.output_alias.trim(),
            transform: quickFieldDraft.transform || "none"
          })
        }
      );
      const physCol = quickFieldDraft.physical_column.trim();
      const esbPath = quickFieldDraft.esb_field_path.trim();
      const stdItem = quickFieldDraft.std_item.trim();
      const outAlias = quickFieldDraft.output_alias.trim();
      const xform = quickFieldDraft.transform || "none";
      const nextColumns = physCol ? { ...editDraft.columns, [fname]: physCol } : { ...editDraft.columns };
      const nextKeyTypes = quickFieldDraft.index_hint
        ? { ...editDraft.key_types, [fname]: quickFieldDraft.data_type }
        : { ...editDraft.key_types };
      const nextMeta = { ...editDraft.metadata_mappings };
      if (stdItem || outAlias || xform !== "none") {
        nextMeta[fname] = {
          field_name: fname,
          std_item: stdItem,
          output_alias: outAlias,
          transform: xform,
          desc: quickFieldDraft.meta_desc.trim() || flabel
        };
      }
      const nextEsbConfig: EsbChannelConfig = {
        ...editDraft.esb_config,
        idempotency_keys: [...(editDraft.esb_config.idempotency_keys || [])],
        field_paths: {
          ...(editDraft.esb_config.field_paths || {}),
          ...(esbPath ? { [fname]: esbPath } : {})
        }
      };
      setEditDraft({
        ...editDraft,
        contract: updated,
        columns: nextColumns,
        key_types: nextKeyTypes,
        metadata_mappings: nextMeta,
        esb_config: nextEsbConfig
      });
      if (editDraft.activeTab === "esb") {
        setEsbSimJson(buildSampleEsbEventJson(updated, nextEsbConfig));
      }
      setQuickFieldDraft(null);
      const indTip = updated.registered_indicator
        ? updated.registered_indicator.created
          ? `，并已注册规则指标 ${updated.registered_indicator.code}`
          : `（规则指标 ${updated.registered_indicator.code} 已存在）`
        : "";
      onNotify(`已向契约 ${updated.name} 新增字段 ${flabel} (${fname})${indTip}`);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
    } catch (e) {
      const errText = e instanceof Error ? e.message : "新增契约字段失败";
      setQuickFieldErr(errText);
      onNotify(errText, true);
    } finally {
      setBusy(false);
    }
  };

  const removeCustomFieldFromEdit = async (fieldName: string, fieldLabel: string) => {
    if (!editDraft) return;
    if (!window.confirm(`确定删除扩展契约字段「${fieldLabel} (${fieldName})」吗？`)) return;
    setBusy(true);
    try {
      const updated = await apiFetch<ContractItemResp>(
        `/api/v1/his-bridge/contracts/specs/${encodeURIComponent(editDraft.contract.contract_code)}/fields/${encodeURIComponent(fieldName)}`,
        { method: "DELETE" }
      );
      const nextCols = { ...editDraft.columns };
      delete nextCols[fieldName];
      const nextKeyTypes = { ...editDraft.key_types };
      delete nextKeyTypes[fieldName];
      const nextMeta = { ...editDraft.metadata_mappings };
      delete nextMeta[fieldName];
      const nextFieldPaths = { ...(editDraft.esb_config.field_paths || {}) };
      delete nextFieldPaths[fieldName];
      const nextEsbConfig: EsbChannelConfig = {
        ...editDraft.esb_config,
        idempotency_keys: (editDraft.esb_config.idempotency_keys || []).filter((k) => k !== fieldName),
        field_paths: nextFieldPaths
      };
      setEditDraft({
        ...editDraft,
        contract: updated,
        columns: nextCols,
        key_types: nextKeyTypes,
        metadata_mappings: nextMeta,
        esb_config: nextEsbConfig
      });
      if (editDraft.activeTab === "esb") {
        setEsbSimJson(buildSampleEsbEventJson(updated, nextEsbConfig));
      }
      onNotify(`已删除扩展字段 ${fieldLabel} (${fieldName})`);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除契约字段失败", true);
    } finally {
      setBusy(false);
    }
  };

  const runEsbSimulatePush = async (dryRun: boolean) => {
    if (!editDraft) return;
    let bodyObj: Record<string, unknown>;
    try {
      const parsed = JSON.parse(esbSimJson || "{}");
      if (!parsed || typeof parsed !== "object") throw new Error("ESB 报文必须为 JSON 对象");
      bodyObj = parsed as Record<string, unknown>;
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "ESB 报文 JSON 格式错误", true);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<EsbIngestResponse>(
        `/api/v1/his-bridge/esb/ingest/${encodeURIComponent(editDraft.contract.contract_code)}`,
        {
          method: "POST",
          body: JSON.stringify({
            ...bodyObj,
            dry_run: dryRun,
            trigger_audit: !dryRun && editDraft.esb_config.trigger_audit_scene !== "none"
          })
        }
      );
      setEsbSimRes(res);
      onNotify(
        dryRun
          ? `ESB 模拟解析通过：接收 ${res.received_count} 条，标准校验通过 ${res.accepted_count} 条`
          : `ESB 实库推送成功：落库 ${res.accepted_count} 条（目标表 ${res.sink_target}）`
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "ESB 推送测试失败", true);
    } finally {
      setBusy(false);
    }
  };

  const deleteContract = async (code: string) => {
    if (!window.confirm(`确定清空契约 ${code} 的物理表与元数据映射吗？`)) return;
    try {
      await apiFetch(`/api/v1/his-bridge/contracts/${encodeURIComponent(code)}`, { method: "DELETE" });
      onNotify(`已清空契约 ${code} 映射`);
      await loadContracts();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除契约映射失败", true);
    }
  };

  const runBatchMigration = async (batch: string, dryRun: boolean, rollback = false) => {
    setBusy(true);
    try {
      const res = await apiFetch<MigrationExecResponse>("/api/v1/his-bridge/datasets/migrate-batch", {
        method: "POST",
        body: JSON.stringify({ batch, dry_run: dryRun, rollback })
      });
      setLastMigExec(res);
      if (rollback) {
        onNotify(`${dryRun ? "[预演]" : ""}已回滚 ${res.affected_count} 个数据集至宏模板`);
      } else {
        onNotify(
          `${dryRun ? "[预演]" : ""}${batch} 处理 ${res.affected_count} 个数据集，跳过 ${res.skipped_count || 0} 个`
        );
      }
      if (!dryRun) {
        await loadMigrationPlan();
        if (onDatasetsChanged) await onDatasetsChanged();
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "批量迁移执行失败", true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ display: "grid", gap: 14 }}>
      {/* Shared DataFeature datalist for std_item autocomplete */}
      <datalist id="contract-stdfeature-list">
        {features.map((f) => (
          <option key={f.feature_code} value={f.feature_code}>
            {f.feature_name} ({f.data_type})
          </option>
        ))}
      </datalist>

      {/* Top Toolbar */}
      <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8 }}>
              <Database size={16} style={{ color: "var(--primary)" }} />
              <span>方案 2 · 基础契约维护与元数据映射（免视图 · 免宏）</span>
              <span className="pill pill-blue tabular">
                已配置 {configuredCount}/{contracts.length}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
              支持页面新增/维护基础契约与字段结构，绑定物理表与标准数据项（std_item）元数据投影，自动生成原生参数化 SQL。
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={openCreateSpec}>
              <Plus size={13} /> 新增基础契约
            </button>
            <select
              className="select"
              style={{ width: 160 }}
              value={presetDsCode}
              onChange={(e) => setPresetDsCode(e.target.value)}
            >
              <option value="">选择目标数据源</option>
              {datasources.map((d) => (
                <option key={d.ds_code} value={d.ds_code}>
                  {d.ds_name} ({d.ds_code})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="btn"
              disabled={busy || !presetDsCode}
              onClick={() => void applyZhonglianPreset(false)}
            >
              <Sparkles size={13} /> 套用中联 PG 预置
            </button>
            <input
              className="input"
              style={{ width: 145 }}
              placeholder="样例就诊号 (EXPLAIN)"
              value={sampleVisitNo}
              onChange={(e) => setSampleVisitNo(e.target.value)}
            />
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => void runContractCheck()}
            >
              <Activity size={13} /> 契约与索引验收
            </button>
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${categoryFilter === "all" ? "active" : ""}`}
              onClick={() => setCategoryFilter("all")}
            >
              全部 ({contracts.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${categoryFilter === "esb_std" ? "active" : ""}`}
              onClick={() => setCategoryFilter("esb_std")}
            >
              ESB 标准契约 ({contracts.filter((c) => c.esb_ready !== false && c.contract_scope !== "platform_local").length})
            </button>
            {platformLocalCount > 0 && (
              <button
                type="button"
                className={`seg-btn ${categoryFilter === "platform_local" ? "active" : ""}`}
                onClick={() => setCategoryFilter("platform_local")}
              >
                平台本地过渡 ({platformLocalCount})
              </button>
            )}
            <button
              type="button"
              className={`seg-btn ${categoryFilter === "clinical" ? "active" : ""}`}
              onClick={() => setCategoryFilter("clinical")}
            >
              临床核心 ({contracts.filter((c) => c.category === "clinical").length})
            </button>
            <button
              type="button"
              className={`seg-btn ${categoryFilter === "org_sync" ? "active" : ""}`}
              onClick={() => setCategoryFilter("org_sync")}
            >
              组织同步 ({contracts.filter((c) => c.category === "org_sync").length})
            </button>
            <button
              type="button"
              className={`seg-btn ${categoryFilter === "custom" ? "active" : ""}`}
              onClick={() => setCategoryFilter("custom")}
            >
              自定义 ({contracts.filter((c) => !c.is_builtin || c.category === "custom").length})
            </button>
          </div>

          {checkRes && (
            <div style={{ display: "flex", gap: 8, fontSize: 12 }}>
              <span className="pill pill-green">通过 {checkRes.passed}</span>
              <span className="pill pill-amber">索引告警 {checkRes.warned}</span>
              <span className="pill pill-red">失败 {checkRes.failed}</span>
            </div>
          )}
        </div>
      </div>

      {/* Contract Cards Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(375px, 1fr))", gap: 12 }}>
        {visibleContracts.map((c) => {
          const chk = checkByCode.get(c.contract_code);
          const statusBadge =
            chk?.status === "pass"
              ? { cls: "pill-green", text: `索引OK · ${chk.latency_ms}ms` }
              : chk?.status === "warn"
                ? { cls: "pill-amber", text: `Seq Scan: ${chk.seq_scan_tables.join(",")}` }
                : chk?.status === "failed"
                  ? { cls: "pill-red", text: "探针失败" }
                  : c.configured
                    ? { cls: "pill-blue", text: "已配置" }
                    : { cls: "pill-gray", text: "未配置" };

          const sourceLabel = c.is_builtin ? (c.is_overridden ? "内置·已改" : "内置") : "自定义";
          const metaCount = c.metadata_mapped_count ?? (c.metadata_mappings || []).length;

          return (
            <div key={c.contract_code} className="card" style={{ padding: 13, display: "grid", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span>{c.name}</span>
                    <span className={`pill ${c.is_builtin ? "pill-gray" : "pill-purple"}`} style={{ fontSize: 10 }}>
                      {sourceLabel}
                    </span>
                    {c.esb_ready !== false && c.contract_scope !== "platform_local" ? (
                      <span className="pill pill-green" style={{ fontSize: 10 }}>
                        ESB·{c.esb_domain || "ADT"} ·{" "}
                        {c.ingest_channel === "esb_push" ? "ESB推送" : c.ingest_channel === "hybrid" ? "双通道" : "DB直连"}
                      </span>
                    ) : (
                      <span className="pill pill-amber" style={{ fontSize: 10 }}>
                        本地过渡
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                    <code>{c.contract_code}</code> · {c.logical_group} · {c.fields.length} 字段
                    {c.is_builtin && (() => {
                      const extCnt = c.fields.filter((f) => f.is_builtin_field === false).length;
                      return extCnt > 0 ? <span style={{ color: "#7c3aed", fontWeight: 600 }}> · 含 {extCnt} 扩展</span> : null;
                    })()}
                  </div>
                </div>
                <span className={`pill ${statusBadge.cls}`} style={{ fontSize: 11 }}>
                  {statusBadge.text}
                </span>
              </div>

              <div style={{ fontSize: 12, color: "var(--text-sub)", minHeight: 32 }}>{c.description}</div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: 11.5,
                  color: "var(--text-muted)",
                  background: "#f8fafc",
                  padding: "6px 8px",
                  borderRadius: 6
                }}
              >
                <span>
                  源表: <strong>{c.mapping?.source_table || "-"}</strong>
                  {c.mapping?.joins && c.mapping.joins.length > 0 ? ` (+${c.mapping.joins.length} 关联)` : ""}
                </span>
                <span className="tabular">
                  必填 {c.required_covered}/{c.required_total} · 元数据 {metaCount}/{c.fields.length}
                </span>
              </div>

              {chk?.error && (
                <div style={{ fontSize: 11.5, color: "var(--danger)", display: "flex", alignItems: "center", gap: 4 }}>
                  <AlertTriangle size={12} /> <span>{chk.error}</span>
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{c.ds_code || "未绑定数据源"}</span>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-sm" onClick={() => openEditSpec(c)}>
                    <Edit3 size={11} /> 字段与定义
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void openEdit(c, "table")}>
                    配置映射
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => void openEdit(c, "metadata")}>
                    元数据
                  </button>
                  {c.esb_ready !== false && c.contract_scope !== "platform_local" && (
                    <button type="button" className="btn btn-sm" onClick={() => void openEdit(c, "esb")}>
                      ESB推送
                    </button>
                  )}
                  {c.configured && (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        title="单表验收"
                        onClick={() => void runContractCheck([c.contract_code])}
                      >
                        <Play size={11} />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "var(--danger)" }}
                        title="清空映射"
                        onClick={() => void deleteContract(c.contract_code)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Legacy Dataset Batch Migration Panel */}
      <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 700 }}>数据集分批契约化升级向导（支持无损回滚）</div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              升级前自动备份原宏 SQL 模板，支持随时无损回滚；已迁移 {migPlan?.summary.already_migrated ?? 0} 个 · 平台本库{" "}
              {migPlan?.summary.platform_local ?? 0} 个 · 归档停用 {migPlan?.summary.archived ?? 0} 个
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void runBatchMigration("all", true)}>
              全量预演
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: "var(--danger)" }}
              disabled={busy}
              onClick={() => void runBatchMigration("all", false, true)}
            >
              <RotateCcw size={12} /> 全部回滚至宏模式
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
          {BATCH_META.map((bm) => {
            const cnt = migPlan?.summary[bm.key] ?? 0;
            return (
              <div
                key={bm.key}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: 8,
                  padding: 10,
                  display: "grid",
                  gap: 6,
                  background: "#fff"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 12.5 }}>{bm.label}</strong>
                  <span className="pill pill-blue tabular">{cnt} 条待迁</span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", minHeight: 32 }}>{bm.desc}</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy || cnt === 0}
                    onClick={() => void runBatchMigration(bm.key, true)}
                  >
                    预演
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={busy || cnt === 0}
                    onClick={() => void runBatchMigration(bm.key, false)}
                  >
                    <Check size={12} /> 执行迁移
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {lastMigExec && (
          <div style={{ fontSize: 12, background: "#f8fafc", padding: 10, borderRadius: 6, display: "grid", gap: 4 }}>
            <div>
              最近操作：{lastMigExec.dry_run ? "预演" : "正式执行"} · {lastMigExec.rollback ? "回滚" : "迁移"} · 影响{" "}
              <strong>{lastMigExec.affected_count}</strong> 条
              {lastMigExec.skipped_count ? ` · 跳过 ${lastMigExec.skipped_count} 条` : ""}
            </div>
            {lastMigExec.skipped.length > 0 && (
              <div style={{ color: "var(--danger)", fontSize: 11.5 }}>
                跳过原因示例：{lastMigExec.skipped[0].dataset_code} - {lastMigExec.skipped[0].reason}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Drawer 1: Optimized Contract Spec & Field Designer */}
      {specDraft && (
        <div className="hub-drawer-backdrop" onClick={() => !busy && setSpecDraft(null)}>
          <div className="hub-drawer wide" onClick={(e) => e.stopPropagation()}>
            <div className="hub-drawer-header">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Database size={16} style={{ color: "var(--primary)" }} />
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
                    {specDraft.isNew
                      ? "新增基础契约定义"
                      : `维护契约定义与字段 · ${specDraft.name || specDraft.contract_code}`}
                  </h3>
                  <span className={`pill ${specDraft.isNew ? "pill-blue" : specDraft.isBuiltin ? "pill-purple" : "pill-green"}`}>
                    {specDraft.isNew ? "新建契约" : specDraft.isBuiltin ? (specDraft.isOverridden ? "内置·已定制" : "内置基线") : "自定义契约"}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
                  通过向导定义契约编码、索引键与标准数据项 (std_item)，保存后即可绑定物理表并在数据集「契约模式」中直接选用。
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setSpecDraft(null)} title="按 ESC 关闭">
                <X size={14} /> 关闭
              </button>
            </div>

            <div className="hub-drawer-body">
              {specErr && (
                <div
                  className="card"
                  style={{
                    padding: "8px 12px",
                    background: "var(--danger-soft)",
                    borderColor: "#fecaca",
                    color: "var(--danger)",
                    fontSize: 12.5,
                    display: "flex",
                    alignItems: "center",
                    gap: 8
                  }}
                >
                  <AlertTriangle size={14} />
                  <span>{specErr}</span>
                </div>
              )}

              {/* Starter Templates (only when creating a new spec) */}
              {specDraft.isNew && (
                <div className="card" style={{ padding: 12, display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 13 }}>1. 选择契约起始模板（一键预置常用字段与索引提示）</strong>
                    <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>切换模板后仍可自由增删字段</span>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
                    {SPEC_STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.key}
                        type="button"
                        className={`contract-template-card ${specTemplateKey === tpl.key ? "active" : ""}`}
                        onClick={() => applySpecTemplate(tpl.key)}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: "var(--text-main)" }}>{tpl.title}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3, lineHeight: 1.35 }}>
                          {tpl.subtitle}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Section: Basic Definition */}
              <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>
                    {specDraft.isNew ? "2. 基础契约属性" : "1. 基础契约属性"}
                  </strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                    <span className="pill pill-blue tabular">字段 {specDraft.fields.filter((f) => f.name.trim()).length}</span>
                    <span className="pill pill-green tabular">必填 {specDraft.fields.filter((f) => f.required).length}</span>
                    <span className={`pill ${specDraft.fields.some((f) => f.index_hint) ? "pill-amber" : "pill-gray"} tabular`}>
                      索引键 {specDraft.fields.filter((f) => f.index_hint).length}
                    </span>
                    <span className="pill pill-purple tabular">
                      默认标准项 {specDraft.fields.filter((f) => (f.std_item || "").trim()).length}
                    </span>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, marginBottom: 4 }}>
                      <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>契约编码 *</span>
                      {specDraft.contract_code.trim() && !CONTRACT_CODE_REGEX.test(specDraft.contract_code.trim()) && (
                        <span style={{ color: "var(--danger)" }}>需字母开头(2~48位)</span>
                      )}
                    </div>
                    <input
                      className="input"
                      disabled={!specDraft.isNew}
                      style={{
                        fontFamily: "monospace",
                        borderColor:
                          specDraft.contract_code.trim() &&
                          (!CONTRACT_CODE_REGEX.test(specDraft.contract_code.trim()) ||
                            (specDraft.isNew && existingContractCodes.has(specDraft.contract_code.trim().toLowerCase())))
                            ? "var(--danger)"
                            : undefined
                      }}
                      value={specDraft.contract_code}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSpecDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                contract_code: val,
                                logical_group:
                                  prev.isNew && !prev.logicalGroupDirty
                                    ? val.trim()
                                      ? `v_his_${val.trim()}`
                                      : ""
                                    : prev.logical_group
                              }
                            : null
                        );
                      }}
                      placeholder="如 pathology_report"
                    />
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>契约名称 *</div>
                    <input
                      className="input"
                      value={specDraft.name}
                      onChange={(e) => setSpecDraft({ ...specDraft, name: e.target.value })}
                      placeholder="如 病理检查报告契约"
                    />
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>归属业务域</div>
                    <select
                      className="select"
                      value={specDraft.domain}
                      onChange={(e) => setSpecDraft({ ...specDraft, domain: e.target.value })}
                    >
                      {domains.length > 0 ? (
                        domains.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.name} ({d.code})
                          </option>
                        ))
                      ) : (
                        <option value="DOM_CUSTOM">DOM_CUSTOM</option>
                      )}
                    </select>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "auto 1fr 1.6fr", gap: 10, alignItems: "end" }}>
                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>契约分类</div>
                    <div className="seg-group">
                      {[
                        { value: "clinical", label: "临床核心" },
                        { value: "org_sync", label: "组织同步" },
                        { value: "custom", label: "自定义扩展" }
                      ].map((catOpt) => (
                        <button
                          key={catOpt.value}
                          type="button"
                          className={`seg-btn ${specDraft.category === catOpt.value ? "active" : ""}`}
                          onClick={() => setSpecDraft({ ...specDraft, category: catOpt.value })}
                        >
                          {catOpt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>
                      逻辑分组标识（自动生成可修改）
                    </div>
                    <input
                      className="input"
                      style={{ fontFamily: "monospace" }}
                      value={specDraft.logical_group}
                      onChange={(e) =>
                        setSpecDraft({ ...specDraft, logical_group: e.target.value, logicalGroupDirty: true })
                      }
                      placeholder="如 v_his_pathology_report"
                    />
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>契约用途与索引说明</div>
                    <input
                      className="input"
                      value={specDraft.description}
                      onChange={(e) => setSpecDraft({ ...specDraft, description: e.target.value })}
                      placeholder="说明该契约的粒度、用途与查询索引条件要求"
                    />
                  </div>
                </div>

                {specDraft.category === "clinical" && !specDraft.fields.some((f) => f.index_hint) && (
                  <div
                    style={{
                      fontSize: 11.5,
                      color: "#92400e",
                      background: "#fffbeb",
                      border: "1px solid #fde68a",
                      borderRadius: 7,
                      padding: "6px 10px"
                    }}
                  >
                    提示：临床核心契约建议至少勾选 1 个「索引键」（如 visit_no / patient_id），以免大数据量表查询触发全表扫描。
                  </div>
                )}
              </div>

              {/* Section: Structured 2-Line Field Designer */}
              <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>
                    {specDraft.isNew ? "3. 契约字段结构与元数据提示" : "2. 契约字段结构与元数据提示"} ({specDraft.fields.length})
                  </strong>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                    {QUICK_ADD_FIELD_PRESETS.map((preset) => {
                      const already = specDraft.fields.some((f) => f.name.trim() === preset.name);
                      return (
                        <button
                          key={preset.name}
                          type="button"
                          className="btn btn-sm"
                          disabled={already}
                          style={{ fontSize: 11.5, opacity: already ? 0.5 : 1 }}
                          onClick={() =>
                            setSpecDraft({
                              ...specDraft,
                              fields: [...specDraft.fields, { ...preset, aliases: [...preset.aliases] }]
                            })
                          }
                        >
                          {already ? <Check size={11} /> : <Plus size={11} />} {preset.label} ({preset.name})
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => {
                        const nextIdx = specDraft.fields.length;
                        pendingFocusSpecIdxRef.current = nextIdx;
                        setSpecDraft({
                          ...specDraft,
                          fields: [
                            ...specDraft.fields,
                            {
                              name: "",
                              label: "",
                              data_type: "varchar",
                              required: false,
                              aliases: [],
                              aliases_str: "",
                              index_hint: false,
                              std_item: "",
                              meta_desc: "",
                              is_builtin_field: false
                            }
                          ]
                        });
                      }}
                    >
                      <Plus size={12} /> 新增契约字段
                    </button>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  {specDraft.fields.map((fld, idx) => {
                    const cleanName = fld.name.trim();
                    const hasNameError =
                      specValidation.badNames.has(cleanName || "__EMPTY__") || specValidation.dupNames.has(cleanName);
                    const stdNameLabel = fld.std_item ? featureNameMap.get(fld.std_item.trim()) : undefined;
                    return (
                      <div key={idx} className={`contract-field-card ${hasNameError ? "has-error" : ""}`}>
                        {/* Line 1: Field Identity, Label, Type, Constraint Toggles, Reorder */}
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "28px 1.2fr 1.2fr 120px auto auto",
                            gap: 8,
                            alignItems: "center"
                          }}
                        >
                          <span
                            className="pill pill-gray tabular"
                            style={{ justifyContent: "center", fontSize: 11, padding: "2px 0" }}
                          >
                            {idx + 1}
                          </span>
                          <input
                            ref={(el) => {
                              specFieldInputRefs.current[idx] = el;
                            }}
                            className="input"
                            disabled={specDraft.isBuiltin && fld.is_builtin_field !== false}
                            title={specDraft.isBuiltin && fld.is_builtin_field !== false ? "内置核心字段标识受保护，不可修改" : undefined}
                            style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }}
                            value={fld.name}
                            onChange={(e) => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, name: e.target.value };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}
                            placeholder="字段标识 * (如 visit_no)"
                          />
                          <input
                            className="input"
                            style={{ padding: "5px 8px", fontSize: 12 }}
                            value={fld.label}
                            onChange={(e) => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, label: e.target.value };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}
                            placeholder="中文名称 * (如 就诊标识)"
                          />
                          <select
                            className="select"
                            style={{ padding: "5px 8px", fontSize: 12 }}
                            value={fld.data_type}
                            onChange={(e) => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, data_type: e.target.value };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}
                          >
                            <option value="varchar">varchar (文本)</option>
                            <option value="int8">int8 (长整)</option>
                            <option value="int4">int4 (整型)</option>
                            <option value="numeric">numeric (高精度)</option>
                            <option value="timestamp">timestamp (时间)</option>
                            <option value="date">date (日期)</option>
                            <option value="boolean">boolean (布尔)</option>
                          </select>

                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            {specDraft.isBuiltin && (
                              <span
                                className={`pill ${fld.is_builtin_field !== false ? "pill-gray" : "pill-purple"}`}
                                style={{ fontSize: 10, padding: "1px 6px" }}
                              >
                                {fld.is_builtin_field !== false ? "内置" : "扩展"}
                              </span>
                            )}
                            <button
                              type="button"
                              className={`pill-toggle ${fld.required ? "active-blue" : ""}`}
                              onClick={() => {
                                const next = [...specDraft.fields];
                                next[idx] = { ...fld, required: !fld.required };
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                            >
                              {fld.required && <Check size={11} />} 必填
                            </button>
                            <button
                              type="button"
                              className={`pill-toggle ${fld.index_hint ? "active-amber" : ""}`}
                              onClick={() => {
                                const next = [...specDraft.fields];
                                next[idx] = { ...fld, index_hint: !fld.index_hint };
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                            >
                              {fld.index_hint && <Check size={11} />} 索引键
                            </button>
                            <button
                              type="button"
                              className={`pill-toggle ${fld.pii_sensitive ? "active-amber" : ""}`}
                              onClick={() => {
                                const next = [...specDraft.fields];
                                next[idx] = { ...fld, pii_sensitive: !fld.pii_sensitive };
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                              title="标记为敏感信息，ESB 落库时自动脱敏"
                            >
                              {fld.pii_sensitive && <Check size={11} />} PII
                            </button>
                          </div>

                          <div style={{ display: "flex", gap: 3 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={idx === 0}
                              onClick={() => moveSpecField(idx, -1)}
                              title="上移"
                            >
                              <ArrowUp size={11} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={idx === specDraft.fields.length - 1}
                              onClick={() => moveSpecField(idx, 1)}
                              title="下移"
                            >
                              <ArrowDown size={11} />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={specDraft.isBuiltin && fld.is_builtin_field !== false}
                              style={{ color: specDraft.isBuiltin && fld.is_builtin_field !== false ? "var(--text-muted)" : "var(--danger)" }}
                              onClick={() => {
                                const next = specDraft.fields.filter((_, i) => i !== idx);
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                              title={specDraft.isBuiltin && fld.is_builtin_field !== false ? "内置核心字段受保护，不可删除" : "删除字段"}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        {/* Line 2: Default Standard Feature & Aliases */}
                        <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1.2fr 1fr", gap: 8, paddingLeft: 36 }}>
                          <div>
                            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>
                              <span>默认标准数据项 (std_item)</span>
                              {stdNameLabel && <span style={{ color: "var(--primary)", fontWeight: 600 }}>{stdNameLabel}</span>}
                            </div>
                            <input
                              className="input"
                              list="contract-stdfeature-list"
                              style={{ padding: "4px 8px", fontSize: 12 }}
                              value={fld.std_item || ""}
                              onChange={(e) => {
                                const next = [...specDraft.fields];
                                next[idx] = { ...fld, std_item: e.target.value };
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                              placeholder="选择或输入标准数据项 如 STD_VISIT_NO"
                            />
                          </div>

                          <div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>自动匹配物理列名别名 (逗号分隔)</div>
                            <input
                              className="input"
                              style={{ padding: "4px 8px", fontSize: 12 }}
                              value={fld.aliases_str}
                              onChange={(e) => {
                                const next = [...specDraft.fields];
                                next[idx] = { ...fld, aliases_str: e.target.value };
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                              placeholder="如 vaa07, zyh, visit_no"
                            />
                          </div>

                          <div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 2 }}>
                              元数据说明 (可选)
                              {fld.storage_target && (
                                <span style={{ marginLeft: 6, color: fld.storage_mode === "fixed_column" ? "#047857" : "#4f46e5" }}>
                                  · 去向: {fld.storage_mode === "fixed_column" ? `固定列 ${fld.storage_target}` : fld.storage_target}
                                </span>
                              )}
                            </div>
                            <input
                              className="input"
                              style={{ padding: "4px 8px", fontSize: 12 }}
                              value={fld.meta_desc || ""}
                              onChange={(e) => {
                                const next = [...specDraft.fields];
                                next[idx] = { ...fld, meta_desc: e.target.value };
                                setSpecDraft({ ...specDraft, fields: next });
                              }}
                              placeholder={fld.label || "字段业务语义说明"}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {specDraft.fields.length === 0 && (
                    <div style={{ textAlign: "center", padding: 24, color: "var(--text-muted)", fontSize: 12.5 }}>
                      暂无字段定义，可点击上方快捷预置按钮或「空白字段」添加。
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="hub-drawer-footer">
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {!specDraft.isNew && (specDraft.isOverridden || !specDraft.isBuiltin) && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "var(--danger)" }}
                    disabled={busy}
                    onClick={() => void resetOrDeleteSpec(specDraft)}
                  >
                    <RotateCcw size={12} /> {specDraft.isBuiltin ? "恢复内置默认定义" : "删除此自定义契约"}
                  </button>
                )}
                <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  有效字段 {specDraft.fields.filter((f) => f.name.trim()).length} 项 · 索引键{" "}
                  {specDraft.fields.filter((f) => f.index_hint && f.name.trim()).length} 项
                </span>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setSpecDraft(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy || specValidation.errors.length > 0}
                  onClick={() => void saveSpecDraft()}
                >
                  <Save size={13} /> {specDraft.isNew ? "创建基础契约" : "保存契约定义"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Drawer 2: Physical Table Mapping & Metadata Mapping (Dual-Tab) */}
      {editDraft && (
        <div
          className="hub-drawer-backdrop"
          onClick={() => {
            if (!busy) {
              setQuickFieldDraft(null);
              setEditDraft(null);
            }
          }}
        >
          <div className="hub-drawer wide" onClick={(e) => e.stopPropagation()}>
            <div className="hub-drawer-header">
              <div>
                <h3 style={{ margin: 0, fontSize: 15 }}>
                  契约映射配置：{editDraft.contract.name} (<code>{editDraft.contract.contract_code}</code>)
                </h3>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{editDraft.contract.description}</div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setQuickFieldDraft(null);
                  setEditDraft(null);
                }}
              >
                <X size={14} /> 关闭
              </button>
            </div>

            <div className="hub-drawer-body">
              <div className="seg-group" style={{ width: "fit-content" }}>
                <button
                  type="button"
                  className={`seg-btn ${editDraft.activeTab === "table" ? "active" : ""}`}
                  onClick={() => setEditDraft({ ...editDraft, activeTab: "table" })}
                >
                  1. 物理表与列映射
                </button>
                <button
                  type="button"
                  className={`seg-btn ${editDraft.activeTab === "metadata" ? "active" : ""}`}
                  onClick={() => setEditDraft({ ...editDraft, activeTab: "metadata" })}
                >
                  2. 元数据映射 ({Object.values(editDraft.metadata_mappings).filter((m) => m.std_item || m.output_alias).length})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${editDraft.activeTab === "esb" ? "active" : ""}`}
                  onClick={() => setEditDraft({ ...editDraft, activeTab: "esb" })}
                >
                  3. ESB 实时推送
                </button>
              </div>

              {quickFieldDraft && (
                <div
                  className="card"
                  style={{
                    padding: 12,
                    display: "grid",
                    gap: 8,
                    background: "#f8fafc",
                    borderColor: "#bfdbfe"
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong style={{ fontSize: 12.5, color: "var(--primary)", display: "flex", alignItems: "center", gap: 6 }}>
                      <Plus size={13} /> 新增契约字段到 {editDraft.contract.name} ({editDraft.contract.contract_code})
                    </strong>
                    <button type="button" className="btn btn-sm" onClick={() => setQuickFieldDraft(null)}>
                      <X size={12} /> 取消
                    </button>
                  </div>
                  {quickFieldErr && (
                    <div style={{ fontSize: 11.5, color: "var(--danger)", display: "flex", alignItems: "center", gap: 4 }}>
                      <AlertTriangle size={12} /> <span>{quickFieldErr}</span>
                    </div>
                  )}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 125px auto auto", gap: 8, alignItems: "center" }}>
                    <input
                      className="input"
                      style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }}
                      placeholder="字段标识 * (如 ward_code)"
                      value={quickFieldDraft.name}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, name: e.target.value })}
                    />
                    <input
                      className="input"
                      style={{ padding: "5px 8px", fontSize: 12 }}
                      placeholder="中文名称 * (如 病区编码)"
                      value={quickFieldDraft.label}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, label: e.target.value })}
                    />
                    <select
                      className="select"
                      style={{ padding: "5px 8px", fontSize: 12 }}
                      value={quickFieldDraft.data_type}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, data_type: e.target.value })}
                    >
                      <option value="varchar">varchar</option>
                      <option value="int8">int8</option>
                      <option value="int4">int4</option>
                      <option value="numeric">numeric</option>
                      <option value="timestamp">timestamp</option>
                      <option value="date">date</option>
                      <option value="boolean">boolean</option>
                    </select>
                    <button
                      type="button"
                      className={`pill-toggle ${quickFieldDraft.required ? "active-blue" : ""}`}
                      onClick={() => setQuickFieldDraft({ ...quickFieldDraft, required: !quickFieldDraft.required })}
                    >
                      {quickFieldDraft.required && <Check size={11} />} 必填
                    </button>
                    <button
                      type="button"
                      className={`pill-toggle ${quickFieldDraft.index_hint ? "active-amber" : ""}`}
                      onClick={() => setQuickFieldDraft({ ...quickFieldDraft, index_hint: !quickFieldDraft.index_hint })}
                    >
                      {quickFieldDraft.index_hint && <Check size={11} />} 索引键
                    </button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                    <input
                      className="input"
                      list="contract-col-suggestions"
                      style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }}
                      placeholder="物理列名 (可选，如 v2.ward_code)"
                      value={quickFieldDraft.physical_column}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, physical_column: e.target.value })}
                    />
                    <input
                      className="input"
                      style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }}
                      placeholder="ESB 报文路径 (可选，如 body.wardCode)"
                      value={quickFieldDraft.esb_field_path}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, esb_field_path: e.target.value })}
                    />
                    <input
                      className="input"
                      list="contract-stdfeature-list"
                      style={{ padding: "5px 8px", fontSize: 12 }}
                      placeholder="标准数据项 std_item (可选)"
                      value={quickFieldDraft.std_item}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, std_item: e.target.value })}
                    />
                    <input
                      className="input"
                      style={{ padding: "5px 8px", fontSize: 12 }}
                      placeholder="匹配别名，逗号分隔 (可选)"
                      value={quickFieldDraft.aliases_str}
                      onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, aliases_str: e.target.value })}
                    />
                  </div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <button
                        type="button"
                        className={`pill-toggle ${quickFieldDraft.pii_sensitive ? "active-amber" : ""}`}
                        onClick={() => setQuickFieldDraft({ ...quickFieldDraft, pii_sensitive: !quickFieldDraft.pii_sensitive })}
                      >
                        {quickFieldDraft.pii_sensitive && <Check size={11} />} PII 脱敏落库
                      </button>
                      <button
                        type="button"
                        className={`pill-toggle ${quickFieldDraft.register_indicator ? "active-blue" : ""}`}
                        onClick={() => setQuickFieldDraft({ ...quickFieldDraft, register_indicator: !quickFieldDraft.register_indicator })}
                      >
                        {quickFieldDraft.register_indicator && <Check size={11} />} 同步注册为规则指标
                      </button>
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        落库去向：<code>{editDraft.esb_config.sink_target || "none"}</code>
                        （命中实体固定列时优先写固定列，否则写 JSONB 扩展槽）
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <button type="button" className="btn btn-sm" onClick={() => setQuickFieldDraft(null)}>
                        取消
                      </button>
                      <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void submitQuickField()}>
                        <Check size={12} /> 确认新增字段
                      </button>
                    </div>
                  </div>
                </div>
              )}

            {editDraft.activeTab === "table" && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 120px", gap: 8 }}>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>数据源</label>
                    <select
                      className="select"
                      value={editDraft.ds_code}
                      onChange={(e) => setEditDraft({ ...editDraft, ds_code: e.target.value })}
                    >
                      {datasources.map((d) => (
                        <option key={d.ds_code} value={d.ds_code}>
                          {d.ds_name} ({d.ds_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>主表名</label>
                    <input
                      className="input"
                      list="contract-table-suggestions"
                      value={editDraft.source_table}
                      onChange={(e) => setEditDraft({ ...editDraft, source_table: e.target.value })}
                      placeholder="如 vaj2"
                    />
                    <datalist id="contract-table-suggestions">
                      {introspectTables.map((t) => (
                        <option key={t.full_name} value={t.full_name} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>表别名</label>
                    <input
                      className="input"
                      value={editDraft.table_alias}
                      onChange={(e) => setEditDraft({ ...editDraft, table_alias: e.target.value })}
                      placeholder="如 v2"
                    />
                  </div>
                </div>

                {/* Controlled Joins (max 2) */}
                <div style={{ display: "grid", gap: 6, background: "#f8fafc", padding: 8, borderRadius: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>受控关联表（最多 2 张小表字典关联）</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={editDraft.joins.length >= 2}
                      onClick={() =>
                        setEditDraft({
                          ...editDraft,
                          joins: [
                            ...editDraft.joins,
                            { type: "LEFT JOIN", table: "", alias: "", on_left: "", on_right: "" }
                          ]
                        })
                      }
                    >
                      <Plus size={11} /> 添加关联表
                    </button>
                  </div>
                  {editDraft.joins.map((j, jIdx) => (
                    <div key={jIdx} style={{ display: "grid", gridTemplateColumns: "110px 1fr 80px 1fr 1fr 32px", gap: 6 }}>
                      <select
                        className="select"
                        value={j.type}
                        onChange={(e) => {
                          const next = [...editDraft.joins];
                          next[jIdx] = { ...j, type: e.target.value };
                          setEditDraft({ ...editDraft, joins: next });
                        }}
                      >
                        <option value="LEFT JOIN">LEFT JOIN</option>
                        <option value="INNER JOIN">INNER JOIN</option>
                      </select>
                      <input
                        className="input"
                        placeholder="表名如 bak1"
                        value={j.table}
                        onChange={(e) => {
                          const next = [...editDraft.joins];
                          next[jIdx] = { ...j, table: e.target.value };
                          setEditDraft({ ...editDraft, joins: next });
                        }}
                      />
                      <input
                        className="input"
                        placeholder="别名"
                        value={j.alias}
                        onChange={(e) => {
                          const next = [...editDraft.joins];
                          next[jIdx] = { ...j, alias: e.target.value };
                          setEditDraft({ ...editDraft, joins: next });
                        }}
                      />
                      <input
                        className="input"
                        placeholder="左键 d.bak01a"
                        value={j.on_left}
                        onChange={(e) => {
                          const next = [...editDraft.joins];
                          next[jIdx] = { ...j, on_left: e.target.value };
                          setEditDraft({ ...editDraft, joins: next });
                        }}
                      />
                      <input
                        className="input"
                        placeholder="右键 bk.bak01"
                        value={j.on_right}
                        onChange={(e) => {
                          const next = [...editDraft.joins];
                          next[jIdx] = { ...j, on_right: e.target.value };
                          setEditDraft({ ...editDraft, joins: next });
                        }}
                      />
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "var(--danger)" }}
                        onClick={() =>
                          setEditDraft({ ...editDraft, joins: editDraft.joins.filter((_, i) => i !== jIdx) })
                        }
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 12.5 }}>标准字段 → HIS 物理列映射</strong>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={openQuickAddField}>
                      <Plus size={12} /> 新增契约字段
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => void autoMatchDraftColumns()}>
                      <Wand2 size={12} /> 自省并自动匹配字段
                    </button>
                  </div>
                </div>

                {introspectCols.length > 0 && (
                  <datalist id="contract-col-suggestions">
                    {introspectCols.map((c) => (
                      <option
                        key={c.column_name}
                        value={`${editDraft.table_alias ? editDraft.table_alias + "." : ""}${c.column_name}`}
                      />
                    ))}
                  </datalist>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, maxHeight: 240, overflow: "auto" }}>
                  {editDraft.contract.fields.map((fld) => (
                    <div
                      key={fld.name}
                      style={{
                        display: "grid",
                        gridTemplateColumns: "155px 1fr",
                        gap: 6,
                        alignItems: "center",
                        fontSize: 12
                      }}
                    >
                      <div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <span>{fld.label}</span>
                          {fld.required && <span style={{ color: "var(--danger)" }}> *</span>}
                          {fld.is_builtin_field === false && (
                            <>
                              <span className="pill pill-purple" style={{ fontSize: 9.5, padding: "0 4px" }}>扩展</span>
                              <button
                                type="button"
                                style={{ border: 0, background: "transparent", color: "var(--danger)", cursor: "pointer", padding: 0, display: "inline-flex" }}
                                title="删除扩展字段"
                                disabled={busy}
                                onClick={() => void removeCustomFieldFromEdit(fld.name, fld.label)}
                              >
                                <Trash2 size={11} />
                              </button>
                            </>
                          )}
                        </div>
                        <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                          <code>{fld.name}</code> ({fld.data_type})
                          {fld.pii_sensitive && <span className="pill pill-amber" style={{ fontSize: 9, padding: "0 4px", marginLeft: 4 }}>PII</span>}
                          {fld.storage_target && fld.is_builtin_field === false && (
                            <span style={{ marginLeft: 4, color: fld.storage_mode === "fixed_column" ? "#047857" : "#4f46e5" }}>
                              → {fld.storage_mode === "fixed_column" ? fld.storage_target.split(".").pop() : "extra"}
                            </span>
                          )}
                        </div>
                      </div>
                      <input
                        className="input"
                        list="contract-col-suggestions"
                        value={editDraft.columns[fld.name] || ""}
                        onChange={(e) =>
                          setEditDraft({
                            ...editDraft,
                            columns: { ...editDraft.columns, [fld.name]: e.target.value }
                          })
                        }
                        placeholder={fld.aliases[0] ? `如 ${fld.aliases[0]}` : "物理列名"}
                      />
                    </div>
                  ))}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>索引键参数强转类型 (key_types)</label>
                    <div style={{ display: "grid", gap: 6, marginTop: 4 }}>
                      {editDraft.contract.index_keys.map((k) => (
                        <div key={k} style={{ display: "flex", gap: 8, alignItems: "center" }}>
                          <code style={{ width: 110, fontSize: 12 }}>{k}</code>
                          <select
                            className="select"
                            value={editDraft.key_types[k] || "varchar"}
                            onChange={(e) =>
                              setEditDraft({
                                ...editDraft,
                                key_types: { ...editDraft.key_types, [k]: e.target.value }
                              })
                            }
                          >
                            <option value="int8">int8 (bigint)</option>
                            <option value="int4">int4 (integer)</option>
                            <option value="varchar">varchar (string)</option>
                            <option value="timestamp">timestamp</option>
                            <option value="numeric">numeric</option>
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>结构化基础过滤 (base_filters JSON)</label>
                    <textarea
                      className="textarea"
                      rows={4}
                      value={editDraft.base_filters_json}
                      onChange={(e) => setEditDraft({ ...editDraft, base_filters_json: e.target.value })}
                    />
                  </div>
                </div>

                {editDraft.contract.preview_sql && (
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>当前已保存 SQL 预览</label>
                    <pre
                      style={{
                        margin: "4px 0 0",
                        padding: 8,
                        background: "#0f172a",
                        color: "#e2e8f0",
                        borderRadius: 6,
                        fontSize: 11.5,
                        overflowX: "auto"
                      }}
                    >
                      {editDraft.contract.preview_sql}
                    </pre>
                  </div>
                )}
              </>
            )}

            {editDraft.activeTab === "metadata" && (
              <div style={{ display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    将契约字段映射为平台标准数据项 (<code>std_item</code>) 与输出别名，支持值标准化转换并自动同步至关联数据集 outputs。
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button type="button" className="btn btn-primary btn-sm" onClick={openQuickAddField}>
                      <Plus size={12} /> 新增契约字段
                    </button>
                    <button type="button" className="btn btn-sm" onClick={fillSuggestedMetadata}>
                      <Wand2 size={12} /> 一键填充推荐元数据
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setEditDraft({ ...editDraft, metadata_mappings: {} })}
                    >
                      清空元数据
                    </button>
                  </div>
                </div>

                <div style={{ maxHeight: 380, overflow: "auto", border: "1px solid var(--border)", borderRadius: 6 }}>
                  <table className="table" style={{ fontSize: 12 }}>
                    <thead>
                      <tr>
                        <th>契约字段</th>
                        <th>标准数据项 (std_item)</th>
                        <th>输出别名 (output_alias)</th>
                        <th>转换规则 (transform)</th>
                        <th>说明</th>
                      </tr>
                    </thead>
                    <tbody>
                      {editDraft.contract.fields.map((fld) => {
                        const cur = editDraft.metadata_mappings[fld.name] || {
                          field_name: fld.name,
                          std_item: "",
                          output_alias: "",
                          transform: "none",
                          desc: fld.meta_desc || fld.label
                        };
                        const patch = (upd: Partial<ContractMetadataMappingRule>) =>
                          setEditDraft({
                            ...editDraft,
                            metadata_mappings: {
                              ...editDraft.metadata_mappings,
                              [fld.name]: { ...cur, field_name: fld.name, ...upd }
                            }
                          });
                        return (
                          <tr key={fld.name}>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                                <span>{fld.label}</span>
                                {fld.is_builtin_field === false && (
                                  <>
                                    <span className="pill pill-purple" style={{ fontSize: 9.5, padding: "0 4px" }}>扩展</span>
                                    <button
                                      type="button"
                                      style={{ border: 0, background: "transparent", color: "var(--danger)", cursor: "pointer", padding: 0, display: "inline-flex" }}
                                      title="删除扩展字段"
                                      disabled={busy}
                                      onClick={() => void removeCustomFieldFromEdit(fld.name, fld.label)}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  </>
                                )}
                              </div>
                              <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                                <code>{fld.name}</code>
                                {fld.pii_sensitive && <span className="pill pill-amber" style={{ fontSize: 9, padding: "0 4px", marginLeft: 4 }}>PII</span>}
                                {fld.rule_var_name && fld.rule_var_name !== fld.name && (
                                  <span style={{ marginLeft: 4, color: "var(--primary)" }}>→ 规则: {fld.rule_var_name}</span>
                                )}
                              </div>
                            </td>
                            <td>
                              <input
                                className="input"
                                list="contract-stdfeature-list"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cur.std_item}
                                onChange={(e) => patch({ std_item: e.target.value })}
                                placeholder={fld.std_item || "如 STD_VISIT_NO"}
                              />
                            </td>
                            <td>
                              <input
                                className="input"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cur.output_alias || ""}
                                onChange={(e) => patch({ output_alias: e.target.value })}
                                placeholder="可选英文别名"
                              />
                            </td>
                            <td>
                              <select
                                className="select"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cur.transform || "none"}
                                onChange={(e) => patch({ transform: e.target.value })}
                              >
                                {TRANSFORM_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                className="input"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cur.desc || ""}
                                onChange={(e) => patch({ desc: e.target.value })}
                                placeholder={fld.label}
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {editDraft.activeTab === "esb" && (
              <div style={{ display: "grid", gap: 12 }}>
                <div style={{ padding: 10, borderRadius: 8, background: "#f0fdf4", border: "1px solid #bbf7d0", fontSize: 12, color: "#166534" }}>
                  同一份契约定义与元数据投影规则同时兼容 <strong>DB 直连拉取 (Pull)</strong> 与{" "}
                  <strong>医院 ESB 事件实时推送 (Push)</strong>。接收端点：
                  <code> POST /api/v1/his-bridge/esb/ingest/{editDraft.contract.contract_code}</code>
                </div>

                {!editDraft.esb_config.esb_ready && (
                  <div className="alert warn">
                    当前契约属于平台本地数据（<code>local_*</code>），医院 ESB 不会推送平台内部审核状态，已统一由 VigilAgent 本库（<code>LOCAL_VIGIL</code>）直接读取。
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>接入通道模式</label>
                    <select
                      className="select"
                      value={editDraft.esb_config.ingest_channel}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          esb_config: { ...editDraft.esb_config, ingest_channel: e.target.value }
                        })
                      }
                    >
                      <option value="db_pull">db_pull · 仅 DB 直连拉取</option>
                      <option value="esb_push">esb_push · 仅 ESB 实时推送</option>
                      <option value="hybrid">hybrid · ESB 实时 + DB 兜底双通道</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>ESB 业务域 (HL7/FHIR)</label>
                    <select
                      className="select"
                      value={editDraft.esb_config.esb_domain}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          esb_config: { ...editDraft.esb_config, esb_domain: e.target.value }
                        })
                      }
                    >
                      <option value="ADT">ADT · 就诊/诊断/转科/医保</option>
                      <option value="DFT">DFT · 住院/门诊计费明细</option>
                      <option value="ORM">ORM · 医嘱与手麻事件</option>
                      <option value="ORU">ORU · 检验与护理体征报告</option>
                      <option value="MDM">MDM · 病历文书事件</option>
                      <option value="MFN">MFN · 目录与组织主数据</option>
                      <option value="CUSTOM">CUSTOM · 医院定制事件</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>ESB 事件编码 (event_code)</label>
                    <input
                      className="input"
                      value={editDraft.esb_config.event_code}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          esb_config: { ...editDraft.esb_config, event_code: e.target.value }
                        })
                      }
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>落库目标主表 (sink_target)</label>
                    <select
                      className="select"
                      value={editDraft.esb_config.sink_target}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          esb_config: { ...editDraft.esb_config, sink_target: e.target.value }
                        })
                      }
                    >
                      <option value="encounter">encounter · 就诊主表</option>
                      <option value="charge_item">charge_item · 费用/医嘱明细表</option>
                      <option value="emr_document">emr_document · 病历全文与事实抽取</option>
                      <option value="emr_fact">emr_fact · 检验/手麻/血糖客观事实</option>
                      <option value="std_item">std_item · 目录主数据</option>
                      <option value="org_sync">org_sync · 组织字典</option>
                      <option value="none">none · 仅标准化确认不落库</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>推送后自动触发审核场景</label>
                    <select
                      className="select"
                      value={editDraft.esb_config.trigger_audit_scene}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          esb_config: { ...editDraft.esb_config, trigger_audit_scene: e.target.value }
                        })
                      }
                    >
                      <option value="none">none · 仅落库沉淀（推荐目录/字典）</option>
                      <option value="in_stay">in_stay · 触发事中实时审核</option>
                      <option value="pre_discharge">pre_discharge · 触发预出院终审</option>
                      <option value="pre_upload">pre_upload · 触发医保上传前审</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>动作标识字段 (UPSERT/CANCEL/REFUND)</label>
                    <input
                      className="input"
                      value={editDraft.esb_config.action_field}
                      onChange={(e) =>
                        setEditDraft({
                          ...editDraft,
                          esb_config: { ...editDraft.esb_config, action_field: e.target.value }
                        })
                      }
                    />
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: 11.5, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
                    幂等去重业务主键 (idempotency_keys，防止 ESB 重复推送双倍计费)
                  </label>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {editDraft.contract.fields.map((f) => {
                      const active = editDraft.esb_config.idempotency_keys.includes(f.name);
                      return (
                        <button
                          key={f.name}
                          type="button"
                          className={`pill-toggle ${active ? "active-blue" : ""}`}
                          onClick={() => {
                            const cur = editDraft.esb_config.idempotency_keys;
                            const next = active ? cur.filter((x) => x !== f.name) : [...cur, f.name];
                            setEditDraft({
                              ...editDraft,
                              esb_config: { ...editDraft.esb_config, idempotency_keys: next }
                            });
                          }}
                        >
                          {active && <Check size={11} />}
                          <span>{f.label}</span>
                          <code style={{ fontSize: 10.5 }}>{f.name}</code>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8, flexWrap: "wrap" }}>
                    <div style={{ fontSize: 12, fontWeight: 600 }}>
                      ESB JSON 报文路径映射 (field_paths，支持如 <code>body.patient.visitNo</code>)
                    </div>
                    <button type="button" className="btn btn-primary btn-sm" onClick={openQuickAddField}>
                      <Plus size={12} /> 新增契约字段
                    </button>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, maxHeight: 170, overflowY: "auto" }}>
                    {editDraft.contract.fields.map((fld) => (
                      <div key={fld.name} style={{ display: "grid", gridTemplateColumns: "145px 1fr", gap: 6, alignItems: "center", fontSize: 12 }}>
                        <div>
                          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                            <span>{fld.label}</span>
                            {fld.is_builtin_field === false && (
                              <>
                                <span className="pill pill-purple" style={{ fontSize: 9.5, padding: "0 4px" }}>扩展</span>
                                <button
                                  type="button"
                                  style={{ border: 0, background: "transparent", color: "var(--danger)", cursor: "pointer", padding: 0, display: "inline-flex" }}
                                  title="删除扩展字段"
                                  disabled={busy}
                                  onClick={() => void removeCustomFieldFromEdit(fld.name, fld.label)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </>
                            )}
                          </div>
                          <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                            <code>{fld.name}</code>
                            {fld.pii_sensitive && <span className="pill pill-amber" style={{ fontSize: 9, padding: "0 4px", marginLeft: 4 }}>PII</span>}
                            {fld.storage_target && fld.is_builtin_field === false && (
                              <span style={{ marginLeft: 4, color: fld.storage_mode === "fixed_column" ? "#047857" : "#4f46e5" }}>
                                → {fld.storage_target}
                              </span>
                            )}
                          </div>
                        </div>
                        <input
                          className="input"
                          style={{ padding: "4px 8px", fontSize: 12, fontFamily: "monospace" }}
                          value={editDraft.esb_config.field_paths?.[fld.name] || ""}
                          onChange={(e) =>
                            setEditDraft({
                              ...editDraft,
                              esb_config: {
                                ...editDraft.esb_config,
                                field_paths: {
                                  ...(editDraft.esb_config.field_paths || {}),
                                  [fld.name]: e.target.value
                                }
                              }
                            })
                          }
                          placeholder={`默认取 ${fld.name} 或别名`}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div style={{ borderTop: "1px solid var(--border-soft)", paddingTop: 10, display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <strong style={{ fontSize: 12.5 }}>ESB 实时推送模拟器</strong>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setEsbSimJson(buildSampleEsbEventJson(editDraft.contract, editDraft.esb_config))}
                      >
                        <Wand2 size={12} /> 填充样例报文
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => void runEsbSimulatePush(true)}
                      >
                        模拟解析 (Dry-Run)
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busy || !editDraft.esb_config.esb_ready}
                        onClick={() => void runEsbSimulatePush(false)}
                      >
                        <Play size={12} /> 实库推送联调
                      </button>
                    </div>
                  </div>
                  <textarea
                    className="textarea"
                    rows={6}
                    style={{ fontFamily: "monospace", fontSize: 11.5 }}
                    value={esbSimJson}
                    onChange={(e) => setEsbSimJson(e.target.value)}
                  />
                  {esbSimRes && (
                    <pre
                      style={{
                        margin: 0,
                        padding: 8,
                        background: "#0f172a",
                        color: "#e2e8f0",
                        borderRadius: 6,
                        fontSize: 11.5,
                        maxHeight: 160,
                        overflow: "auto"
                      }}
                    >
                      {JSON.stringify(esbSimRes, null, 2)}
                    </pre>
                  )}
                </div>
              </div>
            )}

            </div>

            <div className="hub-drawer-footer">
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                数据源：<strong>{editDraft.ds_code || "-"}</strong> · 主表：<code>{editDraft.source_table || "未填写"}</code>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setQuickFieldDraft(null);
                    setEditDraft(null);
                  }}
                >
                  取消
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void saveEditDraft()}>
                  <Save size={13} /> 保存契约与元数据映射
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
