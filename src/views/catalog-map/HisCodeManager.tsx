import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Download, Edit3, Plus, Trash2, Upload } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import {
  CatalogMappingItem,
  CatalogTargetTypeItem,
  exportMappingsCsv,
  FORM_CATALOG_OPTIONS,
  HisSourceSummary
} from "./catalogTypes";

interface HisCodeManagerProps {
  summaries: HisSourceSummary[];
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

export const HisCodeManager: React.FC<HisCodeManagerProps> = ({
  summaries,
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
  const [kw, setKw] = useState("");
  const [rows, setRows] = useState<CatalogMappingItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [loading, setLoading] = useState(false);

  const loadRows = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        status: "all",
        limit: String(pageSize),
        offset: String((page - 1) * pageSize)
      });
      if (dsFilter) qs.set("source_ds_code", dsFilter);
      if (catFilter) qs.set("catalog_type", catFilter);
      if (kw.trim()) qs.set("keyword", kw.trim());
      const res = await apiFetch<{ total: number; items: CatalogMappingItem[] }>(
        `/api/v1/catalog/mappings?${qs.toString()}`
      );
      setRows(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载对接系统码表失败");
    } finally {
      setLoading(false);
    }
  }, [dsFilter, catFilter, kw, page, pageSize, onError]);

  useEffect(() => {
    void loadRows();
  }, [loadRows, refreshTick]);

  const handleDelete = async (m: CatalogMappingItem) => {
    if (!m.id) return;
    try {
      await apiFetch(`/api/v1/catalog/mappings/${m.id}`, { method: "DELETE" });
      onMessage(`已删除对接系统编码 ${m.his_item_code}`);
      onChanged();
      void loadRows();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Top Banner */}
      <div className="card tricode-banner his">
        <div>
          <strong style={{ fontSize: 14.5 }}>② 对接系统编码库（多医院 / 多厂商 HIS 码表）</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            按对接系统隔离院内编码；支持单条新增、编辑改绑、Excel/CSV 批量导入与三码对照表导出。
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm" disabled={rows.length === 0} onClick={() => exportMappingsCsv(rows)}>
            <Download size={13} /> 导出当前三码 CSV
          </button>
          <button type="button" className="btn btn-sm" onClick={() => onOpenImport(dsFilter || "DEFAULT")}>
            <Upload size={13} /> Excel/CSV 批量导入
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => onOpenCreate(dsFilter || "DEFAULT")}>
            <Plus size={13} /> 新增对接编码
          </button>
        </div>
      </div>

      {/* Connected HIS Progress Cards */}
      {summaries.length > 0 && (
        <div className="tricode-his-grid">
          {summaries.map((s) => {
            const den = s.total || 1;
            const autoPct = (s.auto_confirmed * 100) / den;
            const manPct = (s.manual_confirmed * 100) / den;
            return (
              <div
                key={s.source_ds_code}
                className="card"
                style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}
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
                <div className="tricode-progress-track" style={{ width: "100%" }}>
                  <div className="tricode-seg-auto" style={{ width: `${autoPct}%` }} />
                  <div className="tricode-seg-manual" style={{ width: `${manPct}%` }} />
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    className={`btn btn-sm ${dsFilter === s.source_ds_code ? "btn-primary" : ""}`}
                    onClick={() => {
                      setDsFilter((prev) => (prev === s.source_ds_code ? "" : s.source_ds_code));
                      setPage(1);
                    }}
                  >
                    {dsFilter === s.source_ds_code ? "已筛选本系统" : "仅看本系统"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onEnterWorkbench(s.source_ds_code)}
                  >
                    去上线对码台 <ArrowRight size={12} />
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
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <select
            className="select"
            style={{ width: 170, fontSize: 12 }}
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
            style={{ width: 140, fontSize: 12 }}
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
          <input
            className="input"
            style={{ width: 250, fontSize: 12.5 }}
            value={kw}
            onChange={(e) => {
              setKw(e.target.value);
              setPage(1);
            }}
            placeholder="搜院内码 / 名称 / 系统码 / 国码..."
          />
        </div>
        <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
          {loading ? "加载中..." : `共 ${total.toLocaleString()} 条对接编码`}
        </span>
      </div>

      {/* Tri-code Ledger Table */}
      <div className="card" style={{ padding: 10, overflowX: "auto" }}>
        <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
          <thead>
            <tr>
              <th>对接系统</th>
              <th>② 对接系统编码</th>
              <th>院内名称 / 规格</th>
              <th>① 系统编码</th>
              <th>③ 国家编码（自动带出）</th>
              <th>状态</th>
              <th style={{ textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: "center", padding: 30, color: "var(--text-muted)" }}>
                  暂无对接系统编码记录
                </td>
              </tr>
            ) : (
              rows.map((m) => (
                <tr key={m.id || `${m.source_ds_code}-${m.his_item_code}`}>
                  <td>
                    <span className="pill pill-gray" style={{ fontFamily: "monospace", fontSize: 11 }}>
                      {m.source_ds_code || "DEFAULT"}
                    </span>
                  </td>
                  <td style={{ fontFamily: "monospace" }}>{m.his_item_code}</td>
                  <td>
                    <strong>{m.his_item_name}</strong>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{m.his_spec || "-"}</div>
                  </td>
                  <td style={{ fontFamily: "monospace", fontWeight: 600, color: "var(--primary)" }}>
                    {m.std_code || "-"}
                  </td>
                  <td style={{ fontFamily: "monospace", color: "var(--success)" }}>{m.insur_code || "-"}</td>
                  <td>
                    <span className={`pill ${m.status === "confirmed" ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                      {m.status === "confirmed" ? "已贯通" : "待对码"}
                    </span>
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
                        onClick={() => void handleDelete(m)}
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
  );
};
