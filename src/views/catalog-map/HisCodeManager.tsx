import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCheck,
  Download,
  Edit3,
  Plus,
  Search,
  Trash2,
  Undo2,
  Upload,
  X,
  Zap
} from "lucide-react";
import { apiDownload, apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import {
  CatalogMappingItem,
  CatalogTargetTypeItem,
  exportMappingsCsv,
  HisDeptSyncRes,
  HisLibraryOverviewRes,
  HisLibraryPrefs,
  HisSourceSummary,
  HisSyncStatusRes
} from "./catalogTypes";
import { HisSyncDrawer } from "./HisSyncDrawer";
import { HisResetDrawer } from "./HisResetDrawer";
import {
  HisMatrixWorkspace,
  HisMetadataDictView,
  HisOrgDeptView,
  HisSharedStrategyView
} from "./HisLibrarySubViews";

interface HisCodeManagerProps {
  summaries: HisSourceSummary[];
  datasources?: Array<{ ds_code: string; ds_name: string }>;
  refreshTick: number;
  catalogTypes?: CatalogTargetTypeItem[];
  onEnterWorkbench: (sourceDsCode: string) => void;
  onOpenCreate: (defaultDsCode?: string) => void;
  onOpenEdit: (item: CatalogMappingItem) => void;
  onOpenImport: (dsCode?: string) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

type TaxonomyKey =
  | "drug"
  | "charge"
  | "material"
  | "disease"
  | "operation"
  | "org_dept"
  | "metadata"
  | "shared";

const CAT_META: Record<string, { label: string; pill: string }> = {
  drug: { label: "药品", pill: "pill-blue" },
  charge: { label: "诊疗", pill: "pill-green" },
  material: { label: "耗材", pill: "pill-amber" },
  disease: { label: "疾病", pill: "pill-gray" },
  operation: { label: "手术", pill: "pill-red" }
};

export const HisCodeManager: React.FC<HisCodeManagerProps> = ({
  summaries,
  datasources = [],
  refreshTick,
  catalogTypes,
  onEnterWorkbench,
  onOpenCreate,
  onOpenEdit,
  onOpenImport,
  onMessage,
  onError,
  onChanged
}) => {
  const [workspaceMode, setWorkspaceMode] = useState<"ledger" | "matrix">("ledger");
  const [activeKey, setActiveKey] = useState<TaxonomyKey>("drug");
  const [treeOpen, setTreeOpen] = useState(true);
  const [hisCatFilter, setHisCatFilter] = useState("");

  const [dsFilter, setDsFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [insurClassFilter, setInsurClassFilter] = useState("");
  const [matchSourceFilter, setMatchSourceFilter] = useState("");
  const [kwDraft, setKwDraft] = useState("");
  const [appliedKw, setAppliedKw] = useState("");

  const [rows, setRows] = useState<CatalogMappingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<
    | { kind: "single"; item: CatalogMappingItem }
    | { kind: "bulk"; ids: number[] }
    | null
  >(null);

  const [overview, setOverview] = useState<HisLibraryOverviewRes | null>(null);
  const [fallbackSyncStatus, setFallbackSyncStatus] = useState<HisSyncStatusRes | null>(null);
  const [prefsSaving, setPrefsSaving] = useState(false);
  const [deptSyncing, setDeptSyncing] = useState(false);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [resetDrawerOpen, setResetDrawerOpen] = useState(false);
  const [drawerTargetDs, setDrawerTargetDs] = useState<string | undefined>(undefined);
  const [exportingAll, setExportingAll] = useState(false);

  const isMappingView =
    activeKey === "drug" ||
    activeKey === "charge" ||
    activeKey === "material" ||
    activeKey === "disease" ||
    activeKey === "operation";
  const isBillingView = activeKey === "drug" || activeKey === "charge" || activeKey === "material";
  const isClinicalView = activeKey === "disease" || activeKey === "operation";

  const syncStatus = overview?.sync_status || fallbackSyncStatus || null;
  const counts = overview?.counts_by_catalog || {};
  const prefs = overview?.prefs;

  const realSyncDs = useMemo(() => {
    const mat = syncStatus?.matrix || [];
    const withCatalog = mat.find((m) => (m.contracts || []).length > 0);
    if (withCatalog) return withCatalog.ds_code;
    if (syncStatus?.ds_code && syncStatus.ds_code !== "DEFAULT") return syncStatus.ds_code;
    return undefined;
  }, [syncStatus]);

  const pickSyncTargetDs = (preferred?: string | null): string | undefined => {
    if (preferred && preferred !== "DEFAULT") return preferred;
    return realSyncDs;
  };

  const conflictMap = useMemo(() => {
    const map = new Map<string, { ds_codes: string[]; authoritative_ds_code?: string | null }>();
    for (const c of syncStatus?.conflicts || []) {
      map.set(c.catalog_type, {
        ds_codes: c.ds_codes,
        authoritative_ds_code: c.authoritative_ds_code
      });
    }
    return map;
  }, [syncStatus]);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<HisLibraryOverviewRes>("/api/v1/catalog/his-library/overview");
      setOverview(res);
      setFallbackSyncStatus(null);
    } catch {
      try {
        const st = await apiFetch<HisSyncStatusRes>("/api/v1/catalog/sync-his/status");
        setFallbackSyncStatus(st);
      } catch {
        // leave null; drawers will still allow explicit click & surface backend diagnostics
      }
    }
  }, []);

  const buildFilterQs = useCallback(
    (includePaging: boolean) => {
      const qs = new URLSearchParams({ status: statusFilter || "all" });
      if (isMappingView) qs.set("catalog_type", activeKey);
      if (includePaging) {
        qs.set("limit", String(pageSize));
        qs.set("offset", String((page - 1) * pageSize));
        qs.set("include_facets", "false");
      }
      if (dsFilter) qs.set("source_ds_code", dsFilter);
      if (isBillingView && hisCatFilter) qs.set("his_category_code", hisCatFilter);
      if (isBillingView && insurClassFilter) qs.set("insur_class", insurClassFilter);
      if (matchSourceFilter) qs.set("match_source", matchSourceFilter);
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());
      return qs;
    },
    [
      isMappingView,
      isBillingView,
      activeKey,
      dsFilter,
      hisCatFilter,
      statusFilter,
      insurClassFilter,
      matchSourceFilter,
      appliedKw,
      page,
      pageSize
    ]
  );

  const loadRows = useCallback(async () => {
    if (!isMappingView) return;
    setLoading(true);
    try {
      const qs = buildFilterQs(true);
      const res = await apiFetch<{ total: number; items: CatalogMappingItem[] }>(
        `/api/v1/catalog/mappings?${qs.toString()}`
      );
      setRows(res.items || []);
      setTotal(res.total || 0);
      setSelectedIds(new Set());
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载 HIS 编码库失败");
    } finally {
      setLoading(false);
    }
  }, [isMappingView, buildFilterQs, onError]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshTick]);

  useEffect(() => {
    void loadRows();
  }, [loadRows, refreshTick]);

  const updatePrefs = async (patch: Partial<HisLibraryPrefs>, successMsg: string) => {
    setPrefsSaving(true);
    try {
      const res = await apiFetch<{ ok: boolean; prefs: HisLibraryPrefs }>(
        "/api/v1/catalog/his-library/prefs",
        {
          method: "PUT",
          body: JSON.stringify(patch)
        }
      );
      setOverview((prev) => (prev ? { ...prev, prefs: res.prefs } : prev));
      onMessage(successMsg);
      void loadOverview();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存配置失败");
    } finally {
      setPrefsSaving(false);
    }
  };

  const handleSyncDept = async (targetDsCode?: string) => {
    setDeptSyncing(true);
    try {
      const res = await apiFetch<HisDeptSyncRes>("/api/v1/catalog/his-library/sync-dept", {
        method: "POST",
        body: JSON.stringify({ ds_code: targetDsCode || overview?.org_dept.ds_code || undefined })
      });
      if (res.ok) {
        onMessage(res.detail);
        void loadOverview();
      } else {
        onError(res.detail || "科室同步失败");
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "科室同步失败");
    } finally {
      setDeptSyncing(false);
    }
  };

  const handleSelectTaxonomy = (key: TaxonomyKey) => {
    setActiveKey(key);
    setHisCatFilter("");
    setInsurClassFilter("");
    setStatusFilter("all");
    setKwDraft("");
    setAppliedKw("");
    setSelectedIds(new Set());
    setPage(1);
    setWorkspaceMode("ledger");
  };

  const handleApplySearch = () => {
    setAppliedKw(kwDraft.trim());
    setPage(1);
  };

  const handleClearSearch = () => {
    setKwDraft("");
    setAppliedKw("");
    setPage(1);
  };

  const handleExportAll = async () => {
    setExportingAll(true);
    try {
      const qs = buildFilterQs(false);
      await apiDownload(`/api/v1/catalog/mappings/export?${qs.toString()}`, `his_${activeKey}_export.csv`);
      onMessage("已导出全部筛选结果 CSV");
    } catch (e) {
      onError(e instanceof Error ? e.message : "导出失败");
    } finally {
      setExportingAll(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!confirmDelete) return;
    setBulkBusy(true);
    try {
      if (confirmDelete.kind === "single") {
        const m = confirmDelete.item;
        if (m.id) {
          await apiFetch(`/api/v1/catalog/mappings/${m.id}`, { method: "DELETE" });
          onMessage(`已删除编码 ${m.his_item_code}`);
        }
      } else {
        const res = await apiFetch<{ deleted_count: number }>("/api/v1/catalog/mappings/batch-delete", {
          method: "POST",
          body: JSON.stringify({ mapping_ids: confirmDelete.ids })
        });
        onMessage(`已批量删除 ${res.deleted_count} 条编码`);
      }
      setConfirmDelete(null);
      setSelectedIds(new Set());
      onChanged();
      void loadRows();
      void loadOverview();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkConfirm = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ confirmed_count: number }>("/api/v1/catalog/mappings/batch-confirm", {
        method: "POST",
        body: JSON.stringify({ mapping_ids: ids })
      });
      onMessage(`已批量确认 ${res.confirmed_count} 条对码记录`);
      setSelectedIds(new Set());
      onChanged();
      void loadRows();
      void loadOverview();
    } catch (e) {
      onError(e instanceof Error ? e.message : "批量确认失败");
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBulkRevert = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await apiFetch<{ reverted_count: number }>("/api/v1/catalog/mappings/batch-revert", {
        method: "POST",
        body: JSON.stringify({ mapping_ids: ids })
      });
      onMessage(`已批量撤销 ${res.reverted_count} 条记录为待审状态`);
      setSelectedIds(new Set());
      onChanged();
      void loadRows();
      void loadOverview();
    } catch (e) {
      onError(e instanceof Error ? e.message : "批量撤销失败");
    } finally {
      setBulkBusy(false);
    }
  };

  const activeCount = counts[activeKey] || { total: 0, confirmed: 0, todo: 0, high: 0, completion_pct: 0 };
  const activeConflict = conflictMap.get(activeKey);
  const innerTreeNodes = (isBillingView ? overview?.his_categories_by_catalog?.[activeKey] : []) || [];
  const selectableRowIds = rows.map((r) => r.id).filter((id): id is number => typeof id === "number");
  const allPageSelected = selectableRowIds.length > 0 && selectableRowIds.every((id) => selectedIds.has(id));

  const getTaxBadge = (key: TaxonomyKey): { label: string; cls: string; sub: string; conflict?: boolean } => {
    if (key === "drug" || key === "charge" || key === "material") {
      const c = counts[key] || { total: 0, completion_pct: 0 };
      const cf = conflictMap.has(key);
      const hasSubContract = (syncStatus?.matrix || []).some((m) =>
        m.contracts.some((sl) => sl.contract_code === `item_catalog_${key}`)
      );
      return {
        label: hasSubContract ? "分表契约" : "契约直连",
        cls: cf ? "pill-amber" : "pill-blue",
        sub: `${c.total.toLocaleString()} · 贯通 ${c.completion_pct}%`,
        conflict: cf
      };
    }
    if (key === "disease") {
      const c = counts.disease || { total: 0, completion_pct: 0 };
      const pass = prefs?.disease_pass_through !== false;
      return {
        label: pass ? "直通国标" : "按需对码",
        cls: pass ? "pill-green" : "pill-amber",
        sub: pass ? "免同步" : `${c.total.toLocaleString()} · ${c.completion_pct}%`
      };
    }
    if (key === "operation") {
      const c = counts.operation || { total: 0, completion_pct: 0 };
      const pass = Boolean(prefs?.operation_pass_through);
      return {
        label: pass ? "直通国标" : "按需对码",
        cls: pass ? "pill-green" : "pill-blue",
        sub: pass ? "免同步" : `${c.total.toLocaleString()} · ${c.completion_pct}%`
      };
    }
    if (key === "org_dept") {
      const d = overview?.org_dept;
      return {
        label: d?.configured ? "org_dept" : "待绑契约",
        cls: d?.configured ? "pill-gray" : "pill-amber",
        sub: `${d?.total_count ?? 0} 科`
      };
    }
    if (key === "metadata") {
      return {
        label: "值域映射",
        cls: "pill-gray",
        sub: `${overview?.metadata_dicts.length ?? 6} 组枚举`
      };
    }
    const mode = prefs?.shared_his_mode || "independent";
    return {
      label: mode === "inherit_parent" ? "共享总院" : "独立复用",
      cls: "pill-green",
      sub: `黄金 ${(overview?.consortium.golden_mapping_count ?? 0).toLocaleString()}`
    };
  };

  const taxonomySections: Array<{ title: string; items: Array<{ key: TaxonomyKey; label: string }> }> = [
    {
      title: "① 医保计费编码（必同步）",
      items: [
        { key: "drug", label: "药品编码" },
        { key: "charge", label: "诊疗收费" },
        { key: "material", label: "医用耗材" }
      ]
    },
    {
      title: "② 临床诊断与手术（按需）",
      items: [
        { key: "disease", label: "疾病 ICD-10" },
        { key: "operation", label: "手术 ICD-9" }
      ]
    },
    {
      title: "③ 组织与基础值域（非计费）",
      items: [
        { key: "org_dept", label: "院内科室" },
        { key: "metadata", label: "业务基础值域" }
      ]
    },
    {
      title: "④ 跨医院共享与复用",
      items: [{ key: "shared", label: "跨院共享策略" }]
    }
  ];

  const renderMappingTable = () => {
    if (isClinicalView) {
      const isDisease = activeKey === "disease";
      const passThrough = isDisease
        ? prefs?.disease_pass_through !== false
        : Boolean(prefs?.operation_pass_through);
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div
            className="card"
            style={{
              padding: 14,
              borderColor: passThrough ? "#BBF7D0" : "#FDE68A",
              background: passThrough ? "#F0FDF4" : "#FFFBEB",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10
            }}
          >
            <div>
              <strong style={{ fontSize: 13.5, color: passThrough ? "#166534" : "#92400E" }}>
                {passThrough
                  ? `✓ 当前模式：直通国家标准 ${isDisease ? "ICD-10" : "ICD-9-CM3"}（免同步）`
                  : `当前模式：院内自编${isDisease ? "诊断" : "手术"}码（需同步对码）`}
              </strong>
              <div style={{ fontSize: 12, color: "#475569", marginTop: 3 }}>
                双码精简视图（不展示规格、参考价、计费内码与甲乙丙）。若 HIS 已采用国家医保版编码，可保持直通免同步。
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={prefsSaving}
              onClick={() =>
                void updatePrefs(
                  isDisease
                    ? { disease_pass_through: !passThrough }
                    : { operation_pass_through: !passThrough },
                  passThrough ? "已切换为需同步对码模式" : "已切换为直通国标免同步模式"
                )
              }
            >
              {passThrough ? "切换为院内自编需对码" : "切换为直通国标免同步"}
            </button>
          </div>

          <div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <input
                  className="input"
                  style={{ width: 240, fontSize: 12.5 }}
                  value={kwDraft}
                  onChange={(e) => setKwDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") handleApplySearch(); }}
                  placeholder="院内码 / 名称 / ICD标准码，回车检索"
                />
                <button type="button" className="btn btn-sm" onClick={handleApplySearch}>
                  <Search size={12} /> 检索
                </button>
                {appliedKw && (
                  <button type="button" className="btn btn-sm" onClick={handleClearSearch}>
                    <X size={12} />
                  </button>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  共 {total.toLocaleString()} 条
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={exportingAll || total === 0}
                  onClick={() => void handleExportAll()}
                >
                  <Download size={12} /> 导全部筛选
                </button>
              </div>
            </div>

            <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 8 }}>
              <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th>院内编码</th>
                    <th>院内{isDisease ? "诊断" : "手术"}名称</th>
                    <th>国家医保版标准码 / 名称</th>
                    <th>状态 / 命中规则</th>
                    <th style={{ textAlign: "right" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: "center", padding: 26, color: "var(--text-muted)" }}>
                        {passThrough ? "当前为直通国标模式，暂无院内自编映射记录" : "暂无匹配记录"}
                      </td>
                    </tr>
                  ) : (
                    rows.map((m) => (
                      <tr key={m.id || m.his_item_code}>
                        <td style={{ fontFamily: "monospace", fontWeight: 600 }}>{m.his_item_code}</td>
                        <td><strong>{m.his_item_name}</strong></td>
                        <td>
                          {m.std_code || m.std_name ? (
                            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                              <span style={{ fontFamily: "monospace", color: "var(--primary)", fontWeight: 600 }}>
                                {m.std_code || "-"}
                              </span>
                              <span>{m.std_name || ""}</span>
                            </div>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>待对码</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                            <span className={`pill ${m.status === "confirmed" ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                              {m.status === "confirmed" ? "已贯通" : "待对码"}
                            </span>
                            {typeof m.matched_rule_count === "number" && m.matched_rule_count > 0 && (
                              <span className="pill pill-gray" style={{ fontSize: 10.5 }}>规则 {m.matched_rule_count}</span>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <button type="button" className="btn btn-sm" style={{ marginRight: 4 }} onClick={() => onOpenEdit(m)}>
                            <Edit3 size={12} /> 改绑
                          </button>
                          {m.id && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "var(--danger)" }}
                              onClick={() => setConfirmDelete({ kind: "single", item: m })}
                            >
                              <Trash2 size={12} />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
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
      );
    }

    // Billing Views: drug / charge / material
    const catInfo = CAT_META[activeKey];
    const extraNameHeader =
      activeKey === "drug"
        ? "药品名称 / 规格 / 批准文号"
        : activeKey === "charge"
          ? "项目名称 / 规格 / 单位"
          : "耗材名称 / 规格 / 属性";

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {/* Conflict Banner with One-Click Authoritative Source Switcher */}
        {activeConflict && (
          <div
            className="card"
            style={{
              padding: "9px 14px",
              borderColor: "#FDE68A",
              background: "#FFFBEB",
              color: "#92400E",
              fontSize: 12,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <AlertTriangle size={14} />
              <span>
                <strong>权威源冲突：</strong>「{catInfo.label}」同时绑定在{" "}
                <code style={{ fontFamily: "monospace" }}>{activeConflict.ds_codes.join(" / ")}</code>
                {activeConflict.authoritative_ds_code
                  ? ` · 当前权威源：${activeConflict.authoritative_ds_code}`
                  : " · 请指定唯一权威源"}
              </span>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {activeConflict.ds_codes.map((dc) => (
                <button
                  key={dc}
                  type="button"
                  disabled={prefsSaving}
                  className={`btn btn-sm ${activeConflict.authoritative_ds_code === dc ? "btn-primary" : ""}`}
                  onClick={() =>
                    void updatePrefs(
                      { auth_sources: { [activeKey]: dc } },
                      `已将「${catInfo.label}」权威源设为 ${dc}`
                    )
                  }
                >
                  设为 {dc}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Acquisition Strip */}
        <div
          className="card"
          style={{
            padding: "10px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 14 }}>{catInfo.label}编码库</strong>
              <span className={`pill ${catInfo.pill}`} style={{ fontSize: 10.5 }}>
                共 {activeCount.total.toLocaleString()} · 贯通 {activeCount.completion_pct}%
              </span>
              {syncStatus?.configured && (
                <span className="pill pill-green" style={{ fontFamily: "monospace", fontSize: 10.5 }}>
                  {syncStatus.source_table}
                </span>
              )}
            </div>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {activeKey === "drug" && "药品特化列：突出批准文号、14 位规则码与 23 位国家药品医保码。"}
              {activeKey === "charge" && "诊疗特化列：突出计价单位、规格与 15 位诊疗国标码。"}
              {activeKey === "material" && "耗材特化列：突出高值耗材角标与 20 位国家医用耗材 C 码。"}
            </div>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {innerTreeNodes.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => setTreeOpen((v) => !v)}>
                {treeOpen ? "收起院内分类" : "展开院内分类"}
              </button>
            )}
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onEnterWorkbench(dsFilter || syncStatus?.ds_code || "DEFAULT")}
            >
              去对码台 <ArrowRight size={12} />
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setDrawerTargetDs(pickSyncTargetDs(dsFilter || activeConflict?.authoritative_ds_code));
                setSyncDrawerOpen(true);
              }}
            >
              <Zap size={12} /> 同步本类
            </button>
          </div>
        </div>

        {/* Optional Inner HIS Category Tree + Table */}
        <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
          {treeOpen && innerTreeNodes.length > 0 && (
            <div
              className="card"
              style={{
                width: 195,
                flexShrink: 0,
                padding: 10,
                display: "flex",
                flexDirection: "column",
                gap: 4
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", padding: "2px 6px" }}>
                院内分类树（辅助筛选）
              </div>
              <button
                type="button"
                className={`btn btn-sm ${hisCatFilter === "" ? "btn-primary" : ""}`}
                style={{ justifyContent: "space-between", width: "100%" }}
                onClick={() => {
                  setHisCatFilter("");
                  setPage(1);
                }}
              >
                <span>全部{catInfo.label}</span>
                <span className="tabular">{activeCount.total}</span>
              </button>
              {innerTreeNodes.map((nd) => (
                <button
                  key={nd.code}
                  type="button"
                  className={`btn btn-sm ${hisCatFilter === nd.code ? "btn-primary" : ""}`}
                  style={{ justifyContent: "space-between", width: "100%" }}
                  onClick={() => {
                    setHisCatFilter(nd.code);
                    setPage(1);
                  }}
                >
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {nd.name}
                  </span>
                  <span className="tabular">{nd.count}</span>
                </button>
              ))}
            </div>
          )}

          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 10 }}>
            {/* Filter Bar */}
            <div
              className="card"
              style={{
                padding: "9px 12px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 7
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <select
                  className="select"
                  style={{ width: 145, fontSize: 12 }}
                  value={dsFilter}
                  onChange={(e) => {
                    setDsFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">全部数据源</option>
                  {summaries.map((s) => (
                    <option key={s.source_ds_code} value={s.source_ds_code}>
                      {s.ds_name} ({s.source_ds_code})
                    </option>
                  ))}
                </select>
                <select
                  className="select"
                  style={{ width: 118, fontSize: 12 }}
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">全部状态</option>
                  <option value="confirmed">已贯通</option>
                  <option value="todo">待对码</option>
                  <option value="high">高置信 (≥95%)</option>
                </select>
                <select
                  className="select"
                  style={{ width: 92, fontSize: 12 }}
                  value={insurClassFilter}
                  onChange={(e) => {
                    setInsurClassFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">甲乙丙</option>
                  <option value="甲">甲类</option>
                  <option value="乙">乙类</option>
                  <option value="丙">丙类</option>
                </select>
                <select
                  className="select"
                  style={{ width: 102, fontSize: 12 }}
                  value={matchSourceFilter}
                  onChange={(e) => {
                    setMatchSourceFilter(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">全部来源</option>
                  <option value="auto">自动匹配</option>
                  <option value="consortium">黄金复用</option>
                  <option value="manual">人工确认</option>
                  <option value="ai">AI推荐</option>
                </select>
                <input
                  className="input"
                  style={{ width: 210, fontSize: 12 }}
                  value={kwDraft}
                  onChange={(e) => setKwDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleApplySearch();
                  }}
                  placeholder="编码/名称/国码，回车检索"
                />
                <button type="button" className="btn btn-sm" onClick={handleApplySearch}>
                  <Search size={12} /> 检索
                </button>
                {appliedKw && (
                  <button type="button" className="btn btn-sm" onClick={handleClearSearch}>
                    <X size={12} />
                  </button>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  {loading ? "加载中..." : `${total.toLocaleString()} 条`}
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={rows.length === 0}
                  onClick={() => exportMappingsCsv(rows)}
                >
                  <Download size={12} /> 当前页
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={exportingAll || total === 0}
                  onClick={() => void handleExportAll()}
                >
                  <Download size={12} /> {exportingAll ? "导出中..." : "全量流式"}
                </button>
              </div>
            </div>

            {selectedIds.size > 0 && (
              <div
                className="card"
                style={{
                  padding: "8px 12px",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                  background: "#EFF6FF",
                  borderColor: "#BFDBFE",
                  fontSize: 12
                }}
              >
                <span>
                  已选 <strong>{selectedIds.size}</strong> 条记录
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" className="btn btn-primary btn-sm" disabled={bulkBusy} onClick={() => void handleBulkConfirm()}>
                    <CheckCheck size={12} /> 批量确认
                  </button>
                  <button type="button" className="btn btn-sm" disabled={bulkBusy} onClick={() => void handleBulkRevert()}>
                    <Undo2 size={12} /> 撤销为待审
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "var(--danger)", borderColor: "#FECACA" }}
                    disabled={bulkBusy}
                    onClick={() => setConfirmDelete({ kind: "bulk", ids: Array.from(selectedIds) })}
                  >
                    <Trash2 size={12} /> 批量删除
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => setSelectedIds(new Set())}>
                    取消
                  </button>
                </div>
              </div>
            )}

            <div className="card" style={{ padding: 10, overflowX: "auto" }}>
              <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th style={{ width: 32 }}>
                      <input
                        type="checkbox"
                        checked={allPageSelected}
                        onChange={(e) => {
                          if (e.target.checked) setSelectedIds(new Set(selectableRowIds));
                          else setSelectedIds(new Set());
                        }}
                      />
                    </th>
                    <th>院内编码 / 内码</th>
                    <th>{extraNameHeader}</th>
                    <th>标准中文名 / 编码 / 桥附</th>
                    <th>国家医保码</th>
                    <th>状态 / 来源 / 规则</th>
                    <th style={{ textAlign: "right" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                        暂无符合条件的{catInfo.label}编码记录
                      </td>
                    </tr>
                  ) : (
                    rows.map((m) => {
                      const attrs = (m.category_attrs || {}) as Record<string, unknown>;
                      const feeId = attrs.his_fee_item_id ? String(attrs.his_fee_item_id) : "";
                      const insurCls = attrs.insur_class ? String(attrs.insur_class) : "";
                      const approvalNo = attrs.approval_no ? String(attrs.approval_no) : "";
                      const unit = attrs.item_unit ? String(attrs.item_unit) : "";
                      const isHighVal = String(attrs.is_high_value || "") === "40";
                      const altCodes = Array.isArray(attrs.alt_std_codes)
                        ? (attrs.alt_std_codes as string[]).filter(Boolean)
                        : [];
                      const altSet = new Set(altCodes);
                      const bridgeOnly = (m.bridged_std_codes || []).filter((c) => c && !altSet.has(c));
                      const isHigh = m.status !== "confirmed" && Number(m.confidence || 0) >= 0.95;

                      return (
                        <tr key={m.id || `${m.source_ds_code}-${m.his_item_code}`}>
                          <td>
                            {typeof m.id === "number" && (
                              <input
                                type="checkbox"
                                checked={selectedIds.has(m.id)}
                                onChange={(e) => {
                                  setSelectedIds((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(m.id!);
                                    else next.delete(m.id!);
                                    return next;
                                  });
                                }}
                              />
                            )}
                          </td>
                          <td style={{ fontFamily: "monospace" }}>
                            <div>{m.his_item_code}</div>
                            <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                              {feeId ? `#${feeId}` : m.source_ds_code || "DEFAULT"}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                              <strong>{m.his_item_name}</strong>
                              {insurCls && (
                                <span className="pill pill-gray" style={{ fontSize: 10, padding: "0 4px" }}>
                                  {insurCls}类
                                </span>
                              )}
                              {activeKey === "material" && isHighVal && (
                                <span className="pill pill-red" style={{ fontSize: 10, padding: "0 4px" }}>高值</span>
                              )}
                            </div>
                            <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                              {m.his_spec || "-"}
                              {activeKey === "drug" && approvalNo ? ` · ${approvalNo}` : ""}
                              {activeKey === "charge" && unit ? ` · ${unit}` : ""}
                            </div>
                          </td>
                          <td>
                            {m.std_code || m.std_name ? (
                              <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                                  <strong>{m.std_name || "-"}</strong>
                                  {bridgeOnly.length > 0 && (
                                    <span className="pill pill-purple" style={{ fontSize: 10, padding: "0 4px" }} title={bridgeOnly.join(", ")}>
                                      桥
                                    </span>
                                  )}
                                  {altCodes.length > 0 && (
                                    <span className="pill pill-blue" style={{ fontSize: 10, padding: "0 4px" }} title={altCodes.join(", ")}>
                                      附
                                    </span>
                                  )}
                                </div>
                                <span style={{ fontFamily: "monospace", fontSize: 11.5, color: "var(--primary)" }}>
                                  {m.std_code || "-"}
                                </span>
                              </div>
                            ) : (
                              <span style={{ color: "var(--text-muted)" }}>未绑定</span>
                            )}
                          </td>
                          <td style={{ fontFamily: "monospace", color: "var(--success)" }}>{m.insur_code || "-"}</td>
                          <td>
                            <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                              <span
                                className={`pill ${
                                  m.status === "confirmed" ? "pill-green" : isHigh ? "pill-blue" : "pill-amber"
                                }`}
                                style={{ fontSize: 10.5 }}
                              >
                                {m.status === "confirmed" ? "已贯通" : isHigh ? "高置信待审" : "待对码"}
                              </span>
                              <div style={{ fontSize: 10.5, color: "var(--text-muted)" }}>
                                {m.match_source === "consortium_golden" ? "L2.5 黄金复用" : m.match_source || "-"}
                                {typeof m.matched_rule_count === "number" && m.matched_rule_count > 0
                                  ? ` · 规则 ${m.matched_rule_count}`
                                  : ""}
                              </div>
                            </div>
                          </td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <button type="button" className="btn btn-sm" style={{ marginRight: 4 }} onClick={() => onOpenEdit(m)}>
                              <Edit3 size={12} /> 编辑
                            </button>
                            {m.id && (
                              <button
                                type="button"
                                className="btn btn-sm"
                                style={{ color: "var(--danger)" }}
                                onClick={() => setConfirmDelete({ kind: "single", item: m })}
                              >
                                <Trash2 size={12} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              <div style={{ marginTop: 10 }}>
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
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Top V2 Header & Mode Switcher */}
      <div
        className="card"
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
          <strong style={{ fontSize: 14.5 }}>HIS编码库</strong>
          <div className="va-seg">
            <button
              type="button"
              className={`va-seg-btn ${workspaceMode === "ledger" ? "active" : ""}`}
              onClick={() => setWorkspaceMode("ledger")}
            >
              编码分类台账
            </button>
            <button
              type="button"
              className={`va-seg-btn ${workspaceMode === "matrix" ? "active" : ""}`}
              onClick={() => setWorkspaceMode("matrix")}
            >
              数据源 × 码表矩阵
            </button>
          </div>
          <span className={`pill ${syncStatus?.configured ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
            {syncStatus?.configured ? `契约就绪 · ${syncStatus.contract_code}` : "待绑定目录契约"}
          </span>
        </div>

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setDrawerTargetDs(pickSyncTargetDs(dsFilter));
              setSyncDrawerOpen(true);
            }}
          >
            <Zap size={13} /> 拉取同步
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: "var(--danger)", borderColor: "#FECACA" }}
            onClick={() => {
              setDrawerTargetDs(dsFilter || "__ALL__");
              setResetDrawerOpen(true);
            }}
          >
            <Trash2 size={13} /> 清空编码
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onOpenImport(dsFilter || "DEFAULT")}>
            <Upload size={13} /> 导入
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onOpenCreate(dsFilter || "DEFAULT")}>
            <Plus size={13} /> 新增
          </button>
        </div>
      </div>

      {/* Main Content */}
      {workspaceMode === "matrix" ? (
        <HisMatrixWorkspace
          overview={overview}
          summaries={summaries}
          deptSyncing={deptSyncing}
          onSyncSource={(dc) => {
            setDrawerTargetDs(dc);
            setSyncDrawerOpen(true);
          }}
          onSyncDept={(dc) => void handleSyncDept(dc)}
          onResetSource={(dc) => {
            setDrawerTargetDs(dc);
            setResetDrawerOpen(true);
          }}
        />
      ) : (
        <div style={{ display: "flex", gap: 12, alignItems: "flex-start", flexWrap: "wrap" }}>
          {/* Left 4-Layer Taxonomy Sidebar */}
          <aside
            className="card"
            style={{
              width: 248,
              flexShrink: 0,
              padding: 12,
              display: "flex",
              flexDirection: "column",
              gap: 12
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 12.5 }}>编码分类与获取分层</strong>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>4 层 · 8 类</span>
            </div>

            {taxonomySections.map((sec) => (
              <div key={sec.title} style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", paddingLeft: 2 }}>
                  {sec.title}
                </div>
                {sec.items.map((it) => {
                  const active = activeKey === it.key;
                  const meta = getTaxBadge(it.key);
                  return (
                    <button
                      key={it.key}
                      type="button"
                      onClick={() => handleSelectTaxonomy(it.key)}
                      style={{
                        textAlign: "left",
                        padding: "8px 10px",
                        borderRadius: 8,
                        border: `1px solid ${active ? "#93C5FD" : "transparent"}`,
                        background: active ? "#EFF6FF" : "transparent",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 3
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={{ fontSize: 12.5, fontWeight: active ? 700 : 600, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {it.label}
                          {meta.conflict && (
                            <span
                              style={{ width: 7, height: 7, borderRadius: "50%", background: "#D97706", display: "inline-block" }}
                              title="存在多源大类冲突"
                            />
                          )}
                        </span>
                        <span className={`pill ${meta.cls}`} style={{ fontSize: 10, padding: "0 5px" }}>
                          {meta.label}
                        </span>
                      </div>
                      <div className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {meta.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            ))}
          </aside>

          {/* Right Category Stage */}
          <div style={{ flex: "1 1 640px", minWidth: 0 }}>
            {activeKey === "org_dept" ? (
              <HisOrgDeptView
                orgDept={overview?.org_dept}
                syncing={deptSyncing}
                onSyncDept={() => void handleSyncDept()}
              />
            ) : activeKey === "metadata" ? (
              <HisMetadataDictView dicts={overview?.metadata_dicts || []} />
            ) : activeKey === "shared" ? (
              <HisSharedStrategyView
                overview={overview}
                saving={prefsSaving}
                onChangeMode={(nextMode) =>
                  void updatePrefs(
                    { shared_his_mode: nextMode },
                    nextMode === "independent" ? "已切换为独立 HIS 模式" : "已切换为集团 / 云HIS 共享模式"
                  )
                }
              />
            ) : (
              renderMappingTable()
            )}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <>
          <div
            onClick={() => !bulkBusy && setConfirmDelete(null)}
            style={{ position: "fixed", inset: 0, background: "rgba(15, 23, 42, 0.35)", zIndex: 1160 }}
          />
          <div
            role="dialog"
            style={{
              position: "fixed",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: "min(420px, 92vw)",
              background: "#FFFFFF",
              borderRadius: 12,
              border: "1px solid #E2E8F0",
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.22)",
              padding: 18,
              zIndex: 1170,
              display: "flex",
              flexDirection: "column",
              gap: 12
            }}
          >
            <strong style={{ fontSize: 15, color: "#0F172A" }}>确认删除编码记录</strong>
            <div style={{ fontSize: 13, color: "#334155", lineHeight: 1.6 }}>
              {confirmDelete.kind === "single" ? (
                <>
                  确定删除院内编码 <code style={{ fontFamily: "monospace" }}>{confirmDelete.item.his_item_code}</code>（
                  {confirmDelete.item.his_item_name}）吗？不会影响标准编码库或规则绑定。
                </>
              ) : (
                <>
                  确定批量删除选中的 <strong>{confirmDelete.ids.length}</strong> 条编码记录吗？此操作不可撤销。
                </>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-sm" disabled={bulkBusy} onClick={() => setConfirmDelete(null)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: "#DC2626", color: "#FFFFFF", borderColor: "#DC2626" }}
                disabled={bulkBusy}
                onClick={() => void executeConfirmedDelete()}
              >
                {bulkBusy ? "删除中..." : "确认删除"}
              </button>
            </div>
          </div>
        </>
      )}

      <HisSyncDrawer
        open={syncDrawerOpen}
        syncStatus={syncStatus}
        datasources={datasources}
        catalogTypes={catalogTypes}
        defaultDsCode={pickSyncTargetDs(drawerTargetDs || dsFilter)}
        onClose={() => setSyncDrawerOpen(false)}
        onSynced={(res) => {
          onMessage(res.detail || "HIS 编码同步完成");
          onChanged();
          void loadRows();
          void loadOverview();
        }}
        onEnterWorkbench={onEnterWorkbench}
        onError={onError}
      />

      <HisResetDrawer
        open={resetDrawerOpen}
        syncStatus={syncStatus}
        summaries={summaries}
        datasources={datasources}
        catalogTypes={catalogTypes}
        defaultDsCode={drawerTargetDs || dsFilter || "__ALL__"}
        onClose={() => setResetDrawerOpen(false)}
        onCompleted={(res) => {
          onMessage(res.detail || "操作完成");
          onChanged();
          void loadRows();
          void loadOverview();
        }}
        onError={onError}
      />
    </div>
  );
};
