import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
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

type SubStatus = "all" | "confirmed" | "todo";

interface AllMappingPanelProps {
  selectedDsCode: string;
  catType: "" | CanonicalCatalogType;
  refreshTick: number;
  catalogTypes: CatalogTargetTypeItem[];
  aiSlotEnabled: boolean;
  initialKeyword?: string;
  onOpenEdit: (item: CatalogMappingItem) => void;
  onFacetsUpdate: (facets: MappingFacets) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

interface UnifiedAllCandidate {
  std_code: string;
  insur_code: string;
  catalog_type: string;
  item_name: string;
  generic_name?: string | null;
  dosage_form?: string | null;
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

const SUB_STATUS_PILLS: Array<{ value: SubStatus; label: string }> = [
  { value: "all", label: "全部状态" },
  { value: "confirmed", label: "已对码" },
  { value: "todo", label: "待对码" },
];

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
  if (s === "unmapped_charge") return { label: "真实收费", cls: "va-pill-amber" };
  return { label: raw || "待处理", cls: "va-pill-slate" };
}

function getHisInnerCode(mapping: CatalogMappingItem): string {
  const attrs = mapping.category_attrs;
  return String(attrs?.his_item_id || attrs?.fee_item_id || attrs?.bby01 || "").trim();
}

function mergeCandidates(res: SmartMapRes | null, quickHits: StdCatalogItem[]): UnifiedAllCandidate[] {
  const seen = new Map<string, UnifiedAllCandidate>();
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
      generic_name: c.generic_name,
      dosage_form: c.dosage_form,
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
        generic_name: m.generic_name,
        dosage_form: m.dosage_form,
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

function renderCategorySpecificFields(
  catType: string,
  mapping: CatalogMappingItem,
  stdItem: ConfirmedMappingDetailRes["std_item"] | null
): React.ReactNode {
  const cat = (catType || mapping.canonical_catalog_type || mapping.catalog_type || "").toLowerCase();
  const insurBadge = formatInsurClassBadge(mapping.category_attrs);
  const innerCode = getHisInnerCode(mapping);
  const catName = stdItem?.category_name || mapping.std_category_name || "—";
  const dosage = stdItem?.dosage_form || String(mapping.category_attrs?.dosage_form || "").trim() || "—";
  const spec = stdItem?.spec || mapping.his_spec || "—";
  const manufacturer = stdItem?.manufacturer || "—";
  const genericName = stdItem?.generic_name || "—";
  const unit = stdItem?.unit || "—";
  const refPrice = stdItem?.ref_price ? `¥${stdItem.ref_price}` : "—";
  const stdCode = stdItem?.std_code || mapping.std_code || "—";
  const insurCode = stdItem?.insur_code || mapping.insur_code || "—";
  const limitScope = stdItem?.limit_scope_text || "";

  if (cat === "drug") {
    return (
      <div
        style={{
          background: "#EFF6FF",
          border: "1px solid #BFDBFE",
          borderRadius: 9,
          padding: "9px 11px",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#1D4ED8" }}>药品专属字段视图</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "4px 12px",
            fontSize: 11.5,
            color: "#1E293B",
          }}
        >
          <div>通用名：<strong>{genericName}</strong></div>
          <div>剂型：<strong>{dosage}</strong></div>
          <div>规格：<strong>{spec}</strong></div>
          <div>生产厂家：<strong>{manufacturer}</strong></div>
          <div>
            甲乙丙：
            {insurBadge ? (
              <span className={`pill ${insurBadge.cls}`} style={{ fontSize: 10.5, padding: "0 5px" }}>
                {insurBadge.label}
              </span>
            ) : (
              "—"
            )}
          </div>
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            国码：<strong>{insurCode}</strong>
          </div>
        </div>
        {limitScope && (
          <div
            style={{
              marginTop: 2,
              fontSize: 11.5,
              color: "#1E40AF",
              background: "#FFFFFF",
              border: "1px dashed #93C5FD",
              borderRadius: 7,
              padding: "6px 9px",
            }}
          >
            <strong>限定支付范围：</strong>
            {limitScope}
          </div>
        )}
      </div>
    );
  }

  if (cat === "charge") {
    return (
      <div
        style={{
          background: "#ECFDF5",
          border: "1px solid #A7F3D0",
          borderRadius: 9,
          padding: "9px 11px",
          display: "flex",
          flexDirection: "column",
          gap: 5,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#047857" }}>诊疗收费专属字段视图</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
            gap: "4px 12px",
            fontSize: 11.5,
            color: "#1E293B",
          }}
        >
          <div>收费分类：<strong>{catName}</strong></div>
          <div>计价单位：<strong>{unit}</strong></div>
          <div>参考价：<strong>{refPrice}</strong></div>
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            HIS 内码：<strong>{innerCode || "—"}</strong>
          </div>
        </div>
        <div style={{ fontSize: 11, color: "#065F46" }}>
          支持立项指南双轨桥接（00.../01...）、控费业务分组与除外耗材联合治理。
        </div>
      </div>
    );
  }

  if (cat === "material") {
    return (
      <div
        style={{
          background: "#FFFBEB",
          border: "1px solid #FDE68A",
          borderRadius: 9,
          padding: "9px 11px",
          display: "flex",
          flexDirection: "column",
          gap: 5,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#B45309" }}>耗材 NMPA 专属字段视图</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "4px 12px",
            fontSize: 11.5,
            color: "#1E293B",
          }}
        >
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            C 码：<strong>{insurCode !== "—" ? insurCode : stdCode}</strong>
          </div>
          <div>规格型号：<strong>{spec}</strong></div>
          <div>生产厂家：<strong>{manufacturer}</strong></div>
          <div>参考价：<strong>{refPrice}</strong></div>
          <div>耗材分类：<strong>{catName}</strong></div>
        </div>
      </div>
    );
  }

  if (cat === "disease") {
    return (
      <div
        style={{
          background: "#FEF2F2",
          border: "1px solid #FECACA",
          borderRadius: 9,
          padding: "9px 11px",
          display: "flex",
          flexDirection: "column",
          gap: 5,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#B91C1C" }}>疾病诊断 ICD-10 专属字段视图</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "4px 12px",
            fontSize: 11.5,
            color: "#1E293B",
          }}
        >
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            ICD-10 标准码：<strong>{stdCode}</strong>
          </div>
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            医保码：<strong>{insurCode}</strong>
          </div>
          <div>疾病类目：<strong>{catName}</strong></div>
        </div>
        <div style={{ fontSize: 11, color: "#991B1B" }}>
          诊断规则提示：用于限适应症/禁忌症校验、主副诊断匹配与限定支付判定。
        </div>
      </div>
    );
  }

  if (cat === "operation") {
    return (
      <div
        style={{
          background: "#F5F3FF",
          border: "1px solid #DDD6FE",
          borderRadius: 9,
          padding: "9px 11px",
          display: "flex",
          flexDirection: "column",
          gap: 5,
        }}
      >
        <div style={{ fontSize: 11, fontWeight: 700, color: "#6D28D9" }}>手术操作 ICD-9-CM-3 专属字段视图</div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
            gap: "4px 12px",
            fontSize: 11.5,
            color: "#1E293B",
          }}
        >
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            ICD-9 标准码：<strong>{stdCode}</strong>
          </div>
          <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
            医保码：<strong>{insurCode}</strong>
          </div>
          <div>手术类目：<strong>{catName}</strong></div>
        </div>
        <div style={{ fontSize: 11, color: "#5B21B6" }}>
          手术规则提示：用于同切口/麻醉配合、连台计费折扣与手术耗材准入校验。
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        background: "#F8FAFC",
        border: "1px solid #E2E8F0",
        borderRadius: 9,
        padding: "9px 11px",
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
        gap: "4px 12px",
        fontSize: 11.5,
        color: "#334155",
      }}
    >
      <div>分类：<strong>{catName}</strong></div>
      <div>规格：<strong>{spec}</strong></div>
      <div>参考价：<strong>{refPrice}</strong>{unit !== "—" ? ` / ${unit}` : ""}</div>
      <div>数据源：<strong>{mapping.source_ds_code || "DEFAULT"}</strong></div>
    </div>
  );
}

