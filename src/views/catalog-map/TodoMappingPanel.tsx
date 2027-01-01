import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Edit3,
  ListChecks,
  Search,
  ShieldCheck,
  SkipForward,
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
  CategoryRulesRes,
  ExcludeMaterialRow,
  exportMappingsCsv,
  formatInsurClassBadge,
  getAlignedTargetCodes,
  getCatalogBadgeMeta,
  ItemGroupBadge,
  MappingFacets,
  SmartCandidate,
  SmartMapRes,
  StdCatalogItem,
  TodoBucketCounts,
} from "./catalogTypes";

type TodoBucket = "all" | "high" | "candidate" | "unmatched";

interface TodoMappingPanelProps {
  selectedDsCode: string;
  catType: "" | CanonicalCatalogType;
  refreshTick: number;
  catalogTypes: CatalogTargetTypeItem[];
  aiSlotEnabled: boolean;
  bucketSignal?: { bucket: TodoBucket; seq: number } | null;
  modalOpen: boolean;
  onOpenEdit: (item: CatalogMappingItem) => void;
  onFacetsUpdate: (facets: MappingFacets) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

interface UnifiedTodoCandidate {
  std_code: string;
  insur_code: string;
  catalog_type: string;
  item_name: string;
  spec: string | null;
  category_code?: string | null;
  category_name?: string | null;
  effective_rule_count?: number;
  matched_rule_count?: number;
  matched_rules_preview?: Array<{
    rule_id: number;
    rule_code: string;
    rule_name: string;
    severity: string;
  }>;
  bridged_std_codes?: string[];
  item_group_count?: number;
  match_reasons?: string[];
  score: string;
  source: string;
  source_org_name?: string;
}

const BUCKET_PILLS: Array<{ value: TodoBucket; label: string }> = [
  { value: "all", label: "全部" },
  { value: "high", label: "高置信 ≥95%" },
  { value: "candidate", label: "有预匹配" },
  { value: "unmatched", label: "纯未对码" },
];

const SEV_META: Record<string, { label: string; cls: string }> = {
  block: { label: "硬阻断", cls: "pill-red" },
  self_pay: { label: "转自费", cls: "pill-purple" },
  warn: { label: "警示", cls: "pill-amber" },
  info: { label: "提示", cls: "pill-blue" },
};

function mergeTodoCandidates(
  res: SmartMapRes | null,
  quickHits: StdCatalogItem[]
): UnifiedTodoCandidate[] {
  const seen = new Map<string, UnifiedTodoCandidate>();
  const push = (c: SmartCandidate) => {
    const aligned = getAlignedTargetCodes(c);
    const key = `${aligned.std_code}::${aligned.insur_code}::${c.item_name}`;
    const prev = seen.get(key);
    if (prev) {
      if (Number(c.score) > Number(prev.score)) {
        prev.score = c.score;
        prev.source = c.source;
      }
      return;
    }
    seen.set(key, {
      std_code: aligned.std_code,
      insur_code: aligned.insur_code,
      catalog_type: c.catalog_type || "",
      item_name: c.item_name,
      spec: c.spec,
      category_code: c.category_code,
      category_name: c.category_name,
      effective_rule_count: c.effective_rule_count,
      matched_rule_count: c.matched_rule_count,
      matched_rules_preview: c.matched_rules_preview,
      bridged_std_codes: c.bridged_std_codes,
      item_group_count: c.item_group_count,
      match_reasons: c.match_reasons,
      score: c.score,
      source: c.source,
      source_org_name: (c as SmartCandidate & { source_org_name?: string }).source_org_name,
    });
  };
  for (const c of res?.ai_candidates || []) push(c);
  for (const c of res?.pg_trgm_candidates || []) push(c);
  for (const m of quickHits) {
    const aligned = getAlignedTargetCodes(m);
    const key = `${aligned.std_code}::${aligned.insur_code}::${m.item_name}`;
    if (!seen.has(key)) {
      seen.set(key, {
        std_code: aligned.std_code,
        insur_code: aligned.insur_code,
        catalog_type: m.catalog_type,
        item_name: m.item_name,
        spec: m.spec,
        category_code: m.category_code,
        category_name: m.category_name,
        effective_rule_count: m.effective_rule_count,
        score: "1.0000",
        source: "manual_search",
      });
    }
  }
  return Array.from(seen.values());
}

export const TodoMappingPanel: React.FC<TodoMappingPanelProps> = ({
  selectedDsCode,
  catType,
  refreshTick,
  catalogTypes,
  aiSlotEnabled,
  bucketSignal,
  modalOpen,
  onOpenEdit,
  onFacetsUpdate,
  onMessage,
  onError,
  onChanged,
}) => {
  const [todoBucket, setTodoBucket] = useState<TodoBucket>("all");
  const [kwDraft, setKwDraft] = useState("");
  const [appliedKw, setAppliedKw] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [queue, setQueue] = useState<CatalogMappingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [buckets, setBuckets] = useState<TodoBucketCounts>({
    all: 0,
    high: 0,
    candidate: 0,
    unmatched: 0,
  });
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);
  const [checkedIds, setCheckedIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmingKey, setConfirmingKey] = useState("");
  const actionLockRef = useRef(false);

