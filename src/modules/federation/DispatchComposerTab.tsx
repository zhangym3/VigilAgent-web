import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Layers,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  X
} from "lucide-react";
import {
  FedAssetDomain,
  FedDatasetSqlMode,
  FedDeliveryMode,
  FedInstallPolicy,
  FedNodeItem,
  FedWorkbenchCatalogItem,
  FedWorkbenchCatalogResponse,
  FedWorkbenchOptions,
  FedWorkbenchPreviewResponse,
  FedWorkbenchRuleBrief,
  FedWorkbenchRulePackItem,
  FedWorkbenchRulePacksResponse,
  FedWorkbenchSubTypeCount
} from "./federationTypes";

export const DOMAIN_META: Record<FedAssetDomain, { label: string; short: string; cls: string }> = {
  rules: { label: "规则治理", short: "规则", cls: "va-dwb-dom-rules" },
  data: { label: "数据与HIS", short: "数据", cls: "va-dwb-dom-data" },
  knowledge: { label: "知识与目录", short: "知识", cls: "va-dwb-dom-knowledge" },
  policy: { label: "控费与政策", short: "控费", cls: "va-dwb-dom-policy" },
  governance: { label: "治理与基线", short: "治理", cls: "va-dwb-dom-governance" }
};
export const DOMAIN_ORDER: FedAssetDomain[] = ["rules", "data", "knowledge", "policy", "governance"];

const PAGE_SIZE_STORAGE_KEY = "va_dwb_asset_page_size";
const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 200] as const;
const DEFAULT_PAGE_SIZE = 20;
const MANIFEST_COLLAPSE_THRESHOLD = 12;

