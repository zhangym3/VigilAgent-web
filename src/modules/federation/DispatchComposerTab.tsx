import React, { useMemo, useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, RefreshCw, RotateCcw, Search, Send, X } from "lucide-react";
import {
  FedAssetDomain,
  FedDatasetSqlMode,
  FedDeliveryMode,
  FedInstallPolicy,
  FedNodeItem,
  FedWorkbenchCatalogItem,
  FedWorkbenchOptions,
  FedWorkbenchPreviewResponse
} from "./federationTypes";

export const DOMAIN_META: Record<FedAssetDomain, { label: string; short: string; cls: string }> = {
  rules: { label: "规则治理", short: "规则", cls: "va-dwb-dom-rules" },
  data: { label: "数据与HIS", short: "数据", cls: "va-dwb-dom-data" },
  knowledge: { label: "知识与目录", short: "知识", cls: "va-dwb-dom-knowledge" },
  policy: { label: "控费与政策", short: "控费", cls: "va-dwb-dom-policy" },
  governance: { label: "治理与基线", short: "治理", cls: "va-dwb-dom-governance" }
};
export const DOMAIN_ORDER: FedAssetDomain[] = ["rules", "data", "knowledge", "policy", "governance"];

function fmtBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function cmpVer(a: string, b: string): number {
  const pa = (a || "0").match(/\d+/g)?.map(Number) || [0];
  const pb = (b || "0").match(/\d+/g)?.map(Number) || [0];
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const av = pa[i] || 0;
    const bv = pb[i] || 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }
  return 0;
}

interface DispatchComposerTabProps {
  catalog: FedWorkbenchCatalogItem[];
  nodes: FedNodeItem[];
  selectedAssetIds: Set<string>;
  selectedNodeCodes: Set<string>;
  action: "upsert" | "disable" | "revoke";
  deliveryMode: FedDeliveryMode;
  installPolicy: FedInstallPolicy;
  options: FedWorkbenchOptions;
  note: string;
  preview: FedWorkbenchPreviewResponse | null;
  previewLoading: boolean;
  dispatching: boolean;
  activePreset: string | null;
  onSetActivePreset: (key: string | null) => void;
  onApplyPreset: (key: string) => void;
  onToggleAsset: (id: string) => void;
  onSelectAssets: (ids: Set<string>) => void;
  onToggleNode: (code: string) => void;
  onSelectNodes: (codes: Set<string>) => void;
  onSetAction: (act: "upsert" | "disable" | "revoke") => void;
  onSetDeliveryMode: (mode: FedDeliveryMode) => void;
  onSetInstallPolicy: (pol: FedInstallPolicy) => void;
  onUpdateOptions: (patch: Partial<FedWorkbenchOptions>) => void;
  onSetNote: (note: string) => void;
  onSubmit: (isCanary: boolean) => Promise<void>;
  onRefreshCatalog: () => Promise<void>;
}

const PRESET_DEFS = [
  { key: "rules_delta", label: "日常规则与依赖增量" },
  { key: "his_only", label: "纯 HIS 取数与适配同步" },
  { key: "wiki_catalog", label: "政策 Wiki 与目录更新" },
  { key: "cold_start", label: "新院冷启动套装" },
  { key: "module_policy", label: "分院模块策略批量下发" },
  { key: "emergency_stop", label: "紧急止损 / 撤销移除", danger: true }
];

const RULE_TIER_LABELS: Record<string, string> = {
  national: "国家级",
  province: "省级",
  city: "地市级",
  hospital: "本院"
};

