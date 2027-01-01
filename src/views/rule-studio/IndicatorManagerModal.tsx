import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Edit3, Play, Plus, Search, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
import {
  ContractOption,
  IndicatorConnectionStatus,
  IndicatorItem,
  IndicatorResolver,
  IndicatorSourceKind,
  ResolverAggOp,
  ResolverFilter,
  ResolverFilterOp,
  ResolverMode
} from "./ruleTypes";

export interface IndicatorDictionaryViewProps {
  active: boolean;
  onIndicatorsUpdated: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
  isModal?: boolean;
  onClose?: () => void;
}

interface IndicatorManagerModalProps {
  open: boolean;
  onClose: () => void;
  onIndicatorsUpdated: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

interface IndicatorFormState {
  id: number | null;
  code: string;
  name: string;
  category: string;
  data_type: "number" | "string" | "date" | "boolean";
  source_kind: IndicatorSourceKind;
  description: string;
  is_active: boolean;
  local_resolver_override: boolean;
  needs_review: boolean;
  // Resolver builder fields
  resolver_mode: ResolverMode | "";
  aliases_text: string;
  default_value: string;
  contract_code: string;
  scope_key: "visit_no" | "patient_id";
  filters: ResolverFilter[];
  agg: ResolverAggOp;
  value_field: string;
  order_field: string;
  start_field: string;
  end_field: string;
  dataset_code: string;
  column_name: string;
  dataset_scope: "encounter" | "item";
}

interface TestFetchResult {
  ok: boolean;
  value: string | null;
  matched_rows: number;
  total_rows: number;
  sample_rows: Record<string, unknown>[];
  elapsed_ms: number;
  source_detail?: string;
  error?: string | null;
}

const AGG_OPTIONS: { value: ResolverAggOp; label: string }[] = [
  { value: "latest", label: "latest（最新一条）" },
  { value: "earliest", label: "earliest（最早一条）" },
  { value: "min", label: "min（最小值）" },
  { value: "max", label: "max（最大值）" },
  { value: "sum", label: "sum（合计求和）" },
  { value: "count", label: "count（匹配条数）" },
  { value: "exists", label: "exists（是否存在 1/0）" },
  { value: "duration_min", label: "duration_min（时长·分钟）" }
];

const FILTER_OP_OPTIONS: { value: ResolverFilterOp; label: string }[] = [
  { value: "contains", label: "包含" },
  { value: "equals", label: "等于" },
  { value: "not_equals", label: "不等于" },
  { value: "regex", label: "正则" },
  { value: "gt", label: ">" },
  { value: "gte", label: ">=" },
  { value: "lt", label: "<" },
  { value: "lte", label: "<=" }
];

const CONN_BADGE: Record<IndicatorConnectionStatus, { pill: string; label: string }> = {
  native: { pill: "pill-green", label: "原生直取" },
  configured: { pill: "pill-blue", label: "已配通" },
  unconfigured: { pill: "pill-gray", label: "待配取数" }
};

function makeEmptyForm(): IndicatorFormState {
  return {
    id: null,
    code: "",
    name: "",
    category: "扩展指标",
    data_type: "number",
    source_kind: "context_input",
    description: "",
    is_active: true,
    local_resolver_override: false,
    needs_review: false,
    resolver_mode: "request_path",
    aliases_text: "",
    default_value: "",
    contract_code: "lab_result",
    scope_key: "visit_no",
    filters: [],
    agg: "min",
    value_field: "",
    order_field: "",
    start_field: "",
    end_field: "",
    dataset_code: "",
    column_name: "",
    dataset_scope: "encounter"
  };
}

function itemToForm(it: IndicatorItem): IndicatorFormState {
  const r = it.resolver;
  let mode: ResolverMode | "" = "";
  if (r?.mode) {
    mode = r.mode;
  } else if (it.source_kind === "engine_native") {
    mode = "native";
  }
  return {
    id: it.id,
    code: it.code,
    name: it.name,
    category: it.category,
    data_type: it.data_type,
    source_kind: it.source_kind,
    description: it.description || "",
    is_active: it.is_active,
    local_resolver_override: Boolean(it.local_resolver_override),
    needs_review: Boolean(it.needs_review),
    resolver_mode: mode,
    aliases_text: Array.isArray(r?.aliases) ? r!.aliases!.join(", ") : "",
    default_value: r?.default_value != null ? String(r.default_value) : "",
    contract_code: r?.contract_code || "lab_result",
    scope_key: r?.scope_key === "patient_id" ? "patient_id" : "visit_no",
    filters: Array.isArray(r?.filters) ? r!.filters!.map((f) => ({ ...f, value: f.value ?? "" })) : [],
    agg: r?.agg || "latest",
    value_field: r?.value_field || "",
    order_field: r?.order_field || "",
    start_field: r?.start_field || "",
    end_field: r?.end_field || "",
    dataset_code: r?.dataset_code || "",
    column_name: r?.column_name || "",
    dataset_scope: r?.scope === "item" ? "item" : "encounter"
  };
}

function buildResolverPayload(form: IndicatorFormState): IndicatorResolver | null {
  if (!form.resolver_mode) return null;
  if (form.resolver_mode === "native") return { mode: "native" };
  if (form.resolver_mode === "request_path") {
    const aliases = form.aliases_text
      .split(/[,，;\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (aliases.length === 0) return null;
    return {
      mode: "request_path",
      aliases,
      default_value: form.default_value.trim() ? form.default_value.trim() : null
    };
  }
  if (form.resolver_mode === "contract_agg") {
    const filters = form.filters
      .filter((f) => f.field.trim())
      .map((f) => ({ field: f.field.trim(), op: f.op, value: f.value ?? "" }));
    return {
      mode: "contract_agg",
      contract_code: form.contract_code.trim(),
      scope_key: form.scope_key,
      filters,
      agg: form.agg,
      value_field: form.value_field.trim(),
      order_field: form.order_field.trim(),
      start_field: form.start_field.trim(),
      end_field: form.end_field.trim()
    };
  }
  return {
    mode: "dataset_col",
    dataset_code: form.dataset_code.trim(),
    column_name: form.column_name.trim(),
    scope: form.dataset_scope
  };
}

function parseSampleVars(raw: string): Record<string, unknown> {
  const txt = raw.trim();
  if (!txt) return {};
  if (txt.startsWith("{")) {
    try {
      const obj = JSON.parse(txt);
      return obj && typeof obj === "object" && !Array.isArray(obj) ? (obj as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  const out: Record<string, unknown> = {};
  for (const part of txt.split(/[;\n,，]+/)) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = v;
    }
  }
  return out;
}

const labelStyle: React.CSSProperties = {
  fontSize: 11.5,
  fontWeight: 600,
  color: "#475569",
  marginBottom: 4,
  display: "block"
};

const codePillStyle: React.CSSProperties = {
  fontFamily: "ui-monospace, Consolas, monospace",
  fontSize: "0.92em",
  background: "rgba(15,23,42,0.06)",
  padding: "1px 5px",
  borderRadius: 4
};

export const IndicatorDictionaryView: React.FC<IndicatorDictionaryViewProps> = ({
  active,
  onIndicatorsUpdated,
  onNotify,
  isModal = false,
  onClose
}) => {
  const { federation, delegatedTarget } = useModules();
  const [items, setItems] = useState<IndicatorItem[]>([]);
  const [total, setTotal] = useState(0);
  const [categories, setCategories] = useState<string[]>([]);
  const [contractOptions, setContractOptions] = useState<ContractOption[]>([]);
  const [datasetOptions, setDatasetOptions] = useState<{ dataset_code: string; dataset_name: string; legacy_code?: string | null }[]>([]);
  const [counts, setCounts] = useState({ engine_native: 0, contract_dataset: 0, context_input: 0 });
  const [connCounts, setConnCounts] = useState({ native: 0, configured: 0, unconfigured: 0 });
  const [keyword, setKeyword] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [srcFilter, setSrcFilter] = useState("");
  const [connFilter, setConnFilter] = useState("");
  const [includeInactive, setIncludeInactive] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState<IndicatorFormState | null>(null);
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [saving, setSaving] = useState(false);

  // Live test-fetch state
  const [testVisitNo, setTestVisitNo] = useState("");
  const [testItemCode, setTestItemCode] = useState("");
  const [testSampleVars, setTestSampleVars] = useState("");
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestFetchResult | null>(null);

  const loadList = useCallback(async () => {
    if (!active) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
        include_inactive: String(includeInactive)
      });
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      if (catFilter) qs.set("category", catFilter);
      if (srcFilter) qs.set("source_kind", srcFilter);
      if (connFilter) qs.set("connection_status", connFilter);
      const res = await apiFetch<{
        total: number;
        categories: string[];
        contract_options?: ContractOption[];
        counts_by_source: { engine_native: number; contract_dataset: number; context_input: number };
        counts_by_connection?: { native: number; configured: number; unconfigured: number };
        items: IndicatorItem[];
      }>(`/api/v1/rules/indicators?${qs.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      setCategories(res.categories || []);
      if (res.contract_options?.length) setContractOptions(res.contract_options);
      setCounts(res.counts_by_source || { engine_native: 0, contract_dataset: 0, context_input: 0 });
      if (res.counts_by_connection) setConnCounts(res.counts_by_connection);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载指标字典失败", true);
    } finally {
      setLoading(false);
    }
  }, [active, page, pageSize, keyword, catFilter, srcFilter, connFilter, includeInactive, onNotify]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!active) return;
    apiFetch<{ items?: { dataset_code: string; dataset_name: string; legacy_code?: string | null }[] }>(
      "/api/v1/his-bridge/datasets?limit=500"
    )
      .then((res) => {
        if (Array.isArray(res?.items)) setDatasetOptions(res.items);
      })
      .catch(() => null);
  }, [active]);

  const activeContract = useMemo(
    () => contractOptions.find((c) => c.contract_code === form?.contract_code),
    [contractOptions, form?.contract_code]
  );

  if (!active) return null;

  const saveForm = async () => {
    if (!form || !form.code.trim() || !form.name.trim()) {
      onNotify("请填写指标变量码与中文名称", true);
      return;
    }
    const resolver = buildResolverPayload(form);
    if (form.resolver_mode === "request_path" && !resolver) {
      onNotify("入参透传模式请至少填写一个别名（如 OrderAdvice, Advice）", true);
      return;
    }
    if (form.resolver_mode === "contract_agg") {
      if (!form.contract_code.trim()) {
        onNotify("请选择标准 HIS 契约", true);
        return;
      }
      if (["latest", "earliest", "min", "max", "sum"].includes(form.agg) && !form.value_field.trim()) {
        onNotify(`聚合算子 ${form.agg} 必须选择取值字段`, true);
        return;
      }
      if (form.agg === "duration_min" && (!form.start_field.trim() || !form.end_field.trim())) {
        onNotify("duration_min 算子必须选择开始时间与结束时间字段", true);
        return;
      }
    }
    if (form.resolver_mode === "dataset_col" && (!form.dataset_code.trim() || !form.column_name.trim())) {
      onNotify("数据集取数模式请填写数据集编码与列名", true);
      return;
    }

    const effectiveSourceKind: IndicatorSourceKind =
      form.resolver_mode === "native"
        ? "engine_native"
        : form.resolver_mode === "contract_agg" || form.resolver_mode === "dataset_col"
          ? "contract_dataset"
          : form.resolver_mode === "request_path"
            ? "context_input"
            : form.source_kind;

    setSaving(true);
    try {
      const common = {
        name: form.name.trim(),
        category: form.category.trim() || "扩展指标",
        data_type: form.data_type,
        source_kind: effectiveSourceKind,
        resolver,
        description: form.description,
        is_active: form.is_active,
        local_resolver_override: form.local_resolver_override
      };
      if (form.id) {
        await apiFetch(`/api/v1/rules/indicators/${form.id}`, {
          method: "PUT",
          body: JSON.stringify(form.needs_review ? { ...common, clear_needs_review: true } : common)
        });
        onNotify(`已更新指标「${form.name} (${form.code})」并刷新引擎解析缓存`);
      } else {
        await apiFetch("/api/v1/rules/indicators", {
          method: "POST",
          body: JSON.stringify({ code: form.code.trim(), ...common })
        });
        onNotify(`已新增自定义指标「${form.name} (${form.code})」并刷新引擎解析缓存`);
      }
      setForm(null);
      setTestResult(null);
      await loadList();
      onIndicatorsUpdated();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存指标失败", true);
    } finally {
      setSaving(false);
    }
  };

  const runTestFetch = async () => {
    if (!form) return;
    const resolver = buildResolverPayload(form);
    if (!resolver) {
      onNotify("请先完善取数规则配置再实测", true);
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await apiFetch<TestFetchResult>("/api/v1/rules/indicators/test-fetch", {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim() || "TEST_IND",
          resolver,
          visit_no: testVisitNo.trim() || null,
          item_code: testItemCode.trim() || null,
          visit_type: "20",
          sample_variables: parseSampleVars(testSampleVars)
        })
      });
      setTestResult(res);
    } catch (e) {
      setTestResult({
        ok: false,
        value: null,
        matched_rows: 0,
        total_rows: 0,
        sample_rows: [],
        elapsed_ms: 0,
        error: e instanceof Error ? e.message : "实测取数失败"
      });
    } finally {
      setTesting(false);
    }
  };

  const toggleActive = async (it: IndicatorItem) => {
    if (!it.id) return;
    try {
      await apiFetch(`/api/v1/rules/indicators/${it.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !it.is_active })
      });
      await loadList();
      onIndicatorsUpdated();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "切换状态失败", true);
    }
  };

  const handleDelete = async (it: IndicatorItem) => {
    if (!it.id) return;
    try {
      const res = await apiFetch<{ deleted: boolean; disabled: boolean; reason?: string }>(
        `/api/v1/rules/indicators/${it.id}`,
        { method: "DELETE" }
      );
      onNotify(res.disabled ? res.reason || "已停用该指标" : `已删除指标「${it.code}」`);
      await loadList();
      onIndicatorsUpdated();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "操作失败", true);
    }
  };

  const updateFilterRow = (idx: number, patch: Partial<ResolverFilter>) => {
    if (!form) return;
    const next = form.filters.map((f, i) => (i === idx ? { ...f, ...patch } : f));
    setForm({ ...form, filters: next });
  };

  const selectConnChip = (val: string) => {
    setConnFilter((prev) => (prev === val ? "" : val));
    setPage(1);
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const allConnTotal = connCounts.native + connCounts.configured + connCounts.unconfigured;
  const fieldOptions = activeContract?.fields || [];

  const cardBody = (
    <div
      className="card"
      style={
        isModal
          ? {
              width: 1080,
              maxWidth: "96vw",
              maxHeight: "90vh",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden"
            }
          : {
              width: "100%",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden"
            }
      }
      onClick={isModal ? (e) => e.stopPropagation() : undefined}
    >
      {/* Header with clickable KPI status pills */}
      <div
        style={{
          padding: "14px 18px",
          borderBottom: "1px solid var(--border)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 15.5, color: "#0f172a" }}>指标字典与声明式取数配置（标准数据项维护）</strong>
            <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
              {counts.engine_native > 0 ? `原生 ${counts.engine_native} · ` : ""}数据集 {counts.contract_dataset} · 报文直传 {counts.context_input}
            </span>
          </div>
          <div className="rs-chip-row" style={{ flexWrap: "wrap", gap: 6 }}>
            <button
              type="button"
              className={`rs-chip ${connFilter === "" ? "active" : ""}`}
              style={{ fontSize: 11.5, padding: "3px 10px" }}
              onClick={() => { setConnFilter(""); setPage(1); }}
            >
              全部 {allConnTotal}
            </button>
            {connCounts.native > 0 && (
              <button
                type="button"
                className={`rs-chip ${connFilter === "native" ? "active" : ""}`}
                style={{ fontSize: 11.5, padding: "3px 10px", color: connFilter === "native" ? undefined : "#047857" }}
                onClick={() => selectConnChip("native")}
              >
                ● 原生直取 {connCounts.native}
              </button>
            )}
            <button
              type="button"
              className={`rs-chip ${connFilter === "configured" ? "active" : ""}`}
              style={{ fontSize: 11.5, padding: "3px 10px", color: connFilter === "configured" ? undefined : "#1d4ed8" }}
              onClick={() => selectConnChip("configured")}
            >
              ● 已配通 {connCounts.configured}
            </button>
            <button
              type="button"
              className={`rs-chip ${connFilter === "unconfigured" ? "active" : ""}`}
              style={{ fontSize: 11.5, padding: "3px 10px", color: connFilter === "unconfigured" ? undefined : "#64748b" }}
              onClick={() => selectConnChip("unconfigured")}
            >
              ● 待配取数 {connCounts.unconfigured}
            </button>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => {
              setForm(makeEmptyForm());
              setCustomCategoryMode(false);
              setTestResult(null);
            }}
          >
            <Plus size={13} /> 新增指标
          </button>
          {isModal && onClose && (
            <button type="button" onClick={onClose} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 4 }}>
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Main list area */}
      <div style={{ padding: "14px 18px", overflowY: isModal ? "auto" : "visible", display: "flex", flexDirection: "column", gap: 12, flex: 1 }}>
        {/* Filter bar */}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative", flex: 1, minWidth: 220, maxWidth: 420 }}>
            <Search size={13} style={{ position: "absolute", left: 10, top: 9, color: "#94a3b8" }} />
            <input
              className="input"
              value={keyword}
              onChange={(e) => { setKeyword(e.target.value); setPage(1); }}
              placeholder="搜索中文名 / 变量码 / 分类..."
              style={{ width: "100%", paddingLeft: 30, height: 32, fontSize: 12.5 }}
            />
          </div>
          <select className="select" style={{ width: 150, height: 32, fontSize: 12 }} value={connFilter} onChange={(e) => { setConnFilter(e.target.value); setPage(1); }}>
            <option value="">全部连通状态</option>
            <option value="connected">已连通</option>
            {connCounts.native > 0 && <option value="native">原生直取</option>}
            <option value="configured">已配通</option>
            <option value="unconfigured">待配取数</option>
          </select>
          <select className="select" style={{ width: 125, height: 32, fontSize: 12 }} value={srcFilter} onChange={(e) => { setSrcFilter(e.target.value); setPage(1); }}>
            <option value="">全部来源</option>
            {counts.engine_native > 0 && <option value="engine_native">原生直取</option>}
            <option value="contract_dataset">数据集</option>
            <option value="context_input">报文直传</option>
          </select>
          <select className="select" style={{ width: 125, height: 32, fontSize: 12 }} value={catFilter} onChange={(e) => { setCatFilter(e.target.value); setPage(1); }}>
            <option value="">全部分类</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 5, color: "#475569", cursor: "pointer" }}>
            <input type="checkbox" checked={includeInactive} onChange={(e) => { setIncludeInactive(e.target.checked); setPage(1); }} />
            含已停用
          </label>
        </div>

        <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflowX: "auto" }}>
          <table className="table" style={{ width: "100%", fontSize: 12.5, tableLayout: "fixed", minWidth: 860 }}>
            <thead>
              <tr>
                <th style={{ width: 160 }}>变量码</th>
                <th>中文名称 / 取数配置摘要</th>
                <th style={{ width: 100 }}>分类</th>
                <th style={{ width: 75 }}>类型</th>
                <th style={{ width: 96 }}>连通状态</th>
                <th style={{ width: 92 }}>数据来源</th>
                <th style={{ width: 72 }}>引用</th>
                <th style={{ width: 60 }}>启用</th>
                <th style={{ width: 84 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && <tr><td colSpan={9} style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>加载中...</td></tr>}
              {!loading && items.map((it) => {
                const cs: IndicatorConnectionStatus =
                  it.connection_status || (it.source_kind === "engine_native" ? "native" : it.is_connected ? "configured" : "unconfigured");
                const cb = CONN_BADGE[cs];
                const resSummary =
                  it.resolver?.mode === "request_path"
                    ? `入参别名: ${(it.resolver.aliases || []).join(", ")}`
                    : it.resolver?.mode === "contract_agg"
                      ? `契约 ${it.resolver.contract_code} · ${it.resolver.agg}${it.resolver.value_field ? `(${it.resolver.value_field})` : ""}`
                      : it.resolver?.mode === "dataset_col"
                        ? `数据集 ${it.resolver.dataset_code}.${it.resolver.column_name}`
                        : "";
                const isSelected = form?.id !== null && form?.id === it.id;
                return (
                  <tr
                    key={`${it.feature_code || it.code}`}
                    style={{ background: isSelected ? "#eff6ff" : undefined }}
                  >
                    <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11.5, wordBreak: "break-all" }}>
                      {it.code}
                    </td>
                    <td style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <strong style={{ color: "#0f172a" }}>{it.name}</strong>
                        {it.resolver?.mode === "dataset_col" && (
                          <>
                            <span
                              className={`pill ${it.resolver.scope === "item" ? "pill-amber" : "pill-gray"}`}
                              style={{ fontSize: 9.5, padding: "0 5px" }}
                            >
                              {it.resolver.scope === "item" ? "明细级" : "患者级"}
                            </span>
                            {it.dataset_mode && (
                              <span
                                className={`pill ${it.dataset_mode === "legacy_macro" ? "pill-purple" : "pill-blue"}`}
                                style={{ fontSize: 9.5, padding: "0 5px" }}
                              >
                                {it.dataset_mode === "legacy_macro" ? "宏模式" : "契约模式"}
                              </span>
                            )}
                          </>
                        )}
                        {it.local_resolver_override && (
                          <span
                            className="pill pill-blue"
                            style={{ fontSize: 9.5, padding: "0 5px" }}
                            title="总院基线升级时不覆盖本院取数解析器"
                          >
                            本院锁定
                          </span>
                        )}
                        {it.needs_review && (
                          <span
                            className="pill pill-amber"
                            style={{ fontSize: 9.5, padding: "0 5px" }}
                            title="总院基线已更新此指标，本院保留了自定义解析器，请打开核对后保存"
                          >
                            总院已更新·待复核
                          </span>
                        )}
                      </div>
                      {resSummary && (
                        <div style={{ fontSize: 11, color: "#1d4ed8", fontFamily: "ui-monospace, Consolas, monospace", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={resSummary}>
                          {resSummary}
                        </div>
                      )}
                      {it.description && (
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={it.description}>
                          {it.description}
                        </div>
                      )}
                    </td>
                    <td>{it.category}</td>
                    <td style={{ color: "#475569" }}>{it.data_type}</td>
                    <td>
                      <span className={`pill ${cb.pill}`} style={{ fontSize: 10.5 }}>
                        {cb.label}
                      </span>
                    </td>
                    <td>
                      <span className={`pill ${it.source_kind === "engine_native" ? "pill-green" : it.source_kind === "contract_dataset" ? "pill-blue" : "pill-purple"}`} style={{ fontSize: 10.5 }}>
                        {it.source_label}
                      </span>
                    </td>
                    <td className="tabular">{it.usage_count}</td>
                    <td>
                      <input type="checkbox" disabled={!it.id} checked={it.is_active} onChange={() => void toggleActive(it)} />
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "3px 7px" }}
                          disabled={!it.id}
                          title="编辑指标与取数规则"
                          onClick={() => {
                            setForm(itemToForm(it));
                            setCustomCategoryMode(false);
                            setTestResult(null);
                          }}
                        >
                          <Edit3 size={12} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "3px 7px", color: "#dc2626" }}
                          disabled={!it.id}
                          title="删除或停用指标"
                          onClick={() => void handleDelete(it)}
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && items.length === 0 && (
                <tr><td colSpan={9} style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>无匹配指标</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
          <span style={{ color: "var(--text-muted)" }}>共 {total} 条（第 {page}/{totalPages} 页）</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={12} /> 上页
            </button>
            <button type="button" className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              下页 <ChevronRight size={12} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  // Right slide-over drawer for editing / adding indicator + resolver
  const editDrawer = form && (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.35)",
        zIndex: 1200,
        display: "flex",
        justifyContent: "flex-end"
      }}
      onClick={() => { setForm(null); setTestResult(null); }}
    >
      <div
        style={{
          width: 620,
          maxWidth: "94vw",
          height: "100%",
          background: "#ffffff",
          boxShadow: "-12px 0 36px rgba(15, 23, 42, 0.16)",
          display: "flex",
          flexDirection: "column"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer sticky header */}
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            background: "#f8fafc"
          }}
        >
          <div>
            <strong style={{ fontSize: 15, color: "#0f172a" }}>
              {form.id ? `编辑指标 · ${form.code}` : "新增自定义指标"}
            </strong>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>
              {form.id ? "修改后保存将立即刷新内存规则引擎解析缓存" : "保存后条件积木画布、词条库与数据集立即可选"}
            </div>
          </div>
          <button
            type="button"
            onClick={() => { setForm(null); setTestResult(null); }}
            style={{ border: 0, background: "transparent", cursor: "pointer", padding: 6, borderRadius: 6, color: "#475569" }}
            title="关闭抽屉"
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer scrollable body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "18px 20px", display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Section 1: 基础定义 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1e293b", borderLeft: "3px solid #2563eb", paddingLeft: 8 }}>
              基础定义
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>运行变量码 *</label>
                <input
                  className="input"
                  disabled={Boolean(form.id)}
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="如 LabAlbumin"
                  style={{ width: "100%", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12.5 }}
                />
              </div>
              <div>
                <label style={labelStyle}>中文名称 *</label>
                <input
                  className="input"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="如 血清白蛋白最低值"
                  style={{ width: "100%", fontSize: 12.5 }}
                />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <div>
                <label style={labelStyle}>业务分类</label>
                {customCategoryMode ? (
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      className="input"
                      autoFocus
                      value={form.category}
                      onChange={(e) => setForm({ ...form, category: e.target.value })}
                      placeholder="输入新分类名称..."
                      style={{ flex: 1, fontSize: 12.5 }}
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ flexShrink: 0, fontSize: 11.5 }}
                      onClick={() => {
                        setCustomCategoryMode(false);
                        if (!form.category.trim() && categories.length > 0) {
                          setForm({ ...form, category: categories[0] });
                        }
                      }}
                    >
                      返回选择
                    </button>
                  </div>
                ) : (
                  <select
                    className="select"
                    value={form.category}
                    onChange={(e) => {
                      if (e.target.value === "__CUSTOM__") {
                        setCustomCategoryMode(true);
                        setForm({ ...form, category: "" });
                      } else {
                        setForm({ ...form, category: e.target.value });
                      }
                    }}
                    style={{ width: "100%", fontSize: 12.5 }}
                  >
                    {form.category && !categories.includes(form.category) && (
                      <option value={form.category}>{form.category}</option>
                    )}
                    {categories.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                    <option value="__CUSTOM__">+ 自定义新分类...</option>
                  </select>
                )}
              </div>
              <div>
                <label style={labelStyle}>数据类型</label>
                <select
                  className="select"
                  value={form.data_type}
                  onChange={(e) => setForm({ ...form, data_type: e.target.value as IndicatorFormState["data_type"] })}
                  style={{ width: "100%", fontSize: 12.5 }}
                >
                  <option value="number">数值 (number)</option>
                  <option value="string">文本 (string)</option>
                  <option value="date">日期 (date)</option>
                  <option value="boolean">布尔 (boolean)</option>
                </select>
              </div>
            </div>

            <div>
              <label style={labelStyle}>取数模式</label>
              <select
                className="select"
                value={form.resolver_mode}
                onChange={(e) => {
                  const nextMode = e.target.value as ResolverMode | "";
                  setForm({ ...form, resolver_mode: nextMode });
                  setTestResult(null);
                }}
                style={{ width: "100%", fontSize: 13 }}
              >
                <option value="dataset_col">绑定数据集 (dataset_col · 支持宏/契约双模式)</option>
                <option value="request_path">报文直传 (request_path · 从接口报文变量读取)</option>
                <option value="">暂不配置（仅声明，需 HIS 显式传参）</option>
                {form.resolver_mode === "native" && <option value="native">原生直取 (native · 兼容模式)</option>}
                {form.resolver_mode === "contract_agg" && <option value="contract_agg">契约聚合 (contract_agg · 兼容模式)</option>}
              </select>
            </div>

            <div>
              <label style={labelStyle}>业务口径说明</label>
              <input
                className="input"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="可选，说明该指标的临床或财务口径"
                style={{ width: "100%", fontSize: 12.5 }}
              />
            </div>
          </div>

          {/* Section 2: 取数规则配置 */}
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#1e293b", borderLeft: "3px solid #059669", paddingLeft: 8 }}>
              取数规则配置
            </div>

            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
              {form.resolver_mode === "" && (
                <div style={{ fontSize: 12.5, color: "#64748b", lineHeight: 1.6 }}>
                  未绑定自动取数规则：规则命中该指标时，仅在 HIS 显式传入同名变量或沙箱手工输入时才可求值。建议在上方选择一种取数模式。
                </div>
              )}

              {form.resolver_mode === "native" && (
                <div
                  style={{
                    fontSize: 12.5,
                    color: "#065f46",
                    background: "#ecfdf5",
                    border: "1px solid #a7f3d0",
                    borderRadius: 8,
                    padding: "10px 12px",
                    lineHeight: 1.6
                  }}
                >
                  引擎原生直取模式：由 <span style={codePillStyle}>ast_engine.resolve_field()</span> 在内存中直接计算（零外部 IO），适合年龄、数量、金额、住院天数等核心基础指标，无需配置外部契约或实测取数。
                </div>
              )}

              {form.resolver_mode === "request_path" && (
                <>
                  <div>
                    <label style={labelStyle}>入参字段别名（逗号分隔）</label>
                    <input
                      className="input"
                      value={form.aliases_text}
                      onChange={(e) => setForm({ ...form, aliases_text: e.target.value })}
                      placeholder="如 OrderAdvice, Advice, 医嘱嘱托"
                      style={{ width: "100%", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12.5 }}
                    />
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
                      按顺序依次匹配 <span style={codePillStyle}>req.variables</span> 与 <span style={codePillStyle}>item.extra</span>
                    </div>
                  </div>
                  <div>
                    <label style={labelStyle}>缺失默认值（可选）</label>
                    <input
                      className="input"
                      value={form.default_value}
                      onChange={(e) => setForm({ ...form, default_value: e.target.value })}
                      placeholder="留空则按「缺少依据」处理（交由事中复核）"
                      style={{ width: "100%", fontSize: 12.5 }}
                    />
                  </div>
                </>
              )}

              {form.resolver_mode === "contract_agg" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 10 }}>
                    <div>
                      <label style={labelStyle}>标准 HIS 契约 *</label>
                      <select
                        className="select"
                        style={{ width: "100%", fontSize: 12.5 }}
                        value={form.contract_code}
                        onChange={(e) => setForm({ ...form, contract_code: e.target.value, value_field: "", order_field: "", start_field: "", end_field: "", filters: [] })}
                      >
                        {contractOptions.map((c) => (
                          <option key={c.contract_code} value={c.contract_code}>
                            {c.name} ({c.contract_code})
                          </option>
                        ))}
                        {contractOptions.length === 0 && <option value={form.contract_code}>{form.contract_code}</option>}
                      </select>
                    </div>
                    <div>
                      <label style={labelStyle}>关联键</label>
                      <select
                        className="select"
                        style={{ width: "100%", fontSize: 12.5 }}
                        value={form.scope_key}
                        onChange={(e) => setForm({ ...form, scope_key: e.target.value as "visit_no" | "patient_id" })}
                      >
                        <option value="visit_no">visit_no（本次就诊）</option>
                        <option value="patient_id">patient_id（同患者）</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label style={labelStyle}>聚合算子 *</label>
                    <select
                      className="select"
                      style={{ width: "100%", fontSize: 12.5 }}
                      value={form.agg}
                      onChange={(e) => setForm({ ...form, agg: e.target.value as ResolverAggOp })}
                    >
                      {AGG_OPTIONS.map((op) => (
                        <option key={op.value} value={op.value}>{op.label}</option>
                      ))}
                    </select>
                  </div>

                  {form.agg === "duration_min" ? (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      <div>
                        <label style={labelStyle}>开始时间字段 *</label>
                        <select
                          className="select"
                          style={{ width: "100%", fontSize: 12.5 }}
                          value={form.start_field}
                          onChange={(e) => setForm({ ...form, start_field: e.target.value })}
                        >
                          <option value="">请选择字段...</option>
                          {form.start_field && !fieldOptions.some((f) => f.name === form.start_field) && (
                            <option value={form.start_field}>{form.start_field}</option>
                          )}
                          {fieldOptions.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name}{f.label && f.label !== f.name ? ` · ${f.label}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>结束时间字段 *</label>
                        <select
                          className="select"
                          style={{ width: "100%", fontSize: 12.5 }}
                          value={form.end_field}
                          onChange={(e) => setForm({ ...form, end_field: e.target.value })}
                        >
                          <option value="">请选择字段...</option>
                          {form.end_field && !fieldOptions.some((f) => f.name === form.end_field) && (
                            <option value={form.end_field}>{form.end_field}</option>
                          )}
                          {fieldOptions.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name}{f.label && f.label !== f.name ? ` · ${f.label}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      <div>
                        <label style={labelStyle}>
                          取值字段 {["latest", "earliest", "min", "max", "sum"].includes(form.agg) ? "*" : "（可选）"}
                        </label>
                        <select
                          className="select"
                          style={{ width: "100%", fontSize: 12.5 }}
                          value={form.value_field}
                          onChange={(e) => setForm({ ...form, value_field: e.target.value })}
                        >
                          <option value="">请选择字段...</option>
                          {form.value_field && !fieldOptions.some((f) => f.name === form.value_field) && (
                            <option value={form.value_field}>{form.value_field}</option>
                          )}
                          {fieldOptions.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name}{f.label && f.label !== f.name ? ` · ${f.label}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label style={labelStyle}>排序字段（可选）</label>
                        <select
                          className="select"
                          style={{ width: "100%", fontSize: 12.5 }}
                          value={form.order_field}
                          onChange={(e) => setForm({ ...form, order_field: e.target.value })}
                        >
                          <option value="">不指定（默认顺序）</option>
                          {form.order_field && !fieldOptions.some((f) => f.name === form.order_field) && (
                            <option value={form.order_field}>{form.order_field}</option>
                          )}
                          {fieldOptions.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name}{f.label && f.label !== f.name ? ` · ${f.label}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Filters */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span style={{ fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
                        行过滤条件（AND，如 item_name 包含 白蛋白）
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 8px", fontSize: 11 }}
                        onClick={() =>
                          setForm({
                            ...form,
                            filters: [...form.filters, { field: fieldOptions[0]?.name || "", op: "contains", value: "" }]
                          })
                        }
                      >
                        <Plus size={11} /> 添加过滤
                      </button>
                    </div>
                    {form.filters.map((flt, idx) => (
                      <div key={idx} style={{ display: "grid", gridTemplateColumns: "150px 88px 1fr 28px", gap: 6, alignItems: "center" }}>
                        <select
                          className="select"
                          value={flt.field}
                          onChange={(e) => updateFilterRow(idx, { field: e.target.value })}
                          style={{ fontSize: 12, height: 30, width: "100%" }}
                        >
                          <option value="">字段...</option>
                          {flt.field && !fieldOptions.some((f) => f.name === flt.field) && (
                            <option value={flt.field}>{flt.field}</option>
                          )}
                          {fieldOptions.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name}{f.label && f.label !== f.name ? ` · ${f.label}` : ""}
                            </option>
                          ))}
                        </select>
                        <select
                          className="select"
                          value={flt.op}
                          onChange={(e) => updateFilterRow(idx, { op: e.target.value as ResolverFilterOp })}
                          style={{ fontSize: 12, height: 30, width: "100%" }}
                        >
                          {FILTER_OP_OPTIONS.map((o) => (
                            <option key={o.value} value={o.value}>{o.label}</option>
                          ))}
                        </select>
                        <input
                          className="input"
                          value={flt.value || ""}
                          onChange={(e) => updateFilterRow(idx, { value: e.target.value })}
                          placeholder="匹配值"
                          style={{ fontSize: 12, height: 30, width: "100%" }}
                        />
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "2px 4px", height: 30, color: "#dc2626" }}
                          onClick={() => setForm({ ...form, filters: form.filters.filter((_, i) => i !== idx) })}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {form.resolver_mode === "dataset_col" && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div>
                    <label style={labelStyle}>
                      数据集编码 (<span style={codePillStyle}>dataset_code</span>) *
                    </label>
                    <select
                      className="select"
                      value={form.dataset_code}
                      onChange={(e) => setForm({ ...form, dataset_code: e.target.value })}
                      style={{ width: "100%", fontSize: 12.5 }}
                    >
                      <option value="">请选择数据集...</option>
                      {form.dataset_code && !datasetOptions.some((ds) => ds.dataset_code === form.dataset_code) && (
                        <option value={form.dataset_code}>{form.dataset_code}</option>
                      )}
                      {datasetOptions.map((ds) => (
                        <option key={ds.dataset_code} value={ds.dataset_code}>
                          {ds.dataset_name}{ds.legacy_code ? ` (${ds.legacy_code})` : ""} · {ds.dataset_code}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <div>
                      <label style={labelStyle}>
                        提取列名 (<span style={codePillStyle}>column_name</span>) *
                      </label>
                      <input
                        className="input"
                        value={form.column_name}
                        onChange={(e) => setForm({ ...form, column_name: e.target.value })}
                        placeholder="如 ADosedDay"
                        style={{ width: "100%", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12.5 }}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>
                        计算粒度 (<span style={codePillStyle}>scope</span>)
                      </label>
                      <select
                        className="select"
                        value={form.dataset_scope}
                        onChange={(e) => setForm({ ...form, dataset_scope: e.target.value as "encounter" | "item" })}
                        style={{ width: "100%", fontSize: 12.5 }}
                      >
                        <option value="encounter">患者/整单级 (encounter)</option>
                        <option value="item">费用明细级 (item · 按项目隔离)</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* Contextual Live Test-Fetch Bar (hidden for native mode) */}
              {form.resolver_mode !== "" && form.resolver_mode !== "native" && (
                <div style={{ borderTop: "1px dashed #cbd5e1", paddingTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 700, color: "#0f172a" }}>在线实测取数</span>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    {form.resolver_mode === "request_path" ? (
                      <input
                        className="input"
                        style={{ flex: 1, height: 32, fontSize: 12, fontFamily: "ui-monospace, Consolas, monospace" }}
                        value={testSampleVars}
                        onChange={(e) => setTestSampleVars(e.target.value)}
                        placeholder='测试入参 JSON 或 k=v（如 {"Advice":"空腹"} 或 Advice=空腹）'
                      />
                    ) : (
                      <div style={{ display: "flex", gap: 6, flex: 1, flexWrap: "wrap" }}>
                        <input
                          className="input"
                          style={{ flex: 1, minWidth: 160, height: 32, fontSize: 12 }}
                          value={testVisitNo}
                          onChange={(e) => setTestVisitNo(e.target.value)}
                          placeholder="住院号 / 就诊号 (visit_no)"
                        />
                        {form.resolver_mode === "dataset_col" && form.dataset_scope === "item" && (
                          <input
                            className="input"
                            style={{ width: 150, height: 32, fontSize: 12, fontFamily: "ui-monospace, Consolas, monospace" }}
                            value={testItemCode}
                            onChange={(e) => setTestItemCode(e.target.value)}
                            placeholder="项目码 item_code"
                          />
                        )}
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 32, padding: "0 12px", color: "#1d4ed8", borderColor: "#93c5fd", background: "#eff6ff", flexShrink: 0 }}
                      disabled={testing}
                      onClick={() => void runTestFetch()}
                    >
                      <Play size={12} /> {testing ? "实测中..." : "实测取数"}
                    </button>
                  </div>

                  {testResult && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 7,
                        fontSize: 12,
                        background: testResult.ok ? "#f0fdf4" : "#fef2f2",
                        border: `1px solid ${testResult.ok ? "#86efac" : "#fca5a5"}`,
                        color: testResult.ok ? "#166534" : "#991b1b",
                        display: "flex",
                        flexDirection: "column",
                        gap: 4
                      }}
                    >
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
                        <strong>{testResult.ok ? "✓ 取数成功" : "✕ 未命中 / 异常"}</strong>
                        <span>返回值：<code style={codePillStyle}>{testResult.value ?? "null"}</code></span>
                        <span>匹配/总行数：{testResult.matched_rows} / {testResult.total_rows}</span>
                        <span>耗时：{testResult.elapsed_ms}ms</span>
                      </div>
                      {testResult.source_detail && <div style={{ fontSize: 11, color: "#475569" }}>{testResult.source_detail}</div>}
                      {testResult.error && <div>说明：{testResult.error}</div>}
                      {testResult.sample_rows && testResult.sample_rows.length > 0 && (
                        <pre style={{ margin: 0, padding: 6, background: "rgba(255,255,255,0.8)", borderRadius: 4, fontSize: 10.5, maxHeight: 130, overflow: "auto" }}>
                          {JSON.stringify(testResult.sample_rows, null, 2)}
                        </pre>
                      )}
                    </div>
                  )}
                </div>
              )}

              {(federation.role === "spoke" || Boolean(delegatedTarget) || form.local_resolver_override || form.needs_review) && (
                <div
                  style={{
                    borderTop: "1px dashed #cbd5e1",
                    paddingTop: 12,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    ...(Boolean(delegatedTarget) && !form.local_resolver_override
                      ? {
                          background: "#fffbeb",
                          border: "1px solid #fcd34d",
                          borderRadius: 8,
                          padding: 10
                        }
                      : {})
                  }}
                >
                  {Boolean(delegatedTarget) && !form.local_resolver_override && (
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: "#b45309" }}>
                      代管微调建议（G8）：正在远程配置分院指标解析器，推荐勾选锁定以防后续总院下发覆盖。
                    </div>
                  )}
                  {form.needs_review && (
                    <div
                      style={{
                        padding: "8px 10px",
                        borderRadius: 7,
                        fontSize: 12,
                        background: "#fffbeb",
                        border: "1px solid #fcd34d",
                        color: "#92400e"
                      }}
                    >
                      总院基线已更新该指标定义，当前保留了本院自定义取数解析器；核对无误后点击「保存并刷新缓存」将自动清除待复核标记。
                    </div>
                  )}
                  <label
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: form.local_resolver_override ? "#1e40af" : "#334155",
                      cursor: "pointer"
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={form.local_resolver_override}
                      onChange={(e) => setForm({ ...form, local_resolver_override: e.target.checked })}
                    />
                    <span>锁定本院取数解析器（总院基线升级时不覆盖）</span>
                  </label>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Drawer sticky footer */}
        <div
          style={{
            padding: "12px 20px",
            borderTop: "1px solid var(--border)",
            background: "#f8fafc",
            display: "flex",
            justifyContent: "flex-end",
            gap: 8
          }}
        >
          <button type="button" className="btn btn-sm" onClick={() => { setForm(null); setTestResult(null); }}>
            取消
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={saving} onClick={() => void saveForm()}>
            {saving ? "保存中..." : "保存并刷新缓存"}
          </button>
        </div>
      </div>
    </div>
  );

  if (!isModal) {
    return (
      <>
        {cardBody}
        {editDrawer}
      </>
    );
  }

  return (
    <>
      <div
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15,23,42,0.45)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          zIndex: 1100,
          padding: 16
        }}
        onClick={onClose}
      >
        {cardBody}
      </div>
      {editDrawer}
    </>
  );
};

export const IndicatorManagerModal: React.FC<IndicatorManagerModalProps> = ({
  open,
  onClose,
  onIndicatorsUpdated,
  onNotify
}) => {
  if (!open) return null;
  return (
    <IndicatorDictionaryView
      active={open}
      isModal
      onClose={onClose}
      onIndicatorsUpdated={onIndicatorsUpdated}
      onNotify={onNotify}
    />
  );
};
