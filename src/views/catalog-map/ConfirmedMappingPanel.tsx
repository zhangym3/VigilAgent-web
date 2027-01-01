import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import {
  CanonicalCatalogType,
  CatalogMappingItem,
  CatalogTargetTypeItem,
  ConfirmedMappingDetailRes,
  exportMappingsCsv,
  formatInsurClassBadge,
  getAlignedTargetCodes,
  getCatalogBadgeMeta,
  MappingFacets,
  SmartCandidate,
  SmartMapRes,
  StdCatalogItem,
} from "./catalogTypes";

interface ConfirmedMappingPanelProps {
  selectedDsCode: string;
  catType: "" | CanonicalCatalogType;
  refreshTick: number;
  catalogTypes: CatalogTargetTypeItem[];
  onOpenEdit: (item: CatalogMappingItem) => void;
  onFacetsUpdate: (facets: MappingFacets) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

const MATCH_SOURCE_PILLS: Array<{ value: string; label: string }> = [
  { value: "all", label: "全部" },
  { value: "auto", label: "自动贯通" },
  { value: "manual", label: "人工审核" },
  { value: "ai", label: "AI 精排" },
  { value: "consortium", label: "医共体" },
];

const SEV_META: Record<string, { label: string; cls: string }> = {
  block: { label: "硬阻断", cls: "pill-red" },
  self_pay: { label: "转自费", cls: "pill-purple" },
  warn: { label: "警示", cls: "pill-amber" },
  info: { label: "提示", cls: "pill-blue" },
};

const ORIGIN_META: Record<string, { label: string; cls: string }> = {
  direct_item: { label: "项目直绑", cls: "pill-blue" },
  bridged: { label: "双轨桥命中", cls: "pill-green" },
  category: { label: "分类继承", cls: "pill-gray" },
};

function formatMatchSourceLabel(raw: string | null | undefined): { label: string; cls: string } {
  const s = (raw || "").trim().toLowerCase();
  if (s === "consortium_golden") return { label: "医共体", cls: "va-pill-emerald" };
  if (s.includes("ai") || s.includes("rerank") || s.includes("vector")) {
    return { label: "AI 精排", cls: "va-pill-amber" };
  }
  if (s.startsWith("auto") || s.startsWith("l1") || s === "import_l1") {
    return { label: "自动贯通", cls: "va-pill-cyan" };
  }
  if (s.startsWith("manual")) return { label: "人工审核", cls: "va-pill-sky" };
  return { label: raw || "已对码", cls: "va-pill-slate" };
}

export const ConfirmedMappingPanel: React.FC<ConfirmedMappingPanelProps> = ({
  selectedDsCode,
  catType,
  refreshTick,
  catalogTypes,
  onOpenEdit,
  onFacetsUpdate,
  onMessage,
  onError,
  onChanged,
}) => {
  const [matchSource, setMatchSource] = useState("all");
  const [insurClass, setInsurClass] = useState("");
  const [kwDraft, setKwDraft] = useState("");
  const [appliedKw, setAppliedKw] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [rows, setRows] = useState<CatalogMappingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const actionLockRef = useRef(false);

  // Right-pane inspection detail
  const [detail, setDetail] = useState<ConfirmedMappingDetailRes | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);

  // On-demand replace standard code drawer (ONLY triggers /smart-map when clicked)
  const [rematchOpen, setRematchOpen] = useState(false);
  const [rematchLoading, setRematchLoading] = useState(false);
  const [rematchCands, setRematchCands] = useState<SmartCandidate[]>([]);
  const [rematchQueryDraft, setRematchQueryDraft] = useState("");
  const [appliedRematchQuery, setAppliedRematchQuery] = useState("");
  const [rematchSearchNonce, setRematchSearchNonce] = useState(0);
  const [rematchHits, setRematchHits] = useState<StdCatalogItem[]>([]);

  const facetsKeyRef = useRef("");
  const filterKeyRef = useRef(`${selectedDsCode}|${catType}`);

