import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  ArrowRight,
  Check,
  Copy,
  Database,
  Edit3,
  Eye,
  FolderTree,
  Layers,
  List,
  Plus,
  RotateCcw,
  Search,
  Settings2,
  Upload,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { CatalogTypeManager } from "./CatalogTypeManager";
import { CategoryCreateDrawer, CategoryKindType } from "./CategoryCreateDrawer";
import { CategoryGovernanceHub } from "./CategoryGovernanceHub";
import { StdCodeBridgeManager } from "./StdCodeBridgeManager";
import {
  BUILTIN_CATALOG_TYPE_ITEMS,
  CatalogTargetTypeItem,
  DRUG_SUBSCOPES,
  FORM_CATALOG_OPTIONS,
  formatInsurClassBadge,
  getAlignedTargetCodes,
  getCatalogBadgeMeta,
  ImportTargetType,
  INSUR_CLASS_OPTIONS,
  StdCatalogItem,
  StdCategoryItem
} from "./catalogTypes";
import "./stdCodeManager.css";

interface StdCodeManagerProps {
  initialView?: "list" | "cat" | "bridge" | "types";
  readOnly?: boolean;
  refreshTick: number;
  catalogTypes?: CatalogTargetTypeItem[];
  onOpenImport: (target: Exclude<ImportTargetType, "his">) => void;
  onOpenRuleGroups?: () => void;
  onJumpToMapWithCat: (catCode: string, mode: "std" | "his_fee", catalogType?: string) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

function mapCatToImportTarget(cat: string): Exclude<ImportTargetType, "his"> {
  if (cat === "herb_yb") return "std_herb";
  if (cat === "drug" || cat === "drug_yb") return "std_drug";
  if (cat === "material") return "std_material";
  if (cat === "disease") return "std_disease";
  if (cat === "operation") return "std_operation";
  return "std_charge";
}

function pillToDotColor(cls: string): string {
  switch (cls) {
    case "pill-blue":
      return "#2563EB";
    case "pill-amber":
      return "#D97706";
    case "pill-green":
      return "#059669";
    case "pill-red":
      return "#DC2626";
    case "pill-purple":
      return "#7C3AED";
    default:
      return "#64748B";
  }
}

function fmtPrice(raw?: string | null): { text: string; empty: boolean; rawTitle: string } {
  const s = String(raw ?? "").trim();
  if (!s) return { text: "—", empty: true, rawTitle: "" };
  const n = Number(s);
  if (!Number.isFinite(n) || n === 0) {
    return { text: "—", empty: true, rawTitle: s ? `原始值: ${s}` : "" };
  }
  const fixed = n.toFixed(4);
  const trimmed = fixed.replace(/(\.\d{2}\d*?)0+$/, "$1").replace(/\.$/, "");
  const parts = trimmed.split(".");
  const dec = (parts[1] || "").padEnd(2, "0");
  const intPart = Number(parts[0]).toLocaleString("en-US");
  return {
    text: `¥${intPart}.${dec}`,
    empty: false,
    rawTitle: `原始参考限价: ${s}`
  };
}

function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return Promise.resolve(false);
  if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackExecCopy(text));
  }
  return Promise.resolve(fallbackExecCopy(text));
}

function fallbackExecCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export const StdCodeManager: React.FC<StdCodeManagerProps> = ({
  initialView = "list",
  readOnly = false,
  refreshTick,
  catalogTypes,
  onOpenImport,
  onOpenRuleGroups,
  onJumpToMapWithCat,
  onMessage,
  onError,
  onChanged
}) => {
  const activeCatalogTypes = useMemo<CatalogTargetTypeItem[]>(() => {
    const source = catalogTypes && catalogTypes.length > 0 ? catalogTypes : BUILTIN_CATALOG_TYPE_ITEMS;
    return source.filter((t) => t.is_active !== false);
  }, [catalogTypes]);

  const activeTypeOptions = useMemo(
    () =>
      catalogTypes && catalogTypes.length > 0
        ? activeCatalogTypes.map((t) => ({ value: t.code, label: t.label }))
        : FORM_CATALOG_OPTIONS,
    [catalogTypes, activeCatalogTypes]
  );

  const stdFormTypeOptions = useMemo(
    () => [
      ...activeTypeOptions,
      ...(activeTypeOptions.some((o) => o.value === "drug")
        ? [
            { value: "drug_yb", label: "医保药品 (drug_yb)" },
            { value: "herb_yb", label: "中药饮片 (herb_yb)" }
          ]
        : [])
    ],
    [activeTypeOptions]
  );

  const kpiStats = useMemo(() => {
    let hasStdSum = false;
    let totalStd = 0;
    let hasMapSum = false;
    let totalMap = 0;
    for (const t of activeCatalogTypes) {
      if (typeof t.std_item_count === "number" && Number.isFinite(t.std_item_count)) {
        hasStdSum = true;
        totalStd += t.std_item_count;
      }
      if (typeof t.mapping_count === "number" && Number.isFinite(t.mapping_count)) {
        hasMapSum = true;
        totalMap += t.mapping_count;
      }
    }
    return { hasStdSum, totalStd, hasMapSum, totalMap };
  }, [activeCatalogTypes]);

  const [viewMode, setViewMode] = useState<"list" | "cat" | "bridge" | "types">(initialView);
  const [catFilter, setCatFilter] = useState("");
  const [drugScope, setDrugScope] = useState("all");
  const [kw, setKw] = useState("");
  const [appliedKw, setAppliedKw] = useState("");
  const [missingInsur, setMissingInsur] = useState(false);
  const [includeInactive, setIncludeInactive] = useState(false);

  const [items, setItems] = useState<StdCatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);

  // Copy feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Detail Slide-Over Drawer
  const [detailItem, setDetailItem] = useState<StdCatalogItem | null>(null);

  // Edit / Create StdItem Slide-Over Drawer
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StdCatalogItem | null>(null);
  const [fCatType, setFCatType] = useState("drug");
  const [fStdCode, setFStdCode] = useState("");
  const [fInsurCode, setFInsurCode] = useState("");
  const [fName, setFName] = useState("");
  const [fGeneric, setFGeneric] = useState("");
  const [fSpec, setFSpec] = useState("");
  const [fUnit, setFUnit] = useState("");
  const [fPrice, setFPrice] = useState("0");
  const [fCategory, setFCategory] = useState("");
  const [fInsurClass, setFInsurClass] = useState("");
  const [fScope, setFScope] = useState("");
  const [fActive, setFActive] = useState(true);
  const [fSyncMaps, setFSyncMaps] = useState(true);
  const [saving, setSaving] = useState(false);

  // Category Drawer (used when toggled into lightweight category-rule view)
  const [drawerCfg, setDrawerCfg] = useState<{
    open: boolean;
    mode: "create" | "edit";
    editNode: StdCategoryItem | null;
    defaultCatType: string;
    defaultParentCode: string;
    defaultKind?: CategoryKindType;
  }>({
    open: false,
    mode: "create",
    editNode: null,
    defaultCatType: "charge",
    defaultParentCode: ""
  });

  const handleCopy = useCallback(
    async (e: React.MouseEvent, key: string, value: string, label: string) => {
      e.stopPropagation();
      const ok = await copyTextSafe(value);
      if (ok) {
        setCopiedKey(key);
        onMessage(`已复制${label}：${value}`);
        window.setTimeout(() => {
          setCopiedKey((cur) => (cur === key ? null : cur));
        }, 1500);
      } else {
        onError("当前环境不支持自动复制，请手动选择复制");
      }
    },
    [onMessage, onError]
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize)
      });
      if (catFilter) qs.set("catalog_type", catFilter);
      if ((!catFilter || catFilter === "drug") && drugScope !== "all") {
        qs.set("drug_scope", drugScope);
      }
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());
      if (missingInsur) qs.set("missing_insur", "true");
      if (includeInactive) qs.set("include_inactive", "true");
      const res = await apiFetch<{ total: number; items: StdCatalogItem[] }>(
        `/api/v1/catalog/std-items?${qs.toString()}`
      );
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载国家编码库失败");
    } finally {
      setLoading(false);
    }
  }, [catFilter, drugScope, appliedKw, missingInsur, includeInactive, page, pageSize, onError]);

  useEffect(() => {
    setViewMode(initialView);
    setPage(1);
  }, [initialView]);

  useEffect(() => {
    if (viewMode === "list") {
      void loadList();
    }
  }, [viewMode, loadList, refreshTick]);

  // Escape closes top-most slide-over drawer
  useEffect(() => {
    if (!modalOpen && !detailItem) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (modalOpen) setModalOpen(false);
        else if (detailItem) setDetailItem(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalOpen, detailItem]);

  const hasActiveFilter = Boolean(
    catFilter || drugScope !== "all" || kw.trim() || appliedKw.trim() || missingInsur || includeInactive
  );

  const resetFilters = () => {
    setCatFilter("");
    setDrugScope("all");
    setKw("");
    setAppliedKw("");
    setMissingInsur(false);
    setIncludeInactive(false);
    setPage(1);
  };

  const openCreateModal = () => {
    setEditing(null);
    setFCatType(catFilter || "charge");
    setFStdCode("");
    setFInsurCode("");
    setFName("");
    setFGeneric("");
    setFSpec("");
    setFUnit("");
    setFPrice("0");
    setFCategory("");
    setFInsurClass("");
    setFScope("");
    setFActive(true);
    setFSyncMaps(true);
    setModalOpen(true);
  };

  const openEditModal = (it: StdCatalogItem) => {
    const aligned = getAlignedTargetCodes(it);
    setEditing(it);
    setFCatType(it.catalog_type || "charge");
    setFStdCode(aligned.std_code || it.std_code);
    setFInsurCode(aligned.insur_code || it.insur_code || "");
    setFName(it.item_name || "");
    setFGeneric(it.generic_name || "");
    setFSpec(it.spec || "");
    setFUnit(it.unit || "");
    setFPrice(it.ref_price || "0");
    setFCategory(it.category_code || "");
    setFInsurClass(String((it.attributes as Record<string, unknown> | undefined)?.insur_class || ""));
    setFScope(it.limit_scope_text || "");
    setFActive(it.is_active !== false);
    setFSyncMaps(true);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const effStd = fStdCode.trim() || fInsurCode.trim();
    if (!effStd || !fName.trim()) {
      onError("请填写编码和标准名称");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        catalog_type: fCatType,
        std_code: effStd,
        insur_code: fInsurCode.trim() || null,
        item_name: fName.trim(),
        generic_name: fGeneric.trim() || null,
        spec: fSpec.trim() || null,
        unit: fUnit.trim() || null,
        ref_price: fPrice.trim() || "0",
        category_code: fCategory.trim() || null,
        insur_class: fInsurClass || null,
        limit_scope_text: fScope.trim() || null,
        is_active: fActive,
        sync_mappings: editing ? fSyncMaps : false
      };
      if (editing) {
        const res = await apiFetch<{ synced_mappings?: number }>(`/api/v1/catalog/std-items/${editing.id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        const synced = res.synced_mappings || 0;
        onMessage(
          `已更新国家编码「${effStd}」` +
            (synced > 0 ? `，已联动刷新 ${synced} 条院内 HIS 对码` : "")
        );
      } else {
        await apiFetch(`/api/v1/catalog/std-items`, {
          method: "POST",
          body: JSON.stringify(payload)
        });
        onMessage(`已新增国家编码「${effStd}」`);
      }
      setModalOpen(false);
      setDetailItem(null);
      onChanged();
      void loadList();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存编码失败");
    } finally {
      setSaving(false);
    }
  };

  const detailAligned = detailItem ? getAlignedTargetCodes(detailItem) : null;
  const detailBadge = detailItem ? getCatalogBadgeMeta(detailItem.catalog_type, catalogTypes) : null;
  const detailInsurCode = detailAligned?.insur_code || detailItem?.insur_code || "";
  const detailStdCode = detailAligned?.std_code || detailItem?.std_code || "";
  const detailPrice = detailItem ? fmtPrice(detailItem.ref_price) : null;
  const detailInsurBadge = detailItem
    ? formatInsurClassBadge(detailItem.attributes as Record<string, unknown> | undefined)
    : null;

  return (
    <div className="va-nc-shell">
      {/* Two-Tier Hero Header Card */}
      <div className="va-nc-hero">
        <div className="va-nc-hero-top">
          <div className="va-nc-hero-brand">
            <div className="va-nc-hero-icon" aria-hidden="true">
              <Database size={19} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="va-nc-hero-title-row">
                <h2 className="va-nc-hero-title">国家编码库</h2>
                <span className="va-nc-hero-badge">国家 / 省医保标准目录</span>
                {readOnly && (
                  <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                    只读查阅
                  </span>
                )}
              </div>
              <p className="va-nc-hero-desc">
                统一维护国家医保编码、规则归并码、参考限价、分类树与新旧码桥接；点击表格行可查看完整档案并跳转关联对码。
              </p>
            </div>
          </div>

          <div className="va-nc-hero-actions">
            {onOpenRuleGroups && (
              <button
                type="button"
                className="va-nc-btn va-nc-btn-soft"
                onClick={onOpenRuleGroups}
                title="专项分组已归属合规规则引擎"
              >
                <Layers size={14} />
                专项分组
                <ArrowRight size={13} />
              </button>
            )}
            {!readOnly && viewMode !== "types" && (
              <>
                <button
                  type="button"
                  className="va-nc-btn"
                  onClick={() => onOpenImport(mapCatToImportTarget(catFilter))}
                >
                  <Upload size={14} />
                  批量导入
                </button>
                <button type="button" className="va-nc-btn va-nc-btn-primary" onClick={openCreateModal}>
                  <Plus size={14} />
                  新增国家编码
                </button>
              </>
            )}
          </div>
        </div>

        {/* Underline Sub-View Tabs */}
        <div className="va-nc-tabs" role="tablist" aria-label="国家编码库视图切换">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "list"}
            className={`va-nc-tab ${viewMode === "list" ? "active" : ""}`}
            onClick={() => setViewMode("list")}
          >
            <List size={14} />
            编码列表
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "cat"}
            className={`va-nc-tab ${viewMode === "cat" ? "active" : ""}`}
            onClick={() => setViewMode("cat")}
          >
            <FolderTree size={14} />
            分类树与规则
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "bridge"}
            className={`va-nc-tab ${viewMode === "bridge" ? "active" : ""}`}
            onClick={() => setViewMode("bridge")}
          >
            <ArrowLeftRight size={14} />
            新旧码桥接
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "types"}
            className={`va-nc-tab ${viewMode === "types" ? "active" : ""}`}
            onClick={() => setViewMode("types")}
          >
            <Settings2 size={14} />
            目录大类设置
          </button>
        </div>
      </div>

      {/* Sub-views */}
      {viewMode === "bridge" ? (
        <StdCodeBridgeManager
          refreshTick={refreshTick}
          onMessage={onMessage}
          onError={onError}
          onChanged={onChanged}
        />
      ) : viewMode === "types" ? (
        <CatalogTypeManager
          refreshTick={refreshTick}
          onMessage={onMessage}
          onError={onError}
          onChanged={onChanged}
        />
      ) : viewMode === "cat" ? (
        <CategoryGovernanceHub
          catType={catFilter}
          refreshTick={refreshTick}
          onOpenCreateDrawer={(opts) =>
            setDrawerCfg({
              open: true,
              mode: opts.mode,
              editNode: opts.editNode || null,
              defaultCatType: opts.defaultCatType || catFilter || "charge",
              defaultParentCode: opts.defaultParentCode || "",
              defaultKind: opts.defaultKind
            })
          }
          onJumpToMapWithCat={onJumpToMapWithCat}
          onMessage={onMessage}
          onError={onError}
        />
      ) : (
        <>
          {/* Interactive Category KPI Tile Strip */}
          <div className="va-nc-cat-strip" aria-label="目录大类快捷筛选">
            <button
              type="button"
              className={`va-nc-cat-tile ${catFilter === "" ? "active" : ""}`}
              onClick={() => {
                setCatFilter("");
                setPage(1);
              }}
            >
              <div className="va-nc-cat-tile-top">
                <span className="va-nc-cat-label">
                  <span className="va-nc-cat-dot" style={{ background: "#0891B2" }} />
                  全部目录
                </span>
              </div>
              <div className="va-nc-cat-count">
                {kpiStats.hasStdSum ? kpiStats.totalStd.toLocaleString() : total.toLocaleString()}
              </div>
              <div className="va-nc-cat-meta">
                {kpiStats.hasMapSum
                  ? `已对码 ${kpiStats.totalMap.toLocaleString()} 条`
                  : `${activeCatalogTypes.length} 个启用大类`}
              </div>
            </button>

            {activeCatalogTypes.map((t) => {
              const isAct = catFilter === t.code;
              const stdCount =
                typeof t.std_item_count === "number" && Number.isFinite(t.std_item_count)
                  ? t.std_item_count.toLocaleString()
                  : "—";
              const metaParts: string[] = [];
              if (typeof t.mapping_count === "number" && Number.isFinite(t.mapping_count)) {
                metaParts.push(`对码 ${t.mapping_count.toLocaleString()}`);
              }
              if (typeof t.category_count === "number" && Number.isFinite(t.category_count)) {
                metaParts.push(`分类 ${t.category_count.toLocaleString()}`);
              }
              const metaText = metaParts.length > 0 ? metaParts.join(" · ") : t.code;
              return (
                <button
                  key={t.code}
                  type="button"
                  className={`va-nc-cat-tile ${isAct ? "active" : ""}`}
                  onClick={() => {
                    setCatFilter(isAct ? "" : t.code);
                    if (!isAct && t.code !== "drug") {
                      setDrugScope("all");
                    }
                    setPage(1);
                  }}
                >
                  <div className="va-nc-cat-tile-top">
                    <span className="va-nc-cat-label" title={t.label}>
                      <span
                        className="va-nc-cat-dot"
                        style={{ background: pillToDotColor(t.pill_cls) }}
                      />
                      {t.short_label || t.label}
                    </span>
                  </div>
                  <div className="va-nc-cat-count">{stdCount}</div>
                  <div className="va-nc-cat-meta" title={t.description || metaText}>
                    {metaText}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Enhanced Filter Toolbar */}
          <div className="va-nc-toolbar">
            <div className="va-nc-toolbar-left">
              <div className="va-nc-search">
                <span className="va-nc-search-icon" aria-hidden="true">
                  <Search size={14} />
                </span>
                <input
                  className="va-nc-search-input"
                  value={kw}
                  onChange={(e) => setKw(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setPage(1);
                      setAppliedKw(kw);
                    }
                  }}
                  placeholder="搜国家编码 / 名称 / 归并码 (Enter)"
                />
                {kw && (
                  <button
                    type="button"
                    className="va-nc-search-clear"
                    aria-label="清空搜索"
                    onClick={() => {
                      setKw("");
                      setAppliedKw("");
                      setPage(1);
                    }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              <button
                type="button"
                className="va-nc-btn va-nc-btn-soft"
                onClick={() => {
                  setPage(1);
                  setAppliedKw(kw);
                }}
              >
                查询
              </button>

              {(!catFilter || catFilter === "drug") && (
                <div className="va-nc-seg" role="group" aria-label="药品子范围">
                  <button
                    type="button"
                    className={`va-nc-seg-btn ${drugScope === "all" ? "active" : ""}`}
                    onClick={() => {
                      setDrugScope("all");
                      setPage(1);
                    }}
                  >
                    全部药品
                  </button>
                  {DRUG_SUBSCOPES.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      className={`va-nc-seg-btn ${drugScope === s.code ? "active" : ""}`}
                      onClick={() => {
                        setDrugScope(s.code);
                        setPage(1);
                      }}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              )}

              <button
                type="button"
                className={`va-nc-filter-chip ${missingInsur ? "active-amber" : ""}`}
                onClick={() => {
                  setMissingInsur((v) => !v);
                  setPage(1);
                }}
              >
                仅看未绑国家码
              </button>

              <button
                type="button"
                className={`va-nc-filter-chip ${includeInactive ? "active-slate" : ""}`}
                onClick={() => {
                  setIncludeInactive((v) => !v);
                  setPage(1);
                }}
              >
                含已废止国码
              </button>

              {hasActiveFilter && (
                <button
                  type="button"
                  className="va-nc-btn va-nc-btn-ghost va-nc-btn-sm"
                  onClick={resetFilters}
                >
                  <RotateCcw size={12} />
                  重置
                </button>
              )}
            </div>

            <div className="va-nc-result-meta">
              {loading ? (
                <span>加载中...</span>
              ) : (
                <span>
                  共 <strong>{total.toLocaleString()}</strong> 条记录
                </span>
              )}
            </div>
          </div>

          {/* Ledger Table Card */}
          <div className="va-nc-table-card">
            <div className="va-nc-table-wrap">
              <table className={`va-nc-table ${loading ? "is-loading" : ""}`}>
                <thead>
                  <tr>
                    <th>大类</th>
                    <th>国家医保编码</th>
                    <th>标准名称 / 规格</th>
                    <th style={{ textAlign: "right" }}>参考限价</th>
                    <th>控费分类 / 规则</th>
                    <th>对接院内 / 状态</th>
                    <th style={{ textAlign: "right" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {items.length === 0 ? (
                    <tr>
                      <td colSpan={7}>
                        <div className="va-nc-empty">
                          <div className="va-nc-empty-icon">
                            <Database size={20} />
                          </div>
                          <div style={{ fontWeight: 600, color: "#334155", fontSize: 13.5 }}>
                            {loading ? "正在查询国家编码库..." : "暂无匹配的编码记录"}
                          </div>
                          <div style={{ fontSize: 12 }}>
                            可尝试清空筛选条件{!readOnly ? "，或点击右上角「批量导入 / 新增国家编码」" : ""}
                          </div>
                          {hasActiveFilter && (
                            <button
                              type="button"
                              className="va-nc-btn va-nc-btn-sm"
                              onClick={resetFilters}
                              style={{ marginTop: 4 }}
                            >
                              <RotateCcw size={12} />
                              重置全部筛选
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    items.map((it) => {
                      const aligned = getAlignedTargetCodes(it);
                      const badge = getCatalogBadgeMeta(it.catalog_type, catalogTypes);
                      const dispInsur = aligned.insur_code || it.insur_code || "";
                      const dispStd = aligned.std_code || it.std_code || "";
                      const showMergeCode = Boolean(dispStd && dispStd !== dispInsur);
                      const price = fmtPrice(it.ref_price);
                      const insurBadge = formatInsurClassBadge(it.attributes as Record<string, unknown> | undefined);
                      const copyKeyPrimary = `insur-${it.id}`;
                      const copyKeyMerge = `std-${it.id}`;
                      const subMeta = [it.spec, it.unit, it.manufacturer].filter(Boolean).join(" · ");

                      return (
                        <tr
                          key={it.id}
                          className={`va-nc-row ${it.is_active === false ? "va-nc-row-inactive" : ""}`}
                          onClick={() => setDetailItem(it)}
                        >
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                              <span className={`pill ${badge.cls}`} style={{ fontSize: 11 }}>
                                {badge.label}
                              </span>
                              {insurBadge && (
                                <span className={`pill ${insurBadge.cls}`} style={{ fontSize: 10 }}>
                                  {insurBadge.label}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="va-nc-code-cell">
                              {dispInsur ? (
                                <div className="va-nc-code-primary">
                                  <span>{dispInsur}</span>
                                  <button
                                    type="button"
                                    className={`va-nc-copy-btn ${copiedKey === copyKeyPrimary ? "copied" : ""}`}
                                    title="复制国家医保编码"
                                    aria-label="复制国家医保编码"
                                    onClick={(e) => void handleCopy(e, copyKeyPrimary, dispInsur, "国家医保编码")}
                                  >
                                    {copiedKey === copyKeyPrimary ? <Check size={12} /> : <Copy size={12} />}
                                  </button>
                                </div>
                              ) : (
                                <div>
                                  <span className="pill pill-red" style={{ fontSize: 10.5 }}>
                                    未绑定国码
                                  </span>
                                </div>
                              )}
                              {showMergeCode && (
                                <div className="va-nc-code-sub">
                                  <span className="va-nc-code-sub-tag">归并码</span>
                                  <span>{dispStd}</span>
                                  <button
                                    type="button"
                                    className={`va-nc-copy-btn ${copiedKey === copyKeyMerge ? "copied" : ""}`}
                                    title="复制规则归并码"
                                    aria-label="复制规则归并码"
                                    onClick={(e) => void handleCopy(e, copyKeyMerge, dispStd, "规则归并码")}
                                  >
                                    {copiedKey === copyKeyMerge ? <Check size={11} /> : <Copy size={11} />}
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                          <td style={{ maxWidth: 320 }}>
                            <div className="va-nc-item-name">{it.item_name}</div>
                            {subMeta && <div className="va-nc-item-meta">{subMeta}</div>}
                          </td>
                          <td style={{ textAlign: "right" }}>
                            <span
                              className={`va-nc-price ${price.empty ? "va-nc-price-empty" : ""}`}
                              title={price.rawTitle}
                            >
                              {price.text}
                            </span>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 12, color: it.category_name || it.category_code ? "#1e293b" : "#94a3b8" }}>
                                {it.category_name || it.category_code || "—"}
                              </span>
                              {(it.effective_rule_count || 0) > 0 && (
                                <span className="va-nc-rule-chip">
                                  {it.effective_rule_count} 规则
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <span
                                className="tabular"
                                style={{
                                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                                  fontSize: 12,
                                  color: (it.his_mapped_count || 0) > 0 ? "#0f172a" : "#94a3b8"
                                }}
                              >
                                {it.his_mapped_count || 0} 条
                              </span>
                              <span
                                className={`va-nc-status-pill ${
                                  it.is_active === false ? "is-inactive" : "is-active"
                                }`}
                              >
                                <span className="va-nc-status-dot" />
                                {it.is_active === false ? "已废止" : "启用中"}
                              </span>
                            </div>
                          </td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <div className="va-nc-row-actions">
                              <button
                                type="button"
                                className="va-nc-btn va-nc-btn-ghost va-nc-btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailItem(it);
                                }}
                              >
                                <Eye size={12.5} />
                                详情
                              </button>
                              {!readOnly && (
                                <button
                                  type="button"
                                  className="va-nc-btn va-nc-btn-sm"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    openEditModal(it);
                                  }}
                                >
                                  <Edit3 size={12} />
                                  编辑
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="va-nc-pager">
              <PaginationBar
                total={total}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={(sz) => {
                  setPageSize(sz);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </>
      )}

      {/* Detail Slide-Over Drawer */}
      {detailItem && detailBadge && detailPrice && (
        <div className="va-nc-drawer-backdrop" onClick={() => setDetailItem(null)}>
          <aside
            className="va-nc-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="国家编码详情"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="va-nc-drawer-hdr">
              <div style={{ minWidth: 0 }}>
                <h3 className="va-nc-drawer-title">{detailItem.item_name}</h3>
                <div className="va-nc-drawer-sub">
                  <span className={`pill ${detailBadge.cls}`} style={{ fontSize: 11 }}>
                    {detailBadge.label}
                  </span>
                  {detailInsurBadge && (
                    <span className={`pill ${detailInsurBadge.cls}`} style={{ fontSize: 10.5 }}>
                      {detailInsurBadge.label}
                    </span>
                  )}
                  <span
                    className={`va-nc-status-pill ${
                      detailItem.is_active === false ? "is-inactive" : "is-active"
                    }`}
                  >
                    <span className="va-nc-status-dot" />
                    {detailItem.is_active === false ? "已废止" : "启用中"}
                  </span>
                  <span style={{ fontFamily: "monospace", fontSize: 11 }}>ID #{detailItem.id}</span>
                </div>
              </div>
              <button
                type="button"
                className="va-nc-drawer-close"
                aria-label="关闭详情"
                onClick={() => setDetailItem(null)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="va-nc-drawer-body">
              <div className="va-nc-code-cards">
                <div className="va-nc-code-card is-primary">
                  <div className="va-nc-code-card-label">
                    <span>国家医保编码</span>
                    {detailInsurCode && (
                      <button
                        type="button"
                        className={`va-nc-copy-btn ${copiedKey === `dtl-insur-${detailItem.id}` ? "copied" : ""}`}
                        title="复制国家医保编码"
                        onClick={(e) =>
                          void handleCopy(e, `dtl-insur-${detailItem.id}`, detailInsurCode, "国家医保编码")
                        }
                      >
                        {copiedKey === `dtl-insur-${detailItem.id}` ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                  <div className="va-nc-code-card-val">{detailInsurCode || "未绑定国家码"}</div>
                </div>

                <div className="va-nc-code-card">
                  <div className="va-nc-code-card-label">
                    <span>规则通用归并码</span>
                    {detailStdCode && (
                      <button
                        type="button"
                        className={`va-nc-copy-btn ${copiedKey === `dtl-std-${detailItem.id}` ? "copied" : ""}`}
                        title="复制规则归并码"
                        onClick={(e) =>
                          void handleCopy(e, `dtl-std-${detailItem.id}`, detailStdCode, "规则归并码")
                        }
                      >
                        {copiedKey === `dtl-std-${detailItem.id}` ? <Check size={12} /> : <Copy size={12} />}
                      </button>
                    )}
                  </div>
                  <div className="va-nc-code-card-val">{detailStdCode || "—"}</div>
                </div>
              </div>

              <div className="va-nc-kv-grid">
                <div className="va-nc-kv-item">
                  <span className="va-nc-kv-label">参考限价</span>
                  <span className="va-nc-kv-val va-nc-mono" title={detailPrice.rawTitle}>
                    {detailPrice.text}
                  </span>
                </div>
                <div className="va-nc-kv-item">
                  <span className="va-nc-kv-label">计价单位</span>
                  <span className="va-nc-kv-val">{detailItem.unit || "—"}</span>
                </div>
                <div className="va-nc-kv-item">
                  <span className="va-nc-kv-label">通用名</span>
                  <span className="va-nc-kv-val">{detailItem.generic_name || "—"}</span>
                </div>
                <div className="va-nc-kv-item">
                  <span className="va-nc-kv-label">剂型</span>
                  <span className="va-nc-kv-val">{detailItem.dosage_form || "—"}</span>
                </div>
                <div className="va-nc-kv-item full">
                  <span className="va-nc-kv-label">规格 / 型号</span>
                  <span className="va-nc-kv-val">{detailItem.spec || "—"}</span>
                </div>
                <div className="va-nc-kv-item full">
                  <span className="va-nc-kv-label">生产企业</span>
                  <span className="va-nc-kv-val">{detailItem.manufacturer || "—"}</span>
                </div>
                <div className="va-nc-kv-item full">
                  <span className="va-nc-kv-label">控费分类与生效规则</span>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
                    <span className="va-nc-kv-val">
                      {detailItem.category_name || "未归类"}
                      {detailItem.category_code ? ` (${detailItem.category_code})` : ""}
                    </span>
                    {(detailItem.effective_rule_count || 0) > 0 && (
                      <span className="va-nc-rule-chip">
                        已绑定 {detailItem.effective_rule_count} 条规则
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="va-nc-link-card">
                <div>
                  <div style={{ fontSize: 12, color: "#0e7490", fontWeight: 600 }}>已对接院内 HIS 项目</div>
                  <div style={{ fontSize: 18, fontWeight: 700, color: "#0f172a", marginTop: 2, fontVariantNumeric: "tabular-nums" }}>
                    {detailItem.his_mapped_count || 0} <span style={{ fontSize: 12, fontWeight: 500, color: "#64748b" }}>条</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="va-nc-btn va-nc-btn-soft va-nc-btn-sm"
                  onClick={() => {
                    const code = detailItem.category_code || "";
                    const catType = detailItem.catalog_type;
                    setDetailItem(null);
                    onJumpToMapWithCat(code, "std", catType);
                  }}
                >
                  查看已对接院内项目
                  <ArrowRight size={13} />
                </button>
              </div>

              {detailItem.limit_scope_text && (
                <div className="va-nc-scope-box">
                  <div className="va-nc-scope-title">限用范围 / 医保支付备注</div>
                  <div>{detailItem.limit_scope_text}</div>
                </div>
              )}
            </div>

            <div className="va-nc-drawer-ftr">
              <button type="button" className="va-nc-btn" onClick={() => setDetailItem(null)}>
                关闭
              </button>
              {!readOnly && (
                <button
                  type="button"
                  className="va-nc-btn va-nc-btn-primary"
                  onClick={() => openEditModal(detailItem)}
                >
                  <Edit3 size={13} />
                  编辑此编码
                </button>
              )}
            </div>
          </aside>
        </div>
      )}

      {/* Create / Edit StdItem Slide-Over Drawer */}
      {modalOpen && (
        <div className="va-nc-drawer-backdrop" onClick={() => setModalOpen(false)}>
          <aside
            className="va-nc-drawer"
            role="dialog"
            aria-modal="true"
            aria-label={editing ? "编辑国家编码" : "新增国家编码"}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="va-nc-drawer-hdr">
              <div>
                <h3 className="va-nc-drawer-title">
                  {editing ? `编辑国家编码` : "新增国家编码"}
                </h3>
                <div className="va-nc-drawer-sub">
                  {editing ? (
                    <>
                      <span>记录 ID #{editing.id}</span>
                      <span>·</span>
                      <span className="va-nc-mono">{editing.insur_code || editing.std_code}</span>
                    </>
                  ) : (
                    <span>录入国家或省级标准医保目录条目</span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="va-nc-drawer-close"
                aria-label="关闭表单"
                onClick={() => setModalOpen(false)}
              >
                <X size={16} />
              </button>
            </div>

            <div className="va-nc-drawer-body">
              {/* Section 1 */}
              <div className="va-nc-form-section">
                <div className="va-nc-form-section-title">1. 编码与大类归属</div>
                <div className="va-nc-form-grid">
                  <label className="va-nc-field">
                    <span className="va-nc-field-label">
                      目录大类<span className="va-nc-req">*</span>
                    </span>
                    <select
                      className="va-nc-select"
                      value={fCatType}
                      onChange={(e) => setFCatType(e.target.value)}
                    >
                      {stdFormTypeOptions.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="va-nc-field">
                    <span className="va-nc-field-label">启用状态</span>
                    <select
                      className="va-nc-select"
                      value={fActive ? "1" : "0"}
                      onChange={(e) => setFActive(e.target.value === "1")}
                    >
                      <option value="1">启用中</option>
                      <option value="0">已废止（软停用）</option>
                    </select>
                  </label>

                  <label className="va-nc-field full">
                    <span className="va-nc-field-label">国家医保编码</span>
                    <input
                      className="va-nc-input va-nc-mono"
                      value={fInsurCode}
                      onChange={(e) => setFInsurCode(e.target.value)}
                      placeholder="如 XC01AA01A001010100001"
                    />
                  </label>

                  <label className="va-nc-field full">
                    <span className="va-nc-field-label">
                      规则通用归并码（留空同国家码）<span className="va-nc-req">*</span>
                    </span>
                    <input
                      className="va-nc-input va-nc-mono"
                      value={fStdCode}
                      onChange={(e) => setFStdCode(e.target.value)}
                      placeholder="如 XC01AA01A00101"
                    />
                  </label>
                </div>
              </div>

              {/* Section 2 */}
              <div className="va-nc-form-section">
                <div className="va-nc-form-section-title">2. 名称、规格与参考限价</div>
                <div className="va-nc-form-grid">
                  <label className="va-nc-field full">
                    <span className="va-nc-field-label">
                      标准项目名称<span className="va-nc-req">*</span>
                    </span>
                    <input
                      className="va-nc-input"
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      placeholder="正式标准名称"
                    />
                  </label>

                  <label className="va-nc-field">
                    <span className="va-nc-field-label">通用名</span>
                    <input
                      className="va-nc-input"
                      value={fGeneric}
                      onChange={(e) => setFGeneric(e.target.value)}
                      placeholder="可选"
                    />
                  </label>

                  <label className="va-nc-field">
                    <span className="va-nc-field-label">规格 / 型号</span>
                    <input
                      className="va-nc-input"
                      value={fSpec}
                      onChange={(e) => setFSpec(e.target.value)}
                      placeholder="可选"
                    />
                  </label>

                  <label className="va-nc-field">
                    <span className="va-nc-field-label">计价单位</span>
                    <input
                      className="va-nc-input"
                      value={fUnit}
                      onChange={(e) => setFUnit(e.target.value)}
                      placeholder="如 盒 / 次 / 支"
                    />
                  </label>

                  <label className="va-nc-field">
                    <span className="va-nc-field-label">参考限价（元）</span>
                    <input
                      className="va-nc-input va-nc-mono"
                      value={fPrice}
                      onChange={(e) => setFPrice(e.target.value)}
                      placeholder="0.00"
                    />
                  </label>
                </div>
              </div>

              {/* Section 3 */}
              <div className="va-nc-form-section">
                <div className="va-nc-form-section-title">3. 控费分类、医保属性与联动</div>
                <div className="va-nc-form-grid">
                  <label className="va-nc-field">
                    <span className="va-nc-field-label">控费分类编码</span>
                    <input
                      className="va-nc-input va-nc-mono"
                      value={fCategory}
                      onChange={(e) => setFCategory(e.target.value)}
                      placeholder="如 1204 / C14"
                    />
                  </label>

                  <label className="va-nc-field">
                    <span className="va-nc-field-label">医保甲乙丙</span>
                    <select
                      className="va-nc-select"
                      value={fInsurClass}
                      onChange={(e) => setFInsurClass(e.target.value)}
                    >
                      <option value="">不指定</option>
                      {INSUR_CLASS_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="va-nc-field full">
                    <span className="va-nc-field-label">限用范围 / 备注</span>
                    <textarea
                      className="va-nc-textarea"
                      value={fScope}
                      onChange={(e) => setFScope(e.target.value)}
                      placeholder="填写医保限制使用条件、支付范围或内部维护备注..."
                    />
                  </label>

                  {editing && (
                    <label className="va-nc-field full va-nc-sync-card" style={{ flexDirection: "row" }}>
                      <input
                        type="checkbox"
                        checked={fSyncMaps}
                        onChange={(e) => setFSyncMaps(e.target.checked)}
                      />
                      <span>
                        <strong>同步刷新已关联院内对码：</strong>
                        保存后自动更新所有关联该国家编码的院内 HIS 对码记录（国家编码 / 标准名称 / 控费分类）。
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </div>

            <div className="va-nc-drawer-ftr">
              <button type="button" className="va-nc-btn" onClick={() => setModalOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="va-nc-btn va-nc-btn-primary"
                disabled={saving}
                onClick={() => void handleSave()}
              >
                {saving ? "保存中..." : editing ? "保存修改" : "创建编码"}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Shared Category Drawer for lightweight category-rule view */}
      <CategoryCreateDrawer
        open={drawerCfg.open}
        mode={drawerCfg.mode}
        editNode={drawerCfg.editNode}
        catalogTypes={catalogTypes}
        defaultCatType={drawerCfg.defaultCatType}
        defaultParentCode={drawerCfg.defaultParentCode}
        defaultKind={drawerCfg.defaultKind}
        onClose={() => setDrawerCfg((prev) => ({ ...prev, open: false }))}
        onSaved={(summary) => {
          onMessage(`已保存分类「${summary.category_name} (${summary.category_code})」`);
          setDrawerCfg((prev) => ({ ...prev, open: false }));
          onChanged();
        }}
        onError={onError}
      />
    </div>
  );
};
