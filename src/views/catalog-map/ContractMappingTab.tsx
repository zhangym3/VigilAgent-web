import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ChevronUp,
  Database,
  Edit3,
  History,
  Play,
  Plus,
  RotateCcw,
  Save,
  Search,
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
  ContractPreviewResponse,
  ContractStoragePreviewResp,
  ContractStorageStatusResp,
  DataFeatureItem,
  DatasourceItem,
  DomainSchemaMeta,
  EsbChannelConfig,
  EsbIngestResponse,
  MigrationExecResponse,
  MigrationPlanResponse,
  StdItemCatalogEntry
} from "./hisBridgeTypes";
import { StdItemCombobox } from "./StdItemCombobox";

interface ContractMappingTabProps {
  datasources: DatasourceItem[];
  features: DataFeatureItem[];
  domains: DomainSchemaMeta[];
  stdItemCatalog?: StdItemCatalogEntry[];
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
  step: 1 | 2 | 3;
  ds_code: string;
  source_table: string;
  table_alias: string;
  joins: ContractJoinRule[];
  columns: Record<string, string>;
  base_filters: ContractBaseFilterRule[];
  base_filters_json: string;
  key_types: Record<string, string>;
  /**
   * Explicit override rules keyed by `field_name`.
   * Presence of a key with `std_item: ""` and `explicitlyCleared: true` means the user
   * intentionally cleared an inherited default `std_item`.
   */
  metadata_overrides: Record<string, ContractMetadataMappingRule & { explicitlyCleared?: boolean }>;
  esb_config: EsbChannelConfig;
  sync_purpose: string;
  covered_catalog_types: string[];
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
  storage_mode: "contract_record" | "none" | "core_entity";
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
const CONTRACT_CODE_REGEX = /^[A-Za-z][A-Za-z0-9_]{1,47}$/;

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

const SYNC_PURPOSE_OPTIONS: Array<{ value: string; label: string; hint: string }> = [
  { value: "business", label: "临床 / 审方业务流水（非码表）", hint: "仅用于实时审方或病案采集，不进入 HIS 编码库" },
  { value: "catalog", label: "HIS 编码库码表（写入 item_mapping）", hint: "显式声明本表覆盖的目录大类，无需死记 item_catalog_ 前缀" },
  { value: "org_dept", label: "院内科室字典（写入 sys_dept）", hint: "供「组织与权限中心 → 同步部门」识别拉取" },
  { value: "org_staff", label: "院内职工字典（写入 sys_user）", hint: "供「组织与权限中心 → 同步人员」识别拉取" }
];

const CATALOG_COVER_OPTIONS: Array<{ value: string; label: string; short: string }> = [
  { value: "drug", label: "药品 (drug)", short: "药" },
  { value: "charge", label: "诊疗 (charge)", short: "诊" },
  { value: "material", label: "耗材 (material)", short: "材" },
  { value: "disease", label: "疾病 (disease)", short: "疾" },
  { value: "operation", label: "手术 (operation)", short: "手" }
];

const BASE_FILTER_OPS = ["=", "!=", "<=", ">=", "<", ">", "IN", "NOT IN", "LIKE", "IS NULL", "IS NOT NULL"];

const TRANSFORM_OPTIONS: Array<{ value: string; label: string; sampleIn: string; sampleOut: string }> = [
  { value: "none", label: "原样透传 (none)", sampleIn: "20261230101500", sampleOut: "20261230101500" },
  { value: "trim", label: "去首尾空格 (trim)", sampleIn: "  J18.900  ", sampleOut: "J18.900" },
  { value: "upper", label: "转大写 (upper)", sampleIn: "x01ab002", sampleOut: "X01AB002" },
  { value: "lower", label: "转小写 (lower)", sampleIn: "XY001", sampleOut: "xy001" },
  { value: "to_str", label: "转字符串 (to_str)", sampleIn: "202612300081", sampleOut: "\"202612300081\"" },
  { value: "to_decimal", label: "转高精度数值 (to_decimal)", sampleIn: "128.500", sampleOut: "128.50" },
  { value: "to_date", label: "转日期 YYYY-MM-DD (to_date)", sampleIn: "20261230101500", sampleOut: "2026-12-30" }
];

const BATCH_META: Array<{ key: string; label: string; desc: string }> = [
  { key: "batch_1_direct", label: "Batch 1 · 直查数据集", desc: "检验/诊断/手麻/转科/就诊/标准目录，直接切至契约单表查询" },
  { key: "batch_2_emr_order", label: "Batch 2 · 病历与医嘱", desc: "病历索引+Mongo抽取 & 住院/门诊医嘱时段计算" },
  { key: "batch_3_billing_assembler", label: "Batch 3 · 费用联合审", desc: "复杂聚合场景，切至原生单表拉取 + BillingContextAssembler 内存融合" },
  { key: "org_sync", label: "组织字典同步", desc: "科室字典、员工字典定时同步" }
];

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
      { name: "visit_no", label: "就诊标识", data_type: "int8", required: true, aliases: ["visit_no", "vaa07", "zyh", "mzh"], aliases_str: "visit_no, vaa07, zyh, mzh", index_hint: true, std_item: "STD_VISIT_NO", meta_desc: "就诊唯一标识" },
      { name: "record_id", label: "明细主键ID", data_type: "varchar", required: true, aliases: ["id", "record_id", "data_id"], aliases_str: "id, record_id, data_id", index_hint: false, std_item: "", meta_desc: "明细记录主键" },
      { name: "item_name", label: "项目/指标名称", data_type: "varchar", required: true, aliases: ["item_name", "xmmc", "name"], aliases_str: "item_name, xmmc, name", index_hint: false, std_item: "STD_ITEM_NAME", meta_desc: "项目/报告名称" },
      { name: "event_time", label: "业务发生时间", data_type: "timestamp", required: false, aliases: ["event_time", "report_time", "oper_time"], aliases_str: "event_time, report_time, oper_time", index_hint: true, std_item: "STD_EVENT_TIME", meta_desc: "报告/发生时间" }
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
      { name: "patient_id", label: "患者主索引ID", data_type: "int8", required: true, aliases: ["patient_id", "vaa01", "brid"], aliases_str: "patient_id, vaa01, brid", index_hint: true, std_item: "STD_PATIENT_ID", meta_desc: "患者主索引ID" },
      { name: "visit_no", label: "就诊标识", data_type: "int8", required: false, aliases: ["visit_no", "vaa07", "zyh"], aliases_str: "visit_no, vaa07, zyh", index_hint: true, std_item: "STD_VISIT_NO", meta_desc: "关联就诊号" },
      { name: "diag_code", label: "诊断/备案编码", data_type: "varchar", required: false, aliases: ["diag_code", "icd_code", "code"], aliases_str: "diag_code, icd_code, code", index_hint: false, std_item: "STD_DIAG_CODE", meta_desc: "ICD或备案编码" }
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
      { name: "code", label: "目录/字典编码", data_type: "varchar", required: true, aliases: ["code", "bm", "item_code"], aliases_str: "code, bm, item_code", index_hint: true, std_item: "STD_HIS_CODE", meta_desc: "字典唯一编码" },
      { name: "name", label: "目录/字典名称", data_type: "varchar", required: true, aliases: ["name", "mc", "item_name"], aliases_str: "name, mc, item_name", index_hint: false, std_item: "STD_HIS_NAME", meta_desc: "字典中文名称" },
      { name: "is_active", label: "启用状态", data_type: "varchar", required: false, aliases: ["state", "status", "delete_flag", "is_active"], aliases_str: "state, status, delete_flag, is_active", index_hint: false, std_item: "STD_IS_ACTIVE", meta_desc: "有效状态标识" }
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
      { name: "visit_no", label: "就诊标识", data_type: "varchar", required: true, aliases: ["visit_no", "zyh", "vaa07"], aliases_str: "visit_no, zyh, vaa07", index_hint: true, std_item: "STD_VISIT_NO", meta_desc: "就诊唯一标识" }
    ]
  }
];

function applyPreviewTransform(val: unknown, transform: string): string {
  if (val === null || val === undefined || val === "") return "";
  const s = String(val);
  if (transform === "trim") return s.trim();
  if (transform === "upper") return s.trim().toUpperCase();
  if (transform === "lower") return s.trim().toLowerCase();
  if (transform === "to_decimal") {
    const n = Number(s.trim());
    return Number.isFinite(n) ? n.toFixed(2) : s;
  }
  if (transform === "to_date") {
    const t = s.trim();
    if (/^\d{14}|\d{8}$/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
    return t.length >= 10 ? t.slice(0, 10) : t;
  }
  return s;
}

function channelLabel(ch?: string): string {
  if (ch === "hybrid") return "DB+ESB 双通道";
  if (ch === "esb_push") return "ESB 实时推送";
  return "DB 直连";
}

function parseFilterValueInput(op: string, raw: string): unknown {
  if (op === "IS NULL" || op === "IS NOT NULL") return null;
  if (op === "IN" || op === "NOT IN") {
    return raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => (/^-?\d+$/.test(s) ? Number(s) : s));
  }
  return raw;
}

function formatFilterValueInput(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (Array.isArray(val)) return val.map((x) => String(x)).join(", ");
  return String(val);
}

