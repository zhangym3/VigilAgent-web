import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  Lock,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  X
} from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import {
  CategoryNode,
  ContractFilterRule,
  ContractItemResp,
  DataFeatureItem,
  DatasetFormState,
  DatasetItem,
  DatasourceItem,
  defaultBillingCalcSpec,
  DomainSchemaMeta,
  DryRunResult,
  HubSchemaResponse,
  MacroItem,
  MappingColumnRule,
  MappingFilterRule,
  serializeFormSnapshot
} from "./hisBridgeTypes";

const BILLING_TIME_WINDOWS: Array<{ value: string; label: string }> = [
  { value: "before_bill_time", label: "当前计费时刻之前 (before_bill_time)" },
  { value: "before_bill_time_strict", label: "严格早于计费时刻 (before_bill_time_strict)" },
  { value: "day_only", label: "仅当日 (day_only)" },
  { value: "before_day", label: "当日前累计 (before_day)" },
  { value: "before_24h", label: "24点截至当日 (before_24h)" },
  { value: "up_to_day_end", label: "至当日结束 (up_to_day_end)" },
  { value: "all", label: "全住院/全部时间 (all)" },
  { value: "month", label: "当月范围 (month)" },
  { value: "year", label: "当年范围 (year)" },
  { value: "disease_course", label: "疾病过程/发病起 (disease_course)" },
  { value: "retro_billing", label: "追溯/补记账 (retro_billing)" }
];

const BILLING_ITEM_SCOPES: Array<{ value: string; label: string }> = [
  { value: "all", label: "全部计费项目 (all)" },
  { value: "single", label: "当前单个项目 (single)" },
  { value: "merge_group", label: "合并计算项目组 (merge_group)" },
  { value: "same_insur_code", label: "相同医保码项目 (same_insur_code)" },
  { value: "merge_same_insur", label: "合并+同医保码 (merge_same_insur)" },
  { value: "exclude_group", label: "排斥项目组 (exclude_group)" },
  { value: "split_group", label: "分解项目组 (split_group)" },
  { value: "duplicate_drug", label: "重复开药项目组 (duplicate_drug)" },
  { value: "pre_post_dep", label: "前后依从项目 (pre_post_dep)" },
  { value: "dependency_group", label: "依赖项目组 (dependency_group)" },
  { value: "union_group", label: "联合用药/项目组 (union_group)" },
  { value: "no_copay_group", label: "不同时支付项目组 (no_copay_group)" },
  { value: "main_addon", label: "主项目加收 (main_addon)" },
  { value: "addon_main", label: "加收项目主项 (addon_main)" },
  { value: "stent", label: "支架类项目 (stent)" },
  { value: "same_incision", label: "同切口组手术 (same_incision)" },
  { value: "category_prefix", label: "项目分类目录前缀 (category_prefix)" },
  { value: "local_cache", label: "本地缓存项目集 (local_cache)" }
];

interface DatasetConfigDrawerProps {
  open: boolean;
  form: DatasetFormState;
  baselineSnapshot: string;
  datasources: DatasourceItem[];
  categories: CategoryNode[];
  hubSchema: HubSchemaResponse | null;
  macros: MacroItem[];
  features: DataFeatureItem[];
  contracts: ContractItemResp[];
  allDatasets: DatasetItem[];
  autoRunOnOpen?: boolean;
  onChange: React.Dispatch<React.SetStateAction<DatasetFormState>>;
  onClose: () => void;
  onSaved: (savedCode: string, isNew: boolean) => Promise<void>;
  onCloneAsCustom: (datasetCode: string) => Promise<void>;
  onCategoriesChanged: () => Promise<void>;
  onQuickFixMacro: (varName: string) => void;
  onFeedback: (msg: string, isError?: boolean) => void;
}

interface IntrospectTable {
  schema_name: string;
  table_name: string;
  full_name: string;
  table_type: string;
}

interface IntrospectColumn {
  column_name: string;
  data_type: string;
  is_nullable: string;
  comment: string;
}

