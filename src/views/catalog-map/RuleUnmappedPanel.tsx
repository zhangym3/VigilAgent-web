import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Download,
  Link2,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import {
  CanonicalCatalogType,
  CatalogMappingItem,
  CatalogTargetTypeItem,
  getCatalogBadgeMeta,
  RuleUnmappedHisCandidate,
  RuleUnmappedItem,
  RuleUnmappedResponse,
  RuleUnmappedSmartMapRes,
} from "./catalogTypes";

interface RuleUnmappedPanelProps {
  selectedDsCode: string;
  catType: "" | CanonicalCatalogType;
  refreshTick: number;
  catalogTypes: CatalogTargetTypeItem[];
  onOpenCreateForRuleItem: (item: RuleUnmappedItem) => void;
  onJumpToTodo: (keyword: string) => void;
  onSummaryChange: (summary: { totalUnmapped: number; totalRuleBound: number }) => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

const SEV_META: Record<string, { label: string; cls: string }> = {
  block: { label: "硬阻断", cls: "pill-red" },
  self_pay: { label: "转自费", cls: "pill-purple" },
  warn: { label: "警示", cls: "pill-amber" },
  info: { label: "提示", cls: "pill-blue" },
};

const SEV_PILLS: Array<{ value: string; label: string }> = [
  { value: "all", label: "全部" },
  { value: "block", label: "硬阻断" },
  { value: "self_pay", label: "转自费" },
  { value: "warn", label: "警示" },
];

function csvEscape(val: unknown): string {
  const s = String(val ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export const RuleUnmappedPanel: React.FC<RuleUnmappedPanelProps> = ({
  selectedDsCode,
  catType,
  refreshTick,
  catalogTypes,
  onOpenCreateForRuleItem,
  onJumpToTodo,
  onSummaryChange,
  onMessage,
  onError,
  onChanged,
}) => {
  const [sevFilter, setSevFilter] = useState("all");
  const [mappingState, setMappingState] = useState("all");
  const [kwDraft, setKwDraft] = useState("");
  const [appliedKw, setAppliedKw] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 12;
  const reqSeqRef = useRef(0);

  const [data, setData] = useState<RuleUnmappedResponse>({
    total: 0,
    total_rule_bound_items: 0,
    total_unmapped: 0,
    by_catalog: {},
    by_severity: {},
    items: [],
  });
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  // Right-pane smart recommendation candidates
  const [smartCandidates, setSmartCandidates] = useState<RuleUnmappedHisCandidate[]>([]);
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartAiUsed, setSmartAiUsed] = useState(false);
  const [selectedCandIdx, setSelectedCandIdx] = useState(0);
  const [rulesExpanded, setRulesExpanded] = useState(false);

  // Right-pane manual HIS search & 1-click actions
  const [hisQueryDraft, setHisQueryDraft] = useState("");
  const [appliedHisQuery, setAppliedHisQuery] = useState("");
  const [hisSearchNonce, setHisSearchNonce] = useState(0);
  const [hisHits, setHisHits] = useState<CatalogMappingItem[]>([]);
  const [hisLoading, setHisLoading] = useState(false);
  const [bindingKey, setBindingKey] = useState("");
  const actionLockRef = useRef(false);

  const loadList = useCallback(async () => {
    const seq = ++reqSeqRef.current;
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
      });
      if (selectedDsCode) qs.set("source_ds_code", selectedDsCode);
      if (catType) qs.set("catalog_type", catType);
      if (sevFilter && sevFilter !== "all") qs.set("severity", sevFilter);
      if (mappingState && mappingState !== "all") qs.set("mapping_state", mappingState);
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());

      const res = await apiFetch<RuleUnmappedResponse>(
        `/api/v1/catalog/rule-unmapped-items?${qs.toString()}`
      );
      if (seq !== reqSeqRef.current) return;
      setData(res);
      onSummaryChange({
        totalUnmapped: res.total_unmapped || 0,
        totalRuleBound: res.total_rule_bound_items || 0,
      });
      setActiveIdx((i) => Math.min(i, Math.max(0, (res.items?.length || 1) - 1)));
    } catch (e) {
      if (seq !== reqSeqRef.current) return;
      onError(e instanceof Error ? e.message : "加载规则未对码项目失败");
    } finally {
      if (seq === reqSeqRef.current) setLoading(false);
    }
  }, [selectedDsCode, catType, sevFilter, mappingState, appliedKw, page, pageSize, onSummaryChange, onError]);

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

  const applyHisSearch = () => {
    const next = hisQueryDraft.trim();
    setAppliedHisQuery(next);
    if (!next) {
      setHisHits([]);
      setHisLoading(false);
      return;
    }
    setHisSearchNonce((n) => n + 1);
  };

  const clearHisSearch = () => {
    setHisQueryDraft("");
    setAppliedHisQuery("");
    setHisHits([]);
    setHisLoading(false);
  };

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  // Reset page when upstream filters change
  useEffect(() => {
    setPage(1);
    setActiveIdx(0);
  }, [selectedDsCode, catType]);

  const selected = data.items[activeIdx] || null;
  const selectedKey = selected ? `${selected.catalog_type}-${selected.item_code}` : "";

  // Auto-load reverse smart recommendation candidates when selected rule item changes
  useEffect(() => {
    setRulesExpanded(false);
    setSelectedCandIdx(0);
    setHisQueryDraft("");
    setAppliedHisQuery("");
    setHisHits([]);
    setHisLoading(false);
    if (!selected) {
      setSmartCandidates([]);
      setSmartAiUsed(false);
      return;
    }
    let cancelled = false;
    setSmartLoading(true);
    void apiFetch<RuleUnmappedSmartMapRes>("/api/v1/catalog/rule-unmapped-smart-map", {
      method: "POST",
      body: JSON.stringify({
        item_code: selected.rule_std_code || selected.item_code,
        item_name: selected.item_name,
        spec: selected.spec,
        insur_code: selected.national_insur_code || selected.insur_code,
        catalog_type: selected.catalog_type,
        source_ds_code: selectedDsCode || null,
        top_k: 6,
      }),
    })
      .then((res) => {
        if (cancelled) return;
        setSmartCandidates(res.candidates || []);
        setSmartAiUsed(Boolean(res.ai_rerank_used));
        setSelectedCandIdx(0);
      })
      .catch(() => {
        if (cancelled) return;
        setSmartCandidates([]);
        setSmartAiUsed(false);
      })
      .finally(() => {
        if (!cancelled) setSmartLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedKey, selectedDsCode]); // eslint-disable-line react-hooks/exhaustive-deps

  // Manual search of existing HIS items for 1-click bind (triggered only by Enter or 查询 button)
  useEffect(() => {
    const q = appliedHisQuery.trim();
    if (!selected || !q) {
      setHisHits([]);
      setHisLoading(false);
      return;
    }
    let cancelled = false;
    setHisLoading(true);
    const qs = new URLSearchParams({
      status: "all",
      limit: "8",
      keyword: q,
      include_facets: "false",
      include_rule_counts: "false",
    });
    if (selectedDsCode) qs.set("source_ds_code", selectedDsCode);
    void apiFetch<{ items: CatalogMappingItem[] }>(`/api/v1/catalog/mappings?${qs.toString()}`)
      .then((res) => {
        if (!cancelled) setHisHits(res.items || []);
      })
      .catch(() => {
        if (!cancelled) setHisHits([]);
      })
      .finally(() => {
        if (!cancelled) setHisLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedKey, selectedDsCode, appliedHisQuery, hisSearchNonce]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleBindHisItem = async (
    hisItem: {
      source_ds_code?: string | null;
      canonical_catalog_type?: string | null;
      catalog_type?: string | null;
      his_item_code: string;
      his_item_name: string;
      his_spec?: string | null;
    },
    confirmOverwrite = false
  ) => {
    if (!selected || actionLockRef.current) return;
    if (
      confirmOverwrite &&
      !window.confirm(
        `确定要覆盖院内项目「${hisItem.his_item_name} (${hisItem.his_item_code})」的现有主对码，改绑到「${selected.item_code}」吗？\n\n提示：若原对码仍在使用旧规则，建议优先使用「建立双轨桥接」。`
      )
    ) {
      return;
    }
    actionLockRef.current = true;
    const key = `bind:${hisItem.source_ds_code || "DEFAULT"}-${hisItem.his_item_code}`;
    setBindingKey(key);
    try {
      await apiFetch("/api/v1/catalog/mappings/confirm", {
        method: "POST",
        body: JSON.stringify({
          source_ds_code: hisItem.source_ds_code || selectedDsCode || "DEFAULT",
          catalog_type: hisItem.canonical_catalog_type || hisItem.catalog_type || selected.catalog_type,
          his_item_code: hisItem.his_item_code,
          his_item_name: hisItem.his_item_name,
          his_spec: hisItem.his_spec ?? null,
          std_code: selected.rule_std_code || selected.item_code,
          insur_code: selected.national_insur_code || selected.insur_code,
          std_name: selected.item_name,
          std_category_code: selected.category_code,
          match_source: "manual",
          confidence: "1.0000",
        }),
      });
      onMessage(`已将院内项目「${hisItem.his_item_name} (${hisItem.his_item_code})」绑定到规则项「${selected.item_code}」`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "绑定院内项目失败");
    } finally {
      actionLockRef.current = false;
      setBindingKey("");
    }
  };

  const handleBridgeStdCodes = async (
    oldStdCode: string,
    oldStdName: string | null | undefined,
    hisItemCode: string,
    sourceDs: string
  ) => {
    if (!selected || actionLockRef.current) return;
    actionLockRef.current = true;
    const targetCode = selected.rule_std_code || selected.item_code;
    const key = `bridge:${sourceDs}-${hisItemCode}`;
    setBindingKey(key);
    try {
      await apiFetch("/api/v1/catalog/std-code-bridges", {
        method: "POST",
        body: JSON.stringify({
          source_code: oldStdCode,
          target_code: targetCode,
          source_name: oldStdName || null,
          target_name: selected.item_name,
          catalog_type: selected.catalog_type || "charge",
          direction: "bidirectional",
          source_label: "rule_unmapped_smart",
          policy_ref: "规则未对码智能推荐双轨桥接",
          is_active: true,
        }),
      });
      onMessage(`已建立双轨桥接「${oldStdCode} ↔ ${targetCode}」，保留原对码且同时命中新旧规则`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "建立双轨桥接失败");
    } finally {
      actionLockRef.current = false;
      setBindingKey("");
    }
  };

  const handleAppendAltStdCode = async (cand: RuleUnmappedHisCandidate) => {
    if (!selected || !cand.mapping_id || actionLockRef.current) return;
    actionLockRef.current = true;
    const targetCode = selected.rule_std_code || selected.item_code;
    const key = `alt:${cand.source_ds_code}-${cand.his_item_code}`;
    setBindingKey(key);
    try {
      const mergedAlt = Array.from(
        new Set([...(cand.current_alt_std_codes || []), targetCode].filter(Boolean))
      );
      await apiFetch(`/api/v1/catalog/mappings/${cand.mapping_id}`, {
        method: "PUT",
        body: JSON.stringify({
          category_attrs: { alt_std_codes: mergedAlt },
        }),
      });
      onMessage(`已为院内项目「${cand.his_item_name} (${cand.his_item_code})」追加附加标准码「${targetCode}」`);
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "追加附加码失败");
    } finally {
      actionLockRef.current = false;
      setBindingKey("");
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const qs = new URLSearchParams({ limit: "2000", offset: "0" });
      if (selectedDsCode) qs.set("source_ds_code", selectedDsCode);
      if (catType) qs.set("catalog_type", catType);
      if (sevFilter && sevFilter !== "all") qs.set("severity", sevFilter);
      if (mappingState && mappingState !== "all") qs.set("mapping_state", mappingState);
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());

      const res = await apiFetch<RuleUnmappedResponse>(
        `/api/v1/catalog/rule-unmapped-items?${qs.toString()}`
      );
      const headers = [
        "大类",
        "规则绑定编码",
        "标准编码",
        "国家医保码",
        "项目名称",
        "规格",
        "最高级别",
        "关联规则数",
        "关联已启用规则",
        "对码状态",
      ];
      const rows = (res.items || []).map((it) => {
        const badge = getCatalogBadgeMeta(it.catalog_type, catalogTypes).label;
        const sevLbl = SEV_META[it.highest_severity]?.label || it.highest_severity;
        const rulesStr = it.rules.map((r) => `[${r.rule_code}]${r.rule_name}`).join("；");
        const stateStr = it.pending_mapping_count > 0 ? `待确认(${it.pending_mapping_count})` : "完全未对码";
        return [
          badge,
          it.item_code,
          it.std_code || "",
          it.insur_code || "",
          it.item_name,
          it.spec || "",
          sevLbl,
          it.rule_count,
          rulesStr,
          stateStr,
        ]
          .map(csvEscape)
          .join(",");
      });
      const csv = "\uFEFF" + [headers.map(csvEscape).join(","), ...rows].join("\n");
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `规则未对码项目_${selectedDsCode || "ALL"}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onMessage(`已导出 ${(res.items || []).length} 条规则未对码项目`);
    } catch (e) {
      onError(e instanceof Error ? e.message : "导出 CSV 失败");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "1.12fr 1.08fr",
        gap: 14,
        alignItems: "stretch",
        flex: 1,
        height: "calc(100vh - 232px)",
        minHeight: 460,
        maxHeight: "calc(100vh - 210px)",
        overflow: "hidden",
      }}
    >
      {/* LEFT: Rule-Unmapped Items Table */}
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
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <ShieldAlert size={15} color="#DC2626" />
            <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
              已启用规则未对码项目 ({data.total})
            </strong>
            <span className="tabular" style={{ fontSize: 11.5, color: "#64748B" }}>
              已启用规则绑定共 {data.total_rule_bound_items.toLocaleString("zh-CN")} 项
            </span>
          </div>
          <button
            type="button"
            className="va-btn va-btn-sm"
            disabled={exporting || data.total === 0}
            onClick={() => void handleExportCsv()}
          >
            <Download size={12} /> {exporting ? "导出中..." : "导出 CSV"}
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
              {SEV_PILLS.map((sp) => (
                <button
                  key={sp.value}
                  type="button"
                  className={`va-seg-btn ${sevFilter === sp.value ? "active-white" : ""}`}
                  style={{ height: 24, fontSize: 11.5, padding: "0 8px" }}
                  onClick={() => {
                    setSevFilter(sp.value);
                    setPage(1);
                    setActiveIdx(0);
                  }}
                >
                  {sp.label}
                  {sp.value !== "all" && typeof data.by_severity[sp.value] === "number"
                    ? ` (${data.by_severity[sp.value]})`
                    : ""}
                </button>
              ))}
            </div>
            <select
              className="select"
              style={{ width: 118, height: 26, fontSize: 11.5, padding: "0 6px" }}
              value={mappingState}
              onChange={(e) => {
                setMappingState(e.target.value);
                setPage(1);
                setActiveIdx(0);
              }}
            >
              <option value="all">全部未对码</option>
              <option value="none">完全未对码</option>
              <option value="pending">已有待确认</option>
            </select>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
            <input
              className="input"
              style={{ width: 190, fontSize: 12, padding: "4px 9px", borderRadius: 8, background: "#FFFFFF" }}
              value={kwDraft}
              onChange={(e) => setKwDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  applySearch();
                }
              }}
              placeholder="编码/名称/规则名，回车查询"
            />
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
                <th style={{ width: 64 }}>大类</th>
                <th>规则绑定编码</th>
                <th>项目名称 / 规格</th>
                <th style={{ width: 110 }}>关联规则</th>
                <th style={{ textAlign: "right", width: 88 }}>状态</th>
              </tr>
            </thead>
            <tbody>
              {loading && data.items.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                    正在比对已启用规则与院内对码...
                  </td>
                </tr>
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ padding: 36, textAlign: "center", color: "#059669", fontSize: 12.5, fontWeight: 600 }}>
                    当前筛选条件下，已启用规则绑定的项目均已完成对码 ✓
                  </td>
                </tr>
              ) : (
                data.items.map((item, idx) => {
                  const active = idx === activeIdx;
                  const catBadge = getCatalogBadgeMeta(item.catalog_type, catalogTypes);
                  const sevMeta = SEV_META[item.highest_severity] || SEV_META.info;
                  return (
                    <tr
                      key={`${item.catalog_type}-${item.item_code}`}
                      onClick={() => setActiveIdx(idx)}
                      style={{
                        cursor: "pointer",
                        background: active ? "#FEF2F2" : undefined,
                      }}
                    >
                      <td>
                        <span className={`pill ${catBadge.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                          {catBadge.label}
                        </span>
                      </td>
                      <td
                        style={{
                          fontFamily: "ui-monospace, Consolas, monospace",
                          fontSize: 11.5,
                          color: active ? "#B91C1C" : "#334155",
                          fontWeight: active ? 700 : 500,
                          maxWidth: 160,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={item.item_code}
                      >
                        {item.item_code}
                      </td>
                      <td style={{ maxWidth: 210 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          <span
                            style={{
                              fontWeight: active ? 700 : 500,
                              color: "#0F172A",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              maxWidth: 170,
                            }}
                            title={item.item_name}
                          >
                            {item.item_name}
                          </span>
                          {!item.in_std_catalog && (
                            <span
                              className="pill pill-amber"
                              style={{ fontSize: 10, padding: "0 5px" }}
                              title="标准目录中未查到该编码"
                            >
                              标准库缺失
                            </span>
                          )}
                        </div>
                        {item.spec && (
                          <div style={{ fontSize: 11, color: "#64748B", marginTop: 1 }}>{item.spec}</div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <span className={`pill ${sevMeta.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            {sevMeta.label}
                          </span>
                          <span className="tabular" style={{ fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
                            {item.rule_count} 条
                          </span>
                        </div>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {item.pending_mapping_count > 0 ? (
                          <span className="pill pill-amber tabular" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            待确认 {item.pending_mapping_count}
                          </span>
                        ) : (
                          <span className="pill pill-red" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                            未对码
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
            total={data.total}
            page={page}
            pageSize={pageSize}
            onPageChange={(next) => {
              setPage(next);
              setActiveIdx(0);
            }}
          />
        </div>
      </div>

      {/* RIGHT: Detail & Quick Mapping Workspace */}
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
        {!selected ? (
          <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "#94A3B8", fontSize: 13 }}>
            从左侧选择一条未对码的规则项目，即可查看受影响规则并快速绑定院内 HIS 编码
          </div>
        ) : (
          <>
            {/* Selected Item Header Card */}
            <div
              style={{
                padding: "12px 14px",
                borderRadius: 10,
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span
                      className={`pill ${getCatalogBadgeMeta(selected.catalog_type, catalogTypes).cls}`}
                      style={{ fontSize: 10.5, padding: "1px 6px" }}
                    >
                      {getCatalogBadgeMeta(selected.catalog_type, catalogTypes).label}
                    </span>
                    <span
                      className={`pill ${(SEV_META[selected.highest_severity] || SEV_META.info).cls}`}
                      style={{ fontSize: 10.5, padding: "1px 6px" }}
                    >
                      {(SEV_META[selected.highest_severity] || SEV_META.info).label}
                    </span>
                    {!selected.in_std_catalog && (
                      <span className="pill pill-amber" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                        <AlertTriangle size={10} /> 标准库缺失
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", marginTop: 5 }}>
                    {selected.item_name}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {selected.pending_mapping_count > 0 && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      style={{ background: "#FFFBEB", borderColor: "#FCD34D", color: "#B45309", fontWeight: 600 }}
                      onClick={() => onJumpToTodo(selected.item_code)}
                    >
                      前往待对码确认 <ArrowRight size={12} />
                    </button>
                  )}
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    onClick={() => onOpenCreateForRuleItem(selected)}
                  >
                    <Plus size={12} /> 新增院内编码并绑定
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
                  gap: "4px 12px",
                  fontSize: 12,
                  color: "#475569",
                  paddingTop: 6,
                  borderTop: "1px dashed #FCA5A5",
                }}
              >
                <div>
                  规则绑定码：
                  <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0F172A", fontWeight: 600 }}>
                    {selected.item_code}
                  </span>
                </div>
                <div>
                  标准码：
                  <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0F172A" }}>
                    {selected.std_code || "—"}
                  </span>
                </div>
                <div>
                  国家医保码：
                  <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0F172A" }}>
                    {selected.insur_code || "—"}
                  </span>
                </div>
                <div>规格 / 单位：{selected.spec || "—"} {selected.unit ? `/ ${selected.unit}` : ""}</div>
                <div>参考价：{selected.ref_price ? `¥${selected.ref_price}` : "—"}</div>
                <div>分类：{selected.category_name || "—"}</div>
              </div>
            </div>

            {/* Affected Enabled Rules (collapsible if > 3) */}
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ fontSize: 13, color: "#0F172A" }}>
                  关联的已启用规则（{selected.rule_count} 条）
                </strong>
                {selected.rules.length > 3 && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 22, fontSize: 11, padding: "0 7px", gap: 3 }}
                    onClick={() => setRulesExpanded((v) => !v)}
                  >
                    {rulesExpanded ? (
                      <>
                        收起 <ChevronUp size={11} />
                      </>
                    ) : (
                      <>
                        展开全部 ({selected.rules.length}) <ChevronDown size={11} />
                      </>
                    )}
                  </button>
                )}
              </div>
              <div
                style={{
                  border: "1px solid #E2E8F0",
                  borderRadius: 9,
                  overflow: "hidden",
                  background: "#FFFFFF",
                }}
              >
                {(rulesExpanded ? selected.rules : selected.rules.slice(0, 3)).map((r, idx) => {
                  const sMeta = SEV_META[r.severity] || SEV_META.info;
                  return (
                    <div
                      key={r.rule_id}
                      style={{
                        padding: "7px 11px",
                        borderTop: idx > 0 ? "1px solid #F1F5F9" : "none",
                        display: "flex",
                        alignItems: "center",
                        gap: 7,
                        fontSize: 12,
                      }}
                    >
                      <span className={`pill ${sMeta.cls}`} style={{ fontSize: 10.5, padding: "1px 6px", flexShrink: 0 }}>
                        {sMeta.label}
                      </span>
                      <span
                        style={{
                          fontFamily: "ui-monospace, Consolas, monospace",
                          fontSize: 11,
                          color: "#2563EB",
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      >
                        [{r.rule_code}]
                      </span>
                      <span style={{ color: "#1E293B", lineHeight: 1.4 }}>{r.rule_name}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Smart Recommended HIS Candidates */}
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 13.5, color: "#0F172A" }}>
                  智能推荐候选 · 院内 HIS 项目
                </strong>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 9px",
                    borderRadius: 999,
                    border: smartAiUsed ? "1px dashed #D97706" : "1px solid #CBD5E1",
                    background: smartAiUsed ? "#FFFBEB" : "#F8FAFC",
                    color: smartAiUsed ? "#B45309" : "#64748B",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {smartAiUsed && <Sparkles size={11} />}
                  {smartAiUsed ? "已叠加 AI 语义精排" : "PG 智能召回"}
                </span>
              </div>

              {smartLoading ? (
                <div style={{ padding: 18, border: "1px dashed #CBD5E1", borderRadius: 10, textAlign: "center", fontSize: 12.5, color: "#64748B" }}>
                  正在自动召回匹配的院内 HIS 项目...
                </div>
              ) : smartCandidates.length === 0 ? (
                <div style={{ padding: 18, border: "1px dashed #CBD5E1", borderRadius: 10, textAlign: "center", fontSize: 12, color: "#64748B" }}>
                  暂无自动推荐的院内 HIS 项目，可在下方搜索框手动检索或点击上方「新增院内编码并绑定」。
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {smartCandidates.map((c, idx) => {
                    const chosen = idx === selectedCandIdx || (!smartCandidates[selectedCandIdx] && idx === 0);
                    const pct = (Number(c.score || 0) * 100).toFixed(1);
                    const isAi = c.source === "ai_rerank";
                    const isBridge = c.recommended_action === "bridge" && Boolean(c.current_std_code);
                    const rowBusy = Boolean(bindingKey);
                    const curKey = `${c.source_ds_code}-${c.his_item_code}`;
                    return (
                      <div
                        key={`smart-${c.origin}-${curKey}-${idx}`}
                        onClick={() => setSelectedCandIdx(idx)}
                        style={{
                          border: chosen
                            ? isBridge
                              ? "1.5px solid #059669"
                              : "1.5px solid #0891B2"
                            : "1px solid #E6EAF2",
                          background: chosen
                            ? isBridge
                              ? "#F0FDF4"
                              : "#F8FEFF"
                            : "#FFFFFF",
                          borderRadius: 11,
                          padding: "10px 12px",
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
                                isAi
                                  ? "va-pill-amber"
                                  : isBridge
                                    ? "va-pill-emerald"
                                    : "va-pill-sky"
                              }`}
                              style={{ fontSize: 10.5, padding: "2px 8px" }}
                            >
                              {isAi ? "✦ AI 语义精排" : "PG 智能召回"} {pct}%{idx === 0 ? " · Top-1" : ""}
                            </span>
                            <span style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11, color: "#475569" }}>
                              HIS {c.his_item_code}
                            </span>
                            <span style={{ fontSize: 11, color: "#64748B" }}>
                              数据源 {c.source_ds_code}
                            </span>
                            {c.origin === "unmapped_charge" && (
                              <span className="pill pill-red" style={{ fontSize: 10, padding: "0 5px" }}>
                                真实收费未入目录
                              </span>
                            )}
                          </div>

                          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                            {isBridge ? (
                              <>
                                <button
                                  type="button"
                                  className="va-btn va-btn-sm"
                                  disabled={rowBusy}
                                  style={{
                                    height: 25,
                                    fontSize: 11.5,
                                    background: "#059669",
                                    borderColor: "#059669",
                                    color: "#FFFFFF",
                                    fontWeight: 600,
                                    gap: 4,
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleBridgeStdCodes(
                                      c.current_std_code || "",
                                      c.current_std_name,
                                      c.his_item_code,
                                      c.source_ds_code
                                    );
                                  }}
                                >
                                  <ArrowLeftRight size={11} />
                                  {bindingKey === `bridge:${curKey}` ? "桥接中..." : "建立双轨桥接"}
                                </button>
                                {c.mapping_id !== null && (
                                  <button
                                    type="button"
                                    className="va-btn va-btn-sm"
                                    disabled={rowBusy}
                                    style={{ height: 25, fontSize: 11 }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void handleAppendAltStdCode(c);
                                    }}
                                  >
                                    {bindingKey === `alt:${curKey}` ? "追加中..." : "追加附加码"}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="va-btn va-btn-sm"
                                  disabled={rowBusy}
                                  style={{ height: 25, fontSize: 11, color: "#64748B" }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void handleBindHisItem(c, true);
                                  }}
                                >
                                  覆盖重绑
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="va-btn va-btn-sm va-btn-accent"
                                disabled={rowBusy}
                                style={{ height: 25, fontSize: 11.5 }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleBindHisItem(c, false);
                                }}
                              >
                                {bindingKey === `bind:${curKey}` ? "绑定中..." : "一键确认绑定"}
                              </button>
                            )}
                          </div>
                        </div>

                        <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0F172A" }}>
                          {c.his_item_name}{" "}
                          {c.his_spec && (
                            <span style={{ fontSize: 12, fontWeight: 500, color: "#64748B" }}>{c.his_spec}</span>
                          )}
                        </div>

                        <div style={{ fontSize: 11, color: "#64748B", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span>
                            当前状态：
                            {c.status === "confirmed" && c.current_std_code ? (
                              <strong style={{ color: "#047857", fontFamily: "ui-monospace, Consolas, monospace" }}>
                                已对码 → {c.current_std_code}
                              </strong>
                            ) : (
                              <span>{c.status === "unmapped" ? "未对码" : c.status}</span>
                            )}
                          </span>
                          {c.current_std_name && <span>（{c.current_std_name}）</span>}
                        </div>

                        {c.match_reasons.length > 0 && (
                          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                            {c.match_reasons.map((mr) => (
                              <span
                                key={mr}
                                className={`pill ${mr === "建议双轨桥接" ? "pill-green" : mr === "AI 语义精排" ? "pill-amber" : "pill-gray"}`}
                                style={{ fontSize: 10.5, padding: "1px 6px" }}
                              >
                                {mr}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Manual Search Fallback */}
            <div style={{ display: "flex", flexDirection: "column", gap: 7, paddingTop: 4, borderTop: "1px dashed #E2E8F0" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                <strong style={{ fontSize: 12.5, color: "#334155", display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Link2 size={13} color="#0891B2" />
                  找不到？手动检索院内 HIS 项目
                </strong>
                {selectedDsCode && (
                  <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                    仅限 {selectedDsCode}
                  </span>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <Search
                    size={13}
                    color="#94A3B8"
                    style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }}
                  />
                  <input
                    className="input"
                    style={{ width: "100%", paddingLeft: 30, fontSize: 12, borderRadius: 8 }}
                    value={hisQueryDraft}
                    onChange={(e) => setHisQueryDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                        e.preventDefault();
                        applyHisSearch();
                      }
                    }}
                    placeholder="手动输入院内编码或关键字（如 局部浸润 / 5509），回车查询"
                  />
                </div>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ height: 30, padding: "0 10px", fontSize: 12 }}
                  onClick={applyHisSearch}
                >
                  <Search size={12} /> 查询
                </button>
                {(hisQueryDraft || appliedHisQuery) && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 30, padding: "0 7px" }}
                    title="清空查询条件"
                    onClick={clearHisSearch}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>

              {appliedHisQuery.trim() !== "" && (
                hisLoading ? (
                  <div style={{ padding: 12, textAlign: "center", color: "#64748B", fontSize: 12 }}>
                    正在检索院内 HIS 项目...
                  </div>
                ) : hisHits.length === 0 ? (
                  <div
                    style={{
                      padding: 12,
                      border: "1px dashed #CBD5E1",
                      borderRadius: 9,
                      textAlign: "center",
                      fontSize: 12,
                      color: "#64748B",
                    }}
                  >
                    未检索到匹配的院内 HIS 项目。
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {hisHits.map((h) => {
                      const hKey = `${h.source_ds_code || "DEFAULT"}-${h.his_item_code}`;
                      const isConfirmedOther =
                        h.status === "confirmed" &&
                        Boolean(h.std_code) &&
                        h.std_code !== (selected.rule_std_code || selected.item_code);
                      return (
                        <div
                          key={`manual-${hKey}`}
                          style={{
                            border: "1px solid #E2E8F0",
                            borderRadius: 9,
                            padding: "8px 11px",
                            background: "#FFFFFF",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <strong style={{ fontSize: 12.5, color: "#0F172A" }}>{h.his_item_name}</strong>
                              <span
                                style={{
                                  fontFamily: "ui-monospace, Consolas, monospace",
                                  fontSize: 11,
                                  color: "#475569",
                                  background: "#F1F5F9",
                                  borderRadius: 4,
                                  padding: "0 5px",
                                }}
                              >
                                {h.his_item_code}
                              </span>
                              {h.his_spec && (
                                <span style={{ fontSize: 11, color: "#64748B" }}>{h.his_spec}</span>
                              )}
                            </div>
                            <div style={{ fontSize: 11, color: "#64748B", marginTop: 2, display: "flex", gap: 8, flexWrap: "wrap" }}>
                              <span>数据源：{h.source_ds_code || "DEFAULT"}</span>
                              <span>
                                当前状态：{h.status === "confirmed" ? `已对码 → ${h.std_code || h.insur_code || "—"}` : h.status}
                              </span>
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                            {isConfirmedOther ? (
                              <>
                                <button
                                  type="button"
                                  className="va-btn va-btn-sm"
                                  disabled={Boolean(bindingKey)}
                                  style={{ background: "#059669", borderColor: "#059669", color: "#FFFFFF", fontSize: 11.5 }}
                                  onClick={() =>
                                    void handleBridgeStdCodes(
                                      h.std_code || "",
                                      h.std_name,
                                      h.his_item_code,
                                      h.source_ds_code || selectedDsCode || "DEFAULT"
                                    )
                                  }
                                >
                                  {bindingKey === `bridge:${hKey}` ? "桥接中..." : "建立双轨桥接"}
                                </button>
                                <button
                                  type="button"
                                  className="va-btn va-btn-sm"
                                  disabled={Boolean(bindingKey)}
                                  style={{ fontSize: 11, color: "#64748B" }}
                                  onClick={() => void handleBindHisItem(h, true)}
                                >
                                  覆盖
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="va-btn va-btn-sm va-btn-accent"
                                disabled={Boolean(bindingKey)}
                                onClick={() => void handleBindHisItem(h, false)}
                                style={{ fontSize: 11.5 }}
                              >
                                {bindingKey === `bind:${hKey}` ? "绑定中..." : "一键绑定"}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