const SEVERITY_META: Record<string, { label: string; bg: string; color: string; border: string }> = {
  block: { label: "阻断", bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA" },
  warn: { label: "预警", bg: "#FFFBEB", color: "#B45309", border: "#FDE68A" },
  info: { label: "提示", bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE" }
};

export const DispatchComposerTab: React.FC<DispatchComposerTabProps> = ({
  catalog,
  nodes,
  selectedAssetIds,
  selectedNodeCodes,
  action,
  deliveryMode,
  installPolicy,
  options,
  note,
  preview,
  previewLoading,
  dispatching,
  activePreset,
  onSetActivePreset,
  onApplyPreset,
  onToggleAsset,
  onSelectAssets,
  onToggleNode,
  onSelectNodes,
  onSetAction,
  onSetDeliveryMode,
  onSetInstallPolicy,
  onUpdateOptions,
  onSetNote,
  onSubmit,
  onRefreshCatalog
}) => {
  const [activeDomain, setActiveDomain] = useState<"all" | FedAssetDomain>("rules");
  const [subTypeFilter, setSubTypeFilter] = useState<string>("all");
  const [searchKw, setSearchKw] = useState("");
  const [selectionFilter, setSelectionFilter] = useState<"all" | "selected" | "unselected">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "json" | "vpkg">("all");
  const [ruleTierFilter, setRuleTierFilter] = useState<string>("all");
  const [regionPackFilter, setRegionPackFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [hardLockOnly, setHardLockOnly] = useState<boolean>(false);
  const [sqlFilter, setSqlFilter] = useState<"all" | "raw_sql" | "no_raw_sql">("all");
  const [contractFilter, setContractFilter] = useState<"all" | "bound" | "unbound">("all");
  const [wikiLevelFilter, setWikiLevelFilter] = useState<string>("all");
  const [nodeFilter, setNodeFilter] = useState<"all" | "delegated" | "self" | "canary" | "primary_care">("all");

  const catalogMap = useMemo(() => new Map(catalog.map((c) => [c.id, c])), [catalog]);
  const selectedAssets = useMemo(
    () => Array.from(selectedAssetIds).map((id) => catalogMap.get(id)).filter((x): x is FedWorkbenchCatalogItem => Boolean(x)),
    [selectedAssetIds, catalogMap]
  );

  const selectedCountByDomain = useMemo(() => {
    const m: Record<string, number> = {};
    selectedAssets.forEach((a) => {
      m[a.domain] = (m[a.domain] || 0) + 1;
    });
    return m;
  }, [selectedAssets]);

  const domainScopedCatalog = useMemo(
    () => (activeDomain === "all" ? catalog : catalog.filter((it) => it.domain === activeDomain)),
    [catalog, activeDomain]
  );

  const subTypeOptions = useMemo(() => {
    const map = new Map<string, { asset_type: string; label: string; count: number }>();
    domainScopedCatalog.forEach((it) => {
      const cur = map.get(it.asset_type);
      if (cur) cur.count += 1;
      else map.set(it.asset_type, { asset_type: it.asset_type, label: it.sub_type_label, count: 1 });
    });
    return Array.from(map.values());
  }, [domainScopedCatalog]);

  const regionPackOptions = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((it) => {
      const rp = String(it.meta?.region_pack || "").trim();
      if (rp) set.add(rp);
    });
    return Array.from(set).sort();
  }, [catalog]);

  const categoryOptions = useMemo(() => {
    const set = new Set<string>();
    catalog.forEach((it) => {
      if (it.asset_type === "rule") {
        const cc = String(it.meta?.category_code || "").trim();
        if (cc) set.add(cc);
      }
    });
    return Array.from(set).sort();
  }, [catalog]);

  const showRuleFilters = activeDomain === "rules" || (activeDomain === "all" && subTypeFilter === "rule");
  const showDataFilters = activeDomain === "data";
  const showKnowledgeFilters = activeDomain === "knowledge" && (subTypeFilter === "all" || subTypeFilter === "wiki_page");

  const filteredCatalog = useMemo(() => {
    const kwTerms = searchKw.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return domainScopedCatalog.filter((it) => {
      if (subTypeFilter !== "all" && it.asset_type !== subTypeFilter) return false;
      const isSel = selectedAssetIds.has(it.id);
      if (selectionFilter === "selected" && !isSel) return false;
      if (selectionFilter === "unselected" && isSel) return false;
      if (channelFilter !== "all" && it.channel !== channelFilter) return false;
      if (showRuleFilters) {
        if (ruleTierFilter !== "all" && String(it.meta?.rule_tier || "") !== ruleTierFilter) return false;
        if (regionPackFilter !== "all" && String(it.meta?.region_pack || "") !== regionPackFilter) return false;
        if (severityFilter !== "all" && String(it.meta?.severity || "") !== severityFilter) return false;
        if (categoryFilter !== "all" && String(it.meta?.category_code || "") !== categoryFilter) return false;
        if (hardLockOnly && !it.flags.includes("hard_lock")) return false;
      }
      if (showDataFilters) {
        const hasSql = it.flags.includes("raw_sql");
        if (sqlFilter === "raw_sql" && !hasSql) return false;
        if (sqlFilter === "no_raw_sql" && hasSql) return false;
        const hasContract = Boolean(String(it.meta?.contract_code || "").trim());
        if (contractFilter === "bound" && !hasContract) return false;
        if (contractFilter === "unbound" && hasContract) return false;
      }
      if (showKnowledgeFilters && wikiLevelFilter !== "all") {
        if (it.asset_type !== "wiki_page") return false;
        if (String(it.meta?.authority_level ?? "") !== wikiLevelFilter) return false;
      }
      if (kwTerms.length > 0) {
        const hay = [
          it.code,
          it.name,
          it.sub_type_label,
          it.version,
          String(it.meta?.category_code || ""),
          String(it.meta?.region_pack || "")
        ].join(" ").toLowerCase();
        if (!kwTerms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [
    domainScopedCatalog,
    subTypeFilter,
    selectedAssetIds,
    selectionFilter,
    channelFilter,
    showRuleFilters,
    ruleTierFilter,
    regionPackFilter,
    severityFilter,
    categoryFilter,
    hardLockOnly,
    showDataFilters,
    sqlFilter,
    contractFilter,
    showKnowledgeFilters,
    wikiLevelFilter,
    searchKw
  ]);

  const hasActiveFilter =
    subTypeFilter !== "all" ||
    searchKw.trim() !== "" ||
    selectionFilter !== "all" ||
    channelFilter !== "all" ||
    ruleTierFilter !== "all" ||
    regionPackFilter !== "all" ||
    severityFilter !== "all" ||
    categoryFilter !== "all" ||
    hardLockOnly ||
    sqlFilter !== "all" ||
    contractFilter !== "all" ||
    wikiLevelFilter !== "all";

  const resetAssetFilters = () => {
    setSubTypeFilter("all");
    setSearchKw("");
    setSelectionFilter("all");
    setChannelFilter("all");
    setRuleTierFilter("all");
    setRegionPackFilter("all");
    setSeverityFilter("all");
    setCategoryFilter("all");
    setHardLockOnly(false);
    setSqlFilter("all");
    setContractFilter("all");
    setWikiLevelFilter("all");
  };

  const handleSwitchDomain = (next: "all" | FedAssetDomain) => {
    setActiveDomain(next);
    setSubTypeFilter("all");
  };

  const filteredNodes = useMemo(() => {
    return nodes.filter((n) => {
      if (nodeFilter === "delegated") return n.management_mode === "delegated";
      if (nodeFilter === "self") return (n.management_mode || "self_managed") === "self_managed";
      if (nodeFilter === "canary") return n.channel === "canary";
      if (nodeFilter === "primary_care") return n.org_level === "primary_care";
      return true;
    });
  }, [nodes, nodeFilter]);

  const selectedDomains = useMemo(
    () => DOMAIN_ORDER.filter((dk) => (selectedCountByDomain[dk] || 0) > 0),
    [selectedCountByDomain]
  );

  const selectFilteredAssets = () => {
    const next = new Set(selectedAssetIds);
    filteredCatalog.forEach((c) => next.add(c.id));
    onSetActivePreset(null);
    onSelectAssets(next);
  };

  const clearFilteredAssets = () => {
    const next = new Set(selectedAssetIds);
    filteredCatalog.forEach((c) => next.delete(c.id));
    onSetActivePreset(null);
    onSelectAssets(next);
  };

  const selectAllOnlineNodes = () => {
    const active = nodes.filter((n) => n.status === "active");
    const allPicked = active.length > 0 && active.every((n) => selectedNodeCodes.has(n.node_code));
    onSelectNodes(allPicked ? new Set() : new Set(active.map((n) => n.node_code)));
  };

  const minReqVer = preview?.min_app_version || "1.0.0";
  const canSubmit =
    !dispatching &&
    selectedAssetIds.size > 0 &&
    (deliveryMode === "offline_vpkg" || selectedNodeCodes.size > 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Scenario Presets */}
      <div className="card va-dwb-presets">
        <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#64748B" }}>场景快捷预设：</span>
          {PRESET_DEFS.map((p) => (
            <button
              key={p.key}
              type="button"
              className={`va-dwb-preset-btn ${p.danger ? "danger" : ""} ${activePreset === p.key ? "active" : ""}`}
              onClick={() => {
                if (p.key === "his_only") setActiveDomain("data");
                else if (p.key === "wiki_catalog") setActiveDomain("knowledge");
                else if (p.key === "module_policy" || p.key === "cold_start") setActiveDomain("governance");
                else setActiveDomain("rules");
                onApplyPreset(p.key);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => void onRefreshCatalog()}>
            <RefreshCw size={12} /> 刷新目录
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              onSetActivePreset(null);
              onSelectAssets(new Set());
              onSetNote("");
            }}
          >
            清空重选
          </button>
        </div>
      </div>

      {/* 3-Column Orchestrator */}
      <div className="va-dwb-grid">
        {/* LEFT: 5-Domain Asset Catalog */}
        <div className="card va-dwb-pane">
          <div className="va-dwb-pane-head">
            <span className="va-dwb-pane-title">
              <span className="va-dwb-step">1</span>选择资产（跨 5 域自由组合）
            </span>
            <div style={{ display: "flex", gap: 5 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 24, fontSize: 11.5 }}
                disabled={filteredCatalog.length === 0}
                onClick={selectFilteredAssets}
              >
                全选筛选 ({filteredCatalog.length})
              </button>
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 24, fontSize: 11.5 }}
                disabled={filteredCatalog.length === 0}
                onClick={clearFilteredAssets}
              >
                取消筛选
              </button>
            </div>
          </div>
          <div className="va-dwb-dom-tabs">
            <button
              type="button"
              className={`va-dwb-dom-tab ${activeDomain === "all" ? "active" : ""}`}
              onClick={() => handleSwitchDomain("all")}
            >
              <span>全部域</span>
              {selectedAssetIds.size > 0 && <span className="va-dwb-dom-cnt">{selectedAssetIds.size}</span>}
            </button>
            {DOMAIN_ORDER.map((dk) => {
              const cnt = selectedCountByDomain[dk] || 0;
              return (
                <button
                  key={dk}
                  type="button"
                  className={`va-dwb-dom-tab ${activeDomain === dk ? "active" : ""}`}
                  onClick={() => handleSwitchDomain(dk)}
                >
                  <span>{DOMAIN_META[dk].label}</span>
                  {cnt > 0 && <span className="va-dwb-dom-cnt">{cnt}</span>}
                </button>
              );
            })}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 11px", borderBottom: "1px solid #E6EAF2" }}>
            <Search size={13} color="#64748B" />
            <input
              type="text"
              value={searchKw}
              onChange={(e) => setSearchKw(e.target.value)}
              placeholder={`搜索${activeDomain === "all" ? "全部资产" : DOMAIN_META[activeDomain].label}编码/名称/分类（支持空格多词）...`}
              style={{ border: 0, outline: "none", flex: 1, fontSize: 12.5, background: "transparent" }}
            />
            {searchKw && (
              <button
                type="button"
                aria-label="清空搜索"
                style={{ border: 0, background: "transparent", cursor: "pointer", color: "#94A3B8", padding: 0, display: "inline-flex" }}
                onClick={() => setSearchKw("")}
              >
                <X size={13} />
              </button>
            )}
          </div>
          <div className="va-dwb-filter-panel">
            {subTypeOptions.length > 1 && (
              <div className="va-dwb-subtypes">
                <button
                  type="button"
                  className={`va-dwb-chip ${subTypeFilter === "all" ? "active" : ""}`}
                  onClick={() => setSubTypeFilter("all")}
                >
                  全部 ({domainScopedCatalog.length})
                </button>
                {subTypeOptions.map((st) => (
                  <button
                    key={st.asset_type}
                    type="button"
                    className={`va-dwb-chip ${subTypeFilter === st.asset_type ? "active" : ""}`}
                    onClick={() => setSubTypeFilter(st.asset_type)}
                  >
                    {st.label} ({st.count})
                  </button>
                ))}
              </div>
            )}
            <div className="va-dwb-filter-row">
              <select
                className="va-dwb-filter-select"
                value={selectionFilter}
                onChange={(e) => setSelectionFilter(e.target.value as "all" | "selected" | "unselected")}
              >
                <option value="all">勾选：全部</option>
                <option value="selected">仅已选</option>
                <option value="unselected">仅未选</option>
              </select>
              <select
                className="va-dwb-filter-select"
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value as "all" | "json" | "vpkg")}
              >
                <option value="all">全部通道</option>
                <option value="json">轻量 JSON</option>
                <option value="vpkg">流式 vpkg</option>
              </select>
              {showRuleFilters && (
                <>
                  <select className="va-dwb-filter-select" value={ruleTierFilter} onChange={(e) => setRuleTierFilter(e.target.value)}>
                    <option value="all">全部层级</option>
                    <option value="national">国家级</option>
                    <option value="province">省级</option>
                    <option value="city">地市级</option>
                    <option value="hospital">本院</option>
                  </select>
                  {regionPackOptions.length > 0 && (
                    <select className="va-dwb-filter-select" value={regionPackFilter} onChange={(e) => setRegionPackFilter(e.target.value)}>
                      <option value="all">全部地区包</option>
                      {regionPackOptions.map((rp) => (
                        <option key={rp} value={rp}>{rp}</option>
                      ))}
                    </select>
                  )}
                  <select className="va-dwb-filter-select" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)}>
                    <option value="all">全部严重度</option>
                    <option value="block">阻断 (block)</option>
                    <option value="warn">预警 (warn)</option>
                    <option value="info">提示 (info)</option>
                  </select>
                  {categoryOptions.length > 0 && (
                    <select className="va-dwb-filter-select" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
                      <option value="all">全部分类</option>
                      {categoryOptions.map((cc) => (
                        <option key={cc} value={cc}>{cc}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    className={`va-dwb-chip ${hardLockOnly ? "active" : ""}`}
                    onClick={() => setHardLockOnly((v) => !v)}
                  >
                    仅硬锁红线
                  </button>
                </>
              )}
              {showDataFilters && (
                <>
                  <select className="va-dwb-filter-select" value={sqlFilter} onChange={(e) => setSqlFilter(e.target.value as "all" | "raw_sql" | "no_raw_sql")}>
                    <option value="all">全部SQL形态</option>
                    <option value="raw_sql">含私有SQL</option>
                    <option value="no_raw_sql">无私有SQL</option>
                  </select>
                  <select className="va-dwb-filter-select" value={contractFilter} onChange={(e) => setContractFilter(e.target.value as "all" | "bound" | "unbound")}>
                    <option value="all">全部契约</option>
                    <option value="bound">已关联契约</option>
                    <option value="unbound">未关联契约</option>
                  </select>
                </>
              )}
              {showKnowledgeFilters && (
                <select className="va-dwb-filter-select" value={wikiLevelFilter} onChange={(e) => setWikiLevelFilter(e.target.value)}>
                  <option value="all">全部Wiki层级</option>
                  <option value="1">L1 国家省法规</option>
                  <option value="2">L2 医共体细则</option>
                  <option value="3">L3 院级细则</option>
                  <option value="4">L4 判例</option>
                </select>
              )}
            </div>
            <div className="va-dwb-filter-meta">
              <span>匹配 <strong style={{ color: "#0F172A" }}>{filteredCatalog.length}</strong> / {domainScopedCatalog.length} 项</span>
              {hasActiveFilter && (
                <button
                  type="button"
                  style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                  onClick={resetAssetFilters}
                >
                  重置筛选
                </button>
              )}
            </div>
          </div>
          <div className="va-dwb-list">
            {filteredCatalog.map((it) => {
              const checked = selectedAssetIds.has(it.id);
              const tierKey = String(it.meta?.rule_tier || "");
              const packKey = String(it.meta?.region_pack || "");
              const sevMeta = SEVERITY_META[String(it.meta?.severity || "")];
              return (
                <label key={it.id} className={`va-dwb-asset ${checked ? "selected" : ""}`}>
                  <input type="checkbox" checked={checked} onChange={() => onToggleAsset(it.id)} style={{ marginTop: 3 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                      <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, fontWeight: 700, color: "#0F172A" }}>
                        {it.code}
                      </span>
                      <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "0 6px" }}>{it.sub_type_label}</span>
                      <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#4338CA", fontWeight: 700 }}>
                        v{it.version}
                      </span>
                    </div>
                    <div style={{ fontSize: 12.5, color: "#0F172A", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {it.name}
                    </div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 3 }}>
                      <span
                        className="va-dwb-pill"
                        style={
                          it.channel === "vpkg"
                            ? { background: "#F5F3FF", color: "#6D28D9", border: "1px solid #DDD6FE" }
                            : { background: "#ECFEFF", color: "#0E7490", border: "1px solid #A5F3FC" }
                        }
                      >
                        {it.channel === "vpkg" ? "流式 vpkg" : "轻量 JSON"} · {fmtBytes(it.estimated_size_bytes)}
                      </span>
                      {it.asset_type === "rule" && tierKey && (
                        <span className="va-dwb-pill" style={{ background: "#EEF2FF", color: "#4338CA", border: "1px solid #C7D2FE" }}>
                          {RULE_TIER_LABELS[tierKey] || tierKey}
                        </span>
                      )}
                      {it.asset_type === "rule" && packKey && (
                        <span className="va-dwb-pill" style={{ background: "#F1F5F9", color: "#334155", border: "1px solid #CBD5E1", fontFamily: "ui-monospace, monospace" }}>
                          {packKey}
                        </span>
                      )}
                      {it.asset_type === "rule" && sevMeta && (
                        <span className="va-dwb-pill" style={{ background: sevMeta.bg, color: sevMeta.color, border: `1px solid ${sevMeta.border}` }}>
                          {sevMeta.label}
                        </span>
                      )}
                      {it.flags.includes("raw_sql") && (
                        <span className="va-dwb-pill" style={{ background: "#FFFBEB", color: "#B45309", border: "1px solid #FDE68A" }}>
                          含私有SQL
                        </span>
                      )}
                      {it.flags.includes("hard_lock") && (
                        <span className="va-dwb-pill" style={{ background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA" }}>
                          硬锁红线
                        </span>
                      )}
                      {it.flags.includes("policy_only") && (
                        <span className="va-dwb-pill" style={{ background: "#ECFDF5", color: "#047857", border: "1px solid #A7F3D0" }}>
                          仅政策
                        </span>
                      )}
                    </div>
                  </div>
                </label>
              );
            })}
            {filteredCatalog.length === 0 && (
              <div style={{ padding: 28, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
                {hasActiveFilter ? "当前筛选条件下无匹配资产，请调整或重置筛选" : "当前资产域下暂无可下发条目"}
              </div>
            )}
          </div>
        </div>

        {/* CENTER: Manifest Cart + Closure + Pre-flight */}
        <div className="card va-dwb-pane">
          <div className="va-dwb-pane-head">
            <span className="va-dwb-pane-title">
              <span className="va-dwb-step">2</span>下发清单 (Manifest) 与预检
            </span>
            <span className="pill pill-blue" style={{ fontSize: 11.5 }}>
              已选 {selectedAssets.length} 项 · {selectedDomains.length} 域
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6, padding: "9px 12px", borderBottom: "1px solid #E6EAF2" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={action === "upsert" ? { background: "#EFF6FF", borderColor: "#1D4ED8", color: "#1D4ED8", fontWeight: 700 } : undefined}
              onClick={() => onSetAction("upsert")}
            >
              <Send size={12} /> 下发 / 升级
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={action === "disable" ? { background: "#FEF2F2", borderColor: "#DC2626", color: "#DC2626", fontWeight: 700 } : undefined}
              onClick={() => onSetAction("disable")}
            >
              <Ban size={12} /> 停用止损
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={action === "revoke" ? { background: "#FDF2F8", borderColor: "#BE185D", color: "#BE185D", fontWeight: 700 } : undefined}
              onClick={() => onSetAction("revoke")}
            >
              <RotateCcw size={12} /> 撤销移除
            </button>
          </div>

          {action === "revoke" && (
            <div style={{ margin: "10px 12px 0", padding: "8px 10px", borderRadius: 8, background: "#FDF2F8", border: "1px solid #FBCFE8", color: "#9D174D", fontSize: 12 }}>
              <strong>安全撤回边界：</strong>规则移除定义与绑定（保留审单记录）；数据集/指标/Wiki/目录等非规则资产仅停用或归档，避免破坏分院本地引用。
            </div>
          )}

          <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            {selectedAssets.length === 0 ? (
              <div style={{ padding: "26px 14px", border: "1.5px dashed #CBD5E1", borderRadius: 10, textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
                尚未勾选资产。请从左侧任意资产域挑选，或点击上方「场景快捷预设」一键装配。
              </div>
            ) : (
              selectedDomains.map((dk) => {
                const list = selectedAssets.filter((a) => a.domain === dk);
                const hasDs = list.some((a) => a.asset_type === "dataset" || a.asset_type === "vendor_template");
                return (
                  <div key={dk} style={{ border: "1px solid #E6EAF2", borderRadius: 10, overflow: "hidden" }}>
                    <div style={{ padding: "6px 10px", background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                        <span className={`va-dwb-pill ${DOMAIN_META[dk].cls}`}>{DOMAIN_META[dk].label}</span>
                        <span>{list.length} 项</span>
                      </span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 22, fontSize: 11, padding: "0 7px" }}
                        onClick={() => {
                          const next = new Set(selectedAssetIds);
                          list.forEach((x) => next.delete(x.id));
                          onSelectAssets(next);
                        }}
                      >
                        移除本域
                      </button>
                    </div>
                    <div style={{ padding: 7, display: "flex", flexDirection: "column", gap: 4 }}>
                      {list.map((it) => (
                        <div key={it.id} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "4px 8px", borderRadius: 6, background: "#F8FAFC", fontSize: 12 }}>
                          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            <strong style={{ fontFamily: "ui-monospace, monospace", color: "#334155" }}>{it.code}</strong>
                            <span style={{ color: "#64748B" }}> · {it.name}</span>
                          </span>
                          <button type="button" style={{ border: 0, background: "transparent", cursor: "pointer", color: "#94A3B8" }} onClick={() => onToggleAsset(it.id)}>
                            <X size={13} />
                          </button>
                        </div>
                      ))}
                    </div>
                    {action === "upsert" && hasDs && (
                      <div style={{ padding: "7px 10px", borderTop: "1px dashed #CBD5E1", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6, fontSize: 11.5 }}>
                        <span style={{ color: "#475569", fontWeight: 600 }}>数据集 SQL 处理：</span>
                        <div style={{ display: "flex", gap: 4 }}>
                          {(["skeleton", "with_sql_template"] as FedDatasetSqlMode[]).map((m) => (
                            <button
                              key={m}
                              type="button"
                              className="btn btn-sm"
                              style={{
                                height: 23,
                                fontSize: 11,
                                padding: "0 8px",
                                ...(options.dataset_sql_mode === m
                                  ? m === "skeleton"
                                    ? { background: "#ECFDF5", borderColor: "#6EE7B7", color: "#047857", fontWeight: 700 }
                                    : { background: "#FEF3C7", borderColor: "#FCD34D", color: "#92400E", fontWeight: 700 }
                                  : {})
                              }}
                              onClick={() => onUpdateOptions({ dataset_sql_mode: m })}
                            >
                              {m === "skeleton" ? "仅骨架（异构安全）" : "含SQL模板（同构快捷）"}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Dependency Closure */}
            {action === "upsert" && preview && (
              preview.closure.bindings_count > 0 ||
              preview.closure.features.length > 0 ||
              preview.closure.item_groups.length > 0 ||
              preview.closure.datasets.length > 0
            ) && (
              <div style={{ border: "1px solid #C7D2FE", background: "#F8FAFF", borderRadius: 10, padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#4338CA" }}>自动识别规则依赖闭包（随行补齐）</div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px 10px", fontSize: 12, color: "#334155" }}>
                  <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                    <input type="checkbox" checked={options.include_closure_bindings} onChange={(e) => onUpdateOptions({ include_closure_bindings: e.target.checked })} />
                    规则绑定 ({preview.closure.bindings_count})
                  </label>
                  <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                    <input type="checkbox" checked={options.include_closure_features} onChange={(e) => onUpdateOptions({ include_closure_features: e.target.checked })} />
                    指标词条 ({preview.closure.features.length})
                  </label>
                  <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                    <input type="checkbox" checked={options.include_closure_groups} onChange={(e) => onUpdateOptions({ include_closure_groups: e.target.checked })} />
                    专项分组 ({preview.closure.item_groups.length})
                  </label>
                  <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                    <input type="checkbox" checked={options.include_closure_datasets} onChange={(e) => onUpdateOptions({ include_closure_datasets: e.target.checked })} />
                    数据集骨架 ({preview.closure.datasets.length})
                  </label>
                </div>
              </div>
            )}

            {/* Pre-flight Guard */}
            <div style={{ border: "1px solid #E6EAF2", background: "#F8FAFC", borderRadius: 10, padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, fontWeight: 800, color: "#0F172A" }}>
                <span>实时安全预检 (Pre-flight Guard)</span>
                <span style={{ fontSize: 11, color: preview?.version_warnings?.length ? "#DC2626" : "#059669" }}>
                  {previewLoading ? "校验中..." : preview?.version_warnings?.length ? "存在版本预警" : "校验就绪"}
                </span>
              </div>
              <div className="va-dwb-pf ok">
                <CheckCircle2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                {preview?.security_note || "自动剥离数据源凭据/DSN、患者个人数据(PII)、慢病个体备案与院内HIS对码(item_mapping)"}
              </div>
              {action === "upsert" && preview && preview.raw_sql_items.length > 0 && (
                <div className="va-dwb-pf warn">
                  <AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  检测到 <strong>{preview.raw_sql_items.length}</strong> 项含总院私有 SQL：
                  {options.dataset_sql_mode === "skeleton"
                    ? "已自动转为可移植骨架下发。"
                    : "当前选择连同 SQL 模板，仅建议同构 HIS 使用。"}
                </div>
              )}
              {preview?.delegated_missing_dataset_warning && (
                <div className="va-dwb-pf warn">
                  <AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                  目标包含托管模式分院，未勾选「数据集骨架」时缺依赖规则将自动置草稿。
                </div>
              )}
              {preview?.version_warnings?.map((vw) => (
                <div key={vw.node_code} className="va-dwb-pf error">
                  <strong>{vw.node_name}：</strong>{vw.reason}
                </div>
              ))}
              {preview && preview.total_selected > 0 && (
                <div className="va-dwb-pf info">
                  预估体积 <strong>{fmtBytes(preview.estimated_size_bytes)}</strong> · 推荐通道：
                  <strong>{preview.recommended_channel === "vpkg" ? "流式加密包 (.vpkg.enc)" : "轻量签名 JSON"}</strong> · 最低分院版本 <code>v{preview.min_app_version}</code>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT: Target Hospitals & Delivery Strategy */}
        <div className="card va-dwb-pane va-dwb-col-right">
          <div className="va-dwb-pane-head">
            <span className="va-dwb-pane-title">
              <span className="va-dwb-step">3</span>目标医院与交付策略
            </span>
            <span className="pill pill-green" style={{ fontSize: 11.5 }}>已选 {selectedNodeCodes.size} 家</span>
          </div>
          <div style={{ padding: "8px 10px", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {([
                ["all", "全部"],
                ["delegated", "代管"],
                ["self", "自管"],
                ["canary", "灰度"],
                ["primary_care", "基层"]
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  type="button"
                  className="btn btn-sm"
                  style={{
                    height: 23,
                    fontSize: 11,
                    padding: "0 7px",
                    borderRadius: 999,
                    ...(nodeFilter === k ? { background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8", fontWeight: 700 } : {})
                  }}
                  onClick={() => setNodeFilter(k)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn-sm" style={{ height: 23, fontSize: 11, padding: "0 8px" }} onClick={selectAllOnlineNodes}>
              全选在线
            </button>
          </div>
          <div style={{ maxHeight: 220, overflowY: "auto", padding: 6, display: "flex", flexDirection: "column", gap: 4, borderBottom: "1px solid #E6EAF2" }}>
            {filteredNodes.map((n) => {
              const checked = selectedNodeCodes.has(n.node_code);
              const lowVer =
                checked &&
                deliveryMode !== "offline_vpkg" &&
                minReqVer !== "1.0.0" &&
                cmpVer(n.app_version || "0.0.0", minReqVer) < 0;
              return (
                <label
                  key={n.node_code}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    padding: "7px 9px",
                    borderRadius: 8,
                    border: `1px solid ${checked ? (lowVer ? "#F59E0B" : "#10B981") : "#E6EAF2"}`,
                    background: checked ? (lowVer ? "#FFFBEB" : "#ECFDF5") : "#FFFFFF",
                    cursor: "pointer",
                    fontSize: 12
                  }}
                >
                  <input type="checkbox" checked={checked} onChange={() => onToggleNode(n.node_code)} style={{ marginTop: 2 }} />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: "#0F172A", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                      <span>{n.node_name}</span>
                      {n.channel === "canary" && <span className="pill pill-purple" style={{ fontSize: 10, padding: "0 5px" }}>灰度</span>}
                      {lowVer && <span className="pill pill-amber" style={{ fontSize: 10, padding: "0 5px" }}>需升级</span>}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748B", marginTop: 1 }}>
                      {n.management_mode === "delegated" ? "代管" : "自管"} · {n.status === "active" ? "在线" : n.status} · v{n.app_version || "—"}
                    </div>
                  </div>
                </label>
              );
            })}
            {filteredNodes.length === 0 && (
              <div style={{ padding: 18, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>暂无匹配成员医院</div>
            )}
          </div>

          <div style={{ padding: 12, display: "flex", flexDirection: "column", gap: 9 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>交付通道</span>
              {([
                ["online_wake", "在线直发并立即唤醒", "秒级通知在线分院拉取"],
                ["online_pull", "静默入队等心跳拉取", "避开业务高峰，自动同步"],
                ["offline_vpkg", "仅生成离线加密包 (.vpkg.enc)", "物理隔离医院 U 盘交付"]
              ] as const).map(([m, t, d]) => (
                <label
                  key={m}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 7,
                    padding: "6px 9px",
                    borderRadius: 8,
                    border: `1px solid ${deliveryMode === m ? "#1D4ED8" : "#E6EAF2"}`,
                    background: deliveryMode === m ? "#EFF6FF" : "#FFFFFF",
                    cursor: "pointer",
                    fontSize: 12
                  }}
                >
                  <input type="radio" checked={deliveryMode === m} onChange={() => onSetDeliveryMode(m)} style={{ marginTop: 2 }} />
                  <div>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{t}</div>
                    <div style={{ fontSize: 11, color: "#64748B" }}>{d}</div>
                  </div>
                </label>
              ))}
            </div>

            <div>
              <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 4 }}>分院生效策略</span>
              <select className="input" style={{ width: "100%", height: 32, fontSize: 12 }} value={installPolicy} onChange={(e) => onSetInstallPolicy(e.target.value as FedInstallPolicy)}>
                <option value="auto_ready_activate">就绪即生效（缺数据自动置草稿）</option>
                <option value="shadow_then_promote">先影子运行观察，再转正拦截</option>
                <option value="manual_approval">待分院人工审批确认后生效</option>
              </select>
            </div>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569", cursor: "pointer" }}>
              <input type="checkbox" checked={options.protect_local} onChange={(e) => onUpdateOptions({ protect_local: e.target.checked })} />
              保护分院本地已绑定配置（local_bound / 覆写）
            </label>

            <input
              type="text"
              className="input"
              style={{ height: 32, fontSize: 12 }}
              value={note}
              onChange={(e) => onSetNote(e.target.value)}
              placeholder="本次下发说明（可选）..."
            />

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.2fr", gap: 8, paddingTop: 2 }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8", fontWeight: 700 }}
                disabled={!canSubmit || deliveryMode === "offline_vpkg"}
                onClick={() => void onSubmit(true)}
              >
                发起灰度试点
              </button>
              <button
                type="button"
                className={action === "upsert" ? "btn btn-sm btn-primary" : "btn btn-sm"}
                style={
                  action === "disable"
                    ? { background: "#DC2626", borderColor: "#DC2626", color: "#FFFFFF", fontWeight: 700 }
                    : action === "revoke"
                    ? { background: "#BE185D", borderColor: "#BE185D", color: "#FFFFFF", fontWeight: 700 }
                    : undefined
                }
                disabled={!canSubmit}
                onClick={() => void onSubmit(false)}
              >
                {dispatching
                  ? "执行中..."
                  : action === "disable"
                  ? `确认停用 (${selectedAssetIds.size})`
                  : action === "revoke"
                  ? `确认撤销 (${selectedAssetIds.size})`
                  : deliveryMode === "offline_vpkg"
                  ? `生成离线包 (${selectedAssetIds.size})`
                  : `确认下发 (${selectedAssetIds.size})`}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
