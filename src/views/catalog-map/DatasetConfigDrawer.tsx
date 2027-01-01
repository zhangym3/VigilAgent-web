import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  Lock,
  Plus,
  Save,
  X
} from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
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
  serializeFormSnapshot
} from "./hisBridgeTypes";
import { StepBasicInfo } from "./dataset-wizard/StepBasicInfo";
import { StepQueryLogic } from "./dataset-wizard/StepQueryLogic";
import { StepVerifySandbox } from "./dataset-wizard/StepVerifySandbox";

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
  onOpenContracts?: () => void;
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

type WizardStep = 1 | 2 | 3;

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
  onFeedback,
  onOpenContracts
}) => {
  const { federation } = useModules();
  const [activeStep, setActiveStep] = useState<WizardStep>(1);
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
  const [sandboxParams, setSandboxParams] = useState<Record<string, string>>({});
  const [applyOutputMap, setApplyOutputMap] = useState(true);
  const [maxRows, setMaxRows] = useState(20);
  const [dryRunRes, setDryRunRes] = useState<DryRunResult | null>(null);
  const [sandboxView, setSandboxView] = useState<"table" | "sql">("table");

  const isDirty = useMemo(() => serializeFormSnapshot(form) !== baselineSnapshot, [form, baselineSnapshot]);

  const selectedContract = useMemo(
    () => contracts.find((c) => c.contract_code === form.contract_code) || null,
    [contracts, form.contract_code]
  );
  const isBillingContract = form.contract_code === "charge_item_ip" || form.contract_code === "charge_item_op";

  const domains: DomainSchemaMeta[] = hubSchema?.domains || [];
  const activeDomainMeta = useMemo(
    () => domains.find((d) => d.code === form.domain) || domains[0] || null,
    [domains, form.domain]
  );

  const activeCategories = useMemo(() => categories.filter((c) => c.is_active), [categories]);

  const step1Done = Boolean(form.dataset_name.trim() && form.dataset_code.trim());
  const step2Done =
    form.intake_mode === "table_mapping"
      ? Boolean((form.contract_code.trim() && selectedContract?.configured !== false) || form.mapping_spec.source_table.trim())
      : Boolean(form.sql_template.trim() && form.ds_code.trim());
  const step3Done = Boolean(dryRunRes?.readonly_valid);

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
    setQuickCatOpen(false);
    setQuickCatName("");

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
      setActiveStep(3);
      void runDryRun(false);
    } else {
      setActiveStep(1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.dataset_code, form.isNew, autoRunOnOpen]);

  if (!open) return null;

  const isLocked = form.is_builtin && !form.isNew;

  const handleRequestClose = () => {
    if (isDirty && !window.confirm("当前配置有未保存的修改，确定放弃修改并关闭抽屉吗？")) return;
    onClose();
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
    setDrawerMsg(`已加载「${activeDomainMeta.name}」的 ${additions.length} 个标准字段`);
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
      setDrawerMsg("单表映射已编译为只读参数化 SQL");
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
    const defaultFilters: ContractFilterRule[] = firstKey
      ? [
          {
            field: firstKey,
            op: "=",
            param: firstKey,
            required: true,
            default_value: isIntKey ? "1001" : "",
            desc: firstField?.label || firstKey,
            is_const: false
          }
        ]
      : [];
    const nextCalcSpec =
      newCode === "charge_item_ip" || newCode === "charge_item_op" ? defaultBillingCalcSpec() : null;
    const nextDsCode = c?.ds_code || form.ds_code;
    const contractIsCodeTable = Boolean(
      c &&
        ((c.sync_purpose && c.sync_purpose !== "business") ||
          c.domain === "DOM_CATALOG" ||
          c.category === "org_sync")
    );

    onChange((prev) => ({
      ...prev,
      contract_code: newCode,
      ds_code: nextDsCode,
      select_fields: [],
      contract_filters: defaultFilters,
      contract_order_by: null,
      calc_spec: nextCalcSpec,
      is_code_table: prev.is_code_table_touched ? prev.is_code_table : contractIsCodeTable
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
      setDrawerErr(`契约「${c.name}」尚未在「HIS契约与ESB」页签绑定物理表与列映射`);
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
      setDrawerMsg("已切换至「自定义宏 SQL」（已保留原契约配置，保存后生效）");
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
            ? cCfg.contract_filters.map((f) => {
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
              })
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
      setDrawerMsg("已切换至「标准契约模式」（已保留原宏 SQL 配置，保存后生效）");
    }
  };

  const handleSave = async () => {
    if (!form.dataset_code.trim() || !form.dataset_name.trim()) {
      setActiveStep(1);
      setDrawerErr("请先填写数据集名称与数据集编码");
      return;
    }

    const isContractBinding = form.intake_mode === "table_mapping" && Boolean(form.contract_code.trim());
    const isLegacySingleMapping =
      form.intake_mode === "table_mapping" && !isContractBinding && Boolean(form.mapping_spec.source_table.trim());

    if (!isContractBinding && !form.ds_code.trim()) {
      setActiveStep(2);
      setDrawerErr("请选择所属数据源");
      return;
    }

    let sqlToSave = form.sql_template.trim();
    let paramsToSave = form.params;
    let outputsToSave = form.outputs;
    let dsCodeToSave = form.ds_code.trim();

    if (form.intake_mode === "table_mapping") {
      if (isContractBinding) {
        const compiled = await compileContractPreview();
        if (!compiled) {
          setActiveStep(2);
          return;
        }
        sqlToSave = compiled.sql_template;
        paramsToSave = compiled.params;
        outputsToSave = compiled.outputs;
        if (compiled.ds_code) dsCodeToSave = compiled.ds_code;
      } else if (isLegacySingleMapping) {
        const compiled = await compileMappingPreview();
        if (!compiled) {
          setActiveStep(2);
          return;
        }
        sqlToSave = compiled.sql_template;
        paramsToSave = compiled.params;
        outputsToSave = compiled.outputs;
      } else {
        setActiveStep(2);
        setDrawerErr("契约模式下请选择标准基础契约（或展开「兼容模式：单表直连映射」填写源表）");
        return;
      }
    } else if (!sqlToSave) {
      setActiveStep(2);
      setDrawerErr("自定义宏 SQL 模式下 SQL 模板不能为空");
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
        is_code_table: form.is_code_table_touched ? form.is_code_table : null,
        local_bound: form.local_bound,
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
      setDrawerErr("请先填写 SQL 模板后再校验或试跑");
      return;
    }

    setBusy(true);
    setDrawerErr("");
    setMissingMacros([]);
    setActiveStep(3);
    try {
      const bodyPayload = isContractBinding
        ? {
            ds_code: selectedContract?.ds_code || form.ds_code,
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
            ? `标准契约试跑成功，返回 ${res.row_count} 行 (${res.latency_ms}ms)`
            : `标准契约 SQL 编译校验通过（参数 ${res.detected_params?.length ?? 0} 个）`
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

  const insertMacroAtCursor = (token: string, el: HTMLTextAreaElement | null) => {
    if (!token) return;
    const snippet = `&&${token}&&`;
    if (!el) {
      onChange((p) => ({ ...p, sql_template: `${p.sql_template}\n${snippet}` }));
      return;
    }
    const start = el.selectionStart ?? el.value.length;
    const end = el.selectionEnd ?? el.value.length;
    const nextVal = el.value.slice(0, start) + snippet + el.value.slice(end);
    onChange((p) => ({ ...p, sql_template: nextVal }));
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
      setDrawerMsg(`已从 SQL 提取 ${added.length} 个新参数，并同步至下方「输入参数配置」表`);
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
    setDrawerMsg(`已导入 ${added.length} 个输出列名到输出字段映射表`);
  };

  const goStep = (target: WizardStep) => {
    setDrawerErr("");
    if (form.isNew && target > activeStep && activeStep === 1 && (!form.dataset_name.trim() || !form.dataset_code.trim())) {
      setDrawerMsg("提示：保存前别忘了补充「数据集名称」与「数据集编码」");
    }
    setActiveStep(target);
  };

  const steps: Array<{ num: WizardStep; title: string; sub: string; done: boolean }> = [
    { num: 1, title: "基础定位", sub: "名称、分类与就诊范围", done: step1Done },
    {
      num: 2,
      title: "取数口径",
      sub: form.intake_mode === "table_mapping" ? "标准契约与条件（推荐）" : "自定义宏 SQL 与参数",
      done: step2Done
    },
    { num: 3, title: "试跑与验证", sub: "语法校验与只读抽样", done: step3Done }
  ];

  const footerDsCode = selectedContract?.ds_code || form.ds_code;

  return (
    <div className="hub-drawer-backdrop" onClick={handleRequestClose}>
      <div className="hub-drawer ds-wizard-drawer" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="hub-drawer-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 15.5 }}>
                {form.isNew ? "新建声明式数据集" : form.dataset_name || form.dataset_code}
              </strong>
              {!form.isNew && <code>{form.dataset_code}</code>}
              {form.is_code_table && (
                <span className="ds-code-table-badge" title="码表 / 字典类数据集">
                  <BookMarked size={11} /> 码表数据集
                </span>
              )}
              {isDirty && <span className="pill pill-amber">未保存修改</span>}
              {isLocked && (
                <span className="pill pill-blue">
                  <Lock size={11} /> 系统内置基线
                </span>
              )}
            </div>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              {form.intake_mode === "table_mapping"
                ? "基于标准契约声明式配置查询条件与字段投影，自动编译只读 SQL"
                : "支持 3 层 &&宏&& 递归展开、参数绑定与实时试跑验证"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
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

        {/* 3-Step Wizard Navigation Bar */}
        <div className="ds-wizard-stepper">
          {steps.map((st, idx) => {
            const isActive = activeStep === st.num;
            const isDone = st.done && !isActive;
            return (
              <React.Fragment key={st.num}>
                <button
                  type="button"
                  className={`ds-wizard-step ${isActive ? "active" : ""} ${isDone ? "done" : ""}`}
                  onClick={() => goStep(st.num)}
                >
                  <span className="ds-step-num">{isDone ? <Check size={13} /> : st.num}</span>
                  <div style={{ textAlign: "left", minWidth: 0 }}>
                    <div className="ds-step-title">{st.title}</div>
                    <div className="ds-step-sub">{st.sub}</div>
                  </div>
                </button>
                {idx < steps.length - 1 && <div className="ds-step-connector" />}
              </React.Fragment>
            );
          })}
        </div>

        {/* Body */}
        <div className="hub-drawer-body">
          {/* Feedback Banner */}
          {(drawerErr || drawerMsg) && (
            <div
              style={{
                padding: "9px 12px",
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
              {missingMacros.length > 0 && activeStep !== 3 && (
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

          {activeStep === 1 && (
            <StepBasicInfo
              form={form}
              isLocked={isLocked}
              busy={busy}
              activeCategories={activeCategories}
              domains={domains}
              hubSchema={hubSchema}
              allDatasets={allDatasets}
              quickCatOpen={quickCatOpen}
              quickCatName={quickCatName}
              onChange={onChange}
              onCloneAsCustom={onCloneAsCustom}
              onToggleQuickCat={setQuickCatOpen}
              onQuickCatNameChange={setQuickCatName}
              onCreateQuickCategory={handleCreateQuickCategory}
              onToggleVisitScope={toggleVisitScopeToken}
              federationRole={federation.role}
            />
          )}

          {activeStep === 2 && (
            <StepQueryLogic
              form={form}
              busy={busy}
              datasources={datasources}
              contracts={contracts}
              macros={macros}
              activeDomainMeta={activeDomainMeta}
              tables={tables}
              columns={columns}
              tableKw={tableKw}
              introspectErr={introspectErr}
              contractParamTypes={contractParamTypes}
              legacyMappingOpen={legacyMappingOpen}
              compiledPreviewOpen={compiledPreviewOpen}
              onChange={onChange}
              onSwitchMode={handleSwitchMode}
              onContractSelect={handleContractSelect}
              onCompileContract={compileContractPreview}
              onCompileMapping={compileMappingPreview}
              onTableKwChange={setTableKw}
              onIntrospectTables={introspectTables}
              onIntrospectColumns={() => introspectTableColumns()}
              onSeedCanonicalFields={seedCanonicalFieldsToMapping}
              onToggleLegacyMapping={setLegacyMappingOpen}
              onToggleCompiledPreview={setCompiledPreviewOpen}
              onExtractSqlParams={extractSqlParams}
              onPreviewMacroExpand={() => runDryRun(false)}
              onInsertMacroAtCursor={insertMacroAtCursor}
              onOpenContracts={onOpenContracts}
            />
          )}

          {activeStep === 3 && (
            <StepVerifySandbox
              form={form}
              busy={busy}
              datasources={datasources}
              contracts={contracts}
              sandboxParams={sandboxParams}
              applyOutputMap={applyOutputMap}
              maxRows={maxRows}
              dryRunRes={dryRunRes}
              sandboxView={sandboxView}
              missingMacros={missingMacros}
              onSandboxParamChange={(param, val) => setSandboxParams((prev) => ({ ...prev, [param]: val }))}
              onToggleApplyOutputMap={setApplyOutputMap}
              onMaxRowsChange={setMaxRows}
              onSandboxViewChange={setSandboxView}
              onRunDryRun={runDryRun}
              onImportColumns={importDryRunColumns}
              onQuickFixMacro={onQuickFixMacro}
              onJumpStep={(st) => goStep(st)}
            />
          )}

          {/* Shared datalist for std_item inputs across Step 2 */}
          <datalist id="std-feature-list">
            {features.map((f) => (
              <option key={f.feature_code} value={f.feature_code}>
                {f.feature_name} ({f.data_type})
              </option>
            ))}
          </datalist>
        </div>

        {/* Footer */}
        <div className="hub-drawer-footer">
          <div style={{ fontSize: 12, color: "var(--text-muted)", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span className={`pill ${form.intake_mode === "table_mapping" ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
              {form.intake_mode === "table_mapping" ? "标准契约" : "宏 SQL"}
            </span>
            <span>
              数据源：<strong>{footerDsCode || "待定"}</strong>
            </span>
            <span>·</span>
            <span>参数 {form.params.length}</span>
            <span>·</span>
            <span>输出 {form.outputs.length}</span>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button type="button" className="btn btn-sm" onClick={handleRequestClose}>
              取消
            </button>
            {activeStep > 1 && (
              <button type="button" className="btn btn-sm" onClick={() => goStep((activeStep - 1) as WizardStep)}>
                <ArrowLeft size={13} /> 上一步
              </button>
            )}
            {activeStep < 3 && (
              <button type="button" className="btn btn-sm" onClick={() => goStep((activeStep + 1) as WizardStep)}>
                下一步 <ArrowRight size={13} />
              </button>
            )}
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleSave()}>
              <Save size={13} /> {form.isNew ? "创建并启用" : "保存配置"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
