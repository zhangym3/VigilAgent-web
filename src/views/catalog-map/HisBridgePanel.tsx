import React, { useCallback, useEffect, useMemo, useState } from "react";
import { copyToClipboard } from "../../lib/clipboard";
import {
  Activity,
  AlertTriangle,
  BookMarked,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  Database,
  Download,
  Edit3,
  FolderInput,
  Layers,
  Link2,
  Lock,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
  X
} from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { CategoryTreeSidebar } from "./CategoryTreeSidebar";
import { ContractMappingTab } from "./ContractMappingTab";
import { DatasetConfigDrawer } from "./DatasetConfigDrawer";
import {
  BatchDryRunResponse,
  CategoryTreeResponse,
  ContractItemResp,
  DataFeatureItem,
  DatasetFormState,
  DatasetItem,
  DatasourceFormState,
  DatasourceItem,
  DEFAULT_PORTS,
  emptyDatasetForm,
  ENGINE_META,
  formatVisitScope,
  getEngineColor,
  HubSchemaResponse,
  MacroItem,
  MODE_BADGE_META,
  normalizeDatasetMode,
  QUERY_ROLE_LABELS,
  serializeFormSnapshot,
  toDatasetForm
} from "./hisBridgeTypes";

interface DatasetListResp {
  total: number;
  items: DatasetItem[];
  facets?: {
    all_total: number;
    enabled_count: number;
    disabled_count: number;
    code_table_count?: number;
    non_code_table_count?: number;
    domains: Record<string, number>;
    modes: Record<string, number>;
  };
}

