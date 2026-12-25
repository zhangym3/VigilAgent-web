import React, { useCallback, useEffect, useState } from "react";
import { Plus, ShieldCheck, Upload } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { CategoryTreePanel } from "./CategoryTreePanel";
import {
  CatalogMappingItem,
  CategoryRulesRes,
  CAT_BADGE_META,
  DRUG_SUBSCOPES,
  StdCatalogItem,
  StdCategoryItem
} from "./catalogTypes";

interface StdCatalogBrowserProps {
  catType: string;
  refreshTick?: number;
  onCreateFromStd: (item: StdCatalogItem) => void;
  onOpenCreateCategory?: (opts: { defaultCatType?: string; defaultParentCode?: string; editNode?: StdCategoryItem }) => void;
  onOpenStdImport?: () => void;
  onError: (msg: string) => void;
}

export const StdCatalogBrowser: React.FC<StdCatalogBrowserProps> = ({
  catType,
  refreshTick = 0,
  onCreateFromStd,
  onOpenCreateCategory,
  onOpenStdImport,
  onError
}) => {
  const [selectedCatCode, setSelectedCatCode] = useState("");
  const [selectedCatNode, setSelectedCatNode] = useState<StdCategoryItem | null>(null);
  const [treeRulesRes, setTreeRulesRes] = useState<CategoryRulesRes | null>(null);
  const [itemRulesRes, setItemRulesRes] = useState<CategoryRulesRes | null>(null);
  const [drugScope, setDrugScope] = useState<string>("all");
  const [itemQuery, setItemQuery] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [items, setItems] = useState<StdCatalogItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedStd, setSelectedStd] = useState<StdCatalogItem | null>(null);
  const [linkedHisItems, setLinkedHisItems] = useState<CatalogMappingItem[]>([]);
  const [loading, setLoading] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize)
      });
      if (catType) qs.set("catalog_type", catType);
      if ((!catType || catType === "drug") && drugScope !== "all") {
        qs.set("drug_scope", drugScope);
      }
      if (selectedCatCode) qs.set("category_code", selectedCatCode);
      if (appliedQuery.trim()) qs.set("keyword", appliedQuery.trim());
      const res = await apiFetch<{ total: number; items: StdCatalogItem[] }>(
        `/api/v1/catalog/std-items?${qs.toString()}`
      );
      const list = res.items || [];
      setItems(list);
      setTotal(res.total || 0);
      setSelectedStd((prev) => {
        if (prev && list.some((x) => x.id === prev.id)) return prev;
        return list[0] || null;
      });
    } catch (e) {
      onError(e instanceof Error ? e.message : "检索国家标准目录库失败");
    } finally {
      setLoading(false);
    }
  }, [catType, drugScope, selectedCatCode, appliedQuery, page, pageSize, onError]);

  useEffect(() => {
    setSelectedCatCode("");
    setSelectedCatNode(null);
    setPage(1);
  }, [catType]);

  useEffect(() => {
    void loadItems();
  }, [loadItems, refreshTick]);

  useEffect(() => {
    if (!selectedCatCode) {
      setTreeRulesRes(null);
      return;
    }
    let cancelled = false;
    const qs = new URLSearchParams({
      category_code: selectedCatCode,
      catalog_type: selectedCatNode?.catalog_type || catType || "",
      include_inherited: "true"
    });
    void apiFetch<CategoryRulesRes>(`/api/v1/catalog/category-rules?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setTreeRulesRes(res);
      })
      .catch(() => {
        if (!cancelled) setTreeRulesRes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCatCode, selectedCatNode?.catalog_type, catType]);

  useEffect(() => {
    if (!selectedStd) {
      setLinkedHisItems([]);
      setItemRulesRes(null);
      return;
    }
    const targetCode = selectedStd.rule_std_code || selectedStd.std_code;
    const natCode = selectedStd.national_insur_code || selectedStd.insur_code;
    let cancelled = false;
    void apiFetch<{ items?: CatalogMappingItem[] }>(
      `/api/v1/catalog/mappings?keyword=${encodeURIComponent(targetCode)}&limit=8`
    )
      .then((res) => {
        if (cancelled) return;
        const rows = (res.items || []).filter(
          (m) =>
            m.std_code === targetCode ||
            m.std_code === selectedStd.std_code ||
            (natCode && m.insur_code === natCode)
        );
        setLinkedHisItems(rows);
      })
      .catch(() => {
        if (!cancelled) setLinkedHisItems([]);
      });

    if (selectedStd.category_code) {
      const qs = new URLSearchParams({
        category_code: selectedStd.category_code,
        catalog_type: selectedStd.canonical_catalog_type || selectedStd.catalog_type,
        include_inherited: "true"
      });
      void apiFetch<CategoryRulesRes>(`/api/v1/catalog/category-rules?${qs.toString()}`)
        .then((res) => {
          if (!cancelled) setItemRulesRes(res);
        })
        .catch(() => {
          if (!cancelled) setItemRulesRes(null);
        });
    } else {
      setItemRulesRes(null);
    }

    return () => {
      cancelled = true;
    };
  }, [selectedStd?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const showDrugScopes = !catType || catType === "drug";

  return (
    <div style={{ display: "grid", gridTemplateColumns: "290px minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
      {/* Left: Multi-Level Category Tree */}
      <CategoryTreePanel
        catalogType={catType}
        mode="std"
        allowModeSwitch={false}
        refreshTick={refreshTick}
        selectedCode={selectedCatCode}
        onSelect={(code, node) => {
          setSelectedCatCode(code);
          setSelectedCatNode(node);
          setPage(1);
        }}
        onRequestCreate={
          onOpenCreateCategory
            ? (parent) =>
                onOpenCreateCategory({
                  defaultCatType: parent?.catalog_type || catType || "charge",
                  defaultParentCode: parent?.category_code || ""
                })
            : undefined
        }
        onRequestEdit={
          onOpenCreateCategory
            ? (node) =>
                onOpenCreateCategory({
                  defaultCatType: node.catalog_type,
                  editNode: node
                })
            : undefined
        }
        onChanged={() => void loadItems()}
        onError={onError}
        maxHeight={560}
      />

      {/* Right: std_item Table + Category Rule Bar + Inspector */}
      <div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        {selectedCatCode && (
          <div
            style={{
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-soft)",
              borderRadius: 8,
              padding: "7px 10px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 8,
              fontSize: 12
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span className="pill pill-blue" style={{ fontSize: 11 }}>已选分类</span>
              <strong>
                {treeRulesRes?.breadcrumbs?.length
                  ? treeRulesRes.breadcrumbs.map((b) => `${b.category_code} ${b.category_name}`).join(" > ")
                  : `${selectedCatCode} ${selectedCatNode?.category_name || ""}`}
              </strong>
              <span style={{ color: "var(--text-muted)" }}>(含子孙分类递归汇总)</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              {treeRulesRes && treeRulesRes.all_rules.length > 0 ? (
                treeRulesRes.all_rules.slice(0, 4).map((r) => (
                  <span
                    key={`${r.binding_id}-${r.rule_id}`}
                    className={`pill ${r.is_inherited ? "pill-gray" : "pill-amber"}`}
                    style={{ fontSize: 11 }}
                  >
                    <ShieldCheck size={11} style={{ marginRight: 3 }} />
                    {r.rule_name}
                  </span>
                ))
              ) : (
                <span style={{ color: "var(--text-muted)" }}>当前分类暂无挂载规则</span>
              )}
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1 }}>
            <input
              className="input"
              style={{ width: 290, fontSize: 12.5 }}
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setPage(1);
                  setAppliedQuery(itemQuery);
                }
              }}
              placeholder="搜标准码 / 医保码 / 通用名 / 规格 (Enter)"
            />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setPage(1);
                setAppliedQuery(itemQuery);
              }}
            >
              查询
            </button>
            {showDrugScopes && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`btn btn-sm ${drugScope === "all" ? "btn-primary" : ""}`}
                  onClick={() => {
                    setDrugScope("all");
                    setPage(1);
                  }}
                >
                  全部药品
                </button>
                {DRUG_SUBSCOPES.map((sc) => (
                  <button
                    key={sc.code}
                    type="button"
                    className={`btn btn-sm ${drugScope === sc.code ? "btn-primary" : ""}`}
                    onClick={() => {
                      setDrugScope(sc.code);
                      setPage(1);
                    }}
                  >
                    {sc.label}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {loading ? "检索中..." : `共 ${total.toLocaleString()} 条标准记录`}
            </span>
            {onOpenStdImport && (
              <button type="button" className="btn btn-sm" onClick={onOpenStdImport}>
                <Upload size={12} /> 批量导入贯标
              </button>
            )}
          </div>
        </div>

        <div style={{ overflowX: "auto", maxHeight: 410 }}>
          <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>目录 / 分类</th>
                <th>医保贯标码</th>
                <th>规则标准码</th>
                <th>标准名称 / 通用名</th>
                <th>剂型 / 规格</th>
                <th style={{ textAlign: "right" }}>参考价</th>
                <th style={{ textAlign: "right" }}>已关联院内</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                    暂无匹配的国家标准目录记录
                  </td>
                </tr>
              ) : (
                items.map((it) => {
                  const active = selectedStd?.id === it.id;
                  const meta = CAT_BADGE_META[it.catalog_type] || { label: it.catalog_type, cls: "pill-gray" };
                  return (
                    <tr
                      key={it.id}
                      onClick={() => setSelectedStd(it)}
                      style={{
                        cursor: "pointer",
                        background: active ? "var(--primary-soft)" : undefined
                      }}
                    >
                      <td>
                        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                          <span className={`pill ${meta.cls}`} style={{ fontSize: 11, padding: "2px 7px" }}>
                            {meta.label}
                          </span>
                          {(it.effective_rule_count || 0) > 0 && (
                            <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "1px 5px" }}>
                              {it.effective_rule_count}规则
                            </span>
                          )}
                        </div>
                        {it.category_code && (
                          <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                            {it.category_name || it.category_code}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: 11.5 }}>
                        {it.national_insur_code || it.insur_code || "-"}
                      </td>
                      <td style={{ fontFamily: "monospace", fontSize: 11.5, color: "var(--text-sub)" }}>
                        {it.rule_std_code || it.std_code}
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{it.item_name}</div>
                        {it.generic_name && it.generic_name !== it.item_name && (
                          <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>{it.generic_name}</div>
                        )}
                      </td>
                      <td style={{ color: "var(--text-sub)" }}>
                        {[it.dosage_form, it.spec].filter(Boolean).join(" · ") || "-"}
                      </td>
                      <td className="tabular" style={{ textAlign: "right", fontFamily: "monospace" }}>
                        {Number(it.ref_price) > 0 ? `¥${it.ref_price}` : "-"}
                      </td>
                      <td className="tabular" style={{ textAlign: "right", fontFamily: "monospace" }}>
                        {it.his_mapped_count}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <PaginationBar
          total={total}
          page={page}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(next) => {
            setPageSize(next);
            setPage(1);
          }}
        />

        {/* Bottom Inspector */}
        {selectedStd && (
          <div
            style={{
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-soft)",
              borderRadius: 10,
              padding: "10px 14px",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 10
            }}
          >
            <div style={{ flex: 1, minWidth: 240, display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 13 }}>{selectedStd.item_name}</strong>
                <span style={{ fontFamily: "monospace", fontSize: 12, color: "var(--primary)" }}>
                  贯标码: {selectedStd.national_insur_code || selectedStd.insur_code || "-"}
                </span>
                <span style={{ fontFamily: "monospace", fontSize: 12, color: "var(--text-sub)" }}>
                  规则码: {selectedStd.rule_std_code || selectedStd.std_code}
                </span>
                {selectedStd.manufacturer && (
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                    来源/厂商: {selectedStd.manufacturer}
                  </span>
                )}
              </div>
              {selectedStd.category_code && (
                <div style={{ fontSize: 12, color: "var(--text-sub)", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <strong>分类归属：</strong>
                  <span>
                    {itemRulesRes?.breadcrumbs?.length
                      ? itemRulesRes.breadcrumbs.map((b) => `${b.category_code} ${b.category_name}`).join(" > ")
                      : `${selectedStd.category_code} ${selectedStd.category_name || ""}`}
                  </span>
                  {itemRulesRes?.all_rules?.map((r) => (
                    <span
                      key={`${r.binding_id}-${r.rule_id}`}
                      className={`pill ${r.is_inherited ? "pill-gray" : "pill-blue"}`}
                      style={{ fontSize: 10.5 }}
                    >
                      {r.is_inherited ? `继承·${r.rule_name}` : r.rule_name}
                    </span>
                  ))}
                </div>
              )}
              <div style={{ fontSize: 12, color: "var(--text-sub)" }}>
                <strong>医保限定与支付说明：</strong>
                {selectedStd.limit_scope_text || "无特殊限定说明"}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                <span style={{ color: "var(--text-muted)" }}>
                  已关联院内 HIS 编码（{linkedHisItems.length}）：
                </span>
                {linkedHisItems.length === 0 ? (
                  <span style={{ color: "var(--text-muted)" }}>当前页暂无已确认关联项</span>
                ) : (
                  linkedHisItems.map((h) => (
                    <span
                      key={`${h.catalog_type}-${h.his_item_code}-${h.id ?? ""}`}
                      className="pill pill-gray"
                      style={{ fontSize: 11, fontFamily: "monospace" }}
                    >
                      {h.his_item_code} · {h.his_item_name}
                    </span>
                  ))
                )}
              </div>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onCreateFromStd(selectedStd)}
            >
              <Plus size={13} /> 为此标准项新增对码
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