export const ContractMappingTab: React.FC<ContractMappingTabProps> = ({
  datasources,
  features,
  domains,
  stdItemCatalog = [],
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
  const [migrationModalOpen, setMigrationModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Orthogonal main page filters
  const [scopeFilter, setScopeFilter] = useState<"all" | "external_his" | "platform_local" | "custom">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "unconfigured" | "ok" | "warn">("all");
  const [searchKw, setSearchKw] = useState("");

  // Unified 3-step drawer state
  const [editDraft, setEditDraft] = useState<EditDraft | null>(null);
  const [showFilterJson, setShowFilterJson] = useState(false);
  const [advSourceOpen, setAdvSourceOpen] = useState(false);
  const [fieldMode, setFieldMode] = useState<"basic" | "pro">("basic");
  const [fieldFilter, setFieldFilter] = useState<"all" | "required" | "overridden" | "custom">("all");
  const [expandedFieldNames, setExpandedFieldNames] = useState<Set<string>>(new Set());
  const [quickFieldDraft, setQuickFieldDraft] = useState<QuickFieldDraft | null>(null);
  const [quickFieldErr, setQuickFieldErr] = useState("");
  const [introspectTables, setIntrospectTables] = useState<Array<{ full_name: string; table_type: string }>>([]);
  const [introspectCols, setIntrospectCols] = useState<IntrospectCol[]>([]);

  // Step 3 preview & ESB simulator
  const [previewTab, setPreviewTab] = useState<"projected" | "raw" | "sql">("projected");
  const [previewRes, setPreviewRes] = useState<ContractPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [esbSimOpen, setEsbSimOpen] = useState(false);
  const [esbSimJson, setEsbSimJson] = useState("");
  const [esbSimRes, setEsbSimRes] = useState<EsbIngestResponse | null>(null);

  // Spec designer drawer (new contract / edit contract spec)
  const [specDraft, setSpecDraft] = useState<SpecDraft | null>(null);
  const [specTemplateKey, setSpecTemplateKey] = useState<string>("visit_detail");
  const [specErr, setSpecErr] = useState("");
  const specFieldInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pendingFocusSpecIdxRef = useRef<number | null>(null);

  // Storage status & preview drawer for contract_record contracts
  const [storageDrawerContract, setStorageDrawerContract] = useState<ContractItemResp | null>(null);
  const [storageStatus, setStorageStatus] = useState<ContractStorageStatusResp | null>(null);
  const [storagePreview, setStoragePreview] = useState<ContractStoragePreviewResp | null>(null);
  const [storageVisitFilter, setStorageVisitFilter] = useState("");
  const [storageItemFilter, setStorageItemFilter] = useState("");
  const [storageBusy, setStorageBusy] = useState(false);

  // Shared Grouped StdItem Combobox popover state
  const [comboState, setComboState] = useState<{
    anchorRect: DOMRect | null;
    value: string;
    defaultStd?: string;
    domain: string;
    onSelect: (code: string | null) => void;
  } | null>(null);

  const stdMetaByCode = useMemo(() => {
    const mp = new Map<string, StdItemCatalogEntry>();
    for (const it of stdItemCatalog) {
      if (it.code) mp.set(it.code, it);
    }
    for (const f of features) {
      if (f.feature_code && !mp.has(f.feature_code)) {
        mp.set(f.feature_code, {
          code: f.feature_code,
          name: f.feature_name || f.feature_code,
          group: f.feature_code.startsWith("STD_") ? "std" : "custom",
          domain: "DOM_CUSTOM",
          data_type: f.data_type || "string",
          consumers: f.feature_code.startsWith("STD_") ? "平台标准投影" : "租户扩展规则指标"
        });
      }
    }
    return mp;
  }, [stdItemCatalog, features]);

  const domainNameByCode = useMemo(() => {
    const mp = new Map<string, string>();
    for (const d of domains) mp.set(d.code, d.name);
    return mp;
  }, [domains]);

  const existingContractCodes = useMemo(
    () => new Set(contracts.map((c) => c.contract_code.toLowerCase())),
    [contracts]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (comboState) {
          setComboState(null);
        } else if (migrationModalOpen && !busy) {
          setMigrationModalOpen(false);
        } else if (specDraft && !busy) {
          setSpecDraft(null);
        } else if (editDraft && !busy) {
          setQuickFieldDraft(null);
          setEditDraft(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [comboState, migrationModalOpen, specDraft, editDraft, busy]);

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
    for (const it of checkRes?.items || []) m.set(it.contract_code, it);
    return m;
  }, [checkRes]);

  const pendingMigrationCount = useMemo(() => {
    if (!migPlan?.summary) return 0;
    return BATCH_META.reduce((acc, bm) => acc + (migPlan.summary[bm.key] ?? 0), 0);
  }, [migPlan]);

  const isLocalContract = (c: ContractItemResp) =>
    c.contract_scope === "platform_local" || c.contract_code.startsWith("local_");

  const visibleContracts = useMemo(() => {
    const kw = searchKw.trim().toLowerCase();
    return contracts.filter((c) => {
      if (scopeFilter === "external_his" && isLocalContract(c)) return false;
      if (scopeFilter === "platform_local" && !isLocalContract(c)) return false;
      if (scopeFilter === "custom" && c.is_builtin && c.category !== "custom") return false;

      const chk = checkByCode.get(c.contract_code);
      if (statusFilter === "unconfigured" && c.configured) return false;
      if (statusFilter === "ok" && !(c.configured && (!chk || chk.status === "pass"))) return false;
      if (statusFilter === "warn" && !(chk && (chk.status === "warn" || chk.status === "failed"))) return false;

      if (kw) {
        const hay = `${c.name} ${c.contract_code} ${c.mapping?.source_table || ""} ${c.domain}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [contracts, scopeFilter, statusFilter, searchKw, checkByCode]);

  // --- Preset & Check ---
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
        `契约体检完成：通过 ${res.passed}，全表扫预警 ${res.warned}，失败 ${res.failed}（已配置 ${res.configured}/${res.total}）`,
        res.failed > 0
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "契约体检失败", true);
    } finally {
      setBusy(false);
    }
  };

  const deleteContract = async (code: string) => {
    if (!window.confirm(`确定清空契约 ${code} 的物理表与元数据映射吗？`)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/his-bridge/contracts/${encodeURIComponent(code)}`, { method: "DELETE" });
      onNotify(`已清空契约 ${code} 映射`);
      await loadContracts();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "清空契约失败", true);
    } finally {
      setBusy(false);
    }
  };

  // --- Spec Designer (Create / Edit Contract Metadata & Fields) ---
  const loadContractStorage = async (c: ContractItemResp, visitNo = "", itemCode = "") => {
    setStorageBusy(true);
    try {
      const qs = new URLSearchParams({ limit: "20", offset: "0" });
      if (visitNo.trim()) qs.set("visit_no", visitNo.trim());
      if (itemCode.trim()) qs.set("item_code", itemCode.trim());
      const [st, pv] = await Promise.all([
        apiFetch<ContractStorageStatusResp>(`/api/v1/his-bridge/contracts/${encodeURIComponent(c.contract_code)}/storage`),
        apiFetch<ContractStoragePreviewResp>(`/api/v1/his-bridge/contracts/${encodeURIComponent(c.contract_code)}/storage/preview?${qs.toString()}`)
      ]);
      setStorageStatus(st);
      setStoragePreview(pv);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载契约落库状态失败", true);
    } finally {
      setStorageBusy(false);
    }
  };

  const openStorageDrawer = (c: ContractItemResp) => {
    setStorageDrawerContract(c);
    setStorageStatus(null);
    setStoragePreview(null);
    setStorageVisitFilter("");
    setStorageItemFilter("");
    void loadContractStorage(c);
  };

  const ensureContractStorageAction = async () => {
    if (!storageDrawerContract) return;
    setStorageBusy(true);
    try {
      const info = await apiFetch<{ status?: string; warnings?: string[] }>(
        `/api/v1/his-bridge/contracts/${encodeURIComponent(storageDrawerContract.contract_code)}/storage/ensure`,
        { method: "POST" }
      );
      if (info.warnings && info.warnings.length > 0) {
        onNotify(info.warnings[0], true);
      } else {
        onNotify(`已刷新分区与投影视图 (${info.status || "ok"})`);
      }
      await loadContractStorage(storageDrawerContract, storageVisitFilter, storageItemFilter);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "刷新分区/视图失败", true);
    } finally {
      setStorageBusy(false);
    }
  };

  const clearContractStorageAction = async () => {
    if (!storageDrawerContract) return;
    if (!window.confirm(`确定清空契约「${storageDrawerContract.name}」当前租户的全部落库数据吗？此操作不可恢复。`)) return;
    setStorageBusy(true);
    try {
      const res = await apiFetch<{ cleared_rows: number; mode: string }>(
        `/api/v1/his-bridge/contracts/${encodeURIComponent(storageDrawerContract.contract_code)}/storage/clear`,
        { method: "POST" }
      );
      onNotify(`已清空 ${res.cleared_rows} 条落库数据 (${res.mode})`);
      await loadContractStorage(storageDrawerContract, storageVisitFilter, storageItemFilter);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "清空落库数据失败", true);
    } finally {
      setStorageBusy(false);
    }
  };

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
            storage_mode: tpl.key === "patient_archive" || tpl.key === "dict_sync" ? "core_entity" : "contract_record",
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
      storage_mode: "contract_record",
      fields: tpl.fields.map((f) => ({ ...f, aliases: [...f.aliases] }))
    });
  };

  const openEditSpec = (c: ContractItemResp) => {
    setSpecErr("");
    const inferredStorage: "contract_record" | "none" | "core_entity" =
      c.storage_mode === "contract_record" || c.esb_config?.sink_target === "contract_record"
        ? "contract_record"
        : c.storage_mode === "none" || c.esb_config?.sink_target === "none"
          ? "none"
          : "core_entity";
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
      storage_mode: inferredStorage,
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
    if (!code) errors.push("请输入契约编码");
    else if (!CONTRACT_CODE_REGEX.test(code)) errors.push("契约编码需以字母开头，仅含字母/数字/下划线（2~48位）");
    else if (specDraft.isNew && existingContractCodes.has(code.toLowerCase())) errors.push(`契约编码 ${code} 已存在`);
    if (!specDraft.name.trim()) errors.push("请输入契约名称");
    if (specDraft.fields.length === 0) errors.push("至少需要定义 1 个契约字段");
    const seen = new Set<string>();
    const dupNames = new Set<string>();
    const badNames = new Set<string>();
    for (const f of specDraft.fields) {
      const fn = f.name.trim();
      if (!fn || !FIELD_NAME_REGEX.test(fn)) badNames.add(fn || "__EMPTY__");
      else if (seen.has(fn)) dupNames.add(fn);
      else seen.add(fn);
    }
    if (badNames.size > 0) errors.push("存在空字段或非法字段标识（仅允许字母/数字/下划线）");
    if (dupNames.size > 0) errors.push(`存在重复字段标识：${Array.from(dupNames).join(", ")}`);
    return { errors, dupNames, badNames };
  }, [specDraft, existingContractCodes]);

  const saveSpecDraft = async (bindAfterCreate = false) => {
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
        storage_mode: specDraft.isBuiltin ? undefined : specDraft.storage_mode,
        index_keys: specDraft.fields.filter((f) => f.index_hint && f.name.trim()).map((f) => f.name.trim()),
        fields: specDraft.fields
          .filter((f) => f.name.trim())
          .map((f) => ({
            name: f.name.trim(),
            label: f.label.trim() || f.name.trim(),
            data_type: f.data_type,
            required: Boolean(f.required),
            aliases: f.aliases_str.split(",").map((s) => s.trim()).filter(Boolean),
            index_hint: Boolean(f.index_hint),
            std_item: (f.std_item || "").trim(),
            meta_desc: (f.meta_desc || f.label || f.name).trim(),
            pii_sensitive: Boolean(f.pii_sensitive)
          }))
      };
      let savedItem: ContractItemResp | null = null;
      if (specDraft.isNew) {
        savedItem = await apiFetch<ContractItemResp>("/api/v1/his-bridge/contracts/specs", { method: "POST", body: JSON.stringify(payload) });
        onNotify(`已新增基础契约 ${payload.name} (${payload.contract_code})`);
      } else {
        savedItem = await apiFetch<ContractItemResp>(`/api/v1/his-bridge/contracts/specs/${encodeURIComponent(payload.contract_code)}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        onNotify(`基础契约 ${payload.name} 定义与字段已更新`);
      }
      setSpecDraft(null);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
      if (bindAfterCreate && savedItem) {
        void openEdit(savedItem, 1);
      }
    } catch (e) {
      const errText = e instanceof Error ? e.message : "保存契约定义失败";
      setSpecErr(errText);
      onNotify(errText, true);
    } finally {
      setBusy(false);
    }
  };

  const resetOrDeleteSpec = async (c: SpecDraft) => {
    const code = c.contract_code;
    const tip = c.isBuiltin
      ? `确定将内置契约 ${code} 恢复为系统默认字段定义吗？`
      : `确定永久删除自定义契约 ${code} 及其映射配置吗？`;
    if (!window.confirm(tip)) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/his-bridge/contracts/specs/${encodeURIComponent(code)}`, { method: "DELETE" });
      onNotify(c.isBuiltin ? `契约 ${code} 已恢复默认定义` : `已删除自定义契约 ${code}`);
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

  // --- Unified 3-Step Drawer ---
  const buildDefaultEsbConfig = (c: ContractItemResp): EsbChannelConfig => {
    const raw = c.esb_config || c.mapping?.esb_config || c.default_esb_config;
    if (raw) {
      return {
        ...raw,
        idempotency_keys: [...(raw.idempotency_keys || [])],
        field_paths: { ...(raw.field_paths || {}) }
      };
    }
    const isLocal = isLocalContract(c);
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
      { event_id: `EVT_${c.contract_code.toUpperCase()}_001`, event_action: "UPSERT", events: [ev] },
      null,
      2
    );
  };

  const openEdit = async (c: ContractItemResp, initialStep: 1 | 2 | 3 = 1) => {
    const defaultDs = c.ds_code || presetDsCode || datasources[0]?.ds_code || "";
    const mp = c.mapping;
    const defaultKeyTypes: Record<string, string> = {};
    for (const k of c.index_keys) {
      const f = c.fields.find((x) => x.name === k);
      defaultKeyTypes[k] = mp?.key_types?.[k] || f?.data_type || "varchar";
    }
    const metaOverrides: Record<string, ContractMetadataMappingRule & { explicitlyCleared?: boolean }> = {};
    for (const m of c.metadata_mappings || mp?.metadata_mappings || []) {
      if (m.field_name) {
        metaOverrides[m.field_name] = { ...m, explicitlyCleared: !m.std_item };
      }
    }
    const baseFilters: ContractBaseFilterRule[] = Array.isArray(mp?.base_filters)
      ? mp!.base_filters!.map((b) => ({ ...b }))
      : [];
    const esbCfg = buildDefaultEsbConfig(c);
    const syncPurpose = mp?.sync_purpose || c.sync_purpose || "business";
    const joins = mp?.joins ? mp.joins.map((j) => ({ ...j })) : [];

    setEsbSimJson(buildSampleEsbEventJson(c, esbCfg));
    setEsbSimRes(null);
    setEsbSimOpen(false);
    setQuickFieldDraft(null);
    setQuickFieldErr("");
    setShowFilterJson(false);
    setAdvSourceOpen(syncPurpose === "catalog" || joins.length > 0 || c.category === "org_sync");
    setFieldMode("basic");
    setFieldFilter("all");
    setExpandedFieldNames(new Set());
    setPreviewTab("projected");
    setPreviewRes(null);
    setComboState(null);

    const draft: EditDraft = {
      contract: c,
      step: initialStep,
      ds_code: defaultDs,
      source_table: mp?.source_table || "",
      table_alias: mp?.table_alias || "",
      joins,
      columns: mp?.columns ? { ...mp.columns } : {},
      base_filters: baseFilters,
      base_filters_json: JSON.stringify(baseFilters, null, 2),
      key_types: defaultKeyTypes,
      metadata_overrides: metaOverrides,
      esb_config: esbCfg,
      sync_purpose: syncPurpose,
      covered_catalog_types:
        mp?.covered_catalog_types && mp.covered_catalog_types.length > 0
          ? [...mp.covered_catalog_types]
          : c.covered_catalog_types && c.covered_catalog_types.length > 0
            ? [...c.covered_catalog_types]
            : ["drug", "charge", "material"],
      is_enabled: mp?.is_enabled ?? true
    };
    setEditDraft(draft);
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
    if (initialStep === 3 && c.configured) {
      void runDraftPreview(draft);
    }
  };

  const getFieldMetaState = (
    fld: ContractFieldSpec,
    overrides: EditDraft["metadata_overrides"]
  ) => {
    const ov = overrides[fld.name];
    const defaultStd = (fld.std_item || "").trim();
    const hasExplicitOverride = Boolean(
      ov &&
        ((ov.std_item || "").trim() !== defaultStd ||
          ov.explicitlyCleared === true)
    );
    const effectiveStd = ov ? (ov.std_item || "").trim() : defaultStd;
    const transform = ov?.transform || "none";
    const outputAlias = ov?.output_alias || "";
    const desc = ov?.desc ?? (fld.meta_desc || fld.label);
    return {
      ov,
      defaultStd,
      hasExplicitOverride,
      effectiveStd,
      transform,
      outputAlias,
      desc
    };
  };

  const patchFieldMeta = (
    fieldName: string,
    defaultStd: string,
    defaultDesc: string,
    patch: Partial<ContractMetadataMappingRule> & { explicitlyCleared?: boolean }
  ) => {
    setEditDraft((prev) => {
      if (!prev) return null;
      const existing = prev.metadata_overrides[fieldName] || {
        field_name: fieldName,
        std_item: defaultStd,
        output_alias: "",
        transform: "none",
        desc: defaultDesc
      };
      const nextRule = { ...existing, field_name: fieldName, ...patch };
      const nextOverrides = { ...prev.metadata_overrides };
      const isDefaultStd = (nextRule.std_item || "").trim() === defaultStd && !nextRule.explicitlyCleared;
      const hasAlias = Boolean((nextRule.output_alias || "").trim());
      const hasXform = Boolean(nextRule.transform && nextRule.transform !== "none");
      if (isDefaultStd && !hasAlias && !hasXform) {
        delete nextOverrides[fieldName];
      } else {
        nextOverrides[fieldName] = nextRule;
      }
      return { ...prev, metadata_overrides: nextOverrides };
    });
  };

  const restoreFieldMetaDefault = (fieldName: string, defaultStd: string, defaultDesc: string) => {
    patchFieldMeta(fieldName, defaultStd, defaultDesc, {
      std_item: defaultStd,
      explicitlyCleared: false
    });
  };

  const buildEffectiveMetadataPayload = (d: EditDraft): ContractMetadataMappingRule[] => {
    const validFieldNames = new Set(d.contract.fields.map((f) => f.name));
    return Object.values(d.metadata_overrides)
      .filter((m) => {
        if (!m.field_name || !validFieldNames.has(m.field_name)) return false;
        return Boolean((m.std_item || "").trim() || (m.output_alias || "").trim() || (m.transform && m.transform !== "none"));
      })
      .map((m) => ({
        field_name: m.field_name,
        std_item: (m.std_item || "").trim(),
        output_alias: (m.output_alias || "").trim(),
        transform: m.transform || "none",
        desc: m.desc || ""
      }));
  };

  const autoMatchDraftColumns = async () => {
    if (!editDraft || !editDraft.ds_code || !editDraft.source_table.trim()) {
      onNotify("请先在 Step 1 选择数据源并填写源表名", true);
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
      onNotify(`探测到 ${(res.columns || []).length} 个物理列，自动匹配 ${Object.keys(res.matched_columns || {}).length} 项（新填充 ${hitCount} 项）`);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "表结构探测与匹配失败", true);
    }
  };

  const runDraftPreview = async (draftArg?: EditDraft) => {
    const d = draftArg || editDraft;
    if (!d) return;
    setPreviewLoading(true);
    try {
      const res = await apiFetch<ContractPreviewResponse>(
        `/api/v1/his-bridge/contracts/${encodeURIComponent(d.contract.contract_code)}/preview`,
        {
          method: "POST",
          body: JSON.stringify({
            ds_code: d.ds_code,
            source_table: d.source_table.trim(),
            table_alias: d.table_alias.trim(),
            joins: d.joins.filter((j) => j.table.trim() && j.alias.trim()),
            columns: d.columns,
            base_filters: d.base_filters.filter((b) => b.column.trim()),
            key_types: d.key_types,
            metadata_mappings: buildEffectiveMetadataPayload(d),
            include_default_std_items: true,
            sample_visit_no: sampleVisitNo.trim() || null,
            limit_rows: 5,
            check_explain: true
          })
        }
      );
      setPreviewRes(res);
      if (res.error) {
        onNotify(`试查提示：${res.error}`, true);
      } else {
        onNotify(`试查成功：返回 ${res.row_count} 笔数据（${res.latency_ms}ms）`);
      }
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "试查预览失败", true);
    } finally {
      setPreviewLoading(false);
    }
  };

  const saveEditDraft = async () => {
    if (!editDraft) return;
    let filtersToSave = editDraft.base_filters.filter((b) => b.column.trim());
    if (showFilterJson) {
      try {
        const raw = JSON.parse(editDraft.base_filters_json || "[]");
        if (!Array.isArray(raw)) throw new Error("base_filters 必须为 JSON 数组");
        filtersToSave = raw as ContractBaseFilterRule[];
      } catch (e) {
        onNotify(e instanceof Error ? e.message : "基础过滤 JSON 格式错误", true);
        return;
      }
    }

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
          base_filters: filtersToSave,
          key_types: editDraft.key_types,
          metadata_mappings: buildEffectiveMetadataPayload(editDraft),
          esb_config: editDraft.esb_config,
          sync_purpose: editDraft.sync_purpose,
          covered_catalog_types: editDraft.sync_purpose === "catalog" ? editDraft.covered_catalog_types : undefined,
          is_enabled: editDraft.is_enabled
        })
      });
      onNotify(`契约 ${editDraft.contract.name} 配置已保存`);
      setQuickFieldDraft(null);
      setComboState(null);
      setEditDraft(null);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存契约配置失败", true);
    } finally {
      setBusy(false);
    }
  };

  // --- Quick Add / Remove Custom Field ---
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
            aliases: quickFieldDraft.aliases_str.split(",").map((s) => s.trim()).filter(Boolean),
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
      const nextOverrides = { ...editDraft.metadata_overrides };
      if (stdItem || outAlias || xform !== "none") {
        nextOverrides[fname] = {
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
        columns: physCol ? { ...editDraft.columns, [fname]: physCol } : { ...editDraft.columns },
        key_types: quickFieldDraft.index_hint ? { ...editDraft.key_types, [fname]: quickFieldDraft.data_type } : { ...editDraft.key_types },
        metadata_overrides: nextOverrides,
        esb_config: nextEsbConfig
      });
      setQuickFieldDraft(null);
      const indTip = updated.registered_indicator
        ? updated.registered_indicator.created
          ? `，并已注册规则指标 ${updated.registered_indicator.code}`
          : `（规则指标 ${updated.registered_indicator.code} 已存在）`
        : "";
      onNotify(`已新增扩展字段 ${flabel} (${fname})${indTip}`);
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
      const nextOverrides = { ...editDraft.metadata_overrides };
      delete nextOverrides[fieldName];
      const nextFieldPaths = { ...(editDraft.esb_config.field_paths || {}) };
      delete nextFieldPaths[fieldName];
      setEditDraft({
        ...editDraft,
        contract: updated,
        columns: nextCols,
        key_types: nextKeyTypes,
        metadata_overrides: nextOverrides,
        esb_config: {
          ...editDraft.esb_config,
          idempotency_keys: (editDraft.esb_config.idempotency_keys || []).filter((k) => k !== fieldName),
          field_paths: nextFieldPaths
        }
      });
      onNotify(`已删除扩展字段 ${fieldLabel} (${fieldName})`);
      await loadContracts();
      if (onDatasetsChanged) await onDatasetsChanged();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除契约字段失败", true);
    } finally {
      setBusy(false);
    }
  };

  // --- ESB Simulator ---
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
          ? `ESB 模拟解析通过：接收 ${res.received_count} 条，校验通过 ${res.accepted_count} 条`
          : `ESB 实库推送完成：接收 ${res.received_count} 条，落库 ${res.accepted_count} 条，去重 ${res.duplicate_count} 条`
      );
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "ESB 模拟推送失败", true);
    } finally {
      setBusy(false);
    }
  };

  // --- Batch Migration ---
  const runBatchMigration = async (batch: string, dryRun: boolean, rollback = false) => {
    setBusy(true);
    try {
      const res = await apiFetch<MigrationExecResponse>("/api/v1/his-bridge/datasets/migrate-batch", {
        method: "POST",
        body: JSON.stringify({ batch, dry_run: dryRun, rollback })
      });
      setLastMigExec(res);
      if (rollback) onNotify(`${dryRun ? "[预演]" : ""}已回滚 ${res.affected_count} 个数据集至宏模板`);
      else onNotify(`${dryRun ? "[预演]" : ""}${batch} 处理 ${res.affected_count} 个数据集，跳过 ${res.skipped_count || 0} 个`);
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

  // Helpers for visual filter builder
  const updateBaseFilters = (next: ContractBaseFilterRule[]) => {
    setEditDraft((prev) =>
      prev ? { ...prev, base_filters: next, base_filters_json: JSON.stringify(next, null, 2) } : null
    );
  };

  const toggleFilterViewMode = () => {
    if (!editDraft) return;
    if (showFilterJson) {
      try {
        const raw = JSON.parse(editDraft.base_filters_json || "[]");
        if (!Array.isArray(raw)) throw new Error("必须为 JSON 数组");
        setEditDraft({ ...editDraft, base_filters: raw as ContractBaseFilterRule[] });
        setShowFilterJson(false);
      } catch (e) {
        onNotify(e instanceof Error ? e.message : "JSON 格式错误，无法切回可视化", true);
      }
    } else {
      setEditDraft({ ...editDraft, base_filters_json: JSON.stringify(editDraft.base_filters, null, 2) });
      setShowFilterJson(true);
    }
  };

  // =========================================================================
  // RENDER
  // =========================================================================
  return (
    <div style={{ display: "grid", gap: 12 }}>
      {/* Top Toolbar */}
      <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Database size={16} style={{ color: "var(--primary)" }} />
              <span>基础契约与标准映射</span>
              <span className="pill pill-blue tabular">
                已就绪 {configuredCount}/{contracts.length}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              3 步统一工作台：数据源与过滤 → 字段与标准项 (<code>std_item</code>) 一体化 → 试跑验收与 EXPLAIN 体检
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={openCreateSpec}>
              <Plus size={13} /> 新增契约
            </button>
            <select
              className="select"
              style={{ width: 155, padding: "5px 8px", fontSize: 12 }}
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
            <button type="button" className="btn btn-sm" disabled={busy || !presetDsCode} onClick={() => void applyZhonglianPreset(false)}>
              <Sparkles size={13} /> 套用中联 PG 预置
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void runContractCheck()}>
              <Activity size={13} /> 全量索引体检
            </button>
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setMigrationModalOpen(true)}>
              <History size={13} /> 历史迁移工具
              <span className={`pill tabular ${pendingMigrationCount > 0 ? "pill-amber" : "pill-green"}`} style={{ fontSize: 10.5, padding: "0 6px" }}>
                {pendingMigrationCount}
              </span>
            </button>
          </div>
        </div>

        {/* Orthogonal Filter Bar */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div className="seg-group">
              {[
                { k: "all", label: `全部 (${contracts.length})` },
                { k: "external_his", label: `外部 HIS (${contracts.filter((c) => !isLocalContract(c)).length})` },
                { k: "platform_local", label: `平台本地 (${contracts.filter((c) => isLocalContract(c)).length})` },
                { k: "custom", label: `自定义 (${contracts.filter((c) => !c.is_builtin || c.category === "custom").length})` }
              ].map((s) => (
                <button
                  key={s.k}
                  type="button"
                  className={`seg-btn ${scopeFilter === s.k ? "active" : ""}`}
                  onClick={() => setScopeFilter(s.k as typeof scopeFilter)}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {[
                { k: "all", label: "全部状态" },
                { k: "unconfigured", label: "待配置" },
                { k: "ok", label: "已就绪" },
                { k: "warn", label: "索引告警" }
              ].map((st) => (
                <button
                  key={st.k}
                  type="button"
                  className={`pill-toggle ${statusFilter === st.k ? "active-blue" : ""}`}
                  onClick={() => setStatusFilter(st.k as typeof statusFilter)}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          <div style={{ position: "relative", width: 250, maxWidth: "100%" }}>
            <Search size={13} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ padding: "5px 8px 5px 28px", fontSize: 12 }}
              placeholder="搜索契约名、编码或表名 (如 vaj2)"
              value={searchKw}
              onChange={(e) => setSearchKw(e.target.value)}
            />
          </div>
        </div>

        {checkRes && (
          <div style={{ display: "flex", gap: 8, fontSize: 11.5, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ color: "var(--text-muted)" }}>最近体检结果：</span>
            <span className="pill pill-green">通过 {checkRes.passed}</span>
            <span className="pill pill-amber">索引告警 {checkRes.warned}</span>
            <span className="pill pill-red">失败 {checkRes.failed}</span>
          </div>
        )}
      </div>

      {/* Streamlined Contract Cards Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))", gap: 12 }}>
        {visibleContracts.map((c) => {
          const chk = checkByCode.get(c.contract_code);
          const healthBadge =
            chk?.status === "pass"
              ? { cls: "pill-green", text: `索引 OK · ${chk.latency_ms}ms` }
              : chk?.status === "warn"
                ? { cls: "pill-amber", text: `Seq Scan: ${chk.seq_scan_tables.join(",")}` }
                : chk?.status === "failed"
                  ? { cls: "pill-red", text: "探针失败" }
                  : c.configured
                    ? { cls: "pill-green", text: isLocalContract(c) ? "本库直读" : c.ingest_channel === "esb_push" ? "ESB 就绪" : "已就绪" }
                    : { cls: "pill-gray", text: "待配置" };

          const channelCls =
            isLocalContract(c)
              ? "pill-amber"
              : c.ingest_channel === "hybrid"
                ? "pill-blue"
                : c.ingest_channel === "esb_push"
                  ? "pill-purple"
                  : "pill-gray";

          const mappedCount = Object.values(c.mapping?.columns || {}).filter((v) => String(v || "").trim()).length;
          const totalFields = c.fields.length;
          const pct = totalFields > 0 ? Math.round((mappedCount / totalFields) * 100) : 0;
          const stdCount = c.fields.filter((f) => {
            const ov = (c.metadata_mappings || []).find((m) => m.field_name === f.name);
            return ov ? Boolean((ov.std_item || "").trim()) : Boolean((f.std_item || "").trim());
          }).length;

          return (
            <div key={c.contract_code} className="card" style={{ padding: 14, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 10 }}>
              <div style={{ display: "grid", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span>{c.name}</span>
                      {!c.is_builtin && <span className="pill pill-purple" style={{ fontSize: 10 }}>自定义</span>}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                      <code>{c.contract_code}</code> · {domainNameByCode.get(c.domain) || c.domain}
                    </div>
                  </div>
                  <span className={`pill ${healthBadge.cls}`} style={{ fontSize: 11, flexShrink: 0 }}>
                    {healthBadge.text}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 11.5, color: "var(--text-muted)", flexWrap: "wrap" }}>
                  <span className={`pill ${channelCls}`} style={{ fontSize: 10.5 }}>
                    {isLocalContract(c) ? "本地过渡" : channelLabel(c.ingest_channel)}
                  </span>
                  {(c.esb_config?.sink_target === "contract_record" || c.storage_mode === "contract_record") && (
                    <span className="pill pill-blue" style={{ fontSize: 10.5 }} title={c.partition_name || "独立 LIST 分区表"}>
                      独立分区{c.view_name ? ` · ${c.view_name}` : ""}
                    </span>
                  )}
                  <span>
                    源表：<strong style={{ color: "var(--text-main)" }}>{c.mapping?.source_table || "未绑定"}</strong>
                    {c.mapping?.joins && c.mapping.joins.length > 0 ? ` (+${c.mapping.joins.length} 关联)` : ""}
                  </span>
                </div>

                <div style={{ fontSize: 12, color: "var(--text-sub)", minHeight: 32, lineHeight: 1.45 }}>{c.description}</div>

                <div style={{ background: "#f8fafc", border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", display: "grid", gap: 5 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
                    <span className="tabular">
                      必填 <strong>{c.required_covered}/{c.required_total}</strong> · 已映射 <strong>{mappedCount}/{totalFields}</strong>
                    </span>
                    <span style={{ color: "var(--text-muted)" }} className="tabular">
                      标准项 {stdCount}
                    </span>
                  </div>
                  <div className="cm-progress-bg">
                    <div
                      className="cm-progress-fill"
                      style={{
                        width: `${pct}%`,
                        background: pct === 100 ? "#059669" : pct > 0 ? "#2563eb" : "#94a3b8"
                      }}
                    />
                  </div>
                </div>

                {chk?.error && (
                  <div style={{ fontSize: 11.5, color: "var(--danger)", display: "flex", alignItems: "center", gap: 4 }}>
                    <AlertTriangle size={12} /> <span>{chk.error}</span>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, paddingTop: 8, borderTop: "1px solid var(--border)" }}>
                <span style={{ fontSize: 11, color: "var(--text-muted)" }}>{c.ds_code || "未绑定数据源"}</span>
                <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
                  <button type="button" className="btn btn-sm" title="编辑契约基础定义与字段" onClick={() => openEditSpec(c)}>
                    <Edit3 size={11} />
                  </button>
                  {(c.esb_config?.sink_target === "contract_record" || c.storage_mode === "contract_record") && (
                    <button type="button" className="btn btn-sm" title="查看独立分区状态与已落库数据" onClick={() => openStorageDrawer(c)}>
                      落库数据
                    </button>
                  )}
                  {c.configured && (
                    <>
                      <button type="button" className="btn btn-sm" title="试跑与索引验收" onClick={() => void openEdit(c, 3)}>
                        验收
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
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => void openEdit(c, 1)}>
                    配置契约
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {visibleContracts.length === 0 && (
        <div className="card" style={{ padding: 36, textAlign: "center", fontSize: 12.5, color: "var(--text-muted)" }}>
          没有符合当前筛选条件的契约，请调整筛选条件或搜索关键词。
        </div>
      )}

      {/* ================================================================= */}
      {/* Legacy Migration Modal                                            */}
      {/* ================================================================= */}
      {migrationModalOpen && (
        <div className="cm-modal-backdrop" onClick={() => !busy && setMigrationModalOpen(false)}>
          <div className="cm-modal" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: "14px 18px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>历史迁移工具 · 数据集分批契约化升级向导</h3>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  升级前自动备份原宏 SQL 模板，支持随时无损回滚；已迁移 {migPlan?.summary.already_migrated ?? 0} · 平台本库{" "}
                  {migPlan?.summary.platform_local ?? 0} · 归档停用 {migPlan?.summary.archived ?? 0}
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setMigrationModalOpen(false)}>
                <X size={13} /> 关闭
              </button>
            </div>

            <div style={{ padding: 16, overflowY: "auto", display: "grid", gap: 10 }}>
              {BATCH_META.map((bm) => {
                const cnt = migPlan?.summary[bm.key] ?? 0;
                return (
                  <div
                    key={bm.key}
                    style={{
                      border: "1px solid var(--border)",
                      borderRadius: 10,
                      padding: 12,
                      background: "#f8fafc",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      flexWrap: "wrap",
                      gap: 10
                    }}
                  >
                    <div style={{ minWidth: 220, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 13 }}>{bm.label}</strong>
                        <span className={`pill tabular ${cnt > 0 ? "pill-amber" : "pill-green"}`}>
                          {cnt > 0 ? `${cnt} 条待迁` : "已完成"}
                        </span>
                      </div>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 3 }}>{bm.desc}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" className="btn btn-sm" disabled={busy || cnt === 0} onClick={() => void runBatchMigration(bm.key, true)}>
                        预演
                      </button>
                      <button type="button" className="btn btn-sm btn-primary" disabled={busy || cnt === 0} onClick={() => void runBatchMigration(bm.key, false)}>
                        <Check size={12} /> 执行迁移
                      </button>
                    </div>
                  </div>
                );
              })}

              {lastMigExec && (
                <div style={{ fontSize: 12, background: "#eff6ff", border: "1px solid #bfdbfe", padding: 10, borderRadius: 8, display: "grid", gap: 4 }}>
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

            <div style={{ padding: "11px 18px", borderTop: "1px solid var(--border)", background: "#f8fafc", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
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
        </div>
      )}

      {/* ================================================================= */}
      {/* Spec Designer Drawer (Create New Contract / Edit Spec Metadata)   */}
      {/* ================================================================= */}
      {specDraft && (
        <div className="hub-drawer-backdrop" onClick={() => !busy && setSpecDraft(null)}>
          <div className="hub-drawer wide" onClick={(e) => e.stopPropagation()}>
            <div className="hub-drawer-header">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Database size={16} style={{ color: "var(--primary)" }} />
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
                    {specDraft.isNew ? "新增基础契约定义" : `编辑契约定义 · ${specDraft.name || specDraft.contract_code}`}
                  </h3>
                  <span className={`pill ${specDraft.isNew ? "pill-blue" : specDraft.isBuiltin ? "pill-purple" : "pill-green"}`}>
                    {specDraft.isNew ? "新建契约" : specDraft.isBuiltin ? (specDraft.isOverridden ? "内置·已定制" : "内置基线") : "自定义契约"}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  定义契约编码、业务域与字段结构，保存后即可在 3 步工作台中绑定物理表与试跑验收。
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setSpecDraft(null)}>
                <X size={14} /> 关闭
              </button>
            </div>

            <div className="hub-drawer-body">
              {specErr && (
                <div className="card" style={{ padding: "8px 12px", background: "var(--danger-soft)", borderColor: "#fecaca", color: "var(--danger)", fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                  <AlertTriangle size={14} /> <span>{specErr}</span>
                </div>
              )}

              {specDraft.isNew && (
                <div className="card" style={{ padding: 12, display: "grid", gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>1. 选择契约起始模板</strong>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
                    {SPEC_STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.key}
                        type="button"
                        className={`contract-template-card ${specTemplateKey === tpl.key ? "active" : ""}`}
                        onClick={() => applySpecTemplate(tpl.key)}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700 }}>{tpl.title}</div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3 }}>{tpl.subtitle}</div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
                <strong style={{ fontSize: 13 }}>{specDraft.isNew ? "2. 基础契约属性" : "1. 基础契约属性"}</strong>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>契约编码 *</label>
                    <input
                      className="input"
                      disabled={!specDraft.isNew}
                      style={{ fontFamily: "monospace" }}
                      value={specDraft.contract_code}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSpecDraft((prev) =>
                          prev
                            ? {
                                ...prev,
                                contract_code: val,
                                logical_group: prev.isNew && !prev.logicalGroupDirty ? (val.trim() ? `v_his_${val.trim()}` : "") : prev.logical_group
                              }
                            : null
                        );
                      }}
                      placeholder="如 pathology_report"
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>契约名称 *</label>
                    <input className="input" value={specDraft.name} onChange={(e) => setSpecDraft({ ...specDraft, name: e.target.value })} placeholder="如 病理检查报告契约" />
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>归属业务域</label>
                    <select className="select" value={specDraft.domain} onChange={(e) => setSpecDraft({ ...specDraft, domain: e.target.value })}>
                      {domains.length > 0 ? domains.map((d) => <option key={d.code} value={d.code}>{d.name} ({d.code})</option>) : <option value="DOM_CUSTOM">DOM_CUSTOM</option>}
                    </select>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1.5fr", gap: 10 }}>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>契约分类</label>
                    <div className="seg-group" style={{ marginTop: 4 }}>
                      {[
                        { value: "clinical", label: "临床核心" },
                        { value: "org_sync", label: "组织同步" },
                        { value: "custom", label: "自定义扩展" }
                      ].map((opt) => (
                        <button key={opt.value} type="button" className={`seg-btn ${specDraft.category === opt.value ? "active" : ""}`} onClick={() => setSpecDraft({ ...specDraft, category: opt.value })}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>契约用途说明</label>
                    <input className="input" value={specDraft.description} onChange={(e) => setSpecDraft({ ...specDraft, description: e.target.value })} placeholder="说明粒度、用途与索引要求" />
                  </div>
                </div>
                {!specDraft.isBuiltin && (
                  <div>
                    <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>数据落地方式</label>
                    <div className="seg-group" style={{ marginTop: 4 }}>
                      {(
                        [
                          { value: "contract_record", label: "独立分区落地（推荐）" },
                          { value: "none", label: "仅直连 HIS（不落库）" },
                          { value: "core_entity", label: "挂靠核心主表" }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          className={`seg-btn ${specDraft.storage_mode === opt.value ? "active" : ""}`}
                          onClick={() => setSpecDraft({ ...specDraft, storage_mode: opt.value })}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                      {specDraft.storage_mode === "contract_record"
                        ? "自动在 contract_record 创建专属 LIST 分区与只读视图 v_contract_xxx（4 轴原生索引，支持 index_hint 表达式索引，零动态建表风险）。"
                        : specDraft.storage_mode === "none"
                          ? "仅在实时查数/规则计算时透传直连外部 HIS，不落平台库。"
                          : "按业务域归入 encounter / charge_item / emr_document / item_mapping 等现有核心实体表。"}
                    </div>
                  </div>
                )}
              </div>

              <div className="card" style={{ padding: 14, display: "grid", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{specDraft.isNew ? "3. 字段结构定义" : "2. 字段结构定义"} ({specDraft.fields.length})</strong>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      pendingFocusSpecIdxRef.current = specDraft.fields.length;
                      setSpecDraft({
                        ...specDraft,
                        fields: [
                          ...specDraft.fields,
                          { name: "", label: "", data_type: "varchar", required: false, aliases: [], aliases_str: "", index_hint: false, std_item: "", meta_desc: "", is_builtin_field: false }
                        ]
                      });
                    }}
                  >
                    <Plus size={12} /> 新增字段
                  </button>
                </div>

                <div style={{ display: "grid", gap: 8 }}>
                  {specDraft.fields.map((fld, idx) => {
                    const cleanName = fld.name.trim();
                    const hasNameError = specValidation.badNames.has(cleanName || "__EMPTY__") || specValidation.dupNames.has(cleanName);
                    const stdMeta = fld.std_item ? stdMetaByCode.get(fld.std_item.trim()) : undefined;
                    return (
                      <div key={idx} className={`contract-field-card ${hasNameError ? "has-error" : ""}`}>
                        <div style={{ display: "grid", gridTemplateColumns: "26px 1.1fr 1.1fr 115px auto auto", gap: 8, alignItems: "center" }}>
                          <span className="pill pill-gray tabular" style={{ justifyContent: "center", fontSize: 11, padding: "2px 0" }}>{idx + 1}</span>
                          <input
                            ref={(el) => { specFieldInputRefs.current[idx] = el; }}
                            className="input"
                            disabled={specDraft.isBuiltin && fld.is_builtin_field !== false}
                            style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }}
                            value={fld.name}
                            onChange={(e) => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, name: e.target.value };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}
                            placeholder="字段标识 *"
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
                            placeholder="中文名称 *"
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
                            <option value="varchar">varchar</option>
                            <option value="int8">int8</option>
                            <option value="int4">int4</option>
                            <option value="numeric">numeric</option>
                            <option value="timestamp">timestamp</option>
                            <option value="date">date</option>
                            <option value="boolean">boolean</option>
                          </select>
                          <div style={{ display: "flex", gap: 5 }}>
                            <button type="button" className={`pill-toggle ${fld.required ? "active-blue" : ""}`} onClick={() => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, required: !fld.required };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}>必填</button>
                            <button type="button" className={`pill-toggle ${fld.index_hint ? "active-amber" : ""}`} onClick={() => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, index_hint: !fld.index_hint };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}>索引</button>
                            <button type="button" className={`pill-toggle ${fld.pii_sensitive ? "active-amber" : ""}`} onClick={() => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, pii_sensitive: !fld.pii_sensitive };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}>PII</button>
                          </div>
                          <div style={{ display: "flex", gap: 3 }}>
                            <button type="button" className="btn btn-sm" disabled={idx === 0} onClick={() => moveSpecField(idx, -1)}><ArrowUp size={11} /></button>
                            <button type="button" className="btn btn-sm" disabled={idx === specDraft.fields.length - 1} onClick={() => moveSpecField(idx, 1)}><ArrowDown size={11} /></button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={specDraft.isBuiltin && fld.is_builtin_field !== false}
                              style={{ color: specDraft.isBuiltin && fld.is_builtin_field !== false ? "var(--text-muted)" : "var(--danger)" }}
                              onClick={() => setSpecDraft({ ...specDraft, fields: specDraft.fields.filter((_, i) => i !== idx) })}
                            >
                              <Trash2 size={11} />
                            </button>
                          </div>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1.2fr", gap: 8, paddingLeft: 34, alignItems: "center" }}>
                          <div>
                            <button
                              type="button"
                              className="cm-std-trigger"
                              onClick={(e) => {
                                const rect = e.currentTarget.getBoundingClientRect();
                                setComboState({
                                  anchorRect: rect,
                                  value: fld.std_item || "",
                                  domain: specDraft.domain,
                                  onSelect: (code) => {
                                    const next = [...specDraft.fields];
                                    next[idx] = { ...fld, std_item: code || "" };
                                    setSpecDraft({ ...specDraft, fields: next });
                                  }
                                });
                              }}
                            >
                              {fld.std_item ? (
                                <span className="pill pill-green" style={{ fontSize: 11 }}>
                                  默认标准项 · {fld.std_item} {stdMeta ? `(${stdMeta.name})` : ""}
                                </span>
                              ) : (
                                <span className="pill pill-gray" style={{ fontSize: 11 }}>未指定标准项（可选）</span>
                              )}
                              <ChevronDown size={12} style={{ color: "var(--text-muted)" }} />
                            </button>
                          </div>
                          <input
                            className="input"
                            style={{ padding: "4px 8px", fontSize: 12 }}
                            value={fld.aliases_str}
                            onChange={(e) => {
                              const next = [...specDraft.fields];
                              next[idx] = { ...fld, aliases_str: e.target.value };
                              setSpecDraft({ ...specDraft, fields: next });
                            }}
                            placeholder="自动匹配别名（逗号分隔，如 vaa07, zyh）"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="hub-drawer-footer">
              <div>
                {!specDraft.isNew && (specDraft.isOverridden || !specDraft.isBuiltin) && (
                  <button type="button" className="btn btn-sm" style={{ color: "var(--danger)" }} disabled={busy} onClick={() => void resetOrDeleteSpec(specDraft)}>
                    <RotateCcw size={12} /> {specDraft.isBuiltin ? "恢复内置默认定义" : "删除此自定义契约"}
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setSpecDraft(null)}>取消</button>
                <button type="button" className="btn btn-sm" disabled={busy || specValidation.errors.length > 0} onClick={() => void saveSpecDraft(false)}>
                  <Save size={13} /> {specDraft.isNew ? "仅保存定义" : "保存契约定义"}
                </button>
                {specDraft.isNew && (
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy || specValidation.errors.length > 0} onClick={() => void saveSpecDraft(true)}>
                    保存并绑定物理表 <ArrowRight size={13} />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* Unified 3-Step Contract Workbench Drawer                          */}
      {/* ================================================================= */}
      {editDraft && (
        <div
          className="hub-drawer-backdrop"
          onClick={() => {
            if (!busy) {
              setComboState(null);
              setQuickFieldDraft(null);
              setEditDraft(null);
            }
          }}
        >
          <div className="hub-drawer wide" onClick={(e) => e.stopPropagation()}>
            {/* Header */}
            <div className="hub-drawer-header">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
                    配置契约：{editDraft.contract.name}
                  </h3>
                  <code className="pill pill-gray" style={{ fontSize: 11 }}>{editDraft.contract.contract_code}</code>
                  <span className="pill pill-blue" style={{ fontSize: 11 }}>
                    {domainNameByCode.get(editDraft.contract.domain) || editDraft.contract.domain}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>{editDraft.contract.description}</div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn btn-sm" onClick={() => openEditSpec(editDraft.contract)}>
                  <Edit3 size={12} /> 编辑基础定义
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setComboState(null);
                    setQuickFieldDraft(null);
                    setEditDraft(null);
                  }}
                >
                  <X size={14} /> 关闭
                </button>
              </div>
            </div>

            {/* 3-Step Clickable Stepper */}
            <div className="cm-stepper-bar">
              {[
                { num: 1 as const, title: "数据源与过滤", sub: "数据从哪来、怎么筛？" },
                { num: 2 as const, title: "字段与标准项映射", sub: "物理列 → std_item 一体化" },
                { num: 3 as const, title: "试跑与验收", sub: "实数据对比 & EXPLAIN" }
              ].map((s, idx) => {
                const active = editDraft.step === s.num;
                const done = editDraft.step > s.num;
                return (
                  <React.Fragment key={s.num}>
                    <button
                      type="button"
                      className={`cm-step-btn ${active ? "active" : done ? "done" : ""}`}
                      onClick={() => {
                        setComboState(null);
                        setEditDraft({ ...editDraft, step: s.num });
                        if (s.num === 3 && !previewRes && editDraft.source_table.trim()) {
                          void runDraftPreview(editDraft);
                        }
                      }}
                    >
                      <span className="cm-step-num">{done ? <Check size={12} /> : s.num}</span>
                      <span>
                        <span style={{ display: "block", fontSize: 12.5, fontWeight: 700, lineHeight: 1.2 }}>{s.title}</span>
                        <span style={{ display: "block", fontSize: 11, opacity: 0.82, lineHeight: 1.2 }}>{s.sub}</span>
                      </span>
                    </button>
                    {idx < 2 && <span style={{ color: "var(--text-muted)", fontSize: 12 }}>→</span>}
                  </React.Fragment>
                );
              })}
            </div>

            {/* Drawer Body */}
            <div className="hub-drawer-body">
              {/* ---------------- STEP 1: DATA SOURCE & FILTERS ---------------- */}
              {editDraft.step === 1 && (() => {
                const showDb = editDraft.esb_config.ingest_channel !== "esb_push";
                const showEsb = editDraft.esb_config.ingest_channel !== "db_pull";
                const esbAllowed = editDraft.esb_config.esb_ready !== false && !isLocalContract(editDraft.contract);

                return (
                  <div style={{ display: "grid", gap: 14 }}>
                    {/* 3-card Ingest Channel */}
                    <div style={{ display: "grid", gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>1. 选择接入通道模式</strong>
                      <div className="cm-channel-grid">
                        {[
                          { value: "db_pull", title: "DB 直连拉取", desc: "由引擎按索引键直接查询 HIS 只读库" },
                          { value: "esb_push", title: "ESB 实时推送", desc: "由医院 ESB 主动推送 JSON/HL7 事件至本平台" },
                          { value: "hybrid", title: "双通道（ESB + DB 兜底）", desc: "平时实时推送入库，缺漏时自动直连补查" }
                        ].map((ch) => {
                          const active = editDraft.esb_config.ingest_channel === ch.value;
                          const disabled = !esbAllowed && ch.value !== "db_pull";
                          return (
                            <button
                              key={ch.value}
                              type="button"
                              disabled={disabled}
                              className={`cm-channel-card ${active ? "active" : ""}`}
                              onClick={() =>
                                setEditDraft({
                                  ...editDraft,
                                  esb_config: { ...editDraft.esb_config, ingest_channel: ch.value }
                                })
                              }
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                                <strong style={{ fontSize: 12.5 }}>{ch.title}</strong>
                                {active && <span className="pill pill-blue" style={{ fontSize: 10 }}>已选</span>}
                              </div>
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>{ch.desc}</div>
                            </button>
                          );
                        })}
                      </div>
                      {!esbAllowed && (
                        <div style={{ fontSize: 11.5, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", padding: "6px 10px", borderRadius: 7 }}>
                          当前契约属于平台本地数据（<code>local_*</code>），由 VigilAgent 本库（<code>LOCAL_VIGIL</code>）直接读取，不开放外部 ESB 推送。
                        </div>
                      )}
                    </div>

                    {/* DB Source Panel */}
                    {showDb && (
                      <div style={{ background: "#f8fafc", border: "1px solid var(--border)", borderRadius: 10, padding: 14, display: "grid", gap: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <strong style={{ fontSize: 13 }}>2. DB 数据源与主表</strong>
                          <button type="button" className="btn btn-sm" onClick={() => void autoMatchDraftColumns()}>
                            <Wand2 size={12} /> 探测表结构并自动匹配
                          </button>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1.6fr", gap: 10 }}>
                          <div>
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>目标数据源</label>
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
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)", display: "block", marginBottom: 4 }}>物理主表名</label>
                            <input
                              className="input"
                              list="contract-table-suggestions"
                              style={{ fontFamily: "monospace" }}
                              value={editDraft.source_table}
                              onChange={(e) => setEditDraft({ ...editDraft, source_table: e.target.value })}
                              placeholder="如 vaj2 / vae1 / lab1"
                            />
                            <datalist id="contract-table-suggestions">
                              {introspectTables.map((t) => <option key={t.full_name} value={t.full_name} />)}
                            </datalist>
                          </div>
                        </div>

                        {/* Visual base_filters Builder */}
                        <div style={{ borderTop: "1px solid var(--border)", paddingTop: 10, display: "grid", gap: 8 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                            <div>
                              <strong style={{ fontSize: 12.5 }}>基础过滤条件</strong>
                              <span style={{ fontSize: 11.5, color: "var(--text-muted)", marginLeft: 6 }}>
                                自动编译至 WHERE 子句（如剔除逻辑删除行）
                              </span>
                            </div>
                            <button type="button" className="btn btn-sm" onClick={toggleFilterViewMode}>
                              {showFilterJson ? "切换可视化条件" : "切换 JSON 视图"}
                            </button>
                          </div>

                          {showFilterJson ? (
                            <textarea
                              className="textarea"
                              rows={4}
                              style={{ fontFamily: "monospace", fontSize: 12 }}
                              value={editDraft.base_filters_json}
                              onChange={(e) => setEditDraft({ ...editDraft, base_filters_json: e.target.value })}
                            />
                          ) : (
                            <div style={{ display: "grid", gap: 6 }}>
                              {editDraft.base_filters.map((flt, idx) => {
                                const noVal = flt.op === "IS NULL" || flt.op === "IS NOT NULL";
                                return (
                                  <div key={idx} className="cm-filter-row">
                                    <input
                                      className="input"
                                      list="contract-col-suggestions"
                                      style={{ fontFamily: "monospace", padding: "5px 8px", fontSize: 12 }}
                                      value={flt.column}
                                      onChange={(e) => {
                                        const next = [...editDraft.base_filters];
                                        next[idx] = { ...flt, column: e.target.value };
                                        updateBaseFilters(next);
                                      }}
                                      placeholder="如 v2.delete_flag"
                                    />
                                    <select
                                      className="select"
                                      style={{ fontFamily: "monospace", padding: "5px 8px", fontSize: 12 }}
                                      value={flt.op}
                                      onChange={(e) => {
                                        const op = e.target.value;
                                        const next = [...editDraft.base_filters];
                                        next[idx] = { ...flt, op, value: op === "IS NULL" || op === "IS NOT NULL" ? null : flt.value ?? "" };
                                        updateBaseFilters(next);
                                      }}
                                    >
                                      {BASE_FILTER_OPS.map((op) => <option key={op} value={op}>{op}</option>)}
                                    </select>
                                    <input
                                      className="input"
                                      disabled={noVal}
                                      style={{ fontFamily: "monospace", padding: "5px 8px", fontSize: 12 }}
                                      value={formatFilterValueInput(flt.value)}
                                      onChange={(e) => {
                                        const next = [...editDraft.base_filters];
                                        next[idx] = { ...flt, value: parseFilterValueInput(flt.op, e.target.value) };
                                        updateBaseFilters(next);
                                      }}
                                      placeholder={noVal ? "无需填写值" : flt.op === "IN" ? "逗号分隔，如 1, 2, 3" : "如 f 或 2"}
                                    />
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      style={{ color: "var(--danger)" }}
                                      onClick={() => updateBaseFilters(editDraft.base_filters.filter((_, i) => i !== idx))}
                                    >
                                      <Trash2 size={12} />
                                    </button>
                                  </div>
                                );
                              })}
                              {editDraft.base_filters.length === 0 && (
                                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>当前无基础过滤条件</div>
                              )}
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ width: "fit-content", borderStyle: "dashed" }}
                                onClick={() =>
                                  updateBaseFilters([
                                    ...editDraft.base_filters,
                                    { column: editDraft.table_alias ? `${editDraft.table_alias}.delete_flag` : "delete_flag", op: "=", value: "f" }
                                  ])
                                }
                              >
                                <Plus size={12} /> 新增过滤条件
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* ESB Channel Panel */}
                    {showEsb && (
                      <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 10, padding: 14, display: "grid", gap: 10 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <strong style={{ fontSize: 13, color: "#166534" }}>ESB 实时推送设置</strong>
                          <code style={{ fontSize: 11.5, color: "#166534", background: "#dcfce7", padding: "2px 8px", borderRadius: 999 }}>
                            POST /api/v1/his-bridge/esb/ingest/{editDraft.contract.contract_code}
                          </code>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
                          <div>
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>ESB 业务域</label>
                            <select
                              className="select"
                              value={editDraft.esb_config.esb_domain}
                              onChange={(e) => setEditDraft({ ...editDraft, esb_config: { ...editDraft.esb_config, esb_domain: e.target.value } })}
                            >
                              {["ADT", "DFT", "ORM", "ORU", "MDM", "MFN", "CUSTOM"].map((d) => <option key={d} value={d}>{d}</option>)}
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>事件编码 (event_code)</label>
                            <input
                              className="input"
                              style={{ fontFamily: "monospace" }}
                              value={editDraft.esb_config.event_code}
                              onChange={(e) => setEditDraft({ ...editDraft, esb_config: { ...editDraft.esb_config, event_code: e.target.value } })}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>落库目标主表 (sink_target)</label>
                            <select
                              className="select"
                              value={editDraft.esb_config.sink_target}
                              onChange={(e) => setEditDraft({ ...editDraft, esb_config: { ...editDraft.esb_config, sink_target: e.target.value } })}
                            >
                              <option value="encounter">encounter · 就诊主表</option>
                              <option value="charge_item">charge_item · 费用/医嘱明细</option>
                              <option value="emr_document">emr_document · 病历全文</option>
                              <option value="emr_fact">emr_fact · 检验/手麻事实</option>
                              <option value="contract_record">contract_record · 独立契约分区表（推荐自定义）</option>
                              <option value="std_item">std_item · 目录主数据</option>
                              <option value="org_sync">org_sync · 组织字典</option>
                              <option value="none">none · 仅标准化确认不落库</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>推送后自动触发审核</label>
                            <select
                              className="select"
                              value={editDraft.esb_config.trigger_audit_scene}
                              onChange={(e) => setEditDraft({ ...editDraft, esb_config: { ...editDraft.esb_config, trigger_audit_scene: e.target.value } })}
                            >
                              <option value="none">none · 仅落库沉淀</option>
                              <option value="in_stay">in_stay · 事中实时审核</option>
                              <option value="pre_discharge">pre_discharge · 预出院终审</option>
                              <option value="pre_upload">pre_upload · 医保上传前审</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>动作标识字段</label>
                            <input
                              className="input"
                              style={{ fontFamily: "monospace" }}
                              value={editDraft.esb_config.action_field}
                              onChange={(e) => setEditDraft({ ...editDraft, esb_config: { ...editDraft.esb_config, action_field: e.target.value } })}
                            />
                          </div>
                        </div>

                        <div>
                          <label style={{ fontSize: 11.5, color: "var(--text-muted)", display: "block", marginBottom: 6 }}>
                            幂等去重业务主键（防止 ESB 重复推送双倍计费）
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
                                    setEditDraft({ ...editDraft, esb_config: { ...editDraft.esb_config, idempotency_keys: next } });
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
                      </div>
                    )}

                    {/* Collapsible Advanced Source Settings */}
                    <div className="cm-accordion">
                      <button type="button" className="cm-accordion-head" onClick={() => setAdvSourceOpen(!advSourceOpen)}>
                        <span>高级来源设置（表别名 · 受控 JOIN · 索引键类型 · 码表用途）</span>
                        {advSourceOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      {advSourceOpen && (
                        <div className="cm-accordion-body">
                          <div style={{ display: "grid", gridTemplateColumns: "140px 1fr", gap: 10 }}>
                            <div>
                              <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>表别名 (table_alias)</label>
                              <input
                                className="input"
                                style={{ fontFamily: "monospace" }}
                                value={editDraft.table_alias}
                                onChange={(e) => setEditDraft({ ...editDraft, table_alias: e.target.value })}
                                placeholder="如 v2"
                              />
                            </div>
                            <div>
                              <label style={{ fontSize: 11.5, color: "var(--text-muted)" }}>码表用途 (sync_purpose)</label>
                              <select
                                className="select"
                                value={editDraft.sync_purpose}
                                onChange={(e) => {
                                  const nextPurpose = e.target.value;
                                  setEditDraft({
                                    ...editDraft,
                                    sync_purpose: nextPurpose,
                                    covered_catalog_types:
                                      nextPurpose === "catalog" && editDraft.covered_catalog_types.length === 0
                                        ? ["drug", "charge", "material"]
                                        : editDraft.covered_catalog_types
                                  });
                                }}
                              >
                                {SYNC_PURPOSE_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                                ))}
                              </select>
                            </div>
                          </div>

                          {editDraft.sync_purpose === "catalog" && (
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 11.5, color: "var(--primary)", fontWeight: 600 }}>覆盖目录大类：</span>
                              {CATALOG_COVER_OPTIONS.map((opt) => {
                                const checked = editDraft.covered_catalog_types.includes(opt.value);
                                return (
                                  <button
                                    key={opt.value}
                                    type="button"
                                    className={`pill-toggle ${checked ? "active-blue" : ""}`}
                                    onClick={() => {
                                      const next = checked
                                        ? editDraft.covered_catalog_types.filter((x) => x !== opt.value)
                                        : [...editDraft.covered_catalog_types, opt.value];
                                      setEditDraft({ ...editDraft, covered_catalog_types: next });
                                    }}
                                  >
                                    {checked && <Check size={11} />} {opt.label}
                                  </button>
                                );
                              })}
                            </div>
                          )}

                          {/* Controlled Joins */}
                          <div style={{ display: "grid", gap: 6, background: "#f8fafc", padding: 10, borderRadius: 8 }}>
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                              <span style={{ fontSize: 12, fontWeight: 600 }}>受控关联表（最多 2 张小表字典）</span>
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={editDraft.joins.length >= 2}
                                onClick={() =>
                                  setEditDraft({
                                    ...editDraft,
                                    joins: [...editDraft.joins, { type: "LEFT JOIN", table: "", alias: "", on_left: "", on_right: "" }]
                                  })
                                }
                              >
                                <Plus size={11} /> 添加关联
                              </button>
                            </div>
                            {editDraft.joins.map((j, jIdx) => (
                              <div key={jIdx} style={{ display: "grid", gridTemplateColumns: "110px 1fr 75px 1fr 1fr 32px", gap: 6 }}>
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
                                <input className="input" placeholder="表名如 bak1" value={j.table} onChange={(e) => {
                                  const next = [...editDraft.joins]; next[jIdx] = { ...j, table: e.target.value }; setEditDraft({ ...editDraft, joins: next });
                                }} />
                                <input className="input" placeholder="别名" value={j.alias} onChange={(e) => {
                                  const next = [...editDraft.joins]; next[jIdx] = { ...j, alias: e.target.value }; setEditDraft({ ...editDraft, joins: next });
                                }} />
                                <input className="input" placeholder="左键 d.bak01a" value={j.on_left} onChange={(e) => {
                                  const next = [...editDraft.joins]; next[jIdx] = { ...j, on_left: e.target.value }; setEditDraft({ ...editDraft, joins: next });
                                }} />
                                <input className="input" placeholder="右键 bk.bak01" value={j.on_right} onChange={(e) => {
                                  const next = [...editDraft.joins]; next[jIdx] = { ...j, on_right: e.target.value }; setEditDraft({ ...editDraft, joins: next });
                                }} />
                                <button type="button" className="btn btn-sm" style={{ color: "var(--danger)" }} onClick={() => setEditDraft({ ...editDraft, joins: editDraft.joins.filter((_, i) => i !== jIdx) })}>
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            ))}
                            {editDraft.joins.length === 0 && (
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>无关联表（单表直查，性能最佳）</div>
                            )}
                          </div>

                          {/* Index Key Casting */}
                          {editDraft.contract.index_keys.length > 0 && (
                            <div style={{ display: "grid", gap: 6 }}>
                              <span style={{ fontSize: 12, fontWeight: 600 }}>索引键参数强转类型 (key_types)</span>
                              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                                {editDraft.contract.index_keys.map((k) => (
                                  <div key={k} style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                    <code style={{ fontSize: 12 }}>{k}</code>
                                    <select
                                      className="select"
                                      style={{ width: 120, padding: "4px 6px", fontSize: 12 }}
                                      value={editDraft.key_types[k] || "varchar"}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, key_types: { ...editDraft.key_types, [k]: e.target.value } })
                                      }
                                    >
                                      <option value="int8">int8</option>
                                      <option value="int4">int4</option>
                                      <option value="varchar">varchar</option>
                                      <option value="timestamp">timestamp</option>
                                      <option value="numeric">numeric</option>
                                    </select>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* ---------------- STEP 2: UNIFIED FIELD & STD_ITEM TABLE ---------------- */}
              {editDraft.step === 2 && (() => {
                const showDb = editDraft.esb_config.ingest_channel !== "esb_push";
                const showEsb = editDraft.esb_config.ingest_channel !== "db_pull";

                const overriddenCount = editDraft.contract.fields.filter(
                  (f) => getFieldMetaState(f, editDraft.metadata_overrides).hasExplicitOverride
                ).length;

                const visibleFields = editDraft.contract.fields.filter((f) => {
                  if (fieldFilter === "required" && !f.required) return false;
                  if (fieldFilter === "overridden" && !getFieldMetaState(f, editDraft.metadata_overrides).hasExplicitOverride) return false;
                  if (fieldFilter === "custom" && f.is_builtin_field !== false) return false;
                  return true;
                });

                return (
                  <div style={{ display: "grid", gap: 10 }}>
                    {introspectCols.length > 0 && (
                      <datalist id="contract-col-suggestions">
                        {introspectCols.map((c) => (
                          <option key={c.column_name} value={`${editDraft.table_alias ? editDraft.table_alias + "." : ""}${c.column_name}`} />
                        ))}
                      </datalist>
                    )}

                    {/* Action Bar */}
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, background: "#f8fafc", padding: "9px 12px", borderRadius: 10, border: "1px solid var(--border)" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div className="seg-group">
                          <button type="button" className={`seg-btn ${fieldMode === "basic" ? "active" : ""}`} onClick={() => setFieldMode("basic")}>
                            基础模式（推荐）
                          </button>
                          <button type="button" className={`seg-btn ${fieldMode === "pro" ? "active" : ""}`} onClick={() => setFieldMode("pro")}>
                            专业模式（全展开）
                          </button>
                        </div>
                        <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                          {[
                            { k: "all", label: `全部 (${editDraft.contract.fields.length})` },
                            { k: "required", label: `仅必填 (${editDraft.contract.fields.filter((f) => f.required).length})` },
                            { k: "overridden", label: `已覆盖 (${overriddenCount})` },
                            { k: "custom", label: `扩展 (${editDraft.contract.fields.filter((f) => f.is_builtin_field === false).length})` }
                          ].map((fp) => (
                            <button
                              key={fp.k}
                              type="button"
                              className={`pill-toggle ${fieldFilter === fp.k ? "active-blue" : ""}`}
                              onClick={() => setFieldFilter(fp.k as typeof fieldFilter)}
                            >
                              {fp.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        <button type="button" className="btn btn-sm" onClick={() => void autoMatchDraftColumns()}>
                          <Wand2 size={12} /> 自动匹配物理列
                        </button>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => {
                            setQuickFieldErr("");
                            setQuickFieldDraft(createEmptyQuickFieldDraft());
                          }}
                        >
                          <Plus size={12} /> 新增扩展字段
                        </button>
                      </div>
                    </div>

                    {/* Inline Quick Add Custom Field */}
                    {quickFieldDraft && (
                      <div className="card" style={{ padding: 12, display: "grid", gap: 8, background: "#f8fafc", borderColor: "#93c5fd" }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <strong style={{ fontSize: 12.5, color: "var(--primary)", display: "flex", alignItems: "center", gap: 6 }}>
                            <Plus size={13} /> 新增扩展字段到 {editDraft.contract.name}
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
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 115px auto auto", gap: 8, alignItems: "center" }}>
                          <input className="input" style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }} placeholder="字段标识 * (如 ward_code)" value={quickFieldDraft.name} onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, name: e.target.value })} />
                          <input className="input" style={{ padding: "5px 8px", fontSize: 12 }} placeholder="中文名称 * (如 病区编码)" value={quickFieldDraft.label} onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, label: e.target.value })} />
                          <select className="select" style={{ padding: "5px 8px", fontSize: 12 }} value={quickFieldDraft.data_type} onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, data_type: e.target.value })}>
                            <option value="varchar">varchar</option>
                            <option value="int8">int8</option>
                            <option value="int4">int4</option>
                            <option value="numeric">numeric</option>
                            <option value="timestamp">timestamp</option>
                            <option value="date">date</option>
                            <option value="boolean">boolean</option>
                          </select>
                          <button type="button" className={`pill-toggle ${quickFieldDraft.required ? "active-blue" : ""}`} onClick={() => setQuickFieldDraft({ ...quickFieldDraft, required: !quickFieldDraft.required })}>必填</button>
                          <button type="button" className={`pill-toggle ${quickFieldDraft.index_hint ? "active-amber" : ""}`} onClick={() => setQuickFieldDraft({ ...quickFieldDraft, index_hint: !quickFieldDraft.index_hint })}>索引键</button>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                          <input className="input" list="contract-col-suggestions" style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }} placeholder="物理列名 (如 v2.ward_code)" value={quickFieldDraft.physical_column} onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, physical_column: e.target.value })} />
                          <input className="input" style={{ padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }} placeholder="ESB 路径 (如 body.wardCode)" value={quickFieldDraft.esb_field_path} onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, esb_field_path: e.target.value })} />
                          <button
                            type="button"
                            className="input"
                            style={{ padding: "5px 8px", fontSize: 12, textAlign: "left", cursor: "pointer", color: quickFieldDraft.std_item ? "var(--text-main)" : "var(--text-muted)" }}
                            onClick={(e) => {
                              const rect = e.currentTarget.getBoundingClientRect();
                              setComboState({
                                anchorRect: rect,
                                value: quickFieldDraft.std_item,
                                domain: editDraft.contract.domain,
                                onSelect: (code) => setQuickFieldDraft((q) => (q ? { ...q, std_item: code || "" } : null))
                              });
                            }}
                          >
                            {quickFieldDraft.std_item || "选择 std_item (可选)"}
                          </button>
                          <input className="input" style={{ padding: "5px 8px", fontSize: 12 }} placeholder="匹配别名 (逗号分隔)" value={quickFieldDraft.aliases_str} onChange={(e) => setQuickFieldDraft({ ...quickFieldDraft, aliases_str: e.target.value })} />
                        </div>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                          <div style={{ display: "flex", gap: 8 }}>
                            <button type="button" className={`pill-toggle ${quickFieldDraft.pii_sensitive ? "active-amber" : ""}`} onClick={() => setQuickFieldDraft({ ...quickFieldDraft, pii_sensitive: !quickFieldDraft.pii_sensitive })}>PII 脱敏落库</button>
                            <button type="button" className={`pill-toggle ${quickFieldDraft.register_indicator ? "active-blue" : ""}`} onClick={() => setQuickFieldDraft({ ...quickFieldDraft, register_indicator: !quickFieldDraft.register_indicator })}>同步注册为规则指标</button>
                          </div>
                          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void submitQuickField()}>
                            <Check size={12} /> 确认新增字段
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Unified 4-Column Field Lineage Table */}
                    <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflowX: "auto", background: "#fff" }}>
                      <table className="table" style={{ fontSize: 12, minWidth: 760, margin: 0 }}>
                        <thead>
                          <tr style={{ background: "#f8fafc" }}>
                            <th style={{ width: "22%" }}>契约标准字段</th>
                            <th style={{ width: "27%" }}>{showDb && showEsb ? "医院物理列 / ESB 路径" : showEsb ? "ESB 报文路径" : "医院物理列 (DB)"}</th>
                            <th style={{ width: "39%" }}>对外标准项 / 规则变量 (std_item)</th>
                            <th style={{ width: "12%", textAlign: "right" }}>操作</th>
                          </tr>
                        </thead>
                        <tbody>
                          {visibleFields.map((fld) => {
                            const ms = getFieldMetaState(fld, editDraft.metadata_overrides);
                            const metaInfo = ms.effectiveStd ? stdMetaByCode.get(ms.effectiveStd) : undefined;
                            const isExpanded = fieldMode === "pro" || expandedFieldNames.has(fld.name);
                            const xformInfo = TRANSFORM_OPTIONS.find((o) => o.value === ms.transform) || TRANSFORM_OPTIONS[0];

                            return (
                              <React.Fragment key={fld.name}>
                                <tr>
                                  <td>
                                    <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                                      <strong style={{ fontSize: 12.5 }}>{fld.label}</strong>
                                      {fld.required && <span className="pill pill-red" style={{ fontSize: 9.5, padding: "0 5px" }}>必填</span>}
                                      {fld.index_hint && <span className="pill pill-amber" style={{ fontSize: 9.5, padding: "0 5px" }}>索引</span>}
                                      {fld.is_builtin_field === false && <span className="pill pill-purple" style={{ fontSize: 9.5, padding: "0 5px" }}>扩展</span>}
                                      {fld.pii_sensitive && <span className="pill pill-amber" style={{ fontSize: 9.5, padding: "0 5px" }}>PII</span>}
                                    </div>
                                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                                      <code>{fld.name}</code> · {fld.data_type}
                                    </div>
                                  </td>

                                  <td>
                                    <div style={{ display: "grid", gap: 5 }}>
                                      {showDb && (
                                        <input
                                          className="input"
                                          list="contract-col-suggestions"
                                          style={{ padding: "4px 7px", fontSize: 12, fontFamily: "monospace" }}
                                          value={editDraft.columns[fld.name] || ""}
                                          onChange={(e) =>
                                            setEditDraft({
                                              ...editDraft,
                                              columns: { ...editDraft.columns, [fld.name]: e.target.value }
                                            })
                                          }
                                          placeholder={fld.aliases?.[0] ? `如 ${fld.aliases[0]}` : "物理列名"}
                                        />
                                      )}
                                      {showEsb && (
                                        <input
                                          className="input"
                                          style={{ padding: "4px 7px", fontSize: 11.5, fontFamily: "monospace", background: "#f8fafc" }}
                                          value={editDraft.esb_config.field_paths?.[fld.name] || ""}
                                          onChange={(e) =>
                                            setEditDraft({
                                              ...editDraft,
                                              esb_config: {
                                                ...editDraft.esb_config,
                                                field_paths: { ...(editDraft.esb_config.field_paths || {}), [fld.name]: e.target.value }
                                              }
                                            })
                                          }
                                          placeholder={`ESB 路径如 body.${fld.name}`}
                                        />
                                      )}
                                    </div>
                                  </td>

                                  <td>
                                    <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                                      <button
                                        type="button"
                                        className="cm-std-trigger"
                                        onClick={(e) => {
                                          const rect = e.currentTarget.getBoundingClientRect();
                                          setComboState({
                                            anchorRect: rect,
                                            value: ms.effectiveStd,
                                            defaultStd: ms.defaultStd || undefined,
                                            domain: editDraft.contract.domain,
                                            onSelect: (code) => {
                                              if (code === null) {
                                                restoreFieldMetaDefault(fld.name, ms.defaultStd, fld.meta_desc || fld.label);
                                              } else if (code === "") {
                                                patchFieldMeta(fld.name, ms.defaultStd, fld.meta_desc || fld.label, {
                                                  std_item: "",
                                                  explicitlyCleared: Boolean(ms.defaultStd)
                                                });
                                              } else {
                                                patchFieldMeta(fld.name, ms.defaultStd, fld.meta_desc || fld.label, {
                                                  std_item: code,
                                                  explicitlyCleared: false
                                                });
                                              }
                                            }
                                          });
                                        }}
                                      >
                                        {ms.hasExplicitOverride ? (
                                          ms.effectiveStd ? (
                                            <span className="pill pill-blue" style={{ fontSize: 11 }}>
                                              已覆盖 · {ms.effectiveStd}{metaInfo ? ` (${metaInfo.name})` : ""}
                                            </span>
                                          ) : (
                                            <span className="pill pill-amber" style={{ fontSize: 11 }}>已清空（仅内部）</span>
                                          )
                                        ) : ms.defaultStd ? (
                                          <span className="pill pill-green" style={{ fontSize: 11 }}>
                                            继承默认 · {ms.defaultStd}{metaInfo ? ` (${metaInfo.name})` : ""}
                                          </span>
                                        ) : (
                                          <span className="pill pill-gray" style={{ fontSize: 11 }}>仅内部使用（免配）</span>
                                        )}
                                        <ChevronDown size={12} style={{ color: "var(--text-muted)" }} />
                                      </button>

                                      {ms.hasExplicitOverride && (
                                        <button
                                          type="button"
                                          style={{ border: 0, background: "transparent", color: "var(--primary)", fontSize: 11.5, cursor: "pointer", padding: "0 4px" }}
                                          onClick={() => restoreFieldMetaDefault(fld.name, ms.defaultStd, fld.meta_desc || fld.label)}
                                        >
                                          还原
                                        </button>
                                      )}
                                    </div>

                                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 3, paddingLeft: 6, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                                      <span>{metaInfo ? `用于：${metaInfo.consumers}` : ms.defaultStd ? "平台内置消费" : "无需对外投影"}</span>
                                      {ms.transform !== "none" && <code className="pill pill-gray" style={{ fontSize: 10, padding: "0 5px" }}>{ms.transform}</code>}
                                      {ms.outputAlias && <code className="pill pill-gray" style={{ fontSize: 10, padding: "0 5px" }}>别名: {ms.outputAlias}</code>}
                                    </div>
                                  </td>

                                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                                    <button
                                      type="button"
                                      className="btn btn-sm"
                                      onClick={() => {
                                        if (fieldMode === "pro") {
                                          setFieldMode("basic");
                                          setExpandedFieldNames(new Set());
                                        } else {
                                          const next = new Set(expandedFieldNames);
                                          if (next.has(fld.name)) next.delete(fld.name);
                                          else next.add(fld.name);
                                          setExpandedFieldNames(next);
                                        }
                                      }}
                                    >
                                      高级 {isExpanded ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                                    </button>
                                  </td>
                                </tr>

                                {isExpanded && (
                                  <tr style={{ background: "#f8fafc" }}>
                                    <td colSpan={4} style={{ padding: "10px 14px" }}>
                                      <div style={{ display: "grid", gridTemplateColumns: "1.1fr 1fr 1fr", gap: 12, fontSize: 12 }}>
                                        <div style={{ display: "grid", gap: 4 }}>
                                          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)" }}>值清洗规则 (transform)</label>
                                          <select
                                            className="select"
                                            style={{ padding: "4px 7px", fontSize: 12 }}
                                            value={ms.transform}
                                            onChange={(e) => patchFieldMeta(fld.name, ms.defaultStd, fld.meta_desc || fld.label, { transform: e.target.value })}
                                          >
                                            {TRANSFORM_OPTIONS.map((opt) => (
                                              <option key={opt.value} value={opt.value}>{opt.label}</option>
                                            ))}
                                          </select>
                                          <div style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "monospace" }}>
                                            示例：<span style={{ textDecoration: "line-through", opacity: 0.7 }}>{xformInfo.sampleIn}</span> →{" "}
                                            <strong style={{ color: "#059669" }}>{xformInfo.sampleOut}</strong>
                                          </div>
                                        </div>

                                        <div style={{ display: "grid", gap: 4 }}>
                                          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)" }}>旧数据集兼容别名 (output_alias)</label>
                                          <input
                                            className="input"
                                            style={{ padding: "4px 7px", fontSize: 12, fontFamily: "monospace" }}
                                            value={ms.outputAlias}
                                            onChange={(e) => patchFieldMeta(fld.name, ms.defaultStd, fld.meta_desc || fld.label, { output_alias: e.target.value })}
                                            placeholder="可选英文别名"
                                          />
                                          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                                            仅需兼容历史 SQL 输出字段名时填写，一般留空。
                                          </div>
                                        </div>

                                        <div style={{ display: "grid", gap: 5, alignContent: "start" }}>
                                          <label style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)" }}>落库去向与扩展属性</label>
                                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                                            <span className={`pill ${fld.storage_mode === "fixed_column" ? "pill-green" : "pill-blue"}`} style={{ fontSize: 10.5 }}>
                                              {fld.storage_mode === "fixed_column"
                                                ? "固定列"
                                                : fld.storage_mode === "contract_payload"
                                                  ? "分区载荷"
                                                  : fld.storage_mode || "透传"}{" "}
                                              · {fld.storage_target || "memory_only"}
                                            </span>
                                            {fld.pii_sensitive && <span className="pill pill-amber" style={{ fontSize: 10.5 }}>PII 脱敏</span>}
                                          </div>
                                          {fld.is_builtin_field === false && (
                                            <button
                                              type="button"
                                              style={{ width: "fit-content", border: 0, background: "transparent", color: "var(--danger)", fontSize: 11.5, cursor: "pointer", padding: 0, display: "inline-flex", alignItems: "center", gap: 4 }}
                                              disabled={busy}
                                              onClick={() => void removeCustomFieldFromEdit(fld.name, fld.label)}
                                            >
                                              <Trash2 size={11} /> 删除此扩展字段
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                          {visibleFields.length === 0 && (
                            <tr>
                              <td colSpan={4} style={{ padding: 24, textAlign: "center", color: "var(--text-muted)" }}>
                                当前筛选条件下无字段
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                      说明：内置字段默认以 <strong style={{ color: "#059669" }}>「继承默认」</strong> 自动生效，无需逐行手填。仅在需替换标准项、做值清洗或兼容旧 SQL 字段别名时点击标签覆盖。
                    </div>
                  </div>
                );
              })()}

              {/* ---------------- STEP 3: PREVIEW, EXPLAIN & ESB SIM ---------------- */}
              {editDraft.step === 3 && (
                <div style={{ display: "grid", gap: 12 }}>
                  <div style={{ background: "#f8fafc", border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <strong style={{ fontSize: 12.5 }}>测试参数 visit_no：</strong>
                      <input
                        className="input"
                        style={{ width: 170, padding: "5px 8px", fontSize: 12, fontFamily: "monospace" }}
                        value={sampleVisitNo}
                        onChange={(e) => setSampleVisitNo(e.target.value)}
                        placeholder="留空则随机取 5 笔"
                      />
                      <button type="button" className="btn btn-primary btn-sm" disabled={previewLoading} onClick={() => void runDraftPreview()}>
                        <Play size={12} /> {previewLoading ? "查询中..." : "试查 5 笔数据 & 索引体检"}
                      </button>
                    </div>
                    <span style={{ fontSize: 11.5, color: previewRes?.error ? "var(--danger)" : previewRes ? "#059669" : "var(--text-muted)", fontWeight: previewRes ? 600 : 400 }}>
                      {previewRes
                        ? previewRes.error
                          ? `提示：${previewRes.error}`
                          : `✓ 返回 ${previewRes.row_count} 笔数据 · ${previewRes.latency_ms}ms`
                        : "点击左侧按钮预览当前草稿的真实查询与转换结果"}
                    </span>
                  </div>

                  <div className="seg-group" style={{ width: "fit-content" }}>
                    <button type="button" className={`seg-btn ${previewTab === "projected" ? "active" : ""}`} onClick={() => setPreviewTab("projected")}>
                      投影转换后标准输出（推荐对照）
                    </button>
                    <button type="button" className={`seg-btn ${previewTab === "raw" ? "active" : ""}`} onClick={() => setPreviewTab("raw")}>
                      HIS 原始查询结果
                    </button>
                    <button type="button" className={`seg-btn ${previewTab === "sql" ? "active" : ""}`} onClick={() => setPreviewTab("sql")}>
                      生成 SQL 与 EXPLAIN 体检
                    </button>
                  </div>

                  {previewTab === "projected" && (
                    <div style={{ display: "grid", gap: 6 }}>
                      {previewRes && previewRes.projected_rows.length > 0 ? (() => {
                        const rawKeys = new Set(Object.keys(previewRes.raw_rows[0] || {}));
                        const allKeys = Object.keys(previewRes.projected_rows[0] || {});
                        return (
                          <>
                            <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflowX: "auto" }}>
                              <table className="table" style={{ fontSize: 12, margin: 0 }}>
                                <thead>
                                  <tr style={{ background: "#f8fafc" }}>
                                    {allKeys.map((k) => {
                                      const isProj = !rawKeys.has(k);
                                      return (
                                        <th key={k} className={isProj ? "cm-proj-col" : ""} style={{ whiteSpace: "nowrap" }}>
                                          <code>{k}</code>
                                        </th>
                                      );
                                    })}
                                  </tr>
                                </thead>
                                <tbody>
                                  {previewRes.projected_rows.map((r, rIdx) => {
                                    const rawRow = previewRes.raw_rows[rIdx] || {};
                                    return (
                                      <tr key={rIdx}>
                                        {allKeys.map((k) => {
                                          const isProj = !rawKeys.has(k);
                                          const val = r[k];
                                          const fldMatch = editDraft.contract.fields.find((f) => {
                                            const ms = getFieldMetaState(f, editDraft.metadata_overrides);
                                            return ms.effectiveStd === k || ms.outputAlias === k;
                                          });
                                          const rawVal = fldMatch ? rawRow[fldMatch.name] : undefined;
                                          const transformed =
                                            isProj && fldMatch && rawVal !== undefined && String(rawVal) !== String(val);
                                          return (
                                            <td key={k} className={isProj ? "cm-proj-col" : ""} style={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>
                                              <span>{val === null || val === undefined ? "-" : String(val)}</span>
                                              {transformed && (
                                                <span
                                                  style={{ marginLeft: 4, color: "#059669", fontWeight: 700 }}
                                                  title={`原始值：${String(rawVal)} → 清洗后：${applyPreviewTransform(rawVal, getFieldMetaState(fldMatch, editDraft.metadata_overrides).transform)}`}
                                                >
                                                  ✦
                                                </span>
                                              )}
                                            </td>
                                          );
                                        })}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              蓝底列为通过 <code>std_item</code> 或 <code>output_alias</code> 新增的标准投影键；<strong style={{ color: "#059669" }}>✦</strong> 表示该值经过 <code>transform</code> 清洗转换（悬停查看原值）。
                            </div>
                          </>
                        );
                      })() : (
                        <div className="card" style={{ padding: 28, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                          {previewRes?.error ? previewRes.error : previewRes ? "查询未返回样本数据，请更换 visit_no 或留空重试。" : "点击上方「试查 5 笔数据 & 索引体检」查看投影结果。"}
                        </div>
                      )}
                    </div>
                  )}

                  {previewTab === "raw" && (
                    previewRes && previewRes.raw_rows.length > 0 ? (
                      <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflowX: "auto" }}>
                        <table className="table" style={{ fontSize: 12, margin: 0 }}>
                          <thead>
                            <tr style={{ background: "#f8fafc" }}>
                              {Object.keys(previewRes.raw_rows[0] || {}).map((k) => (
                                <th key={k} style={{ whiteSpace: "nowrap" }}><code>{k}</code></th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {previewRes.raw_rows.map((r, rIdx) => (
                              <tr key={rIdx}>
                                {Object.keys(previewRes.raw_rows[0] || {}).map((k) => (
                                  <td key={k} style={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>
                                    {r[k] === null || r[k] === undefined ? "-" : String(r[k])}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="card" style={{ padding: 28, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                        暂无原始查询结果，请先点击「试查 5 笔数据 & 索引体检」。
                      </div>
                    )
                  )}

                  {previewTab === "sql" && (
                    <div style={{ display: "grid", gridTemplateColumns: "1.45fr 1fr", gap: 12 }}>
                      <div style={{ display: "grid", gap: 6 }}>
                        <strong style={{ fontSize: 12.5 }}>编译后原生参数化 SQL</strong>
                        <pre style={{ margin: 0, padding: 12, background: "#0f172a", color: "#e2e8f0", borderRadius: 8, fontSize: 11.5, overflowX: "auto", minHeight: 110 }}>
                          {previewRes?.compiled_sql || editDraft.contract.preview_sql || "-- 点击上方试查按钮生成最新 SQL --"}
                        </pre>
                      </div>
                      <div style={{ background: "#f8fafc", border: "1px solid var(--border)", borderRadius: 10, padding: 12, display: "grid", gap: 8, alignContent: "start" }}>
                        <strong style={{ fontSize: 12.5 }}>EXPLAIN 索引体检</strong>
                        {previewRes?.explain ? (
                          <div className={`pill ${previewRes.explain.has_seq_scan ? "pill-amber" : "pill-green"}`} style={{ borderRadius: 8, padding: 10, display: "grid", gap: 4, whiteSpace: "normal" }}>
                            <strong>{previewRes.explain.has_seq_scan ? `⚠ 检测到全表扫描：${previewRes.explain.seq_scan_tables.join(", ")}` : "✓ 索引检查通过"}</strong>
                            <span style={{ fontSize: 11, fontFamily: "monospace" }}>{previewRes.explain.plan_summary || (previewRes.explain.supported ? "Index Scan" : "当前数据库未返回 EXPLAIN")}</span>
                            <span style={{ fontSize: 11 }}>耗时：{previewRes.latency_ms}ms</span>
                          </div>
                        ) : (
                          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                            输入 <code>visit_no</code> 后点击试查，将自动执行 EXPLAIN 索引扫描检查。
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Collapsible ESB Simulator (only when contract supports ESB) */}
                  {editDraft.esb_config.esb_ready !== false && !isLocalContract(editDraft.contract) && (
                    <div className="cm-accordion">
                      <button type="button" className="cm-accordion-head" onClick={() => setEsbSimOpen(!esbSimOpen)}>
                        <span>ESB 实时推送模拟器（Dry-Run 解析 / 实库联调）</span>
                        {esbSimOpen ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                      </button>
                      {esbSimOpen && (
                        <div className="cm-accordion-body">
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              端点：<code>POST /api/v1/his-bridge/esb/ingest/{editDraft.contract.contract_code}</code>
                            </span>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button type="button" className="btn btn-sm" onClick={() => setEsbSimJson(buildSampleEsbEventJson(editDraft.contract, editDraft.esb_config))}>
                                <Wand2 size={12} /> 填充样例报文
                              </button>
                              <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void runEsbSimulatePush(true)}>
                                模拟解析 (Dry-Run)
                              </button>
                              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void runEsbSimulatePush(false)}>
                                <Play size={12} /> 实库推送联调
                              </button>
                            </div>
                          </div>
                          <textarea className="textarea" rows={6} style={{ fontFamily: "monospace", fontSize: 11.5 }} value={esbSimJson} onChange={(e) => setEsbSimJson(e.target.value)} />
                          {esbSimRes && (
                            <pre style={{ margin: 0, padding: 10, background: "#0f172a", color: "#e2e8f0", borderRadius: 8, fontSize: 11.5, maxHeight: 180, overflow: "auto" }}>
                              {JSON.stringify(esbSimRes, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="hub-drawer-footer">
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                通道：<strong>{channelLabel(editDraft.esb_config.ingest_channel)}</strong> · 必填{" "}
                <strong>
                  {editDraft.contract.fields.filter((f) => f.required && (editDraft.columns[f.name] || "").trim()).length}/
                  {editDraft.contract.fields.filter((f) => f.required).length}
                </strong>{" "}
                · 标准项{" "}
                <strong>
                  {editDraft.contract.fields.filter((f) => Boolean(getFieldMetaState(f, editDraft.metadata_overrides).effectiveStd)).length}
                </strong>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={editDraft.step === 1}
                  onClick={() => setEditDraft({ ...editDraft, step: (editDraft.step - 1) as 1 | 2 | 3 })}
                >
                  <ArrowLeft size={13} /> 上一步
                </button>
                {editDraft.step < 3 && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ borderColor: "var(--primary)", color: "var(--primary)" }}
                    onClick={() => {
                      const nextStep = (editDraft.step + 1) as 1 | 2 | 3;
                      setEditDraft({ ...editDraft, step: nextStep });
                      if (nextStep === 3 && !previewRes && editDraft.source_table.trim()) {
                        void runDraftPreview(editDraft);
                      }
                    }}
                  >
                    下一步 <ArrowRight size={13} />
                  </button>
                )}
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void saveEditDraft()}>
                  <Save size={13} /> 保存配置
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Contract Record Storage Status & Preview Drawer */}
      {storageDrawerContract && (
        <div className="hub-drawer-backdrop" onClick={() => !storageBusy && setStorageDrawerContract(null)}>
          <div className="hub-drawer wide" onClick={(e) => e.stopPropagation()}>
            <div className="hub-drawer-header">
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <Database size={16} style={{ color: "var(--primary)" }} />
                  <h3 style={{ margin: 0, fontSize: 15.5, fontWeight: 700 }}>
                    独立分区落库数据 · {storageDrawerContract.name}
                  </h3>
                  <code className="pill pill-gray" style={{ fontSize: 11 }}>{storageDrawerContract.contract_code}</code>
                </div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  分区表：<code>{storageStatus?.partition_name || storageDrawerContract.partition_name || "-"}</code> · 投影视图：<code>{storageStatus?.view_name || storageDrawerContract.view_name || "-"}</code>
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn btn-sm" disabled={storageBusy} onClick={() => void ensureContractStorageAction()}>
                  <Sparkles size={12} /> 刷新分区/视图
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setStorageDrawerContract(null)}>
                  <X size={14} /> 关闭
                </button>
              </div>
            </div>

            <div className="hub-drawer-body" style={{ display: "grid", gap: 12 }}>
              {storageStatus?.capacity_warning && (
                <div className="card" style={{ padding: "8px 12px", background: "#fffbeb", borderColor: "#fde68a", color: "#92400e", fontSize: 12 }}>
                  {storageStatus.capacity_warning}
                </div>
              )}

              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                <div className="card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>有效记录数</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{storageStatus?.row_count ?? 0}</div>
                </div>
                <div className="card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>软删记录数</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{storageStatus?.deleted_count ?? 0}</div>
                </div>
                <div className="card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>专属分区 / 视图</div>
                  <div style={{ fontSize: 12.5, fontWeight: 700, marginTop: 6 }}>
                    {storageStatus?.dialect === "postgresql"
                      ? `${storageStatus.partition_exists ? "分区就绪" : "默认兜底"} / ${storageStatus.view_exists ? "视图就绪" : "未建视图"}`
                      : storageStatus?.dialect || "-"}
                  </div>
                </div>
                <div className="card" style={{ padding: 10 }}>
                  <div style={{ fontSize: 11, color: "var(--text-muted)" }}>扩展表达式索引</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{storageStatus?.expression_indexes.length ?? 0}</div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <input
                  className="input"
                  style={{ width: 180, fontSize: 12, padding: "5px 8px" }}
                  value={storageVisitFilter}
                  onChange={(e) => setStorageVisitFilter(e.target.value)}
                  placeholder="按 visit_no 筛选..."
                />
                <input
                  className="input"
                  style={{ width: 180, fontSize: 12, padding: "5px 8px" }}
                  value={storageItemFilter}
                  onChange={(e) => setStorageItemFilter(e.target.value)}
                  placeholder="按 item_code 筛选..."
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={storageBusy}
                  onClick={() => void loadContractStorage(storageDrawerContract, storageVisitFilter, storageItemFilter)}
                >
                  <Search size={12} /> 查询
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: "var(--danger)", marginLeft: "auto" }}
                  disabled={storageBusy}
                  onClick={() => void clearContractStorageAction()}
                >
                  <Trash2 size={12} /> 清空当前租户数据
                </button>
              </div>

              <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
                <table className="hub-ledger-table" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th>业务主键</th>
                      <th>visit_no</th>
                      <th>patient_id</th>
                      <th>item_code</th>
                      <th>event_time</th>
                      <th>载荷 JSON</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(storagePreview?.items || []).map((row) => (
                      <tr key={row.id}>
                        <td><code style={{ fontSize: 10.5 }}>{row.biz_key}</code></td>
                        <td>{row.visit_no || "-"}</td>
                        <td>{row.patient_id || "-"}</td>
                        <td>{row.item_code || "-"}</td>
                        <td style={{ whiteSpace: "nowrap" }}>{row.event_time ? row.event_time.slice(0, 19).replace("T", " ") : "-"}</td>
                        <td>
                          <code style={{ fontSize: 10.5, wordBreak: "break-all" }}>
                            {JSON.stringify(row.payload)}
                          </code>
                        </td>
                      </tr>
                    ))}
                    {(!storagePreview || storagePreview.items.length === 0) && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
                          {storageBusy ? "加载中..." : "暂无已落库记录"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shared Grouped Searchable std_item Combobox */}
      <StdItemCombobox
        open={Boolean(comboState)}
        anchorRect={comboState?.anchorRect || null}
        value={comboState?.value || ""}
        defaultStd={comboState?.defaultStd}
        domain={comboState?.domain || "DOM_CUSTOM"}
        domainLabel={comboState ? domainNameByCode.get(comboState.domain) : undefined}
        catalog={stdItemCatalog}
        features={features}
        onClose={() => setComboState(null)}
        onSelect={(code) => comboState?.onSelect(code)}
      />
    </div>
  );
};