export const HisBridgePanel: React.FC<{
  externalSubTab?: "datasets" | "contracts" | "datasources" | "macros";
  onNavigateSubTab?: (tab: "datasets" | "contracts" | "datasources") => void;
  onOpenSettings?: (subMode: "patrol" | "emr" | "overview") => void;
}> = ({ externalSubTab, onNavigateSubTab, onOpenSettings }) => {
  const [subTab, setSubTab] = useState<"datasets" | "contracts" | "datasources" | "macros">(
    externalSubTab || "datasets"
  );
  useEffect(() => {
    if (externalSubTab) setSubTab(externalSubTab);
  }, [externalSubTab]);

  // Shared metadata & catalogs
  const [hubSchema, setHubSchema] = useState<HubSchemaResponse | null>(null);
  const [categoryTree, setCategoryTree] = useState<CategoryTreeResponse | null>(null);
  const [datasources, setDatasources] = useState<DatasourceItem[]>([]);
  const [macros, setMacros] = useState<MacroItem[]>([]);
  const [features, setFeatures] = useState<DataFeatureItem[]>([]);
  const [contracts, setContracts] = useState<ContractItemResp[]>([]);

  // Ledger state (server-side paginated)
  const [datasets, setDatasets] = useState<DatasetItem[]>([]);
  const [ledgerTotal, setLedgerTotal] = useState(0);
  const [facets, setFacets] = useState<DatasetListResp["facets"] | null>(null);
  const [allPrimaryCandidates, setAllPrimaryCandidates] = useState<DatasetItem[]>([]);

  // Filters & pagination
  const [selectedCategory, setSelectedCategory] = useState("");
  const [includeSubcats, setIncludeSubcats] = useState(true);
  const [dsFilter, setDsFilter] = useState("");
  const [modeFilter, setModeFilter] = useState("");
  const [scopeFilter, setScopeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "enabled" | "disabled">("all");
  const [codeTableFilter, setCodeTableFilter] = useState<"all" | "yes" | "no">("all");
  const [kw, setKw] = useState("");
  const [collapseChildren, setCollapseChildren] = useState(true);
  const [expandedParents, setExpandedParents] = useState<Record<string, boolean>>({});
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Datasource & Macro tab filters & pagination
  const [engineFilter, setEngineFilter] = useState("all");
  const [sourceKw, setSourceKw] = useState("");
  const [sourcePage, setSourcePage] = useState(1);
  const [sourcePageSize, setSourcePageSize] = useState(10);
  const [macroSourceFilter, setMacroSourceFilter] = useState<"all" | "custom" | "builtin">("all");
  const [macroLayerFilter, setMacroLayerFilter] = useState<"all" | "1" | "2" | "3" | "builtin">("all");
  const [macroKw, setMacroKw] = useState("");
  const [macroPage, setMacroPage] = useState(1);
  const [macroPageSize, setMacroPageSize] = useState(10);

  // Multi-select & Batch modals
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [batchMoveModal, setBatchMoveModal] = useState<{ category_code: string } | null>(null);
  const [batchDryRunModal, setBatchDryRunModal] = useState<BatchDryRunResponse | null>(null);

  // Config Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerAutoRun, setDrawerAutoRun] = useState(false);
  const [dsForm, setDsForm] = useState<DatasetFormState>(() => emptyDatasetForm(""));
  const [baselineSnap, setBaselineSnap] = useState(() => serializeFormSnapshot(emptyDatasetForm("")));

  // Datasource / Macro modals
  const [probeMap, setProbeMap] = useState<Record<string, { ok: boolean; latency_ms: number; error: string | null }>>({});
  const [sourceModal, setSourceModal] = useState<DatasourceFormState | null>(null);
  const [inlineProbeRes, setInlineProbeRes] = useState<{ ok: boolean; latency_ms: number; error: string | null } | null>(null);
  const [macroModal, setMacroModal] = useState<{
    isNew: boolean;
    var_name: string;
    code: string;
    macro_type: string;
    macro_script: string;
    memo: string;
    is_enabled: boolean;
  } | null>(null);
  const [macroPreviewRes, setMacroPreviewRes] = useState<{
    readonly_valid: boolean;
    expanded_sql: string;
    resolved_macros: string[];
    detected_params: string[];
  } | null>(null);

  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  const notify = useCallback((text: string, isError = false) => {
    if (isError) {
      setErr(text);
      setMsg("");
    } else {
      setMsg(text);
      setErr("");
    }
  }, []);

  const loadMetaAndSources = useCallback(async () => {
    type FeaturesApiResp =
      | DataFeatureItem[]
      | { canonical_fields?: Array<{ code: string; name: string; data_type: string }>; features?: DataFeatureItem[] };

    const [schemaRes, catRes, srcRes, macRes, featRes, indRes, candRes, contractRes] = await Promise.all([
      apiFetch<HubSchemaResponse>("/api/v1/his-bridge/hub/schema").catch(() => null),
      apiFetch<CategoryTreeResponse>("/api/v1/his-bridge/categories").catch(() => null),
      apiFetch<{ total: number; items: DatasourceItem[] }>("/api/v1/his-bridge/datasources"),
      apiFetch<{ total: number; items: MacroItem[] }>("/api/v1/his-bridge/macros").catch(() => ({
        total: 0,
        items: [] as MacroItem[]
      })),
      apiFetch<FeaturesApiResp>("/api/v1/rules/features?limit=250").catch(() => [] as DataFeatureItem[]),
      apiFetch<{ items?: Array<{ code: string; name: string; data_type?: string }> }>("/api/v1/rules/indicators?limit=1000").catch(() => ({
        items: [] as Array<{ code: string; name: string; data_type?: string }>
      })),
      apiFetch<DatasetListResp>("/api/v1/his-bridge/datasets?limit=300").catch(() => ({ total: 0, items: [] })),
      apiFetch<{ items?: ContractItemResp[] }>("/api/v1/his-bridge/contracts").catch(() => ({ items: [] as ContractItemResp[] }))
    ]);

    if (schemaRes) setHubSchema(schemaRes);
    if (catRes) setCategoryTree(catRes);
    setDatasources(Array.isArray(srcRes?.items) ? srcRes.items : []);
    setMacros(Array.isArray(macRes?.items) ? macRes.items : []);
    setAllPrimaryCandidates(Array.isArray(candRes?.items) ? candRes.items : []);
    setContracts(Array.isArray(contractRes?.items) ? contractRes.items : []);

    const featMap = new Map<string, DataFeatureItem>();
    if (Array.isArray(featRes)) {
      for (const f of featRes) if (f?.feature_code) featMap.set(f.feature_code, f);
    } else if (featRes && typeof featRes === "object") {
      for (const cf of featRes.canonical_fields || []) {
        if (cf?.code && !featMap.has(cf.code)) {
          featMap.set(cf.code, { feature_code: cf.code, feature_name: cf.name || cf.code, data_type: cf.data_type || "string" });
        }
      }
      for (const f of featRes.features || []) {
        if (f?.feature_code) featMap.set(f.feature_code, f);
      }
    }
    for (const it of indRes?.items || []) {
      if (it?.code) {
        featMap.set(it.code, {
          feature_code: it.code,
          feature_name: it.name || it.code,
          data_type: it.data_type || "string"
        });
      }
    }
    setFeatures(Array.from(featMap.values()));
  }, []);

  const loadDatasetsPage = useCallback(async () => {
    const params = new URLSearchParams();
    params.set("limit", String(pageSize));
    params.set("offset", String((page - 1) * pageSize));
    if (selectedCategory) params.set("category_code", selectedCategory);
    params.set("include_subcategories", includeSubcats ? "true" : "false");
    if (dsFilter) params.set("ds_code", dsFilter);
    if (modeFilter) params.set("intake_mode", modeFilter);
    if (scopeFilter) params.set("visit_scope", scopeFilter);
    if (statusFilter !== "all") params.set("status", statusFilter);
    if (codeTableFilter === "yes") params.set("is_code_table", "true");
    else if (codeTableFilter === "no") params.set("is_code_table", "false");
    if (kw.trim()) params.set("keyword", kw.trim());

    const res = await apiFetch<DatasetListResp>(`/api/v1/his-bridge/datasets?${params.toString()}`);
    setDatasets(Array.isArray(res.items) ? res.items : []);
    setLedgerTotal(res.total || 0);
    if (res.facets) setFacets(res.facets);
  }, [page, pageSize, selectedCategory, includeSubcats, dsFilter, modeFilter, scopeFilter, statusFilter, codeTableFilter, kw]);

  const refreshAll = useCallback(async () => {
    setErr("");
    try {
      await Promise.all([loadMetaAndSources(), loadDatasetsPage()]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载数据中心失败");
    }
  }, [loadMetaAndSources, loadDatasetsPage]);

  useEffect(() => {
    void loadMetaAndSources();
  }, [loadMetaAndSources]);

  useEffect(() => {
    void loadDatasetsPage().catch((e) => setErr(e instanceof Error ? e.message : "加载数据集列表失败"));
  }, [loadDatasetsPage]);

  // Reset to page 1 on filter changes
  useEffect(() => {
    setPage(1);
  }, [selectedCategory, includeSubcats, dsFilter, modeFilter, scopeFilter, statusFilter, codeTableFilter, kw, pageSize]);

  const totalPages = Math.max(1, Math.ceil(ledgerTotal / pageSize));
  const domainMap = useMemo(() => {
    const m = new Map<string, { name: string; short_name: string; color: string }>();
    for (const d of hubSchema?.domains || []) m.set(d.code, d);
    return m;
  }, [hubSchema]);

  const categoryNameMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of categoryTree?.items || []) m.set(c.category_code, c.category_name);
    return m;
  }, [categoryTree]);

  const sourceMap = useMemo(() => {
    const m = new Map<string, DatasourceItem>();
    for (const s of datasources) m.set(s.ds_code, s);
    return m;
  }, [datasources]);

  const contractMap = useMemo(() => {
    const m = new Map<string, ContractItemResp>();
    for (const c of contracts) m.set(c.contract_code, c);
    return m;
  }, [contracts]);

  const hasActiveFilters = Boolean(
    kw.trim() || dsFilter || modeFilter || scopeFilter || statusFilter !== "all" || codeTableFilter !== "all" || selectedCategory
  );

  const resetDatasetFilters = () => {
    setKw("");
    setDsFilter("");
    setModeFilter("");
    setScopeFilter("");
    setStatusFilter("all");
    setCodeTableFilter("all");
    setSelectedCategory("");
  };

  const formatSourceLabel = (code: string) =>
    code === "LOCAL_VIGIL" ? "平台本库 (vigilagent)" : (sourceMap.get(code)?.ds_name || code);
  const formatSourceType = (code: string) =>
    code === "LOCAL_VIGIL" ? "local" : (sourceMap.get(code)?.db_type || "-");

  const dsCountBySource = useMemo(() => {
    const map: Record<string, number> = {};
    for (const d of allPrimaryCandidates) map[d.ds_code] = (map[d.ds_code] || 0) + 1;
    return map;
  }, [allPrimaryCandidates]);

  // Group child queries under primary when collapseChildren is on
  const visibleRows = useMemo(() => {
    if (!collapseChildren) return datasets;
    const presentCodes = new Set(datasets.map((d) => d.dataset_code));
    return datasets.filter((d) => !d.parent_dataset_code || !presentCodes.has(d.parent_dataset_code));
  }, [datasets, collapseChildren]);

  const childrenByParent = useMemo(() => {
    const map: Record<string, DatasetItem[]> = {};
    for (const d of datasets) {
      if (d.parent_dataset_code) {
        (map[d.parent_dataset_code] ||= []).push(d);
      }
    }
    return map;
  }, [datasets]);

  const allTotal = facets?.all_total ?? ledgerTotal;
  const legacyMacroCount = useMemo(() => facets?.modes?.legacy_macro || 0, [facets]);
  const contractModeCount = useMemo(() => facets?.modes?.table_mapping || 0, [facets]);
  const enabledSourcesCount = useMemo(() => datasources.filter((d) => d.is_enabled).length, [datasources]);
  const openCircuitsCount = useMemo(() => datasources.filter((d) => d.circuit?.open).length, [datasources]);

  // Actions
  const openNewDataset = () => {
    const defaultDs = dsFilter || datasources.find((d) => d.is_enabled)?.ds_code || datasources[0]?.ds_code || "";
    const defCat = selectedCategory && selectedCategory !== "__UNCATEGORIZED__" ? selectedCategory : "";
    const blank = emptyDatasetForm(defaultDs, "DOM_BILLING", defCat);
    setDsForm(blank);
    setBaselineSnap(serializeFormSnapshot(blank));
    setDrawerAutoRun(false);
    setDrawerOpen(true);
  };

  const openEditDataset = (item: DatasetItem, autoRun = false) => {
    const next = toDatasetForm(item);
    setDsForm(next);
    setBaselineSnap(serializeFormSnapshot(next));
    setDrawerAutoRun(autoRun);
    setDrawerOpen(true);
  };

  const toggleDataset = async (item: DatasetItem) => {
    try {
      await apiFetch(`/api/v1/his-bridge/datasets/${encodeURIComponent(item.dataset_code)}/toggle`, {
        method: "POST",
        body: JSON.stringify({ is_enabled: !item.is_enabled })
      });
      notify(`数据集 ${item.dataset_name} 已${!item.is_enabled ? "启用" : "停用"}`);
      await refreshAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "切换状态失败", true);
    }
  };

  const cloneDataset = async (datasetCode: string) => {
    try {
      const cloned = await apiFetch<DatasetItem>(
        `/api/v1/his-bridge/datasets/${encodeURIComponent(datasetCode)}/clone`,
        { method: "POST", body: JSON.stringify({}) }
      );
      notify(`已克隆为新数据集 ${cloned.dataset_code}（草稿状态）`);
      await refreshAll();
      openEditDataset(cloned, false);
    } catch (e) {
      notify(e instanceof Error ? e.message : "克隆数据集失败", true);
    }
  };

  const deleteDataset = async (item: DatasetItem) => {
    if (!window.confirm(`确定删除数据集 ${item.dataset_name} (${item.dataset_code}) 吗？`)) return;
    try {
      await apiFetch(`/api/v1/his-bridge/datasets/${encodeURIComponent(item.dataset_code)}`, { method: "DELETE" });
      setSelectedCodes((prev) => prev.filter((c) => c !== item.dataset_code));
      notify(`已删除数据集 ${item.dataset_code}`);
      await refreshAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除数据集失败", true);
    }
  };

  // Batch handlers
  const allVisibleSelected =
    visibleRows.length > 0 && visibleRows.every((r) => selectedCodes.includes(r.dataset_code));

  const toggleSelectAllVisible = () => {
    const visibleCodes = visibleRows.map((r) => r.dataset_code);
    if (allVisibleSelected) {
      setSelectedCodes((prev) => prev.filter((c) => !visibleCodes.includes(c)));
    } else {
      setSelectedCodes((prev) => Array.from(new Set([...prev, ...visibleCodes])));
    }
  };

  const toggleRowSelect = (code: string) => {
    setSelectedCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const handleBatchToggle = async (isEnabled: boolean) => {
    if (!selectedCodes.length) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ updated: number }>("/api/v1/his-bridge/datasets/batch-toggle", {
        method: "POST",
        body: JSON.stringify({ dataset_codes: selectedCodes, is_enabled: isEnabled })
      });
      notify(`已批量${isEnabled ? "启用" : "停用"} ${res.updated} 个数据集`);
      await refreshAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量启停失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleBatchMoveCategory = async () => {
    if (!batchMoveModal || !selectedCodes.length) return;
    setBusy(true);
    try {
      const res = await apiFetch<{ updated: number }>("/api/v1/his-bridge/datasets/batch-move-category", {
        method: "POST",
        body: JSON.stringify({
          dataset_codes: selectedCodes,
          category_code: batchMoveModal.category_code || "__UNCATEGORIZED__"
        })
      });
      setBatchMoveModal(null);
      notify(`已将 ${res.updated} 个数据集迁移至目标分类`);
      await refreshAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量移动分类失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleBatchDryRun = async (execute: boolean) => {
    if (!selectedCodes.length) return;
    if (selectedCodes.length > 30) {
      notify("单次批量试跑最多支持 30 个数据集，请缩减勾选数量", true);
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<BatchDryRunResponse>("/api/v1/his-bridge/datasets/batch-dry-run", {
        method: "POST",
        body: JSON.stringify({ dataset_codes: selectedCodes, execute, params: { visit_no: "ZY20260001" }, max_rows: 5 })
      });
      setBatchDryRunModal(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量试跑失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleBatchSwitchMode = async (targetMode: "legacy_macro" | "table_mapping") => {
    if (!selectedCodes.length) return;
    setBusy(true);
    try {
      const res = await apiFetch<{
        switched_count: number;
        unchanged_count: number;
        skipped_count: number;
        skipped: Array<{ dataset_code: string; reason: string }>;
      }>("/api/v1/his-bridge/datasets/batch-switch-mode", {
        method: "POST",
        body: JSON.stringify({ dataset_codes: selectedCodes, target_mode: targetMode })
      });
      const label = targetMode === "table_mapping" ? "契约模式" : "宏模式";
      notify(
        `批量切换至「${label}」完成：切换 ${res.switched_count} 条，无需变更 ${res.unchanged_count} 条，跳过 ${res.skipped_count} 条`,
        res.skipped_count > 0 && res.switched_count === 0
      );
      await refreshAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量切换模式失败", true);
    } finally {
      setBusy(false);
    }
  };

  const exportSelectedJson = () => {
    const picked = datasets.filter((d) => selectedCodes.includes(d.dataset_code));
    const blob = new Blob([JSON.stringify({ exported_at: new Date().toISOString(), datasets: picked }, null, 2)], {
      type: "application/json"
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `vigilagent_datasets_${picked.length}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`已导出 ${picked.length} 个数据集配置包`);
  };

  // Datasource & Macro actions
  const filteredDatasources = useMemo(() => {
    const kwLow = sourceKw.trim().toLowerCase();
    return datasources.filter((d) => {
      if (engineFilter !== "all" && !d.db_type.toLowerCase().includes(engineFilter)) return false;
      if (!kwLow) return true;
      return (
        d.ds_code.toLowerCase().includes(kwLow) ||
        d.ds_name.toLowerCase().includes(kwLow) ||
        (d.conn_meta?.host || "").toLowerCase().includes(kwLow) ||
        (d.conn_meta?.database || "").toLowerCase().includes(kwLow)
      );
    });
  }, [datasources, engineFilter, sourceKw]);

  const filteredMacros = useMemo(() => {
    const kwLow = macroKw.trim().toLowerCase();
    return macros.filter((m) => {
      if (macroSourceFilter !== "all" && m.source !== macroSourceFilter) return false;
      if (macroLayerFilter !== "all" && m.macro_type !== macroLayerFilter) return false;
      if (!kwLow) return true;
      return (
        m.var_name.toLowerCase().includes(kwLow) ||
        (m.code || "").toLowerCase().includes(kwLow) ||
        m.macro_script.toLowerCase().includes(kwLow) ||
        (m.memo || "").toLowerCase().includes(kwLow)
      );
    });
  }, [macros, macroSourceFilter, macroLayerFilter, macroKw]);

  useEffect(() => {
    setMacroPage(1);
  }, [macroSourceFilter, macroLayerFilter, macroKw, macroPageSize]);

  useEffect(() => {
    setSourcePage(1);
  }, [engineFilter, sourceKw, sourcePageSize]);

  const pagedMacros = useMemo(() => {
    const safeTotalPages = Math.max(1, Math.ceil(filteredMacros.length / macroPageSize));
    const safePage = Math.min(macroPage, safeTotalPages);
    const start = (safePage - 1) * macroPageSize;
    return filteredMacros.slice(start, start + macroPageSize);
  }, [filteredMacros, macroPage, macroPageSize]);

  const pagedDatasources = useMemo(() => {
    const safeTotalPages = Math.max(1, Math.ceil(filteredDatasources.length / sourcePageSize));
    const safePage = Math.min(sourcePage, safeTotalPages);
    const start = (safePage - 1) * sourcePageSize;
    return filteredDatasources.slice(start, start + sourcePageSize);
  }, [filteredDatasources, sourcePage, sourcePageSize]);

  const probeSource = async (dsCode: string) => {
    try {
      const r = await apiFetch<{ ok: boolean; latency_ms: number; error: string | null }>(
        `/api/v1/his-bridge/datasources/${encodeURIComponent(dsCode)}/test`,
        { method: "POST" }
      );
      setProbeMap((prev) => ({ ...prev, [dsCode]: r }));
      notify(r.ok ? `${dsCode} 探活成功 (${r.latency_ms}ms)` : `${dsCode} 探活失败: ${r.error}`, !r.ok);
    } catch (e) {
      notify(e instanceof Error ? e.message : "数据源探活失败", true);
    }
  };

  const probeInlineSource = async () => {
    if (!sourceModal) return;
    setInlineProbeRes(null);
    try {
      const r = await apiFetch<{ ok: boolean; latency_ms: number; error: string | null }>(
        "/api/v1/his-bridge/datasources/test-inline",
        {
          method: "POST",
          body: JSON.stringify({
            ds_code: sourceModal.ds_code || "INLINE_PROBE",
            ds_name: sourceModal.ds_name || "探活测试",
            db_type: sourceModal.db_type,
            host: sourceModal.host,
            port: sourceModal.port,
            database: sourceModal.database,
            service_name: sourceModal.service_name,
            user: sourceModal.user,
            password: sourceModal.password,
            mongo_uri: sourceModal.mongo_uri || null,
            replica_set: sourceModal.replica_set || "",
            auth_source: sourceModal.auth_source || "",
            collection: sourceModal.collection || "",
            join_field: sourceModal.join_field || "",
            element_field: sourceModal.element_field || "",
            content_field: sourceModal.content_field || "",
            timeout_sec: sourceModal.timeout_sec
          })
        }
      );
      setInlineProbeRes(r);
    } catch (e) {
      notify(e instanceof Error ? e.message : "连接测试失败", true);
    }
  };

  const saveSourceModal = async () => {
    if (!sourceModal || !sourceModal.ds_code.trim() || !sourceModal.ds_name.trim()) {
      notify("请填写数据源编码与名称", true);
      return;
    }
    try {
      const body = {
        ds_code: sourceModal.ds_code.trim(),
        ds_name: sourceModal.ds_name.trim(),
        db_type: sourceModal.db_type,
        host: sourceModal.host.trim(),
        port: sourceModal.port,
        database: sourceModal.database.trim(),
        service_name: sourceModal.service_name.trim(),
        user: sourceModal.user.trim(),
        password: sourceModal.password || null,
        mongo_uri: sourceModal.mongo_uri ?? null,
        replica_set: (sourceModal.replica_set || "").trim(),
        auth_source: (sourceModal.auth_source || "").trim(),
        collection: (sourceModal.collection || "").trim(),
        join_field: (sourceModal.join_field || "").trim(),
        element_field: (sourceModal.element_field || "").trim(),
        content_field: (sourceModal.content_field || "").trim(),
        memo: sourceModal.memo.trim(),
        timeout_sec: Number(sourceModal.timeout_sec) || 10,
        is_enabled: sourceModal.is_enabled
      };
      if (sourceModal.isNew) {
        await apiFetch("/api/v1/his-bridge/datasources", { method: "POST", body: JSON.stringify(body) });
      } else {
        await apiFetch(`/api/v1/his-bridge/datasources/${encodeURIComponent(sourceModal.ds_code)}`, {
          method: "PUT",
          body: JSON.stringify(body)
        });
      }
      setSourceModal(null);
      setInlineProbeRes(null);
      notify(`数据源 ${body.ds_code} 保存成功`);
      await loadMetaAndSources();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存数据源失败", true);
    }
  };

  const toggleDatasource = async (ds: DatasourceItem) => {
    try {
      await apiFetch(`/api/v1/his-bridge/datasources/${encodeURIComponent(ds.ds_code)}/toggle`, {
        method: "POST",
        body: JSON.stringify({ is_enabled: !ds.is_enabled })
      });
      notify(`数据源 ${ds.ds_code} 已${!ds.is_enabled ? "启用" : "停用"}`);
      await loadMetaAndSources();
    } catch (e) {
      notify(e instanceof Error ? e.message : "切换数据源状态失败", true);
    }
  };

  const deleteDatasource = async (dsCode: string) => {
    if (!window.confirm(`确定删除数据源 ${dsCode} 吗？`)) return;
    try {
      await apiFetch(`/api/v1/his-bridge/datasources/${encodeURIComponent(dsCode)}`, { method: "DELETE" });
      notify(`已删除数据源 ${dsCode}`);
      await loadMetaAndSources();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除数据源失败", true);
    }
  };

  const resetCircuit = async (dsCode: string) => {
    try {
      await apiFetch(`/api/v1/his-bridge/datasources/${encodeURIComponent(dsCode)}/reset-circuit`, { method: "POST" });
      notify(`已重置 ${dsCode} 熔断器`);
      await loadMetaAndSources();
    } catch (e) {
      notify(e instanceof Error ? e.message : "重置熔断器失败", true);
    }
  };

  const saveMacroModal = async () => {
    if (!macroModal || !macroModal.var_name.trim() || !macroModal.macro_script.trim()) {
      notify("请填写宏变量名与展开脚本", true);
      return;
    }
    try {
      await apiFetch("/api/v1/his-bridge/macros", {
        method: "POST",
        body: JSON.stringify({
          var_name: macroModal.var_name.trim(),
          code: macroModal.code.trim() || null,
          macro_type: macroModal.macro_type || "1",
          macro_script: macroModal.macro_script.trim(),
          memo: macroModal.memo.trim(),
          is_enabled: macroModal.is_enabled
        })
      });
      setMacroModal(null);
      setMacroPreviewRes(null);
      notify(`宏变量 &&${macroModal.var_name.trim()}&& 保存成功`);
      await loadMetaAndSources();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存宏变量失败", true);
    }
  };

  const previewMacroModal = async () => {
    if (!macroModal || !macroModal.macro_script.trim()) {
      notify("请先输入宏 SQL 片段再预览", true);
      return;
    }
    try {
      const res = await apiFetch<{
        readonly_valid: boolean;
        expanded_sql: string;
        resolved_macros: string[];
        detected_params: string[];
      }>("/api/v1/his-bridge/macros/preview", {
        method: "POST",
        body: JSON.stringify({ macro_script: macroModal.macro_script.trim(), params: {} })
      });
      setMacroPreviewRes(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : "宏展开预览失败", true);
    }
  };

  const deleteMacro = async (varName: string) => {
    if (!window.confirm(`确定删除自定义宏 &&${varName}&& 吗？`)) return;
    try {
      await apiFetch(`/api/v1/his-bridge/macros/${encodeURIComponent(varName)}`, { method: "DELETE" });
      notify(`已删除宏变量 &&${varName}&&`);
      await loadMetaAndSources();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除宏变量失败", true);
    }
  };

  const copyText = (text: string, label: string) => {
    void copyToClipboard(text).then((ok) => {
      if (ok) {
        notify(`已复制${label}`);
      } else {
        notify(`复制失败，请手动选中：${text}`, true);
      }
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <datalist id="std-feature-list">
        {features.map((f) => (
          <option key={f.feature_code} value={f.feature_code}>
            {f.feature_name} ({f.data_type})
          </option>
        ))}
      </datalist>

      {/* Light v5 Summary & Utility Strip (single unified navigation lives in TopCommandBar) */}
      <div
        className="va-card"
        style={{
          padding: "10px 14px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {subTab === "datasets" && (
            <div style={{ paddingRight: 8, borderRight: "1px solid var(--border)" }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A", lineHeight: 1.2 }}>声明式数据集</div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1 }}>定义供规则与指标复用的只读取数口径</div>
            </div>
          )}
          <span className={`va-pill ${openCircuitsCount > 0 ? "va-pill-red" : "va-pill-emerald"}`}>
            数据源 {enabledSourcesCount}/{datasources.length}
          </span>
          <button
            type="button"
            className={`va-pill va-pill-sky ${modeFilter === "table_mapping" ? "ds-pill-active" : ""}`}
            style={{ cursor: "pointer", border: modeFilter === "table_mapping" ? "1px solid #0284c7" : undefined }}
            title="点击筛选标准契约数据集"
            onClick={() => {
              setSubTab("datasets");
              setModeFilter((prev) => (prev === "table_mapping" ? "" : "table_mapping"));
            }}
          >
            标准契约 {contractModeCount}
          </button>
          <button
            type="button"
            className={`va-pill va-pill-amber ${modeFilter === "legacy_macro" ? "ds-pill-active" : ""}`}
            style={{ cursor: "pointer", border: modeFilter === "legacy_macro" ? "1px solid #d97706" : undefined }}
            title="点击筛选自定义宏 SQL 数据集"
            onClick={() => {
              setSubTab("datasets");
              setModeFilter((prev) => (prev === "legacy_macro" ? "" : "legacy_macro"));
            }}
          >
            宏 SQL {legacyMacroCount}
          </button>
          <button
            type="button"
            className={`va-pill va-pill-indigo ${codeTableFilter === "yes" ? "ds-pill-active" : ""}`}
            style={{ cursor: "pointer", border: codeTableFilter === "yes" ? "1px solid #4f46e5" : undefined }}
            title="点击筛选码表数据集"
            onClick={() => {
              setSubTab("datasets");
              setCodeTableFilter((prev) => (prev === "yes" ? "all" : "yes"));
            }}
          >
            码表 {facets?.code_table_count ?? 0}
          </button>
          <span className="va-pill va-pill-slate">分类 {categoryTree?.total ?? 0}</span>
          <span className="va-pill va-pill-slate">启用 {facets?.enabled_count ?? 0}/{allTotal}</span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className={`va-btn va-btn-sm ${subTab === "macros" ? "va-btn-accent" : ""}`}
            title="管理兼容旧版 SQL 使用的 &&宏&& 变量字典"
            onClick={() => setSubTab(subTab === "macros" ? "datasets" : "macros")}
          >
            <Wand2 size={12} /> 宏变量字典 ({macros.length})
          </button>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => void refreshAll()}
          >
            <RefreshCw size={12} /> 刷新
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {(msg || err) && (
        <div
          className="card"
          style={{
            padding: "8px 14px",
            borderColor: err ? "#fecaca" : "#6ee7b7",
            background: err ? "var(--danger-soft)" : "#ecfdf5",
            color: err ? "var(--danger)" : "#059669",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            {err ? <AlertTriangle size={15} /> : <Check size={15} />}
            <span>{err || msg}</span>
          </div>
          <button
            onClick={() => {
              setErr("");
              setMsg("");
            }}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1: CANONICAL DATA HUB (LEGACY CATEGORY TREE + HIGH-DENSITY LEDGER) */}
      {/* ===================================================================== */}
      {subTab === "datasets" && (
        <>
          <div className="hub-split">
            {/* Left Collapsible Legacy Category Tree */}
            <CategoryTreeSidebar
              treeData={categoryTree}
              selectedCategory={selectedCategory}
              includeSubcategories={includeSubcats}
              onSelectCategory={(catCode) => setSelectedCategory(catCode)}
              onToggleIncludeSubcategories={setIncludeSubcats}
              onCategoriesChanged={refreshAll}
              onFeedback={notify}
            />

            {/* Right High-Density Paginated Ledger */}
            <div className="hub-ledger-wrap">
              {/* 2-Tier Filter Toolbar */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", flex: 1, minWidth: 260 }}>
                    <input
                      className="input"
                      style={{ flex: 1, minWidth: 220, maxWidth: 340, fontSize: 12.5, padding: "6px 10px" }}
                      value={kw}
                      onChange={(e) => setKw(e.target.value)}
                      placeholder="搜索名称 / 编码 / 指标码(如ADosedDay) / SQL..."
                    />
                    <div className="ds-seg-group" aria-label="按取数模式筛选">
                      {[
                        { value: "", label: "全部" },
                        { value: "table_mapping", label: "标准契约" },
                        { value: "legacy_macro", label: "宏 SQL" }
                      ].map((opt) => (
                        <button
                          key={opt.value || "all"}
                          type="button"
                          className={`ds-seg-btn ${modeFilter === opt.value ? "active" : ""}`}
                          onClick={() => setModeFilter(opt.value)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-sm" onClick={openNewDataset}>
                    <Plus size={13} /> 新建数据集
                  </button>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center" }}>
                    <select
                      className="select"
                      style={{ width: 158, fontSize: 12, padding: "4px 8px" }}
                      value={dsFilter}
                      onChange={(e) => setDsFilter(e.target.value)}
                    >
                      <option value="">全部数据源</option>
                      <option value="LOCAL_VIGIL">平台本库 (vigilagent)</option>
                      {datasources.map((d) => (
                        <option key={d.ds_code} value={d.ds_code}>
                          {d.ds_name}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      style={{ width: 108, fontSize: 12, padding: "4px 8px" }}
                      value={scopeFilter}
                      onChange={(e) => setScopeFilter(e.target.value)}
                    >
                      <option value="">全部范围</option>
                      <option value="20">住院</option>
                      <option value="10">门诊</option>
                      <option value="30">预出院</option>
                      <option value="ALL">全院</option>
                    </select>
                    <select
                      className="select"
                      style={{ width: 100, fontSize: 12, padding: "4px 8px" }}
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value as "all" | "enabled" | "disabled")}
                    >
                      <option value="all">全部状态</option>
                      <option value="enabled">仅启用</option>
                      <option value="disabled">仅停用</option>
                    </select>
                    <div className="ds-seg-group" role="group" aria-label="按是否是码表筛选">
                      {(
                        [
                          { value: "all", label: "全部" },
                          { value: "yes", label: "仅码表" },
                          { value: "no", label: "非码表" }
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.value}
                          type="button"
                          className={`ds-seg-btn ${
                            codeTableFilter === opt.value
                              ? opt.value === "yes"
                                ? "active-indigo"
                                : "active"
                              : ""
                          }`}
                          style={{ padding: "3px 9px", display: "inline-flex", alignItems: "center", gap: 4 }}
                          onClick={() => setCodeTableFilter(opt.value)}
                        >
                          {opt.value === "yes" && <BookMarked size={11} />}
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {hasActiveFilters && (
                      <button type="button" className="btn btn-sm" style={{ padding: "4px 9px", fontSize: 11.5 }} onClick={resetDatasetFilters}>
                        <RotateCcw size={11} /> 重置筛选
                      </button>
                    )}
                  </div>

                  <label style={{ fontSize: 12, color: "var(--text-sub)", display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={collapseChildren}
                      onChange={(e) => setCollapseChildren(e.target.checked)}
                    />
                    折叠子查询
                  </label>
                </div>
              </div>

              {/* Ledger Table */}
              <div style={{ overflowX: "auto" }}>
                <table className="hub-ledger-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}>
                        <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} />
                      </th>
                      <th>数据集</th>
                      <th>业务分类与域</th>
                      <th>取数口径与来源</th>
                      <th>范围与状态</th>
                      <th style={{ width: 196 }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((item) => {
                      const isSel = selectedCodes.includes(item.dataset_code);
                      const domMeta = domainMap.get(item.domain);
                      const catName = item.category_code ? categoryNameMap.get(item.category_code) || item.category_code : "未归类";
                      const normMode = normalizeDatasetMode(item.intake_mode);
                      const modeMeta = MODE_BADGE_META[normMode] || MODE_BADGE_META.legacy_macro;
                      const contractCode = item.contract_code || item.field_mapping?.contract_code || "";
                      const contractMeta = contractCode ? contractMap.get(contractCode) : null;
                      const children = childrenByParent[item.dataset_code] || [];
                      const isExpanded = Boolean(expandedParents[item.dataset_code]);

                      return (
                        <React.Fragment key={item.dataset_code}>
                          <tr className={[isSel ? "selected-row" : "", item.is_code_table ? "code-table-row" : ""].filter(Boolean).join(" ")}>
                            <td>
                              <input
                                type="checkbox"
                                checked={isSel}
                                onChange={() => toggleRowSelect(item.dataset_code)}
                              />
                            </td>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                {item.is_code_table && (
                                  <span className="ds-code-table-badge" title="码表 / 字典类数据集">
                                    <BookMarked size={10} /> 码表
                                  </span>
                                )}
                                <strong
                                  title={item.dataset_code}
                                  style={{ cursor: "pointer", color: "var(--text-main)" }}
                                  onClick={() => openEditDataset(item, false)}
                                >
                                  {item.dataset_name}
                                </strong>
                                {item.is_builtin && (
                                  <span title="系统预置基线" style={{ color: "var(--primary)", display: "inline-flex" }}>
                                    <Lock size={11} />
                                  </span>
                                )}
                                {item.local_bound && (
                                  <span
                                    className="pill pill-blue"
                                    style={{ fontSize: 10 }}
                                    title="总院基线升级时不覆盖本院数据源、SQL 与字段映射"
                                  >
                                    本院锁定
                                  </span>
                                )}
                                {item.query_role !== "primary" && (
                                  <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                                    {QUERY_ROLE_LABELS[item.query_role] || item.query_role}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                                <code style={{ fontSize: 10.5, color: "#64748b" }}>{item.dataset_code}</code>
                                {item.field_mapping?.legacy_code && <span>映射码 {item.field_mapping.legacy_code}</span>}
                                {children.length > 0 && collapseChildren && (
                                  <button
                                    type="button"
                                    style={{
                                      border: 0,
                                      background: "#eff6ff",
                                      color: "#2563eb",
                                      borderRadius: 5,
                                      padding: "1px 6px",
                                      fontSize: 10.5,
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: 2
                                    }}
                                    onClick={() =>
                                      setExpandedParents((prev) => ({
                                        ...prev,
                                        [item.dataset_code]: !prev[item.dataset_code]
                                      }))
                                    }
                                  >
                                    {isExpanded ? <ChevronDown size={10} /> : <ChevronRight size={10} />}
                                    ↳ {children.length} 个子查询
                                  </button>
                                )}
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                                <strong style={{ fontSize: 12, fontWeight: 600 }}>{catName}</strong>
                                <span
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: 4,
                                    fontSize: 11,
                                    color: "#475569",
                                    background: "#f1f5f9",
                                    padding: "1px 7px",
                                    borderRadius: 999
                                  }}
                                >
                                  <span className="hub-domain-dot" style={{ background: domMeta?.color || "#64748b", width: 6, height: 6 }} />
                                  {domMeta?.short_name || domMeta?.name || item.domain}
                                </span>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                                <div style={{ display: "flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                                  <span className={`pill ${modeMeta.cls}`} style={{ fontSize: 11 }}>
                                    {modeMeta.label}
                                  </span>
                                  {normMode === "table_mapping" && contractCode && (
                                    <span style={{ fontSize: 12, fontWeight: 600, color: "#0f172a" }} title={contractCode}>
                                      {contractMeta?.name || contractCode}
                                    </span>
                                  )}
                                  {normMode === "table_mapping" && contractMeta && !contractMeta.configured && (
                                    <span className="pill pill-amber" style={{ fontSize: 10 }}>
                                      契约未配表
                                    </span>
                                  )}
                                </div>
                                <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, color: "var(--text-muted)", flexWrap: "wrap" }}>
                                  <span>
                                    {formatSourceLabel(item.ds_code)} ({formatSourceType(item.ds_code)})
                                  </span>
                                  {item.has_macro_config && item.has_contract_config && (
                                    <span className="pill pill-blue" style={{ fontSize: 10 }} title="同时保留宏模板与契约配置，可随时无损切换">
                                      双模式备份
                                    </span>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                                <span style={{ fontSize: 11.5, color: "var(--text-sub)" }}>
                                  {formatVisitScope(item.field_mapping?.visit_scope)}
                                </span>
                                <label className="toggle" title={item.is_enabled ? "点击停用" : "点击启用"}>
                                  <input
                                    type="checkbox"
                                    checked={item.is_enabled}
                                    onChange={() => void toggleDataset(item)}
                                  />
                                  <span className="toggle-slider" />
                                </label>
                              </div>
                            </td>
                            <td>
                              <div style={{ display: "flex", gap: 4 }}>
                                <button type="button" className="btn btn-sm" onClick={() => openEditDataset(item, false)}>
                                  配置
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title="打开抽屉并跳至第 3 步运行只读校验"
                                  onClick={() => openEditDataset(item, true)}
                                >
                                  <Play size={11} /> 试跑
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  title="克隆"
                                  onClick={() => void cloneDataset(item.dataset_code)}
                                >
                                  <Copy size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ color: "var(--danger)" }}
                                  title="删除"
                                  onClick={() => void deleteDataset(item)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            </td>
                          </tr>

                          {/* Expanded subqueries */}
                          {isExpanded &&
                            children.map((ch) => (
                              <tr
                                key={ch.dataset_code}
                                className={ch.is_code_table ? "code-table-row" : undefined}
                                style={ch.is_code_table ? undefined : { background: "#f8fafc" }}
                              >
                                <td>
                                  <input
                                    type="checkbox"
                                    checked={selectedCodes.includes(ch.dataset_code)}
                                    onChange={() => toggleRowSelect(ch.dataset_code)}
                                  />
                                </td>
                                <td style={{ paddingLeft: 24 }}>
                                  <span style={{ color: "var(--text-muted)", marginRight: 5 }}>↳</span>
                                  {ch.is_code_table && (
                                    <span
                                      className="ds-code-table-badge"
                                      style={{ marginRight: 6 }}
                                      title="码表 / 字典类数据集"
                                    >
                                      <BookMarked size={10} /> 码表
                                    </span>
                                  )}
                                  <strong style={{ cursor: "pointer" }} onClick={() => openEditDataset(ch, false)}>
                                    {ch.dataset_name}
                                  </strong>
                                  {ch.local_bound && (
                                    <span
                                      className="pill pill-blue"
                                      style={{ marginLeft: 6, fontSize: 10 }}
                                      title="总院基线升级时不覆盖本院数据源、SQL 与字段映射"
                                    >
                                      本院锁定
                                    </span>
                                  )}
                                  <span className="pill pill-gray" style={{ marginLeft: 6, fontSize: 10 }}>
                                    {QUERY_ROLE_LABELS[ch.query_role] || ch.query_role}
                                  </span>
                                </td>
                                <td style={{ fontSize: 11.5, color: "var(--text-muted)" }}>跟随主集</td>
                                <td style={{ fontSize: 11.5 }}>
                                  <span
                                    className={`pill ${(MODE_BADGE_META[normalizeDatasetMode(ch.intake_mode)] || MODE_BADGE_META.legacy_macro).cls}`}
                                    style={{ marginRight: 6 }}
                                  >
                                    {(MODE_BADGE_META[normalizeDatasetMode(ch.intake_mode)] || MODE_BADGE_META.legacy_macro).label}
                                  </span>
                                  <span style={{ color: "var(--text-muted)" }}>{formatSourceLabel(ch.ds_code)}</span>
                                </td>
                                <td>
                                  <span className={`pill ${ch.is_enabled ? "pill-green" : "pill-gray"}`}>
                                    {ch.is_enabled ? "启用" : "停用"}
                                  </span>
                                </td>
                                <td>
                                  <button type="button" className="btn btn-sm" onClick={() => openEditDataset(ch, false)}>
                                    配置
                                  </button>
                                </td>
                              </tr>
                            ))}
                        </React.Fragment>
                      );
                    })}
                    {visibleRows.length === 0 && (
                      <tr>
                        <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: 36 }}>
                          {hasActiveFilters ? (
                            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                              <span>当前筛选条件下没有匹配的数据集</span>
                              <button type="button" className="btn btn-sm" onClick={resetDatasetFilters}>
                                <RotateCcw size={12} /> 重置全部筛选
                              </button>
                            </div>
                          ) : (
                            "暂无声明式数据集，可点击右上角「新建数据集」开始配置"
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination Footer */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  共 <strong className="tabular">{ledgerTotal}</strong> 条 · 第{" "}
                  <strong className="tabular">{page}</strong> / {totalPages} 页
                </div>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <select
                    className="select"
                    style={{ width: 88, padding: "4px 6px", fontSize: 12 }}
                    value={pageSize}
                    onChange={(e) => setPageSize(Number(e.target.value) || 10)}
                  >
                    {[10, 20, 30, 50, 100].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz} 条/页
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    上一页
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    下一页
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Batch Action Float Bar */}
          {selectedCodes.length > 0 && (
            <div className="batch-float-bar">
              <div style={{ fontSize: 13 }}>
                已勾选 <strong className="tabular">{selectedCodes.length}</strong> 个数据集
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    setBatchMoveModal({
                      category_code: categoryTree?.items?.[0]?.category_code || "__UNCATEGORIZED__"
                    })
                  }
                >
                  <FolderInput size={13} /> 批量移动分类
                </button>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleBatchSwitchMode("table_mapping")}>
                  <Database size={13} /> 切至契约模式
                </button>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleBatchSwitchMode("legacy_macro")}>
                  <Code2 size={13} /> 切至宏模式
                </button>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleBatchToggle(true)}>
                  批量启用
                </button>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleBatchToggle(false)}>
                  批量停用
                </button>
                <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void handleBatchDryRun(false)}>
                  <Check size={13} /> 批量语法校验
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleBatchDryRun(true)}>
                  <Play size={13} /> 批量实跑探测
                </button>
                <button type="button" className="btn btn-sm" onClick={exportSelectedJson}>
                  <Download size={13} /> 导出配置包
                </button>
                <button
                  type="button"
                  className="floating-btn-ghost"
                  onClick={() => setSelectedCodes([])}
                >
                  清空
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* ===================================================================== */}
      {/* VIEW 1.5: SOLUTION-2 CANONICAL TABLE CONTRACTS                        */}
      {/* ===================================================================== */}
      {subTab === "contracts" && (
        <ContractMappingTab
          datasources={datasources}
          features={features}
          domains={hubSchema?.domains || []}
          stdItemCatalog={hubSchema?.std_item_catalog || []}
          onNotify={notify}
          onDatasetsChanged={async () => {
            await loadDatasetsPage();
            await loadMetaAndSources();
          }}
        />
      )}

      {/* ===================================================================== */}
      {/* VIEW 2: DATASOURCE CONNECTION POOL                                    */}
      {/* ===================================================================== */}
      {subTab === "datasources" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="card" style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              {[
                { id: "all", label: "全部引擎" },
                { id: "postgresql", label: "PostgreSQL" },
                { id: "oracle", label: "Oracle" },
                { id: "sqlserver", label: "SQL Server" },
                { id: "mysql", label: "MySQL" },
                { id: "mongodb", label: "MongoDB" }
              ].map((ef) => (
                <button
                  key={ef.id}
                  className={`filter-chip ${engineFilter === ef.id ? "active" : ""}`}
                  onClick={() => setEngineFilter(ef.id)}
                >
                  {ef.label}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                className="input"
                style={{ width: 200, fontSize: 12.5, padding: "6px 10px" }}
                value={sourceKw}
                onChange={(e) => setSourceKw(e.target.value)}
                placeholder="搜索数据源/主机/库名..."
              />
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setInlineProbeRes(null);
                  setSourceModal({
                    isNew: true,
                    ds_code: "",
                    ds_name: "",
                    db_type: "postgresql",
                    host: "127.0.0.1",
                    port: "5432",
                    database: "",
                    service_name: "",
                    user: "",
                    password: "",
                    mongo_uri: "",
                    replica_set: "",
                    auth_source: "",
                    collection: "emr_app_element",
                    join_field: "applyFileId",
                    element_field: "elementName",
                    content_field: "content",
                    memo: "",
                    timeout_sec: 10,
                    is_enabled: true
                  });
                }}
              >
                <Plus size={13} /> 新建数据源
              </button>
            </div>
          </div>

          <div className="grid-2">
            {pagedDatasources.map((ds) => {
              const p = probeMap[ds.ds_code];
              const meta = ds.conn_meta || { host: "", port: "", database: "", user_masked: "" };
              const circuit = ds.circuit || { open: false, failures: 0 };
              const linkedCount = dsCountBySource[ds.ds_code] || 0;
              const engineColor = getEngineColor(ds.db_type);

              return (
                <div
                  key={ds.ds_code}
                  className="conn-card"
                  style={{ "--engine-color": engineColor } as React.CSSProperties}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong style={{ fontSize: 15 }}>{ds.ds_name}</strong>
                        <span className="pill pill-blue" style={{ fontSize: 11 }}>{ds.db_type}</span>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                        <code>{ds.ds_code}</code> · 超时 {ds.timeout_sec}s
                      </div>
                    </div>

                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--text-sub)", cursor: "pointer" }}>
                      <span className="toggle">
                        <input type="checkbox" checked={ds.is_enabled} onChange={() => void toggleDatasource(ds)} />
                        <span className="toggle-slider" />
                      </span>
                      {ds.is_enabled ? "启用" : "停用"}
                    </label>
                  </div>

                  <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: "8px 10px", fontSize: 12, display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <div className="tabular">
                      <span style={{ color: "var(--text-muted)" }}>端点：</span>
                      <strong>
                        {meta.host || "-"}:{meta.port || "-"} / {meta.database || meta.service_name || "-"}
                      </strong>
                    </div>
                    <div>
                      <span style={{ color: "var(--text-muted)" }}>账号：</span>
                      <span>{meta.user_masked || "-"}</span>
                    </div>
                  </div>

                  {circuit.open && circuit.last_error && (
                    <div
                      style={{
                        fontSize: 11.5,
                        lineHeight: 1.5,
                        color: "#B91C1C",
                        background: "#FEF2F2",
                        border: "1px solid #FECACA",
                        borderRadius: 6,
                        padding: "6px 8px",
                        marginBottom: 8,
                        wordBreak: "break-word"
                      }}
                    >
                      最近熔断原因：{circuit.last_error}
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className={`pill ${circuit.open ? "pill-red" : "pill-green"}`} style={{ fontSize: 11 }}>
                        {circuit.open
                          ? `熔断中 (${circuit.failures}次${circuit.retry_after_sec ? ` · 剩${circuit.retry_after_sec}s` : ""})`
                          : "断路器闭合"}
                      </span>
                      {p && (
                        <span style={{ fontSize: 11.5, color: p.ok ? "var(--success)" : "var(--danger)", fontWeight: 600 }}>
                          {p.ok ? `✓ ${p.latency_ms}ms` : "✕ 不通"}
                        </span>
                      )}
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button className="btn btn-sm" onClick={() => void probeSource(ds.ds_code)}>
                        <Activity size={12} /> 探活
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setDsFilter(ds.ds_code);
                          setSubTab("datasets");
                        }}
                      >
                        <Link2 size={12} /> 数据集 ({linkedCount})
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => {
                          setInlineProbeRes(null);
                          setSourceModal({
                            isNew: false,
                            ds_code: ds.ds_code,
                            ds_name: ds.ds_name,
                            db_type: ds.db_type,
                            host: meta.host || "",
                            port: String(meta.port || DEFAULT_PORTS[ds.db_type] || "5432"),
                            database: meta.database || "",
                            service_name: meta.service_name || "",
                            user: "",
                            password: "",
                            mongo_uri: meta.mongo_uri_masked || "",
                            replica_set: meta.replica_set || "",
                            auth_source: meta.auth_source || "",
                            collection: meta.collection || "emr_app_element",
                            join_field: meta.join_field || "applyFileId",
                            element_field: meta.element_field || "elementName",
                            content_field: meta.content_field || "content",
                            memo: meta.memo || "",
                            timeout_sec: ds.timeout_sec,
                            is_enabled: ds.is_enabled
                          });
                        }}
                      >
                        <Edit3 size={12} /> 编辑
                      </button>
                      {circuit.open && (
                        <button className="btn btn-sm" onClick={() => void resetCircuit(ds.ds_code)}>
                          <RotateCcw size={12} /> 复位
                        </button>
                      )}
                      <button className="btn btn-sm" style={{ color: "var(--danger)" }} onClick={() => void deleteDatasource(ds.ds_code)}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <PaginationBar
            total={filteredDatasources.length}
            page={sourcePage}
            pageSize={sourcePageSize}
            pageSizeOptions={[10, 20, 50]}
            onPageChange={setSourcePage}
            onPageSizeChange={(sz) => {
              setSourcePageSize(sz);
              setSourcePage(1);
            }}
          />
        </div>
      )}

      {/* ===================================================================== */}
      {/* VIEW 3: SAFE MACRO DICTIONARY                                         */}
      {/* ===================================================================== */}
      {subTab === "macros" && (
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
            <div>
              <strong style={{ fontSize: 15 }}>3 层宏变量字典 ({filteredMacros.length}/{macros.length})</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                支持 L1 CTE 骨架 / L2 关联与条件 / L3 表字段原子 3 层 &&宏&& 递归展开及 @参数 安全绑定
              </div>
            </div>

            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              {(
                [
                  { id: "all", label: "全部层级" },
                  { id: "1", label: "L1 CTE骨架" },
                  { id: "2", label: "L2 关联条件" },
                  { id: "3", label: "L3 字段原子" },
                  { id: "builtin", label: "系统内置" }
                ] as const
              ).map((ly) => (
                <button
                  key={ly.id}
                  className={`filter-chip ${macroLayerFilter === ly.id ? "active" : ""}`}
                  onClick={() => setMacroLayerFilter(ly.id)}
                >
                  {ly.label}
                </button>
              ))}
              {(
                [
                  { id: "all", label: "全部来源" },
                  { id: "custom", label: "院内字典" },
                  { id: "builtin", label: "内置" }
                ] as const
              ).map((ms) => (
                <button
                  key={ms.id}
                  className={`filter-chip ${macroSourceFilter === ms.id ? "active" : ""}`}
                  onClick={() => setMacroSourceFilter(ms.id)}
                >
                  {ms.label}
                </button>
              ))}
              <input
                className="input"
                style={{ width: 200, fontSize: 12.5, padding: "6px 10px" }}
                value={macroKw}
                onChange={(e) => setMacroKw(e.target.value)}
                placeholder="搜索宏名称/编码/SQL片段..."
              />
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  setMacroPreviewRes(null);
                  setMacroModal({
                    isNew: true,
                    var_name: "",
                    code: "",
                    macro_type: "1",
                    macro_script: "",
                    memo: "",
                    is_enabled: true
                  });
                }}
              >
                <Plus size={13} /> 新增宏变量
              </button>
            </div>
          </div>

          <div>
            <table>
              <thead>
                <tr>
                  <th>宏变量（点击复制）</th>
                  <th>编码 / 层级</th>
                  <th>展开 SQL 片段</th>
                  <th>说明</th>
                  <th>状态</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {pagedMacros.map((m) => (
                  <tr key={m.var_name}>
                    <td>
                      <button
                        className="code-chip"
                        onClick={() => copyText(`&&${m.var_name}&&`, `宏 &&${m.var_name}&&`)}
                      >
                        <span>&amp;&amp;{m.var_name}&amp;&amp;</span>
                        <Copy size={11} style={{ color: "var(--text-muted)" }} />
                      </button>
                    </td>
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span
                          className={`pill ${
                            m.macro_type === "1"
                              ? "pill-purple"
                              : m.macro_type === "2"
                                ? "pill-amber"
                                : m.macro_type === "3"
                                  ? "pill-green"
                                  : "pill-blue"
                          }`}
                        >
                          {m.macro_type === "1"
                            ? "L1 骨架"
                            : m.macro_type === "2"
                              ? "L2 条件"
                              : m.macro_type === "3"
                                ? "L3 字段"
                                : "内置"}
                        </span>
                        <code style={{ fontSize: 11, color: "var(--text-muted)" }}>{m.code}</code>
                      </div>
                    </td>
                    <td>
                      <code style={{ background: "#f8fafc", padding: "2px 6px", borderRadius: 5, fontSize: 11.5, display: "inline-block", maxWidth: 420, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {m.macro_script}
                      </code>
                    </td>
                    <td style={{ fontSize: 12, color: "var(--text-sub)" }}>{m.memo || "-"}</td>
                    <td>
                      <span className={`pill ${m.is_enabled ? "pill-green" : "pill-gray"}`}>
                        {m.is_enabled ? "启用" : "停用"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          className="btn btn-sm"
                          onClick={() => {
                            setMacroPreviewRes(null);
                            setMacroModal({
                              isNew: false,
                              var_name: m.var_name,
                              code: m.code,
                              macro_type: m.macro_type === "builtin" ? "1" : m.macro_type || "1",
                              macro_script: m.macro_script,
                              memo: m.memo,
                              is_enabled: m.is_enabled
                            });
                          }}
                        >
                          {m.source === "builtin" ? "覆盖" : "编辑"}
                        </button>
                        {m.source === "custom" && (
                          <button className="btn btn-sm" style={{ color: "var(--danger)" }} onClick={() => void deleteMacro(m.var_name)}>
                            删除
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
                {pagedMacros.length === 0 && (
                  <tr>
                    <td colSpan={6} style={{ textAlign: "center", color: "var(--text-muted)", padding: 28 }}>
                      当前筛选条件下暂无匹配的宏变量
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            total={filteredMacros.length}
            page={macroPage}
            pageSize={macroPageSize}
            pageSizeOptions={[10, 20, 30, 50, 100]}
            onPageChange={setMacroPage}
            onPageSizeChange={(sz) => {
              setMacroPageSize(sz);
              setMacroPage(1);
            }}
          />
        </div>
      )}

      {/* Slide-out Dataset Configuration Drawer */}
      <DatasetConfigDrawer
        open={drawerOpen}
        form={dsForm}
        baselineSnapshot={baselineSnap}
        datasources={datasources}
        categories={categoryTree?.items || []}
        hubSchema={hubSchema}
        macros={macros}
        features={features}
        contracts={contracts}
        allDatasets={allPrimaryCandidates}
        autoRunOnOpen={drawerAutoRun}
        onChange={setDsForm}
        onClose={() => setDrawerOpen(false)}
        onSaved={async () => {
          setDrawerOpen(false);
          await refreshAll();
        }}
        onCloneAsCustom={async (code) => {
          setDrawerOpen(false);
          await cloneDataset(code);
        }}
        onCategoriesChanged={refreshAll}
        onQuickFixMacro={(vname) => {
          setMacroPreviewRes(null);
          setMacroModal({
            isNew: true,
            var_name: vname,
            code: "",
            macro_type: "1",
            macro_script: "",
            memo: "抽屉试跑快捷补录",
            is_enabled: true
          });
        }}
        onFeedback={notify}
        onOpenContracts={() => {
          setDrawerOpen(false);
          if (onNavigateSubTab) onNavigateSubTab("contracts");
          else setSubTab("contracts");
        }}
      />

      {/* Batch Move Category Modal */}
      {batchMoveModal && (
        <div className="modal-backdrop" onClick={() => setBatchMoveModal(null)}>
          <div className="modal-box" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <strong style={{ fontSize: 15 }}>批量移动 {selectedCodes.length} 个数据集的分类</strong>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 4 }}>目标分类（数据集多级分类树）</div>
                <select
                  className="select"
                  value={batchMoveModal.category_code}
                  onChange={(e) => setBatchMoveModal((p) => (p ? { ...p, category_code: e.target.value } : null))}
                >
                  <option value="__UNCATEGORIZED__">（移至未归类）</option>
                  {(categoryTree?.items || []).map((c) => (
                    <option key={c.category_code} value={c.category_code}>
                      {"—".repeat(Math.max(0, c.level - 1))} {c.category_name} ({c.category_code})
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="btn btn-sm" onClick={() => setBatchMoveModal(null)}>
                取消
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleBatchMoveCategory()}>
                确认移动
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Dry-Run Results Modal */}
      {batchDryRunModal && (
        <div className="modal-backdrop" onClick={() => setBatchDryRunModal(null)}>
          <div className="modal-box" style={{ maxWidth: 740 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <strong style={{ fontSize: 15 }}>批量探测结果</strong>
                <span style={{ marginLeft: 10, fontSize: 12.5 }}>
                  通过 <strong style={{ color: "var(--success)" }}>{batchDryRunModal.passed}</strong> / 失败{" "}
                  <strong style={{ color: "var(--danger)" }}>{batchDryRunModal.failed}</strong>
                </span>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setBatchDryRunModal(null)}>
                关闭
              </button>
            </div>
            <div style={{ maxHeight: 420, overflowY: "auto" }}>
              <table>
                <thead>
                  <tr>
                    <th>数据集</th>
                    <th>结果</th>
                    <th>耗时</th>
                    <th>行数</th>
                    <th>详情 / 缺失宏</th>
                  </tr>
                </thead>
                <tbody>
                  {batchDryRunModal.results.map((r) => (
                    <tr key={r.dataset_code}>
                      <td>
                        <strong>{r.dataset_name}</strong>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{r.dataset_code}</div>
                      </td>
                      <td>
                        <span className={`pill ${r.ok ? "pill-green" : "pill-red"}`}>{r.ok ? "通过" : "失败"}</span>
                      </td>
                      <td className="tabular">{r.latency_ms}ms</td>
                      <td className="tabular">{r.row_count}</td>
                      <td style={{ fontSize: 12, color: r.ok ? "var(--text-muted)" : "var(--danger)" }}>
                        {r.ok ? "只读查询通过" : r.error}
                        {r.missing_macros?.length > 0 && (
                          <div style={{ marginTop: 4, display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {r.missing_macros.map((m) => (
                              <button
                                key={m}
                                type="button"
                                className="code-chip"
                                style={{ fontSize: 11 }}
                                onClick={() => {
                                  setMacroPreviewRes(null);
                                  setMacroModal({
                                    isNew: true,
                                    var_name: m,
                                    code: "",
                                    macro_type: "1",
                                    macro_script: "",
                                    memo: "批量探测快捷补录",
                                    is_enabled: true
                                  });
                                }}
                              >
                                + &amp;&amp;{m}&amp;&amp;
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Datasource Create / Edit */}
      {sourceModal && (
        <div className="modal-backdrop" onClick={() => setSourceModal(null)}>
          <div className="modal-box" style={{ maxWidth: 600 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <strong style={{ fontSize: 15.5 }}>
                {sourceModal.isNew ? "新建 HIS 只读数据源" : `编辑数据源 · ${sourceModal.ds_code}`}
              </strong>
              <button className="btn btn-sm" onClick={() => setSourceModal(null)}>
                关闭
              </button>
            </div>

            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: "var(--text-sub)", marginBottom: 6 }}>选择数据库引擎</div>
              <div className="engine-picker">
                {ENGINE_META.map((eng) => (
                  <div
                    key={eng.value}
                    className={`engine-opt ${sourceModal.db_type === eng.value ? "active" : ""}`}
                    onClick={() =>
                      setSourceModal((p) => (p ? { ...p, db_type: eng.value, port: DEFAULT_PORTS[eng.value] || p.port } : null))
                    }
                  >
                    <div>{eng.label}</div>
                    <div style={{ fontSize: 10.5, fontWeight: 400, color: "var(--text-muted)", marginTop: 2 }}>{eng.hint}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>数据源编码 *</div>
                <input
                  className="input"
                  disabled={!sourceModal.isNew}
                  value={sourceModal.ds_code}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, ds_code: e.target.value } : null))}
                  placeholder="HIS_DS_IPD"
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>数据源名称 *</div>
                <input
                  className="input"
                  value={sourceModal.ds_name}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, ds_name: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>主机地址</div>
                <input
                  className="input"
                  value={sourceModal.host}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, host: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>端口 / 超时(秒)</div>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    className="input"
                    value={sourceModal.port}
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, port: e.target.value } : null))}
                  />
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={120}
                    style={{ width: 88 }}
                    value={sourceModal.timeout_sec}
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, timeout_sec: Number(e.target.value) || 10 } : null))}
                  />
                </div>
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>数据库名 / 实例</div>
                <input
                  className="input"
                  value={sourceModal.database}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, database: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>Oracle Service Name</div>
                <input
                  className="input"
                  value={sourceModal.service_name}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, service_name: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>只读账号</div>
                <input
                  className="input"
                  value={sourceModal.user}
                  placeholder={sourceModal.isNew ? "输入只读账号" : "留空保留原账号"}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, user: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>密码（Fernet 加密）</div>
                <input
                  className="input"
                  type="password"
                  value={sourceModal.password}
                  placeholder={sourceModal.isNew ? "输入密码" : "留空保留原密文"}
                  onChange={(e) => setSourceModal((p) => (p ? { ...p, password: e.target.value } : null))}
                />
              </label>
            </div>

            {sourceModal.db_type === "mongodb" && (
              <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={{ fontSize: 12, gridColumn: "1 / -1" }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>MongoDB 副本集 URI（可选，优先于主机/端口；密码留 *** 自动保留原密文）</div>
                  <input
                    className="input"
                    value={sourceModal.mongo_uri || ""}
                    placeholder="mongodb://user:pass@host1:27017,host2:27017/iho_emr?authSource=iho_emr&replicaSet=rs0"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, mongo_uri: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>replicaSet</div>
                  <input
                    className="input"
                    value={sourceModal.replica_set || ""}
                    placeholder="rs0"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, replica_set: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>authSource</div>
                  <input
                    className="input"
                    value={sourceModal.auth_source || ""}
                    placeholder="iho_emr"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, auth_source: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>集合名 (Collection)</div>
                  <input
                    className="input"
                    value={sourceModal.collection || ""}
                    placeholder="emr_app_element"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, collection: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>关联字段 (Join)</div>
                  <input
                    className="input"
                    value={sourceModal.join_field || ""}
                    placeholder="applyFileId"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, join_field: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>元素字段</div>
                  <input
                    className="input"
                    value={sourceModal.element_field || ""}
                    placeholder="elementName"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, element_field: e.target.value } : null))}
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>内容字段</div>
                  <input
                    className="input"
                    value={sourceModal.content_field || ""}
                    placeholder="content"
                    onChange={(e) => setSourceModal((p) => (p ? { ...p, content_field: e.target.value } : null))}
                  />
                </label>
              </div>
            )}

            {inlineProbeRes && (
              <div
                style={{
                  marginTop: 10,
                  padding: "8px 11px",
                  borderRadius: 8,
                  fontSize: 12.5,
                  background: inlineProbeRes.ok ? "#ecfdf5" : "#fef2f2",
                  color: inlineProbeRes.ok ? "#059669" : "#dc2626"
                }}
              >
                {inlineProbeRes.ok ? `✓ 连接探活成功 (${inlineProbeRes.latency_ms}ms)` : `✕ 连接探活失败：${inlineProbeRes.error}`}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", marginTop: 16 }}>
              <button className="btn btn-sm" onClick={() => void probeInlineSource()}>
                <Activity size={13} /> 保存前探活测试
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-sm" onClick={() => setSourceModal(null)}>
                  取消
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => void saveSourceModal()}>
                  <Save size={13} /> 保存数据源
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Macro Create / Edit */}
      {macroModal && (
        <div className="modal-backdrop" onClick={() => setMacroModal(null)}>
          <div className="modal-box" style={{ maxWidth: 680 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>
                {macroModal.isNew ? "新增宏变量" : `编辑宏变量 · &&${macroModal.var_name}&&`}
              </strong>
              <button className="btn btn-sm" onClick={() => setMacroModal(null)}>
                关闭
              </button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr 1fr", gap: 8 }}>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>宏变量名 *</div>
                  <input
                    className="input"
                    disabled={!macroModal.isNew}
                    value={macroModal.var_name}
                    onChange={(e) => setMacroModal((p) => (p ? { ...p, var_name: e.target.value } : null))}
                    placeholder="如 费用_数量字段"
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>宏编码</div>
                  <input
                    className="input"
                    value={macroModal.code}
                    onChange={(e) => setMacroModal((p) => (p ? { ...p, code: e.target.value } : null))}
                    placeholder="如 A01-001-01"
                  />
                </label>
                <label style={{ fontSize: 12 }}>
                  <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>宏层级</div>
                  <select
                    className="select"
                    value={macroModal.macro_type}
                    onChange={(e) => setMacroModal((p) => (p ? { ...p, macro_type: e.target.value } : null))}
                  >
                    <option value="1">L1 · CTE 骨架宏</option>
                    <option value="2">L2 · 关联与条件片段</option>
                    <option value="3">L3 · 表/字段原子宏</option>
                  </select>
                </label>
              </div>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>展开 SQL 片段 *（支持嵌套 &&子宏&& 与 @参数）</div>
                <textarea
                  className="textarea"
                  rows={6}
                  style={{ fontFamily: "ui-monospace, monospace", fontSize: 12 }}
                  value={macroModal.macro_script}
                  onChange={(e) => setMacroModal((p) => (p ? { ...p, macro_script: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>说明</div>
                <input
                  className="input"
                  value={macroModal.memo}
                  onChange={(e) => setMacroModal((p) => (p ? { ...p, memo: e.target.value } : null))}
                />
              </label>
              <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={macroModal.is_enabled}
                  onChange={(e) => setMacroModal((p) => (p ? { ...p, is_enabled: e.target.checked } : null))}
                />
                启用该宏变量
              </label>

              {macroPreviewRes && (
                <div style={{ background: "#f8fafc", border: "1px solid var(--border-soft)", borderRadius: 8, padding: 10 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 6, fontSize: 11.5 }}>
                    <span className="pill pill-green">递归展开通过</span>
                    {macroPreviewRes.resolved_macros.length > 0 && (
                      <span style={{ color: "var(--text-sub)" }}>
                        解析子宏 ({macroPreviewRes.resolved_macros.length})：{macroPreviewRes.resolved_macros.join(", ")}
                      </span>
                    )}
                    {macroPreviewRes.detected_params.length > 0 && (
                      <span style={{ color: "var(--primary)" }}>
                        参数 ({macroPreviewRes.detected_params.length})：{macroPreviewRes.detected_params.join(", ")}
                      </span>
                    )}
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      padding: 9,
                      background: "#0f172a",
                      color: "#e2e8f0",
                      borderRadius: 6,
                      fontSize: 11.5,
                      maxHeight: 180,
                      overflow: "auto"
                    }}
                  >
                    {macroPreviewRes.expanded_sql}
                  </pre>
                </div>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginTop: 14 }}>
              <button className="btn btn-sm" onClick={() => void previewMacroModal()}>
                <Play size={12} /> 展开预览
              </button>
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn btn-sm" onClick={() => setMacroModal(null)}>
                  取消
                </button>
                <button className="btn btn-primary btn-sm" onClick={() => void saveMacroModal()}>
                  <Save size={13} /> 保存宏变量
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