function readSavedPageSize(): number {
  try {
    const raw = Number(window.localStorage.getItem(PAGE_SIZE_STORAGE_KEY));
    if (PAGE_SIZE_OPTIONS.includes(raw as (typeof PAGE_SIZE_OPTIONS)[number])) return raw;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_PAGE_SIZE;
}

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

const PACK_TIER_META: Record<string, { label: string; bg: string; color: string; border: string }> = {
  national: { label: "国家层", bg: "#EEF2FF", color: "#4338CA", border: "#C7D2FE" },
  province: { label: "省份层", bg: "#ECFEFF", color: "#0E7490", border: "#A5F3FC" },
  city: { label: "地市层", bg: "#F0FDF4", color: "#15803D", border: "#BBF7D0" },
  hospital: { label: "本院层", bg: "#FFFBEB", color: "#B45309", border: "#FDE68A" },
  category: { label: "分类包", bg: "#F1F5F9", color: "#334155", border: "#CBD5E1" }
};

const SEVERITY_META: Record<string, { label: string; bg: string; color: string; border: string }> = {
  block: { label: "阻断", bg: "#FEF2F2", color: "#B91C1C", border: "#FECACA" },
  warn: { label: "预警", bg: "#FFFBEB", color: "#B45309", border: "#FDE68A" },
  info: { label: "提示", bg: "#EFF6FF", color: "#1D4ED8", border: "#BFDBFE" }
};

const GROUP_TYPE_LABELS: Record<string, string> = {
  item_exclusive: "项目排斥",
  duplicate_drug: "重复用药",
  item_merge: "合并计费",
  item_union: "联合计费",
  item_split: "分解收费",
  item_depend: "主从依赖",
  same_incision: "同切口",
  single_herb_nopay: "单味饮片",
  limit_price: "限价",
  limit_qty: "限量",
  pay_limit: "支付限定",
  diag_exclusive: "诊断排斥"
};

interface AssetCatalogRowProps {
  item: FedWorkbenchCatalogItem;
  checked: boolean;
  onToggle: (id: string) => void;
}

const AssetCatalogRow = memo<AssetCatalogRowProps>(({ item: it, checked, onToggle }) => {
  const tierKey = String(it.meta?.rule_tier || "");
  const packKey = String(it.meta?.region_pack || "");
  const sevMeta = SEVERITY_META[String(it.meta?.severity || "")];
  return (
    <label className={`va-dwb-asset ${checked ? "selected" : ""}`}>
      <input type="checkbox" checked={checked} onChange={() => onToggle(it.id)} style={{ marginTop: 3 }} />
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
          {it.flags.includes("skeleton_only") && (
            <span className="va-dwb-pill" style={{ background: "#ECFDF5", color: "#047857", border: "1px solid #A7F3D0" }}>
              零凭据骨架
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
});
AssetCatalogRow.displayName = "AssetCatalogRow";

interface RulePackCardProps {
  pack: FedWorkbenchRulePackItem;
  selectedAssetIds: Set<string>;
  briefRuleMap: Map<string, FedWorkbenchRuleBrief>;
  childPacks: FedWorkbenchRulePackItem[];
  expanded: boolean;
  onTogglePack: (pack: FedWorkbenchRulePackItem) => void;
  onToggleChildPacks: (childPacks: FedWorkbenchRulePackItem[], allChildrenSelected: boolean) => void;
  onToggleRule: (id: string) => void;
  onToggleExpand: (packKey: string) => void;
  onInspectItems: (pack: FedWorkbenchRulePackItem) => void;
}

const RulePackCard = memo<RulePackCardProps>(({
  pack,
  selectedAssetIds,
  briefRuleMap,
  childPacks,
  expanded,
  onTogglePack,
  onToggleChildPacks,
  onToggleRule,
  onToggleExpand,
  onInspectItems
}) => {
  const cbRef = useRef<HTMLInputElement | null>(null);
  const selectedCount = useMemo(
    () => pack.asset_ids.reduce((acc, id) => acc + (selectedAssetIds.has(id) ? 1 : 0), 0),
    [pack.asset_ids, selectedAssetIds]
  );
  const isAll = pack.rule_count > 0 && selectedCount === pack.rule_count;
  const isPartial = selectedCount > 0 && selectedCount < pack.rule_count;

  useEffect(() => {
    if (cbRef.current) {
      cbRef.current.indeterminate = isPartial;
    }
  }, [isPartial]);

  const allChildrenSelected = useMemo(() => {
    if (childPacks.length === 0) return false;
    return childPacks.every((cp) => cp.asset_ids.length > 0 && cp.asset_ids.every((id) => selectedAssetIds.has(id)));
  }, [childPacks, selectedAssetIds]);

  const tierMeta = PACK_TIER_META[pack.tier] || PACK_TIER_META.category;

  return (
    <div className={`va-dwb-pack-card ${isAll ? "selected" : isPartial ? "partial" : ""}`}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <input
          ref={cbRef}
          type="checkbox"
          checked={isAll}
          onChange={() => onTogglePack(pack)}
          style={{ marginTop: 3, cursor: "pointer" }}
        />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div
            style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", cursor: "pointer" }}
            onClick={() => onTogglePack(pack)}
          >
            <strong style={{ fontSize: 13, color: "#0F172A" }}>{pack.pack_name}</strong>
            <span
              className="va-dwb-pill"
              style={{ background: tierMeta.bg, color: tierMeta.color, border: `1px solid ${tierMeta.border}`, fontSize: 10.5 }}
            >
              {tierMeta.label}
            </span>
            {(pack.tier === "province" || pack.tier === "city") && pack.is_active && (
              <span className="va-dwb-pill" style={{ background: "#ECFDF5", color: "#047857", border: "1px solid #A7F3D0", fontSize: 10 }}>
                已激活
              </span>
            )}
            <span
              style={{
                marginLeft: "auto",
                fontFamily: "ui-monospace, monospace",
                fontSize: 11,
                fontWeight: 700,
                color: isAll ? "#1D4ED8" : isPartial ? "#B45309" : "#475569"
              }}
            >
              已选 {selectedCount}/{pack.rule_count}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2, fontSize: 11, color: "#64748B" }}>
            <span style={{ fontFamily: "ui-monospace, monospace" }}>{pack.pack_code}</span>
            {pack.parent_pack_name && <span>· 隶属 {pack.parent_pack_name}</span>}
            {pack.admdvs && <span>· 统筹区 {pack.admdvs}</span>}
          </div>
          {pack.description && (
            <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3, lineHeight: 1.4 }}>
              {pack.description}
            </div>
          )}
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 5 }}>
            <span className="va-dwb-pill" style={{ background: "#F8FAFC", color: "#334155", border: "1px solid #E2E8F0", fontSize: 10.5 }}>
              共 {pack.rule_count} 条 · 约 {fmtBytes(pack.estimated_size_bytes)}
            </span>
            {pack.block_count > 0 && (
              <span className="va-dwb-pill" style={{ background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA", fontSize: 10.5 }}>
                阻断 {pack.block_count}
              </span>
            )}
            {pack.warn_count > 0 && (
              <span className="va-dwb-pill" style={{ background: "#FFFBEB", color: "#B45309", border: "1px solid #FDE68A", fontSize: 10.5 }}>
                预警 {pack.warn_count}
              </span>
            )}
            {pack.hard_lock_count > 0 && (
              <span className="va-dwb-pill" style={{ background: "#FDF2F8", color: "#BE185D", border: "1px solid #FBCFE8", fontSize: 10.5 }}>
                硬锁红线 {pack.hard_lock_count}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
            {childPacks.length > 0 && (
              <button
                type="button"
                className="va-dwb-chip"
                style={
                  allChildrenSelected
                    ? { background: "#ECFDF5", borderColor: "#6EE7B7", color: "#047857", fontWeight: 700 }
                    : { background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8", fontWeight: 700 }
                }
                onClick={() => onToggleChildPacks(childPacks, allChildrenSelected)}
              >
                {allChildrenSelected ? `✓ 已含 ${childPacks.length} 个地市子包` : `+ 连选 ${childPacks.length} 个地市子包`}
              </button>
            )}
            <button
              type="button"
              className="va-dwb-chip"
              onClick={() => onToggleExpand(pack.pack_key)}
            >
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              {expanded ? "收起明细" : `展开规则明细 (${pack.rule_count})`}
            </button>
            <button
              type="button"
              className="va-dwb-chip"
              onClick={() => onInspectItems(pack)}
            >
              按条查看
            </button>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="va-dwb-pack-rules-drawer">
          {pack.asset_ids.map((aid) => {
            const rb = briefRuleMap.get(aid);
            const checked = selectedAssetIds.has(aid);
            const sevMeta = SEVERITY_META[rb?.severity || ""];
            return (
              <label key={aid} className="va-dwb-pack-rule-row">
                <input type="checkbox" checked={checked} onChange={() => onToggleRule(aid)} />
                <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>
                  {rb?.code || aid.slice(5)}
                </span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#334155" }}>
                  {rb?.name || aid}
                </span>
                {sevMeta && (
                  <span
                    className="va-dwb-pill"
                    style={{ background: sevMeta.bg, color: sevMeta.color, border: `1px solid ${sevMeta.border}`, fontSize: 10 }}
                  >
                    {sevMeta.label}
                  </span>
                )}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
});
RulePackCard.displayName = "RulePackCard";

interface DispatchComposerTabProps {
  knownAssetsById: Record<string, FedWorkbenchCatalogItem>;
  catalogRefreshSeq: number;
  fetchCatalogQuery: (params: URLSearchParams) => Promise<FedWorkbenchCatalogResponse>;
  rulePacksData: FedWorkbenchRulePacksResponse | null;
  rulePacksLoading: boolean;
  onEnsureRulePacks: (force?: boolean) => Promise<FedWorkbenchRulePacksResponse | null>;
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
  notify: (msg: string, isErr?: boolean) => void;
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
  onRefreshCatalog: () => void;
}

export const DispatchComposerTab: React.FC<DispatchComposerTabProps> = ({
  knownAssetsById,
  catalogRefreshSeq,
  fetchCatalogQuery,
  rulePacksData,
  rulePacksLoading,
  onEnsureRulePacks,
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
  notify,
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
  const [ruleSelectMode, setRuleSelectMode] = useState<"item" | "pack">("item");
  const [packGroupBy, setPackGroupBy] = useState<"region" | "category">("region");
  const [packSearch, setPackSearch] = useState("");
  const [packTierFilter, setPackTierFilter] = useState<"all" | "national" | "province" | "city" | "hospital">("all");
  const [packSelFilter, setPackSelFilter] = useState<"all" | "selected" | "unselected">("all");
  const [expandedPackKeys, setExpandedPackKeys] = useState<Set<string>>(new Set());

  const [subTypeFilter, setSubTypeFilter] = useState<string>("all");
  const [searchKw, setSearchKw] = useState("");
  const [debouncedKw, setDebouncedKw] = useState("");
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

  // Pagination state
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(readSavedPageSize);
  const [jumpInput, setJumpInput] = useState<string>("1");

  // Server catalog page state
  const [catalogLoading, setCatalogLoading] = useState<boolean>(false);
  const [batchBusy, setBatchBusy] = useState<boolean>(false);
  const [pageItems, setPageItems] = useState<FedWorkbenchCatalogItem[]>([]);
  const [serverTotal, setServerTotal] = useState<number>(0);
  const [domainTotal, setDomainTotal] = useState<number>(0);
  const [serverTotalPages, setServerTotalPages] = useState<number>(1);
  const [domainCounts, setDomainCounts] = useState<Record<string, number>>({});
  const [subTypeOptions, setSubTypeOptions] = useState<FedWorkbenchSubTypeCount[]>([]);
  const [regionPackOptions, setRegionPackOptions] = useState<string[]>([]);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [expandedManifestDomains, setExpandedManifestDomains] = useState<Set<string>>(new Set());
  const [closureDetailTab, setClosureDetailTab] = useState<null | "features" | "groups" | "datasets" | "datasources" | "contracts">(null);
  const [closureDetailKw, setClosureDetailKw] = useState("");
  const [closureShowAll, setClosureShowAll] = useState(false);

  const listRef = useRef<HTMLDivElement | null>(null);
  const reqSeqRef = useRef<number>(0);

  const isPackMode = activeDomain === "rules" && ruleSelectMode === "pack";

  // Lazy load rule packs when switching to pack mode
  useEffect(() => {
    if (isPackMode && !rulePacksData && !rulePacksLoading) {
      void onEnsureRulePacks();
    }
  }, [isPackMode, rulePacksData, rulePacksLoading, onEnsureRulePacks]);

  // Debounce search input
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedKw(searchKw.trim());
    }, 220);
    return () => window.clearTimeout(timer);
  }, [searchKw]);

  const showRuleFilters = activeDomain === "rules" || (activeDomain === "all" && subTypeFilter === "rule");
  const showDataFilters = activeDomain === "data";
  const showKnowledgeFilters = activeDomain === "knowledge" && (subTypeFilter === "all" || subTypeFilter === "wiki_page");

  // Serialize selected IDs only when selectionFilter === "unselected"
  const excludeIdsParam = useMemo(() => {
    if (selectionFilter !== "unselected") return "";
    if (selectedAssetIds.size === 0 || selectedAssetIds.size > 150) return "";
    return Array.from(selectedAssetIds).sort().join(",");
  }, [selectionFilter, selectedAssetIds]);

  const buildFilterParams = useCallback(() => {
    const params = new URLSearchParams();
    if (activeDomain !== "all") params.set("domain", activeDomain);
    if (subTypeFilter !== "all") params.set("asset_type", subTypeFilter);
    if (channelFilter !== "all") params.set("channel", channelFilter);
    if (debouncedKw) params.set("q", debouncedKw);
    if (showRuleFilters) {
      if (ruleTierFilter !== "all") params.set("rule_tier", ruleTierFilter);
      if (regionPackFilter !== "all") params.set("region_pack", regionPackFilter);
      if (severityFilter !== "all") params.set("severity", severityFilter);
      if (categoryFilter !== "all") params.set("category_code", categoryFilter);
      if (hardLockOnly) params.set("hard_lock_only", "true");
    }
    if (showDataFilters) {
      if (sqlFilter === "raw_sql") params.set("has_raw_sql", "true");
      else if (sqlFilter === "no_raw_sql") params.set("has_raw_sql", "false");
      if (contractFilter === "bound") params.set("contract_bound", "true");
      else if (contractFilter === "unbound") params.set("contract_bound", "false");
    }
    if (showKnowledgeFilters && wikiLevelFilter !== "all") {
      params.set("authority_level", wikiLevelFilter);
    }
    if (excludeIdsParam) {
      params.set("exclude_ids", excludeIdsParam);
    }
    return params;
  }, [
    activeDomain,
    subTypeFilter,
    channelFilter,
    debouncedKw,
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
    excludeIdsParam
  ]);

  // Reset page to 1 when filter dimensions change
  const filterSignature = useMemo(() => buildFilterParams().toString(), [buildFilterParams]);
  const prevFilterSigRef = useRef<string>(filterSignature);
  useEffect(() => {
    if (prevFilterSigRef.current !== filterSignature) {
      prevFilterSigRef.current = filterSignature;
      setPage(1);
    }
  }, [filterSignature]);

  // Fetch server page whenever not in local "selected" mode or pack mode
  useEffect(() => {
    if (selectionFilter === "selected" || isPackMode) return;
    const seq = ++reqSeqRef.current;
    setCatalogLoading(true);
    const params = buildFilterParams();
    params.set("page", String(page));
    params.set("page_size", String(pageSize));
    void fetchCatalogQuery(params)
      .then((res) => {
        if (seq !== reqSeqRef.current) return;
        setPageItems(res.items || []);
        setServerTotal(res.total || 0);
        setDomainTotal(res.domain_total ?? res.total ?? 0);
        setServerTotalPages(Math.max(1, res.total_pages || 1));
        if (res.page && res.page !== page) setPage(res.page);
        if (res.domain_counts) setDomainCounts(res.domain_counts);
        if (res.sub_type_counts) setSubTypeOptions(res.sub_type_counts);
        if (res.filter_options) {
          if (res.filter_options.region_packs.length > 0 || (activeDomain === "rules" && (subTypeFilter === "all" || subTypeFilter === "rule"))) {
            setRegionPackOptions(res.filter_options.region_packs);
          }
          if (res.filter_options.categories.length > 0 || (activeDomain === "rules" && (subTypeFilter === "all" || subTypeFilter === "rule"))) {
            setCategoryOptions(res.filter_options.categories);
          }
        }
      })
      .catch((e) => {
        if (seq !== reqSeqRef.current) return;
        notify(e instanceof Error ? e.message : "加载资产目录失败", true);
      })
      .finally(() => {
        if (seq === reqSeqRef.current) setCatalogLoading(false);
      });
  }, [
    selectionFilter,
    isPackMode,
    buildFilterParams,
    page,
    pageSize,
    catalogRefreshSeq,
    fetchCatalogQuery,
    notify,
    activeDomain,
    subTypeFilter
  ]);

  useEffect(() => {
    setJumpInput(String(page));
  }, [page]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = 0;
  }, [page, activeDomain, ruleSelectMode]);

  // Rule packs derived maps
  const briefRuleMap = useMemo(() => {
    const map = new Map<string, FedWorkbenchRuleBrief>();
    (rulePacksData?.rules_brief || []).forEach((rb) => map.set(rb.id, rb));
    return map;
  }, [rulePacksData]);

  const regionPackByCode = useMemo(() => {
    const map = new Map<string, FedWorkbenchRulePackItem>();
    (rulePacksData?.region_packs || []).forEach((p) => map.set(p.pack_code, p));
    return map;
  }, [rulePacksData]);

  const ruleSubTypeCount = useMemo(() => {
    if (rulePacksData) return rulePacksData.total_rules;
    const hit = subTypeOptions.find((s) => s.asset_type === "rule");
    return hit ? hit.count : 0;
  }, [rulePacksData, subTypeOptions]);

  const allRulesSelected = useMemo(() => {
    if (!rulePacksData || rulePacksData.all_rule_asset_ids.length === 0) return false;
    return rulePacksData.all_rule_asset_ids.every((id) => selectedAssetIds.has(id));
  }, [rulePacksData, selectedAssetIds]);

  const handleToggleAllRules = async () => {
    setBatchBusy(true);
    try {
      const data = rulePacksData || (await onEnsureRulePacks());
      if (!data || data.all_rule_asset_ids.length === 0) {
        notify("暂无可勾选的已发布规则", true);
        return;
      }
      const next = new Set(selectedAssetIds);
      const currentlyAll = data.all_rule_asset_ids.every((id) => next.has(id));
      if (currentlyAll) {
        data.all_rule_asset_ids.forEach((id) => next.delete(id));
        notify(`已取消全部 ${data.all_rule_asset_ids.length} 条已发布规则`);
      } else {
        data.all_rule_asset_ids.forEach((id) => next.add(id));
        notify(`已全选全部 ${data.all_rule_asset_ids.length} 条已发布规则（未混入指标词条）`);
      }
      onSetActivePreset(null);
      onSelectAssets(next);
    } finally {
      setBatchBusy(false);
    }
  };

  const filteredPacks = useMemo(() => {
    const src = packGroupBy === "region" ? rulePacksData?.region_packs || [] : rulePacksData?.category_packs || [];
    const kw = packSearch.trim().toLowerCase();
    return src.filter((p) => {
      if (packGroupBy === "region" && packTierFilter !== "all" && p.tier !== packTierFilter) return false;
      if (packSelFilter !== "all") {
        const hasAny = p.asset_ids.some((id) => selectedAssetIds.has(id));
        if (packSelFilter === "selected" && !hasAny) return false;
        if (packSelFilter === "unselected" && hasAny) return false;
      }
      if (kw) {
        const hay = `${p.pack_name} ${p.pack_code} ${p.description || ""} ${p.parent_pack_name || ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [packGroupBy, rulePacksData, packSearch, packTierFilter, packSelFilter, selectedAssetIds]);

  const filteredPackRuleCount = useMemo(() => {
    const unique = new Set<string>();
    filteredPacks.forEach((p) => p.asset_ids.forEach((id) => unique.add(id)));
    return unique.size;
  }, [filteredPacks]);

  const handleTogglePack = useCallback(
    (pack: FedWorkbenchRulePackItem) => {
      const next = new Set(selectedAssetIds);
      const isAll = pack.asset_ids.length > 0 && pack.asset_ids.every((id) => next.has(id));
      if (isAll) pack.asset_ids.forEach((id) => next.delete(id));
      else pack.asset_ids.forEach((id) => next.add(id));
      onSetActivePreset(null);
      onSelectAssets(next);
    },
    [selectedAssetIds, onSetActivePreset, onSelectAssets]
  );

  const handleToggleChildPacks = useCallback(
    (childPacks: FedWorkbenchRulePackItem[], allChildrenSelected: boolean) => {
      const next = new Set(selectedAssetIds);
      childPacks.forEach((cp) => {
        if (allChildrenSelected) cp.asset_ids.forEach((id) => next.delete(id));
        else cp.asset_ids.forEach((id) => next.add(id));
      });
      onSetActivePreset(null);
      onSelectAssets(next);
    },
    [selectedAssetIds, onSetActivePreset, onSelectAssets]
  );

  const handleToggleExpandPack = useCallback((packKey: string) => {
    setExpandedPackKeys((prev) => {
      const next = new Set(prev);
      if (next.has(packKey)) next.delete(packKey);
      else next.add(packKey);
      return next;
    });
  }, []);

  const handleInspectPackItems = useCallback((pack: FedWorkbenchRulePackItem) => {
    setRuleSelectMode("item");
    setSubTypeFilter("rule");
    setRuleTierFilter("all");
    setRegionPackFilter("all");
    setCategoryFilter("all");
    if (pack.tier === "national" || pack.tier === "hospital") {
      setRuleTierFilter(pack.tier);
    } else if (pack.tier === "province" || pack.tier === "city") {
      setRuleTierFilter(pack.tier);
      setRegionPackFilter(pack.pack_code);
    } else if (pack.tier === "category" && pack.pack_code !== "UNCATEGORIZED") {
      setCategoryFilter(pack.pack_code);
    }
    setPage(1);
  }, []);

  const selectAllFilteredPacks = () => {
    const next = new Set(selectedAssetIds);
    filteredPacks.forEach((p) => p.asset_ids.forEach((id) => next.add(id)));
    onSetActivePreset(null);
    onSelectAssets(next);
  };

  const clearFilteredPacks = () => {
    const next = new Set(selectedAssetIds);
    filteredPacks.forEach((p) => p.asset_ids.forEach((id) => next.delete(id)));
    onSetActivePreset(null);
    onSelectAssets(next);
  };

  // Build selected assets array from cache
  const selectedAssets = useMemo(() => {
    const out: FedWorkbenchCatalogItem[] = [];
    selectedAssetIds.forEach((id) => {
      const cached = knownAssetsById[id];
      if (cached) {
        out.push(cached);
        return;
      }
      const sepIdx = id.indexOf(":");
      const assetType = sepIdx > 0 ? id.slice(0, sepIdx) : "rule";
      const code = sepIdx > 0 ? id.slice(sepIdx + 1) : id;
      let domain: FedAssetDomain = "rules";
      if (["dataset", "datasource", "vendor_template", "contract_spec", "his_macro", "contract_map", "emr_pipeline"].includes(assetType)) {
        domain = "data";
      } else if (["wiki_page", "std_catalog", "exclude_material"].includes(assetType)) {
        domain = "knowledge";
      } else if (["chronic_policy", "drg_version", "no_insur", "approval_policy"].includes(assetType)) {
        domain = "policy";
      } else if (assetType === "module_policy") {
        domain = "governance";
      }
      out.push({
        id,
        domain,
        asset_type: assetType,
        sub_type_label: assetType,
        code,
        name: code,
        version: "—",
        channel: "json",
        estimated_size_bytes: 0,
        min_app_version: "1.0.0",
        flags: [],
        meta: {}
      });
    });
    return out;
  }, [selectedAssetIds, knownAssetsById]);

  const selectedCountByDomain = useMemo(() => {
    const m: Record<string, number> = {};
    selectedAssets.forEach((a) => {
      m[a.domain] = (m[a.domain] || 0) + 1;
    });
    return m;
  }, [selectedAssets]);

  const selectedRegionPackSummary = useMemo(() => {
    if (!rulePacksData) return [];
    const out: Array<{ pack: FedWorkbenchRulePackItem; selectedCount: number; isAll: boolean }> = [];
    rulePacksData.region_packs.forEach((pack) => {
      let cnt = 0;
      pack.asset_ids.forEach((id) => {
        if (selectedAssetIds.has(id)) cnt += 1;
      });
      if (cnt > 0) {
        out.push({ pack, selectedCount: cnt, isAll: cnt === pack.rule_count });
      }
    });
    return out;
  }, [rulePacksData, selectedAssetIds]);

  // Local filter & pagination when selectionFilter === "selected"
  const localSelectedFiltered = useMemo(() => {
    if (selectionFilter !== "selected") return [];
    const kwTerms = debouncedKw.toLowerCase().split(/\s+/).filter(Boolean);
    return selectedAssets.filter((it) => {
      if (activeDomain !== "all" && it.domain !== activeDomain) return false;
      if (subTypeFilter !== "all" && it.asset_type !== subTypeFilter) return false;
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
    selectionFilter,
    selectedAssets,
    activeDomain,
    subTypeFilter,
    channelFilter,
    debouncedKw,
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
    wikiLevelFilter
  ]);

  const effectiveTotal = selectionFilter === "selected" ? localSelectedFiltered.length : serverTotal;
  const effectiveTotalPages =
    selectionFilter === "selected" ? Math.max(1, Math.ceil(localSelectedFiltered.length / pageSize)) : serverTotalPages;
  const safePage = Math.min(Math.max(1, page), effectiveTotalPages);

  const visibleItems = useMemo(() => {
    if (selectionFilter === "selected") {
      const start = (safePage - 1) * pageSize;
      return localSelectedFiltered.slice(start, start + pageSize);
    }
    if (selectionFilter === "unselected" && selectedAssetIds.size > 150) {
      return pageItems.filter((it) => !selectedAssetIds.has(it.id));
    }
    return pageItems;
  }, [selectionFilter, localSelectedFiltered, safePage, pageSize, pageItems, selectedAssetIds]);

  const rangeStart = effectiveTotal === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = effectiveTotal === 0 ? 0 : Math.min(safePage * pageSize, effectiveTotal);

  const allDomainsTotal = useMemo(
    () => DOMAIN_ORDER.reduce((acc, dk) => acc + (domainCounts[dk] || 0), 0),
    [domainCounts]
  );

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
    setDebouncedKw("");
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
    setPage(1);
  };

  const handleSwitchDomain = (next: "all" | FedAssetDomain) => {
    setActiveDomain(next);
    setSubTypeFilter("all");
    setPage(1);
  };

  const handlePageSizeChange = (nextSize: number) => {
    setPageSize(nextSize);
    setPage(1);
    try {
      window.localStorage.setItem(PAGE_SIZE_STORAGE_KEY, String(nextSize));
    } catch {
      // ignore storage errors
    }
  };

  const commitJumpPage = () => {
    const num = Math.floor(Number(jumpInput));
    if (!Number.isFinite(num) || num < 1) {
      setJumpInput(String(safePage));
      return;
    }
    const clamped = Math.min(num, effectiveTotalPages);
    setPage(clamped);
    setJumpInput(String(clamped));
  };

  const selectCurrentPageAssets = () => {
    const next = new Set(selectedAssetIds);
    visibleItems.forEach((c) => next.add(c.id));
    onSetActivePreset(null);
    onSelectAssets(next);
  };

  const selectAllFilteredAssets = async () => {
    if (selectionFilter === "selected") {
      const next = new Set(selectedAssetIds);
      localSelectedFiltered.forEach((c) => next.add(c.id));
      onSetActivePreset(null);
      onSelectAssets(next);
      return;
    }
    if (effectiveTotal <= visibleItems.length) {
      selectCurrentPageAssets();
      return;
    }
    if (effectiveTotal > 1500) {
      if (!window.confirm(`当前筛选共匹配 ${effectiveTotal} 项资产，确认全部加入下发清单？`)) return;
    }
    setBatchBusy(true);
    try {
      const params = buildFilterParams();
      const res = await fetchCatalogQuery(params);
      const next = new Set(selectedAssetIds);
      (res.items || []).forEach((c) => next.add(c.id));
      onSetActivePreset(null);
      onSelectAssets(next);
      notify(`已将 ${res.items.length} 项匹配资产加入下发清单`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量全选筛选资产失败", true);
    } finally {
      setBatchBusy(false);
    }
  };

  const clearFilteredAssets = async () => {
    if (selectionFilter === "selected") {
      const next = new Set(selectedAssetIds);
      localSelectedFiltered.forEach((c) => next.delete(c.id));
      onSetActivePreset(null);
      onSelectAssets(next);
      return;
    }
    if (effectiveTotal <= visibleItems.length) {
      const next = new Set(selectedAssetIds);
      visibleItems.forEach((c) => next.delete(c.id));
      onSetActivePreset(null);
      onSelectAssets(next);
      return;
    }
    if (selectedAssetIds.size === 0) return;
    setBatchBusy(true);
    try {
      const params = buildFilterParams();
      const res = await fetchCatalogQuery(params);
      const next = new Set(selectedAssetIds);
      (res.items || []).forEach((c) => next.delete(c.id));
      onSetActivePreset(null);
      onSelectAssets(next);
    } catch (e) {
      notify(e instanceof Error ? e.message : "取消筛选资产失败", true);
    } finally {
      setBatchBusy(false);
    }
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
                setSubTypeFilter("all");
                setPage(1);
                onApplyPreset(p.key);
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={onRefreshCatalog}>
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
            {isPackMode ? (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 24, fontSize: 11.5 }}
                  disabled={filteredPacks.length === 0 || rulePacksLoading}
                  onClick={selectAllFilteredPacks}
                >
                  全选当前包 ({filteredPacks.length}/{filteredPackRuleCount}条)
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 24, fontSize: 11.5 }}
                  disabled={filteredPacks.length === 0 || selectedAssetIds.size === 0}
                  onClick={clearFilteredPacks}
                >
                  清空当前包
                </button>
              </div>
            ) : (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 24, fontSize: 11.5 }}
                  disabled={visibleItems.length === 0 || catalogLoading || batchBusy}
                  onClick={selectCurrentPageAssets}
                >
                  选本页 ({visibleItems.length})
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 24, fontSize: 11.5 }}
                  disabled={effectiveTotal === 0 || catalogLoading || batchBusy}
                  onClick={() => void selectAllFilteredAssets()}
                >
                  全选筛选 ({effectiveTotal})
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 24, fontSize: 11.5 }}
                  disabled={effectiveTotal === 0 || selectedAssetIds.size === 0 || catalogLoading || batchBusy}
                  onClick={() => void clearFilteredAssets()}
                >
                  取消筛选
                </button>
              </div>
            )}
          </div>
          <div className="va-dwb-dom-tabs">
            <button
              type="button"
              className={`va-dwb-dom-tab ${activeDomain === "all" ? "active" : ""}`}
              onClick={() => handleSwitchDomain("all")}
            >
              <span>全部域</span>
              {selectedAssetIds.size > 0 ? (
                <span className="va-dwb-dom-cnt">{selectedAssetIds.size}</span>
              ) : (
                allDomainsTotal > 0 && <span className="va-dwb-dom-badge-muted">{allDomainsTotal}</span>
              )}
            </button>
            {DOMAIN_ORDER.map((dk) => {
              const selCnt = selectedCountByDomain[dk] || 0;
              const totCnt = domainCounts[dk];
              return (
                <button
                  key={dk}
                  type="button"
                  className={`va-dwb-dom-tab ${activeDomain === dk ? "active" : ""}`}
                  onClick={() => handleSwitchDomain(dk)}
                >
                  <span>{DOMAIN_META[dk].label}</span>
                  {selCnt > 0 ? (
                    <span className="va-dwb-dom-cnt">{selCnt}</span>
                  ) : (
                    typeof totCnt === "number" && totCnt > 0 && <span className="va-dwb-dom-badge-muted">{totCnt}</span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Rules domain mode switch + one-click select all rules */}
          {activeDomain === "rules" && (
            <div className="va-dwb-mode-bar">
              <div className="va-dwb-mode-seg" role="tablist" aria-label="规则选择模式">
                <button
                  type="button"
                  role="tab"
                  aria-selected={ruleSelectMode === "item"}
                  className={`va-dwb-mode-btn ${ruleSelectMode === "item" ? "active" : ""}`}
                  onClick={() => setRuleSelectMode("item")}
                >
                  按条选择
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={ruleSelectMode === "pack"}
                  className={`va-dwb-mode-btn ${ruleSelectMode === "pack" ? "active" : ""}`}
                  onClick={() => setRuleSelectMode("pack")}
                >
                  <Layers size={11} style={{ verticalAlign: -1, marginRight: 3 }} />
                  按包选择
                </button>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  height: 25,
                  fontSize: 11.5,
                  fontWeight: 700,
                  ...(allRulesSelected
                    ? { background: "#FEF2F2", borderColor: "#FECACA", color: "#B91C1C" }
                    : { background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8" })
                }}
                disabled={batchBusy || rulePacksLoading}
                onClick={() => void handleToggleAllRules()}
                title="仅全选/取消已发布规则（rule:*），不会混入指标词条"
              >
                {allRulesSelected
                  ? `取消全部规则${ruleSubTypeCount > 0 ? ` (${ruleSubTypeCount})` : ""}`
                  : `全选全部规则${ruleSubTypeCount > 0 ? ` (${ruleSubTypeCount})` : ""}`}
              </button>
            </div>
          )}

          {isPackMode ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 7, padding: "7px 11px", borderBottom: "1px solid #E6EAF2" }}>
                <Search size={13} color="#64748B" />
                <input
                  type="text"
                  value={packSearch}
                  onChange={(e) => setPackSearch(e.target.value)}
                  placeholder="搜索规则包名称 / 编码 / 说明..."
                  style={{ border: 0, outline: "none", flex: 1, fontSize: 12.5, background: "transparent" }}
                />
                {packSearch && (
                  <button
                    type="button"
                    aria-label="清空包搜索"
                    style={{ border: 0, background: "transparent", cursor: "pointer", color: "#94A3B8", padding: 0, display: "inline-flex" }}
                    onClick={() => setPackSearch("")}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
              <div className="va-dwb-filter-panel">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <div className="va-dwb-mode-seg">
                    <button
                      type="button"
                      className={`va-dwb-mode-btn ${packGroupBy === "region" ? "active" : ""}`}
                      onClick={() => setPackGroupBy("region")}
                    >
                      按地区层级包 ({rulePacksData?.region_packs.length || 0})
                    </button>
                    <button
                      type="button"
                      className={`va-dwb-mode-btn ${packGroupBy === "category" ? "active" : ""}`}
                      onClick={() => setPackGroupBy("category")}
                    >
                      按规则分类包 ({rulePacksData?.category_packs.length || 0})
                    </button>
                  </div>
                  <select
                    className="va-dwb-filter-select"
                    value={packSelFilter}
                    onChange={(e) => setPackSelFilter(e.target.value as "all" | "selected" | "unselected")}
                  >
                    <option value="all">包状态：全部</option>
                    <option value="selected">含已选规则</option>
                    <option value="unselected">未选包</option>
                  </select>
                </div>
                {packGroupBy === "region" && (
                  <div className="va-dwb-subtypes">
                    {([
                      ["all", "全部层级"],
                      ["national", "国家层"],
                      ["province", "省份层"],
                      ["city", "地市层"],
                      ["hospital", "本院层"]
                    ] as const).map(([tk, lbl]) => (
                      <button
                        key={tk}
                        type="button"
                        className={`va-dwb-chip ${packTierFilter === tk ? "active" : ""}`}
                        onClick={() => setPackTierFilter(tk)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                )}
                <div className="va-dwb-filter-meta">
                  <span>
                    匹配 <strong style={{ color: "#0F172A" }}>{filteredPacks.length}</strong> 个包 · 覆盖{" "}
                    <strong style={{ color: "#0F172A" }}>{filteredPackRuleCount}</strong> 条规则
                    {rulePacksLoading && <span style={{ marginLeft: 6, color: "#1D4ED8" }}>加载中...</span>}
                  </span>
                  {(packSearch || packTierFilter !== "all" || packSelFilter !== "all") && (
                    <button
                      type="button"
                      style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11.5, fontWeight: 700, cursor: "pointer", padding: 0 }}
                      onClick={() => {
                        setPackSearch("");
                        setPackTierFilter("all");
                        setPackSelFilter("all");
                      }}
                    >
                      重置筛选
                    </button>
                  )}
                </div>
              </div>
              <div ref={listRef} className={`va-dwb-list ${rulePacksLoading ? "loading" : ""}`} style={{ maxHeight: 540 }}>
                {filteredPacks.map((pack) => {
                  const childPacks = pack.child_pack_codes
                    .map((code) => regionPackByCode.get(code))
                    .filter((x): x is FedWorkbenchRulePackItem => Boolean(x));
                  return (
                    <RulePackCard
                      key={pack.pack_key}
                      pack={pack}
                      selectedAssetIds={selectedAssetIds}
                      briefRuleMap={briefRuleMap}
                      childPacks={childPacks}
                      expanded={expandedPackKeys.has(pack.pack_key)}
                      onTogglePack={handleTogglePack}
                      onToggleChildPacks={handleToggleChildPacks}
                      onToggleRule={onToggleAsset}
                      onToggleExpand={handleToggleExpandPack}
                      onInspectItems={handleInspectPackItems}
                    />
                  );
                })}
                {!rulePacksLoading && filteredPacks.length === 0 && (
                  <div style={{ padding: 28, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
                    当前筛选条件下无匹配规则包
                  </div>
                )}
                {rulePacksLoading && !rulePacksData && (
                  <div style={{ padding: 28, textAlign: "center", color: "#64748B", fontSize: 12 }}>
                    正在汇总规则包...
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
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
                    onClick={() => {
                      setSearchKw("");
                      setDebouncedKw("");
                    }}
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
                      全部 ({domainTotal || subTypeOptions.reduce((a, s) => a + s.count, 0)})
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
                    onChange={(e) => {
                      setSelectionFilter(e.target.value as "all" | "selected" | "unselected");
                      setPage(1);
                    }}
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
                  <span>
                    匹配 <strong style={{ color: "#0F172A" }}>{effectiveTotal}</strong>
                    {selectionFilter === "selected"
                      ? ` / 已选 ${selectedAssets.length} 项`
                      : ` / ${domainTotal || effectiveTotal} 项`}
                    {catalogLoading && <span style={{ marginLeft: 6, color: "#1D4ED8" }}>加载中...</span>}
                  </span>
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
              <div ref={listRef} className={`va-dwb-list ${catalogLoading ? "loading" : ""}`}>
                {visibleItems.map((it) => (
                  <AssetCatalogRow
                    key={it.id}
                    item={it}
                    checked={selectedAssetIds.has(it.id)}
                    onToggle={onToggleAsset}
                  />
                ))}
                {!catalogLoading && visibleItems.length === 0 && (
                  <div style={{ padding: 28, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
                    {hasActiveFilter ? "当前筛选条件下无匹配资产，请调整或重置筛选" : "当前资产域下暂无可下发条目"}
                  </div>
                )}
                {catalogLoading && visibleItems.length === 0 && (
                  <div style={{ padding: 28, textAlign: "center", color: "#64748B", fontSize: 12 }}>
                    正在加载资产目录...
                  </div>
                )}
              </div>
              <div className="va-dwb-pager">
                <div className="va-dwb-pager-row">
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    第 <strong style={{ color: "#0F172A" }}>{rangeStart}–{rangeEnd}</strong> / 共 <strong style={{ color: "#0F172A" }}>{effectiveTotal}</strong> 项
                  </span>
                  <select
                    aria-label="每页显示数量"
                    className="va-dwb-pager-select"
                    value={pageSize}
                    onChange={(e) => handlePageSizeChange(Number(e.target.value) || DEFAULT_PAGE_SIZE)}
                  >
                    {PAGE_SIZE_OPTIONS.map((n) => (
                      <option key={n} value={n}>
                        {n} 条/页
                      </option>
                    ))}
                  </select>
                </div>
                <div className="va-dwb-pager-row">
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <button type="button" className="va-dwb-pager-btn" disabled={safePage <= 1 || catalogLoading} onClick={() => setPage(1)}>
                      首页
                    </button>
                    <button type="button" className="va-dwb-pager-btn" disabled={safePage <= 1 || catalogLoading} onClick={() => setPage(safePage - 1)}>
                      上一页
                    </button>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4, fontVariantNumeric: "tabular-nums" }}>
                    <input
                      type="text"
                      inputMode="numeric"
                      aria-label="跳转页码"
                      className="va-dwb-pager-jump"
                      value={jumpInput}
                      onChange={(e) => setJumpInput(e.target.value.replace(/[^\d]/g, ""))}
                      onBlur={commitJumpPage}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") commitJumpPage();
                      }}
                    />
                    <span>/ {effectiveTotalPages}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <button type="button" className="va-dwb-pager-btn" disabled={safePage >= effectiveTotalPages || catalogLoading} onClick={() => setPage(safePage + 1)}>
                      下一页
                    </button>
                    <button type="button" className="va-dwb-pager-btn" disabled={safePage >= effectiveTotalPages || catalogLoading} onClick={() => setPage(effectiveTotalPages)}>
                      末页
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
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
                const isExpanded = expandedManifestDomains.has(dk);
                const shownList = isExpanded ? list : list.slice(0, MANIFEST_COLLAPSE_THRESHOLD);
                const hiddenCount = Math.max(0, list.length - shownList.length);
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
                    {dk === "rules" && selectedRegionPackSummary.length > 0 && (
                      <div className="va-dwb-manifest-packs">
                        {selectedRegionPackSummary.map(({ pack, selectedCount, isAll }) => (
                          <span
                            key={pack.pack_key}
                            className={`va-dwb-manifest-pack-pill ${isAll ? "" : "partial"}`}
                            title={isAll ? "已整包勾选" : "仅勾选了包内部分规则"}
                          >
                            <span>{pack.pack_name}</span>
                            <span style={{ fontFamily: "ui-monospace, monospace" }}>{selectedCount}/{pack.rule_count}</span>
                            <button
                              type="button"
                              aria-label={`移除规则包 ${pack.pack_name}`}
                              style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit", padding: 0, display: "inline-flex" }}
                              onClick={() => {
                                const next = new Set(selectedAssetIds);
                                pack.asset_ids.forEach((id) => next.delete(id));
                                onSelectAssets(next);
                              }}
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                    <div style={{ padding: 7, display: "flex", flexDirection: "column", gap: 4 }}>
                      {shownList.map((it) => (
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
                      {list.length > MANIFEST_COLLAPSE_THRESHOLD && (
                        <button
                          type="button"
                          style={{
                            border: "1px dashed #CBD5E1",
                            borderRadius: 6,
                            background: "#FFFFFF",
                            color: "#1D4ED8",
                            fontSize: 11.5,
                            fontWeight: 700,
                            padding: "4px 8px",
                            cursor: "pointer"
                          }}
                          onClick={() => {
                            setExpandedManifestDomains((prev) => {
                              const next = new Set(prev);
                              if (next.has(dk)) next.delete(dk);
                              else next.add(dk);
                              return next;
                            });
                          }}
                        >
                          {isExpanded ? `收起（仅显示前 ${MANIFEST_COLLAPSE_THRESHOLD} 项）` : `展开其余 ${hiddenCount} 项`}
                        </button>
                      )}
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
              preview.closure.datasets.length > 0 ||
              (preview.closure.datasources?.length || 0) > 0 ||
              (preview.closure.contract_specs?.length || 0) > 0
            ) && (() => {
              const dsList = preview.closure.datasources || [];
              const cspecList = preview.closure.contract_specs || [];
              const toggleClosureTab = (tab: "features" | "groups" | "datasets" | "datasources" | "contracts") => {
                setClosureShowAll(false);
                setClosureDetailKw("");
                setClosureDetailTab((prev) => (prev === tab ? null : tab));
              };
              const ckw = closureDetailKw.trim().toLowerCase();
              const detailRows =
                closureDetailTab === "features"
                  ? preview.closure.features.filter(
                      (f) =>
                        !ckw ||
                        `${f.feature_code} ${f.feature_name} ${f.field_code || ""} ${f.dataset_code || ""}`
                          .toLowerCase()
                          .includes(ckw)
                    )
                  : closureDetailTab === "groups"
                  ? preview.closure.item_groups.filter(
                      (g) =>
                        !ckw ||
                        `${g.group_key} ${g.group_name} ${g.group_type || ""} ${GROUP_TYPE_LABELS[g.group_type || ""] || ""}`
                          .toLowerCase()
                          .includes(ckw)
                    )
                  : closureDetailTab === "datasets"
                  ? preview.closure.datasets.filter(
                      (d) =>
                        !ckw ||
                        `${d.dataset_code} ${d.dataset_name} ${d.contract_code || ""}`
                          .toLowerCase()
                          .includes(ckw)
                    )
                  : closureDetailTab === "datasources"
                  ? dsList.filter(
                      (ds) =>
                        !ckw ||
                        `${ds.ds_code} ${ds.ds_name} ${ds.db_type || ""}`.toLowerCase().includes(ckw)
                    )
                  : closureDetailTab === "contracts"
                  ? cspecList.filter(
                      (cs) =>
                        !ckw ||
                        `${cs.scope_code} ${cs.description || ""}`.toLowerCase().includes(ckw)
                    )
                  : [];
              const shownDetail = closureShowAll ? detailRows : detailRows.slice(0, 50);
              const contractCodes = preview.closure.contract_codes || [];

              return (
                <div style={{ border: "1px solid #C7D2FE", background: "#F8FAFF", borderRadius: 10, padding: "9px 11px", display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#4338CA", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span>自动识别规则依赖闭包（随行补齐）</span>
                    {closureDetailTab && (
                      <button
                        type="button"
                        style={{ border: 0, background: "transparent", color: "#4338CA", fontSize: 11, cursor: "pointer", padding: 0, fontWeight: 600 }}
                        onClick={() => setClosureDetailTab(null)}
                      >
                        收起明细
                      </button>
                    )}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px 10px", fontSize: 12, color: "#334155" }}>
                    <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                      <input type="checkbox" checked={options.include_closure_bindings} onChange={(e) => onUpdateOptions({ include_closure_bindings: e.target.checked })} />
                      <span>规则绑定 ({preview.closure.bindings_count})</span>
                    </label>
                    <div style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                      <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                        <input type="checkbox" checked={options.include_closure_features} onChange={(e) => onUpdateOptions({ include_closure_features: e.target.checked })} />
                        <span>指标词条 ({preview.closure.features.length})</span>
                      </label>
                      {preview.closure.features.length > 0 && (
                        <button
                          type="button"
                          style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11, cursor: "pointer", padding: 0, textDecoration: closureDetailTab === "features" ? "underline" : "none" }}
                          onClick={() => toggleClosureTab("features")}
                        >
                          {closureDetailTab === "features" ? "收起" : "明细"}
                        </button>
                      )}
                    </div>
                    <div style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                      <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                        <input type="checkbox" checked={options.include_closure_groups} onChange={(e) => onUpdateOptions({ include_closure_groups: e.target.checked })} />
                        <span>专项分组 ({preview.closure.item_groups.length})</span>
                      </label>
                      {preview.closure.item_groups.length > 0 && (
                        <button
                          type="button"
                          style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11, cursor: "pointer", padding: 0, textDecoration: closureDetailTab === "groups" ? "underline" : "none" }}
                          onClick={() => toggleClosureTab("groups")}
                        >
                          {closureDetailTab === "groups" ? "收起" : "明细"}
                        </button>
                      )}
                    </div>
                    <div style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                      <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                        <input type="checkbox" checked={options.include_closure_datasets} onChange={(e) => onUpdateOptions({ include_closure_datasets: e.target.checked })} />
                        <span>数据集骨架 ({preview.closure.datasets.length})</span>
                      </label>
                      {preview.closure.datasets.length > 0 && (
                        <button
                          type="button"
                          style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11, cursor: "pointer", padding: 0, textDecoration: closureDetailTab === "datasets" ? "underline" : "none" }}
                          onClick={() => toggleClosureTab("datasets")}
                        >
                          {closureDetailTab === "datasets" ? "收起" : "明细"}
                        </button>
                      )}
                    </div>
                    <div style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                      <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                        <input type="checkbox" checked={options.include_closure_datasources} onChange={(e) => onUpdateOptions({ include_closure_datasources: e.target.checked })} />
                        <span>异构数据源骨架 ({dsList.length})</span>
                      </label>
                      {dsList.length > 0 && (
                        <button
                          type="button"
                          style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11, cursor: "pointer", padding: 0, textDecoration: closureDetailTab === "datasources" ? "underline" : "none" }}
                          onClick={() => toggleClosureTab("datasources")}
                        >
                          {closureDetailTab === "datasources" ? "收起" : "明细"}
                        </button>
                      )}
                    </div>
                    <div style={{ display: "inline-flex", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
                      <label style={{ display: "inline-flex", gap: 5, alignItems: "center", cursor: "pointer" }}>
                        <input type="checkbox" checked={options.include_closure_contracts} onChange={(e) => onUpdateOptions({ include_closure_contracts: e.target.checked })} />
                        <span>HIS 契约规范 ({cspecList.length})</span>
                      </label>
                      {cspecList.length > 0 && (
                        <button
                          type="button"
                          style={{ border: 0, background: "transparent", color: "#1D4ED8", fontSize: 11, cursor: "pointer", padding: 0, textDecoration: closureDetailTab === "contracts" ? "underline" : "none" }}
                          onClick={() => toggleClosureTab("contracts")}
                        >
                          {closureDetailTab === "contracts" ? "收起" : "明细"}
                        </button>
                      )}
                    </div>
                  </div>
                  {contractCodes.length > 0 && (
                    <div style={{ fontSize: 11, color: "#475569", paddingTop: 2 }}>
                      关联 HIS 契约 ({contractCodes.length})：
                      <span style={{ fontFamily: "ui-monospace, monospace" }}>
                        {contractCodes.slice(0, 6).join(", ")}
                        {contractCodes.length > 6 ? ` 等 ${contractCodes.length} 项` : ""}
                      </span>
                    </div>
                  )}
                  {closureDetailTab && (
                    <div style={{ border: "1px solid #DBEAFE", background: "#FFFFFF", borderRadius: 8, padding: 7, display: "flex", flexDirection: "column", gap: 5 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, borderBottom: "1px solid #E2E8F0", paddingBottom: 5 }}>
                        <Search size={12} color="#64748B" />
                        <input
                          type="text"
                          value={closureDetailKw}
                          onChange={(e) => setClosureDetailKw(e.target.value)}
                          placeholder={
                            closureDetailTab === "features"
                              ? "过滤指标编码 / 名称 / 数据集..."
                              : closureDetailTab === "groups"
                              ? "过滤分组名称 / 类型..."
                              : closureDetailTab === "datasources"
                              ? "过滤数据源编码 / 名称 / 数据库类型..."
                              : closureDetailTab === "contracts"
                              ? "过滤契约规范编码 / 描述..."
                              : "过滤数据集编码 / 名称 / 契约..."
                          }
                          style={{ border: 0, outline: "none", flex: 1, fontSize: 11.5, background: "transparent" }}
                        />
                        <span style={{ fontSize: 11, color: "#64748B" }}>{detailRows.length} 项</span>
                      </div>
                      <div style={{ maxHeight: 190, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
                        {closureDetailTab === "features" &&
                          (shownDetail as typeof preview.closure.features).map((f) => (
                            <div key={f.feature_code} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, padding: "3px 5px", borderRadius: 5, background: "#F8FAFC" }}>
                              <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>{f.feature_code}</span>
                              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#334155" }}>{f.feature_name}</span>
                              {f.dataset_code && (
                                <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#0E7490", whiteSpace: "nowrap" }}>{f.dataset_code}</span>
                              )}
                              {f.has_raw_sql && (
                                <span className="va-dwb-pill" style={{ background: "#FFFBEB", color: "#B45309", border: "1px solid #FDE68A", fontSize: 10 }}>含私有SQL</span>
                              )}
                            </div>
                          ))}
                        {closureDetailTab === "groups" &&
                          (shownDetail as typeof preview.closure.item_groups).map((g) => (
                            <div key={g.group_key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, padding: "3px 5px", borderRadius: 5, background: "#F8FAFC" }}>
                              <span className="va-dwb-pill" style={{ background: "#EEF2FF", color: "#4338CA", border: "1px solid #C7D2FE", fontSize: 10 }}>
                                {GROUP_TYPE_LABELS[g.group_type || ""] || g.group_type || "分组"}
                              </span>
                              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#0F172A" }}>{g.group_name}</span>
                              {typeof g.member_count === "number" && (
                                <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#64748B", whiteSpace: "nowrap" }}>{g.member_count} 项</span>
                              )}
                            </div>
                          ))}
                        {closureDetailTab === "datasets" &&
                          (shownDetail as typeof preview.closure.datasets).map((d) => (
                            <div key={d.dataset_code} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, padding: "3px 5px", borderRadius: 5, background: "#F8FAFC" }}>
                              <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>{d.dataset_code}</span>
                              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#334155" }}>{d.dataset_name}</span>
                              {d.contract_code && (
                                <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#4338CA", whiteSpace: "nowrap" }}>{d.contract_code}</span>
                              )}
                              {d.has_raw_sql && (
                                <span className="va-dwb-pill" style={{ background: "#FFFBEB", color: "#B45309", border: "1px solid #FDE68A", fontSize: 10 }}>含私有SQL</span>
                              )}
                            </div>
                          ))}
                        {closureDetailTab === "datasources" &&
                          (shownDetail as typeof dsList).map((ds) => (
                            <div key={ds.ds_code} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, padding: "3px 5px", borderRadius: 5, background: "#F8FAFC" }}>
                              <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>{ds.ds_code}</span>
                              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#334155" }}>{ds.ds_name}</span>
                              <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#475569", whiteSpace: "nowrap" }}>{ds.db_type}</span>
                              {typeof ds.dataset_count === "number" && ds.dataset_count > 0 && (
                                <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#0E7490", whiteSpace: "nowrap" }}>{ds.dataset_count}集</span>
                              )}
                              <span className="va-dwb-pill" style={{ background: "#ECFDF5", color: "#047857", border: "1px solid #A7F3D0", fontSize: 10 }}>占位(无凭据)</span>
                            </div>
                          ))}
                        {closureDetailTab === "contracts" &&
                          (shownDetail as typeof cspecList).map((cs) => (
                            <div key={cs.scope_code} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, padding: "3px 5px", borderRadius: 5, background: "#F8FAFC" }}>
                              <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A", whiteSpace: "nowrap" }}>{cs.scope_code}</span>
                              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#334155" }}>{cs.description}</span>
                            </div>
                          ))}
                        {shownDetail.length === 0 && (
                          <div style={{ padding: 12, textAlign: "center", fontSize: 11.5, color: "#94A3B8" }}>无匹配明细</div>
                        )}
                      </div>
                      {detailRows.length > 50 && (
                        <button
                          type="button"
                          style={{ border: "1px dashed #CBD5E1", borderRadius: 5, background: "#FFFFFF", color: "#1D4ED8", fontSize: 11, fontWeight: 700, padding: "3px 6px", cursor: "pointer" }}
                          onClick={() => setClosureShowAll((v) => !v)}
                        >
                          {closureShowAll ? "收起（仅显示前 50 项）" : `显示全部 ${detailRows.length} 项`}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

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
                {preview?.security_note || "异构数据源仅下发零凭据占位骨架（不含IP/账号/密码/DSN），已自动剥离患者数据(PII)、慢病个体备案与院内HIS对码(item_mapping)"}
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
