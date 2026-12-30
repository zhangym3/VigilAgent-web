import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCheck,
  Download,
  Edit3,
  Plus,
  RotateCcw,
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
  FORM_CATALOG_OPTIONS,
  HisSourceSummary,
  HisSyncStatusRes
} from "./catalogTypes";
import { HisSyncDrawer } from "./HisSyncDrawer";
import { HisResetDrawer } from "./HisResetDrawer";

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
  const activeTypeOptions =
    catalogTypes && catalogTypes.length > 0
      ? catalogTypes.filter((t) => t.is_active).map((t) => ({ value: t.code, label: t.label }))
      : FORM_CATALOG_OPTIONS;

  const [dsFilter, setDsFilter] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [insurClassFilter, setInsurClassFilter] = useState("");
  const [matchSourceFilter, setMatchSourceFilter] = useState("");

  // Enter / button-only keyword search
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

  const [syncStatus, setSyncStatus] = useState<HisSyncStatusRes | null>(null);
  const [syncDrawerOpen, setSyncDrawerOpen] = useState(false);
  const [resetDrawerOpen, setResetDrawerOpen] = useState(false);
  const [drawerTargetDs, setDrawerTargetDs] = useState<string | undefined>(undefined);
  const [exportingAll, setExportingAll] = useState(false);

  const matrixByDs = useMemo(() => {
    const map = new Map<string, NonNullable<HisSyncStatusRes["matrix"]>[number]>();
    for (const m of syncStatus?.matrix || []) {
      map.set(m.ds_code, m);
    }
    return map;
  }, [syncStatus]);

  const buildFilterQs = useCallback(
    (includePaging: boolean) => {
      const qs = new URLSearchParams({ status: statusFilter || "all" });
      if (includePaging) {
        qs.set("limit", String(pageSize));
        qs.set("offset", String((page - 1) * pageSize));
        qs.set("include_facets", "false");
      }
      if (dsFilter) qs.set("source_ds_code", dsFilter);
      if (catFilter) qs.set("catalog_type", catFilter);
      if (insurClassFilter) qs.set("insur_class", insurClassFilter);
      if (matchSourceFilter) qs.set("match_source", matchSourceFilter);
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());
      return qs;
    },
    [dsFilter, catFilter, statusFilter, insurClassFilter, matchSourceFilter, appliedKw, page, pageSize]
  );

  const loadSyncStatus = useCallback(async () => {
    try {
      const res = await apiFetch<HisSyncStatusRes>("/api/v1/catalog/sync-his/status");
      setSyncStatus(res);
    } catch {
      // ignore if unavailable
    }
  }, []);

  const loadRows = useCallback(async () => {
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
  }, [buildFilterQs, onError]);

  useEffect(() => {
    void loadRows();
  }, [loadRows, refreshTick]);

  useEffect(() => {
    void loadSyncStatus();
  }, [loadSyncStatus, refreshTick]);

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
      await apiDownload(`/api/v1/catalog/mappings/export?${qs.toString()}`, "his_code_library_export.csv");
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
      onMessage(`已批量确认 ${res.confirmed_count} 条对码记录（未绑定标准码的记录已跳过）`);
      setSelectedIds(new Set());
      onChanged();
      void loadRows();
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
    } catch (e) {
      onError(e instanceof Error ? e.message : "批量撤销失败");
    } finally {
      setBulkBusy(false);
    }
  };

  const selectableRowIds = rows.map((r) => r.id).filter((id): id is number => typeof id === "number");
  const allPageSelected =
    selectableRowIds.length > 0 && selectableRowIds.every((id) => selectedIds.has(id));

  const toggleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedIds(new Set(selectableRowIds));
    } else {
      setSelectedIds(new Set());
    }
  };

  const toggleRowSelect = (id: number, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Top Banner */}
      <div className="card tricode-banner his" style={{ flexWrap: "wrap", gap: 10 }}>
        <div style={{ minWidth: 260 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 14.5 }}>HIS编码库（多医院 / 多厂商院内编码明细）</strong>
            <span
              className={`pill ${syncStatus?.configured ? "pill-green" : "pill-amber"}`}
              style={{ fontSize: 11 }}
            >
              {syncStatus?.configured ? `● 契约已就绪：${syncStatus.contract_code}` : "契约待绑定：item_catalog"}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
            {syncStatus?.configured ? (
              <>
                主表 <code style={{ fontFamily: "monospace" }}>{syncStatus.source_table}</code> · 数据源{" "}
                <strong>{syncStatus.ds_name || syncStatus.ds_code}</strong>
                {syncStatus.last_sync?.detail ? ` · 最近操作：${syncStatus.last_sync.detail}` : ""}
              </>
            ) : (
              "按对接系统隔离院内编码；支持试拉预览、分页全量同步、安全重新初始化与 Excel/CSV 导入。"
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => {
              setDrawerTargetDs(dsFilter || syncStatus?.ds_code || undefined);
              setSyncDrawerOpen(true);
            }}
          >
            <Zap size={13} /> 一键同步 HIS 编码
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: "var(--danger)", borderColor: "#FECACA" }}
            onClick={() => {
              setDrawerTargetDs(dsFilter || syncStatus?.ds_code || undefined);
              setResetDrawerOpen(true);
            }}
          >
            <RotateCcw size={13} /> 重新初始化 / 清除数据
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onOpenImport(dsFilter || "DEFAULT")}>
            <Upload size={13} /> Excel/CSV 导入
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onOpenCreate(dsFilter || "DEFAULT")}>
            <Plus size={13} /> 新增编码
          </button>
        </div>
      </div>

      {/* Multi-Source Catalog Conflict Banner */}
      {syncStatus?.conflicts && syncStatus.conflicts.length > 0 && (
        <div
          className="card"
          style={{
            padding: "9px 14px",
            borderColor: "#FDE68A",
            background: "#FFFBEB",
            color: "#92400E",
            fontSize: 12,
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap"
          }}
        >
          <AlertTriangle size={14} />
          <strong>权威源冲突提示：</strong>
          {syncStatus.conflicts.map((c) => (
            <span key={c.catalog_type}>
              「{CAT_META[c.catalog_type]?.label || c.catalog_type}」同时绑定在{" "}
              <code style={{ fontFamily: "monospace" }}>{c.ds_codes.join(" / ")}</code>，请确认权威数据源避免重复导入。
            </span>
          ))}
        </div>
      )}

      {/* Connected HIS Progress Cards with Matrix Coverage */}
      {summaries.length > 0 && (
        <div className="tricode-his-grid">
          {summaries.map((s) => {
            const den = s.total || 1;
            const autoPct = (s.auto_confirmed * 100) / den;
            const manPct = (s.manual_confirmed * 100) / den;
            const mx = matrixByDs.get(s.source_ds_code);
            return (
              <div
                key={s.source_ds_code}
                className="card"
                style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 9 }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: 14.5 }}>{s.ds_name}</strong>
                    <span className="pill pill-gray" style={{ marginLeft: 6, fontFamily: "monospace", fontSize: 11 }}>
                      {s.source_ds_code}
                    </span>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      共 {s.total} 项 · 自动 {s.auto_confirmed} · 人工 {s.manual_confirmed} · 待对 {s.todo_count}
                    </div>
                  </div>
                  <strong
                    className="tabular"
                    style={{
                      fontFamily: "monospace",
                      fontSize: 17,
                      color: s.completion_pct === 100 ? "var(--success)" : "var(--primary)"
                    }}
                  >
                    {s.completion_pct}%
                  </strong>
                </div>

                {mx && mx.contracts.length > 0 && (
                  <div style={{ display: "flex", gap: 5, flexWrap: "wrap", fontSize: 11 }}>
                    {mx.covered_catalog_types.map((ct) => (
                      <span key={ct} className={`pill ${CAT_META[ct]?.pill || "pill-gray"}`} style={{ fontSize: 10.5 }}>
                        {CAT_META[ct]?.label || ct}
                      </span>
                    ))}
                    <span style={{ color: "var(--text-muted)", fontFamily: "monospace" }}>
                      {mx.contracts.map((c) => c.contract_code).join(", ")}
                    </span>
                  </div>
                )}

                <div className="tricode-progress-track" style={{ width: "100%" }}>
                  <div className="tricode-seg-auto" style={{ width: `${autoPct}%` }} />
                  <div className="tricode-seg-manual" style={{ width: `${manPct}%` }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${dsFilter === s.source_ds_code ? "btn-primary" : ""}`}
                      onClick={() => {
                        setDsFilter((prev) => (prev === s.source_ds_code ? "" : s.source_ds_code));
                        setPage(1);
                      }}
                    >
                      {dsFilter === s.source_ds_code ? "已筛选" : "仅看本源"}
                    </button>
                    {mx && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setDrawerTargetDs(s.source_ds_code);
                          setSyncDrawerOpen(true);
                        }}
                      >
                        同步
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: "var(--danger)" }}
                      onClick={() => {
                        setDrawerTargetDs(s.source_ds_code);
                        setResetDrawerOpen(true);
                      }}
                    >
                      重初始化
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onEnterWorkbench(s.source_ds_code)}
                  >
                    去对码台 <ArrowRight size={12} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Filter Bar */}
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
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <select
            className="select"
            style={{ width: 155, fontSize: 12 }}
            value={dsFilter}
            onChange={(e) => {
              setDsFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部对接系统</option>
            {summaries.map((s) => (
              <option key={s.source_ds_code} value={s.source_ds_code}>
                {s.ds_name} ({s.source_ds_code})
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 122, fontSize: 12 }}
            value={catFilter}
            onChange={(e) => {
              setCatFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部大类</option>
            {activeTypeOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 125, fontSize: 12 }}
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">全部状态</option>
            <option value="confirmed">已贯通</option>
            <option value="todo">待对码</option>
            <option value="high">高置信待审 (≥95%)</option>
          </select>
          <select
            className="select"
            style={{ width: 100, fontSize: 12 }}
            value={insurClassFilter}
            onChange={(e) => {
              setInsurClassFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部甲乙丙</option>
            <option value="甲">甲类</option>
            <option value="乙">乙类</option>
            <option value="丙">丙类</option>
          </select>
          <select
            className="select"
            style={{ width: 108, fontSize: 12 }}
            value={matchSourceFilter}
            onChange={(e) => {
              setMatchSourceFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="">全部来源</option>
            <option value="auto">自动匹配</option>
            <option value="manual">人工确认</option>
            <option value="ai">AI推荐</option>
          </select>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <input
              className="input"
              style={{ width: 230, fontSize: 12.5 }}
              value={kwDraft}
              onChange={(e) => setKwDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleApplySearch();
              }}
              placeholder="院内码/名称/标准名/国码，回车检索"
            />
            <button type="button" className="btn btn-sm" onClick={handleApplySearch}>
              <Search size={12} /> 检索
            </button>
            {appliedKw && (
              <button type="button" className="btn btn-sm" onClick={handleClearSearch} title="清空检索词">
                <X size={12} />
              </button>
            )}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
            {loading ? "加载中..." : `共 ${total.toLocaleString()} 条`}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={rows.length === 0}
            onClick={() => exportMappingsCsv(rows)}
          >
            <Download size={12} /> 导出当前页
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={exportingAll || total === 0}
            onClick={() => void handleExportAll()}
          >
            <Download size={12} /> {exportingAll ? "导出中..." : "导出全部筛选"}
          </button>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div
          className="card"
          style={{
            padding: "8px 14px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
            background: "#EFF6FF",
            borderColor: "#BFDBFE",
            fontSize: 12.5
          }}
        >
          <span>
            已选中 <strong>{selectedIds.size}</strong> 条编码记录
          </span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={bulkBusy}
              onClick={() => void handleBulkConfirm()}
            >
              <CheckCheck size={13} /> 批量确认选中
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={bulkBusy}
              onClick={() => void handleBulkRevert()}
            >
              <Undo2 size={13} /> 批量撤销为待审
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: "var(--danger)", borderColor: "#FECACA" }}
              disabled={bulkBusy}
              onClick={() => setConfirmDelete({ kind: "bulk", ids: Array.from(selectedIds) })}
            >
              <Trash2 size={13} /> 批量删除选中
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setSelectedIds(new Set())}>
              取消选择
            </button>
          </div>
        </div>
      )}

      {/* Upgraded Tri-code Ledger Table */}
      <div className="card" style={{ padding: 10, overflowX: "auto" }}>
        <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
          <thead>
            <tr>
              <th style={{ width: 34 }}>
                <input
                  type="checkbox"
                  checked={allPageSelected}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                />
              </th>
              <th>来源 / 大类</th>
              <th>院内编码 / 内码</th>
              <th>院内名称 / 规格 / 甲乙丙</th>
              <th>标准编码 / 中文名 / 桥接</th>
              <th>国家医保码</th>
              <th>状态 / 命中规则</th>
              <th style={{ textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 30, color: "var(--text-muted)" }}>
                  暂无符合条件的 HIS 编码记录
                </td>
              </tr>
            ) : (
              rows.map((m) => {
                const attrs = (m.category_attrs || {}) as Record<string, unknown>;
                const feeId = attrs.his_fee_item_id ? String(attrs.his_fee_item_id) : "";
                const insurCls = attrs.insur_class ? String(attrs.insur_class) : "";
                const altCodes = Array.isArray(attrs.alt_std_codes)
                  ? (attrs.alt_std_codes as string[]).filter(Boolean)
                  : [];
                const altSet = new Set(altCodes);
                const bridgeOnly = (m.bridged_std_codes || []).filter((c) => c && !altSet.has(c));
                const catInfo = CAT_META[m.canonical_catalog_type || m.catalog_type] || {
                  label: m.canonical_catalog_type || m.catalog_type,
                  pill: "pill-gray"
                };
                const isHigh = m.status !== "confirmed" && Number(m.confidence || 0) >= 0.95;

                return (
                  <tr key={m.id || `${m.source_ds_code}-${m.his_item_code}`}>
                    <td>
                      {typeof m.id === "number" && (
                        <input
                          type="checkbox"
                          checked={selectedIds.has(m.id)}
                          onChange={(e) => toggleRowSelect(m.id!, e.target.checked)}
                        />
                      )}
                    </td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                        <span className="pill pill-gray" style={{ fontFamily: "monospace", fontSize: 10.5 }}>
                          {m.source_ds_code || "DEFAULT"}
                        </span>
                        <span className={`pill ${catInfo.pill}`} style={{ fontSize: 10.5 }}>
                          {catInfo.label}
                        </span>
                      </div>
                    </td>
                    <td style={{ fontFamily: "monospace" }}>
                      <div>{m.his_item_code}</div>
                      {feeId && (
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>#{feeId}</div>
                      )}
                    </td>
                    <td>
                      <strong>{m.his_item_name}</strong>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 2, fontSize: 11.5, color: "var(--text-muted)" }}>
                        <span>{m.his_spec || "-"}</span>
                        {insurCls && (
                          <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "0 5px" }}>
                            {insurCls}类
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      {m.std_code || m.std_name ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                            <strong style={{ color: "#0F172A" }}>{m.std_name || "-"}</strong>
                            {bridgeOnly.length > 0 && (
                              <span
                                className="pill pill-purple"
                                style={{ fontSize: 10, padding: "0 4px" }}
                                title={`双轨桥接：${bridgeOnly.join(", ")}`}
                              >
                                桥
                              </span>
                            )}
                            {altCodes.length > 0 && (
                              <span
                                className="pill pill-blue"
                                style={{ fontSize: 10, padding: "0 4px" }}
                                title={`附加标准码：${altCodes.join(", ")}`}
                              >
                                附
                              </span>
                            )}
                          </div>
                          <span style={{ fontFamily: "monospace", fontSize: 11.5, color: "var(--primary)" }}>
                            {m.std_code || "-"}
                          </span>
                        </div>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>-</span>
                      )}
                    </td>
                    <td style={{ fontFamily: "monospace", color: "var(--success)" }}>{m.insur_code || "-"}</td>
                    <td>
                      <div style={{ display: "flex", flexDirection: "column", gap: 3, alignItems: "flex-start" }}>
                        <span
                          className={`pill ${
                            m.status === "confirmed" ? "pill-green" : isHigh ? "pill-blue" : "pill-amber"
                          }`}
                          style={{ fontSize: 11 }}
                        >
                          {m.status === "confirmed" ? "已贯通" : isHigh ? "高置信待审" : "待对码"}
                        </span>
                        {typeof m.matched_rule_count === "number" && m.matched_rule_count > 0 && (
                          <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                            规则 {m.matched_rule_count}
                          </span>
                        )}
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

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <>
          <div
            onClick={() => !bulkBusy && setConfirmDelete(null)}
            style={{
              position: "fixed",
              inset: 0,
              background: "rgba(15, 23, 42, 0.35)",
              zIndex: 1160
            }}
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
                  {confirmDelete.item.his_item_name}）吗？此操作仅删除本条对码记录，不会影响标准编码库或规则绑定。
                </>
              ) : (
                <>
                  确定批量删除选中的 <strong>{confirmDelete.ids.length}</strong> 条编码记录吗？此操作不可撤销。
                </>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                disabled={bulkBusy}
                onClick={() => setConfirmDelete(null)}
              >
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
        defaultDsCode={drawerTargetDs || dsFilter || syncStatus?.ds_code || undefined}
        onClose={() => setSyncDrawerOpen(false)}
        onSynced={(res) => {
          onMessage(res.detail || "HIS 编码同步完成");
          onChanged();
          void loadRows();
          void loadSyncStatus();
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
        defaultDsCode={drawerTargetDs || dsFilter || syncStatus?.ds_code || undefined}
        onClose={() => setResetDrawerOpen(false)}
        onCompleted={(res) => {
          onMessage(res.detail || "操作完成");
          onChanged();
          void loadRows();
          void loadSyncStatus();
        }}
        onError={onError}
      />
    </div>
  );
};