function renderLeftSubMeta(item: CatalogMappingItem): React.ReactNode {
  const cat = (item.canonical_catalog_type || item.catalog_type || "").toLowerCase();
  const insurBadge = formatInsurClassBadge(item.category_attrs);
  const innerCode = getHisInnerCode(item);

  if (cat === "drug") {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", marginTop: 2 }}>
        <span style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
          {item.his_item_code}
        </span>
        {item.his_spec && (
          <span style={{ fontSize: 10.5, color: "#475569" }}>· {item.his_spec}</span>
        )}
        {insurBadge && (
          <span className={`pill ${insurBadge.cls}`} style={{ fontSize: 9.5, padding: "0 4px" }}>
            {insurBadge.label}
          </span>
        )}
      </div>
    );
  }

  if (cat === "charge") {
    return (
      <div style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace", marginTop: 2 }}>
        {item.his_item_code}
        {innerCode ? ` · 内码 ${innerCode}` : ""}
        {item.his_spec ? ` · ${item.his_spec}` : ""}
      </div>
    );
  }

  if (cat === "material") {
    return (
      <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 2 }}>
        <span style={{ fontFamily: "ui-monospace, monospace" }}>{item.his_item_code}</span>
        {item.his_spec ? ` · 规格 ${item.his_spec}` : ""}
      </div>
    );
  }

  if (cat === "disease" || cat === "operation") {
    return (
      <div style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace", marginTop: 2 }}>
        {cat === "disease" ? "ICD" : "ICD-9"} · {item.his_item_code}
      </div>
    );
  }

  return (
    <div style={{ fontSize: 10.5, color: "#64748B", fontFamily: "ui-monospace, monospace", marginTop: 2 }}>
      {item.his_item_code}
      {item.his_spec ? ` · ${item.his_spec}` : ""}
    </div>
  );
}