export const DatasetConfigDrawer: React.FC<DatasetConfigDrawerProps> = ({
  open,
  form,
  baselineSnapshot,
  datasources,
  categories,
  hubSchema,
  macros,
  features,
  contracts,
  allDatasets,
  autoRunOnOpen,
  onChange,
  onClose,
  onSaved,
  onCloneAsCustom,
  onCategoriesChanged,
  onQuickFixMacro,
  onFeedback
}) => {
  const [busy, setBusy] = useState(false);
  const [drawerErr, setDrawerErr] = useState("");
  const [drawerMsg, setDrawerMsg] = useState("");
  const [missingMacros, setMissingMacros] = useState<string[]>([]);

  // Inline quick category creation
  const [quickCatOpen, setQuickCatOpen] = useState(false);
  const [quickCatName, setQuickCatName] = useState("");

  // Introspection & contract state
  const [tables, setTables] = useState<IntrospectTable[]>([]);
  const [columns, setColumns] = useState<IntrospectColumn[]>([]);
  const [introspectErr, setIntrospectErr] = useState("");
  const [tableKw, setTableKw] = useState("");
  const [compiledPreviewOpen, setCompiledPreviewOpen] = useState(false);
  const [legacyMappingOpen, setLegacyMappingOpen] = useState(false);
  const [contractParamTypes, setContractParamTypes] = useState<Record<string, string>>({});

  // Sandbox state
  const [sandboxOpen, setSandboxOpen] = useState(true);
  const [sandboxParams, setSandboxParams] = useState<Record<string, string>>({ visit_no: "ZY20260001" });
  const [applyOutputMap, setApplyOutputMap] = useState(true);
  const [maxRows, setMaxRows] = useState(20);
  const [dryRunRes, setDryRunRes] = useState<DryRunResult | null>(null);
  const [sandboxView, setSandboxView] = useState<"table" | "sql">("table");
  const [macroInsertVar, setMacroInsertVar] = useState("");

  const sqlRef = useRef<HTMLTextAreaElement | null>(null);
  const isDirty = useMemo(() => serializeFormSnapshot(form) !== baselineSnapshot, [form, baselineSnapshot]);

  const selectedContract = useMemo(
    () => contracts.find((c) => c.contract_code === form.contract_code) || null,
    [contracts, form.contract_code]
  );
  const isBillingContract = form.contract_code === "charge_item_ip" || form.contract_code === "charge_item_op";

  const modeOptions = useMemo(() => {
    const raw = hubSchema?.modes || [];
    const macroItem = raw.find((m) => m.code === "legacy_macro");
    const contractItem = raw.find((m) => m.code === "table_mapping");
    return [
      macroItem || {
        code: "legacy_macro",
        label: "宏模式",
        desc: "支持 3 层 &&宏&& 递归展开与参数化只读 SQL（支持 @参数 与 :param）"
      },
      contractItem || {
        code: "table_mapping",
        label: "契约模式",
        desc: "绑定标准基础契约 + 查询条件 + 元数据映射 + 费用融合规格，自动编译零宏原生 SQL"
      }
    ];
  }, [hubSchema]);

  const domains: DomainSchemaMeta[] = hubSchema?.domains || [];
  const activeDomainMeta = useMemo(
    () => domains.find((d) => d.code === form.domain) || domains[0] || null,
    [domains, form.domain]
  );

  const activeCategories = useMemo(
    () => categories.filter((c) => c.is_active),
    [categories]
  );

  useEffect(() => {
    if (!open) return;
    setDrawerErr("");
    setDrawerMsg("");
    setMissingMacros([]);
    setDryRunRes(null);
    setTables([]);
    setColumns([]);
    setIntrospectErr("");
    setLegacyMappingOpen(Boolean(!form.contract_code && form.mapping_spec?.source_table));
    setContractParamTypes({});
    const defaults: Record<string, string> = {};
    for (const p of form.params) {
      if (!p.param) continue;
      if (p.default_value) {
        defaults[p.param] = p.default_value;
      } else if (p.required === false) {
        defaults[p.param] = "";
      } else {
        const pname = p.param.toLowerCase();
        if (pname.includes("date") || pname.includes("time") || pname === "since" || pname.includes("时间") || pname.includes("日期")) {
          defaults[p.param] = "2026-12-18";
        } else if (pname.includes("ids") || pname.includes("集")) {
          defaults[p.param] = "101,102";
        } else {
          defaults[p.param] = "1001";
        }
      }
    }
    setSandboxParams(defaults);

    if (autoRunOnOpen && !form.isNew) {
      setSandboxOpen(true);
      void runDryRun(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.dataset_code, form.isNew, autoRunOnOpen]);

  if (!open) return null;

  const isLocked = form.is_builtin && !form.isNew;

  const handleRequestClose = () => {
    if (isDirty && !window.confirm("当前配置有未保存的修改，确定放弃修改并关闭抽屉吗？")) return;
    onClose();
  };

  const handleDomainChange = (newDomain: string) => {
    onChange((prev) => ({
      ...prev,
      domain: newDomain
    }));
  };

  const handleCreateQuickCategory = async () => {
    const name = quickCatName.trim();
    if (!name) return;
    setBusy(true);
    try {
      const code = `CAT_${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      const selectedCatObj = categories.find((c) => c.category_code === form.category_code);
      const parentCode = selectedCatObj && selectedCatObj.level < 6 ? selectedCatObj.category_code : null;
      await apiFetch("/api/v1/his-bridge/categories", {
        method: "POST",
        body: JSON.stringify({
          category_code: code,
          category_name: name,
          parent_code: parentCode,
          sort_order: categories.length + 1,
          is_active: true
        })
      });
      await onCategoriesChanged();
      onChange((prev) => ({ ...prev, category_code: code }));
      setQuickCatName("");
      setQuickCatOpen(false);
      setDrawerMsg(`已新建分类「${name}」并自动选中`);
    } catch (e) {
      setDrawerErr(e instanceof Error ? e.message : "快速新建分类失败");
    } finally {
      setBusy(false);
    }
  };

  const toggleVisitScopeToken = (token: string) => {
    if (token === "ALL") {
      onChange((prev) => ({ ...prev, visit_scope: "ALL" }));
      return;
    }
    onChange((prev) => {
      const cur = (prev.visit_scope || "")
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s && s !== "ALL");
      const next = cur.includes(token) ? cur.filter((s) => s !== token) : [...cur, token];
      return { ...prev, visit_scope: next.length > 0 ? next.join(",") : "20" };
    });
  };

  const introspectTables = async () => {
    if (!form.ds_code) {
      setDrawerErr("请先选择所属数据源");
      return;
    }
    setIntrospectErr("");
    setBusy(true);
    try {
      const params = new URLSearchParams();
      if (tableKw.trim()) params.set("keyword", tableKw.trim());
      const res = await apiFetch<{ tables?: IntrospectTable[] }>(
        `/api/v1/his-bridge/datasources/${encodeURIComponent(form.ds_code)}/introspect?${params.toString()}`
      );
      const list = res.tables || [];
      setTables(list);
      setDrawerMsg(`已从 ${form.ds_code} 嗅探到 ${list.length} 张表/视图`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "嗅探数据源库表失败";
      setIntrospectErr(`${msg}（可直接手填表名与字段名继续配置）`);
    } finally {
      setBusy(false);
    }
  };

  const introspectTableColumns = async (tableNameOverride?: string) => {
    const tbl = (tableNameOverride ?? form.mapping_spec.source_table).trim();
    if (!form.ds_code || !tbl) {
      setDrawerErr("请先选择数据源并填写或选择源表/视图名");
      return;
    }
    setIntrospectErr("");
    setBusy(true);
    try {
      const params = new URLSearchParams({
        table_name: tbl,
        domain: form.domain || "DOM_CUSTOM"
      });
      const res = await apiFetch<{
        columns?: IntrospectColumn[];
        suggested_mappings?: MappingColumnRule[];
      }>(`/api/v1/his-bridge/datasources/${encodeURIComponent(form.ds_code)}/introspect?${params.toString()}`);

      const cols = res.columns || [];
      setColumns(cols);
      const sugg = res.suggested_mappings || [];
      if (sugg.length > 0 && form.mapping_spec.column_mappings.length === 0) {
        onChange((prev) => ({
          ...prev,
          mapping_spec: {
            ...prev.mapping_spec,
            source_table: tbl,
            column_mappings: sugg.map((s) => ({
              source_col: s.source_col,
              std_item: s.std_item,
              alias: s.alias || "",
              desc: s.desc || ""
            }))
          }
        }));
        setDrawerMsg(`已读取 ${cols.length} 列并自动匹配 ${sugg.length} 个标准域字段`);
      } else {
        setDrawerMsg(`已读取源表 ${tbl} 的 ${cols.length} 列元数据`);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "嗅探列结构失败";
      setIntrospectErr(`${msg}（可手动填写源列名完成对齐）`);
    } finally {
      setBusy(false);
    }
  };

  const seedCanonicalFieldsToMapping = () => {
    if (!activeDomainMeta) return;
    const existingStd = new Set(form.mapping_spec.column_mappings.map((m) => m.std_item));
    const additions: MappingColumnRule[] = [];
    for (const cf of activeDomainMeta.canonical_fields) {
      if (existingStd.has(cf.std_item)) continue;
      // Try matching against introspected columns if present
      const hitCol = columns.find((col) => {
        const clow = col.column_name.toLowerCase();
        return (
          clow === cf.std_item.toLowerCase() ||
          cf.default_aliases.some((al) => al.toLowerCase() === clow || clow.includes(al.toLowerCase()))
        );
      });
      additions.push({
        source_col: hitCol ? hitCol.column_name : cf.default_aliases[0] || "",
        std_item: cf.std_item,
        alias: "",
        desc: cf.label
      });
    }
    onChange((prev) => ({
      ...prev,
      mapping_spec: {
        ...prev.mapping_spec,
        column_mappings: [...prev.mapping_spec.column_mappings, ...additions]
      }
    }));
    setDrawerMsg(`已加载「${activeDomainMeta.name}」的 ${additions.length} 个标准契约字段`);
  };

  const compileMappingPreview = async (): Promise<{
    sql_template: string;
    params: DatasetFormState["params"];
    outputs: DatasetFormState["outputs"];
  } | null> => {
    if (!form.mapping_spec.source_table.trim()) {
      setDrawerErr("请先填写源表或标准视图名称");
      return null;
    }
    const dsObj = datasources.find((d) => d.ds_code === form.ds_code);
    const cleanedSpec = {
      ...form.mapping_spec,
      source_table: form.mapping_spec.source_table.trim(),
      column_mappings: form.mapping_spec.column_mappings.filter((c) => c.source_col.trim()),
      filters: form.mapping_spec.filters.filter((f) => f.column.trim() && f.param.trim())
    };
    setBusy(true);
    setDrawerErr("");
    try {
      const res = await apiFetch<{
        sql_template: string;
        params: DatasetFormState["params"];
        outputs: DatasetFormState["outputs"];
      }>("/api/v1/his-bridge/datasets/compile-mapping", {
        method: "POST",
        body: JSON.stringify({
          mapping_spec: cleanedSpec,
          db_type: dsObj?.db_type || "postgresql",
          domain: form.domain
        })
      });
      onChange((prev) => ({
        ...prev,
        sql_template: res.sql_template,
        params: res.params,
        outputs: res.outputs
      }));
      setCompiledPreviewOpen(true);
      setDrawerMsg("映射已编译为只读参数化 SQL（零宏变量依赖）");
      return res;
    } catch (e) {
      setDrawerErr(e instanceof Error ? e.message : "编译映射失败");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const compileContractPreview = async (override?: {
    contract_code?: string;
    select_fields?: string[];
    contract_filters?: ContractFilterRule[];
    contract_order_by?: DatasetFormState["contract_order_by"];
    contract_limit_rows?: number | null;
    calc_spec?: DatasetFormState["calc_spec"];
  }): Promise<{
    sql_template: string;
    ds_code: string;
    param_types: Record<string, string>;
    params: DatasetFormState["params"];
    outputs: DatasetFormState["outputs"];
  } | null> => {
    const ccode = (override?.contract_code ?? form.contract_code).trim();
    if (!ccode) {
      setDrawerErr("请先选择要绑定的标准基础契约");
      return null;
    }
    setBusy(true);
    setDrawerErr("");
    try {
      const res = await apiFetch<{
        sql_template: string;
        ds_code: string;
        param_types: Record<string, string>;
        params: DatasetFormState["params"];
        outputs: DatasetFormState["outputs"];
      }>("/api/v1/his-bridge/datasets/compile-contract", {
        method: "POST",
        body: JSON.stringify({
          contract_code: ccode,
          select_fields: override?.select_fields ?? form.select_fields,
          contract_filters: (override?.contract_filters ?? form.contract_filters).filter((f) => f.field.trim()),
          contract_order_by: override?.contract_order_by !== undefined ? override.contract_order_by : form.contract_order_by,
          contract_limit_rows:
            override?.contract_limit_rows !== undefined ? override.contract_limit_rows : form.contract_limit_rows,
          calc_spec: override?.calc_spec !== undefined ? override.calc_spec : form.calc_spec
        })
      });
      setContractParamTypes(res.param_types || {});
      onChange((prev) => ({
        ...prev,
        ds_code: res.ds_code || prev.ds_code,
        sql_template: res.sql_template,
        params: res.params,
        outputs: res.outputs
      }));
      setSandboxParams((prev) => {
        const next = { ...prev };
        for (const p of res.params || []) {
          if (p.param && !(p.param in next)) next[p.param] = p.default_value || "ZY20260001";
        }
        return next;
      });
      setCompiledPreviewOpen(true);
      setDrawerMsg("契约配置已编译为原生零宏 SQL，并同步更新参数与标准输出映射");
      return res;
    } catch (e) {
      setDrawerErr(e instanceof Error ? e.message : "编译契约 SQL 失败");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const handleContractSelect = (newCode: string) => {
    const c = contracts.find((x) => x.contract_code === newCode);
    const firstKey = c?.index_keys?.[0] || "";
    const firstField = c?.fields.find((f) => f.name === firstKey);
    const isIntKey = Boolean(firstField?.data_type && firstField.data_type.includes("int"));
    const defaultFilters: ContractFilterRule[] =
      firstKey
        ? [
            {
              field: firstKey,
              op: "=",
              param: firstKey,
              required: true,
              default_value: isIntKey ? "1001" : "",
              desc: firstField?.label || firstKey
            }
          ]
        : [];
    const nextCalcSpec =
      newCode === "charge_item_ip" || newCode === "charge_item_op" ? defaultBillingCalcSpec() : null;
    const nextDsCode = c?.ds_code || form.ds_code;

    onChange((prev) => ({
      ...prev,
      contract_code: newCode,
      ds_code: nextDsCode,
      select_fields: [],
      contract_filters: defaultFilters,
      contract_order_by: null,
      calc_spec: nextCalcSpec
    }));
    setLegacyMappingOpen(false);
    if (newCode && c?.configured) {
      void compileContractPreview({
        contract_code: newCode,
        select_fields: [],
        contract_filters: defaultFilters,
        contract_order_by: null,
        calc_spec: nextCalcSpec
      });
    } else if (newCode && c && !c.configured) {
      setDrawerErr(`契约「${c.name}」尚未在「契约映射」页签绑定物理表与列映射`);
    }
  };

  const handleSwitchMode = (targetMode: "legacy_macro" | "table_mapping") => {
    if (form.intake_mode === targetMode) return;
    if (targetMode === "legacy_macro") {
      onChange((prev) => {
        const stashedContract = prev.contract_code.trim()
          ? {
              contract_code: prev.contract_code.trim(),
              ds_code: prev.ds_code,
              select_fields: prev.select_fields,
              contract_filters: prev.contract_filters,
              contract_order_by: prev.contract_order_by,
              contract_limit_rows: prev.contract_limit_rows,
              calc_spec: prev.calc_spec,
              sql_template: prev.sql_template,
              params: prev.params,
              outputs: prev.outputs
            }
          : prev.contract_config;
        const mCfg = prev.macro_config;
        return {
          ...prev,
          intake_mode: "legacy_macro",
          contract_config: stashedContract,
          ds_code: mCfg?.ds_code || prev.ds_code,
          sql_template: mCfg?.sql_template !== undefined ? mCfg.sql_template : "",
          params: Array.isArray(mCfg?.params) ? mCfg.params : prev.params,
          outputs: Array.isArray(mCfg?.outputs) ? mCfg.outputs : prev.outputs
        };
      });
      setDrawerMsg("已切换至「宏模式」（已保留契约模式配置，保存后生效）");
    } else {
      onChange((prev) => {
        const stashedMacro = {
          ds_code: prev.ds_code,
          sql_template: prev.sql_template,
          intake_mode: "legacy_macro",
          params: prev.params,
          outputs: prev.outputs
        };
        const cCfg = prev.contract_config;
        const cCode = String(cCfg?.contract_code || prev.contract_code || "").trim();
        const isBilling = cCode === "charge_item_ip" || cCode === "charge_item_op";
        return {
          ...prev,
          intake_mode: "table_mapping",
          macro_config: stashedMacro,
          contract_code: cCode,
          ds_code: cCfg?.ds_code || prev.ds_code,
          select_fields: Array.isArray(cCfg?.select_fields) ? cCfg.select_fields : prev.select_fields,
          contract_filters: Array.isArray(cCfg?.contract_filters)
            ? cCfg.contract_filters.map((f) => ({
                field: f.field || "",
                op: f.op || "=",
                param: f.param || f.field || "",
                required: f.required ?? true,
                default_value: f.default_value || "",
                desc: f.desc || ""
              }))
            : prev.contract_filters,
          contract_order_by: cCfg?.contract_order_by ?? prev.contract_order_by,
          contract_limit_rows: cCfg?.contract_limit_rows ?? prev.contract_limit_rows,
          calc_spec: cCfg?.calc_spec
            ? defaultBillingCalcSpec(cCfg.calc_spec)
            : prev.calc_spec || (isBilling ? defaultBillingCalcSpec() : null),
          sql_template: cCfg?.sql_template || "",
          params: Array.isArray(cCfg?.params) ? cCfg.params : prev.params,
          outputs: Array.isArray(cCfg?.outputs) ? cCfg.outputs : prev.outputs
        };
      });
      setDrawerMsg("已切换至「契约模式」（已保留宏模板配置，保存后生效）");
    }
  };

  const handleSave = async () => {
    if (!form.dataset_code.trim() || !form.dataset_name.trim() || !form.ds_code.trim()) {
      setDrawerErr("请填写数据集编码、名称和所属数据源");
      return;
    }

    let sqlToSave = form.sql_template.trim();
    let paramsToSave = form.params;
    let outputsToSave = form.outputs;
    let dsCodeToSave = form.ds_code.trim();
    const isContractBinding = form.intake_mode === "table_mapping" && Boolean(form.contract_code.trim());
    const isLegacySingleMapping =
      form.intake_mode === "table_mapping" && !isContractBinding && Boolean(form.mapping_spec.source_table.trim());

    if (form.intake_mode === "table_mapping") {
      if (isContractBinding) {
        const compiled = await compileContractPreview();
        if (!compiled) return;
        sqlToSave = compiled.sql_template;
        paramsToSave = compiled.params;
        outputsToSave = compiled.outputs;
        if (compiled.ds_code) dsCodeToSave = compiled.ds_code;
      } else if (isLegacySingleMapping) {
        const compiled = await compileMappingPreview();
        if (!compiled) return;
        sqlToSave = compiled.sql_template;
        paramsToSave = compiled.params;
        outputsToSave = compiled.outputs;
      } else {
        setDrawerErr("契约模式下请选择要绑定的标准基础契约（或展开高级单表映射填写源表）");
        return;
      }
    } else if (!sqlToSave) {
      setDrawerErr("宏模式下 SQL 模板不能为空");
      return;
    }

    setBusy(true);
    setDrawerErr("");
    setMissingMacros([]);
    try {
      const body = {
        dataset_code: form.dataset_code.trim(),
        dataset_name: form.dataset_name.trim(),
        ds_code: dsCodeToSave,
        sql_template: sqlToSave,
        effective_from: form.effective_from || "2020-01-01",
        is_enabled: form.is_enabled,
        legacy_code: form.legacy_code.trim() || null,
        desc: form.desc.trim(),
        query_class: form.query_class.trim(),
        visit_scope: form.visit_scope.trim(),
        is_xml: form.is_xml,
        plugin_file: form.plugin_file.trim() || null,
        class_name: form.class_name.trim() || null,
        domain: form.domain,
        category_code: form.category_code ? form.category_code : "__UNCATEGORIZED__",
        intake_mode: form.intake_mode,
        query_role: form.query_role,
        parent_dataset_code: form.parent_dataset_code.trim() || "",
        is_builtin: form.is_builtin,
        contract_code: isContractBinding ? form.contract_code.trim() : null,
        select_fields: isContractBinding ? form.select_fields : null,
        contract_filters: isContractBinding ? form.contract_filters.filter((f) => f.field.trim()) : null,
        contract_order_by: isContractBinding ? form.contract_order_by : null,
        contract_limit_rows: isContractBinding ? form.contract_limit_rows : null,
        calc_spec: isContractBinding && isBillingContract ? form.calc_spec : null,
        mapping_spec: isLegacySingleMapping
          ? {
              ...form.mapping_spec,
              column_mappings: form.mapping_spec.column_mappings.filter((c) => c.source_col.trim()),
              filters: form.mapping_spec.filters.filter((f) => f.column.trim() && f.param.trim())
            }
          : null,
        params: paramsToSave,
        outputs: outputsToSave
      };

      if (form.isNew) {
        await apiFetch("/api/v1/his-bridge/datasets", { method: "POST", body: JSON.stringify(body) });
      } else {
        await apiFetch(`/api/v1/his-bridge/datasets/${encodeURIComponent(form.dataset_code)}`, {
          method: "PUT",
          body: JSON.stringify(body)
        });
      }
      onFeedback(`数据集 ${form.dataset_code} 保存成功`);
      await onSaved(form.dataset_code.trim(), form.isNew);
    } catch (e) {
      if (e instanceof ApiError && e.detail && typeof e.detail === "object") {
        const mm = (e.detail as { missing_macros?: unknown }).missing_macros;
        if (Array.isArray(mm)) {
          setMissingMacros(mm.map((x) => String(x)));
        }
      }
      setDrawerErr(e instanceof Error ? e.message : "保存数据集失败");
    } finally {
      setBusy(false);
    }
  };

  const runDryRun = async (execute: boolean) => {
    const isContractBinding = form.intake_mode === "table_mapping" && Boolean(form.contract_code.trim());
    let targetSql = form.sql_template.trim();
    let targetOutputs = form.outputs;

    if (form.intake_mode === "table_mapping" && !isContractBinding) {
      const compiled = await compileMappingPreview();
      if (!compiled) return;
      targetSql = compiled.sql_template;
      targetOutputs = compiled.outputs;
    } else if (!isContractBinding && !targetSql) {
      setDrawerErr("请先填写 SQL 模板后再校验/试跑");
      return;
    }

    setBusy(true);
    setDrawerErr("");
    setMissingMacros([]);
    setSandboxOpen(true);
    try {
      const bodyPayload = isContractBinding
        ? {
            ds_code: form.ds_code,
            contract_code: form.contract_code.trim(),
            select_fields: form.select_fields,
            contract_filters: form.contract_filters.filter((f) => f.field.trim()),
            contract_order_by: form.contract_order_by,
            contract_limit_rows: form.contract_limit_rows,
            calc_spec: isBillingContract ? form.calc_spec : null,
            params: sandboxParams,
            execute,
            apply_output_mapping: applyOutputMap,
            max_rows: maxRows
          }
        : {
            ds_code: form.ds_code,
            sql_template: targetSql,
            params: sandboxParams,
            execute,
            apply_output_mapping: applyOutputMap,
            max_rows: maxRows,
            field_mapping: { outputs: targetOutputs, is_xml: form.is_xml }
          };

      const res = await apiFetch<DryRunResult>("/api/v1/his-bridge/datasets/dry-run", {
        method: "POST",
        body: JSON.stringify(bodyPayload)
      });
      setDryRunRes(res);
      if (isContractBinding && res.expanded_sql) {
        onChange((prev) => ({ ...prev, sql_template: res.expanded_sql }));
      }
      if (Array.isArray(res.detected_params) && res.detected_params.length > 0) {
        setSandboxParams((prev) => {
          const next = { ...prev };
          for (const pname of res.detected_params || []) {
            if (!(pname in next)) next[pname] = "";
          }
          return next;
        });
      }
      setSandboxView(execute ? "table" : "sql");
      setDrawerMsg(
        isContractBinding
          ? execute
            ? `契约模式试跑成功，返回 ${res.row_count} 行 (${res.latency_ms}ms)`
            : `契约原生 SQL 编译校验通过（参数 ${res.detected_params?.length ?? 0} 个）`
          : execute
            ? `实时试跑成功，返回 ${res.row_count} 行 (${res.latency_ms}ms)`
            : `宏展开校验通过（解析 ${res.resolved_macros?.length ?? 0} 个宏 / ${res.detected_params?.length ?? 0} 个参数）`
      );
    } catch (e) {
      if (e instanceof ApiError && e.detail && typeof e.detail === "object") {
        const mm = (e.detail as { missing_macros?: unknown }).missing_macros;
        if (Array.isArray(mm)) setMissingMacros(mm.map((x) => String(x)));
      }
      setDrawerErr(e instanceof Error ? e.message : "试跑失败");
    } finally {
      setBusy(false);
    }
  };

  const insertMacroToken = (token: string) => {
    if (!token) return;
    const snippet = `&&${token}&&`;
    const el = sqlRef.current;
    if (!el) {
      onChange((p) => ({ ...p, sql_template: `${p.sql_template}\n${snippet}` }));
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextVal = el.value.slice(0, start) + snippet + el.value.slice(end);
    onChange((p) => ({ ...p, sql_template: nextVal }));
    setMacroInsertVar("");
  };

  const extractSqlParams = () => {
    const cleaned = form.sql_template
      .replace(/\/\*[\s\S]*?\*\//g, " ")
      .replace(/--[^\r\n]*/g, " ")
      .replace(/'(?:''|[^'])*'/g, "''");
    const matches: string[] = [];
    for (const m of cleaned.matchAll(/(?<!:):([A-Za-z_][A-Za-z0-9_]*)|(?<![A-Za-z0-9_@])@([A-Za-z0-9_\u4e00-\u9fff]+)/g)) {
      const tok = m[1] || m[2];
      if (tok) matches.push(tok);
    }
    const unique = Array.from(new Set(matches));
    const existing = new Set(form.params.map((p) => p.param));
    const added = unique
      .filter((name) => !existing.has(name))
      .map((name, idx) => ({
        param: name,
        std_item: "",
        desc: "",
        seq: form.params.length + idx + 1,
        required: true,
        default_value: ""
      }));
    if (added.length > 0) {
      onChange((p) => ({ ...p, params: [...p.params, ...added] }));
      setSandboxParams((prev) => {
        const next = { ...prev };
        for (const a of added) {
          if (!(a.param in next)) next[a.param] = "";
        }
        return next;
      });
      setDrawerMsg(`已从 SQL 提取 ${added.length} 个新参数（含 @参数 / :param）`);
    } else {
      setDrawerMsg("未发现尚未录入的 @参数 / :param");
    }
  };

  const importDryRunColumns = () => {
    const cols = dryRunRes?.columns || [];
    if (!cols.length) return;
    const existing = new Set(form.outputs.map((o) => o.column.toLowerCase()));
    const added = cols
      .filter((c) => !existing.has(c.toLowerCase()))
      .map((c) => ({ column: c, std_item: "", desc: "" }));
    onChange((p) => ({ ...p, outputs: [...p.outputs, ...added] }));
    setDrawerMsg(`已导入 ${added.length} 个输出列名`);
  };

  return (
    <div className="hub-drawer-backdrop" onClick={handleRequestClose}>
      <div className="hub-drawer" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="hub-drawer-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 15.5 }}>
                {form.isNew ? "新建数据接入通道" : form.dataset_name || form.dataset_code}
              </strong>
              {!form.isNew && <code>{form.dataset_code}</code>}
              {isDirty && <span className="pill pill-amber">未保存修改</span>}
              {isLocked && (
                <span className="pill pill-blue">
                  <Lock size={11} /> 系统预置基线
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              支持 3 层 &amp;&amp;宏&amp;&amp; SQL、多级分类树、@参数 绑定与实时试跑验证
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
              <span className="toggle">
                <input
                  type="checkbox"
                  checked={form.is_enabled}
                  onChange={(e) => onChange((p) => ({ ...p, is_enabled: e.target.checked }))}
                />
                <span className="toggle-slider" />
              </span>
              {form.is_enabled ? "已启用" : "停用中"}
            </label>
            <button type="button" className="btn btn-sm" onClick={handleRequestClose}>
              <X size={14} /> 关闭
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="hub-drawer-body">
          {/* Feedback */}
          {(drawerErr || drawerMsg) && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 9,
                border: `1px solid ${drawerErr ? "#fecaca" : "#6ee7b7"}`,
                background: drawerErr ? "#fef2f2" : "#ecfdf5",
                color: drawerErr ? "#dc2626" : "#059669",
                fontSize: 12.5,
                display: "flex",
                flexDirection: "column",
                gap: 6
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {drawerErr ? <AlertTriangle size={14} /> : <Check size={14} />}
                  {drawerErr || drawerMsg}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDrawerErr("");
                    setDrawerMsg("");
                  }}
                  style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
                >
                  <X size={13} />
                </button>
              </div>
              {missingMacros.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600 }}>快速补录宏：</span>
                  {missingMacros.map((m) => (
                    <button
                      key={m}
                      type="button"
                      className="code-chip"
                      style={{ fontSize: 11, background: "#fff", borderColor: "#fca5a5" }}
                      onClick={() => onQuickFixMacro(m)}
                    >
                      <Plus size={10} /> &amp;&amp;{m}&amp;&amp;
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isLocked && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 9,
                background: "#eff6ff",
                border: "1px solid #bfdbfe",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                fontSize: 12.5
              }}
            >
              <span>当前为系统内置基础数据集。如需按院内定制表改造，建议克隆后修改，避免覆盖标准基线。</span>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void onCloneAsCustom(form.dataset_code)}
              >
                <Copy size={12} /> 克隆为院内定制
              </button>
            </div>
          )}

          {/* Section 1: Basic Attribution & Category */}
          <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 11 }}>
            <strong style={{ fontSize: 13.5 }}>1. 基础归属与分类挂载</strong>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>数据集名称 *</div>
                <input
                  className="input"
                  value={form.dataset_name}
                  onChange={(e) => onChange((p) => ({ ...p, dataset_name: e.target.value }))}
                  placeholder="如：住院收费明细同步"
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>数据集编码 *</div>
                <input
                  className="input"
                  disabled={!form.isNew}
                  value={form.dataset_code}
                  onChange={(e) => onChange((p) => ({ ...p, dataset_code: e.target.value }))}
                  placeholder="如：DS_IPD_FEE_01"
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>所属数据源 *</div>
                <select
                  className="select"
                  value={form.ds_code}
                  onChange={(e) => onChange((p) => ({ ...p, ds_code: e.target.value }))}
                >
                  <option value="LOCAL_VIGIL">平台本库 (vigilagent) (local)</option>
                  {datasources.map((d) => (
                    <option key={d.ds_code} value={d.ds_code}>
                      {d.ds_name} ({d.db_type})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.3fr 1fr", gap: 10 }}>
              <div style={{ fontSize: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 3 }}>
                  <span style={{ color: "var(--text-sub)" }}>所属数据集分类</span>
                  <button
                    type="button"
                    style={{
                      border: 0,
                      background: "transparent",
                      color: "var(--primary)",
                      fontSize: 11.5,
                      cursor: "pointer",
                      padding: 0
                    }}
                    onClick={() => setQuickCatOpen((v) => !v)}
                  >
                    + 快速新建分类
                  </button>
                </div>
                {!quickCatOpen ? (
                  <select
                    className="select"
                    value={form.category_code}
                    onChange={(e) => onChange((p) => ({ ...p, category_code: e.target.value }))}
                  >
                    <option value="">（未归类）</option>
                    {activeCategories.map((c) => (
                      <option key={c.category_code} value={c.category_code}>
                        {"—".repeat(Math.max(0, c.level - 1))} {c.category_name} ({c.category_code})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="input"
                      value={quickCatName}
                      onChange={(e) => setQuickCatName(e.target.value)}
                      placeholder={
                        form.category_code ? "在当前选中分类下新增子分类..." : "新建顶级分类名称..."
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => void handleCreateQuickCategory()}
                    >
                      创建
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setQuickCatOpen(false)}>
                      取消
                    </button>
                  </div>
                )}
              </div>

              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>免宏契约模板（字段自动对齐）</div>
                <select
                  className="select"
                  value={form.domain}
                  onChange={(e) => handleDomainChange(e.target.value)}
                >
                  {domains.map((d) => (
                    <option key={d.code} value={d.code}>
                      {d.name} → {d.target_table}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.2fr 1fr 1fr", gap: 10, alignItems: "end" }}>
              <div style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 4 }}>就诊范围</div>
                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {(hubSchema?.visit_scopes || [
                    { code: "20", label: "住院" },
                    { code: "10", label: "门诊" },
                    { code: "12", label: "急诊" },
                    { code: "30", label: "预出院" },
                    { code: "ALL", label: "全院" }
                  ]).map((vs) => {
                    const tokens = (form.visit_scope || "").split(",").map((x) => x.trim());
                    const active = tokens.includes(vs.code);
                    return (
                      <button
                        key={vs.code}
                        type="button"
                        className={`filter-chip ${active ? "active" : ""}`}
                        style={{ padding: "3px 9px", fontSize: 11.5 }}
                        onClick={() => toggleVisitScopeToken(vs.code)}
                      >
                        {vs.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>查询拓扑角色</div>
                <select
                  className="select"
                  value={form.query_role}
                  onChange={(e) => onChange((p) => ({ ...p, query_role: e.target.value }))}
                >
                  {(hubSchema?.query_roles || []).map((qr) => (
                    <option key={qr.code} value={qr.code}>
                      {qr.label} · {qr.desc}
                    </option>
                  ))}
                </select>
              </label>

              {form.query_role !== "primary" ? (
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>挂载主数据集</div>
                  <select
                    className="select"
                    value={form.parent_dataset_code}
                    onChange={(e) => onChange((p) => ({ ...p, parent_dataset_code: e.target.value }))}
                  >
                    <option value="">无父数据集</option>
                    {allDatasets
                      .filter((d) => d.dataset_code !== form.dataset_code)
                      .slice(0, 100)
                      .map((d) => (
                        <option key={d.dataset_code} value={d.dataset_code}>
                          {d.dataset_name} ({d.dataset_code})
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6, cursor: "pointer", paddingBottom: 6 }}>
                  <input
                    type="checkbox"
                    checked={form.is_xml}
                    onChange={(e) => onChange((p) => ({ ...p, is_xml: e.target.checked }))}
                  />
                  返回正文含 XML/HTML（同步时自动清洗文本）
                </label>
              )}
            </div>
          </div>

          {/* Section 2: 2-Mode Studio (宏模式 vs 契约模式) */}
          <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <strong style={{ fontSize: 13.5 }}>
                2. 数据接入模式（{form.intake_mode === "table_mapping" ? "契约模式 · 零宏结构化查数" : "宏模式 · 自定义宏 SQL"}）
              </strong>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                {form.has_legacy_backup && (
                  <span className="pill pill-blue" style={{ fontSize: 11 }}>
                    已保留宏模板备份（可回滚）
                  </span>
                )}
                {activeDomainMeta && (
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    业务域：{activeDomainMeta.name} (<code>{activeDomainMeta.target_table}</code>)
                  </span>
                )}
              </div>
            </div>

            <div className="hub-mode-tabs">
              {modeOptions.map((md) => {
                const isMacroTab = md.code === "legacy_macro";
                const hasSavedCfg = isMacroTab
                  ? Boolean(form.macro_config?.sql_template || form.has_legacy_backup || (form.intake_mode === "legacy_macro" && form.sql_template))
                  : Boolean(form.contract_config?.contract_code || form.contract_code);
                return (
                  <button
                    key={md.code}
                    type="button"
                    className={`hub-mode-card ${form.intake_mode === md.code ? "active" : ""}`}
                    onClick={() => handleSwitchMode(md.code as "legacy_macro" | "table_mapping")}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-main)" }}>{md.label}</div>
                      {hasSavedCfg && (
                        <span className={`pill ${form.intake_mode === md.code ? "pill-blue" : "pill-gray"}`} style={{ fontSize: 10 }}>
                          {form.intake_mode === md.code ? "当前启用" : "已保留配置"}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2, lineHeight: 1.35 }}>
                      {md.desc}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* MODE A: CONTRACT MODE (契约模式) */}
            {form.intake_mode === "table_mapping" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {/* 1. Standard Contract Selector & Summary */}
                <div
                  style={{
                    background: "var(--bg-subtle)",
                    border: "1px solid var(--border-soft)",
                    borderRadius: 9,
                    padding: 12,
                    display: "grid",
                    gap: 10
                  }}
                >
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "end" }}>
                    <label style={{ fontSize: 12 }}>
                      <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>
                        绑定标准基础契约 *（来自「契约映射」定义与物理表配置）
                      </div>
                      <select
                        className="select"
                        value={form.contract_code}
                        onChange={(e) => handleContractSelect(e.target.value)}
                      >
                        <option value="">-- 请选择标准契约 --</option>
                        <optgroup label="临床核心契约">
                          {contracts
                            .filter((c) => c.category === "clinical")
                            .map((c) => (
                              <option key={c.contract_code} value={c.contract_code}>
                                {c.name} ({c.contract_code}) · {c.configured ? `已绑定 ${c.mapping?.source_table}` : "未绑定物理表"}
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="组织同步契约">
                          {contracts
                            .filter((c) => c.category === "org_sync")
                            .map((c) => (
                              <option key={c.contract_code} value={c.contract_code}>
                                {c.name} ({c.contract_code}) · {c.configured ? `已绑定 ${c.mapping?.source_table}` : "未绑定物理表"}
                              </option>
                            ))}
                        </optgroup>
                        {contracts.some((c) => c.category !== "clinical" && c.category !== "org_sync") && (
                          <optgroup label="自定义扩展契约">
                            {contracts
                              .filter((c) => c.category !== "clinical" && c.category !== "org_sync")
                              .map((c) => (
                                <option key={c.contract_code} value={c.contract_code}>
                                  {c.name} ({c.contract_code}) · {c.configured ? `已绑定 ${c.mapping?.source_table}` : "未绑定物理表"}
                                </option>
                              ))}
                          </optgroup>
                        )}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy || !form.contract_code}
                      onClick={() => void compileContractPreview()}
                    >
                      <Sparkles size={12} /> 编译生成契约 SQL
                    </button>
                  </div>

                  {selectedContract && (
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: 8,
                        paddingTop: 6,
                        borderTop: "1px dashed var(--border)"
                      }}
                    >
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 11.5 }}>
                        <span className={`pill ${selectedContract.configured ? "pill-green" : "pill-amber"}`}>
                          {selectedContract.configured ? `物理主表: ${selectedContract.mapping?.source_table}` : "未绑定物理表"}
                        </span>
                        <span className="pill pill-blue">
                          索引键: {selectedContract.index_keys.length > 0 ? selectedContract.index_keys.join(", ") : "无"}
                        </span>
                        <span className="pill pill-purple">
                          已映射字段 {Object.values(selectedContract.mapping?.columns || {}).filter(Boolean).length}/
                          {selectedContract.fields.length}
                        </span>
                        <span className="pill pill-gray">
                          元数据项 {selectedContract.metadata_mappings?.length ?? 0} 个
                        </span>
                      </div>
                      {!selectedContract.configured && (
                        <span style={{ fontSize: 11.5, color: "#b45309", fontWeight: 600 }}>
                          请先前往「契约映射 (免宏)」页签为该契约绑定物理表与列映射
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* 2. Contract Query Filters */}
                {selectedContract && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                        查询过滤条件 ({form.contract_filters.length} · 优先使用索引键以避免全表扫)
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const mappedCols = Object.keys(selectedContract.mapping?.columns || {});
                          const defField = selectedContract.index_keys[0] || mappedCols[0] || selectedContract.fields[0]?.name || "";
                          onChange((p) => ({
                            ...p,
                            contract_filters: [
                              ...p.contract_filters,
                              {
                                field: defField,
                                op: "=",
                                param: defField,
                                required: true,
                                default_value: "",
                                desc: selectedContract.fields.find((f) => f.name === defField)?.label || defField
                              }
                            ]
                          }));
                        }}
                      >
                        <Plus size={12} /> 添加查询条件
                      </button>
                    </div>

                    {form.contract_filters.map((flt: ContractFilterRule, idx: number) => {
                      const isConst = Boolean(flt.is_const) || (flt.const_value !== undefined && flt.const_value !== null);
                      const constStr = Array.isArray(flt.const_value)
                        ? flt.const_value.join(", ")
                        : String(flt.const_value ?? "");
                      return (
                        <div
                          key={idx}
                          style={{
                            display: "grid",
                            gridTemplateColumns: "1.2fr 78px 66px 1fr 1fr auto 28px",
                            gap: 6,
                            alignItems: "center"
                          }}
                        >
                          <select
                            className="select"
                            style={{ padding: "4px 6px", fontSize: 12 }}
                            value={flt.field}
                            onChange={(e) => {
                              const fName = e.target.value;
                              const lbl = selectedContract.fields.find((f) => f.name === fName)?.label || fName;
                              onChange((p) => {
                                const next = [...p.contract_filters];
                                next[idx] = {
                                  ...next[idx],
                                  field: fName,
                                  param: isConst ? "" : next[idx].param || fName,
                                  desc: lbl
                                };
                                return { ...p, contract_filters: next };
                              });
                            }}
                          >
                            <option value="">选择契约字段...</option>
                            {selectedContract.fields.map((cf) => {
                              const isMapped = Boolean(selectedContract.mapping?.columns?.[cf.name]);
                              const isIdx = selectedContract.index_keys.includes(cf.name);
                              return (
                                <option key={cf.name} value={cf.name} disabled={selectedContract.configured && !isMapped}>
                                  {cf.label} ({cf.name}){isIdx ? " [索引]" : ""}{selectedContract.configured && !isMapped ? " [未映射]" : ""}
                                </option>
                              );
                            })}
                          </select>
                          <select
                            className="select"
                            style={{ padding: "4px 6px", fontSize: 12 }}
                            value={flt.op}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.contract_filters];
                                next[idx] = { ...next[idx], op: e.target.value };
                                return { ...p, contract_filters: next };
                              })
                            }
                          >
                            {["=", "!=", ">", ">=", "<", "<=", "LIKE", "IN"].map((op) => (
                              <option key={op} value={op}>
                                {op}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className={`filter-chip ${isConst ? "active" : ""}`}
                            style={{ fontSize: 11, padding: "4px 6px", justifyContent: "center" }}
                            title="切换绑定参数或固定常量过滤"
                            onClick={() =>
                              onChange((p) => {
                                const next = [...p.contract_filters];
                                if (isConst) {
                                  next[idx] = {
                                    ...next[idx],
                                    is_const: false,
                                    const_value: undefined,
                                    param: next[idx].field || "param",
                                    required: true
                                  };
                                } else {
                                  next[idx] = {
                                    ...next[idx],
                                    is_const: true,
                                    const_value: next[idx].default_value || "",
                                    param: "",
                                    required: false
                                  };
                                }
                                return { ...p, contract_filters: next };
                              })
                            }
                          >
                            {isConst ? "常量" : "参数"}
                          </button>
                          {isConst ? (
                            <input
                              className="input"
                              style={{ padding: "4px 8px", fontSize: 12, gridColumn: "span 2" }}
                              value={constStr}
                              onChange={(e) =>
                                onChange((p) => {
                                  const next = [...p.contract_filters];
                                  next[idx] = { ...next[idx], is_const: true, const_value: e.target.value };
                                  return { ...p, contract_filters: next };
                                })
                              }
                              placeholder={flt.op === "IN" ? "常量值逗号分隔，如 首次病程记录,日常病程记录" : "固定常量过滤值，如 %白细胞%"}
                            />
                          ) : (
                            <>
                              <input
                                className="input"
                                style={{ padding: "4px 8px", fontSize: 12, fontFamily: "monospace" }}
                                value={flt.param}
                                onChange={(e) =>
                                  onChange((p) => {
                                    const next = [...p.contract_filters];
                                    next[idx] = { ...next[idx], param: e.target.value };
                                    return { ...p, contract_filters: next };
                                  })
                                }
                                placeholder="绑定参数名如 visit_no"
                              />
                              <input
                                className="input"
                                style={{ padding: "4px 8px", fontSize: 12 }}
                                value={flt.default_value || ""}
                                onChange={(e) =>
                                  onChange((p) => {
                                    const next = [...p.contract_filters];
                                    next[idx] = { ...next[idx], default_value: e.target.value };
                                    return { ...p, contract_filters: next };
                                  })
                                }
                                placeholder="沙箱默认测试值"
                              />
                            </>
                          )}
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, cursor: isConst ? "not-allowed" : "pointer", opacity: isConst ? 0.45 : 1 }}>
                            <input
                              type="checkbox"
                              disabled={isConst}
                              checked={!isConst && (flt.required ?? true)}
                              onChange={(e) =>
                                onChange((p) => {
                                  const next = [...p.contract_filters];
                                  next[idx] = { ...next[idx], required: e.target.checked };
                                  return { ...p, contract_filters: next };
                                })
                              }
                            />
                            必填
                          </label>
                          <button
                            type="button"
                            className="cat-icon-btn"
                            style={{ color: "var(--danger)" }}
                            onClick={() =>
                              onChange((p) => ({
                                ...p,
                                contract_filters: p.contract_filters.filter((_, i) => i !== idx)
                              }))
                            }
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 3. Select Fields & Metadata Mapping Output Projection */}
                {selectedContract && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                        输出字段与元数据标准投影 (
                        {form.select_fields.length === 0
                          ? "当前：全部已映射字段"
                          : `已选 ${form.select_fields.length} 个字段子集`}
                        )
                      </span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className={`filter-chip ${form.select_fields.length === 0 ? "active" : ""}`}
                          style={{ fontSize: 11.5, padding: "3px 9px" }}
                          onClick={() => onChange((p) => ({ ...p, select_fields: [] }))}
                        >
                          全部输出
                        </button>
                        <button
                          type="button"
                          className={`filter-chip ${form.select_fields.length > 0 ? "active" : ""}`}
                          style={{ fontSize: 11.5, padding: "3px 9px" }}
                          onClick={() => {
                            if (form.select_fields.length === 0) {
                              const mapped = Object.entries(selectedContract.mapping?.columns || {})
                                .filter(([, col]) => Boolean(col))
                                .map(([k]) => k);
                              onChange((p) => ({
                                ...p,
                                select_fields: mapped.length > 0 ? mapped : selectedContract.fields.map((f) => f.name)
                              }));
                            }
                          }}
                        >
                          自定义子集
                        </button>
                      </div>
                    </div>

                    {form.select_fields.length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "8px 10px", background: "#f8fafc", borderRadius: 8, border: "1px solid var(--border-soft)" }}>
                        {selectedContract.fields.map((cf) => {
                          const isMapped = !selectedContract.configured || Boolean(selectedContract.mapping?.columns?.[cf.name]);
                          const checked = form.select_fields.includes(cf.name);
                          return (
                            <label
                              key={cf.name}
                              className={`pill-toggle ${checked ? "active-blue" : ""}`}
                              style={{ opacity: isMapped ? 1 : 0.45 }}
                            >
                              <input
                                type="checkbox"
                                style={{ display: "none" }}
                                disabled={!isMapped}
                                checked={checked}
                                onChange={(e) => {
                                  const next = e.target.checked
                                    ? [...form.select_fields, cf.name]
                                    : form.select_fields.filter((x) => x !== cf.name);
                                  onChange((p) => ({ ...p, select_fields: next }));
                                }}
                              />
                              {checked && <Check size={11} />}
                              <span>{cf.label}</span>
                              <code style={{ fontSize: 10.5 }}>{cf.name}</code>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    <div style={{ maxHeight: 165, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>契约字段</th>
                            <th>物理列表达式</th>
                            <th>标准数据项 (std_item)</th>
                            <th>输出别名</th>
                            <th>转换规则</th>
                          </tr>
                        </thead>
                        <tbody>
                          {selectedContract.fields
                            .filter((cf) => form.select_fields.length === 0 || form.select_fields.includes(cf.name))
                            .map((cf) => {
                              const phys = selectedContract.mapping?.columns?.[cf.name] || "-";
                              const metaRule = (selectedContract.metadata_mappings || []).find((m) => m.field_name === cf.name);
                              return (
                                <tr key={cf.name}>
                                  <td>
                                    <span>{cf.label}</span>{" "}
                                    <code style={{ fontSize: 11, color: "var(--text-muted)" }}>{cf.name}</code>
                                  </td>
                                  <td>
                                    <code style={{ fontSize: 11 }}>{phys}</code>
                                  </td>
                                  <td>
                                    <code style={{ fontSize: 11, color: "var(--primary)" }}>
                                      {metaRule?.std_item || cf.std_item || "-"}
                                    </code>
                                  </td>
                                  <td style={{ fontSize: 11.5 }}>{metaRule?.output_alias || cf.name}</td>
                                  <td>
                                    <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                                      {metaRule?.transform || "none"}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* 4. Billing Context Assembler Calc Spec (only for charge_item_ip / charge_item_op) */}
                {selectedContract && isBillingContract && (
                  <div
                    style={{
                      background: "#f0f9ff",
                      border: "1px solid #bae6fd",
                      borderRadius: 9,
                      padding: 12,
                      display: "grid",
                      gap: 10
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                      <strong style={{ fontSize: 12.5, color: "#0369a1" }}>
                        费用融合计算规格（BillingContextAssembler · 结构化费用聚合）
                      </strong>
                      <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                        Decimal 严格精度 · 零 float
                      </span>
                    </div>

                    {(() => {
                      const cs = form.calc_spec || defaultBillingCalcSpec();
                      const patchSpec = (upd: Partial<typeof cs>) =>
                        onChange((p) => ({ ...p, calc_spec: { ...(p.calc_spec || defaultBillingCalcSpec()), ...upd } }));
                      return (
                        <>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                            <label style={{ fontSize: 11.5 }}>
                              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>时间窗 (time_window)</div>
                              <select
                                className="select"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cs.time_window}
                                onChange={(e) => patchSpec({ time_window: e.target.value })}
                              >
                                {BILLING_TIME_WINDOWS.map((tw) => (
                                  <option key={tw.value} value={tw.value}>
                                    {tw.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label style={{ fontSize: 11.5 }}>
                              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>项目范围 (item_scope)</div>
                              <select
                                className="select"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cs.item_scope}
                                onChange={(e) => patchSpec({ item_scope: e.target.value })}
                              >
                                {BILLING_ITEM_SCOPES.map((sc) => (
                                  <option key={sc.value} value={sc.value}>
                                    {sc.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label style={{ fontSize: 11.5 }}>
                              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>监管环节 (monitor_mode)</div>
                              <select
                                className="select"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cs.monitor_mode}
                                onChange={(e) => patchSpec({ monitor_mode: e.target.value })}
                              >
                                <option value="1">默认/在院核查 (1)</option>
                                <option value="10">事前审核截断 (10)</option>
                              </select>
                            </label>
                            <label style={{ fontSize: 11.5 }}>
                              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>费用时间基准</div>
                              <select
                                className="select"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={cs.bill_time_basis}
                                onChange={(e) => patchSpec({ bill_time_basis: e.target.value })}
                              >
                                <option value="1">记账时间 (bill_time)</option>
                                <option value="2">执行时间 (exec_time)</option>
                              </select>
                            </label>
                          </div>

                          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 12 }}>
                            {[
                              { key: "insur_only", label: "仅医保可报项目" },
                              { key: "require_insur_network", label: "校验有效医保在院登记 (iar32!=2)" },
                              { key: "surgery_only", label: "仅限手术费用范围" },
                              { key: "compound_anesthesia_only", label: "仅限复合麻醉项目" },
                              { key: "include_current_items", label: "融合当前待审核项目 (current_items)" },
                              { key: "dedup_by_data_id", label: "按 data_id 与历史计费去重" }
                            ].map((opt) => (
                              <label key={opt.key} style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(cs[opt.key as keyof typeof cs])}
                                  onChange={(e) => patchSpec({ [opt.key]: e.target.checked })}
                                />
                                {opt.label}
                              </label>
                            ))}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                )}

                {/* 5. Ordering, Limit & Compiled SQL Preview */}
                {selectedContract && (
                  <div style={{ display: "grid", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                        <select
                          className="select"
                          style={{ width: 155, padding: "4px 6px", fontSize: 12 }}
                          value={form.contract_order_by?.field || ""}
                          onChange={(e) => {
                            const f = e.target.value;
                            onChange((p) => ({
                              ...p,
                              contract_order_by: f ? { field: f, direction: p.contract_order_by?.direction || "DESC" } : null
                            }));
                          }}
                        >
                          <option value="">默认不排序</option>
                          {selectedContract.fields.map((cf) => (
                            <option key={cf.name} value={cf.name}>
                              排序: {cf.label} ({cf.name})
                            </option>
                          ))}
                        </select>
                        {form.contract_order_by?.field && (
                          <select
                            className="select"
                            style={{ width: 82, padding: "4px 6px", fontSize: 12 }}
                            value={form.contract_order_by.direction}
                            onChange={(e) =>
                              onChange((p) => ({
                                ...p,
                                contract_order_by: p.contract_order_by
                                  ? { ...p.contract_order_by, direction: e.target.value === "ASC" ? "ASC" : "DESC" }
                                  : null
                              }))
                            }
                          >
                            <option value="DESC">DESC</option>
                            <option value="ASC">ASC</option>
                          </select>
                        )}
                        <input
                          className="input"
                          type="number"
                          min={1}
                          max={20000}
                          style={{ width: 115, padding: "4px 8px", fontSize: 12 }}
                          value={form.contract_limit_rows ?? ""}
                          onChange={(e) =>
                            onChange((p) => ({
                              ...p,
                              contract_limit_rows: e.target.value ? Number(e.target.value) : null
                            }))
                          }
                          placeholder="行数上限 (可选)"
                        />
                      </div>

                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setCompiledPreviewOpen((v) => !v)}
                      >
                        <Code2 size={12} /> {compiledPreviewOpen ? "收起编译 SQL" : "查看生成原生 SQL"}
                      </button>
                    </div>

                    {Object.keys(contractParamTypes).length > 0 && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                        <span style={{ color: "var(--text-muted)" }}>索引参数强类型：</span>
                        {Object.entries(contractParamTypes).map(([k, t]) => (
                          <span key={k} className="pill pill-blue" style={{ fontSize: 11 }}>
                            {k}: {t}
                          </span>
                        ))}
                      </div>
                    )}

                    {compiledPreviewOpen && (
                      <pre
                        style={{
                          margin: 0,
                          padding: "10px 12px",
                          background: "#0f172a",
                          color: "#e2e8f0",
                          borderRadius: 8,
                          fontSize: 12,
                          overflowX: "auto"
                        }}
                      >
                        {form.sql_template || "（点击「编译生成契约 SQL」后展示零宏原生 SQL）"}
                      </pre>
                    )}
                  </div>
                )}

                {/* Legacy Single-Table Mapping Fallback (when no contract_code bound) */}
                {!form.contract_code && (
                  <div style={{ borderTop: "1px dashed var(--border)", paddingTop: 8 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setLegacyMappingOpen((v) => !v)}
                    >
                      {legacyMappingOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                      高级：单表直连映射模式（无需预置契约，兼容自定义单表映射）
                    </button>

                    {legacyMappingOpen && (
                      <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 12 }}>
                        <div
                          style={{
                            background: "var(--bg-subtle)",
                            border: "1px solid var(--border-soft)",
                            borderRadius: 9,
                            padding: 10,
                            display: "flex",
                            flexDirection: "column",
                            gap: 8
                          }}
                        >
                          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                            <input
                              className="input"
                              style={{ width: 170, fontSize: 12 }}
                              value={tableKw}
                              onChange={(e) => setTableKw(e.target.value)}
                              placeholder="按表名关键字嗅探..."
                            />
                            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void introspectTables()}>
                              <Database size={12} /> 嗅探库表
                            </button>
                            <div style={{ flex: 1, minWidth: 200 }}>
                              <input
                                className="input"
                                list="introspect-table-list"
                                value={form.mapping_spec.source_table}
                                onChange={(e) =>
                                  onChange((p) => ({
                                    ...p,
                                    mapping_spec: { ...p.mapping_spec, source_table: e.target.value }
                                  }))
                                }
                                placeholder="HIS 源表或视图名（如 public.charge_item）"
                              />
                              <datalist id="introspect-table-list">
                                {tables.map((t) => (
                                  <option key={t.full_name} value={t.full_name}>
                                    {t.table_type}
                                  </option>
                                ))}
                              </datalist>
                            </div>
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={busy}
                              onClick={() => void introspectTableColumns()}
                            >
                              <Sparkles size={12} /> 嗅探列并自动对齐
                            </button>
                          </div>
                          {introspectErr && <div style={{ fontSize: 11.5, color: "#b45309" }}>{introspectErr}</div>}
                        </div>

                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 600 }}>字段对齐表（院内列名 → VigilAgent 标准字段）</span>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button type="button" className="btn btn-sm" onClick={seedCanonicalFieldsToMapping}>
                                <Wand2 size={12} /> 载入域标准字段
                              </button>
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() =>
                                  onChange((p) => ({
                                    ...p,
                                    mapping_spec: {
                                      ...p.mapping_spec,
                                      column_mappings: [
                                        ...p.mapping_spec.column_mappings,
                                        { source_col: "", std_item: "", alias: "", desc: "" }
                                      ]
                                    }
                                  }))
                                }
                              >
                                <Plus size={12} /> 添加映射行
                              </button>
                            </div>
                          </div>

                          <datalist id="introspect-col-list">
                            {columns.map((c) => (
                              <option key={c.column_name} value={c.column_name}>
                                {c.data_type} {c.comment}
                              </option>
                            ))}
                          </datalist>

                          <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                            <table>
                              <thead>
                                <tr>
                                  <th>院内源列名</th>
                                  <th>标准契约字段 (std_item)</th>
                                  <th>中文说明</th>
                                  <th style={{ width: 52 }}>删</th>
                                </tr>
                              </thead>
                              <tbody>
                                {form.mapping_spec.column_mappings.map((row, idx) => (
                                  <tr key={idx}>
                                    <td>
                                      <input
                                        className="input"
                                        list="introspect-col-list"
                                        style={{ padding: "4px 8px", fontSize: 12 }}
                                        value={row.source_col}
                                        onChange={(e) =>
                                          onChange((p) => {
                                            const next = [...p.mapping_spec.column_mappings];
                                            next[idx] = { ...next[idx], source_col: e.target.value };
                                            return { ...p, mapping_spec: { ...p.mapping_spec, column_mappings: next } };
                                          })
                                        }
                                        placeholder="例如 item_code / zyh"
                                      />
                                    </td>
                                    <td>
                                      <input
                                        className="input"
                                        list="std-feature-list"
                                        style={{ padding: "4px 8px", fontSize: 12 }}
                                        value={row.std_item}
                                        onChange={(e) =>
                                          onChange((p) => {
                                            const next = [...p.mapping_spec.column_mappings];
                                            next[idx] = { ...next[idx], std_item: e.target.value };
                                            return { ...p, mapping_spec: { ...p.mapping_spec, column_mappings: next } };
                                          })
                                        }
                                        placeholder="如 STD_ITEM_CODE"
                                      />
                                    </td>
                                    <td>
                                      <input
                                        className="input"
                                        style={{ padding: "4px 8px", fontSize: 12 }}
                                        value={row.desc || ""}
                                        onChange={(e) =>
                                          onChange((p) => {
                                            const next = [...p.mapping_spec.column_mappings];
                                            next[idx] = { ...next[idx], desc: e.target.value };
                                            return { ...p, mapping_spec: { ...p.mapping_spec, column_mappings: next } };
                                          })
                                        }
                                      />
                                    </td>
                                    <td>
                                      <button
                                        type="button"
                                        className="cat-icon-btn"
                                        style={{ color: "var(--danger)" }}
                                        onClick={() =>
                                          onChange((p) => ({
                                            ...p,
                                            mapping_spec: {
                                              ...p.mapping_spec,
                                              column_mappings: p.mapping_spec.column_mappings.filter((_, i) => i !== idx)
                                            }
                                          }))
                                        }
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>

                        <div>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                            <span style={{ fontSize: 12.5, fontWeight: 600 }}>安全过滤条件（自动生成 `:param` 绑定参数）</span>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() =>
                                onChange((p) => ({
                                  ...p,
                                  mapping_spec: {
                                    ...p.mapping_spec,
                                    filters: [
                                      ...p.mapping_spec.filters,
                                      { column: "", op: "=", param: "", std_item: "", desc: "", required: true, default_value: "" }
                                    ]
                                  }
                                }))
                              }
                            >
                              <Plus size={12} /> 添加条件
                            </button>
                          </div>
                          {form.mapping_spec.filters.map((flt: MappingFilterRule, idx: number) => (
                            <div
                              key={idx}
                              style={{
                                display: "grid",
                                gridTemplateColumns: "1fr 82px 1fr 1fr 28px",
                                gap: 6,
                                marginBottom: 6,
                                alignItems: "center"
                              }}
                            >
                              <input
                                className="input"
                                list="introspect-col-list"
                                style={{ padding: "4px 8px", fontSize: 12 }}
                                value={flt.column}
                                onChange={(e) =>
                                  onChange((p) => {
                                    const next = [...p.mapping_spec.filters];
                                    next[idx] = { ...next[idx], column: e.target.value };
                                    return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                                  })
                                }
                                placeholder="源表列名 (如 visit_no)"
                              />
                              <select
                                className="select"
                                style={{ padding: "4px 6px", fontSize: 12 }}
                                value={flt.op}
                                onChange={(e) =>
                                  onChange((p) => {
                                    const next = [...p.mapping_spec.filters];
                                    next[idx] = { ...next[idx], op: e.target.value };
                                    return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                                  })
                                }
                              >
                                {["=", "!=", ">", ">=", "<", "<=", "LIKE", "IN"].map((op) => (
                                  <option key={op} value={op}>
                                    {op}
                                  </option>
                                ))}
                              </select>
                              <input
                                className="input"
                                style={{ padding: "4px 8px", fontSize: 12 }}
                                value={flt.param}
                                onChange={(e) =>
                                  onChange((p) => {
                                    const next = [...p.mapping_spec.filters];
                                    next[idx] = { ...next[idx], param: e.target.value };
                                    return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                                  })
                                }
                                placeholder="参数名 (如 visit_no)"
                              />
                              <input
                                className="input"
                                style={{ padding: "4px 8px", fontSize: 12 }}
                                value={flt.default_value || ""}
                                onChange={(e) =>
                                  onChange((p) => {
                                    const next = [...p.mapping_spec.filters];
                                    next[idx] = { ...next[idx], default_value: e.target.value };
                                    return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                                  })
                                }
                                placeholder="沙箱默认测试值"
                              />
                              <button
                                type="button"
                                className="cat-icon-btn"
                                style={{ color: "var(--danger)" }}
                                onClick={() =>
                                  onChange((p) => ({
                                    ...p,
                                    mapping_spec: {
                                      ...p.mapping_spec,
                                      filters: p.mapping_spec.filters.filter((_, i) => i !== idx)
                                    }
                                  }))
                                }
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          ))}
                        </div>

                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <button type="button" className="btn btn-sm" onClick={() => setCompiledPreviewOpen((v) => !v)}>
                            <Code2 size={12} /> {compiledPreviewOpen ? "收起编译 SQL" : "查看生成的 SQL"}
                          </button>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={busy}
                            onClick={() => void compileMappingPreview()}
                          >
                            <Sparkles size={12} /> 编译生成参数化 SQL
                          </button>
                        </div>

                        {compiledPreviewOpen && (
                          <pre
                            style={{
                              margin: 0,
                              padding: "10px 12px",
                              background: "#0f172a",
                              color: "#e2e8f0",
                              borderRadius: 8,
                              fontSize: 12,
                              overflowX: "auto"
                            }}
                          >
                            {form.sql_template || "（点击「编译生成参数化 SQL」后展示）"}
                          </pre>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* MODE B: MACRO MODE (宏模式) */}
            {form.intake_mode === "legacy_macro" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="sql-studio">
                  <div className="sql-studio-bar">
                    <span>宏模板与参数化只读 SQL（支持 3 层 &amp;&amp;宏&amp;&amp; 递归展开、@中文参数 与 :param）</span>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                      <select
                        className="select"
                        style={{ padding: "3px 6px", fontSize: 11.5, width: 210, background: "#1e293b", color: "#e2e8f0", borderColor: "#334155" }}
                        value={macroInsertVar}
                        onChange={(e) => {
                          const v = e.target.value;
                          setMacroInsertVar(v);
                          if (v) insertMacroToken(v);
                        }}
                      >
                        <option value="">+ 插入 3 层宏变量...</option>
                        <optgroup label="L1 · CTE 骨架宏">
                          {macros
                            .filter((m) => m.is_enabled && m.macro_type === "1")
                            .map((m) => (
                              <option key={m.var_name} value={m.var_name}>
                                &&{m.var_name}&&
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="L2 · 关联与条件片段">
                          {macros
                            .filter((m) => m.is_enabled && m.macro_type === "2")
                            .map((m) => (
                              <option key={m.var_name} value={m.var_name}>
                                &&{m.var_name}&&
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="L3 · 表/字段原子宏">
                          {macros
                            .filter((m) => m.is_enabled && m.macro_type === "3")
                            .map((m) => (
                              <option key={m.var_name} value={m.var_name}>
                                &&{m.var_name}&&
                              </option>
                            ))}
                        </optgroup>
                        <optgroup label="系统内置安全宏">
                          {macros
                            .filter((m) => m.is_enabled && !["1", "2", "3"].includes(m.macro_type))
                            .map((m) => (
                              <option key={m.var_name} value={m.var_name}>
                                &&{m.var_name}&&
                              </option>
                            ))}
                        </optgroup>
                      </select>
                      <button
                        type="button"
                        className="floating-btn-ghost"
                        style={{ padding: "3px 8px", fontSize: 11.5 }}
                        onClick={extractSqlParams}
                      >
                        提取参数
                      </button>
                      <button
                        type="button"
                        className="floating-btn-ghost"
                        style={{ padding: "3px 8px", fontSize: 11.5 }}
                        disabled={busy}
                        onClick={() => void runDryRun(false)}
                      >
                        展开宏预览
                      </button>
                    </div>
                  </div>
                  <textarea
                    ref={sqlRef}
                    className="sql-textarea"
                    style={{ minHeight: 200 }}
                    value={form.sql_template}
                    onChange={(e) => onChange((p) => ({ ...p, sql_template: e.target.value }))}
                    placeholder="SELECT v2.vaj25 FROM &&费用_明细数据_表&& WHERE v2.vaa07 = @就诊标识_In"
                  />
                </div>

                {/* Outputs mapping table */}
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>标准输出字段映射 ({form.outputs.length})</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onChange((p) => ({ ...p, outputs: [...p.outputs, { column: "", std_item: "", desc: "" }] }))
                      }
                    >
                      <Plus size={11} /> 添加输出列
                    </button>
                  </div>
                  {form.outputs.length > 0 && (
                    <div style={{ maxHeight: 150, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>原始列名</th>
                            <th>标准数据项 (std_item)</th>
                            <th>说明</th>
                            <th style={{ width: 42 }}>删</th>
                          </tr>
                        </thead>
                        <tbody>
                          {form.outputs.map((o, idx) => (
                            <tr key={idx}>
                              <td>
                                <input
                                  className="input"
                                  style={{ padding: "3px 7px", fontSize: 12 }}
                                  value={o.column}
                                  onChange={(e) =>
                                    onChange((p) => {
                                      const next = [...p.outputs];
                                      next[idx] = { ...next[idx], column: e.target.value };
                                      return { ...p, outputs: next };
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  className="input"
                                  list="std-feature-list"
                                  style={{ padding: "3px 7px", fontSize: 12 }}
                                  value={o.std_item}
                                  onChange={(e) =>
                                    onChange((p) => {
                                      const next = [...p.outputs];
                                      next[idx] = { ...next[idx], std_item: e.target.value };
                                      return { ...p, outputs: next };
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  className="input"
                                  style={{ padding: "3px 7px", fontSize: 12 }}
                                  value={o.desc}
                                  onChange={(e) =>
                                    onChange((p) => {
                                      const next = [...p.outputs];
                                      next[idx] = { ...next[idx], desc: e.target.value };
                                      return { ...p, outputs: next };
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="cat-icon-btn"
                                  style={{ color: "var(--danger)" }}
                                  onClick={() =>
                                    onChange((p) => ({ ...p, outputs: p.outputs.filter((_, i) => i !== idx) }))
                                  }
                                >
                                  <Trash2 size={12} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Section 3: Collapsible Live Sandbox */}
          <div className="card" style={{ padding: 14 }}>
            <div
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", cursor: "pointer" }}
              onClick={() => setSandboxOpen((v) => !v)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {sandboxOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <strong style={{ fontSize: 13.5 }}>3. 交互式只读试跑沙箱</strong>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }} onClick={(e) => e.stopPropagation()}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, color: "var(--text-sub)" }}>
                  <input
                    type="checkbox"
                    checked={applyOutputMap}
                    onChange={(e) => setApplyOutputMap(e.target.checked)}
                  />
                  应用标准字段投影
                </label>
                <input
                  className="input"
                  type="number"
                  min={1}
                  max={200}
                  style={{ width: 64, padding: "3px 6px", fontSize: 12 }}
                  value={maxRows}
                  onChange={(e) => setMaxRows(Number(e.target.value) || 20)}
                />
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void runDryRun(false)}>
                  仅校验
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void runDryRun(true)}>
                  <Play size={12} /> 实时试跑
                </button>
              </div>
            </div>

            {sandboxOpen && (
              <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="sandbox-param-grid">
                  {(form.params.length > 0
                    ? form.params
                    : [{ param: "visit_no", std_item: "STD_VISIT_NO", desc: "住院号", required: false, default_value: "ZY20260001" }]
                  ).map((p) => (
                    <div key={p.param} className="sandbox-param-field">
                      <div className="sandbox-param-label">
                        <span className="sandbox-param-desc">{p.desc || p.param}</span>
                        <code style={{ fontSize: 11 }}>{p.param}</code>
                      </div>
                      <input
                        className="input"
                        style={{ padding: "5px 8px", fontSize: 12 }}
                        value={sandboxParams[p.param] ?? ""}
                        onChange={(e) => setSandboxParams((prev) => ({ ...prev, [p.param]: e.target.value }))}
                        placeholder={p.default_value || `输入 ${p.param}`}
                      />
                    </div>
                  ))}
                </div>

                {dryRunRes && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                        <span className="pill pill-green">
                          {dryRunRes.executed ? `返回 ${dryRunRes.row_count} 行` : "语法校验通过"}
                        </span>
                        <span className="tabular" style={{ color: "var(--text-muted)" }}>
                          耗时 {dryRunRes.latency_ms ?? 0}ms
                        </span>
                      </div>
                      <div style={{ display: "flex", gap: 6 }}>
                        {(dryRunRes.columns?.length || 0) > 0 && (
                          <button type="button" className="btn btn-sm" onClick={importDryRunColumns}>
                            导入列名到映射
                          </button>
                        )}
                        <button
                          type="button"
                          className={`filter-chip ${sandboxView === "table" ? "active" : ""}`}
                          onClick={() => setSandboxView("table")}
                        >
                          结果表
                        </button>
                        <button
                          type="button"
                          className={`filter-chip ${sandboxView === "sql" ? "active" : ""}`}
                          onClick={() => setSandboxView("sql")}
                        >
                          实际 SQL
                        </button>
                      </div>
                    </div>

                    {((dryRunRes.resolved_macros?.length || 0) > 0 || (dryRunRes.detected_params?.length || 0) > 0) && (
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5, background: "#f8fafc", padding: "6px 8px", borderRadius: 7, border: "1px solid var(--border-soft)" }}>
                        {(dryRunRes.resolved_macros?.length || 0) > 0 && (
                          <span style={{ color: "var(--text-sub)" }}>
                            已展开宏 ({dryRunRes.resolved_macros!.length})：
                            {dryRunRes.resolved_macros!.slice(0, 8).map((m) => (
                              <code key={m} style={{ marginRight: 4, fontSize: 11 }}>
                                &amp;&amp;{m}&amp;&amp;
                              </code>
                            ))}
                            {dryRunRes.resolved_macros!.length > 8 && `…等`}
                          </span>
                        )}
                        {(dryRunRes.detected_params?.length || 0) > 0 && (
                          <span style={{ color: "var(--primary)" }}>
                            检测参数 ({dryRunRes.detected_params!.length})：{dryRunRes.detected_params!.join(", ")}
                          </span>
                        )}
                      </div>
                    )}

                    {sandboxView === "sql" ? (
                      <pre
                        style={{
                          margin: 0,
                          padding: 10,
                          background: "#0f172a",
                          color: "#e2e8f0",
                          borderRadius: 8,
                          fontSize: 11.5,
                          maxHeight: 200,
                          overflow: "auto"
                        }}
                      >
                        {dryRunRes.expanded_sql}
                      </pre>
                    ) : dryRunRes.rows.length > 0 ? (
                      <div style={{ maxHeight: 220, overflow: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                        <table>
                          <thead>
                            <tr>
                              {(dryRunRes.columns || Object.keys(dryRunRes.rows[0])).map((col) => (
                                <th key={col}>{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {dryRunRes.rows.map((r, ridx) => (
                              <tr key={ridx}>
                                {(dryRunRes.columns || Object.keys(r)).map((col) => (
                                  <td key={col}>{r[col] == null ? "-" : String(r[col])}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "8px 0" }}>
                        {dryRunRes.executed ? "查询成功，但当前参数下暂无匹配记录" : "只读 SQL 展开校验通过"}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="hub-drawer-footer">
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            数据源：<strong>{form.ds_code || "-"}</strong> · 参数 {form.params.length} · 输出 {form.outputs.length}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={handleRequestClose}>
              取消
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleSave()}>
              <Save size={13} /> {form.isNew ? "创建并启用" : "保存配置"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
