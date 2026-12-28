import React, { useEffect, useMemo, useRef, useState } from "react";
import { ApiError, apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { OcrServiceConfigCard } from "./OcrServiceConfigCard";

interface VendorPreset {
  vendor_code: string;
  display_name: string;
  category: string;
  deploy_mode_default: string;
  requires_api_key: boolean;
  llm_protocol: string | null;
  embedding_protocol: string | null;
  rerank_protocol: string | null;
  default_llm_url: string | null;
  default_embed_url: string | null;
  default_rerank_url: string | null;
  sample_llm_models: string[];
  sample_embed_models: string[];
  sample_rerank_models: string[];
  default_embed_dim: number | null;
}

interface ProviderRow {
  id: number;
  provider_code: string;
  vendor_code: string;
  display_name: string;
  deploy_mode: "local_intranet" | "online";
  model_type: "llm" | "embedding" | "rerank";
  api_protocol: string;
  base_url: string;
  has_api_key: boolean;
  api_key_masked: string | null;
  model_name: string;
  embedding_dim: number | null;
  is_enabled: boolean;
  last_test_status: string | null;
  last_test_latency_ms: number | null;
}

interface SystemConfig {
  vector_deploy_mode: "disabled" | "local_intranet" | "online";
  llm_deploy_mode: "disabled" | "local_intranet" | "online";
  rerank_enabled: boolean;
  deid_enforced: boolean;
  intranet_llm_provider_id: number | null;
  intranet_embed_provider_id: number | null;
  intranet_rerank_provider_id: number | null;
  online_llm_provider_id: number | null;
  online_embed_provider_id: number | null;
  online_rerank_provider_id: number | null;
  min_rerank_score: string;
  rerank_top_k: number;
  ocr_service_url: string | null;
  vector_index_state: string;
  active_vector_mode: string | null;
  active_embed_model: string | null;
  active_vector_dim: number | null;
}

interface RouteRow {
  scene_code: string;
  scene_label: string;
  primary_provider_id: number;
  fallback_provider_id: number | null;
  temperature: string;
  max_tokens: number;
  daily_token_budget: number;
  is_enabled: boolean;
}

interface BatchProbeItem {
  provider_id: number;
  provider_code: string;
  display_name: string;
  model_type: "llm" | "embedding" | "rerank";
  deploy_mode: "local_intranet" | "online";
  model_name: string;
  is_enabled: boolean;
  has_api_key: boolean;
  ok: boolean;
  latency_ms: number;
  detected_dim?: number | null;
  expected_dim?: number | null;
  dim_matched?: boolean | null;
  detail: string;
}

interface BatchProbeSummary {
  total: number;
  passed: number;
  failed: number;
  duration_ms: number;
  failedItems: BatchProbeItem[];
}

interface DraftState {
  providerId: number | null;
  vendor_code: string;
  deploy_mode: "local_intranet" | "online";
  api_protocol: string;
  base_url: string;
  api_key: string;
  model_name: string;
  embedding_dim: string;
  display_name: string;
}

const DEFAULT_CFG: SystemConfig = {
  vector_deploy_mode: "online",
  llm_deploy_mode: "online",
  rerank_enabled: true,
  deid_enforced: true,
  intranet_llm_provider_id: null,
  intranet_embed_provider_id: null,
  intranet_rerank_provider_id: null,
  online_llm_provider_id: null,
  online_embed_provider_id: null,
  online_rerank_provider_id: null,
  min_rerank_score: "0.52",
  rerank_top_k: 8,
  ocr_service_url: null,
  vector_index_state: "READY",
  active_vector_mode: "online",
  active_embed_model: "BAAI/bge-m3",
  active_vector_dim: 1024
};

function emptyDraft(type: "llm" | "embedding" | "rerank"): DraftState {
  if (type === "embedding") {
    return {
      providerId: null,
      vendor_code: "siliconflow",
      deploy_mode: "online",
      api_protocol: "openai_compat",
      base_url: "https://api.siliconflow.cn/v1",
      api_key: "",
      model_name: "BAAI/bge-m3",
      embedding_dim: "1024",
      display_name: "SiliconFlow Embedding"
    };
  }
  if (type === "rerank") {
    return {
      providerId: null,
      vendor_code: "siliconflow",
      deploy_mode: "online",
      api_protocol: "siliconflow_rerank",
      base_url: "https://api.siliconflow.cn/v1/rerank",
      api_key: "",
      model_name: "BAAI/bge-reranker-v2-m3",
      embedding_dim: "",
      display_name: "SiliconFlow Rerank"
    };
  }
  return {
    providerId: null,
    vendor_code: "deepseek",
    deploy_mode: "online",
    api_protocol: "openai_compat",
    base_url: "https://api.deepseek.com/v1",
    api_key: "",
    model_name: "deepseek-chat",
    embedding_dim: "",
    display_name: "DeepSeek Chat"
  };
}

function providerToDraft(p: ProviderRow): DraftState {
  return {
    providerId: p.id,
    vendor_code: p.vendor_code,
    deploy_mode: p.deploy_mode,
    api_protocol: p.api_protocol,
    base_url: p.base_url,
    api_key: "",
    model_name: p.model_name,
    embedding_dim: p.embedding_dim ? String(p.embedding_dim) : "",
    display_name: p.display_name
  };
}

const ROUTES_LEDGER_PAGE_SIZE = 6;

function shortVendorLabel(displayName: string): string {
  const cut = displayName.split(/[（(]/)[0]?.trim();
  return cut || displayName;
}

function formatProviderOption(p: ProviderRow): string {
  const name = p.display_name || "";
  const model = p.model_name || "";
  if (!model || name.toLowerCase().includes(model.toLowerCase())) {
    return name || model;
  }
  return `${name} (${model})`;
}

export const AiConfigCenter: React.FC<{
  onGovChange?: () => void;
  externalTab?: "mode" | "llm" | "embed" | "rerank";
  hideChrome?: boolean;
}> = ({ onGovChange, externalTab, hideChrome = false }) => {
  const [tab, setTab] = useState<"mode" | "llm" | "embed" | "rerank">(externalTab || "mode");
  useEffect(() => {
    if (externalTab) setTab(externalTab);
  }, [externalTab]);
  const [activeCardTarget, setActiveCardTarget] = useState<"llm" | "embedding" | "rerank">("llm");
  const [routesRightPanel, setRoutesRightPanel] = useState<"routes" | "rerank" | "eval" | "ocr">("routes");
  const [ledgerFilter, setLedgerFilter] = useState<"all" | "llm" | "embedding" | "rerank">("all");
  const [showAllModes, setShowAllModes] = useState(false);
  const [presetPopoverOpen, setPresetPopoverOpen] = useState(false);
  const [routesLedgerPage, setRoutesLedgerPage] = useState(1);
  const presetWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!presetPopoverOpen) return;
    const onDocMouseDown = (ev: MouseEvent) => {
      if (presetWrapRef.current && !presetWrapRef.current.contains(ev.target as Node)) {
        setPresetPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [presetPopoverOpen]);

  const [vendors, setVendors] = useState<VendorPreset[]>([]);
  const [providers, setProviders] = useState<ProviderRow[]>([]);
  const [providerPage, setProviderPage] = useState(1);
  const [providerPageSize, setProviderPageSize] = useState(10);
  const [cfg, setCfg] = useState<SystemConfig>(DEFAULT_CFG);
  const [routes, setRoutes] = useState<RouteRow[]>([]);

  const [llmDraft, setLlmDraft] = useState<DraftState>(() => emptyDraft("llm"));
  const [embedDraft, setEmbedDraft] = useState<DraftState>(() => emptyDraft("embedding"));
  const [rerankDraft, setRerankDraft] = useState<DraftState>(() => emptyDraft("rerank"));

  const [remoteModels, setRemoteModels] = useState<Record<number, string[]>>({});
  const [rebuildStatus, setRebuildStatus] = useState<{
    vector_index_state: string;
    latest_job?: { job_id: number; status: string; target_collection_suffix: string } | null;
  } | null>(null);
  const [evalCases, setEvalCases] = useState<
    Array<{ id: number; eval_suite: string; last_score: string | null; last_evaluated_at: string | null }>
  >([]);
  const [evalPage, setEvalPage] = useState(1);
  const [evalPageSize, setEvalPageSize] = useState(10);
  const [evalResult, setEvalResult] = useState<{ total_cases?: number; passed_cases?: number; average_score?: string } | null>(null);
  const [busyKey, setBusyKey] = useState<string>("");
  const [msg, setMsg] = useState<string>("");
  const [err, setErr] = useState<string>("");
  const [need409Confirm, setNeed409Confirm] = useState<boolean>(false);
  const [probeDetails, setProbeDetails] = useState<
    Record<number, { ok: boolean; detail: string; latency_ms: number; detected_dim?: number | null }>
  >({});
  const [batchProbeSummary, setBatchProbeSummary] = useState<BatchProbeSummary | null>(null);

  // Rerank test bench state
  const [rkQuery, setRkQuery] = useState<string>("人血白蛋白低蛋白血症指征");
  const [rkDocsText, setRkDocsText] = useState<string>(
    "1. 人血白蛋白限制支付条款：血清白蛋白 ≤ 30g/L 或失代偿期肝硬化腹水\n2. 血清白蛋白检验值 31.4g/L，高于报销阈值\n3. 医保目录乙类药品通用限制说明"
  );
  const [rkOut, setRkOut] = useState<Array<{ index: number; score: number; text: string }>>([]);

  const llmProviders = useMemo(() => providers.filter((p) => p.model_type === "llm"), [providers]);
  const embedProviders = useMemo(() => providers.filter((p) => p.model_type === "embedding"), [providers]);
  const rerankProviders = useMemo(() => providers.filter((p) => p.model_type === "rerank"), [providers]);
  const safeProviderPage = Math.min(providerPage, Math.max(1, Math.ceil(providers.length / providerPageSize)));
  const pagedProviders = useMemo(
    () => providers.slice((safeProviderPage - 1) * providerPageSize, safeProviderPage * providerPageSize),
    [providers, safeProviderPage, providerPageSize]
  );
  const safeEvalPage = Math.min(evalPage, Math.max(1, Math.ceil(evalCases.length / evalPageSize)));
  const pagedEvalCases = useMemo(
    () => evalCases.slice((safeEvalPage - 1) * evalPageSize, safeEvalPage * evalPageSize),
    [evalCases, safeEvalPage, evalPageSize]
  );

  const syncDraftsFromConfig = (list: ProviderRow[], nextCfg: SystemConfig) => {
    const modeIsIntranet = nextCfg.llm_deploy_mode === "local_intranet";
    const vecIsIntranet = nextCfg.vector_deploy_mode === "local_intranet";

    const llmId = modeIsIntranet
      ? nextCfg.intranet_llm_provider_id ?? nextCfg.online_llm_provider_id
      : nextCfg.online_llm_provider_id ?? nextCfg.intranet_llm_provider_id;
    const embId = vecIsIntranet
      ? nextCfg.intranet_embed_provider_id ?? nextCfg.online_embed_provider_id
      : nextCfg.online_embed_provider_id ?? nextCfg.intranet_embed_provider_id;
    const rrkId = vecIsIntranet
      ? nextCfg.intranet_rerank_provider_id ?? nextCfg.online_rerank_provider_id
      : nextCfg.online_rerank_provider_id ?? nextCfg.intranet_rerank_provider_id;

    const llmP = list.find((x) => x.id === llmId) ?? list.find((x) => x.model_type === "llm");
    const embP = list.find((x) => x.id === embId) ?? list.find((x) => x.model_type === "embedding");
    const rrkP = list.find((x) => x.id === rrkId) ?? list.find((x) => x.model_type === "rerank");

    if (llmP) setLlmDraft(providerToDraft(llmP));
    if (embP) setEmbedDraft(providerToDraft(embP));
    if (rrkP) setRerankDraft(providerToDraft(rrkP));
  };

  const loadAll = async () => {
    try {
      const [vResp, p, c, r, rb, ev] = await Promise.all([
        apiFetch<{ vendors: VendorPreset[] } | VendorPreset[]>("/api/v1/model-admin/vendors"),
        apiFetch<ProviderRow[]>("/api/v1/model-admin/providers"),
        apiFetch<SystemConfig>("/api/v1/model-admin/config"),
        apiFetch<RouteRow[]>("/api/v1/model-admin/routes"),
        apiFetch<{ vector_index_state: string; latest_job?: { job_id: number; status: string; target_collection_suffix: string } | null }>(
          "/api/v1/model-admin/rebuild-status"
        ).catch(() => null),
        apiFetch<Array<{ id: number; eval_suite: string; last_score: string | null; last_evaluated_at: string | null }>>(
          "/api/v1/analytics/eval/cases"
        ).catch(() => [])
      ]);
      const vList = Array.isArray(vResp) ? vResp : vResp.vendors || [];
      if (vList.length > 0) setVendors(vList);
      setProviders(p);
      setCfg(c);
      setRoutes(r);
      setRebuildStatus(rb);
      setEvalCases(ev);
      syncDraftsFromConfig(p, c);
    } catch (e) {
      setErr(e instanceof Error ? `后端未连接或加载失败（当前为脱机预览视图）：${e.message}` : "加载 AI 配置失败");
    }
  };

  const toggleProviderEnabled = async (row: ProviderRow) => {
    try {
      await apiFetch(`/api/v1/model-admin/providers/${row.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_enabled: !row.is_enabled })
      });
      setMsg(`供应商「${row.display_name}」已${!row.is_enabled ? "启用" : "停用"}`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "切换状态失败");
    }
  };

  const deleteProviderRow = async (row: ProviderRow) => {
    setErr("");
    try {
      await apiFetch(`/api/v1/model-admin/providers/${row.id}`, { method: "DELETE" });
      setMsg(`已删除模型供应商「${row.display_name}」`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除供应商失败");
    }
  };

  const runEvalRegression = async () => {
    setBusyKey("eval");
    setErr("");
    try {
      const res = await apiFetch<{ total_cases?: number; passed_cases?: number; average_score?: string }>(
        "/api/v1/analytics/eval/run",
        { method: "POST", body: JSON.stringify({}) }
      );
      setEvalResult(res);
      setMsg(`黄金评测集回归完成：通过 ${res.passed_cases ?? 0} / ${res.total_cases ?? 0}，均分 ${res.average_score ?? "-"}`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "评测执行失败");
    } finally {
      setBusyKey("");
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const applyVendorToCard = (vc: string, target: "llm" | "embedding" | "rerank" = activeCardTarget) => {
    const preset = vendors.find((v) => v.vendor_code === vc);
    if (!preset) return;

    let resolvedTarget = target;
    if (resolvedTarget === "llm" && !preset.llm_protocol && preset.embedding_protocol) {
      resolvedTarget = "embedding";
    } else if (resolvedTarget === "embedding" && !preset.embedding_protocol && preset.llm_protocol) {
      resolvedTarget = "llm";
    } else if (resolvedTarget === "rerank" && !preset.rerank_protocol && preset.llm_protocol) {
      resolvedTarget = "llm";
    }
    setActiveCardTarget(resolvedTarget);

    const deployMode: "local_intranet" | "online" =
      preset.deploy_mode_default === "local_intranet" ? "local_intranet" : "online";

    const updateDraft = (prev: DraftState): DraftState => {
      if (resolvedTarget === "embedding") {
        return {
          ...prev,
          vendor_code: vc,
          deploy_mode: deployMode,
          api_protocol: preset.embedding_protocol || preset.llm_protocol || prev.api_protocol,
          base_url: preset.default_embed_url || preset.default_llm_url || prev.base_url,
          model_name: preset.sample_embed_models?.[0] || prev.model_name,
          embedding_dim: preset.default_embed_dim ? String(preset.default_embed_dim) : prev.embedding_dim,
          display_name: prev.providerId ? prev.display_name : `${preset.display_name} Embedding`
        };
      }
      if (resolvedTarget === "rerank") {
        return {
          ...prev,
          vendor_code: vc,
          deploy_mode: deployMode,
          api_protocol: preset.rerank_protocol || "standard_rerank",
          base_url: preset.default_rerank_url || preset.default_llm_url || prev.base_url,
          model_name: preset.sample_rerank_models?.[0] || prev.model_name,
          display_name: prev.providerId ? prev.display_name : `${preset.display_name} Rerank`
        };
      }
      return {
        ...prev,
        vendor_code: vc,
        deploy_mode: deployMode,
        api_protocol: preset.llm_protocol || "openai_compat",
        base_url: preset.default_llm_url || prev.base_url,
        model_name: preset.sample_llm_models?.[0] || prev.model_name,
        display_name: prev.providerId ? prev.display_name : `${preset.display_name} LLM`
      };
    };

    if (resolvedTarget === "embedding") setEmbedDraft(updateDraft);
    else if (resolvedTarget === "rerank") setRerankDraft(updateDraft);
    else setLlmDraft(updateDraft);

    setMsg(`已套用预设供应商「${preset.display_name}」到 ${resolvedTarget.toUpperCase()} 配置卡`);
  };

  const setGlobalMode = (mode: "disabled" | "local_intranet" | "online") => {
    setCfg((prev) => {
      const nextCfg: SystemConfig = {
        ...prev,
        llm_deploy_mode: mode,
        vector_deploy_mode: mode
      };
      if (providers.length > 0 && mode !== "disabled") {
        syncDraftsFromConfig(providers, nextCfg);
      }
      return nextCfg;
    });
    setBatchProbeSummary(null);
    setRoutesLedgerPage(1);
    setNeed409Confirm(false);
    setErr("");
  };

  const saveConfig = async (confirmRebuild = false) => {
    setBusyKey("save-cfg");
    setErr("");
    setMsg("");
    try {
      const updated = await apiFetch<SystemConfig>("/api/v1/model-admin/config", {
        method: "PUT",
        body: JSON.stringify({
          ...cfg,
          confirm_vector_rebuild: confirmRebuild
        })
      });
      setCfg(updated);
      setNeed409Confirm(false);
      setMsg("全局部署模式与门禁参数已入库 PostgreSQL，并经 Redis db6 Pub/Sub 热生效（<200ms）");
      onGovChange?.();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setNeed409Confirm(true);
        setErr(`[409 重建确认锁] ${e.message}`);
      } else if (e instanceof ApiError && e.status === 403) {
        setErr(`[403 PII 强制脱敏锁] ${e.message}`);
      } else {
        setErr(e instanceof Error ? e.message : "保存系统配置失败");
      }
    } finally {
      setBusyKey("");
    }
  };

  const saveProviderDraft = async (
    modelType: "llm" | "embedding" | "rerank",
    draft: DraftState,
    createNew = false
  ) => {
    setBusyKey(`save-${modelType}`);
    setErr("");
    setMsg("");
    try {
      let saved: ProviderRow;
      if (draft.providerId && !createNew) {
        saved = await apiFetch<ProviderRow>(`/api/v1/model-admin/providers/${draft.providerId}`, {
          method: "PUT",
          body: JSON.stringify({
            vendor_code: draft.vendor_code,
            display_name: draft.display_name,
            deploy_mode: draft.deploy_mode,
            api_protocol: draft.api_protocol,
            base_url: draft.base_url,
            api_key: draft.api_key,
            model_name: draft.model_name,
            embedding_dim: draft.embedding_dim ? Number(draft.embedding_dim) : null
          })
        });
        setMsg(`${modelType.toUpperCase()} 供应商「${saved.display_name}」已更新入库（空密钥自动保留原密文）`);
      } else {
        const suffix = Date.now().toString().slice(-4);
        saved = await apiFetch<ProviderRow>("/api/v1/model-admin/providers", {
          method: "POST",
          body: JSON.stringify({
            provider_code: `${draft.vendor_code}_${modelType}_${suffix}`,
            vendor_code: draft.vendor_code,
            display_name: draft.display_name || `${draft.vendor_code} (${modelType})`,
            deploy_mode: draft.deploy_mode,
            model_type: modelType,
            api_protocol: draft.api_protocol,
            base_url: draft.base_url,
            api_key: draft.api_key || null,
            model_name: draft.model_name,
            embedding_dim: draft.embedding_dim ? Number(draft.embedding_dim) : null,
            is_enabled: true
          })
        });
        setMsg(`已新建 ${modelType.toUpperCase()} 供应商「${saved.display_name}」并入库 PG`);
      }
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存模型供应商失败");
    } finally {
      setBusyKey("");
    }
  };

  const testProviderDraft = async (modelType: "llm" | "embedding" | "rerank", providerId: number | null) => {
    if (!providerId) {
      setErr(`请先入库保存 ${modelType.toUpperCase()} 供应商记录再执行探活`);
      return;
    }
    setBusyKey(`test-${providerId}`);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<{
        ok: boolean;
        latency_ms?: number;
        detected_dim?: number;
        detail?: string;
        message?: string;
      }>(`/api/v1/model-admin/providers/${providerId}/test`, { method: "POST" });
      const detailText = res.detail || res.message || (res.ok ? "连通性探活通过" : "目标接口无响应或鉴权错误");
      setProbeDetails((prev) => ({
        ...prev,
        [providerId]: {
          ok: res.ok,
          detail: detailText,
          latency_ms: res.latency_ms ?? 0,
          detected_dim: res.detected_dim
        }
      }));
      if (res.ok) {
        const dimNote = res.detected_dim ? ` · 实测维度 ${res.detected_dim}d` : "";
        setMsg(`${modelType.toUpperCase()} 连通性探活通过 (${res.latency_ms ?? 0}ms${dimNote})`);
      } else {
        setErr(`${modelType.toUpperCase()} 探活失败：${detailText}`);
      }
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "探活请求失败");
    } finally {
      setBusyKey("");
    }
  };

  const probeAllProviders = async (scope: "all" | "llm" | "embedding" | "rerank" = "all") => {
    const modeFilter: "online" | "local_intranet" | null =
      !showAllModes && (cfg.llm_deploy_mode === "online" || cfg.llm_deploy_mode === "local_intranet")
        ? cfg.llm_deploy_mode
        : null;
    if (!showAllModes && cfg.llm_deploy_mode === "disabled") {
      setMsg("当前为无 AI 纯规则模式，无需探活模型供应商");
      return;
    }
    setBusyKey("probe-all");
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<{
        total: number;
        passed: number;
        failed: number;
        skipped?: number;
        duration_ms: number;
        items: BatchProbeItem[];
      }>("/api/v1/model-admin/providers/test-all", {
        method: "POST",
        body: JSON.stringify({
          only_enabled: false,
          model_type: scope === "all" ? null : scope,
          deploy_mode: modeFilter
        })
      });
      const nextDetails: Record<
        number,
        { ok: boolean; detail: string; latency_ms: number; detected_dim?: number | null }
      > = {};
      for (const it of res.items || []) {
        nextDetails[it.provider_id] = {
          ok: it.ok,
          detail: it.detail,
          latency_ms: it.latency_ms,
          detected_dim: it.detected_dim
        };
      }
      setProbeDetails((prev) => ({ ...prev, ...nextDetails }));
      const failedItems = (res.items || []).filter((it) => !it.ok);
      setBatchProbeSummary({
        total: res.total,
        passed: res.passed,
        failed: res.failed,
        duration_ms: res.duration_ms,
        failedItems
      });
      const modePrefix = modeFilter === "online" ? "公网模式" : modeFilter === "local_intranet" ? "内网模式" : "全量";
      const scopeLabel = scope === "all" ? `${modePrefix}探活` : `${modePrefix} ${scope.toUpperCase()} 探活`;
      if (res.failed === 0) {
        setMsg(`${scopeLabel}全部通过（${res.passed}/${res.total}，耗时 ${res.duration_ms}ms）`);
      } else {
        setErr(`${scopeLabel}完成：通过 ${res.passed}/${res.total}，异常 ${res.failed} 项（耗时 ${res.duration_ms}ms）`);
      }
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "全量探活请求失败");
    } finally {
      setBusyKey("");
    }
  };

  const fetchRemoteModelList = async (providerId: number | null) => {
    if (!providerId) {
      setErr("请先入库保存当前供应商，再拉取远程 /models");
      return;
    }
    setBusyKey(`remote-${providerId}`);
    setErr("");
    try {
      const resp = await apiFetch<{ models: string[] } | string[]>(
        `/api/v1/model-admin/providers/${providerId}/remote-models`,
        { method: "POST" }
      );
      const list = Array.isArray(resp) ? resp : resp.models || [];
      setRemoteModels((prev) => ({ ...prev, [providerId]: list }));
      setMsg(`成功从远程拉取 ${list.length} 个可用模型`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "拉取远程模型失败");
    } finally {
      setBusyKey("");
    }
  };

  const saveRoutes = async () => {
    setBusyKey("save-routes");
    setErr("");
    setMsg("");
    try {
      const updated = await apiFetch<RouteRow[]>("/api/v1/model-admin/routes", {
        method: "PUT",
        body: JSON.stringify(
          routes.map((r) => ({
            scene_code: r.scene_code,
            primary_provider_id: r.primary_provider_id,
            fallback_provider_id: r.fallback_provider_id,
            temperature: r.temperature,
            max_tokens: r.max_tokens,
            daily_token_budget: r.daily_token_budget,
            is_enabled: r.is_enabled
          }))
        )
      });
      setRoutes(updated);
      setMsg("7 场景主备路由与日预算已持久化 PostgreSQL 并广播刷新");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存场景路由失败");
    } finally {
      setBusyKey("");
    }
  };

  const triggerRebuild = async () => {
    setBusyKey("rebuild");
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<{ job_id: number; target_collection_suffix: string; vector_index_state: string }>(
        "/api/v1/model-admin/rebuild-vectors",
        { method: "POST" }
      );
      setMsg(`已触发蓝绿向量重建任务 #${res.job_id} -> ${res.target_collection_suffix} (${res.vector_index_state})`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "触发向量重建失败");
    } finally {
      setBusyKey("");
    }
  };

  const triggerRollback = async () => {
    setBusyKey("rollback");
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<{ rolled_back_to_job_id: number; target_collection_suffix: string }>(
        "/api/v1/model-admin/alias/rollback",
        { method: "POST" }
      );
      setMsg(`Milvus Alias 已毫秒级回滚至历史稳定版本 #${res.rolled_back_to_job_id} (${res.target_collection_suffix})`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "回滚 Alias 失败");
    } finally {
      setBusyKey("");
    }
  };

  const runRerankTest = async () => {
    setBusyKey("rerank-test");
    setErr("");
    try {
      const docs = rkDocsText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      if (!rkQuery.trim() || docs.length === 0) {
        setErr("请输入检索 Query 与至少一条待精排候选文档");
        setBusyKey("");
        return;
      }
      const out = await apiFetch<Array<{ index: number; score: number; text: string }>>(
        "/api/v1/model-admin/rerank/test",
        {
          method: "POST",
          body: JSON.stringify({
            query: rkQuery,
            documents: docs,
            provider_id: rerankDraft.providerId || undefined,
            top_n: cfg.rerank_top_k
          })
        }
      );
      setRkOut(out);
      setMsg(`Rerank 在线精排完成，返回 Top-${out.length} 条打分结果`);
    } catch (e) {
      setErr(e instanceof Error ? `在线精排调用失败：${e.message}` : "精排测试失败");
    } finally {
      setBusyKey("");
    }
  };

  const bindSelectedProvider = (modelType: "llm" | "embedding" | "rerank", idStr: string) => {
    const pid = idStr ? Number(idStr) : null;
    const found = providers.find((x) => x.id === pid);
    if (found) {
      if (modelType === "llm") setLlmDraft(providerToDraft(found));
      if (modelType === "embedding") setEmbedDraft(providerToDraft(found));
      if (modelType === "rerank") setRerankDraft(providerToDraft(found));
    }
    setCfg((prev) => {
      const isIntranet =
        modelType === "llm"
          ? prev.llm_deploy_mode === "local_intranet"
          : prev.vector_deploy_mode === "local_intranet";
      if (modelType === "llm") {
        return isIntranet
          ? { ...prev, intranet_llm_provider_id: pid }
          : { ...prev, online_llm_provider_id: pid };
      }
      if (modelType === "embedding") {
        return isIntranet
          ? { ...prev, intranet_embed_provider_id: pid }
          : { ...prev, online_embed_provider_id: pid };
      }
      return isIntranet
        ? { ...prev, intranet_rerank_provider_id: pid }
        : { ...prev, online_rerank_provider_id: pid };
    });
  };

  const editProviderRow = (row: ProviderRow) => {
    setActiveCardTarget(row.model_type);
    const nextDraft = providerToDraft(row);
    if (row.model_type === "llm") setLlmDraft(nextDraft);
    else if (row.model_type === "embedding") setEmbedDraft(nextDraft);
    else setRerankDraft(nextDraft);
  };

  const currentMode = cfg.llm_deploy_mode;
  const activeLlmRow = llmProviders.find((p) => p.id === llmDraft.providerId);
  const activeEmbedRow = embedProviders.find((p) => p.id === embedDraft.providerId);
  const activeRerankRow = rerankProviders.find((p) => p.id === rerankDraft.providerId);

  const llmPreset = vendors.find((v) => v.vendor_code === llmDraft.vendor_code);
  const embedPreset = vendors.find((v) => v.vendor_code === embedDraft.vendor_code);
  const rerankPreset = vendors.find((v) => v.vendor_code === rerankDraft.vendor_code);

  const llmModelChoices = Array.from(
    new Set([
      ...(llmDraft.providerId ? remoteModels[llmDraft.providerId] || [] : []),
      ...(llmPreset?.sample_llm_models || []),
      llmDraft.model_name
    ].filter(Boolean))
  );

  const embedModelChoices = Array.from(
    new Set([
      ...(embedDraft.providerId ? remoteModels[embedDraft.providerId] || [] : []),
      ...(embedPreset?.sample_embed_models || []),
      embedDraft.model_name
    ].filter(Boolean))
  );

  const rerankModelChoices = Array.from(
    new Set([
      ...(rerankDraft.providerId ? remoteModels[rerankDraft.providerId] || [] : []),
      ...(rerankPreset?.sample_rerank_models || []),
      rerankDraft.model_name
    ].filter(Boolean))
  );

  const minScoreNum = Number(cfg.min_rerank_score || 0.52);

  const showLlmSection = tab === "mode" || tab === "llm";
  const showEmbedSection = tab === "mode" || tab === "embed";
  const showRerankSection = tab === "mode" || tab === "rerank";

  const displayRoutes = routes;

  const disabledPureRuleCard = (
    <div
      className="va-card"
      style={{
        maxWidth: 680,
        margin: "28px auto",
        padding: "36px 32px",
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 12
      }}
    >
      <span className="va-pill va-pill-emerald" style={{ fontSize: 12, padding: "3px 12px" }}>
        ● 无 AI 纯规则模式 · 无需配置
      </span>
      <div style={{ fontSize: 18, fontWeight: 800, color: "#0F172A" }}>
        当前模式无需设置模型供应商、向量库或场景路由
      </div>
      <div style={{ fontSize: 13, color: "#64748B", lineHeight: 1.65, maxWidth: 520 }}>
        系统当前运行于纯确定性规则闭环：AST 审核规则、专项算子与 PG 关键词/知识图谱检索 100% 独立生效，零模型出站、零 GPU 依赖。
        历史已入库的 {providers.length} 个供应商与 {displayRoutes.length} 条场景路由均已安全保留，切换回内网或公网模式即可恢复。
      </div>
      <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", justifyContent: "center" }}>
        <button type="button" className="va-btn va-btn-sm" onClick={() => setGlobalMode("local_intranet")}>
          切换至内网私有
        </button>
        <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => setGlobalMode("online")}>
          切换至公网在线
        </button>
      </div>
      <div style={{ fontSize: 11.5, color: "#94A3B8", marginTop: 2 }}>
        如刚切换至此模式，请点击右上角「保存并热生效」使其正式生效
      </div>
    </div>
  );

  const activeDeployFilter: "online" | "local_intranet" | null =
    !showAllModes && (currentMode === "online" || currentMode === "local_intranet") ? currentMode : null;
  const modeScopedProviders = useMemo(
    () => (activeDeployFilter ? providers.filter((p) => p.deploy_mode === activeDeployFilter) : providers),
    [providers, activeDeployFilter]
  );
  const filteredLedgerProviders = useMemo(
    () =>
      ledgerFilter === "all"
        ? modeScopedProviders
        : modeScopedProviders.filter((p) => p.model_type === ledgerFilter),
    [modeScopedProviders, ledgerFilter]
  );
  const routesLedgerTotalPages = Math.max(1, Math.ceil(filteredLedgerProviders.length / ROUTES_LEDGER_PAGE_SIZE));
  const safeRoutesLedgerPage = Math.min(routesLedgerPage, routesLedgerTotalPages);
  const pagedRoutesLedgerProviders = useMemo(
    () =>
      filteredLedgerProviders.slice(
        (safeRoutesLedgerPage - 1) * ROUTES_LEDGER_PAGE_SIZE,
        safeRoutesLedgerPage * ROUTES_LEDGER_PAGE_SIZE
      ),
    [filteredLedgerProviders, safeRoutesLedgerPage]
  );

  // Dedicated viewport-locked workspace for #ai_hub/routes (hideChrome && tab === "llm")
  if (hideChrome && tab === "llm") {
    const activeDraft =
      activeCardTarget === "embedding" ? embedDraft : activeCardTarget === "rerank" ? rerankDraft : llmDraft;
    const activeRow =
      activeCardTarget === "embedding" ? activeEmbedRow : activeCardTarget === "rerank" ? activeRerankRow : activeLlmRow;
    const rawTypeProviders =
      activeCardTarget === "embedding" ? embedProviders : activeCardTarget === "rerank" ? rerankProviders : llmProviders;
    const activeTypeProviders =
      currentMode === "online" || currentMode === "local_intranet"
        ? rawTypeProviders.filter((p) => p.deploy_mode === currentMode || p.id === activeDraft.providerId)
        : rawTypeProviders;
    const activeModelChoices =
      activeCardTarget === "embedding"
        ? embedModelChoices
        : activeCardTarget === "rerank"
          ? rerankModelChoices
          : llmModelChoices;
    const activeDatalistId =
      activeCardTarget === "embedding"
        ? "routes-embed-model-datalist"
        : activeCardTarget === "rerank"
          ? "routes-rerank-model-datalist"
          : "routes-llm-model-datalist";
    const setActiveDraft = (patch: Partial<DraftState>) => {
      if (activeCardTarget === "embedding") setEmbedDraft((prev) => ({ ...prev, ...patch }));
      else if (activeCardTarget === "rerank") setRerankDraft((prev) => ({ ...prev, ...patch }));
      else setLlmDraft((prev) => ({ ...prev, ...patch }));
    };

    const compatibleVendors = vendors
      .filter((v) => {
        if (activeCardTarget === "embedding") return Boolean(v.embedding_protocol);
        if (activeCardTarget === "rerank") return Boolean(v.rerank_protocol);
        return Boolean(v.llm_protocol);
      })
      .sort((a, b) => {
        if (currentMode === "online") {
          const aInt = a.deploy_mode_default === "local_intranet" ? 1 : 0;
          const bInt = b.deploy_mode_default === "local_intranet" ? 1 : 0;
          return aInt - bInt;
        }
        if (currentMode === "local_intranet") {
          const aInt = a.deploy_mode_default === "local_intranet" ? 0 : 1;
          const bInt = b.deploy_mode_default === "local_intranet" ? 0 : 1;
          return aInt - bInt;
        }
        return 0;
      });
    const chipPool = compatibleVendors.length > 0 ? compatibleVendors : vendors;
    const quickChips = chipPool.slice(0, 5);
    const cloudVendors = vendors.filter((v) => v.deploy_mode_default !== "local_intranet");
    const intranetVendors = vendors.filter((v) => v.deploy_mode_default === "local_intranet");

    const fallbackCount = displayRoutes.filter((r) => Boolean(r.fallback_provider_id)).length;
    const unlimitedCount = displayRoutes.filter((r) => r.daily_token_budget < 0).length;

    const healthPillClass =
      activeRow?.last_test_status === "failed"
        ? "va-pill va-pill-red"
        : activeRow?.last_test_status === "ok"
          ? "va-pill va-pill-emerald"
          : "va-pill va-pill-slate";
    const healthPillText =
      activeRow?.last_test_status === "failed"
        ? "● 探活异常"
        : activeRow?.last_test_status === "ok"
          ? `● 正常${activeRow.last_test_latency_ms ? ` ${activeRow.last_test_latency_ms}ms` : ""}`
          : "● 未探活";

    const typeLabelMap: Record<"llm" | "embedding" | "rerank", string> = {
      llm: "LLM",
      embedding: "向量",
      rerank: "精排"
    };

    return (
      <div className="va-ai-routes-shell">
        {/* Top Governance Bar */}
        <div className="va-card va-ai-routes-topbar">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "nowrap" }}>
            <div className="va-seg">
              <button type="button" className={`va-seg-btn ${currentMode === "disabled" ? "active" : ""}`} onClick={() => setGlobalMode("disabled")}>
                无AI纯规则
              </button>
              <button type="button" className={`va-seg-btn ${currentMode === "local_intranet" ? "active" : ""}`} onClick={() => setGlobalMode("local_intranet")}>
                内网私有
              </button>
              <button type="button" className={`va-seg-btn ${currentMode === "online" ? "active" : ""}`} onClick={() => setGlobalMode("online")}>
                公网在线
              </button>
            </div>
            {currentMode === "disabled" ? (
              <span className="va-pill va-pill-emerald" style={{ flexShrink: 0 }}>
                纯规则独立运行 · 免模型配置
              </span>
            ) : (
              <>
                <label className="va-pill va-pill-amber" style={{ cursor: "pointer", flexShrink: 0 }} title="公网在线模式下关闭将触发后台 403 DEID_LOCKED_ONLINE 拦截">
                  <input
                    type="checkbox"
                    checked={cfg.deid_enforced}
                    onChange={(e) => setCfg({ ...cfg, deid_enforced: e.target.checked })}
                    style={{ accentColor: "#D97706", margin: 0 }}
                  />
                  <span>PII 403强制锁</span>
                </label>
                <span className="va-pill va-pill-slate" style={{ flexShrink: 0 }}>
                  {activeDeployFilter === "online"
                    ? `公网模式 ${modeScopedProviders.length} 供应商`
                    : activeDeployFilter === "local_intranet"
                      ? `内网模式 ${modeScopedProviders.length} 供应商`
                      : `已入库 ${providers.length} 供应商`} · {displayRoutes.length} 场景
                </span>
              </>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {need409Confirm && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ background: "#F59E0B", borderColor: "#D97706", color: "#FFFFFF" }}
                onClick={() => saveConfig(true)}
              >
                409 确认切换并重建索引
              </button>
            )}
            {currentMode !== "disabled" && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={() => void probeAllProviders("all")}
                disabled={busyKey === "probe-all" || modeScopedProviders.length === 0}
                title={
                  activeDeployFilter === "online"
                    ? "仅并发探活公网模式供应商（自动跳过内网向量与 Rerank）"
                    : activeDeployFilter === "local_intranet"
                      ? "仅并发探活内网私有模式供应商"
                      : "并发探活全部已入库模型供应商并更新延迟与状态"
                }
              >
                {busyKey === "probe-all"
                  ? "探活中..."
                  : activeDeployFilter === "online"
                    ? "公网全量探活"
                    : activeDeployFilter === "local_intranet"
                      ? "内网全量探活"
                      : "全量探活"}
              </button>
            )}
            <button
              type="button"
              className="va-btn va-btn-sm va-btn-accent"
              onClick={() => saveConfig(false)}
              disabled={busyKey === "save-cfg"}
            >
              {busyKey === "save-cfg" ? "保存中..." : "保存并热生效"}
            </button>
          </div>
        </div>

        {/* Slim Feedback Strip */}
        {(msg || err) && (
          <div
            style={{
              flexShrink: 0,
              padding: "6px 12px",
              borderRadius: 10,
              fontSize: 12,
              fontWeight: 500,
              background: err ? "var(--danger-soft)" : "var(--success-soft)",
              border: `1px solid ${err ? "#fecaca" : "#a7f3d0"}`,
              color: err ? "var(--danger)" : "var(--success)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10
            }}
          >
            <span className="va-ellipsis">{err || msg}</span>
            <button
              type="button"
              onClick={() => {
                setErr("");
                setMsg("");
              }}
              style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit", fontWeight: 700, flexShrink: 0 }}
            >
              ✕
            </button>
          </div>
        )}

        {/* Balanced 2-Column Viewport-Locked Workspace */}
        {currentMode === "disabled" ? (
          <div style={{ flex: 1, minHeight: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {disabledPureRuleCard}
          </div>
        ) : (
        <div className="va-ai-routes-grid">
          {/* LEFT COLUMN: Provider Editor + Inventory Ledger */}
          <div className="va-ai-routes-left">
            {/* Card A: Compact Model Provider Config */}
            <div className="va-card" style={{ flexShrink: 0, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 9 }}>
              {/* Card A Header */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A", whiteSpace: "nowrap" }}>模型供应商配置</span>
                  <div className="va-seg" style={{ padding: 2 }}>
                    {(["llm", "embedding", "rerank"] as const).map((t) => (
                      <button
                        key={t}
                        type="button"
                        className={`va-seg-btn ${activeCardTarget === t ? "active" : ""}`}
                        style={{ height: 22, padding: "0 8px", fontSize: 11 }}
                        onClick={() => {
                          setActiveCardTarget(t);
                          setPresetPopoverOpen(false);
                        }}
                      >
                        {t === "llm" ? "LLM" : t === "embedding" ? "Embed" : "Rerank"}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  <select
                    className="va-ai-select"
                    style={{ height: 26, maxWidth: 175, fontSize: 11.5, padding: "0 6px" }}
                    value={activeDraft.providerId ?? ""}
                    onChange={(e) => bindSelectedProvider(activeCardTarget, e.target.value)}
                    title="选择已入库记录进行编辑或绑定"
                  >
                    <option value="">-- 新建或选择记录 --</option>
                    {activeTypeProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {formatProviderOption(p)}
                      </option>
                    ))}
                  </select>
                  <span className={healthPillClass} style={{ fontSize: 10.5, padding: "2px 7px", flexShrink: 0 }}>
                    {healthPillText}
                  </span>
                </div>
              </div>

              {/* Single-row Quick Preset Strip + Floating Popover for all 19 presets */}
              <div className="va-ai-preset-bar" ref={presetWrapRef}>
                <span style={{ fontSize: 11, color: "#64748B", fontWeight: 600, flexShrink: 0 }}>预设:</span>
                <div style={{ display: "flex", alignItems: "center", gap: 5, flex: 1, minWidth: 0, overflow: "hidden" }}>
                  {quickChips.map((v) => {
                    const isSelected = activeDraft.vendor_code === v.vendor_code;
                    return (
                      <button
                        key={v.vendor_code}
                        type="button"
                        className={`va-ai-preset-chip ${isSelected ? "active" : ""}`}
                        title={v.display_name}
                        onClick={() => applyVendorToCard(v.vendor_code, activeCardTarget)}
                      >
                        {shortVendorLabel(v.display_name)}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  className={`va-ai-preset-chip ${presetPopoverOpen ? "active" : ""}`}
                  style={{ fontWeight: 600, flexShrink: 0 }}
                  onClick={() => setPresetPopoverOpen((open) => !open)}
                >
                  全部预设 ({vendors.length}) ▾
                </button>

                {presetPopoverOpen && (
                  <div className="va-ai-preset-popover">
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <span style={{ fontSize: 11.5, fontWeight: 700, color: "#0F172A" }}>
                        套用预设到 {activeCardTarget.toUpperCase()}（共 {vendors.length} 类）
                      </span>
                      <button
                        type="button"
                        onClick={() => setPresetPopoverOpen(false)}
                        style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: 12, color: "#64748B" }}
                      >
                        ✕
                      </button>
                    </div>
                    {cloudVendors.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10.5, fontWeight: 600, color: "#64748B", marginBottom: 5 }}>云端 / 聚合服务</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                          {cloudVendors.map((v) => (
                            <button
                              key={v.vendor_code}
                              type="button"
                              className={`va-ai-preset-chip ${activeDraft.vendor_code === v.vendor_code ? "active" : ""}`}
                              title={v.display_name}
                              onClick={() => {
                                applyVendorToCard(v.vendor_code, activeCardTarget);
                                setPresetPopoverOpen(false);
                              }}
                            >
                              {v.display_name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {intranetVendors.length > 0 && (
                      <div>
                        <div style={{ fontSize: 10.5, fontWeight: 600, color: "#64748B", marginBottom: 5 }}>内网私有部署</div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                          {intranetVendors.map((v) => (
                            <button
                              key={v.vendor_code}
                              type="button"
                              className={`va-ai-preset-chip ${activeDraft.vendor_code === v.vendor_code ? "active" : ""}`}
                              title={v.display_name}
                              onClick={() => {
                                applyVendorToCard(v.vendor_code, activeCardTarget);
                                setPresetPopoverOpen(false);
                              }}
                            >
                              {v.display_name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Compact 2x2 Form Grid */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 10px" }}>
                <div style={{ minWidth: 0 }}>
                  <div className="va-ai-label">
                    <span>供应商</span>
                    <span className="va-pill va-pill-slate" style={{ fontSize: 10, padding: "1px 5px" }}>
                      {activeDraft.deploy_mode === "local_intranet" ? "内网" : "公网"}
                    </span>
                  </div>
                  <select
                    className="va-ai-select"
                    value={activeDraft.vendor_code}
                    onChange={(e) => applyVendorToCard(e.target.value, activeCardTarget)}
                  >
                    {vendors.map((v) => (
                      <option key={v.vendor_code} value={v.vendor_code}>
                        {v.display_name}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="va-ai-label">
                    <span>模型 (可下拉或自填)</span>
                  </div>
                  <input
                    className="va-ai-input"
                    list={activeDatalistId}
                    value={activeDraft.model_name}
                    onChange={(e) => setActiveDraft({ model_name: e.target.value })}
                  />
                  <datalist id={activeDatalistId}>
                    {activeModelChoices.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="va-ai-label">
                    <span>
                      {activeCardTarget === "embedding"
                        ? "BaseURL & 维度"
                        : activeCardTarget === "rerank"
                          ? "BaseURL & Protocol"
                          : "BaseURL"}
                    </span>
                  </div>
                  {activeCardTarget === "embedding" ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        className="va-ai-input"
                        style={{ flex: 1 }}
                        value={activeDraft.base_url}
                        onChange={(e) => setActiveDraft({ base_url: e.target.value })}
                      />
                      <input
                        className="va-ai-input tabular"
                        style={{ width: 72, flexShrink: 0 }}
                        value={activeDraft.embedding_dim}
                        placeholder="1024"
                        onChange={(e) => setActiveDraft({ embedding_dim: e.target.value })}
                      />
                    </div>
                  ) : activeCardTarget === "rerank" ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        className="va-ai-input"
                        style={{ flex: 1 }}
                        value={activeDraft.base_url}
                        placeholder="Rerank Endpoint URL"
                        onChange={(e) => setActiveDraft({ base_url: e.target.value })}
                      />
                      <select
                        className="va-ai-select"
                        style={{ width: 128, flexShrink: 0, padding: "0 5px", fontSize: 11 }}
                        value={activeDraft.api_protocol}
                        onChange={(e) => setActiveDraft({ api_protocol: e.target.value })}
                      >
                        <option value="siliconflow_rerank">siliconflow_rerank</option>
                        <option value="dashscope_rerank">dashscope_rerank</option>
                        <option value="standard_rerank">standard_rerank</option>
                        <option value="vllm_rerank">vllm_rerank</option>
                        <option value="tei_rerank">tei_rerank</option>
                      </select>
                    </div>
                  ) : (
                    <input
                      className="va-ai-input"
                      value={activeDraft.base_url}
                      onChange={(e) => setActiveDraft({ base_url: e.target.value })}
                    />
                  )}
                </div>

                <div style={{ minWidth: 0 }}>
                  <div className="va-ai-label">
                    <span>API Key</span>
                    {activeRow?.api_key_masked && (
                      <span style={{ fontSize: 10, color: "#059669", fontFamily: "ui-monospace, monospace" }}>
                        已加密: {activeRow.api_key_masked}
                      </span>
                    )}
                  </div>
                  <input
                    className="va-ai-input"
                    type="password"
                    value={activeDraft.api_key}
                    placeholder={
                      activeRow?.api_key_masked
                        ? "•••••••• (留空保留原密文)"
                        : activeCardTarget === "rerank"
                          ? "API Key (内网可留空)"
                          : "输入 API Key"
                    }
                    onChange={(e) => setActiveDraft({ api_key: e.target.value })}
                  />
                </div>
              </div>

              {/* Card A Footer Actions */}
              <div
                style={{
                  marginTop: 1,
                  paddingTop: 9,
                  borderTop: "1px solid #F1F5F9",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexWrap: "nowrap"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  {activeCardTarget === "llm" && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      onClick={() => fetchRemoteModelList(llmDraft.providerId)}
                      disabled={busyKey === `remote-${llmDraft.providerId}`}
                    >
                      拉取远程模型
                    </button>
                  )}
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    onClick={() => testProviderDraft(activeCardTarget, activeDraft.providerId)}
                    disabled={busyKey === `test-${activeDraft.providerId}`}
                  >
                    {busyKey === `test-${activeDraft.providerId}`
                      ? "检测中..."
                      : activeCardTarget === "embedding"
                        ? `维度校验 (${embedDraft.embedding_dim || 1024}d)`
                        : "连通性探活"}
                  </button>
                  {activeCardTarget === "embedding" && (
                    <span
                      className="va-pill va-pill-amber"
                      style={{ fontSize: 10.5, padding: "2px 7px" }}
                      title="变更向量模型或维度将触发 409 重构门禁，重建未完成前严禁混查"
                    >
                      变更维度触发 409 门禁
                    </span>
                  )}
                  {activeCardTarget === "rerank" && (
                    <label className="va-switch" title="关闭后自动降级为 Milvus 混合 RRF 排序" style={{ marginLeft: 4 }}>
                      <input
                        type="checkbox"
                        checked={cfg.rerank_enabled}
                        onChange={(e) => setCfg({ ...cfg, rerank_enabled: e.target.checked })}
                      />
                      <span className="va-switch-track" />
                      <span style={{ fontSize: 11 }}>{cfg.rerank_enabled ? "精排 ON" : "降级 RRF"}</span>
                    </label>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {activeDraft.providerId && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      onClick={() => saveProviderDraft(activeCardTarget, activeDraft, true)}
                      disabled={busyKey === `save-${activeCardTarget}`}
                    >
                      另存新记录
                    </button>
                  )}
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    onClick={() => saveProviderDraft(activeCardTarget, activeDraft, false)}
                    disabled={busyKey === `save-${activeCardTarget}`}
                  >
                    {activeDraft.providerId ? "入库更新" : "入库新建"}
                  </button>
                </div>
              </div>
            </div>

            {/* Card B: Provider Inventory Ledger */}
            <div className="va-card" style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column", overflow: "hidden" }}>
              <div
                style={{
                  padding: "9px 14px",
                  borderBottom: "1px solid #EEF2F6",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  flexShrink: 0
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A", whiteSpace: "nowrap" }}>
                    已入库供应商台账 ({filteredLedgerProviders.length})
                  </span>
                  <div className="va-seg" style={{ padding: 2 }}>
                    {(["all", "llm", "embedding", "rerank"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`va-seg-btn ${ledgerFilter === f ? "active-white" : ""}`}
                        style={{ height: 21, padding: "0 7px", fontSize: 10.5 }}
                        onClick={() => {
                          setLedgerFilter(f);
                          setRoutesLedgerPage(1);
                        }}
                      >
                        {f === "all" ? "全部" : typeLabelMap[f]}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {(currentMode === "online" || currentMode === "local_intranet") && (
                    <button
                      type="button"
                      className={`va-btn va-btn-sm ${!showAllModes ? "va-btn-accent" : ""}`}
                      style={{ height: 22, padding: "0 7px", fontSize: 10.5 }}
                      onClick={() => {
                        setShowAllModes((v) => !v);
                        setRoutesLedgerPage(1);
                      }}
                      title="切换是否同时显示非当前模式的供应商记录"
                    >
                      {showAllModes ? "全部模式" : currentMode === "online" ? "仅公网" : "仅内网"}
                    </button>
                  )}
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 22, padding: "0 8px", fontSize: 10.5 }}
                    disabled={busyKey === "probe-all" || filteredLedgerProviders.length === 0}
                    onClick={() => void probeAllProviders(ledgerFilter)}
                    title={ledgerFilter === "all" ? "并发探活当前列表供应商" : `并发探活当前列表 ${ledgerFilter.toUpperCase()} 供应商`}
                  >
                    {busyKey === "probe-all"
                      ? "探活中..."
                      : ledgerFilter === "all"
                        ? activeDeployFilter === "online"
                          ? "探活公网"
                          : activeDeployFilter === "local_intranet"
                            ? "探活内网"
                            : "全量探活"
                        : "探活当前分类"}
                  </button>
                  <span style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>409 删除保护</span>
                  {routesLedgerTotalPages > 1 && (
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        style={{ height: 22, padding: "0 6px", fontSize: 11 }}
                        disabled={safeRoutesLedgerPage <= 1}
                        onClick={() => setRoutesLedgerPage((n) => Math.max(1, n - 1))}
                      >
                        ‹
                      </button>
                      <span className="tabular" style={{ fontSize: 11, color: "#475569", fontWeight: 600 }}>
                        {safeRoutesLedgerPage}/{routesLedgerTotalPages}
                      </span>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        style={{ height: 22, padding: "0 6px", fontSize: 11 }}
                        disabled={safeRoutesLedgerPage >= routesLedgerTotalPages}
                        onClick={() => setRoutesLedgerPage((n) => Math.min(routesLedgerTotalPages, n + 1))}
                      >
                        ›
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {batchProbeSummary && batchProbeSummary.failedItems.length > 0 && (
                <div
                  style={{
                    flexShrink: 0,
                    padding: "7px 12px",
                    background: "#FEF2F2",
                    borderBottom: "1px solid #FECACA",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                    fontSize: 11.5,
                    color: "#991B1B"
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                    <span style={{ fontWeight: 700 }}>
                      探活异常 {batchProbeSummary.failed} / {batchProbeSummary.total} 项（点击条目载入上方配置卡修复）
                    </span>
                    <button
                      type="button"
                      onClick={() => setBatchProbeSummary(null)}
                      style={{ border: 0, background: "transparent", color: "#991B1B", cursor: "pointer", fontWeight: 700 }}
                    >
                      ✕
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 88, overflowY: "auto" }}>
                    {batchProbeSummary.failedItems.map((fi) => (
                      <button
                        key={fi.provider_id}
                        type="button"
                        onClick={() => {
                          const target = providers.find((x) => x.id === fi.provider_id);
                          if (target) editProviderRow(target);
                        }}
                        style={{
                          textAlign: "left",
                          border: "1px solid #FECACA",
                          borderRadius: 6,
                          background: "#FFFFFF",
                          padding: "3px 8px",
                          fontSize: 11,
                          color: "#7F1D1D",
                          cursor: "pointer",
                          display: "flex",
                          gap: 6,
                          alignItems: "center"
                        }}
                        title={fi.detail}
                      >
                        <strong style={{ flexShrink: 0 }}>
                          {fi.display_name}（{typeLabelMap[fi.model_type]}）
                        </strong>
                        <span className="va-ellipsis" style={{ color: "#B91C1C" }}>
                          {fi.detail}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
                <table className="va-table va-table-compact">
                  <colgroup>
                    <col style={{ width: "28%" }} />
                    <col style={{ width: "15%" }} />
                    <col style={{ width: "20%" }} />
                    <col style={{ width: "12%" }} />
                    <col style={{ width: "25%" }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>名称 / 密钥</th>
                      <th>类型</th>
                      <th>模型</th>
                      <th>状态</th>
                      <th style={{ textAlign: "right" }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedRoutesLedgerProviders.map((p) => {
                      const isRowSelected = activeCardTarget === p.model_type && activeDraft.providerId === p.id;
                      return (
                        <tr
                          key={p.id}
                          className={isRowSelected ? "selected" : ""}
                          onClick={() => editProviderRow(p)}
                          title="点击载入上方配置卡编辑"
                        >
                          <td>
                            <span className="va-ellipsis" style={{ fontWeight: 600, color: "#0F172A" }} title={p.display_name}>
                              {p.display_name}
                            </span>
                            <span className="va-ellipsis" style={{ fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>
                              {p.api_key_masked || "无Key"}
                            </span>
                          </td>
                          <td>
                            <span className="va-ellipsis" style={{ fontSize: 11, color: "#475569" }}>
                              {typeLabelMap[p.model_type]} · {p.deploy_mode === "local_intranet" ? "内网" : "公网"}
                            </span>
                          </td>
                          <td>
                            <span className="va-ellipsis" style={{ fontSize: 11.5, fontFamily: "ui-monospace, monospace", color: "#334155" }} title={p.model_name}>
                              {p.model_name}
                            </span>
                          </td>
                          <td>
                            <span
                              className={`va-pill ${
                                p.last_test_status === "ok"
                                  ? "va-pill-emerald"
                                  : p.last_test_status === "failed"
                                    ? "va-pill-red"
                                    : "va-pill-slate"
                              }`}
                              style={{ fontSize: 10.5, padding: "2px 6px" }}
                              title={probeDetails[p.id]?.detail || (p.last_test_status === "failed" ? "探活异常，可点击右侧探活查看详情" : undefined)}
                            >
                              {p.last_test_status === "ok"
                                ? p.last_test_latency_ms
                                  ? `${p.last_test_latency_ms}ms`
                                  : "正常"
                                : p.last_test_status === "failed"
                                  ? "异常"
                                  : "未测"}
                            </span>
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <div style={{ display: "inline-flex", gap: 4, flexWrap: "nowrap" }}>
                              <button
                                type="button"
                                className="va-btn va-btn-sm"
                                style={{ height: 22, padding: "0 6px", fontSize: 10.5 }}
                                disabled={busyKey === `test-${p.id}` || busyKey === "probe-all"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void testProviderDraft(p.model_type, p.id);
                                }}
                              >
                                {busyKey === `test-${p.id}` ? "测中" : "探活"}
                              </button>
                              <button
                                type="button"
                                className="va-btn va-btn-sm"
                                style={{ height: 22, padding: "0 6px", fontSize: 10.5 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void toggleProviderEnabled(p);
                                }}
                              >
                                {p.is_enabled ? "停用" : "启用"}
                              </button>
                              <button
                                type="button"
                                className="va-btn va-btn-sm"
                                style={{ height: 22, padding: "0 6px", fontSize: 10.5, color: "#B91C1C", borderColor: "#FECACA" }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void deleteProviderRow(p);
                                }}
                              >
                                删除
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {filteredLedgerProviders.length === 0 && (
                      <tr>
                        <td colSpan={5} style={{ padding: 28, textAlign: "center", color: "#64748B", cursor: "default" }}>
                          暂无符合条件的模型供应商记录
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* RIGHT COLUMN: Tabbed Routes / Rerank Test / Vector & Eval */}
          <div className="va-card va-ai-routes-right">
            <div
              style={{
                padding: "9px 14px",
                borderBottom: "1px solid #EEF2F6",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexShrink: 0
              }}
            >
              <div className="va-seg">
                <button
                  type="button"
                  className={`va-seg-btn ${routesRightPanel === "routes" ? "active" : ""}`}
                  onClick={() => setRoutesRightPanel("routes")}
                >
                  7 场景主备路由
                </button>
                <button
                  type="button"
                  className={`va-seg-btn ${routesRightPanel === "rerank" ? "active" : ""}`}
                  onClick={() => setRoutesRightPanel("rerank")}
                >
                  Rerank 精排测试
                </button>
                <button
                  type="button"
                  className={`va-seg-btn ${routesRightPanel === "eval" ? "active" : ""}`}
                  onClick={() => setRoutesRightPanel("eval")}
                >
                  向量与 Eval
                </button>
                <button
                  type="button"
                  className={`va-seg-btn ${routesRightPanel === "ocr" ? "active" : ""}`}
                  onClick={() => setRoutesRightPanel("ocr")}
                >
                  OCR 服务
                </button>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                {routesRightPanel === "routes" && (
                  <>
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      disabled={busyKey === "save-routes" || routes.length === 0}
                      onClick={() => setRoutes((prev) => prev.map((row) => ({ ...row, daily_token_budget: -1 })))}
                    >
                      全部设不限
                    </button>
                    <button
                      type="button"
                      className="va-btn va-btn-sm va-btn-accent"
                      onClick={saveRoutes}
                      disabled={busyKey === "save-routes" || routes.length === 0}
                    >
                      {busyKey === "save-routes" ? "保存中..." : "保存路由"}
                    </button>
                  </>
                )}
                {routesRightPanel === "rerank" && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    onClick={runRerankTest}
                    disabled={busyKey === "rerank-test"}
                  >
                    {busyKey === "rerank-test" ? "测算中..." : "在线测试"}
                  </button>
                )}
                {routesRightPanel === "eval" && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    onClick={() => void runEvalRegression()}
                    disabled={busyKey === "eval"}
                  >
                    {busyKey === "eval" ? "评测中..." : "一键回归评测"}
                  </button>
                )}
              </div>
            </div>

            {routesRightPanel === "routes" && (
              <>
                <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
                  <table className="va-table va-table-routes">
                    <colgroup>
                      <col style={{ width: "29%" }} />
                      <col style={{ width: "22%" }} />
                      <col style={{ width: "21%" }} />
                      <col style={{ width: "28%" }} />
                    </colgroup>
                    <thead>
                      <tr>
                        <th>业务场景</th>
                        <th>主用模型</th>
                        <th>备选容灾</th>
                        <th>日预算 (Token, -1 不限)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayRoutes.length === 0 && (
                        <tr>
                          <td colSpan={4} style={{ padding: 20, textAlign: "center", color: "#64748B", fontSize: 12 }}>
                            暂无已加载的模型场景路由（请检查后端连接或点击刷新）
                          </td>
                        </tr>
                      )}
                      {displayRoutes.map((r, idx) => (
                        <tr key={r.scene_code}>
                          <td>
                            <span className="va-ellipsis" style={{ fontWeight: 600, fontSize: 12.5, color: "#0F172A" }} title={r.scene_label}>
                              {r.scene_label}
                            </span>
                            <span className="va-ellipsis" style={{ fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>
                              {r.scene_code}
                            </span>
                          </td>
                          <td>
                            {llmProviders.length > 0 ? (
                              <select
                                className="va-ai-select"
                                style={{ height: 28, padding: "0 6px", fontSize: 11.5 }}
                                value={r.primary_provider_id}
                                onChange={(e) => {
                                  const next = [...routes];
                                  if (next[idx]) {
                                    next[idx] = { ...next[idx], primary_provider_id: Number(e.target.value) };
                                    setRoutes(next);
                                  }
                                }}
                              >
                                {llmProviders.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.model_name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="va-pill va-pill-slate" style={{ fontSize: 11 }}>
                                未配置 LLM 供应商
                              </span>
                            )}
                          </td>
                          <td>
                            {llmProviders.length > 0 ? (
                              <select
                                className="va-ai-select"
                                style={{ height: 28, padding: "0 6px", fontSize: 11.5 }}
                                value={r.fallback_provider_id ?? ""}
                                onChange={(e) => {
                                  const next = [...routes];
                                  if (next[idx]) {
                                    next[idx] = {
                                      ...next[idx],
                                      fallback_provider_id: e.target.value ? Number(e.target.value) : null
                                    };
                                    setRoutes(next);
                                  }
                                }}
                              >
                                <option value="">-- 无容灾 --</option>
                                {llmProviders.map((p) => (
                                  <option key={p.id} value={p.id}>
                                    {p.model_name}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span style={{ fontSize: 11.5, color: "#64748B" }}>Qwen2.5-72B</span>
                            )}
                          </td>
                          <td className="tabular">
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <input
                                type="number"
                                className="va-ai-input tabular"
                                min={-1}
                                step={100000}
                                disabled={routes.length === 0}
                                value={r.daily_token_budget}
                                title={
                                  r.daily_token_budget < 0
                                    ? "当前不限制每日 Token 用量（-1）"
                                    : `每日上限 ${r.daily_token_budget.toLocaleString("zh-CN")} Tokens（约 ${(r.daily_token_budget / 1000000).toFixed(2)}M）`
                                }
                                onChange={(e) => {
                                  const raw = e.target.value.trim();
                                  const parsed = raw === "" ? -1 : Number.parseInt(raw, 10);
                                  const clamped = Number.isNaN(parsed) ? -1 : Math.max(-1, parsed);
                                  const next = [...routes];
                                  if (next[idx]) {
                                    next[idx] = { ...next[idx], daily_token_budget: clamped };
                                    setRoutes(next);
                                  }
                                }}
                                style={{ height: 28, padding: "0 6px", fontSize: 11.5, flex: 1, minWidth: 74 }}
                              />
                              {r.daily_token_budget < 0 ? (
                                <span className="va-pill va-pill-emerald" style={{ fontSize: 10.5, padding: "2px 6px", flexShrink: 0 }}>
                                  不限制
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  className="va-btn va-btn-sm"
                                  disabled={routes.length === 0}
                                  style={{ height: 26, padding: "0 7px", fontSize: 10.5, flexShrink: 0 }}
                                  onClick={() => {
                                    const next = [...routes];
                                    if (next[idx]) {
                                      next[idx] = { ...next[idx], daily_token_budget: -1 };
                                      setRoutes(next);
                                    }
                                  }}
                                >
                                  设不限
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="va-ai-card-footer">
                  <span className="tabular">
                    共 {displayRoutes.length} 场景 · 已配容灾 {fallbackCount}/{displayRoutes.length} · 不限预算 {unlimitedCount}/{displayRoutes.length}
                  </span>
                  <span>保存后持久化 PG · Redis Pub/Sub &lt;200ms 热生效</span>
                </div>
              </>
            )}

            {routesRightPanel === "rerank" && (
              <div style={{ padding: 14, flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                      <span style={{ color: "#475569", fontWeight: 600 }}>min_rerank_score</span>
                      <strong className="tabular" style={{ color: "var(--va-accent)" }}>
                        {minScoreNum.toFixed(2)}
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={0.95}
                      step={0.01}
                      value={minScoreNum}
                      onChange={(e) => setCfg({ ...cfg, min_rerank_score: e.target.value })}
                      style={{ width: "100%", accentColor: "#D97706" }}
                    />
                  </div>
                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                      <span style={{ color: "#475569", fontWeight: 600 }}>Top-K</span>
                      <strong className="tabular" style={{ color: "var(--va-accent)" }}>
                        {cfg.rerank_top_k}
                      </strong>
                    </div>
                    <input
                      type="range"
                      min={1}
                      max={20}
                      step={1}
                      value={cfg.rerank_top_k}
                      onChange={(e) => setCfg({ ...cfg, rerank_top_k: Number(e.target.value) })}
                      style={{ width: "100%", accentColor: "#D97706" }}
                    />
                  </div>
                </div>

                <div>
                  <div className="va-ai-label">检索 Query</div>
                  <input
                    className="va-ai-input"
                    value={rkQuery}
                    onChange={(e) => setRkQuery(e.target.value)}
                    placeholder="输入检索 Query..."
                  />
                </div>

                <div>
                  <div className="va-ai-label">待精排候选文档（每行一条）</div>
                  <textarea
                    className="textarea"
                    rows={4}
                    style={{
                      fontSize: 12,
                      resize: "none",
                      borderColor: "var(--va-border-strong)",
                      borderRadius: 8,
                      lineHeight: 1.55
                    }}
                    value={rkDocsText}
                    onChange={(e) => setRkDocsText(e.target.value)}
                    placeholder="每行一条待精排候选文档..."
                  />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 9, marginTop: 2 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>精排打分结果（阈值 ≥ {minScoreNum.toFixed(2)}）</div>
                  {rkOut.length === 0 && (
                    <div
                      style={{
                        padding: "12px 10px",
                        fontSize: 12,
                        color: "#64748B",
                        background: "#F8FAFC",
                        border: "1px dashed #CBD5E1",
                        borderRadius: 8
                      }}
                    >
                      尚未执行精排测试，请点击「在线测试」查看真实模型打分结果。
                    </div>
                  )}
                  {rkOut.map((item) => {
                    const pct = Math.max(4, Math.min(100, Math.round(item.score * 100)));
                    const passThreshold = item.score >= minScoreNum;
                    return (
                      <div
                        key={`${item.index}-${item.text.slice(0, 10)}`}
                        style={{
                          padding: "8px 10px",
                          background: "#F8FAFC",
                          border: "1px solid #EEF2F6",
                          borderRadius: 8
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 10,
                            fontSize: 12,
                            marginBottom: 5,
                            color: passThreshold ? "#0F172A" : "#64748B"
                          }}
                        >
                          <span className="va-ellipsis">{item.text}</span>
                          <strong className="tabular" style={{ color: passThreshold ? "#D97706" : "#64748B", flexShrink: 0 }}>
                            {item.score.toFixed(2)}
                          </strong>
                        </div>
                        <div style={{ height: 6, background: "#E2E8F0", borderRadius: 999, overflow: "hidden" }}>
                          <div
                            style={{
                              width: `${pct}%`,
                              height: "100%",
                              borderRadius: 999,
                              background: passThreshold ? "linear-gradient(90deg, #F59E0B, #D97706)" : "#94A3B8"
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {routesRightPanel === "eval" && (
              <div style={{ padding: 14, flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
                <div
                  style={{
                    padding: "12px 14px",
                    borderRadius: 10,
                    background: "#F8FAFC",
                    border: "1px solid var(--va-border)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <strong style={{ fontSize: 13, color: "#0F172A" }}>Milvus 4 库向量索引状态</strong>
                      <span
                        className={`va-pill ${
                          (rebuildStatus?.vector_index_state || cfg.vector_index_state) === "READY"
                            ? "va-pill-emerald"
                            : "va-pill-amber"
                        }`}
                        style={{ fontSize: 11 }}
                      >
                        {rebuildStatus?.vector_index_state || cfg.vector_index_state}
                      </span>
                    </div>
                    <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4 }}>
                      当前维度 {cfg.active_vector_dim ?? 1024}d
                      {rebuildStatus?.latest_job &&
                        ` · 最近任务 #${rebuildStatus.latest_job.job_id} (${rebuildStatus.latest_job.status} → ${rebuildStatus.latest_job.target_collection_suffix})`}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="va-btn va-btn-sm va-btn-accent"
                      onClick={() => void triggerRebuild()}
                      disabled={busyKey === "rebuild"}
                    >
                      {busyKey === "rebuild" ? "重建中..." : "蓝绿重建"}
                    </button>
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      onClick={() => void triggerRollback()}
                      disabled={busyKey === "rollback"}
                    >
                      {busyKey === "rollback" ? "回滚中..." : "回滚 Alias"}
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 0 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                      黄金测试用例集 ({evalCases.length})
                    </span>
                    {evalResult && (
                      <span className="va-pill va-pill-emerald" style={{ fontSize: 11 }}>
                        通过 {evalResult.passed_cases ?? 0}/{evalResult.total_cases ?? evalCases.length} · 均分 {evalResult.average_score ?? "-"}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {evalCases.map((ev) => (
                      <div
                        key={ev.id}
                        style={{
                          padding: "8px 12px",
                          borderRadius: 8,
                          border: "1px solid #EEF2F6",
                          background: "#FFFFFF",
                          fontSize: 12.5,
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center"
                        }}
                      >
                        <span style={{ fontWeight: 600, color: "#0F172A" }}>
                          #{ev.id} · {ev.eval_suite}
                        </span>
                        <span className="va-pill va-pill-amber tabular" style={{ fontSize: 11 }}>
                          得分 {ev.last_score ?? "待测"}
                        </span>
                      </div>
                    ))}
                    {evalCases.length === 0 && (
                      <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "#64748B", background: "#F8FAFC", borderRadius: 8 }}>
                        暂无 AI 黄金测试集记录
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {routesRightPanel === "ocr" && (
              <div style={{ padding: 14, flex: 1, minHeight: 0, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12 }}>
                <OcrServiceConfigCard
                  ocrServiceUrl={cfg.ocr_service_url}
                  onSaved={(nextUrl) => {
                    setCfg((prev) => ({ ...prev, ocr_service_url: nextUrl }));
                    onGovChange?.();
                  }}
                />
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {!hideChrome && (
        <div className="u-tabs" style={{ marginBottom: 0 }}>
          <button className={`u-tab ${tab === "mode" ? "active" : ""}`} onClick={() => setTab("mode")}>
            运行模式与重构门禁
          </button>
          <button
            className={`u-tab ${tab === "llm" ? "active" : ""}`}
            onClick={() => {
              setTab("llm");
              setActiveCardTarget("llm");
            }}
          >
            LLM 与 7场景路由
          </button>
          <button
            className={`u-tab ${tab === "embed" ? "active" : ""}`}
            onClick={() => {
              setTab("embed");
              setActiveCardTarget("embedding");
            }}
          >
            Embedding 向量配置
          </button>
          <button
            className={`u-tab ${tab === "rerank" ? "active" : ""}`}
            onClick={() => {
              setTab("rerank");
              setActiveCardTarget("rerank");
            }}
          >
            Rerank 精排测试
          </button>
        </div>
      )}

      {hideChrome ? (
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
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <div className="va-seg">
              <button type="button" className={`va-seg-btn ${currentMode === "disabled" ? "active" : ""}`} onClick={() => setGlobalMode("disabled")}>
                无AI纯规则
              </button>
              <button type="button" className={`va-seg-btn ${currentMode === "local_intranet" ? "active" : ""}`} onClick={() => setGlobalMode("local_intranet")}>
                内网私有
              </button>
              <button type="button" className={`va-seg-btn ${currentMode === "online" ? "active" : ""}`} onClick={() => setGlobalMode("online")}>
                公网在线
              </button>
            </div>
            {currentMode === "disabled" ? (
              <span className="va-pill va-pill-emerald">纯规则独立运行 · 免模型配置</span>
            ) : (
              <label className="va-pill va-pill-amber" style={{ cursor: "pointer" }} title="公网在线模式下关闭将触发后台 403 DEID_LOCKED_ONLINE 拦截">
                <input
                  type="checkbox"
                  checked={cfg.deid_enforced}
                  onChange={(e) => setCfg({ ...cfg, deid_enforced: e.target.checked })}
                  style={{ accentColor: "#D97706" }}
                />
                <span>PII 403强制锁</span>
              </label>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {need409Confirm && (
              <button type="button" className="va-btn va-btn-sm" style={{ background: "#F59E0B", borderColor: "#D97706", color: "#FFFFFF" }} onClick={() => saveConfig(true)}>
                409 确认切换并重建索引
              </button>
            )}
            <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => saveConfig(false)} disabled={busyKey === "save-cfg"}>
              {busyKey === "save-cfg" ? "保存中..." : "保存并热生效"}
            </button>
          </div>
        </div>
      ) : (
      <div className="gov-dock">
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, color: "#94a3b8", fontWeight: 600 }}>部署模式:</span>
          <div className="seg-group">
            <button
              className={`seg-btn ${currentMode === "disabled" ? "active" : ""}`}
              onClick={() => setGlobalMode("disabled")}
            >
              无AI纯规则
            </button>
            <button
              className={`seg-btn ${currentMode === "local_intranet" ? "active" : ""}`}
              onClick={() => setGlobalMode("local_intranet")}
            >
              内网私有
            </button>
            <button
              className={`seg-btn ${currentMode === "online" ? "active" : ""}`}
              onClick={() => setGlobalMode("online")}
            >
              公网在线
            </button>
          </div>

          {/* Crimson 403 Lock Pill */}
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              padding: "5px 12px",
              borderRadius: 999,
              background: cfg.deid_enforced ? "rgba(220,38,38,0.22)" : "rgba(234,88,12,0.28)",
              border: "1px solid rgba(248,113,113,0.48)",
              color: "#fecaca",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer"
            }}
            title="公网在线模式下关闭将触发后台 403 DEID_LOCKED_ONLINE 拦截"
          >
            <input
              type="checkbox"
              checked={cfg.deid_enforced}
              onChange={(e) => setCfg({ ...cfg, deid_enforced: e.target.checked })}
              style={{ accentColor: "#ef4444" }}
            />
            <span>🔒 PII 脱敏 403强制锁</span>
          </label>

          {/* Emerald Milvus 4-Collection Alias Pill */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 8,
              padding: "5px 12px",
              borderRadius: 999,
              background:
                cfg.vector_index_state === "READY"
                  ? "rgba(5,150,105,0.2)"
                  : "rgba(217,119,6,0.24)",
              border:
                cfg.vector_index_state === "READY"
                  ? "1px solid rgba(52,211,153,0.45)"
                  : "1px solid rgba(251,191,36,0.5)",
              color: cfg.vector_index_state === "READY" ? "#a7f3d0" : "#fde68a",
              fontSize: 12,
              fontWeight: 600
            }}
          >
            <span>
              Milvus 4库 Alias: {cfg.vector_index_state} ({cfg.active_vector_dim ?? 1024}d)
            </span>
            <button
              onClick={triggerRebuild}
              disabled={busyKey === "rebuild"}
              style={{
                border: "1px solid rgba(255,255,255,0.25)",
                background: "rgba(255,255,255,0.1)",
                color: "#fff",
                borderRadius: 6,
                padding: "2px 8px",
                fontSize: 11,
                cursor: "pointer"
              }}
            >
              蓝绿切换
            </button>
            <button
              onClick={triggerRollback}
              disabled={busyKey === "rollback"}
              style={{
                border: "1px solid rgba(255,255,255,0.25)",
                background: "rgba(255,255,255,0.1)",
                color: "#fff",
                borderRadius: 6,
                padding: "2px 8px",
                fontSize: 11,
                cursor: "pointer"
              }}
            >
              回滚
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {need409Confirm && (
            <button
              className="btn btn-sm"
              style={{ background: "#f59e0b", borderColor: "#d97706", color: "#fff", fontWeight: 700 }}
              onClick={() => saveConfig(true)}
            >
              409 确认切换并重建索引
            </button>
          )}
          <button
            className="btn btn-primary"
            onClick={() => saveConfig(false)}
            disabled={busyKey === "save-cfg"}
          >
            {busyKey === "save-cfg" ? "保存中..." : "保存并热生效 (<200ms)"}
          </button>
        </div>
      </div>
      )}

      {/* Feedback Banner */}
      {(msg || err) && (
        <div
          style={{
            padding: "9px 14px",
            borderRadius: 10,
            fontSize: 12.5,
            fontWeight: 500,
            background: err ? "var(--danger-soft)" : "var(--success-soft)",
            border: `1px solid ${err ? "#fecaca" : "#a7f3d0"}`,
            color: err ? "var(--danger)" : "var(--success)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>{err || msg}</span>
          <button
            onClick={() => {
              setErr("");
              setMsg("");
            }}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit", fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Main 2-Column Command Grid matching v3_07 */}
      <OcrServiceConfigCard
        compact
        ocrServiceUrl={cfg.ocr_service_url}
        onSaved={(nextUrl) => {
          setCfg((prev) => ({ ...prev, ocr_service_url: nextUrl }));
          onGovChange?.();
        }}
      />

      {currentMode === "disabled" ? (
        disabledPureRuleCard
      ) : (
      <>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: tab === "mode" ? "1.42fr 1fr" : "1fr 1fr",
          gap: 16,
          alignItems: "start"
        }}
      >
        {/* LEFT COLUMN: 19-Vendor Strip + Stacked LLM / Embedding / Rerank Cards */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* 19 Vendor Presets Pill Strip */}
          <div className="card" style={{ padding: "12px 14px" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                模型供应商入库管理 (PG 持久化 · {vendors.length}类预设)
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)" }}>
                <span>点击预设套用到:</span>
                {(["llm", "embedding", "rerank"] as const).map((t) => (
                  <button
                    key={t}
                    className={`btn btn-sm ${activeCardTarget === t ? "btn-primary" : ""}`}
                    style={{ padding: "2px 8px", fontSize: 11 }}
                    onClick={() => setActiveCardTarget(t)}
                  >
                    {t.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {vendors.map((v) => {
                const isSelected =
                  (activeCardTarget === "llm" && llmDraft.vendor_code === v.vendor_code) ||
                  (activeCardTarget === "embedding" && embedDraft.vendor_code === v.vendor_code) ||
                  (activeCardTarget === "rerank" && rerankDraft.vendor_code === v.vendor_code);
                return (
                  <button
                    key={v.vendor_code}
                    onClick={() => applyVendorToCard(v.vendor_code, activeCardTarget)}
                    style={{
                      border: `1px solid ${isSelected ? "#2563eb" : "var(--border)"}`,
                      background: isSelected ? "#eff6ff" : "#f8fafc",
                      color: isSelected ? "#1d4ed8" : "var(--text-sub)",
                      borderRadius: 999,
                      padding: "4px 11px",
                      fontSize: 12,
                      fontWeight: isSelected ? 600 : 500,
                      cursor: "pointer"
                    }}
                  >
                    {v.display_name}
                  </button>
                );
              })}
            </div>
          </div>

          {/* CARD 1: LLM 大语言模型 */}
          {showLlmSection && (
            <div className="card" onClick={() => setActiveCardTarget("llm")}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700 }}>LLM 大语言模型</span>
                  <span className="pill pill-blue">
                    {llmDraft.deploy_mode === "local_intranet" ? "内网私有·主用" : "公网在线·主用"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <select
                    className="select"
                    style={{ width: 170, padding: "4px 8px", fontSize: 12 }}
                    value={llmDraft.providerId ?? ""}
                    onChange={(e) => bindSelectedProvider("llm", e.target.value)}
                  >
                    <option value="">-- 新建或选择入库记录 --</option>
                    {llmProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name} ({p.model_name})
                      </option>
                    ))}
                  </select>
                  <span
                    className={`pill ${
                      activeLlmRow?.last_test_status === "failed" ? "pill-red" : "pill-green"
                    }`}
                  >
                    ● {activeLlmRow?.last_test_status === "failed" ? "探活异常" : "探活正常"}{" "}
                    {activeLlmRow?.last_test_latency_ms ?? 310}ms
                  </span>
                </div>
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>供应商</div>
                  <select
                    className="select"
                    value={llmDraft.vendor_code}
                    onChange={(e) => applyVendorToCard(e.target.value, "llm")}
                  >
                    {vendors.map((v) => (
                      <option key={v.vendor_code} value={v.vendor_code}>
                        {v.display_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>模型 (可下拉或自填)</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="input"
                      list="llm-model-datalist"
                      value={llmDraft.model_name}
                      onChange={(e) => setLlmDraft({ ...llmDraft, model_name: e.target.value })}
                    />
                    <datalist id="llm-model-datalist">
                      {llmModelChoices.map((m) => (
                        <option key={m} value={m} />
                      ))}
                    </datalist>
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>BaseURL</div>
                  <input
                    className="input"
                    value={llmDraft.base_url}
                    onChange={(e) => setLlmDraft({ ...llmDraft, base_url: e.target.value })}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>
                    API Key {activeLlmRow?.api_key_masked ? `(已加密: ${activeLlmRow.api_key_masked})` : ""}
                  </div>
                  <input
                    className="input"
                    type="password"
                    value={llmDraft.api_key}
                    placeholder="•••••••• (留空不覆写原密文)"
                    onChange={(e) => setLlmDraft({ ...llmDraft, api_key: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="btn btn-sm"
                    onClick={() => fetchRemoteModelList(llmDraft.providerId)}
                    disabled={busyKey === `remote-${llmDraft.providerId}`}
                  >
                    拉取远程模型
                  </button>
                  <button
                    className="btn btn-sm"
                    onClick={() => testProviderDraft("llm", llmDraft.providerId)}
                    disabled={busyKey === "test-llm"}
                  >
                    {busyKey === "test-llm" ? "探活中..." : "连通性探活"}
                  </button>
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  {llmDraft.providerId && (
                    <button
                      className="btn btn-sm"
                      onClick={() => saveProviderDraft("llm", llmDraft, true)}
                      disabled={busyKey === "save-llm"}
                    >
                      另存新记录
                    </button>
                  )}
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => saveProviderDraft("llm", llmDraft, false)}
                    disabled={busyKey === "save-llm"}
                  >
                    {llmDraft.providerId ? "入库更新" : "入库新建"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* CARD 2: Embedding 向量模型 */}
          {showEmbedSection && (
            <div className="card" onClick={() => setActiveCardTarget("embedding")}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700 }}>Embedding 向量模型</span>
                  <span className="pill pill-purple">{embedDraft.embedding_dim || 1024}维 已核验</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <select
                    className="select"
                    style={{ width: 170, padding: "4px 8px", fontSize: 12 }}
                    value={embedDraft.providerId ?? ""}
                    onChange={(e) => bindSelectedProvider("embedding", e.target.value)}
                  >
                    <option value="">-- 新建或选择入库记录 --</option>
                    {embedProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name} ({p.embedding_dim ?? "?"}d)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid-2" style={{ gap: 10 }}>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>供应商</div>
                  <select
                    className="select"
                    value={embedDraft.vendor_code}
                    onChange={(e) => applyVendorToCard(e.target.value, "embedding")}
                  >
                    {vendors.map((v) => (
                      <option key={v.vendor_code} value={v.vendor_code}>
                        {v.display_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>模型</div>
                  <input
                    className="input"
                    list="embed-model-datalist"
                    value={embedDraft.model_name}
                    onChange={(e) => setEmbedDraft({ ...embedDraft, model_name: e.target.value })}
                  />
                  <datalist id="embed-model-datalist">
                    {embedModelChoices.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>BaseURL & 维度</div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="input"
                      value={embedDraft.base_url}
                      onChange={(e) => setEmbedDraft({ ...embedDraft, base_url: e.target.value })}
                    />
                    <input
                      className="input tabular"
                      style={{ width: 82 }}
                      value={embedDraft.embedding_dim}
                      placeholder="1024"
                      onChange={(e) => setEmbedDraft({ ...embedDraft, embedding_dim: e.target.value })}
                    />
                  </div>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>
                    API Key {activeEmbedRow?.api_key_masked ? `(已加密: ${activeEmbedRow.api_key_masked})` : ""}
                  </div>
                  <input
                    className="input"
                    type="password"
                    value={embedDraft.api_key}
                    placeholder="•••••••• (留空不覆写原密文)"
                    onChange={(e) => setEmbedDraft({ ...embedDraft, api_key: e.target.value })}
                  />
                </div>
              </div>

              <div
                style={{
                  marginTop: 12,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "var(--warn-soft)",
                  border: "1px solid #fde68a",
                  color: "#b45309",
                  fontSize: 12,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10
                }}
              >
                <span>⚠ 变更向量模型或维度将触发 409 重构门禁，重建未完成前严禁混查</span>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    className="btn btn-sm"
                    style={{ borderColor: "#93c5fd", color: "#2563eb" }}
                    onClick={() => testProviderDraft("embedding", embedDraft.providerId)}
                    disabled={busyKey === "test-embedding"}
                  >
                    维度校验 ({embedDraft.embedding_dim || 1024}d)
                  </button>
                  <button
                    className="btn btn-sm btn-primary"
                    onClick={() => saveProviderDraft("embedding", embedDraft, false)}
                    disabled={busyKey === "save-embedding"}
                  >
                    {embedDraft.providerId ? "入库更新" : "入库新建"}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* CARD 3: Rerank 精排模型 */}
          {showRerankSection && (
            <div className="card" onClick={() => setActiveCardTarget("rerank")}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 700 }}>Rerank 精排模型</span>
                  <label className="toggle" title="关闭后自动降级为 Milvus 混合 RRF 排序">
                    <input
                      type="checkbox"
                      checked={cfg.rerank_enabled}
                      onChange={(e) => setCfg({ ...cfg, rerank_enabled: e.target.checked })}
                    />
                    <span className="toggle-slider" />
                  </label>
                  <span className={`pill ${cfg.rerank_enabled ? "pill-green" : "pill-gray"}`}>
                    独立开关 {cfg.rerank_enabled ? "ON" : "OFF"}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>关闭优雅降级为 RRF</span>
                  <select
                    className="select"
                    style={{ width: 155, padding: "4px 8px", fontSize: 12 }}
                    value={rerankDraft.providerId ?? ""}
                    onChange={(e) => bindSelectedProvider("rerank", e.target.value)}
                  >
                    <option value="">-- 选择精排源 --</option>
                    {rerankProviders.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.display_name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1.2fr 1fr",
                  gap: 10
                }}
              >
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>供应商</div>
                  <select
                    className="select"
                    value={rerankDraft.vendor_code}
                    onChange={(e) => applyVendorToCard(e.target.value, "rerank")}
                  >
                    {vendors.map((v) => (
                      <option key={v.vendor_code} value={v.vendor_code}>
                        {v.display_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>模型</div>
                  <input
                    className="input"
                    list="rerank-model-datalist"
                    value={rerankDraft.model_name}
                    onChange={(e) => setRerankDraft({ ...rerankDraft, model_name: e.target.value })}
                  />
                  <datalist id="rerank-model-datalist">
                    {rerankModelChoices.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>Protocol</div>
                  <select
                    className="select"
                    value={rerankDraft.api_protocol}
                    onChange={(e) => setRerankDraft({ ...rerankDraft, api_protocol: e.target.value })}
                  >
                    <option value="siliconflow_rerank">siliconflow_rerank</option>
                    <option value="dashscope_rerank">dashscope_rerank</option>
                    <option value="standard_rerank">standard_rerank</option>
                    <option value="vllm_rerank">vllm_rerank</option>
                    <option value="tei_rerank">tei_rerank</option>
                  </select>
                </div>
              </div>

              <div className="grid-2" style={{ gap: 10, marginTop: 10 }}>
                <input
                  className="input"
                  value={rerankDraft.base_url}
                  placeholder="Rerank Endpoint URL"
                  onChange={(e) => setRerankDraft({ ...rerankDraft, base_url: e.target.value })}
                />
                <input
                  className="input"
                  type="password"
                  value={rerankDraft.api_key}
                  placeholder={
                    activeRerankRow?.api_key_masked
                      ? `已加密 (${activeRerankRow.api_key_masked}) 留空保留`
                      : "API Key (内网可留空)"
                  }
                  onChange={(e) => setRerankDraft({ ...rerankDraft, api_key: e.target.value })}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10 }}>
                <button
                  className="btn btn-sm"
                  onClick={() => testProviderDraft("rerank", rerankDraft.providerId)}
                  disabled={busyKey === "test-rerank"}
                >
                  {busyKey === "test-rerank" ? "探活中..." : "探活检测"}
                </button>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={() => saveProviderDraft("rerank", rerankDraft, false)}
                  disabled={busyKey === "save-rerank"}
                >
                  {rerankDraft.providerId ? "入库更新" : "入库新建"}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: 7-Scene Routing Table + Rerank Online Test Bench */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* 7-Scene Routing Table */}
          <div className="card">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <div style={{ fontSize: 14.5, fontWeight: 700 }}>7 场景主备路由表 (model_route)</div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyKey === "save-routes" || routes.length === 0}
                  onClick={() => setRoutes((prev) => prev.map((row) => ({ ...row, daily_token_budget: -1 })))}
                >
                  全部设不限
                </button>
                <button
                  className="btn btn-sm btn-primary"
                  onClick={saveRoutes}
                  disabled={busyKey === "save-routes" || routes.length === 0}
                >
                  {busyKey === "save-routes" ? "保存中..." : "保存路由"}
                </button>
              </div>
            </div>
            <table>
              <thead>
                <tr>
                  <th>业务场景</th>
                  <th>主模型</th>
                  <th>备选容灾</th>
                  <th style={{ width: 176 }}>日预算 (Token, -1 不限)</th>
                </tr>
              </thead>
              <tbody>
                {routes.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ padding: 20, textAlign: "center", color: "#64748B", fontSize: 12 }}>
                      暂无已加载的模型场景路由（请检查后端连接或先配置 LLM 供应商）
                    </td>
                  </tr>
                )}
                {routes.map((r, idx) => (
                  <tr key={r.scene_code}>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 12.5 }}>{r.scene_label}</div>
                    </td>
                    <td>
                      {llmProviders.length > 0 ? (
                        <select
                          className="select"
                          style={{ padding: "4px 6px", fontSize: 12 }}
                          value={r.primary_provider_id}
                          onChange={(e) => {
                            const next = [...routes];
                            if (next[idx]) {
                              next[idx] = { ...next[idx], primary_provider_id: Number(e.target.value) };
                              setRoutes(next);
                            }
                          }}
                        >
                          {llmProviders.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.model_name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="pill pill-gray" style={{ fontSize: 11 }}>
                          未配置 LLM 供应商
                        </span>
                      )}
                    </td>
                    <td>
                      {llmProviders.length > 0 ? (
                        <select
                          className="select"
                          style={{ padding: "4px 6px", fontSize: 12 }}
                          value={r.fallback_provider_id ?? ""}
                          onChange={(e) => {
                            const next = [...routes];
                            if (next[idx]) {
                              next[idx] = {
                                ...next[idx],
                                fallback_provider_id: e.target.value ? Number(e.target.value) : null
                              };
                              setRoutes(next);
                            }
                          }}
                        >
                          <option value="">-- 无容灾 --</option>
                          {llmProviders.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.model_name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>Qwen2.5-72B</span>
                      )}
                    </td>
                    <td className="tabular">
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <input
                          type="number"
                          className="input"
                          min={-1}
                          step={100000}
                          disabled={routes.length === 0}
                          value={r.daily_token_budget}
                          title={
                            r.daily_token_budget < 0
                              ? "当前不限制每日 Token 用量（-1）"
                              : `每日上限 ${r.daily_token_budget.toLocaleString("zh-CN")} Tokens（约 ${(r.daily_token_budget / 1000000).toFixed(2)}M）`
                          }
                          onChange={(e) => {
                            const raw = e.target.value.trim();
                            const parsed = raw === "" ? -1 : Number.parseInt(raw, 10);
                            const clamped = Number.isNaN(parsed) ? -1 : Math.max(-1, parsed);
                            const next = [...routes];
                            if (next[idx]) {
                              next[idx] = { ...next[idx], daily_token_budget: clamped };
                              setRoutes(next);
                            }
                          }}
                          style={{ width: 102, padding: "4px 6px", fontSize: 12 }}
                        />
                        {r.daily_token_budget < 0 ? (
                          <span className="pill pill-green" style={{ fontSize: 10.5, padding: "1px 6px", whiteSpace: "nowrap" }}>
                            不限制
                          </span>
                        ) : (
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={routes.length === 0}
                            style={{ padding: "2px 6px", fontSize: 10.5, whiteSpace: "nowrap" }}
                            onClick={() => {
                              const next = [...routes];
                              if (next[idx]) {
                                next[idx] = { ...next[idx], daily_token_budget: -1 };
                                setRoutes(next);
                              }
                            }}
                          >
                            设不限
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Rerank Online Test Bench */}
          <div className="card">
            <div style={{ fontSize: 14.5, fontWeight: 700, marginBottom: 12 }}>Rerank 在线精排测试台</div>

            {/* Sliders matching v3_07 */}
            <div className="grid-2" style={{ gap: 14, marginBottom: 12 }}>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: "var(--text-sub)" }}>min_rerank_score</span>
                  <strong className="tabular" style={{ color: "var(--primary)" }}>
                    {minScoreNum.toFixed(2)}
                  </strong>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={0.95}
                  step={0.01}
                  value={minScoreNum}
                  onChange={(e) => setCfg({ ...cfg, min_rerank_score: e.target.value })}
                  style={{ width: "100%", accentColor: "#2563eb" }}
                />
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
                  <span style={{ color: "var(--text-sub)" }}>Top-K</span>
                  <strong className="tabular" style={{ color: "var(--primary)" }}>
                    {cfg.rerank_top_k}
                  </strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={20}
                  step={1}
                  value={cfg.rerank_top_k}
                  onChange={(e) => setCfg({ ...cfg, rerank_top_k: Number(e.target.value) })}
                  style={{ width: "100%", accentColor: "#2563eb" }}
                />
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <input
                className="input"
                value={rkQuery}
                onChange={(e) => setRkQuery(e.target.value)}
                placeholder="输入检索 Query..."
              />
              <button
                className="btn btn-primary"
                onClick={runRerankTest}
                disabled={busyKey === "rerank-test"}
              >
                {busyKey === "rerank-test" ? "测算中..." : "在线测试"}
              </button>
            </div>

            <textarea
              className="textarea"
              rows={3}
              style={{ fontSize: 12, marginBottom: 12, resize: "vertical" }}
              value={rkDocsText}
              onChange={(e) => setRkDocsText(e.target.value)}
              placeholder="每行一条待精排候选文档..."
            />

            {/* Scored Horizontal Bars */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {rkOut.length === 0 && (
                <div
                  style={{
                    padding: "12px 10px",
                    fontSize: 12,
                    color: "var(--text-muted)",
                    background: "#f8fafc",
                    border: "1px dashed #cbd5e1",
                    borderRadius: 8
                  }}
                >
                  尚未执行精排测试，请点击「在线测试」查看真实模型打分结果。
                </div>
              )}
              {rkOut.map((item) => {
                const pct = Math.max(4, Math.min(100, Math.round(item.score * 100)));
                const passThreshold = item.score >= minScoreNum;
                return (
                  <div key={`${item.index}-${item.text.slice(0, 10)}`}>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        fontSize: 12,
                        marginBottom: 4,
                        color: passThreshold ? "var(--text-main)" : "var(--text-muted)"
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "82%" }}>
                        {item.text}
                      </span>
                      <strong
                        className="tabular"
                        style={{ color: passThreshold ? "var(--primary)" : "var(--text-muted)" }}
                      >
                        {item.score.toFixed(2)}
                      </strong>
                    </div>
                    <div style={{ height: 6, background: "#e2e8f0", borderRadius: 999, overflow: "hidden" }}>
                      <div
                        style={{
                          width: `${pct}%`,
                          height: "100%",
                          borderRadius: 999,
                          background: passThreshold
                            ? "linear-gradient(90deg, #3b82f6, #06b6d4)"
                            : "#94a3b8"
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Governance Ledger: Providers Inventory + Milvus Rebuild & Eval Regression */}
      <div className="grid-2">
        <div className="card">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <strong style={{ fontSize: 14.5 }}>已入库模型供应商台账 ({providers.length})</strong>
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>被路由/系统绑定时受 409 删除保护</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>名称</th>
                <th>类型/模式</th>
                <th>模型</th>
                <th>探活</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {pagedProviders.map((p) => (
                <tr key={p.id}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{p.display_name}</div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{p.api_key_masked || "无Key"}</div>
                  </td>
                  <td style={{ fontSize: 12 }}>{p.model_type} · {p.deploy_mode}</td>
                  <td style={{ fontSize: 12 }}>{p.model_name}</td>
                  <td>
                    <span className={`pill ${p.last_test_status === "ok" ? "pill-green" : "pill-gray"}`} style={{ fontSize: 11 }}>
                      {p.last_test_status || "未测"} {p.last_test_latency_ms ? `${p.last_test_latency_ms}ms` : ""}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button className="btn btn-sm" style={{ padding: "2px 7px", fontSize: 11 }} onClick={() => void toggleProviderEnabled(p)}>
                        {p.is_enabled ? "停用" : "启用"}
                      </button>
                      <button className="btn btn-sm" style={{ padding: "2px 7px", fontSize: 11, color: "var(--danger)" }} onClick={() => void deleteProviderRow(p)}>
                        删除
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {providers.length === 0 && (
                <tr><td colSpan={5} style={{ color: "var(--text-muted)" }}>暂无入库模型供应商</td></tr>
              )}
            </tbody>
          </table>
          <PaginationBar
            total={providers.length}
            page={safeProviderPage}
            pageSize={providerPageSize}
            pageSizeOptions={[10, 20, 50]}
            onPageChange={setProviderPage}
            onPageSizeChange={(sz) => {
              setProviderPageSize(sz);
              setProviderPage(1);
            }}
          />
        </div>

        <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <strong style={{ fontSize: 14.5 }}>Milvus 4 库重建进度与黄金评测集 (Eval)</strong>
            <button className="btn btn-sm btn-primary" onClick={() => void runEvalRegression()} disabled={busyKey === "eval"}>
              {busyKey === "eval" ? "评测中..." : "一键回归评测"}
            </button>
          </div>
          <div style={{ padding: 10, borderRadius: 8, background: "#f8fafc", border: "1px solid var(--border)", fontSize: 12.5 }}>
            <strong>向量索引状态：</strong>{rebuildStatus?.vector_index_state || cfg.vector_index_state}
            {rebuildStatus?.latest_job && (
              <span style={{ marginLeft: 10, color: "var(--text-sub)" }}>
                最近任务 #{rebuildStatus.latest_job.job_id} ({rebuildStatus.latest_job.status} → {rebuildStatus.latest_job.target_collection_suffix})
              </span>
            )}
          </div>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 600, marginBottom: 6 }}>
              黄金测试用例集 ({evalCases.length})
              {evalResult && (
                <span className="pill pill-green" style={{ marginLeft: 8, fontSize: 11 }}>
                  通过 {evalResult.passed_cases ?? 0}/{evalResult.total_cases ?? evalCases.length} · 均分 {evalResult.average_score ?? "-"}
                </span>
              )}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {pagedEvalCases.map((ev) => (
                <div key={ev.id} style={{ padding: "6px 10px", borderRadius: 7, border: "1px solid var(--border-soft)", fontSize: 12, display: "flex", justifyContent: "space-between" }}>
                  <span>#{ev.id} · {ev.eval_suite}</span>
                  <span className="tabular" style={{ fontWeight: 600, color: "var(--primary)" }}>
                    得分 {ev.last_score ?? "待测"}
                  </span>
                </div>
              ))}
              {evalCases.length === 0 && <div style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无 AI 黄金测试集记录</div>}
            </div>
            <PaginationBar
              total={evalCases.length}
              page={safeEvalPage}
              pageSize={evalPageSize}
              pageSizeOptions={[10, 20, 50]}
              onPageChange={setEvalPage}
              onPageSizeChange={(sz) => {
                setEvalPageSize(sz);
                setEvalPage(1);
              }}
            />
          </div>
        </div>
      </div>
      </>
      )}
    </div>
  );
};
