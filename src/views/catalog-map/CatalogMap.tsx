import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Edit3,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
import { PaginationBar } from "../../components/PaginationBar";
import { CatalogImportPanel, ImportCenterTab } from "./CatalogImportPanel";
import { CatalogTypeManager } from "./CatalogTypeManager";
import { HisCodeManager } from "./HisCodeManager";
import { MappingEditModal } from "./MappingEditModal";
import { StdCodeManager } from "./StdCodeManager";
import {
  BUILTIN_CATALOG_TYPE_ITEMS,
  CanonicalCatalogType,
  CAT_BADGE_META,
  CAT_PILLS,
  CatalogMappingItem,
  CatalogTargetTypeItem,
  CategoryRulesRes,
  ExcludeMaterialRow,
  fetchCatalogTargetTypes,
  formatInsurClassBadge,
  getAlignedTargetCodes,
  getCatalogBadgeMeta,
  HisSourceSummary,
  ImportTargetType,
  ItemGroupBadge,
  MappingFacets,
  normalizeCanonicalCat,
  SmartCandidate,
  SmartMapRes,
  StdCatalogItem
} from "./catalogTypes";

type CenterTab = "map" | "sys" | "nat" | "his" | "types";
type StatusTab = "todo" | "confirmed" | "all";

interface UnifiedCandidate {
  std_code: string;
  insur_code: string;
  catalog_type: string;
  item_name: string;
  spec: string | null;
  category_code?: string | null;
  category_name?: string | null;
  effective_rule_count?: number;
  match_reasons?: string[];
  score: string;
  source: string;
  source_org_name?: string;
}

function mergeCandidates(res: SmartMapRes | null, quickHits: StdCatalogItem[]): UnifiedCandidate[] {
  const seen = new Map<string, UnifiedCandidate>();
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
      match_reasons: c.match_reasons,
      score: c.score,
      source: c.source,
      source_org_name: (c as SmartCandidate & { source_org_name?: string }).source_org_name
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
        source: "manual_search"
      });
    }
  }
  return Array.from(seen.values());
}