export const AllMappingPanel: React.FC<AllMappingPanelProps> = ({
  selectedDsCode,
  catType,
  refreshTick,
  catalogTypes,
  aiSlotEnabled,
  initialKeyword = "",
  onOpenEdit,
  onFacetsUpdate,
  onMessage,
  onError,
  onChanged,
}) => {
  const [subStatus, setSubStatus] = useState<SubStatus>("all");
  const [matchSource, setMatchSource] = useState("all");
  const [kwDraft, setKwDraft] = useState(initialKeyword);
  const [appliedKw, setAppliedKw] = useState(initialKeyword);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [rows, setRows] = useState<CatalogMappingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const [busy, setBusy] = useState(false);
  const [confirmingKey, setConfirmingKey] = useState("");
  const actionLockRef = useRef(false);

  // Branch A (confirmed) state
  const [detail, setDetail] = useState<ConfirmedMappingDetailRes | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [rulesExpanded, setRulesExpanded] = useState(false);
  const [rematchOpen, setRematchOpen] = useState(false);
  const [rematchLoading, setRematchLoading] = useState(false);
  const [rematchCands, setRematchCands] = useState<SmartCandidate[]>([]);
  const [rematchQueryDraft, setRematchQueryDraft] = useState("");
  const [appliedRematchQuery, setAppliedRematchQuery] = useState("");
  const [rematchSearchNonce, setRematchSearchNonce] = useState(0);
  const [rematchHits, setRematchHits] = useState<StdCatalogItem[]>([]);

  // Branch B (non-confirmed) state
  const [smartRes, setSmartRes] = useState<SmartMapRes | null>(null);
  const [smartLoading, setSmartLoading] = useState(false);
  const [selectedCandIdx, setSelectedCandIdx] = useState(0);
  const [quickQueryDraft, setQuickQueryDraft] = useState("");
  const [appliedQuickQuery, setAppliedQuickQuery] = useState("");
  const [quickSearchNonce, setQuickSearchNonce] = useState(0);
  const [quickHits, setQuickHits] = useState<StdCatalogItem[]>([]);

  // Sync keyword from parent external jumps (focusKeyword / onJumpToAffected / onJumpToMapWithCat)
  useEffect(() => {
    setKwDraft(initialKeyword);
    setAppliedKw(initialKeyword);
    setPage(1);
    setActiveIdx(0);
  }, [initialKeyword]);

  useEffect(() => {
    setPage(1);
    setActiveIdx(0);
  }, [selectedDsCode, catType]);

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
        status: subStatus,
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
        include_facets: needFacets ? "true" : "false",
      });
      if (selectedDsCode) qs.set("source_ds_code", selectedDsCode);
      if (catType) qs.set("catalog_type", catType);
      if (matchSource && matchSource !== "all") qs.set("match_source", matchSource);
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
      setActiveIdx((i) => Math.min(i, Math.max(0, (res.items?.length || 1) - 1)));
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载全部对码记录失败");
    } finally {
      setLoading(false);
    }
  }, [subStatus, selectedDsCode, catType, refreshTick, matchSource, appliedKw, page, pageSize, onFacetsUpdate, onError]);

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

  const selected = rows[activeIdx] || null;
  const isConfirmed = selected?.status === "confirmed";
  const selectedId = selected?.id ?? null;
  const selectedKey = selected
    ? `${selected.source_ds_code}-${selected.catalog_type}-${selected.his_item_code}-${selected.status}`
    : "";

  // Branch A: Fetch confirmed mapping detail (NO auto /smart-map)
  useEffect(() => {
    setRematchOpen(false);
    setRematchCands([]);
    setRematchQueryDraft("");
    setAppliedRematchQuery("");
    setRematchHits([]);
    setRulesExpanded(false);
    if (!selected || !isConfirmed || !selectedId) {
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
  }, [selectedKey, selectedId, isConfirmed, refreshTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Branch A on-demand manual search inside rematch drawer (triggered only by Enter or 查询 button)
  useEffect(() => {
    const q = appliedRematchQuery.trim();
    if (!rematchOpen || !q || !selected) {
      setRematchHits([]);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({
      keyword: q,
      limit: "6",
      catalog_type: selected.canonical_catalog_type || selected.catalog_type,
    });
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

  // Branch B: Auto-fetch /smart-map (top_k: 6) for non-confirmed items
  useEffect(() => {
    setSelectedCandIdx(0);
    setQuickQueryDraft("");
    setAppliedQuickQuery("");
    setQuickHits([]);
    if (!selected || isConfirmed) {
      setSmartRes(null);
      return;
    }
    let cancelled = false;
    setSmartLoading(true);
    void apiFetch<SmartMapRes>("/api/v1/catalog/smart-map", {
      method: "POST",
      body: JSON.stringify({
        his_item_name: selected.his_item_name,
        his_spec: selected.his_spec,
        catalog_type: selected.canonical_catalog_type || selected.catalog_type,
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
  }, [selectedKey, isConfirmed]); // eslint-disable-line react-hooks/exhaustive-deps

  // Branch B manual quick lookup in standard catalog (triggered only by Enter or 查询 button)
  useEffect(() => {
    const q = appliedQuickQuery.trim();
    if (isConfirmed || !q || !selected) {
      setQuickHits([]);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({
      keyword: q,
      limit: "6",
      catalog_type: selected.canonical_catalog_type || selected.catalog_type,
    });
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
  }, [isConfirmed, appliedQuickQuery, quickSearchNonce, selectedKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = useMemo(() => mergeCandidates(smartRes, quickHits), [smartRes, quickHits]);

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

  const handleConfirm = async (
    target: {
      std_code: string;
      insur_code?: string | null;
      item_name: string;
      category_code?: string | null;
      source?: string;
      score?: string;
    },
    triggerKey: string,
    requireConfirm = false
  ) => {
    if (!selected || !target.std_code || actionLockRef.current) return;
    if (
      requireConfirm &&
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
    setConfirmingKey(triggerKey);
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
      onMessage(
        requireConfirm
          ? `已更新主对码：${selected.his_item_code} → ${target.std_code}`
          : `已贯通三码：${selected.his_item_code} → ${target.std_code}` +
              (target.insur_code ? `（自动带出国码 ${target.insur_code}）` : "")
      );
      setRematchOpen(false);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "操作失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
      setConfirmingKey("");
    }
  };

  const handleRevert = async () => {
    if (!selected?.id || actionLockRef.current) return;
    if (
      !window.confirm(
        `确定将「${selected.his_item_name}」退回「待对码」队列吗？退回后对应规则将暂不命中该项目，直至重新确认。`
      )
    ) {
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    setConfirmingKey("revert");
    try {
      await apiFetch("/api/v1/catalog/mappings/batch-revert", {
        method: "POST",
        body: JSON.stringify({ mapping_ids: [selected.id] }),
      });
      onMessage(`已将「${selected.his_item_name}」退回待对码队列`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "退回待对码失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
      setConfirmingKey("");
    }
  };

  const handleDelete = async () => {
    if (!selected?.id || actionLockRef.current) return;
    if (!window.confirm(`确定删除对码记录「${selected.his_item_name} (${selected.his_item_code})」吗？`)) {
      return;
    }
    actionLockRef.current = true;
    setBusy(true);
    setConfirmingKey("delete");
    try {
      await apiFetch(`/api/v1/catalog/mappings/${selected.id}`, { method: "DELETE" });
      onMessage(`已删除对码记录 ${selected.his_item_code}`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败");
    } finally {
      actionLockRef.current = false;
      setBusy(false);
      setConfirmingKey("");
    }
  };

  const curMap = isConfirmed ? detail?.mapping || selected : selected;
  const curCat = (curMap?.canonical_catalog_type || curMap?.catalog_type || "").toLowerCase();
  const catBadge = curMap ? getCatalogBadgeMeta(curMap.canonical_catalog_type, catalogTypes) : null;
  const srcBadge = curMap ? formatMatchSourceLabel(curMap.match_source) : null;
  const effRules = detail?.effective_rules || [];
  const hasPrematch = Boolean(
    selected && !isConfirmed && selected.std_code && selected.match_source !== "unmapped_charge"
  );

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1.14fr 1.06fr",
        gap: 14,
        alignItems: "stretch",
        flex: 1,
        height: "calc(100vh - 232px)",
        minHeight: 460,
        maxHeight: "calc(100vh - 210px)",
        overflow: "hidden",
      }}
    >
      {/* LEFT: All HIS Items Table */}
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
        {/* Header */}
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
            <Layers size={15} color="#0891B2" />
            <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
              全部院内 HIS 项目 ({total.toLocaleString("zh-CN")})
            </strong>
          </div>
          <button
            type="button"
            className="va-btn va-btn-sm"
            disabled={rows.length === 0}
            onClick={() => exportMappingsCsv(rows)}
          >
            <Download size={12} /> 导出当前页 CSV
          </button>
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
              {SUB_STATUS_PILLS.map((sp) => (
                <button
                  key={sp.value}
                  type="button"
                  className={`va-seg-btn ${subStatus === sp.value ? "active-white" : ""}`}
                  style={{ height: 24, fontSize: 11.5, padding: "0 8px" }}
                  onClick={() => {
                    setSubStatus(sp.value);
                    setPage(1);
                    setActiveIdx(0);
                  }}
                >
                  {sp.label}
                </button>
              ))}
            </div>
            <select
              className="select"
              style={{ width: 108, height: 26, fontSize: 11.5, padding: "0 6px" }}
              value={matchSource}
              onChange={(e) => {
                setMatchSource(e.target.value);
                setPage(1);
                setActiveIdx(0);
              }}
            >
              <option value="all">全部来源</option>
              <option value="auto">自动贯通</option>
              <option value="manual">人工审核</option>
              <option value="ai">AI 精排</option>
              <option value="consortium">医共体</option>
            </select>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <div style={{ position: "relative" }}>
              <Search
                size={12}
                color="#94A3B8"
                style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                className="input"
                style={{ width: 200, fontSize: 12, padding: "4px 9px 4px 25px", borderRadius: 8, background: "#FFFFFF" }}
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

        {/* Table */}
        <div style={{ overflowX: "auto", flex: 1, minHeight: 0, overflowY: "auto" }}>
          <table className="va-table">
            <thead>
              <tr>
                <th style={{ width: 58 }}>大类</th>
                <th>院内 HIS 项目</th>
                <th>映射标准 / 匹配进度</th>
                <th style={{ width: 76, textAlign: "right" }}>状态</th>
              </tr>
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    正在加载全部院内项目...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    当前筛选条件下暂无院内对码记录
                  </td>
                </tr>
              ) : (
                rows.map((item, idx) => {
                  const active = idx === activeIdx;
                  const rowConfirmed = item.status === "confirmed";
                  const rowBadge = getCatalogBadgeMeta(item.canonical_catalog_type, catalogTypes);
                  const bridgedCnt = item.bridged_std_codes?.length || 0;
                  const ruleCnt = item.matched_rule_count ?? item.effective_rule_count ?? 0;
                  const pct = Math.round(Number(item.confidence || 0) * 100);
                  const activeBg = rowConfirmed ? "#ECFDF5" : "#FFFBEB";
                  return (
                    <tr
                      key={`${item.source_ds_code}-${item.catalog_type}-${item.his_item_code}`}
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        cursor: "pointer",
                        background: active ? activeBg : undefined,
                      }}
                    >
                      <td>
                        <span className={`pill ${rowBadge.cls}`} style={{ fontSize: 10, padding: "1px 5px" }}>
                          {rowBadge.label}
                        </span>
                      </td>
                      <td style={{ maxWidth: 225 }}>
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
                        {renderLeftSubMeta(item)}
                      </td>
                      <td style={{ maxWidth: 245 }}>
                        {rowConfirmed ? (
                          <>
                            <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                              <span
                                style={{
                                  fontSize: 12,
                                  color: "#0F172A",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  maxWidth: 155,
                                }}
                                title={item.std_name || ""}
                              >
                                {item.std_name || "—"}
                              </span>
                              {bridgedCnt > 0 && (
                                <span
                                  className="pill pill-green"
                                  style={{ fontSize: 9.5, padding: "0 4px", gap: 2 }}
                                  title={`双轨/附加标准码：${(item.bridged_std_codes || []).join(", ")}`}
                                >
                                  <ArrowLeftRight size={9} /> +{bridgedCnt}
                                </span>
                              )}
                              {ruleCnt > 0 && (
                                <span className="pill pill-blue tabular" style={{ fontSize: 9.5, padding: "0 4px" }}>
                                  {ruleCnt} 规则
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
                              title={item.std_code || ""}
                            >
                              {item.std_code || "—"}
                            </div>
                          </>
                        ) : item.std_code && item.match_source !== "unmapped_charge" ? (
                          <>
                            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                              <span
                                className={`va-pill ${pct >= 95 ? "va-pill-cyan" : "va-pill-amber"} tabular`}
                                style={{ fontSize: 10, padding: "0 6px" }}
                              >
                                预匹配 {pct}%
                              </span>
                            </div>
                            <div
                              style={{
                                fontSize: 10.5,
                                color: "#64748B",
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
                          <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                            待匹配
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {rowConfirmed ? (
                          <span className="va-pill va-pill-emerald" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                            已贯通
                          </span>
                        ) : (
                          <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                            待对码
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

      {/* RIGHT: Dual-Dimension Adaptive Detail Panel */}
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
            从左侧选择一条院内 HIS 项目：已对码项展示三码核查与治理视图，待对码项展示智能推荐决策视图
          </div>
        ) : isConfirmed ? (
          /* ==================== BRANCH A: CONFIRMED INSPECTION & GOVERNANCE ==================== */
          <>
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
                    {catBadge && (
                      <span className={`pill ${catBadge.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                        {catBadge.label}
                      </span>
                    )}
                    <span className="va-pill va-pill-emerald" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                      已贯通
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
                        onClick={() => void handleRevert()}
                      >
                        <RotateCcw size={12} /> {confirmingKey === "revert" ? "退回中..." : "退回待对码"}
                      </button>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        disabled={busy}
                        style={{ color: "#DC2626" }}
                        onClick={() => void handleDelete()}
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Tri-code Chain Strip */}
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

              <div style={{ fontSize: 12, color: "#065F46" }}>
                标准名称：<strong>{detail?.std_item?.item_name || curMap.std_name || "—"}</strong>
                <span style={{ marginLeft: 12, color: "#475569" }}>数据源：{curMap.source_ds_code || "DEFAULT"}</span>
              </div>
            </div>

            {/* Category-Specific Fields */}
            {renderCategorySpecificFields(curCat, curMap, detail?.std_item || null)}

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
                    <Sparkles size={13} /> 更换主标准码（按需智能重匹配，需二次确认）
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
                      const key = `rm-q-${it.id}`;
                      return (
                        <div key={key} style={{ background: "#FFFFFF", border: "1px solid #E0F2FE", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 600 }}>{it.item_name}</div>
                            <div style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#64748B" }}>{aligned.std_code}</div>
                          </div>
                          <button
                            type="button"
                            className="va-btn va-btn-sm va-btn-accent"
                            disabled={busy}
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() =>
                              void handleConfirm(
                                { std_code: aligned.std_code, insur_code: aligned.insur_code, item_name: it.item_name, category_code: it.category_code, source: "manual", score: "1.0000" },
                                key,
                                true
                              )
                            }
                          >
                            {confirmingKey === key ? "替换中..." : "替换为此码"}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {rematchLoading ? (
                  <div style={{ fontSize: 12, color: "#64748B", textAlign: "center", padding: 10 }}>正在智能检索候选...</div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    {rematchCands.map((c, idx) => {
                      const aligned = getAlignedTargetCodes(c);
                      const isCurrent = aligned.std_code === curMap.std_code;
                      const key = `rm-c-${idx}`;
                      return (
                        <div key={`${aligned.std_code}-${idx}`} style={{ background: "#FFFFFF", border: isCurrent ? "1px solid #10B981" : "1px solid #E2E8F0", borderRadius: 8, padding: "6px 10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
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
                              onClick={() =>
                                void handleConfirm(
                                  { std_code: aligned.std_code, insur_code: aligned.insur_code, item_name: c.item_name, category_code: c.category_code, source: c.source, score: c.score },
                                  key,
                                  true
                                )
                              }
                            >
                              {confirmingKey === key ? "替换中..." : "确认替换"}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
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
                  暂未关联双轨桥接或附加等价码；如需兼容立项指南新旧码，可点击「维护附加码」或在「双轨标准码桥」配置。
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

            {/* Effective Rules (Collapsible) */}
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
        ) : (
          /* ==================== BRANCH B: TODO / SMART MAPPING DECISION ==================== */
          <>
            <div
              style={{
                padding: "13px 14px",
                borderRadius: 11,
                background: "#FFFBEB",
                border: "1px solid #FDE68A",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {catBadge && (
                      <span className={`pill ${catBadge.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                        {catBadge.label}
                      </span>
                    )}
                    <span className="va-pill va-pill-amber" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                      待对码
                    </span>
                    {srcBadge && (
                      <span className={`va-pill ${srcBadge.cls}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                        {srcBadge.label}
                      </span>
                    )}
                    <span style={{ fontSize: 11, color: "#92400E" }}>数据源：{curMap.source_ds_code || "DEFAULT"}</span>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", marginTop: 5 }}>
                    {curMap.his_item_name}
                    {curMap.his_spec && (
                      <span style={{ fontSize: 12, fontWeight: 500, color: "#475569", marginLeft: 6 }}>
                        {curMap.his_spec}
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 11.5, fontFamily: "ui-monospace, monospace", color: "#64748B", marginTop: 2 }}>
                    HIS 编码：{curMap.his_item_code}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 5 }}>
                  <button type="button" className="va-btn va-btn-sm" onClick={() => onOpenEdit(curMap)}>
                    <Edit3 size={12} /> 编辑
                  </button>
                  {curMap.id !== null && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      disabled={busy}
                      style={{ color: "#DC2626" }}
                      onClick={() => void handleDelete()}
                    >
                      <Trash2 size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Prematch quick adopt bar */}
              {hasPrematch && curMap.std_code && (
                <div
                  style={{
                    background: "#FFFFFF",
                    border: "1px solid #FCD34D",
                    borderRadius: 8,
                    padding: "8px 10px",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0, fontSize: 12 }}>
                    <span style={{ color: "#B45309", fontWeight: 700, marginRight: 6 }}>
                      已有预匹配 ({Math.round(Number(curMap.confidence || 0) * 100)}%)
                    </span>
                    <strong style={{ color: "#0F172A" }}>{curMap.std_name || curMap.std_code}</strong>
                    <span style={{ marginLeft: 6, fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#64748B" }}>
                      {curMap.std_code}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    disabled={busy}
                    onClick={() =>
                      void handleConfirm(
                        {
                          std_code: curMap.std_code!,
                          insur_code: curMap.insur_code,
                          item_name: curMap.std_name || curMap.std_code!,
                          category_code: curMap.std_category_code,
                          source: curMap.match_source || "auto_prematch",
                          score: curMap.confidence || "1.0000",
                        },
                        "prematch"
                      )
                    }
                  >
                    <CheckCircle2 size={12} />
                    {confirmingKey === "prematch" ? "确认中..." : "直接采纳"}
                  </button>
                </div>
              )}
            </div>

            {/* Category-Specific Fields */}
            {renderCategorySpecificFields(curCat, curMap, null)}

            {/* Smart Recommendation Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
                智能推荐候选 · Top 6
              </strong>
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
                {aiSlotEnabled ? "AI 语义精排" : "PG 规则召回"}
              </span>
            </div>

            {/* Manual Lookup */}
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <div style={{ position: "relative", flex: 1 }}>
                <Search size={12} color="#94A3B8" style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)" }} />
                <input
                  className="input"
                  style={{ width: "100%", paddingLeft: 28, fontSize: 12, borderRadius: 8 }}
                  value={quickQueryDraft}
                  onChange={(e) => setQuickQueryDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      applyQuickSearch();
                    }
                  }}
                  placeholder="找不到？直接输入国家码、系统码或名称，回车查询"
                />
              </div>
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
              <div style={{ padding: 28, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>
                正在召回智能候选...
              </div>
            ) : candidates.length === 0 ? (
              <div style={{ padding: 22, border: "1px dashed #CBD5E1", borderRadius: 10, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>
                暂无自动推荐候选，请在上方搜索框手动检索标准目录
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                {candidates.slice(0, 6).map((c, idx) => {
                  const chosen = idx === selectedCandIdx || (!candidates[selectedCandIdx] && idx === 0);
                  const pct = (Number(c.score || 0) * 100).toFixed(1);
                  const isAi =
                    c.source?.toLowerCase().includes("ai") || c.source?.toLowerCase().includes("rerank");
                  const btnKey = `cand:${idx}`;
                  const ruleCnt = c.matched_rule_count ?? c.effective_rule_count ?? 0;
                  const bridgeCnt = c.bridged_std_codes?.length || 0;
                  const groupCnt = c.item_group_count || 0;
                  return (
                    <div
                      key={`${c.std_code}-${c.insur_code}-${idx}`}
                      onClick={() => setSelectedCandIdx(idx)}
                      style={{
                        border: chosen ? "1.5px solid #0891B2" : "1px solid #E6EAF2",
                        background: chosen ? "#F8FEFF" : "#FFFFFF",
                        borderRadius: 11,
                        padding: "10px 13px",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <span
                            className={`va-pill ${
                              c.source === "consortium_golden"
                                ? "va-pill-emerald"
                                : isAi
                                  ? "va-pill-amber"
                                  : "va-pill-sky"
                            }`}
                            style={{ fontSize: 10.5, padding: "2px 7px" }}
                          >
                            {c.source === "consortium_golden"
                              ? `医共体已确认${c.source_org_name ? `(${c.source_org_name})` : ""}`
                              : c.source === "manual_search"
                                ? "手动检索"
                                : isAi
                                  ? "✦ AI 语义精排"
                                  : "PG 模糊召回"}{" "}
                            {pct}%{idx === 0 ? " · Top-1" : ""}
                          </span>
                          <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#475569" }}>
                            {curCat === "material" && c.insur_code
                              ? `C码 ${c.insur_code}`
                              : c.std_code || "—"}
                            {curCat !== "material" && c.insur_code ? ` · 医保 ${c.insur_code}` : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          className={`va-btn va-btn-sm ${chosen ? "va-btn-accent" : ""}`}
                          disabled={busy}
                          style={{ height: 26, fontSize: 11.5 }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (actionLockRef.current || busy) return;
                            setSelectedCandIdx(idx);
                            void handleConfirm(c, btnKey);
                          }}
                        >
                          {confirmingKey === btnKey ? "确认中..." : chosen ? "确认对码" : "选定并确认"}
                        </button>
                      </div>

                      <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>
                        {c.item_name}
                        {c.spec && (
                          <span style={{ fontSize: 12, fontWeight: 500, color: "#64748B", marginLeft: 6 }}>
                            {c.spec}
                          </span>
                        )}
                      </div>

                      {/* Category-tailored candidate metadata */}
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
                        {curCat === "drug" && (
                          <>
                            {c.generic_name && (
                              <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "0 6px" }}>
                                通用名：{c.generic_name}
                              </span>
                            )}
                            {c.dosage_form && (
                              <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "0 6px" }}>
                                剂型：{c.dosage_form}
                              </span>
                            )}
                            {c.spec && (
                              <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "0 6px" }}>
                                规格：{c.spec}
                              </span>
                            )}
                          </>
                        )}
                        {curCat === "charge" && (
                          <>
                            {ruleCnt > 0 && (
                              <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                                命中 {ruleCnt} 条规则
                              </span>
                            )}
                            {bridgeCnt > 0 && (
                              <span className="pill pill-green" style={{ fontSize: 10.5, padding: "0 6px" }}>
                                ↔ 双轨桥 +{bridgeCnt}
                              </span>
                            )}
                            {groupCnt > 0 && (
                              <span className="pill pill-purple" style={{ fontSize: 10.5, padding: "0 6px" }}>
                                分组 {groupCnt}
                              </span>
                            )}
                          </>
                        )}
                        {curCat === "material" && (
                          <>
                            {(c.insur_code || c.std_code) && (
                              <span className="pill pill-amber" style={{ fontSize: 10.5, padding: "0 6px", fontFamily: "ui-monospace, monospace" }}>
                                C码 {c.insur_code || c.std_code}
                              </span>
                            )}
                            {c.spec && (
                              <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "0 6px" }}>
                                规格：{c.spec}
                              </span>
                            )}
                          </>
                        )}
                        {(curCat === "disease" || curCat === "operation") && c.category_name && (
                          <span className={`pill ${curCat === "disease" ? "pill-red" : "pill-purple"}`} style={{ fontSize: 10.5, padding: "0 6px" }}>
                            {c.category_name}
                          </span>
                        )}
                        {curCat !== "charge" && ruleCnt > 0 && (
                          <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                            已绑 {ruleCnt} 条规则
                          </span>
                        )}
                        {(c.match_reasons || []).map((r) => (
                          <span
                            key={r}
                            className={`va-pill ${r.includes("差异") ? "va-pill-slate" : "va-pill-emerald"}`}
                            style={{ fontSize: 10.5, padding: "1px 7px" }}
                          >
                            {r.includes("差异") ? r : `✓ ${r}`}
                          </span>
                        ))}
                      </div>

                      {/* Rule preview for selected candidate */}
                      {chosen && (c.matched_rules_preview?.length || 0) > 0 && (
                        <div
                          style={{
                            marginTop: 2,
                            borderTop: "1px dashed #BAE6FD",
                            paddingTop: 6,
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          <div style={{ fontSize: 10.5, color: "#0369A1", fontWeight: 700 }}>关联生效规则预览：</div>
                          {(c.matched_rules_preview || []).slice(0, 3).map((rp) => {
                            const sm = SEV_META[rp.severity] || SEV_META.info;
                            return (
                              <div key={rp.rule_id} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5 }}>
                                <span className={`pill ${sm.cls}`} style={{ fontSize: 10, padding: "0 5px" }}>{sm.label}</span>
                                <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#2563EB" }}>[{rp.rule_code}]</span>
                                <span style={{ color: "#334155", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{rp.rule_name}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
