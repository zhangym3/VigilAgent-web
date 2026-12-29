import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Edit3, FolderTree, Layers, Plus, Upload, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { CategoryCreateDrawer, CategoryKindType } from "./CategoryCreateDrawer";
import { CategoryGovernanceHub } from "./CategoryGovernanceHub";
import { ItemGroupManager } from "./ItemGroupManager";
import { StdCodeBridgeManager } from "./StdCodeBridgeManager";
import {
  CAT_BADGE_META,
  CatalogTargetTypeItem,
  DRUG_SUBSCOPES,
  FORM_CATALOG_OPTIONS,
  getAlignedTargetCodes,
  getCatalogBadgeMeta,
  ImportTargetType,
  INSUR_CLASS_OPTIONS,
  StdCatalogItem,
  StdCategoryItem
} from "./catalogTypes";

interface StdCodeManagerProps {
  mode: "sys" | "nat";
  refreshTick: number;
  catalogTypes?: CatalogTargetTypeItem[];
  onOpenImport: (target: Exclude<ImportTargetType, "his">) => void;
  onJumpToMapWithCat: (catCode: string, mode: "std" | "his_fee", catalogType?: string) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

const STD_TYPE_OPTIONS = [
  { value: "drug", label: "药品 (drug)" },
  { value: "drug_yb", label: "医保药品 (drug_yb)" },
  { value: "herb_yb", label: "中药饮片 (herb_yb)" },
  { value: "material", label: "医用耗材 (material)" },
  { value: "charge", label: "诊疗收费 (charge)" },
  { value: "disease", label: "疾病 ICD-10 (disease)" },
  { value: "operation", label: "手术 ICD-9 (operation)" }
];

function mapCatToImportTarget(cat: string): Exclude<ImportTargetType, "his"> {
  if (cat === "herb_yb") return "std_herb";
  if (cat === "drug" || cat === "drug_yb") return "std_drug";
  if (cat === "material") return "std_material";
  if (cat === "disease") return "std_disease";
  if (cat === "operation") return "std_operation";
  return "std_charge";
}

export const StdCodeManager: React.FC<StdCodeManagerProps> = ({
  mode,
  refreshTick,
  catalogTypes,
  onOpenImport,
  onJumpToMapWithCat,
  onMessage,
  onError,
  onChanged
}) => {
  const activeTypeOptions =
    catalogTypes && catalogTypes.length > 0
      ? catalogTypes.filter((t) => t.is_active).map((t) => ({ value: t.code, label: t.label }))
      : FORM_CATALOG_OPTIONS;
  const stdFormTypeOptions = [
    ...activeTypeOptions,
    ...(activeTypeOptions.some((o) => o.value === "drug")
      ? [
          { value: "drug_yb", label: "医保药品 (drug_yb)" },
          { value: "herb_yb", label: "中药饮片 (herb_yb)" }
        ]
      : [])
  ];
  const [viewMode, setViewMode] = useState<"list" | "cat" | "group" | "bridge">("list");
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

  // Edit / Create StdItem Modal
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
      if (mode === "sys" && missingInsur) qs.set("missing_insur", "true");
      if (mode === "nat" && includeInactive) qs.set("include_inactive", "true");
      const res = await apiFetch<{ total: number; items: StdCatalogItem[] }>(
        `/api/v1/catalog/std-items?${qs.toString()}`
      );
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载编码库失败");
    } finally {
      setLoading(false);
    }
  }, [catFilter, drugScope, appliedKw, mode, missingInsur, includeInactive, page, pageSize, onError]);

  useEffect(() => {
    setViewMode("list");
    setPage(1);
  }, [mode]);

  useEffect(() => {
    if (viewMode === "list") {
      void loadList();
    }
  }, [viewMode, loadList, refreshTick]);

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
          `已更新${mode === "nat" ? "国家编码" : "系统编码"}「${effStd}」` +
            (synced > 0 ? `，已联动刷新 ${synced} 条院内对码` : "")
        );
      } else {
        await apiFetch(`/api/v1/catalog/std-items`, {
          method: "POST",
          body: JSON.stringify(payload)
        });
        onMessage(`已新增${mode === "nat" ? "国家编码" : "系统编码"}「${effStd}」`);
      }
      setModalOpen(false);
      onChanged();
      void loadList();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存编码失败");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Top Banner */}
      <div className={`card tricode-banner ${mode === "nat" ? "nat" : ""}`}>
        <div>
          <strong style={{ fontSize: 14.5 }}>
            {mode === "sys"
              ? "① 系统编码库（平台控费规则唯一锚点）"
              : "③ 国家编码库（国家 / 省医保局贯标目录）"}
          </strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            {mode === "sys"
              ? "内置绑定国家编码；医院上线对码时只需将「对接系统编码」绑到「系统编码」，即可自动带出国家编码与控费规则。"
              : "独立维护官方贯标码、参考限价与启用状态；修改或批量升级国家编码后可同步刷新所有已对接的院内项目。"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {mode === "sys" && (
            <div style={{ display: "inline-flex", gap: 4, flexWrap: "wrap" }}>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === "list" ? "btn-primary" : ""}`}
                onClick={() => setViewMode("list")}
              >
                编码列表
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === "cat" ? "btn-primary" : ""}`}
                onClick={() => setViewMode("cat")}
              >
                <FolderTree size={13} /> 分类与规则
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === "group" ? "btn-primary" : ""}`}
                onClick={() => setViewMode("group")}
              >
                <Layers size={13} /> 控费业务分组
              </button>
              <button
                type="button"
                className={`btn btn-sm ${viewMode === "bridge" ? "btn-primary" : ""}`}
                onClick={() => setViewMode("bridge")}
              >
                <ArrowLeftRight size={13} /> 双轨标准码桥
              </button>
            </div>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onOpenImport(viewMode === "group" ? "rule_group" : mapCatToImportTarget(catFilter))}
          >
            <Upload size={13} /> Excel/CSV 批量导入
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
            <Plus size={13} /> {mode === "sys" ? "新增系统编码" : "新增国家编码"}
          </button>
        </div>
      </div>

      {/* Category & Rule / Cost-Control Group Sub-views (only under Tab 2 ① 系统编码) */}
      {mode === "sys" && viewMode === "bridge" ? (
        <StdCodeBridgeManager
          refreshTick={refreshTick}
          onMessage={onMessage}
          onError={onError}
          onChanged={onChanged}
        />
      ) : mode === "sys" && viewMode === "group" ? (
        <ItemGroupManager
          refreshTick={refreshTick}
          onOpenImport={() => onOpenImport("rule_group")}
          onMessage={onMessage}
          onError={onError}
          onChanged={onChanged}
        />
      ) : mode === "sys" && viewMode === "cat" ? (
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
              <input
                className="input"
                style={{ width: 270, fontSize: 12.5 }}
                value={kw}
                onChange={(e) => setKw(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setPage(1);
                    setAppliedKw(kw);
                  }
                }}
                placeholder={
                  mode === "sys"
                    ? "搜系统编码 / 名称 / 内置国家编码 (Enter)"
                    : "搜国家编码 / 官方名称 / 关联系统码 (Enter)"
                }
              />
              <select
                className="select"
                style={{ width: 145, fontSize: 12 }}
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
              {(!catFilter || catFilter === "drug") && (
                <select
                  className="select"
                  style={{ width: 112, fontSize: 12 }}
                  value={drugScope}
                  onChange={(e) => {
                    setDrugScope(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="all">全部药品</option>
                  {DRUG_SUBSCOPES.map((s) => (
                    <option key={s.code} value={s.code}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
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
              {mode === "sys" ? (
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={missingInsur}
                    onChange={(e) => {
                      setMissingInsur(e.target.checked);
                      setPage(1);
                    }}
                  />
                  仅看未绑国家编码
                </label>
              ) : (
                <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={includeInactive}
                    onChange={(e) => {
                      setIncludeInactive(e.target.checked);
                      setPage(1);
                    }}
                  />
                  含已废止国码
                </label>
              )}
            </div>
            <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {loading ? "加载中..." : `共 ${total.toLocaleString()} 条记录`}
            </span>
          </div>

          {/* Table */}
          <div className="card" style={{ padding: 10, overflowX: "auto" }}>
            <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
              <thead>
                <tr>
                  <th>大类</th>
                  {mode === "sys" ? (
                    <>
                      <th>① 系统编码</th>
                      <th>标准名称 / 规格</th>
                      <th>③ 内置国家编码</th>
                      <th>控费分类 / 规则</th>
                      <th style={{ textAlign: "right" }}>已对接院内</th>
                    </>
                  ) : (
                    <>
                      <th>③ 国家编码（医保贯标）</th>
                      <th>官方名称 / 规格</th>
                      <th style={{ textAlign: "right" }}>参考限价</th>
                      <th>关联 ① 系统编码</th>
                      <th>状态</th>
                    </>
                  )}
                  <th style={{ textAlign: "right" }}>操作</th>
                </tr>
              </thead>
              <tbody>
                {items.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: "center", padding: 32, color: "var(--text-muted)" }}>
                      暂无匹配记录，可调整筛选或点击右上角新增 / 批量导入
                    </td>
                  </tr>
                ) : (
                  items.map((it) => {
                    const aligned = getAlignedTargetCodes(it);
                    const badge = getCatalogBadgeMeta(it.catalog_type, catalogTypes);
                    return (
                      <tr key={it.id}>
                        <td>
                          <span className={`pill ${badge.cls}`} style={{ fontSize: 11 }}>
                            {badge.label}
                          </span>
                        </td>
                        {mode === "sys" ? (
                          <>
                            <td style={{ fontFamily: "monospace", fontWeight: 700, color: "var(--primary)" }}>
                              {aligned.std_code || it.std_code}
                            </td>
                            <td>
                              <strong>{it.item_name}</strong>
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                {it.spec || "-"}
                                {it.unit ? ` · ${it.unit}` : ""}
                              </div>
                            </td>
                            <td style={{ fontFamily: "monospace" }}>
                              {aligned.insur_code ? (
                                <span style={{ color: "var(--success)", fontWeight: 600 }}>{aligned.insur_code}</span>
                              ) : (
                                <span className="pill pill-red" style={{ fontSize: 11 }}>
                                  未绑定
                                </span>
                              )}
                            </td>
                            <td>
                              <span style={{ fontSize: 12 }}>{it.category_name || it.category_code || "-"}</span>
                              {(it.effective_rule_count || 0) > 0 && (
                                <span className="pill pill-blue" style={{ marginLeft: 6, fontSize: 10.5 }}>
                                  {it.effective_rule_count}规则
                                </span>
                              )}
                            </td>
                            <td className="tabular" style={{ textAlign: "right", fontFamily: "monospace" }}>
                              {it.his_mapped_count || 0}
                            </td>
                          </>
                        ) : (
                          <>
                            <td style={{ fontFamily: "monospace", fontWeight: 700, color: "var(--success)" }}>
                              {aligned.insur_code || it.insur_code || "-"}
                            </td>
                            <td>
                              <strong>{it.item_name}</strong>
                              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                                {it.spec || "-"}
                                {it.manufacturer ? ` · ${it.manufacturer}` : ""}
                              </div>
                            </td>
                            <td className="tabular" style={{ textAlign: "right", fontFamily: "monospace" }}>
                              ¥{it.ref_price || "0.0000"}
                            </td>
                            <td style={{ fontFamily: "monospace", color: "var(--primary)", fontWeight: 600 }}>
                              {aligned.std_code || "-"}
                            </td>
                            <td>
                              <span className={`pill ${it.is_active === false ? "pill-gray" : "pill-green"}`} style={{ fontSize: 11 }}>
                                {it.is_active === false ? "已废止" : "启用中"}
                              </span>
                            </td>
                          </>
                        )}
                        <td style={{ textAlign: "right" }}>
                          <button type="button" className="btn btn-sm" onClick={() => openEditModal(it)}>
                            <Edit3 size={12} /> 编辑
                          </button>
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
        </>
      )}

      {/* Create / Edit StdItem Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-box" style={{ width: "min(620px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>
                {editing
                  ? `编辑${mode === "nat" ? "国家编码" : "系统编码"} #${editing.id}`
                  : `新增${mode === "nat" ? "国家编码" : "系统编码"}`}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div className="tricode-form-grid">
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>目录大类 *</span>
                <select className="select" value={fCatType} onChange={(e) => setFCatType(e.target.value)}>
                  {stdFormTypeOptions.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>参考限价（元）</span>
                <input className="input" style={{ fontFamily: "monospace" }} value={fPrice} onChange={(e) => setFPrice(e.target.value)} />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>① 系统编码（规则锚点）*</span>
                <input
                  className="input"
                  style={{ fontFamily: "monospace" }}
                  value={fStdCode}
                  onChange={(e) => setFStdCode(e.target.value)}
                  placeholder="如 XC01AA01A00101"
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>③ 国家编码（内置医保贯标码）</span>
                <input
                  className="input"
                  style={{ fontFamily: "monospace" }}
                  value={fInsurCode}
                  onChange={(e) => setFInsurCode(e.target.value)}
                  placeholder="如 XC01AA01A001010100001"
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                <span style={{ fontWeight: 600 }}>标准项目名称 *</span>
                <input className="input" value={fName} onChange={(e) => setFName(e.target.value)} placeholder="正式标准名称" />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>通用名</span>
                <input className="input" value={fGeneric} onChange={(e) => setFGeneric(e.target.value)} />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>规格 / 型号</span>
                <input className="input" value={fSpec} onChange={(e) => setFSpec(e.target.value)} />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>计价单位</span>
                <input className="input" value={fUnit} onChange={(e) => setFUnit(e.target.value)} placeholder="如 盒 / 次 / 支" />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>控费分类编码</span>
                <input className="input" style={{ fontFamily: "monospace" }} value={fCategory} onChange={(e) => setFCategory(e.target.value)} placeholder="如 1204 / C14" />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>医保甲乙丙</span>
                <select className="select" value={fInsurClass} onChange={(e) => setFInsurClass(e.target.value)}>
                  <option value="">不指定</option>
                  {INSUR_CLASS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>启用状态</span>
                <select className="select" value={fActive ? "1" : "0"} onChange={(e) => setFActive(e.target.value === "1")}>
                  <option value="1">启用中</option>
                  <option value="0">已废止（软停用）</option>
                </select>
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                <span style={{ fontWeight: 600 }}>限用范围 / 备注</span>
                <input className="input" value={fScope} onChange={(e) => setFScope(e.target.value)} />
              </label>

              {editing && (
                <label
                  style={{
                    gridColumn: "1 / -1",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    fontSize: 12,
                    cursor: "pointer"
                  }}
                >
                  <input type="checkbox" checked={fSyncMaps} onChange={(e) => setFSyncMaps(e.target.checked)} />
                  同步刷新所有已对接该系统编码的院内项目（国家编码 / 标准名称 / 分类）
                </label>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                取消
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleSave()}>
                {saving ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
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