export const CatalogMap: React.FC<{
  focusKeyword?: string;
  externalSubTab?: "map" | "std" | "his" | "types" | "import";
}> = ({ focusKeyword, externalSubTab }) => {
  const { isEnabled } = useModules();
  const aiSlotEnabled = isEnabled("ai_hub");
  const [tab, setTab] = useState<CenterTab>("map");
  const [selectedDsCode, setSelectedDsCode] = useState("");
  const [catType, setCatType] = useState<"" | CanonicalCatalogType>("");
  const [statusTab, setStatusTab] = useState<StatusTab>("todo");
  const [kw, setKw] = useState(focusKeyword || "");
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);

  const [queue, setQueue] = useState<CatalogMappingItem[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [facets, setFacets] = useState<MappingFacets>({
    all_total: 0,
    todo_count: 0,
    high_confidence_count: 0,
    confirmed_count: 0,
    by_catalog: {}
  });
  const [activeIdx, setActiveIdx] = useState(0);

  const [datasources, setDatasources] = useState<Array<{ ds_code: string; ds_name: string }>>([]);
  const [hisSummaries, setHisSummaries] = useState<HisSourceSummary[]>([]);
  const [catalogTypes, setCatalogTypes] = useState<CatalogTargetTypeItem[]>(BUILTIN_CATALOG_TYPE_ITEMS);
  const [refreshTick, setRefreshTick] = useState(0);

  // Right-pane smart recommendation + quick lookup + collapsed advanced drawer
  const [smartRes, setSmartRes] = useState<SmartMapRes | null>(null);
  const [selectedCandIdx, setSelectedCandIdx] = useState(0);
  const [quickQuery, setQuickQuery] = useState("");
  const [quickHits, setQuickHits] = useState<StdCatalogItem[]>([]);
  const [advOpen, setAdvOpen] = useState(false);
  const [activeCatRules, setActiveCatRules] = useState<CategoryRulesRes | null>(null);
  const [boundMaterials, setBoundMaterials] = useState<ExcludeMaterialRow[]>([]);
  const [itemGroups, setItemGroups] = useState<ItemGroupBadge[]>([]);

  // Shared modals
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogMappingItem | null>(null);
  const [editDefaultDs, setEditDefaultDs] = useState("DEFAULT");
  const [importOpen, setImportOpen] = useState(false);
  const [importTab, setImportTab] = useState<ImportCenterTab>("his");
  const [importStdTarget, setImportStdTarget] = useState<Exclude<ImportTargetType, "his">>("std_charge");
  const [importDsCode, setImportDsCode] = useState("DEFAULT");

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (focusKeyword) {
      setTab("map");
      setStatusTab("all");
      setCatType("");
      setSelectedDsCode("");
      setKw(focusKeyword);
      setPage(1);
      setActiveIdx(0);
    }
  }, [focusKeyword]);

  useEffect(() => {
    if (!externalSubTab) return;
    if (externalSubTab === "import") {
      setImportOpen(true);
    } else if (externalSubTab === "std") {
      setTab("sys");
    } else if (externalSubTab === "his") {
      setTab("his");
    } else if (externalSubTab === "types") {
      setTab("types");
    } else {
      setTab("map");
    }
  }, [externalSubTab]);

  const loadMeta = useCallback(async () => {
    try {
      const [dsRes, sumRes, typeList] = await Promise.all([
        apiFetch<Array<{ ds_code: string; ds_name: string }>>("/api/v1/his-bridge/datasources").catch(() => []),
        apiFetch<{ items: HisSourceSummary[] }>("/api/v1/catalog/his-summary").catch(() => ({ items: [] })),
        fetchCatalogTargetTypes(true)
      ]);
      setDatasources(Array.isArray(dsRes) ? dsRes : []);
      setHisSummaries(sumRes.items || []);
      if (typeList.length > 0) setCatalogTypes(typeList);
    } catch {
      // keep defaults
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta, refreshTick]);

  const loadQueue = useCallback(async () => {
    try {
      const qsMap = new URLSearchParams({
        limit: String(statusTab === "todo" ? 1 : pageSize),
        offset: String(statusTab === "todo" ? 0 : (page - 1) * pageSize)
      });
      if (catType) qsMap.set("catalog_type", catType);
      if (selectedDsCode) qsMap.set("source_ds_code", selectedDsCode);
      if (kw.trim()) qsMap.set("keyword", kw.trim());
      if (statusTab !== "todo") qsMap.set("status", statusTab);

      if (statusTab === "todo") {
        const qsUnm = new URLSearchParams({
          limit: String(pageSize),
          offset: String((page - 1) * pageSize)
        });
        if (catType) qsUnm.set("catalog_type", catType);
        if (selectedDsCode) qsUnm.set("source_ds_code", selectedDsCode);
        if (kw.trim()) qsUnm.set("keyword", kw.trim());

        const [unmRes, mapRes] = await Promise.all([
          apiFetch<{ total: number; high_confidence_count: number; items: CatalogMappingItem[] }>(
            `/api/v1/catalog/unmapped?${qsUnm.toString()}`
          ),
          apiFetch<{ total: number; items: CatalogMappingItem[]; facets?: MappingFacets }>(
            `/api/v1/catalog/mappings?${qsMap.toString()}`
          )
        ]);
        setQueue(unmRes.items || []);
        setTotalItems(unmRes.total || 0);
        if (mapRes.facets) {
          setFacets({
            ...mapRes.facets,
            todo_count: Math.max(mapRes.facets.todo_count, unmRes.total || 0),
            high_confidence_count: Math.max(mapRes.facets.high_confidence_count, unmRes.high_confidence_count || 0)
          });
        }
        setActiveIdx((i) => Math.min(i, Math.max(0, (unmRes.items?.length || 1) - 1)));
      } else {
        const mapRes = await apiFetch<{ total: number; items: CatalogMappingItem[]; facets?: MappingFacets }>(
          `/api/v1/catalog/mappings?${qsMap.toString()}`
        );
        setQueue(mapRes.items || []);
        setTotalItems(mapRes.total || 0);
        if (mapRes.facets) setFacets(mapRes.facets);
        setActiveIdx((i) => Math.min(i, Math.max(0, (mapRes.items?.length || 1) - 1)));
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载对接系统编码队列失败");
    }
  }, [catType, selectedDsCode, statusTab, kw, page, pageSize]);

  useEffect(() => {
    if (tab === "map") {
      void loadQueue();
    }
  }, [tab, loadQueue, refreshTick]);

  const activeItem = queue[activeIdx] || null;
  const activeKey = activeItem ? `${activeItem.source_ds_code}-${activeItem.catalog_type}-${activeItem.his_item_code}` : "";

  // Fetch smart mapping candidates for active HIS item
  useEffect(() => {
    if (tab !== "map" || !activeItem) {
      setSmartRes(null);
      return;
    }
    setSelectedCandIdx(0);
    setQuickQuery("");
    setQuickHits([]);
    let cancelled = false;
    void apiFetch<SmartMapRes>("/api/v1/catalog/smart-map", {
      method: "POST",
      body: JSON.stringify({
        his_item_name: activeItem.his_item_name,
        his_spec: activeItem.his_spec,
        catalog_type: activeItem.canonical_catalog_type || activeItem.catalog_type,
        top_k: 3
      })
    })
      .then((res) => {
        if (!cancelled) setSmartRes(res);
      })
      .catch(() => {
        if (!cancelled) setSmartRes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [tab, activeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Quick manual lookup of system/national code
  useEffect(() => {
    if (tab !== "map" || !quickQuery.trim()) {
      setQuickHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      const qs = new URLSearchParams({
        keyword: quickQuery.trim(),
        limit: "6"
      });
      if (activeItem) {
        qs.set("catalog_type", activeItem.canonical_catalog_type || activeItem.catalog_type);
      }
      void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
        .then((res) => setQuickHits(res.items || []))
        .catch(() => setQuickHits([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [tab, quickQuery, activeItem]);

  const candidates = useMemo(() => mergeCandidates(smartRes, quickHits), [smartRes, quickHits]);
  const chosenCand = candidates[selectedCandIdx] || candidates[0] || null;

  // Load advanced details only when drawer is expanded
  useEffect(() => {
    if (!advOpen || !activeItem) return;
    const catCode = chosenCand?.category_code || activeItem.std_category_code || "";
    if (catCode) {
      const qs = new URLSearchParams({
        category_code: catCode,
        catalog_type: activeItem.canonical_catalog_type || activeItem.catalog_type,
        include_inherited: "true"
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
        .then((rows) => setBoundMaterials(Array.isArray(rows) ? rows : []))
        .catch(() => setBoundMaterials([]));
    } else {
      setBoundMaterials([]);
    }

    const sysProbe = chosenCand?.std_code || activeItem.std_code || "";
    if (sysProbe) {
      void apiFetch<{ items: ItemGroupBadge[] }>(
        `/api/v1/catalog/item-groups/by-item?item_code=${encodeURIComponent(sysProbe)}`
      )
        .then((res) => setItemGroups(res.items || []))
        .catch(() => setItemGroups([]));
    } else {
      setItemGroups([]);
    }
  }, [advOpen, activeKey, chosenCand?.category_code, chosenCand?.std_code]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeProgress = useMemo(() => {
    const matched = selectedDsCode
      ? hisSummaries.filter((s) => s.source_ds_code === selectedDsCode)
      : hisSummaries;
    let total = 0;
    let autoConfirmed = 0;
    let manualConfirmed = 0;
    let todo = 0;
    let hi = 0;
    for (const s of matched) {
      total += s.total;
      autoConfirmed += s.auto_confirmed;
      manualConfirmed += s.manual_confirmed;
      todo += s.todo_count;
      hi += s.high_confidence_count;
    }
    const confirmed = autoConfirmed + manualConfirmed;
    const pct = total > 0 ? Math.round((confirmed * 100) / total) : 0;
    return { total, autoConfirmed, manualConfirmed, todo, hi, pct };
  }, [hisSummaries, selectedDsCode]);

  const confirmActive = useCallback(
    async (cand: UnifiedCandidate) => {
      if (!activeItem) return;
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
            confidence: cand.score || "1.0000"
          })
        });
        setErr("");
        setMsg(
          `已贯通三码：${activeItem.his_item_code} → ${cand.std_code}` +
            (cand.insur_code ? `（自动带出国码 ${cand.insur_code}）` : "")
        );
        setRefreshTick((t) => t + 1);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "确认对码失败");
      }
    },
    [activeItem, selectedDsCode]
  );

  const batchConfirmHigh = async () => {
    try {
      const res = await apiFetch<{ confirmed_count: number }>("/api/v1/catalog/mappings/batch-confirm", {
        method: "POST",
        body: JSON.stringify({
          source_ds_code: selectedDsCode || null,
          catalog_type: catType || null,
          min_confidence: "0.9500"
        })
      });
      setMsg(`已一键批审确认 ${res.confirmed_count} 条高置信度（≥95%）对码记录`);
      setRefreshTick((t) => t + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "批量确认失败");
    }
  };

  const deleteActiveMapping = async () => {
    if (!activeItem?.id) return;
    try {
      await apiFetch(`/api/v1/catalog/mappings/${activeItem.id}`, { method: "DELETE" });
      setMsg(`已删除对接系统编码 ${activeItem.his_item_code}`);
      setRefreshTick((t) => t + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除失败");
    }
  };

  // Keyboard shortcuts on Tab 1
  useEffect(() => {
    if (tab !== "map") return;
    const onKey = (e: KeyboardEvent) => {
      if (editModalOpen || importOpen) return;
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
      } else if (["1", "2", "3"].includes(e.key)) {
        const idx = Number(e.key) - 1;
        if (candidates[idx]) setSelectedCandIdx(idx);
      } else if ((e.key === "s" || e.key === "S") && queue.length > 1) {
        setActiveIdx((i) => (i + 1) % queue.length);
      } else if (e.key === "Enter" && chosenCand) {
        e.preventDefault();
        void confirmActive(chosenCand);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab, editModalOpen, importOpen, queue.length, candidates, chosenCand, confirmActive]);

  const dynamicCatPills = useMemo(() => {
    const active = catalogTypes.filter((t) => t.is_active);
    if (active.length === 0) return CAT_PILLS;
    return [
      { label: "全部", value: "" },
      ...active.map((t) => ({ label: t.short_label || t.label, value: t.code }))
    ];
  }, [catalogTypes]);

  const effectiveSysCode = chosenCand?.std_code || activeItem?.std_code || "";
  const effectiveNatCode = chosenCand?.insur_code || activeItem?.insur_code || "";
  const effectiveSysName = chosenCand?.item_name || activeItem?.std_name || "";
  const insurBadge = activeItem ? formatInsurClassBadge(activeItem.category_attrs) : null;

  const autoBarPct = activeProgress.total > 0 ? (activeProgress.autoConfirmed * 100) / activeProgress.total : 0;
  const manBarPct = activeProgress.total > 0 ? (activeProgress.manualConfirmed * 100) / activeProgress.total : 0;

  return (
    <div className="va-page-fill">
      {/* Inline switcher strictly for std tab (sys vs nat) */}
      {(tab === "sys" || tab === "nat") && (
        <div className="va-card" style={{ padding: "8px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>标准目录维护</span>
          <div className="va-seg">
            <button type="button" className={`va-seg-btn ${tab === "sys" ? "active" : ""}`} onClick={() => setTab("sys")}>
              ① 系统编码（控费锚点）
            </button>
            <button type="button" className={`va-seg-btn ${tab === "nat" ? "active" : ""}`} onClick={() => setTab("nat")}>
              ③ 国家医保标准编码
            </button>
          </div>
        </div>
      )}

      {(msg || err) && (
        <div
          className="va-card"
          style={{
            padding: "8px 14px",
            borderColor: err ? "#fecaca" : "#6ee7b7",
            background: err ? "var(--danger-soft)" : "var(--success-soft)",
            color: err ? "var(--danger)" : "var(--success)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 12.5
          }}
        >
          <span>{err || msg}</span>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => {
              setErr("");
              setMsg("");
            }}
          >
            关闭
          </button>
        </div>
      )}

      {/* ==================== TAB 1: 智能对码流水线 (v5) ==================== */}
      {tab === "map" && (
        <>
          {/* Full-Width v5 Progress + Filter Card */}
          <div className="va-card" style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Row 1: Progress bar + 3 KPI pills */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
              <div style={{ flex: "1 1 380px", display: "flex", flexDirection: "column", gap: 7 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>全院目录贯标总进度</span>
                    <select
                      className="select"
                      style={{ width: "auto", minWidth: 130, height: 26, fontSize: 11.5, padding: "0 8px", borderRadius: 7 }}
                      value={selectedDsCode}
                      onChange={(e) => {
                        setSelectedDsCode(e.target.value);
                        setPage(1);
                        setActiveIdx(0);
                      }}
                    >
                      <option value="">全部对接系统</option>
                      {hisSummaries.map((s) => (
                        <option key={s.source_ds_code} value={s.source_ds_code}>
                          {s.ds_name} ({s.source_ds_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <strong className="tabular" style={{ fontSize: 17, fontWeight: 800, color: "#0891B2" }}>
                    {activeProgress.pct}%
                  </strong>
                </div>
                <div style={{ height: 9, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.min(100, autoBarPct + manBarPct)}%`,
                      borderRadius: 999,
                      background: "linear-gradient(90deg, #0891B2 0%, #10B981 100%)",
                      transition: "width 0.3s ease"
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <div style={{ padding: "8px 14px", borderRadius: 10, background: "#FFFBEB", border: "1px solid #FDE68A", display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: "#B45309", fontWeight: 600 }}>待对码</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#B45309", fontWeight: 800 }}>{facets.todo_count.toLocaleString("zh-CN")}</strong>
                </div>
                <div style={{ padding: "8px 14px", borderRadius: 10, background: "#ECFEFF", border: "1px solid #A5F3FC", display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: "#0E7490", fontWeight: 600 }}>高置信待审</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#0E7490", fontWeight: 800 }}>{facets.high_confidence_count.toLocaleString("zh-CN")}</strong>
                </div>
                <div style={{ padding: "8px 14px", borderRadius: 10, background: "#ECFDF5", border: "1px solid #A7F3D0", display: "flex", alignItems: "baseline", gap: 6 }}>
                  <span style={{ fontSize: 11.5, color: "#047857", fontWeight: 600 }}>已贯标</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#047857", fontWeight: 800 }}>{facets.confirmed_count.toLocaleString("zh-CN")}</strong>
                </div>
              </div>
            </div>

            {/* Row 2: Category Pills + Status Tabs + Actions */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, paddingTop: 10, borderTop: "1px solid #EEF2F6" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                <div className="va-seg">
                  {dynamicCatPills.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className={`va-seg-btn ${catType === p.value ? "active" : ""}`}
                      onClick={() => {
                        setCatType(p.value);
                        setPage(1);
                        setActiveIdx(0);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="va-seg">
                  <button type="button" className={`va-seg-btn ${statusTab === "todo" ? "active-white" : ""}`} onClick={() => { setStatusTab("todo"); setPage(1); setActiveIdx(0); }}>
                    待对码 ({facets.todo_count})
                  </button>
                  <button type="button" className={`va-seg-btn ${statusTab === "confirmed" ? "active-white" : ""}`} onClick={() => { setStatusTab("confirmed"); setPage(1); setActiveIdx(0); }}>
                    已对码 ({facets.confirmed_count})
                  </button>
                  <button type="button" className={`va-seg-btn ${statusTab === "all" ? "active-white" : ""}`} onClick={() => { setStatusTab("all"); setPage(1); setActiveIdx(0); }}>
                    全部 ({facets.all_total})
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  onClick={() => {
                    setEditingItem(null);
                    setEditDefaultDs(selectedDsCode || "DEFAULT");
                    setEditModalOpen(true);
                  }}
                >
                  <Plus size={12} /> 新增
                </button>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  onClick={() => {
                    setImportTab("his");
                    setImportDsCode(selectedDsCode || "DEFAULT");
                    setImportOpen(true);
                  }}
                >
                  <Upload size={12} /> 导入
                </button>
                <button
                  type="button"
                  className="va-btn va-btn-sm va-btn-accent"
                  disabled={facets.high_confidence_count === 0}
                  onClick={() => void batchConfirmHigh()}
                >
                  一键确认高置信项 ({facets.high_confidence_count})
                </button>
              </div>
            </div>
          </div>

          {/* 2-Column v5 Split */}
          <div style={{ display: "grid", gridTemplateColumns: "1.02fr 1.18fr", gap: 14, alignItems: "stretch", flex: 1, height: "calc(100vh - 232px)", minHeight: 460, maxHeight: "calc(100vh - 210px)", overflow: "hidden" }}>
            {/* LEFT: HIS Items Table Card */}
            <div className="va-card" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
              <div style={{ padding: "12px 14px", borderBottom: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 13.5, color: "#0F172A" }}>待对码院内 HIS 项目 ({totalItems})</strong>
                <input
                  ref={searchInputRef}
                  className="input"
                  style={{ width: 176, fontSize: 12, padding: "4px 9px", borderRadius: 8 }}
                  value={kw}
                  onChange={(e) => {
                    setKw(e.target.value);
                    setPage(1);
                  }}
                  placeholder="搜院内名称 / 编码 (/)"
                />
              </div>

              <div style={{ overflowX: "auto", flex: 1, minHeight: 0, overflowY: "auto" }}>
                <table className="va-table">
                  <thead>
                    <tr>
                      <th style={{ width: 32 }}></th>
                      <th>HIS 编码</th>
                      <th>项目名称</th>
                      <th>规格</th>
                      <th style={{ textAlign: "right" }}>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {queue.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ padding: 34, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                          当前筛选下暂无院内对码记录
                        </td>
                      </tr>
                    ) : (
                      queue.map((item, idx) => {
                        const active = idx === activeIdx;
                        const pct = Math.round(Number(item.confidence || 0) * 100);
                        return (
                          <tr
                            key={`${item.source_ds_code}-${item.catalog_type}-${item.his_item_code}`}
                            onClick={() => setActiveIdx(idx)}
                            style={{
                              cursor: "pointer",
                              background: active ? "#ECFEFF" : undefined
                            }}
                          >
                            <td>
                              <input type="checkbox" checked={active} readOnly style={{ accentColor: "#0891B2" }} />
                            </td>
                            <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: active ? "#0E7490" : "#475569", fontWeight: active ? 700 : 500 }}>
                              {item.his_item_code}
                            </td>
                            <td style={{ fontWeight: active ? 700 : 500, maxWidth: 210, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {item.his_item_name}
                            </td>
                            <td style={{ fontSize: 11.5, color: "#64748B" }}>{item.his_spec || "—"}</td>
                            <td style={{ textAlign: "right" }}>
                              {item.status === "confirmed" ? (
                                <span className="va-pill va-pill-emerald" style={{ fontSize: 10.5, padding: "1px 6px" }}>已贯通</span>
                              ) : (
                                <span className={`va-pill ${pct >= 95 ? "va-pill-cyan" : "va-pill-amber"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                                  {pct}%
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
                  total={totalItems}
                  page={page}
                  pageSize={pageSize}
                  onPageChange={(next) => {
                    setPage(next);
                    setActiveIdx(0);
                  }}
                />
              </div>
            </div>

            {/* RIGHT: Smart Recommendation Candidates Card */}
            <div className="va-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, minWidth: 0, height: "100%", minHeight: 0, overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 14, color: "#0F172A" }}>智能推荐候选 · 国家标准目录</strong>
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
                    gap: 4
                  }}
                >
                  {aiSlotEnabled && <Sparkles size={11} />}
                  {aiSlotEnabled ? "已叠加 AI 语义精排" : "PG 规则召回"}
                </span>
              </div>

              {!activeItem ? (
                <>
                  <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", padding: 48, textAlign: "center", color: "#94A3B8", fontSize: 13 }}>
                    从左侧选择一条院内 HIS 项目，即可查看智能推荐候选并完成对码
                  </div>
                  <div className="va-kbd-bar" style={{ marginTop: "auto" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span className="va-kbd-dark">↑ ↓</span> 切换候选
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span className="va-kbd-dark">Enter</span> 确认对码
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span className="va-kbd-dark">S</span> 跳过
                      </span>
                    </div>
                    <span style={{ color: "#22D3EE", fontWeight: 700, fontSize: 11.5 }}>键盘高速作业模式</span>
                  </div>
                </>
              ) : (
                <>
                  {/* Current Item Strip */}
                  <div
                    style={{
                      background: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      borderRadius: 9,
                      padding: "8px 12px",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      flexWrap: "wrap"
                    }}
                  >
                    <div style={{ fontSize: 12.5 }}>
                      <span style={{ color: "#64748B", marginRight: 6 }}>当前待对码:</span>
                      <strong style={{ color: "#0F172A" }}>{activeItem.his_item_name}</strong>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#64748B" }}>
                        {activeItem.his_item_code}{activeItem.his_spec ? ` · ${activeItem.his_spec}` : ""}
                      </span>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        style={{ height: 24, padding: "0 7px" }}
                        onClick={() => {
                          setEditingItem(activeItem);
                          setEditDefaultDs(activeItem.source_ds_code || "DEFAULT");
                          setEditModalOpen(true);
                        }}
                      >
                        <Edit3 size={11} />
                      </button>
                      {activeItem.id && (
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          style={{ height: 24, padding: "0 7px", color: "#DC2626" }}
                          onClick={() => void deleteActiveMapping()}
                        >
                          <Trash2 size={11} />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Quick Lookup */}
                  <input
                    className="input"
                    style={{ fontSize: 12, padding: "6px 10px", borderRadius: 8 }}
                    value={quickQuery}
                    onChange={(e) => setQuickQuery(e.target.value)}
                    placeholder="找不到？直接输入国家码、系统码或名称检索..."
                  />

                  {/* Candidate Cards */}
                  {candidates.length === 0 ? (
                    <div style={{ padding: 22, border: "1px dashed #CBD5E1", borderRadius: 10, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>
                      暂无自动推荐候选，请在上方搜索框手动检索标准目录
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                      {candidates.slice(0, 6).map((c, idx) => {
                        const chosen = idx === selectedCandIdx || (!candidates[selectedCandIdx] && idx === 0);
                        const pct = (Number(c.score || 0) * 100).toFixed(1);
                        const isAi = c.source?.toLowerCase().includes("ai") || c.source?.toLowerCase().includes("rerank");
                        return (
                          <div
                            key={`${c.std_code}-${c.insur_code}-${idx}`}
                            onClick={() => setSelectedCandIdx(idx)}
                            style={{
                              border: chosen ? "1.5px solid #0891B2" : "1px solid #E6EAF2",
                              background: chosen ? "#F8FEFF" : "#FFFFFF",
                              borderRadius: 11,
                              padding: "11px 13px",
                              cursor: "pointer",
                              display: "flex",
                              flexDirection: "column",
                              gap: 6
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                                <span
                                  className={`va-pill ${
                                    c.source === "consortium_golden"
                                      ? "va-pill-emerald"
                                      : isAi
                                        ? "va-pill-amber"
                                        : "va-pill-sky"
                                  }`}
                                  style={{ fontSize: 10.5, padding: "2px 8px" }}
                                >
                                  {c.source === "consortium_golden"
                                    ? `医共体已确认${c.source_org_name ? `(${c.source_org_name})` : ""}`
                                    : isAi
                                      ? "✦ AI 语义精排"
                                      : "PG 模糊召回"}{" "}
                                  {pct}%{idx === 0 ? " · Top-1" : ""}
                                </span>
                                <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#64748B" }}>
                                  {c.std_code || "-"} {c.insur_code ? `· 医保 ${c.insur_code}` : ""}
                                </span>
                              </div>
                              <button
                                type="button"
                                className={`va-btn va-btn-sm ${chosen ? "va-btn-accent" : ""}`}
                                style={{ height: 26, fontSize: 11.5 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedCandIdx(idx);
                                  if (chosen) void confirmActive(c);
                                }}
                              >
                                {chosen ? "Enter 确认对码" : "选定此项"}
                              </button>
                            </div>
                            <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A" }}>
                              {c.item_name} <span style={{ fontSize: 12, fontWeight: 500, color: "#64748B" }}>{c.spec || ""}</span>
                            </div>
                            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                              {(c.match_reasons || []).map((r) => (
                                <span
                                  key={r}
                                  className={`va-pill ${r.includes("差异") ? "va-pill-slate" : "va-pill-emerald"}`}
                                  style={{ fontSize: 10.5, padding: "1px 7px" }}
                                >
                                  {r.includes("差异") ? r : `✓ ${r}`}
                                </span>
                              ))}
                              {typeof c.effective_rule_count === "number" && c.effective_rule_count > 0 && (
                                <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                                  已绑 {c.effective_rule_count} 条规则
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Collapsed Advanced Attributes & Tri-code Chain */}
                  <div className="tricode-adv-box">
                    <button type="button" className="tricode-adv-head" onClick={() => setAdvOpen((v) => !v)}>
                      <span>三码链路与高级属性（{effectiveSysCode || "待选"} ⇄ {effectiveNatCode || "待补录"}）</span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                        {advOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        {advOpen ? "收起" : "按需展开"}
                      </span>
                    </button>
                    {advOpen && (
                      <div className="tricode-adv-body">
                        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 12 }}>
                          <div><span style={{ color: "#64748B" }}>① 系统码：</span><strong>{effectiveSysCode || "-"} {effectiveSysName}</strong></div>
                          <div><span style={{ color: "#64748B" }}>③ 国家码：</span><strong>{effectiveNatCode || "-"}</strong></div>
                          <div><span style={{ color: "#64748B" }}>医保甲乙丙：</span>{insurBadge ? <span className={`pill ${insurBadge.cls}`}>{insurBadge.label}</span> : <span>-</span>}</div>
                        </div>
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
                      </div>
                    )}
                  </div>

                  {/* Dark Keyboard Speed Bar */}
                  <div className="va-kbd-bar" style={{ marginTop: "auto" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span className="va-kbd-dark">↑ ↓</span> 切换候选
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span className="va-kbd-dark">Enter</span> 确认对码
                      </span>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <span className="va-kbd-dark">S</span> 跳过
                      </span>
                    </div>
                    <span style={{ color: "#22D3EE", fontWeight: 700, fontSize: 11.5 }}>键盘高速作业模式</span>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {/* ==================== TAB 2: ① 系统编码 ==================== */}
      {tab === "sys" && (
        <StdCodeManager
          mode="sys"
          refreshTick={refreshTick}
          catalogTypes={catalogTypes}
          onOpenImport={(target) => {
            setImportTab("std");
            setImportStdTarget(target);
            setImportOpen(true);
          }}
          onJumpToMapWithCat={(catCode, _m, ctype) => {
            if (ctype && ctype !== "his_fee") setCatType(normalizeCanonicalCat(ctype));
            setKw(catCode);
            setStatusTab("all");
            setPage(1);
            setTab("map");
          }}
          onMessage={setMsg}
          onError={setErr}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* ==================== TAB 3: ③ 国家编码 ==================== */}
      {tab === "nat" && (
        <StdCodeManager
          mode="nat"
          refreshTick={refreshTick}
          catalogTypes={catalogTypes}
          onOpenImport={(target) => {
            setImportTab("std");
            setImportStdTarget(target);
            setImportOpen(true);
          }}
          onJumpToMapWithCat={(_catCode, _m, ctype) => {
            if (ctype && ctype !== "his_fee") setCatType(normalizeCanonicalCat(ctype));
            setTab("map");
          }}
          onMessage={setMsg}
          onError={setErr}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* ==================== TAB 4: ② 对接系统编码 ==================== */}
      {tab === "his" && (
        <HisCodeManager
          summaries={hisSummaries}
          refreshTick={refreshTick}
          catalogTypes={catalogTypes}
          onEnterWorkbench={(ds) => {
            setSelectedDsCode(ds);
            setPage(1);
            setActiveIdx(0);
            setTab("map");
          }}
          onOpenCreate={(ds) => {
            setEditingItem(null);
            setEditDefaultDs(ds || "DEFAULT");
            setEditModalOpen(true);
          }}
          onOpenEdit={(item) => {
            setEditingItem(item);
            setEditDefaultDs(item.source_ds_code || "DEFAULT");
            setEditModalOpen(true);
          }}
          onOpenImport={(ds) => {
            setImportTab("his");
            setImportDsCode(ds || "DEFAULT");
            setImportOpen(true);
          }}
          onMessage={setMsg}
          onError={setErr}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* ==================== TAB 5: 目录大类（目标大类）维护 ==================== */}
      {tab === "types" && (
        <CatalogTypeManager
          refreshTick={refreshTick}
          onMessage={setMsg}
          onError={setErr}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* SHARED MODAL: 新增 / 编辑 对接系统编码 */}
      <MappingEditModal
        open={editModalOpen}
        editingItem={editingItem}
        datasources={datasources}
        catalogTypes={catalogTypes}
        defaultDsCode={editDefaultDs}
        defaultCatalogType={catType || "charge"}
        onClose={() => setEditModalOpen(false)}
        onSaved={(saved) => {
          setMsg(`已保存对接系统编码「${saved.his_item_code}」`);
          setRefreshTick((t) => t + 1);
        }}
        onError={setErr}
      />

      {/* SHARED MODAL: Excel / CSV 批量导入中心 */}
      <CatalogImportPanel
        open={importOpen}
        defaultTab={importTab}
        defaultStdTarget={importStdTarget}
        datasources={datasources}
        catalogTypes={catalogTypes}
        defaultDsCode={importDsCode}
        onClose={() => setImportOpen(false)}
        onHisImported={(r) => {
          setMsg(
            `对接系统编码导入 ${r.valid_rows} 条：新增 ${r.created}、更新 ${r.updated}、保护跳过 ${r.protected_skipped ?? 0}（L1自动贯通 ${r.l1_auto_confirmed ?? 0}）`
          );
          setRefreshTick((t) => t + 1);
        }}
        onStdImported={(r) => {
          setMsg(
            `标准/国家编码导入 ${r.valid_rows} 条：新增 ${r.created}、更新 ${r.updated}、无变化 ${r.unchanged ?? 0}、软停用 ${r.deactivated ?? 0}` +
              ((r.impact_count ?? 0) > 0 ? `（影响 ${r.impact_count} 条已确认对码）` : "")
          );
          setRefreshTick((t) => t + 1);
        }}
        onJumpToAffected={(keyword) => {
          setImportOpen(false);
          setTab("map");
          setStatusTab("all");
          setKw(keyword);
          setPage(1);
          setActiveIdx(0);
        }}
      />
    </div>
  );
};
