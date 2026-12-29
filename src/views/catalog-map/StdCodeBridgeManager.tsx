import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, ArrowRight, Download, Edit3, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import {
  getAlignedTargetCodes,
  StdCatalogItem,
  StdCodeBridgeImportPreviewRes,
  StdCodeBridgeItem,
  StdCodeBridgeListRes
} from "./catalogTypes";

interface StdCodeBridgeManagerProps {
  refreshTick: number;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

const CAT_OPTIONS = [
  { value: "", label: "全部大类" },
  { value: "charge", label: "诊疗收费 (charge)" },
  { value: "drug", label: "药品 (drug)" },
  { value: "material", label: "医用耗材 (material)" },
  { value: "disease", label: "疾病诊断 (disease)" },
  { value: "operation", label: "手术操作 (operation)" }
];

function downloadBridgeTemplateCsv(): void {
  const headers = ["旧标准码", "旧项目名称", "新标准码", "新项目名称", "目录大类", "方向", "政策依据"];
  const sample = [
    "003301000010000-00330100001000000",
    "局部浸润麻醉",
    "013301000010000",
    "局部麻醉费（局部浸润麻醉）",
    "charge",
    "bidirectional",
    "麻醉类立项指南新旧对照示例"
  ];
  const csv = "\uFEFF" + headers.join(",") + "\n" + sample.join(",") + "\n";
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "std_code_bridge_template.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const StdCodeBridgeManager: React.FC<StdCodeBridgeManagerProps> = ({
  refreshTick,
  onMessage,
  onError,
  onChanged
}) => {
  const [kw, setKw] = useState("");
  const [appliedKw, setAppliedKw] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const [activeOnly, setActiveOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [items, setItems] = useState<StdCodeBridgeItem[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState({
    total_bridge_count: 0,
    active_bridge_count: 0,
    bridged_rule_count: 0,
    total_01_bindings: 0
  });
  const [loading, setLoading] = useState(false);

  // Add/Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StdCodeBridgeItem | null>(null);
  const [fSrcCode, setFSrcCode] = useState("");
  const [fSrcName, setFSrcName] = useState("");
  const [fDstCode, setFDstCode] = useState("");
  const [fDstName, setFDstName] = useState("");
  const [fCatType, setFCatType] = useState("charge");
  const [fDirection, setFDirection] = useState<"bidirectional" | "forward">("bidirectional");
  const [fPolicyRef, setFPolicyRef] = useState("");
  const [fActive, setFActive] = useState(true);
  const [srcQuery, setSrcQuery] = useState("");
  const [srcHits, setSrcHits] = useState<StdCatalogItem[]>([]);
  const [dstQuery, setDstQuery] = useState("");
  const [dstHits, setDstHits] = useState<StdCatalogItem[]>([]);
  const [saving, setSaving] = useState(false);

  // Batch import modal state
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<StdCodeBridgeImportPreviewRes | null>(null);
  const [importing, setImporting] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        page: String(page),
        page_size: String(pageSize)
      });
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());
      if (catFilter) qs.set("catalog_type", catFilter);
      if (activeOnly) qs.set("active_only", "true");
      const res = await apiFetch<StdCodeBridgeListRes>(`/api/v1/catalog/std-code-bridges?${qs.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
      if (res.summary) setSummary(res.summary);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载双轨标准码桥失败");
    } finally {
      setLoading(false);
    }
  }, [page, pageSize, appliedKw, catFilter, activeOnly, onError]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  useEffect(() => {
    if (!modalOpen || !srcQuery.trim()) {
      setSrcHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({ catalog_type: fCatType || "charge", keyword: srcQuery.trim(), limit: "6" });
      void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
        .then((res) => setSrcHits(res.items || []))
        .catch(() => setSrcHits([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [modalOpen, fCatType, srcQuery]);

  useEffect(() => {
    if (!modalOpen || !dstQuery.trim()) {
      setDstHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({ catalog_type: fCatType || "charge", keyword: dstQuery.trim(), limit: "6" });
      void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
        .then((res) => setDstHits(res.items || []))
        .catch(() => setDstHits([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [modalOpen, fCatType, dstQuery]);

  const openCreate = () => {
    setEditing(null);
    setFSrcCode("");
    setFSrcName("");
    setFDstCode("");
    setFDstName("");
    setFCatType("charge");
    setFDirection("bidirectional");
    setFPolicyRef("");
    setFActive(true);
    setSrcQuery("");
    setSrcHits([]);
    setDstQuery("");
    setDstHits([]);
    setModalOpen(true);
  };

  const openEdit = (row: StdCodeBridgeItem) => {
    setEditing(row);
    setFSrcCode(row.source_code);
    setFSrcName(row.source_name);
    setFDstCode(row.target_code);
    setFDstName(row.target_name);
    setFCatType(row.catalog_type || "charge");
    setFDirection(row.direction || "bidirectional");
    setFPolicyRef(row.policy_ref || "");
    setFActive(row.is_active);
    setSrcQuery("");
    setSrcHits([]);
    setDstQuery("");
    setDstHits([]);
    setModalOpen(true);
  };

  const handleSave = async () => {
    if (!fSrcCode.trim() || !fDstCode.trim()) {
      onError("请填写源标准码和目标标准码");
      return;
    }
    if (fSrcCode.trim() === fDstCode.trim()) {
      onError("源标准码与目标标准码不能相同");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/v1/catalog/std-code-bridges/${encodeURIComponent(editing.scope_code)}`, {
          method: "PUT",
          body: JSON.stringify({
            source_name: fSrcName.trim(),
            target_name: fDstName.trim(),
            catalog_type: fCatType,
            direction: fDirection,
            policy_ref: fPolicyRef.trim(),
            is_active: fActive
          })
        });
        onMessage(`已更新双轨桥接「${fSrcCode.trim()} ${fDirection === "bidirectional" ? "↔" : "→"} ${fDstCode.trim()}」`);
      } else {
        await apiFetch("/api/v1/catalog/std-code-bridges", {
          method: "POST",
          body: JSON.stringify({
            source_code: fSrcCode.trim(),
            target_code: fDstCode.trim(),
            source_name: fSrcName.trim() || null,
            target_name: fDstName.trim() || null,
            catalog_type: fCatType,
            direction: fDirection,
            source_label: "manual",
            policy_ref: fPolicyRef.trim(),
            is_active: fActive
          })
        });
        onMessage(`已新增双轨桥接「${fSrcCode.trim()} ${fDirection === "bidirectional" ? "↔" : "→"} ${fDstCode.trim()}」`);
      }
      setModalOpen(false);
      onChanged();
      void loadList();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存双轨标准码桥失败");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (row: StdCodeBridgeItem) => {
    try {
      await apiFetch(`/api/v1/catalog/std-code-bridges/${encodeURIComponent(row.scope_code)}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !row.is_active })
      });
      onMessage(`已${!row.is_active ? "启用" : "停用"}桥接「${row.source_code} ↔ ${row.target_code}」`);
      onChanged();
      void loadList();
    } catch (e) {
      onError(e instanceof Error ? e.message : "切换状态失败");
    }
  };

  const handleDelete = async (row: StdCodeBridgeItem) => {
    const label = row.local_overridden ? "撤销分院本地覆盖并恢复总院配置" : `删除双轨桥接「${row.source_code} ↔ ${row.target_code}」`;
    if (!window.confirm(`确定要${label}吗？`)) return;
    try {
      await apiFetch(`/api/v1/catalog/std-code-bridges/${encodeURIComponent(row.scope_code)}`, {
        method: "DELETE"
      });
      onMessage(`已${row.local_overridden ? "撤销本地覆盖" : "删除桥接记录"}`);
      onChanged();
      void loadList();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败");
    }
  };

  const runBatchImport = async (dryRun: boolean) => {
    if (!importFile) {
      onError("请先选择 CSV 或 Excel (.xlsx) 对照表文件");
      return;
    }
    setImporting(true);
    try {
      const fd = new FormData();
      fd.append("file", importFile);
      fd.append("dry_run", dryRun ? "true" : "false");
      fd.append("source_label", importFile.name.toLowerCase().endsWith(".xlsx") ? "excel_import" : "csv_import");
      const res = await apiFetch<StdCodeBridgeImportPreviewRes>(
        "/api/v1/catalog/std-code-bridges/batch-import-file",
        { method: "POST", body: fd }
      );
      setImportPreview(res);
      if (!dryRun) {
        onMessage(`已成功导入 ${res.written_count} 条双轨标准码桥接，规则缓存已自动失效刷新`);
        setImportOpen(false);
        setImportFile(null);
        setImportPreview(null);
        onChanged();
        void loadList();
      }
    } catch (e) {
      onError(e instanceof Error ? e.message : "解析导入文件失败");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Summary KPI strip */}
      <div
        className="card"
        style={{
          padding: "12px 14px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 12
        }}
      >
        <div>
          <strong style={{ fontSize: 13.5 }}>标准码双轨等价桥（旧国标 00... ↔ 立项指南新码 01...）</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            严格 1-hop 精确键互通，杜绝前缀盲替误匹配；配置后无需修改院内主对码即可同时命中新旧规则与排斥/合并项目组。
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ fontSize: 12 }}>
            已启用桥接：<strong style={{ color: "var(--primary)", fontSize: 14 }}>{summary.active_bridge_count}</strong>
            <span style={{ color: "var(--text-muted)" }}> / {summary.total_bridge_count}</span>
          </div>
          <div style={{ fontSize: 12 }}>
            联动规则：<strong style={{ color: "var(--success)", fontSize: 14 }}>{summary.bridged_rule_count}</strong>
          </div>
          <div style={{ fontSize: 12 }}>
            全库 01... 立项指南绑定：<strong style={{ fontSize: 14 }}>{summary.total_01_bindings}</strong>
          </div>
        </div>
      </div>

      {/* Filter & Actions Toolbar */}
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
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <Search size={13} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ width: 250, paddingLeft: 26, fontSize: 12 }}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder="搜编码 / 项目名称 / 政策依据..."
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setPage(1);
                  setAppliedKw(kw);
                }
              }}
            />
          </div>
          <select
            className="select"
            style={{ fontSize: 12 }}
            value={catFilter}
            onChange={(e) => {
              setPage(1);
              setCatFilter(e.target.value);
            }}
          >
            {CAT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => {
                setPage(1);
                setActiveOnly(e.target.checked);
              }}
            />
            仅看启用
          </label>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setPage(1);
              setAppliedKw(kw);
            }}
          >
            查询
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setImportFile(null);
              setImportPreview(null);
              setImportOpen(true);
            }}
          >
            <Upload size={13} /> 批量导入对照表
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={13} /> 新增双轨桥接
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card" style={{ padding: 0, overflowX: "auto" }}>
        <table className="table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr>
              <th>源标准码（通常为旧国标 00...）</th>
              <th style={{ width: 92, textAlign: "center" }}>方向</th>
              <th>目标标准码（通常为立项指南 01...）</th>
              <th style={{ width: 90 }}>大类</th>
              <th style={{ width: 150 }}>联动影响</th>
              <th>政策依据 / 来源</th>
              <th style={{ width: 80, textAlign: "center" }}>启用</th>
              <th style={{ width: 110, textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 24, color: "var(--text-muted)" }}>
                  加载中...
                </td>
              </tr>
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                  暂无双轨标准码桥接记录，点击「新增双轨桥接」或「批量导入对照表」开始配置。
                </td>
              </tr>
            ) : (
              items.map((row) => (
                <tr key={row.scope_code}>
                  <td>
                    <div style={{ fontFamily: "monospace", fontWeight: 600 }}>{row.source_code}</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{row.source_name || "（未填名称）"}</div>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <span
                      className={`pill ${row.direction === "bidirectional" ? "pill-green" : "pill-blue"}`}
                      style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11 }}
                    >
                      {row.direction === "bidirectional" ? (
                        <>
                          <ArrowLeftRight size={11} /> 双向
                        </>
                      ) : (
                        <>
                          <ArrowRight size={11} /> 单向
                        </>
                      )}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontFamily: "monospace", fontWeight: 600 }}>{row.target_code}</div>
                    <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{row.target_name || "（未填名称）"}</div>
                  </td>
                  <td>
                    <span className="pill pill-gray" style={{ fontSize: 11 }}>
                      {row.catalog_type}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      <span className="pill pill-blue" style={{ fontSize: 11 }}>
                        源规则 {row.source_rule_count}
                      </span>
                      <span className="pill pill-purple" style={{ fontSize: 11 }}>
                        目标规则 {row.target_rule_count}
                      </span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                      已对码 HIS：{row.mapped_his_count} 项
                    </div>
                  </td>
                  <td>
                    <div style={{ fontSize: 11.5 }}>{row.policy_ref || "-"}</div>
                    <div style={{ display: "flex", gap: 4, marginTop: 2, flexWrap: "wrap" }}>
                      <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                        {row.source_label}
                      </span>
                      {row.is_inherited && (
                        <span className="pill pill-amber" style={{ fontSize: 10.5 }}>
                          {row.local_overridden ? "总院继承 · 本地覆盖" : "总院继承"}
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <input
                      type="checkbox"
                      checked={row.is_active}
                      onChange={() => void handleToggleActive(row)}
                      aria-label={`切换 ${row.source_code} 启用状态`}
                    />
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: "2px 6px", marginRight: 4 }}
                      title="编辑"
                      onClick={() => openEdit(row)}
                    >
                      <Edit3 size={12} />
                    </button>
                    {(!row.is_inherited || row.local_overridden) && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 6px", color: "var(--danger)" }}
                        title={row.local_overridden ? "撤销本地覆盖" : "删除"}
                        onClick={() => void handleDelete(row)}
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

      {/* Add / Edit Bridge Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-box" style={{ width: "min(720px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <strong style={{ fontSize: 15 }}>
                  {editing ? "编辑双轨标准码桥接" : "新增双轨标准码桥接"}
                </strong>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  按官方新旧对照关系登记精确映射，保存后立即失效重加载规则缓存
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="tricode-form-grid">
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>目录大类</span>
                <select className="select" value={fCatType} onChange={(e) => setFCatType(e.target.value)}>
                  {CAT_OPTIONS.filter((o) => o.value).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>桥接方向</span>
                <select
                  className="select"
                  value={fDirection}
                  onChange={(e) => setFDirection(e.target.value as "bidirectional" | "forward")}
                >
                  <option value="bidirectional">双向互通（推荐：新旧码相互命中对方规则与分组）</option>
                  <option value="forward">单向（仅源标准码 → 目标标准码）</option>
                </select>
              </label>

              {/* Source Picker */}
              <div
                style={{
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-soft)",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6
                }}
              >
                <strong style={{ fontSize: 12 }}>源标准码（旧国标 00...）*</strong>
                {!editing && (
                  <input
                    className="input"
                    style={{ fontSize: 12 }}
                    value={srcQuery}
                    onChange={(e) => setSrcQuery(e.target.value)}
                    placeholder="搜索标准目录快速选定源编码..."
                  />
                )}
                {!editing && srcHits.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 120, overflowY: "auto" }}>
                    {srcHits.map((it) => {
                      const aligned = getAlignedTargetCodes(it);
                      return (
                        <button
                          key={`src-${it.id}`}
                          type="button"
                          className="btn btn-sm"
                          style={{ justifyContent: "space-between", textAlign: "left", fontSize: 11.5 }}
                          onClick={() => {
                            setFSrcCode(aligned.std_code);
                            setFSrcName(it.item_name);
                            setSrcQuery("");
                            setSrcHits([]);
                          }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <code style={{ marginRight: 4 }}>{aligned.std_code}</code>
                            {it.item_name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  className="input"
                  style={{ fontFamily: "monospace", fontSize: 12 }}
                  value={fSrcCode}
                  disabled={!!editing}
                  onChange={(e) => setFSrcCode(e.target.value)}
                  placeholder="如 003301000010000-00330100001000000"
                />
                <input
                  className="input"
                  style={{ fontSize: 12 }}
                  value={fSrcName}
                  onChange={(e) => setFSrcName(e.target.value)}
                  placeholder="源项目名称（留空自动查标准库补全）"
                />
              </div>

              {/* Target Picker */}
              <div
                style={{
                  background: "var(--bg-subtle)",
                  border: "1px solid var(--border-soft)",
                  borderRadius: 10,
                  padding: 10,
                  display: "flex",
                  flexDirection: "column",
                  gap: 6
                }}
              >
                <strong style={{ fontSize: 12 }}>目标标准码（立项指南新码 01...）*</strong>
                {!editing && (
                  <input
                    className="input"
                    style={{ fontSize: 12 }}
                    value={dstQuery}
                    onChange={(e) => setDstQuery(e.target.value)}
                    placeholder="搜索标准目录快速选定目标编码..."
                  />
                )}
                {!editing && dstHits.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 3, maxHeight: 120, overflowY: "auto" }}>
                    {dstHits.map((it) => {
                      const aligned = getAlignedTargetCodes(it);
                      return (
                        <button
                          key={`dst-${it.id}`}
                          type="button"
                          className="btn btn-sm"
                          style={{ justifyContent: "space-between", textAlign: "left", fontSize: 11.5 }}
                          onClick={() => {
                            setFDstCode(aligned.std_code);
                            setFDstName(it.item_name);
                            setDstQuery("");
                            setDstHits([]);
                          }}
                        >
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <code style={{ marginRight: 4 }}>{aligned.std_code}</code>
                            {it.item_name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  className="input"
                  style={{ fontFamily: "monospace", fontSize: 12 }}
                  value={fDstCode}
                  disabled={!!editing}
                  onChange={(e) => setFDstCode(e.target.value)}
                  placeholder="如 013301000010000"
                />
                <input
                  className="input"
                  style={{ fontSize: 12 }}
                  value={fDstName}
                  onChange={(e) => setFDstName(e.target.value)}
                  placeholder="目标项目名称（留空自动查标准库补全）"
                />
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                <span style={{ fontWeight: 600 }}>政策依据 / 对照来源备注</span>
                <input
                  className="input"
                  style={{ fontSize: 12 }}
                  value={fPolicyRef}
                  onChange={(e) => setFPolicyRef(e.target.value)}
                  placeholder="如 吉林省医保局《麻醉类医疗服务价格项目立项指南新旧对照表》"
                />
              </label>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, gridColumn: "1 / -1" }}>
                <input type="checkbox" checked={fActive} onChange={(e) => setFActive(e.target.checked)} />
                启用该双轨桥接
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                取消
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleSave()}>
                {saving ? "保存中..." : "保存桥接配置"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Import Modal */}
      {importOpen && (
        <div className="modal-backdrop" onClick={() => setImportOpen(false)}>
          <div className="modal-box" style={{ width: "min(760px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <strong style={{ fontSize: 15 }}>批量导入立项指南新旧标准码对照表</strong>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                  支持 `.csv`（UTF-8 / GBK）与 `.xlsx`，自动校验并预演规则/对码命中数量
                </div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setImportOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
              <button type="button" className="btn btn-sm" onClick={downloadBridgeTemplateCsv}>
                <Download size={13} /> 下载 CSV 模板
              </button>
              <input
                type="file"
                accept=".csv,.xlsx"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  setImportFile(f);
                  setImportPreview(null);
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={!importFile || importing}
                onClick={() => void runBatchImport(true)}
              >
                {importing ? "校验中..." : "校验并预演 (Dry Run)"}
              </button>
            </div>

            {importPreview && (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", gap: 12, fontSize: 12, flexWrap: "wrap" }}>
                  <span>总行数：<strong>{importPreview.total_rows}</strong></span>
                  <span style={{ color: "var(--success)" }}>通过校验：<strong>{importPreview.valid_count}</strong></span>
                  <span style={{ color: importPreview.error_count > 0 ? "var(--danger)" : "var(--text-muted)" }}>
                    错误行：<strong>{importPreview.error_count}</strong>
                  </span>
                </div>

                {importPreview.errors.length > 0 && (
                  <div
                    style={{
                      background: "var(--bg-subtle)",
                      border: "1px solid var(--border-soft)",
                      borderRadius: 8,
                      padding: 8,
                      maxHeight: 120,
                      overflowY: "auto",
                      fontSize: 11.5,
                      color: "var(--danger)"
                    }}
                  >
                    {importPreview.errors.map((err, i) => (
                      <div key={i}>
                        第 {err.row_no} 行：{err.reason}（{err.source_code || "空"} → {err.target_code || "空"}）
                      </div>
                    ))}
                  </div>
                )}

                {importPreview.preview.length > 0 && (
                  <div style={{ maxHeight: 260, overflow: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                    <table className="table" style={{ width: "100%", fontSize: 11.5 }}>
                      <thead>
                        <tr>
                          <th>行号</th>
                          <th>源标准码</th>
                          <th>目标标准码</th>
                          <th>方向</th>
                          <th>规则命中</th>
                        </tr>
                      </thead>
                      <tbody>
                        {importPreview.preview.map((p) => (
                          <tr key={p.row_no}>
                            <td>{p.row_no}</td>
                            <td>
                              <code>{p.source_code}</code>
                              <div style={{ color: "var(--text-muted)" }}>{p.source_name || "-"}</div>
                            </td>
                            <td>
                              <code>{p.target_code}</code>
                              <div style={{ color: "var(--text-muted)" }}>{p.target_name || "-"}</div>
                            </td>
                            <td>{p.direction === "bidirectional" ? "双向" : "单向"}</td>
                            <td>
                              源 {p.source_rule_count} / 目标 {p.target_rule_count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setImportOpen(false)}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!importPreview || importPreview.valid_count === 0 || importing}
                onClick={() => void runBatchImport(false)}
              >
                {importing ? "导入中..." : `确认导入 ${importPreview?.valid_count || 0} 条`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