  // Right-pane smart candidates + manual search + advanced drawer
  const [smartRes, setSmartRes] = useState<SmartMapRes | null>(null);
  const [smartLoading, setSmartLoading] = useState(false);
  const [selectedCandIdx, setSelectedCandIdx] = useState(0);
  const [quickQueryDraft, setQuickQueryDraft] = useState("");
  const [appliedQuickQuery, setAppliedQuickQuery] = useState("");
  const [quickSearchNonce, setQuickSearchNonce] = useState(0);
  const [quickHits, setQuickHits] = useState<StdCatalogItem[]>([]);
  const [advOpen, setAdvOpen] = useState(false);
  const [activeCatRules, setActiveCatRules] = useState<CategoryRulesRes | null>(null);
  const [boundMaterials, setBoundMaterials] = useState<ExcludeMaterialRow[]>([]);
  const [itemGroups, setItemGroups] = useState<ItemGroupBadge[]>([]);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filterKeyRef = useRef(`${selectedDsCode}|${catType}`);
  const lastFacetsRef = useRef<MappingFacets | null>(null);

  useEffect(() => {
    if (bucketSignal) {
      setTodoBucket(bucketSignal.bucket);
      setPage(1);
      setActiveIdx(0);
    }
  }, [bucketSignal]);

  useEffect(() => {
    setPage(1);
    setActiveIdx(0);
  }, [selectedDsCode, catType]);

  // Fetch top-level facets only when datasource, catalog type, or refreshTick changes
  useEffect(() => {
    let cancelled = false;
    const qsFacet = new URLSearchParams({
      limit: "1",
      offset: "0",
      include_rule_counts: "false",
    });
    if (selectedDsCode) qsFacet.set("source_ds_code", selectedDsCode);
    if (catType) qsFacet.set("catalog_type", catType);
    void apiFetch<{ facets?: MappingFacets }>(`/api/v1/catalog/mappings?${qsFacet.toString()}`)
      .then((mapRes) => {
        if (cancelled || !mapRes.facets) return;
        lastFacetsRef.current = mapRes.facets;
        onFacetsUpdate(mapRes.facets);
      })
      .catch(() => {
        // ignore background facet refresh errors
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDsCode, catType, refreshTick, onFacetsUpdate]);

  const loadList = useCallback(async () => {
    const curFilterKey = `${selectedDsCode}|${catType}`;
    if (filterKeyRef.current !== curFilterKey) {
      filterKeyRef.current = curFilterKey;
      if (page !== 1) return;
    }
    setLoading(true);
    try {
      const qsUnm = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
      });
      if (selectedDsCode) qsUnm.set("source_ds_code", selectedDsCode);
      if (catType) qsUnm.set("catalog_type", catType);
      if (todoBucket !== "all") qsUnm.set("todo_bucket", todoBucket);
      if (appliedKw.trim()) qsUnm.set("keyword", appliedKw.trim());

      const unmRes = await apiFetch<{
        total: number;
        high_confidence_count: number;
        bucket_counts?: TodoBucketCounts;
        items: CatalogMappingItem[];
      }>(`/api/v1/catalog/unmapped?${qsUnm.toString()}`);

      setQueue(unmRes.items || []);
      setTotal(unmRes.total || 0);
      if (unmRes.bucket_counts) {
        setBuckets(unmRes.bucket_counts);
      } else {
        setBuckets({
          all: unmRes.total || 0,
          high: unmRes.high_confidence_count || 0,
          candidate: 0,
          unmatched: 0,
        });
      }
      if (!appliedKw.trim() && lastFacetsRef.current) {
        const effAll = unmRes.bucket_counts?.all ?? unmRes.total ?? 0;
        const effHigh = unmRes.bucket_counts?.high ?? unmRes.high_confidence_count ?? 0;
        onFacetsUpdate({
          ...lastFacetsRef.current,
          todo_count: Math.max(lastFacetsRef.current.todo_count, effAll),
          high_confidence_count: Math.max(lastFacetsRef.current.high_confidence_count, effHigh),
        });
      }
      setCheckedIds([]);
      setActiveIdx((i) => Math.min(i, Math.max(0, (unmRes.items?.length || 1) - 1)));
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载待对码队列失败");
    } finally {
      setLoading(false);
    }
  }, [selectedDsCode, catType, todoBucket, appliedKw, page, pageSize, onFacetsUpdate, onError]);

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