  const loadList = useCallback(async () => {
    const curFilterKey = `${selectedDsCode}|${catType}`;
    if (filterKeyRef.current !== curFilterKey) {
      filterKeyRef.current = curFilterKey;
      if (page !== 1) return;
    }
    const curFacetsKey = `${selectedDsCode}|${catType}|${refreshTick}`;
    const needFacets = facetsKeyRef.current !== curFacetsKey;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        status: "confirmed",
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
        include_facets: needFacets ? "true" : "false",
      });
      if (selectedDsCode) qs.set("source_ds_code", selectedDsCode);
      if (catType) qs.set("catalog_type", catType);
      if (matchSource && matchSource !== "all") qs.set("match_source", matchSource);
      if (insurClass) qs.set("insur_class", insurClass);
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());

      const res = await apiFetch<{
        total: number;
        items: CatalogMappingItem[];
        facets?: MappingFacets;
      }>(`/api/v1/catalog/mappings?${qs.toString()}`);
      setRows(res.items || []);
      setTotal(res.total || 0);
      if (needFacets) facetsKeyRef.current = curFacetsKey;
      if (res.facets) onFacetsUpdate(res.facets);
      setCheckedIds([]);
      setActiveIdx((i) => Math.min(i, Math.max(0, (res.items?.length || 1) - 1)));
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载已对码项目台账失败");
    } finally {
      setLoading(false);
    }
  }, [selectedDsCode, catType, refreshTick, matchSource, insurClass, appliedKw, page, pageSize, onFacetsUpdate, onError]);

  const applySearch = () => {
    const next = kwDraft.trim();
    if (next === appliedKw && page === 1) {
      void loadList();
      return;
    }
    setAppliedKw(next);
    setPage(1);
    setActiveIdx(0);
  };

  const clearSearch = () => {
    setKwDraft("");
    setAppliedKw("");
    setPage(1);
    setActiveIdx(0);
  };

  const applyRematchSearch = () => {
    const next = rematchQueryDraft.trim();
    setAppliedRematchQuery(next);
    if (!next) {
      setRematchHits([]);
      return;
    }
    setRematchSearchNonce((n) => n + 1);
  };

  const clearRematchSearch = () => {
    setRematchQueryDraft("");
    setAppliedRematchQuery("");
    setRematchHits([]);
  };

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  useEffect(() => {
    setPage(1);
    setActiveIdx(0);
  }, [selectedDsCode, catType]);

  const selected = rows[activeIdx] || null;
  const selectedId = selected?.id ?? null;

  useEffect(() => {
    setRematchOpen(false);
    setRematchCands([]);
    setRematchQueryDraft("");
    setAppliedRematchQuery("");
    setRematchHits([]);
    setRulesExpanded(false);
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    setDetailLoading(true);
    void apiFetch<ConfirmedMappingDetailRes>(`/api/v1/catalog/mappings/${selectedId}/detail`)
      .then((res) => {
        if (!cancelled) setDetail(res);
      })
      .catch(() => {
        if (!cancelled) setDetail(null);
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, refreshTick]);

  // Manual search inside on-demand rematch drawer (triggered only by Enter or 查询 button)
  useEffect(() => {
    const q = appliedRematchQuery.trim();
    if (!rematchOpen || !q || !selected) {
      setRematchHits([]);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ keyword: q, limit: "6" });
    qs.set("catalog_type", selected.canonical_catalog_type || selected.catalog_type);
    void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setRematchHits(res.items || []);
      })
      .catch(() => {
        if (!cancelled) setRematchHits([]);
      });
    return () => {
      cancelled = true;
    };
  }, [rematchOpen, appliedRematchQuery, rematchSearchNonce, selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const openRematchDrawer = () => {
    if (!selected) return;
    if (rematchOpen) {
      setRematchOpen(false);
      return;
    }
    setRematchOpen(true);
    setRematchLoading(true);
    void apiFetch<SmartMapRes>("/api/v1/catalog/smart-map", {
      method: "POST",
      body: JSON.stringify({
        his_item_name: selected.his_item_name,
        his_spec: selected.his_spec,
        catalog_type: selected.canonical_catalog_type || selected.catalog_type,
        top_k: 4,
      }),
    })
      .then((res) => {
        const merged: SmartCandidate[] = [
          ...(res.ai_candidates || []),
          ...(res.pg_trgm_candidates || []),
        ];
        const seen = new Set<string>();
        const uniq = merged.filter((c) => {
          const k = `${c.std_code || ""}::${c.insur_code || ""}`;
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        });
        setRematchCands(uniq.slice(0, 5));
      })
      .catch(() => setRematchCands([]))
      .finally(() => setRematchLoading(false));
  };

  const handleReplaceStdCode = async (target: {
    std_code: string;
    insur_code?: string | null;
    item_name: string;
    category_code?: string | null;
    source?: string;
    score?: string;
  }) => {
    if (!selected || actionLockRef.current) return;
    if (
      !window.confirm(
        `确定将院内项目「${selected.his_item_name} (${selected.his_item_code})」的主对码\n` +
          `从「${selected.std_code || "无"}」替换为「${target.std_code} (${target.item_name})」吗？\n\n` +
          `提示：若需同时保留新旧规则命中，请优先使用「编辑 → 附加等价标准码」或「双轨标准码桥」。`
      )
    ) {
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    try {
      await apiFetch("/api/v1/catalog/mappings/confirm", {
        method: "POST",
        body: JSON.stringify({
          source_ds_code: selected.source_ds_code || selectedDsCode || "DEFAULT",
          catalog_type: selected.canonical_catalog_type || selected.catalog_type,
          his_item_code: selected.his_item_code,
          his_item_name: selected.his_item_name,
          his_spec: selected.his_spec,
          std_code: target.std_code,
          insur_code: target.insur_code || null,
          std_name: target.item_name,
          std_category_code: target.category_code || selected.std_category_code || null,
          match_source: target.source || "manual",
          confidence: target.score || "1.0000",
        }),
      });
      onMessage(`已更新主对码：${selected.his_item_code} → ${target.std_code}`);
      setRematchOpen(false);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "更换主对码失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleRevertIds = async (ids: number[], label: string) => {
    if (ids.length === 0 || actionLockRef.current) return;
    if (!window.confirm(`确定将${label}退回「待对码」队列吗？退回后对应规则将暂不命中该项目，直至重新确认。`)) {
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    try {
      const res = await apiFetch<{ reverted_count: number }>("/api/v1/catalog/mappings/batch-revert", {
        method: "POST",
        body: JSON.stringify({ mapping_ids: ids }),
      });
      onMessage(`已将 ${res.reverted_count} 条记录退回待对码队列`);
      setCheckedIds([]);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "退回待对码失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selected?.id || actionLockRef.current) return;
    if (!window.confirm(`确定删除已对码记录「${selected.his_item_name} (${selected.his_item_code})」吗？`)) {
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/catalog/mappings/${selected.id}`, { method: "DELETE" });
      onMessage(`已删除对码记录 ${selected.his_item_code}`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const allRowIds = rows.map((r) => r.id).filter((id): id is number => id !== null);
  const allChecked = allRowIds.length > 0 && allRowIds.every((id) => checkedIds.includes(id));

  const toggleAll = () => {
    setCheckedIds(allChecked ? [] : allRowIds);
  };

  const toggleOne = (id: number) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const curMap = detail?.mapping || selected;
  const insurBadge = curMap ? formatInsurClassBadge(curMap.category_attrs) : null;
  const srcBadge = curMap ? formatMatchSourceLabel(curMap.match_source) : null;
  const effRules = detail?.effective_rules || [];

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1.18fr 1.02fr",
        gap: 14,
        alignItems: "stretch",
        flex: 1,
        height: "calc(100vh - 232px)",
        minHeight: 460,
        maxHeight: "calc(100vh - 210px)",
        overflow: "hidden",
      }}
    >
      {/* LEFT: Confirmed Mapping Ledger */}
      <div
        className="va-card"
        style={{
          padding: 0,
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          height: "100%",
          minHeight: 0,
        }}
      >
        <div
          style={{
            padding: "11px 14px",
            borderBottom: "1px solid #EEF2F6",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={15} color="#059669" />
            <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
              已对码项目台账 ({total.toLocaleString("zh-CN")})
            </strong>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {checkedIds.length > 0 && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                disabled={busy}
                style={{ background: "#FFFBEB", borderColor: "#FCD34D", color: "#B45309", fontWeight: 600 }}
                onClick={() => void handleRevertIds(checkedIds, `选中的 ${checkedIds.length} 条记录`)}
              >
                <RotateCcw size={12} /> 批量退回待对码 ({checkedIds.length})
              </button>
            )}
            <button
              type="button"
              className="va-btn va-btn-sm"
              disabled={rows.length === 0}
              onClick={() => exportMappingsCsv(rows)}
            >
              <Download size={12} /> 导出当前页 CSV
            </button>
          </div>
        </div>

        {/* Sub-filter bar */}
        <div
          style={{
            padding: "8px 14px",
            borderBottom: "1px solid #EEF2F6",
            background: "#F8FAFC",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <div className="va-seg">
              {MATCH_SOURCE_PILLS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  className={`va-seg-btn ${matchSource === p.value ? "active-white" : ""}`}
                  style={{ height: 24, fontSize: 11.5, padding: "0 8px" }}
                  onClick={() => {
                    setMatchSource(p.value);
                    setPage(1);
                    setActiveIdx(0);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <select
              className="select"
              style={{ width: 92, height: 26, fontSize: 11.5, padding: "0 6px" }}
              value={insurClass}
              onChange={(e) => {
                setInsurClass(e.target.value);
                setPage(1);
                setActiveIdx(0);
              }}
            >
              <option value="">甲乙丙</option>
              <option value="1">甲类</option>
              <option value="2">乙类</option>
              <option value="3">丙类</option>
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <input
              className="input"
              style={{ width: 205, fontSize: 12, padding: "4px 9px", borderRadius: 8, background: "#FFFFFF" }}
              value={kwDraft}
              onChange={(e) => setKwDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  applySearch();
                }
              }}
              placeholder="院内码 / 名称 / 标准码 / 国码，回车查询"
            />
            <button
              type="button"
              className="va-btn va-btn-sm"
              style={{ height: 28, padding: "0 9px", fontSize: 12 }}
              onClick={applySearch}
            >
              <Search size={12} /> 查询
            </button>
            {(kwDraft || appliedKw) && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ height: 28, padding: "0 6px" }}
                title="清空查询条件"
                onClick={clearSearch}
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        <div style={{ overflowX: "auto", flex: 1, minHeight: 0, overflowY: "auto" }}>
          <table className="va-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input
                    type="checkbox"
                    checked={allChecked}
                    onChange={toggleAll}
                    aria-label="全选当前页"
                    style={{ accentColor: "#059669" }}
                  />
                </th>
                <th>院内 HIS 项目</th>
                <th>已映射标准码 / 国码</th>
                <th style={{ width: 82 }}>生效规则</th>
                <th style={{ width: 108, textAlign: "right" }}>来源 / 审核人</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    正在加载已对码项目台账...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    当前筛选条件下暂无已对码记录
                  </td>
                </tr>
              ) : (
                rows.map((item, idx) => {
                  const active = idx === activeIdx;
                  const msMeta = formatMatchSourceLabel(item.match_source);
                  const bridgedCnt = item.bridged_std_codes?.length || 0;
                  const ruleCnt = item.matched_rule_count ?? item.effective_rule_count ?? 0;
                  const isChecked = item.id !== null && checkedIds.includes(item.id);
                  return (
                    <tr
                      key={`${item.source_ds_code}-${item.catalog_type}-${item.his_item_code}`}
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        cursor: "pointer",
                        background: active ? "#ECFDF5" : undefined,
                      }}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={item.id === null}
                          onChange={() => item.id !== null && toggleOne(item.id)}
                          style={{ accentColor: "#059669" }}
                        />
                      </td>
                      <td style={{ maxWidth: 210 }}>
                        <div
                          style={{
                            fontWeight: active ? 700 : 600,
                            color: "#0F172A",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={item.his_item_name}
                        >
                          {item.his_item_name}
                        </div>
                        <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace", marginTop: 1 }}>
                          {item.his_item_code}
                          {item.his_spec ? ` · ${item.his_spec}` : ""}
                        </div>
                      </td>
                      <td style={{ maxWidth: 250 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontSize: 12,
                              color: "#0F172A",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              maxWidth: 180,
                            }}
                            title={item.std_name || ""}
                          >
                            {item.std_name || "—"}
                          </span>
                          {bridgedCnt > 0 && (
                            <span
                              className="pill pill-green"
                              style={{ fontSize: 10, padding: "0 5px", gap: 2 }}
                              title={`含双轨/附加标准码：${(item.bridged_std_codes || []).join(", ")}`}
                            >
                              <ArrowLeftRight size={9} /> +{bridgedCnt}
                            </span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: 10.5,
                            color: "#475569",
                            fontFamily: "ui-monospace, monospace",
                            marginTop: 1,
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                          title={`${item.std_code || ""} ${item.insur_code ? `国码:${item.insur_code}` : ""}`}
                        >
                          {item.std_code || "—"}
                        </div>
                      </td>
                      <td>
                        <span
                          className={`pill ${ruleCnt > 0 ? "pill-blue" : "pill-gray"} tabular`}
                          style={{ fontSize: 10.5, padding: "1px 6px" }}
                        >
                          {ruleCnt} 条
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <span className={`va-pill ${msMeta.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                          {msMeta.label}
                        </span>
                        <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 2 }}>
                          {item.actor_name_snapshot || "系统"}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ padding: "8px 12px", borderTop: "1px solid #EEF2F6", marginTop: "auto" }}>
          <PaginationBar
            compact
            total={total}
            page={page}
            pageSize={pageSize}
            onPageChange={(next) => {
              setPage(next);
              setActiveIdx(0);
            }}
          />
        </div>
      </div>

      {/* RIGHT: Confirmed Tri-Code Inspection & Governance Panel */}
      <div
        className="va-card"
        style={{
          padding: 16,
          display: "flex",
          flexDirection: "column",
          gap: 12,
          minWidth: 0,
          height: "100%",
          minHeight: 0,
          overflowY: "auto",
        }}
      >
        {!curMap ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#94A3B8", fontSize: 13 }}>
            从左侧选择一条已对码记录，即可核查三码链路、双轨桥接与关联生效规则
          </div>
        ) : (
          <>
            {/* Overview Card */}
            <div
              style={{
                padding: "13px 14px",
                borderRadius: 11,
                background: "#ECFDF5",
                border: "1px solid #A7F3D0",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className={`pill ${getCatalogBadgeMeta(curMap.canonical_catalog_type, catalogTypes).cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                      {getCatalogBadgeMeta(curMap.canonical_catalog_type, catalogTypes).label}
                    </span>
                    {srcBadge && (
                      <span className={`va-pill ${srcBadge.cls}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                        {srcBadge.label} {Math.round(Number(curMap.confidence || 0) * 100)}%
                      </span>
                    )}
                    <span style={{ fontSize: 11, color: "#047857" }}>
                      审核人：{curMap.actor_name_snapshot || "系统"}
                    </span>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", marginTop: 5 }}>
                    {curMap.his_item_name}
                    {curMap.his_spec && (
                      <span style={{ fontSize: 12, fontWeight: 500, color: "#475569", marginLeft: 6 }}>
                        {curMap.his_spec}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  <button type="button" className="va-btn va-btn-sm" onClick={() => onOpenEdit(curMap)}>
                    <Edit3 size={12} /> 编辑
                  </button>
                  <button
                    type="button"
                    className={`va-btn va-btn-sm ${rematchOpen ? "va-btn-accent" : ""}`}
                    onClick={openRematchDrawer}
                  >
                    <RefreshCw size={12} /> 更换标准码
                  </button>
                  {curMap.id !== null && (
                    <>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        disabled={busy}
                        style={{ color: "#B45309", borderColor: "#FCD34D", background: "#FFFBEB" }}
                        onClick={() => void handleRevertIds([curMap.id!], `「${curMap.his_item_name}」`)}
                      >
                        <RotateCcw size={12} /> {busy ? "退回中..." : "退回"}
                      </button>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        disabled={busy}
                        style={{ color: "#DC2626" }}
                        onClick={() => void handleDeleteSelected()}
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Tri-code chain strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr auto 1fr auto 1fr",
                  gap: 6,
                  alignItems: "center",
                  background: "#FFFFFF",
                  border: "1px solid #D1FAE5",
                  borderRadius: 9,
                  padding: "8px 10px",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10, color: "#64748B", fontWeight: 600 }}>② 院内 HIS 码</div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis" }}>
                    {curMap.his_item_code}
                  </div>
                </div>
                <ArrowRight size={13} color="#10B981" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10, color: "#64748B", fontWeight: 600 }}>① 系统标准码</div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 700, color: "#047857", overflow: "hidden", textOverflow: "ellipsis" }} title={curMap.std_code || ""}>
                    {curMap.std_code || "—"}
                  </div>
                </div>
                <ArrowRight size={13} color="#10B981" />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 10, color: "#64748B", fontWeight: 600 }}>③ 国家医保码</div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, fontWeight: 700, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis" }} title={curMap.insur_code || ""}>
                    {curMap.insur_code || "—"}
                  </div>
                </div>
              </div>

              {/* Meta grid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
                  gap: "4px 12px",
                  fontSize: 11.5,
                  color: "#334155",
                }}
              >
                <div>标准名：<strong>{detail?.std_item?.item_name || curMap.std_name || "—"}</strong></div>
                <div>控费分类：{detail?.std_item?.category_name || curMap.std_category_name || "—"}</div>
                <div>
                  医保甲乙丙：
                  {insurBadge ? <span className={`pill ${insurBadge.cls}`} style={{ fontSize: 10.5, padding: "0 5px" }}>{insurBadge.label}</span> : "—"}
                </div>
                <div>数据源：{curMap.source_ds_code || "DEFAULT"}</div>
                <div>
                  HIS 内码：{String(curMap.category_attrs?.his_item_id || curMap.category_attrs?.fee_item_id || curMap.category_attrs?.bby01 || "—")}
                </div>
                <div>
                  参考价：{detail?.std_item?.ref_price ? `¥${detail.std_item.ref_price}` : "—"}
                  {detail?.std_item?.unit ? ` / ${detail.std_item.unit}` : ""}
                </div>
              </div>
              {detail?.std_item?.limit_scope_text && (
                <div style={{ fontSize: 11.5, color: "#475569", background: "#FFFFFF", borderRadius: 7, padding: "6px 9px", border: "1px dashed #A7F3D0" }}>
                  限定支付：{detail.std_item.limit_scope_text}
                </div>
              )}
            </div>

            {/* On-demand Replace Standard Code Drawer */}
            {rematchOpen && (
              <div
                style={{
                  border: "1px solid #BAE6FD",
                  background: "#F0F9FF",
                  borderRadius: 10,
                  padding: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <strong style={{ fontSize: 12.5, color: "#0369A1", display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <Sparkles size={13} /> 更换主标准码（智能重匹配，需二次确认）
                  </strong>
                  <button type="button" className="va-btn va-btn-sm" style={{ height: 22, fontSize: 11 }} onClick={() => setRematchOpen(false)}>
                    收起
                  </button>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <div style={{ position: "relative", flex: 1 }}>
                    <Search size={12} color="#64748B" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)" }} />
                    <input
                      className="input"
                      style={{ width: "100%", paddingLeft: 28, fontSize: 12, background: "#FFFFFF" }}
                      value={rematchQueryDraft}
                      onChange={(e) => setRematchQueryDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          applyRematchSearch();
                        }
                      }}
                      placeholder="检索其他系统编码 / 国码 / 名称，回车查询"
                    />
                  </div>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                    onClick={applyRematchSearch}
                  >
                    <Search size={12} /> 查询
                  </button>
                  {(rematchQueryDraft || appliedRematchQuery) && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      style={{ height: 30, padding: "0 7px" }}
                      title="清空查询条件"
                      onClick={clearRematchSearch}
                    >
                      <X size={12} />
                    </button>
                  )}
                </div>

                {appliedRematchQuery.trim() !== "" && rematchHits.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    {rematchHits.map((it) => {
                      const aligned = getAlignedTargetCodes(it);
                      return (
                        <div key={`rh-${it.id}`} style={{ background: "#FFFFFF", border: "1px solid #E0F2FE", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>{it.item_name}</div>
                            <div style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#64748B" }}>{aligned.std_code}</div>
                          </div>
                          <button
                            type="button"
                            className="va-btn va-btn-sm va-btn-accent"
                            disabled={busy}
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => void handleReplaceStdCode({ std_code: aligned.std_code, insur_code: aligned.insur_code, item_name: it.item_name, category_code: it.category_code, source: "manual", score: "1.0000" })}
                          >
                            {busy ? "替换中..." : "替换为此码"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {rematchLoading ? (
                  <div style={{ fontSize: 12, color: "#64748B", textAlign: "center", padding: 10 }}>正在智能检索候选...</div>
                ) : rematchCands.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    {rematchCands.map((c, idx) => {
                      const aligned = getAlignedTargetCodes(c);
                      const isCurrent = aligned.std_code === curMap.std_code;
                      return (
                        <div key={`rc-${aligned.std_code}-${idx}`} style={{ background: "#FFFFFF", border: isCurrent ? "1px solid #10B981" : "1px solid #E2E8F0", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 600, display: "flex", alignItems: "center", gap: 5 }}>
                              <span>{c.item_name}</span>
                              <span style={{ fontSize: 10.5, color: "#0284C7" }}>{(Number(c.score || 0) * 100).toFixed(1)}%</span>
                              {isCurrent && <span className="pill pill-green" style={{ fontSize: 10, padding: "0 5px" }}>当前绑定</span>}
                            </div>
                            <div style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#64748B" }}>{aligned.std_code}</div>
                          </div>
                          {!isCurrent && (
                            <button
                              type="button"
                              className="va-btn va-btn-sm"
                              disabled={busy}
                              style={{ height: 24, fontSize: 11 }}
                              onClick={() => void handleReplaceStdCode({ std_code: aligned.std_code, insur_code: aligned.insur_code, item_name: c.item_name, category_code: c.category_code, source: c.source, score: c.score })}
                            >
                              {busy ? "替换中..." : "确认替换"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : null}
              </div>
            )}

            {/* Dual-track Bridges & Alt Codes */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 13, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <ArrowLeftRight size={13} color="#059669" />
                  双轨标准码桥与附加等价码
                </strong>
                <button type="button" className="va-btn va-btn-sm" style={{ height: 22, fontSize: 11 }} onClick={() => onOpenEdit(curMap)}>
                  维护附加码
                </button>
              </div>
              {(detail?.bridges?.length || 0) === 0 && (detail?.alt_std_codes?.length || 0) === 0 ? (
                <div style={{ fontSize: 12, color: "#64748B", background: "#F8FAFC", border: "1px dashed #CBD5E1", borderRadius: 8, padding: "8px 11px" }}>
                  暂未关联双轨桥接或附加等价码；如需兼容立项指南新旧码，可点击右上「维护附加码」或在「系统编码库 → 双轨标准码桥」配置。
                </div>
              ) : (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 9, padding: "8px 10px" }}>
                  {(detail?.bridges || []).map((b) => (
                    <span key={b.scope_code} className="pill pill-green" style={{ fontSize: 11, fontFamily: "ui-monospace, monospace" }} title={`全局双轨桥 · 对端关联 ${b.peer_rule_count} 条规则`}>
                      ↔ {b.peer_code} {b.peer_name ? `(${b.peer_name})` : ""} · 规则 {b.peer_rule_count}
                    </span>
                  ))}
                  {(detail?.alt_std_codes || []).map((ac) => (
                    <span key={ac} className="pill pill-blue" style={{ fontSize: 11, fontFamily: "ui-monospace, monospace" }}>
                      附加码 {ac}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Effective Rules */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: 13, color: "#0F172A" }}>
                  当前已生效规则（{detailLoading ? "加载中..." : `${effRules.length} 条`}）
                </strong>
                {effRules.length > 5 && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 22, fontSize: 11, gap: 3 }}
                    onClick={() => setRulesExpanded((v) => !v)}
                  >
                    {rulesExpanded ? (
                      <>
                        收起 <ChevronUp size={11} />
                      </>
                    ) : (
                      <>
                        展开全部 ({effRules.length}) <ChevronDown size={11} />
                      </>
                    )}
                  </button>
                )}
              </div>
              {effRules.length === 0 ? (
                <div style={{ fontSize: 12, color: "#64748B", background: "#F8FAFC", border: "1px dashed #CBD5E1", borderRadius: 8, padding: "10px 12px" }}>
                  {detailLoading ? "正在计算生效规则..." : "当前对码暂无直接/桥接/分类命中的已启用规则。"}
                </div>
              ) : (
                <div style={{ border: "1px solid #E2E8F0", borderRadius: 9, overflow: "hidden", background: "#FFFFFF" }}>
                  {(rulesExpanded ? effRules : effRules.slice(0, 5)).map((r, idx) => {
                    const sMeta = SEV_META[r.severity] || SEV_META.info;
                    const oMeta = ORIGIN_META[r.match_origin] || ORIGIN_META.direct_item;
                    return (
                      <div
                        key={r.rule_id}
                        style={{
                          padding: "7px 11px",
                          borderTop: idx > 0 ? "1px solid #F1F5F9" : "none",
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          flexWrap: "wrap",
                        }}
                      >
                        <span className={`pill ${sMeta.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>{sMeta.label}</span>
                        <span className={`pill ${oMeta.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }} title={`命中码：${r.matched_code}`}>
                          {oMeta.label}
                        </span>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#2563EB", fontWeight: 600 }}>
                          [{r.rule_code}]
                        </span>
                        <span style={{ color: "#1E293B", flex: 1, minWidth: 120 }}>{r.rule_name}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Item Groups & Excluded Materials */}
            {((detail?.item_groups?.length || 0) > 0 || (detail?.excluded_materials?.length || 0) > 0) && (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <strong style={{ fontSize: 13, color: "#0F172A" }}>控费业务分组与除外耗材</strong>
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 9, padding: "8px 10px", display: "flex", gap: 5, flexWrap: "wrap" }}>
                  {(detail?.item_groups || []).map((ig) => (
                    <span key={`${ig.group_type}-${ig.group_key}`} className="pill pill-purple" style={{ fontSize: 11 }}>
                      {ig.group_type_label}: {ig.group_name}
                    </span>
                  ))}
                  {(detail?.excluded_materials || []).map((em) => (
                    <span key={em.material_code} className="pill pill-amber" style={{ fontSize: 11 }}>
                      除外耗材 {em.material_code} {em.material_name || ""}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