  const applyQuickSearch = () => {
    const next = quickQueryDraft.trim();
    setAppliedQuickQuery(next);
    if (!next) {
      setQuickHits([]);
      return;
    }
    setQuickSearchNonce((n) => n + 1);
  };

  const clearQuickSearch = () => {
    setQuickQueryDraft("");
    setAppliedQuickQuery("");
    setQuickHits([]);
  };

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  const activeItem = queue[activeIdx] || null;
  const activeKey = activeItem
    ? `${activeItem.source_ds_code}-${activeItem.catalog_type}-${activeItem.his_item_code}`
    : "";

  // Auto-load smart-map candidates for active item
  useEffect(() => {
    setSelectedCandIdx(0);
    setQuickQueryDraft("");
    setAppliedQuickQuery("");
    setQuickHits([]);
    setAdvOpen(false);
    if (!activeItem) {
      setSmartRes(null);
      return;
    }
    let cancelled = false;
    setSmartLoading(true);
    void apiFetch<SmartMapRes>("/api/v1/catalog/smart-map", {
      method: "POST",
      body: JSON.stringify({
        his_item_name: activeItem.his_item_name,
        his_spec: activeItem.his_spec,
        catalog_type: activeItem.canonical_catalog_type || activeItem.catalog_type,
        top_k: 6,
      }),
    })
      .then((res) => {
        if (!cancelled) setSmartRes(res);
      })
      .catch(() => {
        if (!cancelled) setSmartRes(null);
      })
      .finally(() => {
        if (!cancelled) setSmartLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Manual search in standard catalog (triggered only by Enter or 查询 button)
  useEffect(() => {
    const q = appliedQuickQuery.trim();
    if (!q || !activeItem) {
      setQuickHits([]);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({ keyword: q, limit: "6" });
    qs.set("catalog_type", activeItem.canonical_catalog_type || activeItem.catalog_type);
    void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setQuickHits(res.items || []);
      })
      .catch(() => {
        if (!cancelled) setQuickHits([]);
      });
    return () => {
      cancelled = true;
    };
  }, [appliedQuickQuery, quickSearchNonce, activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = useMemo(() => mergeTodoCandidates(smartRes, quickHits), [smartRes, quickHits]);
  const chosenCand = candidates[selectedCandIdx] || candidates[0] || null;

  // Load advanced drawer data only when expanded
  useEffect(() => {
    if (!advOpen || !activeItem) return;
    const catCode = chosenCand?.category_code || activeItem.std_category_code || "";
    if (catCode) {
      const qs = new URLSearchParams({
        category_code: catCode,
        catalog_type: activeItem.canonical_catalog_type || activeItem.catalog_type,
        include_inherited: "true",
      });
      void apiFetch<CategoryRulesRes>(`/api/v1/catalog/category-rules?${qs.toString()}`)
        .then(setActiveCatRules)
        .catch(() => setActiveCatRules(null));
    } else {
      setActiveCatRules(null);
    }

    if ((activeItem.canonical_catalog_type || activeItem.catalog_type) === "charge") {
      void apiFetch<ExcludeMaterialRow[]>(
        `/api/v1/catalog/exclude-materials?charge_code=${encodeURIComponent(activeItem.his_item_code)}`
      )
        .then((r) => setBoundMaterials(Array.isArray(r) ? r : []))
        .catch(() => setBoundMaterials([]));
    } else {
      setBoundMaterials([]);
    }

    const sysProbe = chosenCand?.std_code || activeItem.std_code || "";
    if (sysProbe) {
      void apiFetch<{ items: ItemGroupBadge[] }>(
        `/api/v1/catalog/item-groups/by-item?item_code=${encodeURIComponent(sysProbe)}`
      )
        .then((r) => setItemGroups(r.items || []))
        .catch(() => setItemGroups([]));
    } else {
      setItemGroups([]);
    }
  }, [advOpen, activeKey, chosenCand?.category_code, chosenCand?.std_code]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirmActive = useCallback(
    async (
      cand: {
        std_code: string;
        insur_code?: string | null;
        item_name: string;
        category_code?: string | null;
        source?: string;
        score?: string;
      },
      triggerKey = "confirm"
    ) => {
      if (!activeItem || !cand.std_code || actionLockRef.current) return;
      actionLockRef.current = true;
      setBusy(true);
      setConfirmingKey(triggerKey);
      const confirmedItemKey = `${activeItem.source_ds_code}-${activeItem.catalog_type}-${activeItem.his_item_code}`;
      try {
        await apiFetch("/api/v1/catalog/mappings/confirm", {
          method: "POST",
          body: JSON.stringify({
            source_ds_code: activeItem.source_ds_code || selectedDsCode || "DEFAULT",
            catalog_type: activeItem.canonical_catalog_type || activeItem.catalog_type,
            his_item_code: activeItem.his_item_code,
            his_item_name: activeItem.his_item_name,
            his_spec: activeItem.his_spec,
            std_code: cand.std_code,
            insur_code: cand.insur_code || null,
            std_name: cand.item_name,
            std_category_code: cand.category_code || activeItem.std_category_code || null,
            match_source: cand.source || "manual",
            confidence: cand.score || "1.0000",
          }),
        });
        // Optimistically remove confirmed row so rapid Enter/clicks before reload cannot resubmit it
        setQueue((prev) => {
          const next = prev.filter(
            (r) => `${r.source_ds_code}-${r.catalog_type}-${r.his_item_code}` !== confirmedItemKey
          );
          setActiveIdx((idx) => Math.min(idx, Math.max(0, next.length - 1)));
          return next;
        });
        onMessage(
          `已贯通三码：${activeItem.his_item_code} → ${cand.std_code}` +
            (cand.insur_code ? `（自动带出国码 ${cand.insur_code}）` : "")
        );
        onChanged();
      } catch (e) {
        onError(e instanceof Error ? e.message : "确认对码失败");
      } finally {
        actionLockRef.current = false;
        setBusy(false);
        setConfirmingKey("");
      }
    },
    [activeItem, selectedDsCode, onMessage, onError, onChanged]
  );

  const handleBatchConfirmChecked = async () => {
    if (checkedIds.length === 0 || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    setConfirmingKey("batch");
    const idsSet = new Set(checkedIds);
    try {
      const res = await apiFetch<{ confirmed_count: number }>("/api/v1/catalog/mappings/batch-confirm", {
        method: "POST",
        body: JSON.stringify({
          mapping_ids: checkedIds,
          min_confidence: "0.0000",
        }),
      });
      setQueue((prev) => prev.filter((r) => r.id === null || !idsSet.has(r.id)));
      setCheckedIds([]);
      onMessage(`已批量确认选中的 ${res.confirmed_count} 条预匹配记录`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "批量确认失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
      setConfirmingKey("");
    }
  };

  const handleDeleteActive = async () => {
    if (!activeItem?.id || actionLockRef.current) return;
    if (!window.confirm(`确定删除待对码记录「${activeItem.his_item_name} (${activeItem.his_item_code})」吗？`)) {
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    setConfirmingKey("delete");
    try {
      await apiFetch(`/api/v1/catalog/mappings/${activeItem.id}`, { method: "DELETE" });
      onMessage(`已删除对接系统编码 ${activeItem.his_item_code}`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
      setConfirmingKey("");
    }
  };

  // Accurate keyboard shortcuts scoped exclusively to TodoMappingPanel
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (modalOpen) return;
      const tag = ((e.target as HTMLElement | null)?.tagName || "").toLowerCase();
      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (tag === "input" || tag === "select" || tag === "textarea") return;
      if (e.key === "ArrowDown" && queue.length > 0) {
        e.preventDefault();
        setActiveIdx((i) => (i + 1) % queue.length);
      } else if (e.key === "ArrowUp" && queue.length > 0) {
        e.preventDefault();
        setActiveIdx((i) => (i - 1 + queue.length) % queue.length);
      } else if (["1", "2", "3", "4", "5", "6"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (candidates[idx]) setSelectedCandIdx(idx);
      } else if ((e.key === "s" || e.key === "S") && queue.length > 1) {
        setActiveIdx((i) => (i + 1) % queue.length);
      } else if (e.key === "Enter" && chosenCand && !busy && !actionLockRef.current) {
        e.preventDefault();
        const activeCandIdx = candidates[selectedCandIdx] ? selectedCandIdx : 0;
        void confirmActive(chosenCand, `cand:${activeCandIdx}`);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalOpen, queue.length, candidates, chosenCand, busy, confirmActive]);

  const checkableIds = queue
    .filter((r) => r.id !== null && Boolean(r.std_code) && r.match_source !== "unmapped_charge")
    .map((r) => r.id as number);
  const allChecked = checkableIds.length > 0 && checkableIds.every((id) => checkedIds.includes(id));

  const toggleAll = () => {
    setCheckedIds(allChecked ? [] : checkableIds);
  };

  const toggleOne = (id: number) => {
    setCheckedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const insurBadge = activeItem ? formatInsurClassBadge(activeItem.category_attrs) : null;
  const effectiveSysCode = chosenCand?.std_code || activeItem?.std_code || "";
  const effectiveNatCode = chosenCand?.insur_code || activeItem?.insur_code || "";
  const effectiveSysName = chosenCand?.item_name || activeItem?.std_name || "";
  const hasPrematch = Boolean(activeItem?.std_code && activeItem.match_source !== "unmapped_charge");
  const rulePreview = chosenCand?.matched_rules_preview || [];

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1.06fr 1.14fr",
        gap: 14,
        alignItems: "stretch",
        flex: 1,
        height: "calc(100vh - 232px)",
        minHeight: 460,
        maxHeight: "calc(100vh - 210px)",
        overflow: "hidden",
      }}
    >
      {/* LEFT: Priority-Bucketed Todo Queue */}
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
            <ListChecks size={15} color="#D97706" />
            <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
              待对码院内 HIS 项目 ({total.toLocaleString("zh-CN")})
            </strong>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {checkedIds.length > 0 && (
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-accent"
                disabled={busy}
                onClick={() => void handleBatchConfirmChecked()}
              >
                <CheckCircle2 size={12} /> {confirmingKey === "batch" ? "批量确认中..." : `批量确认选中 (${checkedIds.length})`}
              </button>
            )}
            <button
              type="button"
              className="va-btn va-btn-sm"
              disabled={queue.length === 0}
              onClick={() => exportMappingsCsv(queue)}
            >
              <Download size={12} /> 导出当前页
            </button>
          </div>
        </div>

        {/* Sub-filter bar: Bucket pills + keyword */}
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
          <div className="va-seg">
            {BUCKET_PILLS.map((bp) => {
              const cnt = buckets[bp.value];
              return (
                <button
                  key={bp.value}
                  type="button"
                  className={`va-seg-btn ${todoBucket === bp.value ? "active-white" : ""}`}
                  style={{ height: 24, fontSize: 11.5, padding: "0 8px" }}
                  onClick={() => {
                    setTodoBucket(bp.value);
                    setPage(1);
                    setActiveIdx(0);
                  }}
                >
                  {bp.label} ({cnt})
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ position: "relative" }}>
              <Search
                size={12}
                color="#94A3B8"
                style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                ref={searchInputRef}
                className="input"
                style={{ width: 185, fontSize: 12, padding: "4px 9px 4px 25px", borderRadius: 8, background: "#FFFFFF" }}
                value={kwDraft}
                onChange={(e) => setKwDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    applySearch();
                  }
                }}
                placeholder="院内名称 / 编码 (/)，回车查询"
              />
            </div>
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

        {/* Queue table */}
        <div style={{ overflowX: "auto", flex: 1, minHeight: 0, overflowY: "auto" }}>
          <table className="va-table">
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input
                    type="checkbox"
                    checked={allChecked}
                    disabled={checkableIds.length === 0}
                    onChange={toggleAll}
                    title="全选本页有预匹配项"
                    style={{ accentColor: "#0891B2" }}
                  />
                </th>
                <th style={{ width: 58 }}>大类</th>
                <th>院内 HIS 项目</th>
                <th style={{ width: 155, textAlign: "right" }}>预匹配 / 置信度</th>
              </tr>
            </thead>
            <tbody>
              {loading && queue.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    正在加载待对码队列...
                  </td>
                </tr>
              ) : queue.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 36, textAlign: "center", color: "#059669", fontSize: 12.5, fontWeight: 600 }}>
                    当前分桶下暂无待对码项目 ✓
                  </td>
                </tr>
              ) : (
                queue.map((item, idx) => {
                  const active = idx === activeIdx;
                  const pct = Math.round(Number(item.confidence || 0) * 100);
                  const canCheck = item.id !== null && Boolean(item.std_code) && item.match_source !== "unmapped_charge";
                  const isChecked = canCheck && checkedIds.includes(item.id as number);
                  const catBadge = getCatalogBadgeMeta(item.canonical_catalog_type, catalogTypes);
                  return (
                    <tr
                      key={`${item.source_ds_code}-${item.catalog_type}-${item.his_item_code}`}
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        cursor: "pointer",
                        background: active ? "#FFFBEB" : undefined,
                      }}
                    >
                      <td onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={!canCheck}
                          onChange={() => canCheck && toggleOne(item.id as number)}
                          title={canCheck ? "勾选以批量确认" : "无预匹配标准码，请先在右侧选定"}
                          style={{ accentColor: "#0891B2" }}
                        />
                      </td>
                      <td>
                        <span className={`pill ${catBadge.cls}`} style={{ fontSize: 10, padding: "1px 5px" }}>
                          {catBadge.label}
                        </span>
                      </td>
                      <td style={{ maxWidth: 230 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <span
                            style={{
                              fontWeight: active ? 700 : 500,
                              color: "#0F172A",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                            title={item.his_item_name}
                          >
                            {item.his_item_name}
                          </span>
                          {item.match_source === "unmapped_charge" && (
                            <span className="pill pill-red" style={{ fontSize: 9.5, padding: "0 4px", flexShrink: 0 }}>
                              真实收费
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace", marginTop: 1 }}>
                          {item.his_item_code}
                          {item.his_spec ? ` · ${item.his_spec}` : ""}
                        </div>
                      </td>
                      <td style={{ textAlign: "right", maxWidth: 165 }}>
                        {item.std_code && item.match_source !== "unmapped_charge" ? (
                          <>
                            <span
                              className={`va-pill ${pct >= 95 ? "va-pill-emerald" : "va-pill-cyan"} tabular`}
                              style={{ fontSize: 10.5, padding: "1px 6px" }}
                            >
                              预匹配 {pct}%
                            </span>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: "#475569",
                                marginTop: 2,
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap",
                              }}
                              title={item.std_name || item.std_code}
                            >
                              {item.std_name || item.std_code}
                            </div>
                          </>
                        ) : (
                          <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            待匹配
                          </span>
                        )}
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

      {/* RIGHT: Smart Mapping Decision Workbench */}
      <div
        className="va-card"
        style={{
          padding: 15,
          display: "flex",
          flexDirection: "column",
          gap: 11,
          minWidth: 0,
          height: "100%",
          minHeight: 0,
          overflowY: "auto",
        }}
      >
        {!activeItem ? (
          <>
            <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 48, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
              从左侧选择一条待对码院内 HIS 项目，即可查看智能推荐候选与规则影响预演
            </div>
            <div className="va-kbd-bar" style={{ marginTop: "auto" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">↑ ↓</span> 切换项目
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">1-6</span> 选候选
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">Enter</span> 确认
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">S</span> 跳过
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">/</span> 搜索
                </span>
              </div>
              <span style={{ color: "#22D3EE", fontWeight: 700, fontSize: 11.5 }}>键盘高速作业模式</span>
            </div>
          </>
        ) : (
          <>
            {/* Active HIS Item Card */}
            <div
              style={{
                background: "#FFFBEB",
                border: "1px solid #FDE68A",
                borderRadius: 10,
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 7,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className={`pill ${getCatalogBadgeMeta(activeItem.canonical_catalog_type, catalogTypes).cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                      {getCatalogBadgeMeta(activeItem.canonical_catalog_type, catalogTypes).label}
                    </span>
                    <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#78350F", fontWeight: 600 }}>
                      HIS {activeItem.his_item_code}
                    </span>
                    <span style={{ fontSize: 11, color: "#92400E" }}>
                      数据源 {activeItem.source_ds_code || "DEFAULT"}
                    </span>
                    {insurBadge && (
                      <span className={`pill ${insurBadge.cls}`} style={{ fontSize: 10, padding: "0 5px" }}>
                        {insurBadge.label}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>
                    {activeItem.his_item_name}
                    {activeItem.his_spec && (
                      <span style={{ fontSize: 12, fontWeight: 500, color: "#64748B", marginLeft: 6 }}>
                        {activeItem.his_spec}
                      </span>
                    )}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                  <button type="button" className="va-btn va-btn-sm" style={{ height: 24, fontSize: 11 }} onClick={() => onOpenEdit(activeItem)}>
                    <Edit3 size={11} /> 编辑
                  </button>
                  {queue.length > 1 && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      style={{ height: 24, fontSize: 11 }}
                      onClick={() => setActiveIdx((i) => (i + 1) % queue.length)}
                    >
                      <SkipForward size={11} /> 跳过
                    </button>
                  )}
                  {activeItem.id && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      disabled={busy}
                      style={{ height: 24, padding: "0 7px", color: "#DC2626" }}
                      onClick={() => void handleDeleteActive()}
                    >
                      <Trash2 size={11} />
                    </button>
                  )}
                </div>
              </div>

              {hasPrematch && (
                <div
                  style={{
                    background: "#FFFFFF",
                    border: "1px dashed #F59E0B",
                    borderRadius: 7,
                    padding: "6px 10px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ fontSize: 11.5, color: "#78350F" }}>
                    <strong>已有预匹配 ({Math.round(Number(activeItem.confidence || 0) * 100)}%)：</strong>
                    <span style={{ fontFamily: "ui-monospace, monospace" }}>{activeItem.std_code}</span>{" "}
                    {activeItem.std_name || ""}
                  </div>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    disabled={busy}
                    style={{ height: 23, fontSize: 11, background: "#059669", borderColor: "#059669", color: "#FFFFFF", fontWeight: 600 }}
                    onClick={() =>
                      void confirmActive(
                        {
                          std_code: activeItem.std_code || "",
                          insur_code: activeItem.insur_code,
                          item_name: activeItem.std_name || activeItem.his_item_name,
                          category_code: activeItem.std_category_code,
                          source: activeItem.match_source || "auto_prematch",
                          score: activeItem.confidence || "0.9500",
                        },
                        "prematch"
                      )
                    }
                  >
                    {confirmingKey === "prematch" ? "采纳中..." : "直接采纳"}
                  </button>
                </div>
              )}
            </div>

            {/* Smart Recommendations Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <strong style={{ fontSize: 13.5, color: "#0F172A" }}>智能推荐候选 · 国家标准目录</strong>
                {typeof smartRes?.latency_ms === "number" && (
                  <span style={{ fontSize: 11, color: "#94A3B8" }}>{smartRes.latency_ms}ms</span>
                )}
              </div>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 9px",
                  borderRadius: 999,
                  border: aiSlotEnabled ? "1px dashed #D97706" : "1px solid #CBD5E1",
                  background: aiSlotEnabled ? "#FFFBEB" : "#F8FAFC",
                  color: aiSlotEnabled ? "#B45309" : "#64748B",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {aiSlotEnabled && <Sparkles size={11} />}
                {aiSlotEnabled ? "已叠加 AI 语义精排" : "PG 规则召回"}
              </span>
            </div>

            {/* Manual Standard Lookup */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input
                className="input"
                style={{ flex: 1, fontSize: 12, padding: "6px 10px", borderRadius: 8 }}
                value={quickQueryDraft}
                onChange={(e) => setQuickQueryDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    applyQuickSearch();
                  }
                }}
                placeholder="找不到？直接输入国家码、系统码或标准名称，回车查询"
              />
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                onClick={applyQuickSearch}
              >
                <Search size={12} /> 查询
              </button>
              {(quickQueryDraft || appliedQuickQuery) && (
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ height: 30, padding: "0 7px" }}
                  title="清空查询条件"
                  onClick={clearQuickSearch}
                >
                  <X size={12} />
                </button>
              )}
            </div>

            {/* Candidate Cards */}
            {smartLoading && candidates.length === 0 ? (
              <div style={{ padding: 20, border: "1px dashed #CBD5E1", borderRadius: 10, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>
                正在检索国家标准目录推荐候选...
              </div>
            ) : candidates.length === 0 ? (
              <div style={{ padding: 20, border: "1px dashed #CBD5E1", borderRadius: 10, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>
                暂无自动推荐候选，请在上方搜索框手动检索标准目录或点击「编辑」手动绑定
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {candidates.slice(0, 6).map((c, idx) => {
                  const chosen = idx === selectedCandIdx || (!candidates[selectedCandIdx] && idx === 0);
                  const pct = (Number(c.score || 0) * 100).toFixed(1);
                  const isAi = c.source?.toLowerCase().includes("ai") || c.source?.toLowerCase().includes("rerank");
                  const ruleCnt = c.matched_rule_count ?? c.effective_rule_count ?? 0;
                  const bridgeCnt = c.bridged_std_codes?.length || 0;
                  return (
                    <div
                      key={`${c.std_code}-${c.insur_code}-${idx}`}
                      onClick={() => setSelectedCandIdx(idx)}
                      style={{
                        border: chosen ? "1.5px solid #0891B2" : "1px solid #E6EAF2",
                        background: chosen ? "#F8FEFF" : "#FFFFFF",
                        borderRadius: 10,
                        padding: "10px 12px",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 5,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748B", background: "#F1F5F9", borderRadius: 4, padding: "1px 5px" }}>
                            {idx + 1}
                          </span>
                          <span
                            className={`va-pill ${
                              c.source === "consortium_golden"
                                ? "va-pill-emerald"
                                : isAi
                                  ? "va-pill-amber"
                                  : c.source === "manual_search"
                                    ? "va-pill-indigo"
                                    : "va-pill-sky"
                            }`}
                            style={{ fontSize: 10.5, padding: "1px 7px" }}
                          >
                            {c.source === "consortium_golden"
                              ? `医共体已确认${c.source_org_name ? `(${c.source_org_name})` : ""}`
                              : isAi
                                ? "✦ AI 语义精排"
                                : c.source === "manual_search"
                                  ? "手动检索"
                                  : "PG 模糊召回"}{" "}
                            {pct}%{idx === 0 ? " · Top-1" : ""}
                          </span>
                          <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#64748B" }}>
                            {c.std_code || "-"}{c.insur_code ? ` · 医保 ${c.insur_code}` : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={`va-btn va-btn-sm ${chosen ? "va-btn-accent" : ""}`}
                          disabled={busy}
                          style={{ height: 25, fontSize: 11.5 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (actionLockRef.current || busy) return;
                            setSelectedCandIdx(idx);
                            void confirmActive(c, `cand:${idx}`);
                          }}
                        >
                          {confirmingKey === `cand:${idx}`
                            ? "确认中..."
                            : chosen
                              ? "Enter 确认对码"
                              : "一键确认"}
                        </button>
                      </div>

                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>
                        {c.item_name}{" "}
                        {c.spec && (
                          <span style={{ fontSize: 12, fontWeight: 500, color: "#64748B" }}>{c.spec}</span>
                        )}
                      </div>

                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {(c.match_reasons || []).map((r) => (
                          <span
                            key={r}
                            className={`va-pill ${r.includes("差异") ? "va-pill-slate" : "va-pill-emerald"}`}
                            style={{ fontSize: 10.5, padding: "1px 6px" }}
                          >
                            {r.includes("差异") ? r : `✓ ${r}`}
                          </span>
                        ))}
                        {ruleCnt > 0 && (
                          <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            命中 {ruleCnt} 条规则
                          </span>
                        )}
                        {bridgeCnt > 0 && (
                          <span
                            className="pill pill-green"
                            style={{ fontSize: 10.5, padding: "1px 6px", gap: 2 }}
                            title={`含双轨桥接码：${(c.bridged_std_codes || []).join(", ")}`}
                          >
                            <ArrowLeftRight size={10} /> 双轨 +{bridgeCnt}
                          </span>
                        )}
                        {typeof c.item_group_count === "number" && c.item_group_count > 0 && (
                          <span className="pill pill-purple" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            分组 {c.item_group_count}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Tri-code chain + rule preview for chosen candidate */}
            {chosenCand && (
              <div
                style={{
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  borderRadius: 9,
                  padding: "9px 11px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                  <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A" }}>
                    {activeItem.his_item_code}
                  </span>
                  <ArrowRight size={12} color="#0891B2" />
                  <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0E7490" }}>
                    {effectiveSysCode || "待选"}
                  </span>
                  <ArrowRight size={12} color="#0891B2" />
                  <span style={{ fontFamily: "ui-monospace, monospace", color: "#475569" }}>
                    {effectiveNatCode || "无国码"}
                  </span>
                </div>
                {rulePreview.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                    <span style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>确认后即将生效规则预演：</span>
                    {rulePreview.map((rr) => {
                      const sm = SEV_META[rr.severity] || SEV_META.info;
                      return (
                        <div key={rr.rule_id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5 }}>
                          <span className={`pill ${sm.cls}`} style={{ fontSize: 10, padding: "0 5px" }}>{sm.label}</span>
                          <code style={{ fontSize: 10.5, color: "#2563EB" }}>[{rr.rule_code}]</code>
                          <span style={{ color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {rr.rule_name}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Collapsed Advanced Attributes */}
            <div className="tricode-adv-box">
              <button type="button" className="tricode-adv-head" onClick={() => setAdvOpen((v) => !v)}>
                <span>高级属性（{effectiveSysName || "待选"} · 分类规则 / 除外耗材 / 分组）</span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {advOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  {advOpen ? "收起" : "按需展开"}
                </span>
              </button>
              {advOpen && (
                <div className="tricode-adv-body">
                  {activeCatRules && activeCatRules.all_rules.length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {activeCatRules.all_rules.slice(0, 6).map((r) => (
                        <span key={`${r.binding_id}-${r.rule_id}`} className={`pill ${r.is_inherited ? "pill-gray" : "pill-blue"}`} style={{ fontSize: 11 }}>
                          <ShieldCheck size={11} /> {r.rule_name}
                        </span>
                      ))}
                    </div>
                  )}
                  {boundMaterials.length > 0 && (
                    <div style={{ fontSize: 12 }}>
                      <span style={{ color: "#64748B" }}>除外耗材：</span>
                      {boundMaterials.map((bm) => (
                        <span key={bm.material_code} className="pill pill-amber" style={{ marginLeft: 5, fontSize: 11 }}>
                          {bm.material_code} {bm.material_name}
                        </span>
                      ))}
                    </div>
                  )}
                  {itemGroups.length > 0 && (
                    <div style={{ fontSize: 12, display: "flex", gap: 6, flexWrap: "wrap" }}>
                      {itemGroups.map((ig) => (
                        <span key={`${ig.group_type}-${ig.group_key}`} className="pill pill-purple" style={{ fontSize: 11 }}>
                          {ig.group_type_label}: {ig.group_name}
                        </span>
                      ))}
                    </div>
                  )}
                  {(!activeCatRules || activeCatRules.all_rules.length === 0) &&
                    boundMaterials.length === 0 &&
                    itemGroups.length === 0 && (
                      <div style={{ fontSize: 11.5, color: "#64748B" }}>暂无额外的分类规则、除外耗材或业务分组信息。</div>
                    )}
                </div>
              )}
            </div>

            {/* Accurate Dark Keyboard Speed Bar */}
            <div className="va-kbd-bar" style={{ marginTop: "auto" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">↑ ↓</span> 切换项目
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">1-6</span> 选候选
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">Enter</span> 确认
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">S</span> 跳过
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span className="va-kbd-dark">/</span> 搜索
                </span>
              </div>
              <span style={{ color: "#22D3EE", fontWeight: 700, fontSize: 11.5 }}>键盘高速作业模式</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
