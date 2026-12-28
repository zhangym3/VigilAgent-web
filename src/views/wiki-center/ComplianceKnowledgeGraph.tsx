import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CircleDot,
  Columns,
  Crosshair,
  GitBranch,
  Link2,
  RefreshCw,
  Search,
  Sparkles,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import "./wikiCenter.css";

export interface GraphNode {
  id: string;
  type: "dataset" | "indicator" | "rule_term" | "rule" | "catalog_item" | "wiki_page" | "audit_scene";
  layer: number;
  label: string;
  ref: string;
  status: string;
  meta: Record<string, unknown>;
}

export interface GraphEdge {
  source: string;
  target: string;
  relation: string;
}

interface ChainHealth {
  dataset_total: number;
  dataset_enabled_count: number;
  indicator_total: number;
  indicator_ready_count: number;
  indicator_ready_pct: string;
  broken_indicator_count: number;
  term_total: number;
  rule_total: number;
  rule_wiki_linked_count: number;
  ungrounded_rule_count?: number;
  drift_issue_count?: number;
  total_issue_node_count?: number;
  wiki_total: number;
  wiki_verified_count: number;
  catalog_governed_total?: number;
  catalog_mapped_count?: number;
  catalog_unmapped_count?: number;
  catalog_by_type?: Record<string, number>;
}

interface GraphPayload {
  mode: "panoramic" | "focused" | "search" | "issues" | "catalog";
  focus_node_id: string | null;
  matched_node_ids?: string[];
  nodes: GraphNode[];
  edges: GraphEdge[];
  layer_counts: Record<string, number>;
  layer_totals?: Record<string, number>;
  truncated_by_layer?: Record<string, number>;
  chain_health: ChainHealth;
}

// Strict left-to-right DAG convergence order (eliminates long cross-column arcs)
const LAYERS: Array<{
  layer: number;
  type: GraphNode["type"];
  title: string;
  shortTitle: string;
  accent: string;
  tintBg: string;
  tintBorder: string;
  textColor: string;
}> = [
  { layer: 0, type: "wiki_page", title: "① 政策Wiki", shortTitle: "① 政策Wiki", accent: "#059669", tintBg: "#d1fae5", tintBorder: "#a7f3d0", textColor: "#047857" },
  { layer: 1, type: "catalog_item", title: "② 标准编码", shortTitle: "② 标准编码", accent: "#d97706", tintBg: "#fef3c7", tintBorder: "#fde68a", textColor: "#b45309" },
  { layer: 2, type: "dataset", title: "③ 数据集/契约", shortTitle: "③ 数据集", accent: "#0284c7", tintBg: "#e0f2fe", tintBorder: "#bae6fd", textColor: "#0369a1" },
  { layer: 3, type: "indicator", title: "④ 客观指标", shortTitle: "④ 客观指标", accent: "#0d9488", tintBg: "#ccfbf1", tintBorder: "#99f6e4", textColor: "#0f766e" },
  { layer: 4, type: "rule_term", title: "⑤ 原子词条", shortTitle: "⑤ 原子词条", accent: "#7c3aed", tintBg: "#ede9fe", tintBorder: "#ddd6fe", textColor: "#6d28d9" },
  { layer: 5, type: "rule", title: "⑥ 质控规则", shortTitle: "⑥ 质控规则", accent: "#2563eb", tintBg: "#dbeafe", tintBorder: "#bfdbfe", textColor: "#1d4ed8" },
  { layer: 6, type: "audit_scene", title: "⑦ 合规审核场景", shortTitle: "⑦ 审核场景", accent: "#e11d48", tintBg: "#ffe4e6", tintBorder: "#fecdd3", textColor: "#be123c" }
];

const LAYER_META_BY_TYPE = Object.fromEntries(LAYERS.map((l) => [l.type, l]));

const CATALOG_TYPE_OPTIONS: Array<{ code: string; label: string; bg: string; color: string }> = [
  { code: "", label: "全部", bg: "#f1f5f9", color: "#334155" },
  { code: "drug", label: "药品", bg: "#dbeafe", color: "#1d4ed8" },
  { code: "material", label: "耗材", bg: "#ede9fe", color: "#6d28d9" },
  { code: "charge", label: "诊疗", bg: "#dcfce7", color: "#15803d" },
  { code: "disease", label: "疾病", bg: "#ffe4e6", color: "#be123c" },
  { code: "operation", label: "手术", bg: "#fef3c7", color: "#b45309" }
];

const CATALOG_TYPE_META = Object.fromEntries(
  CATALOG_TYPE_OPTIONS.filter((o) => o.code).map((o) => [o.code, o])
);

const JUMP_LABEL: Record<string, string> = {
  rule: "前往规则中心编辑",
  wiki_page: "查看政策正文",
  catalog_item: "前往贯标对码",
  dataset: "前往数据集配通",
  audit_scene: "前往合规审核"
};

const ISSUE_BADGE_META: Record<string, { label: string; desc: string; bg: string; color: string; border: string }> = {
  drift: { label: "漂移", desc: "存在未修补的政策/阈值漂移告警", bg: "#fee2e2", color: "#b91c1c", border: "#fca5a5" },
  lint_warn: { label: "体检告警", desc: "存在待补溯源、指标待配或场景延迟等体检提醒", bg: "#fef3c7", color: "#b45309", border: "#fcd34d" },
  dataset_disabled: { label: "已停用", desc: "底层数据源/数据集已被停用", bg: "#fee2e2", color: "#b91c1c", border: "#fca5a5" },
  unconfigured: { label: "待配取数", desc: "指标尚未配置取数契约或数据集映射", bg: "#fef3c7", color: "#b45309", border: "#fcd34d" },
  no_wiki_basis: { label: "无依据", desc: "已生效规则未关联任何政策 Wiki 依据", bg: "#fef3c7", color: "#b45309", border: "#fcd34d" },
  unmapped_his: { label: "未对码", desc: "纳管标准编码尚无已确认的院内对接映射，存在漏审盲区", bg: "#fef3c7", color: "#b45309", border: "#fcd34d" }
};

const STATUS_DISPLAY: Record<string, { label: string; bg: string; color: string }> = {
  verified: { label: "已核验", bg: "#dcfce7", color: "#15803d" },
  configured: { label: "已配通", bg: "#dcfce7", color: "#15803d" },
  enabled: { label: "启用", bg: "#e0f2fe", color: "#0369a1" },
  active: { label: "生效中", bg: "#dcfce7", color: "#15803d" },
  ready: { label: "就绪", bg: "#dcfce7", color: "#15803d" },
  native: { label: "原生直取", bg: "#ccfbf1", color: "#0f766e" },
  unconfigured: { label: "待配取数", bg: "#fef3c7", color: "#b45309" },
  broken: { label: "断链告警", bg: "#fee2e2", color: "#b91c1c" },
  pending_review: { label: "待复核", bg: "#fef3c7", color: "#b45309" },
  draft: { label: "草稿", bg: "#f1f5f9", color: "#475569" }
};

const LAYER_LIMIT_STEPS = [36, 60, 100];

const getDotRadius = (deg: number, maxDeg: number): number => {
  if (deg <= 0) return 4.5;
  const norm = maxDeg > 1 ? Math.log1p(deg) / Math.log1p(maxDeg) : 0.5;
  return Number((6 + norm * 11).toFixed(1)); // 4.5px (0线), 6px..17px (直径 12..34px)
};

const CATALOG_GROUP_ORDER: Array<{ key: string; label: string }> = [
  { key: "drug", label: "药品" },
  { key: "material", label: "耗材" },
  { key: "charge", label: "诊疗" },
  { key: "disease", label: "疾病" },
  { key: "operation", label: "手术" },
  { key: "meta_group", label: "分类·专项组" },
  { key: "other", label: "其他" }
];

const getNodeIssues = (n: GraphNode): string[] => {
  const raw = n.meta?.issues;
  return Array.isArray(raw) ? raw.map((x) => String(x)) : [];
};

const isWarnNode = (n: GraphNode) =>
  n.status === "unconfigured" ||
  n.status === "broken" ||
  n.status === "pending_review" ||
  getNodeIssues(n).length > 0;

const isDangerNode = (n: GraphNode) => {
  const iss = getNodeIssues(n);
  return n.status === "broken" || iss.includes("drift") || iss.includes("dataset_disabled");
};

const metaStr = (n: GraphNode, key: string): string => {
  const v = n.meta?.[key];
  return v === null || v === undefined ? "" : String(v);
};

const metaNum = (n: GraphNode, key: string): number => {
  const v = Number(n.meta?.[key]);
  return Number.isFinite(v) ? v : 0;
};

interface ComputedEdgePath {
  key: string;
  d: string;
  x2: number;
  y2: number;
  active: boolean;
  dimmed: boolean;
  dir: "up" | "down" | "bg";
}

interface ComplianceKnowledgeGraphProps {
  focusPageId?: number;
  embedded?: boolean;
  onOpenWikiPage?: (pageId: number) => void;
  onOpenRule?: (ruleId: number) => void;
  onOpenCatalog?: (keyword: string) => void;
  onOpenDatasets?: () => void;
  onOpenAudit?: () => void;
  onGraphBuilt?: () => void;
  onDraftRule?: () => void;
  onAddLink?: () => void;
  onOpenFullGraph?: () => void;
}

export const ComplianceKnowledgeGraph: React.FC<ComplianceKnowledgeGraphProps> = ({
  focusPageId,
  embedded = false,
  onOpenWikiPage,
  onOpenRule,
  onOpenCatalog,
  onOpenDatasets,
  onOpenAudit,
  onGraphBuilt,
  onDraftRule,
  onAddLink,
  onOpenFullGraph
}) => {
  const [data, setData] = useState<GraphPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [focus, setFocus] = useState<{ type?: string; ref?: string; pageId?: number }>(
    focusPageId ? { pageId: focusPageId } : {}
  );
  const [viewPreset, setViewPreset] = useState<"all" | "issues" | "focused">(
    focusPageId ? "focused" : "all"
  );
  const [displayMode, setDisplayMode] = useState<"dots" | "swimlane" | "topology">(
    embedded ? "topology" : "dots"
  );
  const [layerLimit, setLayerLimit] = useState<number>(embedded ? 12 : 36);
  const [catalogTypeFilter, setCatalogTypeFilter] = useState<string>("");
  const [onlyUnmappedCatalog, setOnlyUnmappedCatalog] = useState<boolean>(false);
  const [colFilters, setColFilters] = useState<Record<string, string>>({});
  const [inspectorUpFilter, setInspectorUpFilter] = useState("");
  const [inspectorDownFilter, setInspectorDownFilter] = useState("");

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [hoverAnchor, setHoverAnchor] = useState<{ node: GraphNode; x: number; y: number } | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [activeKeyword, setActiveKeyword] = useState("");
  const [hiddenTypes, setHiddenTypes] = useState<Record<string, boolean>>({});
  const [constellationZoom, setConstellationZoom] = useState<number>(1);
  const [topoZoom, setTopoZoom] = useState<number>(1);
  const [topoFit, setTopoFit] = useState<boolean>(true);
  const [topoPan, setTopoPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [topoDragging, setTopoDragging] = useState(false);
  const topoViewportRef = useRef<HTMLDivElement | null>(null);
  const topoTransformRef = useRef({ zoom: 1, x: 0, y: 0 });
  const topoDragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const suppressTopoClickUntilRef = useRef(0);
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");
  const debounceRef = useRef<number | null>(null);

  // Refs for dynamic swimlane Bézier overlay measurement
  const stageRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});
  const colBodyRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [edgePaths, setEdgePaths] = useState<ComputedEdgePath[]>([]);
  const [stageSize, setStageSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const rafMeasureRef = useRef<number | null>(null);

  useEffect(() => {
    if (focusPageId) {
      setFocus({ pageId: focusPageId });
      setViewPreset("focused");
      setActiveKeyword("");
    }
  }, [focusPageId]);

  useEffect(() => {
    setInspectorUpFilter("");
    setInspectorDownFilter("");
  }, [selectedId]);

  const loadGraph = useCallback(
    async (
      nextFocus = focus,
      nextLimit = layerLimit,
      nextPreset = viewPreset,
      nextKeyword = activeKeyword,
      nextCatType = catalogTypeFilter,
      nextOnlyUnmapped = onlyUnmappedCatalog
    ) => {
      setLoading(true);
      setErr("");
      try {
        const effMax = Math.min(650, Math.max(47, nextLimit * 6 + 5));
        const qs = new URLSearchParams({
          max_nodes: String(effMax),
          layer_limit: String(nextLimit)
        });
        const kwClean = nextKeyword.trim();
        if (nextFocus.pageId) {
          qs.set("page_id", String(nextFocus.pageId));
        } else if (nextFocus.type && nextFocus.ref) {
          qs.set("focus_type", nextFocus.type);
          qs.set("focus_ref", nextFocus.ref);
        } else if (kwClean) {
          qs.set("keyword", kwClean);
        } else if (nextPreset === "issues") {
          qs.set("only_issues", "true");
        } else {
          if (nextCatType) qs.set("catalog_type", nextCatType);
          if (nextOnlyUnmapped) qs.set("only_unmapped_catalog", "true");
        }
        const res = await apiFetch<GraphPayload>(`/api/v1/wiki/knowledge-graph?${qs.toString()}`);
        setData(res);
        if (res.focus_node_id) {
          setSelectedId(res.focus_node_id);
        } else if (selectedId && !res.nodes.some((n) => n.id === selectedId)) {
          setSelectedId(null);
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "加载全链路血缘图谱失败");
      } finally {
        setLoading(false);
      }
    },
    [focus, layerLimit, viewPreset, activeKeyword, catalogTypeFilter, onlyUnmappedCatalog, selectedId]
  );

  useEffect(() => {
    void loadGraph(focus, layerLimit, viewPreset, activeKeyword, catalogTypeFilter, onlyUnmappedCatalog);
  }, [focus.pageId, focus.type, focus.ref, layerLimit, viewPreset, activeKeyword, catalogTypeFilter, onlyUnmappedCatalog]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearchChange = (val: string) => {
    setSearchInput(val);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      if (val.trim()) setFocus({});
      setActiveKeyword(val.trim());
    }, 350);
  };

  const triggerSearchNow = () => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    if (searchInput.trim()) setFocus({});
    setActiveKeyword(searchInput.trim());
  };

  const clearSearch = () => {
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    setSearchInput("");
    setActiveKeyword("");
  };

  const handleExpandMore = () => {
    const next = LAYER_LIMIT_STEPS.find((s) => s > layerLimit) || 100;
    if (next !== layerLimit) setLayerLimit(next);
  };

  const clearHover = useCallback(() => {
    setHoveredId(null);
    setHoverAnchor(null);
  }, []);

  const handleBuildChain = async () => {
    setBuilding(true);
    setErr("");
    try {
      const res = await apiFetch<{ pages_created: number; pages_updated: number; links_ensured: number }>(
        "/api/v1/wiki/knowledge-graph/build",
        { method: "POST", body: JSON.stringify({ max_rules: 100, max_indicators: 100, max_terms: 100, max_datasets: 100 }) }
      );
      setToast(
        `已同步全链路：新建 Wiki ${res.pages_created} 篇、更新 ${res.pages_updated} 篇、确认图谱关联边 ${res.links_ensured} 条`
      );
      await loadGraph(focus, layerLimit, viewPreset, activeKeyword, catalogTypeFilter, onlyUnmappedCatalog);
      onGraphBuilt?.();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "一键同步图谱与 Wiki 失败");
    } finally {
      setBuilding(false);
    }
  };

  const visibleLayers = useMemo(() => LAYERS.filter((l) => !hiddenTypes[l.type]), [hiddenTypes]);

  const visibleNodes = useMemo(
    () => (data?.nodes || []).filter((n) => !hiddenTypes[n.type]),
    [data, hiddenTypes]
  );

  const visibleNodeSet = useMemo(() => new Set(visibleNodes.map((n) => n.id)), [visibleNodes]);

  const visibleEdges = useMemo(
    () => (data?.edges || []).filter((e) => visibleNodeSet.has(e.source) && visibleNodeSet.has(e.target)),
    [data, visibleNodeSet]
  );

  const matchedSet = useMemo(() => new Set(data?.matched_node_ids || []), [data]);

  const activeHighlightId = hoveredId || selectedId;

  // Visible-graph degree map for "more connections = larger dot" scaling (compatible with old/new backends)
  const { totalDegById, maxDeg } = useMemo(() => {
    const visDeg: Record<string, number> = {};
    for (const e of visibleEdges) {
      visDeg[e.source] = (visDeg[e.source] || 0) + 1;
      visDeg[e.target] = (visDeg[e.target] || 0) + 1;
    }
    const tot: Record<string, number> = {};
    let m = 1;
    for (const n of visibleNodes) {
      const apiDeg = metaNum(n, "upstream_total") + metaNum(n, "downstream_total");
      const d = Math.max(apiDeg, visDeg[n.id] || 0);
      tot[n.id] = d;
      if (d > m) m = d;
    }
    return { totalDegById: tot, maxDeg: m };
  }, [visibleNodes, visibleEdges]);

  // Cycle-safe multi-hop upstream & downstream BFS lineage highlight (distinguishing up/down & 1-hop/2-hop+)
  const { lineageNodeSet, lineageEdgeSet, upEdgeSet, downEdgeSet, directEdgeSet } = useMemo(() => {
    const nSet = new Set<string>();
    const eSet = new Set<number>();
    const uSet = new Set<number>();
    const dSet = new Set<number>();
    const dirSet = new Set<number>();
    if (!activeHighlightId) {
      return { lineageNodeSet: nSet, lineageEdgeSet: eSet, upEdgeSet: uSet, downEdgeSet: dSet, directEdgeSet: dirSet };
    }

    nSet.add(activeHighlightId);
    const outAdj: Record<string, Array<{ next: string; idx: number }>> = {};
    const inAdj: Record<string, Array<{ next: string; idx: number }>> = {};
    visibleEdges.forEach((e, idx) => {
      if (e.source === activeHighlightId || e.target === activeHighlightId) dirSet.add(idx);
      (outAdj[e.source] ||= []).push({ next: e.target, idx });
      (inAdj[e.target] ||= []).push({ next: e.source, idx });
    });

    const upVisited = new Set<string>([activeHighlightId]);
    const upQueue: string[] = [activeHighlightId];
    while (upQueue.length > 0) {
      const cur = upQueue.shift()!;
      for (const item of inAdj[cur] || []) {
        eSet.add(item.idx);
        uSet.add(item.idx);
        nSet.add(item.next);
        if (!upVisited.has(item.next)) {
          upVisited.add(item.next);
          upQueue.push(item.next);
        }
      }
    }

    const downVisited = new Set<string>([activeHighlightId]);
    const downQueue: string[] = [activeHighlightId];
    while (downQueue.length > 0) {
      const cur = downQueue.shift()!;
      for (const item of outAdj[cur] || []) {
        eSet.add(item.idx);
        dSet.add(item.idx);
        nSet.add(item.next);
        if (!downVisited.has(item.next)) {
          downVisited.add(item.next);
          downQueue.push(item.next);
        }
      }
    }

    return { lineageNodeSet: nSet, lineageEdgeSet: eSet, upEdgeSet: uSet, downEdgeSet: dSet, directEdgeSet: dirSet };
  }, [activeHighlightId, visibleEdges]);

  // Group nodes by layer (sorted descending by degree so hub nodes stand out at top)
  const nodesByType = useMemo(() => {
    const map: Record<string, GraphNode[]> = {};
    for (const l of LAYERS) map[l.type] = [];
    for (const n of visibleNodes) {
      const cf = (colFilters[n.type] || "").trim().toLowerCase();
      if (cf) {
        const hay = `${n.label} ${n.ref} ${metaStr(n, "std_code")} ${metaStr(n, "insur_code")} ${metaStr(n, "rule_code")} ${metaStr(n, "category_name")}`.toLowerCase();
        if (!hay.includes(cf)) continue;
      }
      (map[n.type] ||= []).push(n);
    }
    for (const l of LAYERS) {
      map[l.type].sort((a, b) => (totalDegById[b.id] || 0) - (totalDegById[a.id] || 0) || a.label.localeCompare(b.label, "zh-CN"));
    }
    return map;
  }, [visibleNodes, colFilters, totalDegById]);

  // Deterministic v6.0 organic constellation cluster layout (pure SVG, zero jitter)
  const constellationLayout = useMemo(() => {
    const baseW = 1400;
    const cols = Math.max(1, visibleLayers.length);
    const zoneW = baseW / cols;
    const topPad = 20;
    const bottomPad = 30;
    const GOLDEN_ANGLE = 2.399963229728653;

    const pos: Record<string, { x: number; y: number; r: number }> = {};
    const spokeLines: Array<{ x1: number; y1: number; x2: number; y2: number; color: string }> = [];
    const subLabels: Array<{ x: number; y: number; text: string; count: number }> = [];

    // Pre-estimate compact canvas height so 36 nodes/layer fit cleanly without vertical clipping
    let maxNeedH = 540;
    for (const l of visibleLayers) {
      const cnt = (nodesByType[l.type] || []).length;
      maxNeedH = Math.max(maxNeedH, topPad + bottomPad + Math.max(460, cnt * 11.5));
    }
    const baseH = Math.min(780, Math.max(540, maxNeedH));
    const usableH = baseH - topPad - bottomPad;

    visibleLayers.forEach((l, colIdx) => {
      const list = nodesByType[l.type] || [];
      const zx = colIdx * zoneW;
      const cx = zx + zoneW / 2;
      const padX = Math.min(24, zoneW * 0.14);
      const minX = zx + padX;
      const maxX = zx + zoneW - padX;
      const minY = topPad + 16;
      const maxY = baseH - bottomPad - 16;

      if (list.length === 0) return;

      if (l.type === "audit_scene") {
        const step = usableH / (list.length + 1);
        list.forEach((n, idx) => {
          const deg = totalDegById[n.id] || 0;
          pos[n.id] = { x: cx, y: topPad + step * (idx + 1), r: getDotRadius(deg, maxDeg) };
        });
        return;
      }

      if (l.type === "catalog_item") {
        // Group standard catalog items into distinct sub-constellations when 2+ groups exist
        const grouped: Record<string, GraphNode[]> = {};
        for (const n of list) {
          const tType = metaStr(n, "target_type");
          const cType = metaStr(n, "catalog_type");
          const gk = tType === "category" || tType === "group"
            ? "meta_group"
            : CATALOG_TYPE_META[cType]
              ? cType
              : "other";
          (grouped[gk] ||= []).push(n);
        }
        const activeGroups = CATALOG_GROUP_ORDER.filter((g) => (grouped[g.key] || []).length > 0);
        if (activeGroups.length > 1) {
          const totalItems = Math.max(1, list.length);
          let curY = topPad + 6;
          for (const g of activeGroups) {
            const gList = grouped[g.key];
            const bandH = Math.max(76, (usableH - 12) * (gList.length / totalItems));
            const bandTop = curY + 14;
            const bandBot = Math.max(bandTop + 26, curY + bandH - 6);
            const bandCy = (bandTop + bandBot) * 0.5;
            subLabels.push({ x: cx, y: curY + 10, text: `${g.label} · ${gList.length}`, count: gList.length });

            const hub = gList[0];
            const hubR = getDotRadius(totalDegById[hub.id] || 0, maxDeg);
            pos[hub.id] = { x: cx, y: Math.max(bandTop + hubR, Math.min(bandBot - hubR, bandCy)), r: hubR };
            const placedBand: string[] = [hub.id];

            gList.slice(1).forEach((sat, sIdx) => {
              const satR = getDotRadius(totalDegById[sat.id] || 0, maxDeg);
              const theta = (sIdx + 1) * GOLDEN_ANGLE;
              const ringDist = hubR + 12 + Math.sqrt(sIdx + 1) * 11;
              const sx = Math.max(minX + satR, Math.min(maxX - satR, cx + Math.cos(theta) * Math.min(ringDist * 1.15, zoneW * 0.38)));
              const sy = Math.max(bandTop + satR, Math.min(bandBot - satR, pos[hub.id].y + Math.sin(theta) * Math.min(ringDist * 0.85, (bandBot - bandTop) * 0.44)));
              pos[sat.id] = { x: sx, y: sy, r: satR };
              placedBand.push(sat.id);
              spokeLines.push({ x1: pos[hub.id].x, y1: pos[hub.id].y, x2: sx, y2: sy, color: l.accent });
            });

            // 4-pass intra-band repulsion so orbs never pile up
            for (let pass = 0; pass < 4; pass += 1) {
              for (let i = 0; i < placedBand.length; i += 1) {
                const a = pos[placedBand[i]];
                for (let j = i + 1; j < placedBand.length; j += 1) {
                  const b = pos[placedBand[j]];
                  const dx = b.x - a.x;
                  const dy = b.y - a.y;
                  const minDist = a.r + b.r + 4;
                  const d2 = dx * dx + dy * dy;
                  if (d2 < minDist * minDist) {
                    const d = Math.sqrt(d2) || 0.1;
                    const push = (minDist - d) * 0.5;
                    const nx = dx / d;
                    const ny = dy / d;
                    a.x = Math.max(minX + a.r, Math.min(maxX - a.r, a.x - nx * push));
                    a.y = Math.max(bandTop + a.r, Math.min(bandBot - a.r, a.y - ny * push));
                    b.x = Math.max(minX + b.r, Math.min(maxX - b.r, b.x + nx * push));
                    b.y = Math.max(bandTop + b.r, Math.min(bandBot - b.r, b.y + ny * push));
                  }
                }
              }
            }
            curY += bandH;
          }
          return;
        }
        // Single group fallback: fall through to balanced multi-hub layout (no hollow donut!)
      }

      // Organic multi-hub constellation for wiki_page / dataset / indicator / rule_term / rule
      const hubCount = Math.min(3, Math.max(1, Math.ceil(list.length / 14)));
      const hubs = list.slice(0, hubCount);
      const sats = list.slice(hubCount);
      const placedIds: string[] = [];

      hubs.forEach((hb, hIdx) => {
        const hr = getDotRadius(totalDegById[hb.id] || 0, maxDeg);
        const hy = topPad + (usableH / (hubCount + 1)) * (hIdx + 1);
        const hx = hubCount > 1 ? cx + (hIdx % 2 === 0 ? -12 : 12) : cx;
        pos[hb.id] = {
          x: Math.max(minX + hr, Math.min(maxX - hr, hx)),
          y: Math.max(minY + hr, Math.min(maxY - hr, hy)),
          r: hr
        };
        placedIds.push(hb.id);
      });

      sats.forEach((sat, sIdx) => {
        const hub = hubs[sIdx % hubs.length];
        const hp = pos[hub.id];
        const localIdx = Math.floor(sIdx / hubs.length) + 1;
        const sr = getDotRadius(totalDegById[sat.id] || 0, maxDeg);
        const theta = localIdx * GOLDEN_ANGLE + (sIdx % hubs.length) * 0.7;
        const dist = hp.r + 14 + Math.sqrt(localIdx) * 14.5;
        const sx = Math.max(minX + sr, Math.min(maxX - sr, hp.x + Math.cos(theta) * Math.min(dist * 1.1, zoneW * 0.4)));
        const sy = Math.max(minY + sr, Math.min(maxY - sr, hp.y + Math.sin(theta) * dist));
        pos[sat.id] = { x: sx, y: sy, r: sr };
        placedIds.push(sat.id);
        spokeLines.push({ x1: hp.x, y1: hp.y, x2: sx, y2: sy, color: l.accent });
      });

      // Lightweight 4-pass pairwise repulsion within the column to prevent overlap
      for (let pass = 0; pass < 4; pass += 1) {
        for (let i = 0; i < placedIds.length; i += 1) {
          const a = pos[placedIds[i]];
          for (let j = i + 1; j < placedIds.length; j += 1) {
            const b = pos[placedIds[j]];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const minDist = a.r + b.r + 5;
            const d2 = dx * dx + dy * dy;
            if (d2 < minDist * minDist) {
              const d = Math.sqrt(d2) || 0.1;
              const push = (minDist - d) * 0.52;
              const nx = dx / d;
              const ny = dy / d;
              a.x = Math.max(minX + a.r, Math.min(maxX - a.r, a.x - nx * push));
              a.y = Math.max(minY + a.r, Math.min(maxY - a.r, a.y - ny * push));
              b.x = Math.max(minX + b.r, Math.min(maxX - b.r, b.x + nx * push));
              b.y = Math.max(minY + b.r, Math.min(maxY - b.r, b.y + ny * push));
            }
          }
        }
      }
    });

    return { width: baseW, height: baseH, zoneW, pos, spokeLines, subLabels };
  }, [visibleLayers, nodesByType, totalDegById, maxDeg]);

  // Dynamic SVG Bézier overlay measurement ONLY for Swimlane card mode
  const measureEdges = useCallback(() => {
    if (displayMode !== "swimlane") return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const sRect = stageEl.getBoundingClientRect();
    setStageSize({ w: stageEl.scrollWidth || sRect.width, h: stageEl.scrollHeight || sRect.height });

    const scrollLeft = stageEl.scrollLeft || 0;
    const scrollTop = stageEl.scrollTop || 0;

    const bodyBounds: Record<string, { top: number; bottom: number }> = {};
    for (const l of visibleLayers) {
      const bodyEl = colBodyRefs.current[l.type];
      if (bodyEl) {
        const br = bodyEl.getBoundingClientRect();
        bodyBounds[l.type] = { top: br.top - 4, bottom: br.bottom + 4 };
      }
    }

    const nodeTypeMap: Record<string, string> = {};
    for (const n of visibleNodes) nodeTypeMap[n.id] = n.type;

    const computed: ComputedEdgePath[] = [];
    let bgCount = 0;
    const maxBgEdges = 80;

    visibleEdges.forEach((e, idx) => {
      const isActive = activeHighlightId ? lineageEdgeSet.has(idx) : false;
      const isDimmed = Boolean(activeHighlightId && !isActive);
      if (!isActive && bgCount >= maxBgEdges) return;

      const sEl = cardRefs.current[e.source];
      const tEl = cardRefs.current[e.target];
      if (!sEl || !tEl) return;

      const sType = nodeTypeMap[e.source];
      const tType = nodeTypeMap[e.target];
      const sBounds = bodyBounds[sType];
      const tBounds = bodyBounds[tType];
      const sr = sEl.getBoundingClientRect();
      const tr = tEl.getBoundingClientRect();
      const sCyClient = sr.top + sr.height / 2;
      const tCyClient = tr.top + tr.height / 2;

      if (sBounds && (sCyClient < sBounds.top || sCyClient > sBounds.bottom)) return;
      if (tBounds && (tCyClient < tBounds.top || tCyClient > tBounds.bottom)) return;

      const sCx = sr.left + sr.width / 2 - sRect.left + scrollLeft;
      const tCx = tr.left + tr.width / 2 - sRect.left + scrollLeft;
      const sRight = sr.right - sRect.left + scrollLeft;
      const sLeft = sr.left - sRect.left + scrollLeft;
      const tLeft = tr.left - sRect.left + scrollLeft;
      const tRight = tr.right - sRect.left + scrollLeft;
      const y1 = sCyClient - sRect.top + scrollTop;
      const y2 = tCyClient - sRect.top + scrollTop;

      const leftToRight = sCx <= tCx;
      const x1 = leftToRight ? sRight : sLeft;
      const x2 = leftToRight ? tLeft : tRight;
      const dx = Math.max(24, Math.abs(x2 - x1) * 0.5);
      const cx1 = leftToRight ? x1 + dx : x1 - dx;
      const cx2 = leftToRight ? x2 - dx : x2 + dx;

      let dir: "up" | "down" | "bg" = "bg";
      if (isActive) {
        dir = upEdgeSet.has(idx) && !downEdgeSet.has(idx) ? "up" : "down";
      } else {
        bgCount += 1;
      }
      computed.push({
        key: `${e.source}-${e.target}-${e.relation}-${idx}`,
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${cx1.toFixed(1)} ${y1.toFixed(1)}, ${cx2.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        x2,
        y2,
        active: isActive,
        dimmed: isDimmed,
        dir
      });
    });

    computed.sort((a, b) => Number(a.active) - Number(b.active));
    setEdgePaths(computed);
  }, [displayMode, visibleLayers, visibleNodes, visibleEdges, activeHighlightId, lineageEdgeSet, upEdgeSet, downEdgeSet]);

  const scheduleMeasure = useCallback(() => {
    if (rafMeasureRef.current !== null) window.cancelAnimationFrame(rafMeasureRef.current);
    rafMeasureRef.current = window.requestAnimationFrame(() => {
      rafMeasureRef.current = null;
      measureEdges();
    });
  }, [measureEdges]);

  useLayoutEffect(() => {
    scheduleMeasure();
  }, [scheduleMeasure, nodesByType, data]);

  useEffect(() => {
    if (displayMode !== "swimlane") return;
    const stageEl = stageRef.current;
    if (!stageEl) return;
    const ro = new ResizeObserver(() => scheduleMeasure());
    ro.observe(stageEl);
    window.addEventListener("resize", scheduleMeasure);
    window.addEventListener("blur", clearHover);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
      window.removeEventListener("blur", clearHover);
      if (rafMeasureRef.current !== null) window.cancelAnimationFrame(rafMeasureRef.current);
    };
  }, [displayMode, scheduleMeasure, clearHover]);

  // Topology SVG layout (for embedded view or explicit toggle)
  const layout = useMemo(() => {
    const colWidth = 176;
    const nodeW = 148;
    const nodeH = 64;
    const topPad = 58;
    const gapY = 14;
    const byLayer: Record<number, GraphNode[]> = {};
    for (const n of visibleNodes) {
      (byLayer[n.layer] ||= []).push(n);
    }
    let maxRows = 4;
    for (let l = 0; l < 7; l += 1) {
      maxRows = Math.max(maxRows, (byLayer[l] || []).length);
    }
    const width = colWidth * 7 + 20;
    const minH = embedded && maxRows <= 2 ? 320 : embedded ? 420 : 500;
    const height = Math.max(minH, topPad + maxRows * (nodeH + gapY) + 24);

    const pos: Record<string, { x: number; y: number; cx: number; cy: number }> = {};
    for (let l = 0; l < 7; l += 1) {
      const list = byLayer[l] || [];
      const colH = list.length * nodeH + Math.max(0, list.length - 1) * gapY;
      const startY = topPad + Math.max(0, (height - topPad - 20 - colH) / 2);
      const x = 10 + l * colWidth + (colWidth - nodeW) / 2;
      list.forEach((n, idx) => {
        const y = startY + idx * (nodeH + gapY);
        pos[n.id] = { x, y, cx: x + nodeW / 2, cy: y + nodeH / 2 };
      });
    }
    return { width, height, nodeW, nodeH, colWidth, pos };
  }, [visibleNodes, embedded]);

  useEffect(() => {
    topoTransformRef.current = { zoom: topoZoom, x: topoPan.x, y: topoPan.y };
  }, [topoZoom, topoPan]);

  const fitTopoToViewport = useCallback(() => {
    const el = topoViewportRef.current;
    if (!el || layout.width <= 0 || layout.height <= 0) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const rawScale = Math.min((rect.width - 32) / layout.width, (rect.height - 32) / layout.height, 1.35);
    const scale = Math.max(0.25, Math.min(2.5, Number(rawScale.toFixed(3))));
    const x = Math.round((rect.width - layout.width * scale) / 2);
    const y = Math.round((rect.height - layout.height * scale) / 2);
    topoTransformRef.current = { zoom: scale, x, y };
    setTopoZoom(scale);
    setTopoPan({ x, y });
    setTopoFit(true);
  }, [layout.width, layout.height]);

  const resetTopoOneToOne = useCallback(() => {
    const el = topoViewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.round((rect.width - layout.width) / 2);
    const y = Math.round((rect.height - layout.height) / 2);
    topoTransformRef.current = { zoom: 1, x, y };
    setTopoZoom(1);
    setTopoPan({ x, y });
    setTopoFit(false);
  }, [layout.width, layout.height]);

  const zoomTopoAt = useCallback((nextScale: number, anchorX?: number, anchorY?: number) => {
    const el = topoViewportRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cur = topoTransformRef.current;
    const clamped = Math.max(0.25, Math.min(3, Number(nextScale.toFixed(3))));
    const ax = anchorX ?? rect.width / 2;
    const ay = anchorY ?? rect.height / 2;
    const ratio = cur.zoom > 0 ? clamped / cur.zoom : 1;
    const x = Math.round(ax - (ax - cur.x) * ratio);
    const y = Math.round(ay - (ay - cur.y) * ratio);
    topoTransformRef.current = { zoom: clamped, x, y };
    setTopoZoom(clamped);
    setTopoPan({ x, y });
    setTopoFit(false);
  }, []);

  const handleTopoPointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const cur = topoTransformRef.current;
    topoDragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: cur.x,
      origY: cur.y,
      moved: false
    };

    const onMove = (ev: PointerEvent) => {
      const drag = topoDragRef.current;
      if (!drag || !drag.active) return;
      const dx = ev.clientX - drag.startX;
      const dy = ev.clientY - drag.startY;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < 4) return;
        drag.moved = true;
        setTopoDragging(true);
        setTopoFit(false);
      }
      const nextX = Math.round(drag.origX + dx);
      const nextY = Math.round(drag.origY + dy);
      topoTransformRef.current = { zoom: topoTransformRef.current.zoom, x: nextX, y: nextY };
      setTopoPan({ x: nextX, y: nextY });
    };

    const onEnd = () => {
      const drag = topoDragRef.current;
      if (drag?.moved) {
        suppressTopoClickUntilRef.current = performance.now() + 180;
      }
      topoDragRef.current = null;
      setTopoDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onEnd);
      window.removeEventListener("pointercancel", onEnd);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onEnd);
    window.addEventListener("pointercancel", onEnd);
  }, []);

  useEffect(() => {
    if (displayMode !== "topology") return;
    const raf = window.requestAnimationFrame(() => fitTopoToViewport());
    return () => window.cancelAnimationFrame(raf);
  }, [displayMode, layout.width, layout.height, focus.pageId, focus.ref, fitTopoToViewport]);

  useEffect(() => {
    if (displayMode !== "topology") return;
    const el = topoViewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (topoFit) fitTopoToViewport();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [displayMode, topoFit, fitTopoToViewport]);

  useEffect(() => {
    if (displayMode !== "topology") return;
    const el = topoViewportRef.current;
    if (!el) return;
    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomTopoAt(topoTransformRef.current.zoom * factor, e.clientX - rect.left, e.clientY - rect.top);
    };
    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [displayMode, zoomTopoAt, visibleNodes.length]);

  const selectedNode = useMemo(
    () => (data?.nodes || []).find((n) => n.id === selectedId) || null,
    [data, selectedId]
  );

  const nodeById = useMemo(() => {
    const m: Record<string, GraphNode> = {};
    for (const n of data?.nodes || []) m[n.id] = n;
    return m;
  }, [data]);

  const upstream = useMemo(
    () =>
      selectedId
        ? (data?.edges || [])
            .filter((e) => e.target === selectedId)
            .map((e) => ({ edge: e, node: nodeById[e.source] }))
            .filter((x) => x.node)
        : [],
    [data, selectedId, nodeById]
  );
  const downstream = useMemo(
    () =>
      selectedId
        ? (data?.edges || [])
            .filter((e) => e.source === selectedId)
            .map((e) => ({ edge: e, node: nodeById[e.target] }))
            .filter((x) => x.node)
        : [],
    [data, selectedId, nodeById]
  );

  const filteredUpstream = useMemo(() => {
    const q = inspectorUpFilter.trim().toLowerCase();
    if (!q) return upstream;
    return upstream.filter((u) => u.node.label.toLowerCase().includes(q) || u.node.ref.toLowerCase().includes(q));
  }, [upstream, inspectorUpFilter]);

  const filteredDownstream = useMemo(() => {
    const q = inspectorDownFilter.trim().toLowerCase();
    if (!q) return downstream;
    return downstream.filter((d) => d.node.label.toLowerCase().includes(q) || d.node.ref.toLowerCase().includes(q));
  }, [downstream, inspectorDownFilter]);

  const jumpToWorkbench = (n: GraphNode) => {
    if (n.type === "wiki_page" && onOpenWikiPage) onOpenWikiPage(Number(n.ref));
    else if (n.type === "rule" && onOpenRule) onOpenRule(Number(n.ref));
    else if (n.type === "catalog_item" && onOpenCatalog) {
      const kw = metaStr(n, "std_code") || metaStr(n, "insur_code") || n.ref;
      onOpenCatalog(kw);
    } else if (n.type === "dataset" && onOpenDatasets) onOpenDatasets();
    else if (n.type === "audit_scene" && onOpenAudit) onOpenAudit();
  };

  const focusOnNode = (n: GraphNode) => {
    clearSearch();
    setCatalogTypeFilter("");
    setOnlyUnmappedCatalog(false);
    setViewPreset("focused");
    if (n.type === "wiki_page") setFocus({ pageId: Number(n.ref) });
    else setFocus({ type: n.type, ref: n.ref });
  };

  const h = data?.chain_health;
  const totalIssueCount = h?.total_issue_node_count ?? h?.broken_indicator_count ?? 0;
  const ungroundedCount = h?.ungrounded_rule_count ?? 0;
  const driftCount = h?.drift_issue_count ?? 0;
  const catGoverned = h?.catalog_governed_total ?? 0;
  const catMapped = h?.catalog_mapped_count ?? 0;
  const catUnmapped = h?.catalog_unmapped_count ?? 0;
  const catMappedPct = catGoverned > 0 ? Math.round((catMapped / catGoverned) * 100) : null;

  const isIsolatedLone = visibleNodes.length === 1 && visibleEdges.length === 0;

  return (
    <div
      className="wk-lg-root"
      style={embedded ? { flex: 1, minHeight: 0, height: "100%", display: "flex", flexDirection: "column" } : undefined}
    >
      {!embedded && (
        <div className="wk-lg-toolbar">
          <div className="wk-lg-row">
            {/* Left View Presets */}
            <div className="wk-lg-preset-track">
              <button
                type="button"
                className={`wk-lg-preset-btn ${viewPreset === "all" && !activeKeyword && !catalogTypeFilter && !onlyUnmappedCatalog ? "active" : ""}`}
                onClick={() => {
                  clearSearch();
                  setFocus({});
                  setCatalogTypeFilter("");
                  setOnlyUnmappedCatalog(false);
                  setViewPreset("all");
                }}
              >
                全景链路
              </button>
              <button
                type="button"
                className={`wk-lg-preset-btn ${viewPreset === "issues" && !activeKeyword ? "active" : ""}`}
                onClick={() => {
                  clearSearch();
                  setFocus({});
                  setCatalogTypeFilter("");
                  setOnlyUnmappedCatalog(false);
                  setViewPreset("issues");
                }}
              >
                <span className="wk-dot-warn" style={{ background: totalIssueCount > 0 ? "#f59e0b" : "#10b981" }} />
                仅看断链与异常 ({totalIssueCount})
              </button>
              <button
                type="button"
                className={`wk-lg-preset-btn ${viewPreset === "focused" && !activeKeyword ? "active" : ""}`}
                onClick={() => {
                  clearSearch();
                  setViewPreset("focused");
                  if (selectedNode) {
                    if (selectedNode.type === "wiki_page") setFocus({ pageId: Number(selectedNode.ref) });
                    else setFocus({ type: selectedNode.type, ref: selectedNode.ref });
                  }
                }}
              >
                按节点聚焦
              </button>
            </div>

            {/* Center Full-Tenant Server Search */}
            <div className="wk-search-wrap" style={{ flex: 1, minWidth: 200, maxWidth: 380 }}>
              <span className="wk-search-icon"><Search size={14} /></span>
              <input
                className="wk-search-input"
                value={searchInput}
                onChange={(e) => handleSearchChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") triggerSearchNow();
                }}
                placeholder="全库搜政策、药品、标准码/医保码、指标、规则..."
                style={{ paddingTop: 6, paddingBottom: 6 }}
              />
              {searchInput && (
                <button type="button" className="wk-search-clear" onClick={clearSearch}>✕</button>
              )}
            </div>

            {/* Right 3-Way Mode Switcher + Sync CTA */}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <div className="wk-lg-preset-track">
                <button
                  type="button"
                  className={`wk-lg-preset-btn ${displayMode === "dots" ? "active" : ""}`}
                  style={{ padding: "4px 9px", fontSize: 11.5 }}
                  onClick={() => { clearHover(); setDisplayMode("dots"); }}
                  title="高密度点阵：单点表示节点，连线越多点越大，悬浮显示完整详情"
                >
                  <CircleDot size={13} /> 星图点阵
                </button>
                <button
                  type="button"
                  className={`wk-lg-preset-btn ${displayMode === "swimlane" ? "active" : ""}`}
                  style={{ padding: "4px 9px", fontSize: 11.5 }}
                  onClick={() => { clearHover(); setDisplayMode("swimlane"); }}
                  title="7列独立滚动卡片泳道 + 动态连线"
                >
                  <Columns size={13} /> 卡片泳道
                </button>
                <button
                  type="button"
                  className={`wk-lg-preset-btn ${displayMode === "topology" ? "active" : ""}`}
                  style={{ padding: "4px 9px", fontSize: 11.5 }}
                  onClick={() => { clearHover(); setDisplayMode("topology"); }}
                  title="全局 SVG 拓扑大图视图"
                >
                  <GitBranch size={13} /> 拓扑大图
                </button>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void handleBuildChain()}
                disabled={building}
              >
                <Sparkles size={13} /> {building ? "同步中..." : "一键同步图谱与 Wiki"}
              </button>
            </div>
          </div>

          {/* Second Compact Row: Layer Legend (display/total) + KPIs + Refresh */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
              {LAYERS.map((l) => {
                const hidden = Boolean(hiddenTypes[l.type]);
                const shown = data?.layer_counts?.[l.type] ?? 0;
                const total = data?.layer_totals?.[l.type] ?? shown;
                return (
                  <button
                    key={l.type}
                    type="button"
                    className={`wk-lg-legend-pill ${hidden ? "off" : ""}`}
                    style={{
                      background: l.tintBg,
                      borderColor: l.tintBorder,
                      color: l.textColor
                    }}
                    onClick={() => setHiddenTypes((prev) => ({ ...prev, [l.type]: !prev[l.type] }))}
                    title={`点击切换显示/隐藏 ${l.title}（当前展示 ${shown} / 全库 ${total}）`}
                  >
                    <span className="wk-status-dot" style={{ background: hidden ? "#94a3b8" : l.accent }} />
                    <span>{l.shortTitle}</span>
                    <span className="tabular" style={{ opacity: 0.78, fontSize: 10.5 }}>
                      {shown}{total > shown ? `/${total}` : ""}
                    </span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
              <span className="pill pill-blue tabular" style={{ fontSize: 10.5 }}>
                数据集 {h ? `${h.dataset_enabled_count}/${h.dataset_total}` : "--"}
              </span>
              <span className="pill pill-green tabular" style={{ fontSize: 10.5 }}>
                指标配通 {h ? `${Number(h.indicator_ready_pct).toFixed(0)}%` : "--"}
              </span>
              {catGoverned > 0 && (
                <button
                  type="button"
                  className={`pill ${catUnmapped > 0 ? "pill-amber" : "pill-green"} tabular`}
                  style={{ fontSize: 10.5, border: 0, cursor: "pointer" }}
                  onClick={() => {
                    clearSearch();
                    setFocus({});
                    setViewPreset("all");
                    setOnlyUnmappedCatalog((v) => !v);
                  }}
                  title="点击筛选未完成院内对码的纳管标准编码"
                >
                  贯标对码 {catMappedPct}%{catUnmapped > 0 ? ` (未 ${catUnmapped})` : ""}
                </button>
              )}
              {ungroundedCount > 0 && (
                <button
                  type="button"
                  className="pill pill-amber tabular"
                  style={{ fontSize: 10.5, border: 0, cursor: "pointer" }}
                  onClick={() => {
                    clearSearch();
                    setFocus({});
                    setViewPreset("issues");
                  }}
                >
                  无依据规则 {ungroundedCount}
                </button>
              )}
              {driftCount > 0 && (
                <span className="pill pill-red tabular" style={{ fontSize: 10.5 }}>
                  漂移告警 {driftCount}
                </span>
              )}
              <button
                type="button"
                className="btn btn-sm"
                style={{ fontSize: 11.5, padding: "4px 9px" }}
                onClick={() => void loadGraph(focus, layerLimit, viewPreset, activeKeyword, catalogTypeFilter, onlyUnmappedCatalog)}
                disabled={loading}
              >
                <RefreshCw size={12} /> 刷新
              </button>
            </div>
          </div>

          {/* Third Slim Row: Standard Catalog Quick Filter Bar + Active Mode Tag */}
          <div className="wk-lg-cat-filter-row">
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "#92400e", marginRight: 2 }}>目录筛选：</span>
            {CATALOG_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.code || "all"}
                type="button"
                className={`wk-lg-cat-chip ${catalogTypeFilter === opt.code && !onlyUnmappedCatalog ? "active" : ""}`}
                onClick={() => {
                  clearSearch();
                  setFocus({});
                  setViewPreset("all");
                  setCatalogTypeFilter(opt.code);
                }}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              className={`wk-lg-cat-chip ${onlyUnmappedCatalog ? "active-warn" : ""}`}
              onClick={() => {
                clearSearch();
                setFocus({});
                setViewPreset("all");
                setOnlyUnmappedCatalog((v) => !v);
              }}
            >
              仅未对码{catUnmapped > 0 ? ` (${catUnmapped})` : ""}
            </button>

            <div style={{ marginLeft: "auto", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              {data?.mode === "search" && activeKeyword && (
                <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                  全库检索「{activeKeyword}」命中 {matchedSet.size} 项
                </span>
              )}
              {data?.mode === "issues" && (
                <span className="pill pill-amber" style={{ fontSize: 10.5 }}>全库异常排障视图</span>
              )}
              {data?.mode === "catalog" && (
                <span className="pill pill-amber" style={{ fontSize: 10.5 }}>标准目录筛选视图</span>
              )}
              <span style={{ fontSize: 11, color: "#64748b" }} className="tabular">
                每层上限 {layerLimit} 项
              </span>
              {layerLimit < 100 && (
                <button type="button" className="wk-lg-expand-btn" onClick={handleExpandMore}>
                  + 展开更多
                </button>
              )}
            </div>
          </div>

          {(toast || err) && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 9,
                fontSize: 12,
                background: err ? "var(--danger-soft)" : "var(--primary-soft)",
                color: err ? "var(--danger)" : "var(--primary)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center"
              }}
            >
              <span>{err || toast}</span>
              <button type="button" onClick={() => { setErr(""); setToast(""); }} style={{ border: 0, background: "transparent", cursor: "pointer" }}>✕</button>
            </div>
          )}
        </div>
      )}

      {/* Main Split: 100% Full-Bleed Constellation Canvas + On-Demand Right Drawer */}
      <div className={`wk-lg-split ${!(displayMode === "dots" && !embedded) || selectedNode ? "has-inspector" : ""}`}>
        <div
          className={`wk-lg-canvas ${embedded ? "embedded" : ""} ${displayMode === "topology" && !isIsolatedLone ? "topology-mode" : ""}`}
        >
          {visibleNodes.length === 0 ? (
            <div style={{ padding: 60, textAlign: "center", color: "#64748b", fontSize: 13.5, margin: "auto" }}>
              {loading
                ? "正在加载全链路血缘图谱..."
                : activeKeyword
                  ? `全库未检索到与「${activeKeyword}」匹配的节点，请尝试更短的关键词或标准码。`
                  : onlyUnmappedCatalog
                    ? "太棒了！当前筛选下未发现未完成院内对码的纳管标准编码。"
                    : viewPreset === "issues"
                      ? "太棒了！全库未发现断链、待配指标或漂移告警。"
                      : "当前筛选下暂无节点，可点击「一键同步图谱与 Wiki」自动构建。"}
            </div>
          ) : isIsolatedLone ? (
            (() => {
              const lone = visibleNodes[0];
              const lmeta = LAYER_META_BY_TYPE[lone.type] || LAYERS[0];
              const stMeta = STATUS_DISPLAY[lone.status] || { label: lone.status, bg: "#f1f5f9", color: "#475569" };
              return (
                <div style={{ margin: "auto", width: "100%", maxWidth: 620, padding: "28px 18px 16px", display: "flex", flexDirection: "column", gap: 16 }}>
                  <div
                    style={{
                      background: "#ffffff",
                      border: `2px solid ${isWarnNode(lone) ? "#f59e0b" : "#2563eb"}`,
                      borderLeft: `6px solid ${lmeta.accent}`,
                      borderRadius: 14,
                      padding: "16px 20px",
                      boxShadow: "0 8px 24px rgba(37, 99, 235, 0.10)"
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                      <span className="pill" style={{ background: lmeta.tintBg, color: lmeta.textColor, fontSize: 11.5 }}>
                        {lmeta.title}
                      </span>
                      <span className="pill" style={{ background: stMeta.bg, color: stMeta.color, fontSize: 11.5 }}>
                        {stMeta.label}
                      </span>
                      <span style={{ fontSize: 11.5, color: "#94a3b8", fontFamily: "ui-monospace, Consolas, monospace", marginLeft: "auto" }}>
                        {lone.id}
                      </span>
                    </div>
                    <div style={{ fontSize: 16, fontWeight: 700, color: "#0f172a" }}>{lone.label}</div>
                  </div>

                  <div className="wk-lg-isolated-banner" style={{ margin: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#92400e" }}>
                      <AlertTriangle size={15} style={{ color: "#d97706", flexShrink: 0 }} />
                      <span>
                        当前政策尚未绑定<strong>标准编码</strong>、<strong>质控规则</strong>或<strong>客观指标</strong>，暂无可连线的 7 层上下游节点。
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      {onDraftRule && (
                        <button type="button" className="wk-btn-ai-soft" style={{ padding: "5px 12px", fontSize: 12 }} onClick={onDraftRule}>
                          <Sparkles size={13} /> AI 起草质控规则
                        </button>
                      )}
                      {onAddLink && (
                        <button type="button" className="btn btn-sm" onClick={onAddLink}>
                          <Link2 size={13} /> 绑定编码/规则
                        </button>
                      )}
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleBuildChain()} disabled={building}>
                        <Sparkles size={13} /> {building ? "同步中..." : "一键同步全链路"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()
          ) : displayMode === "dots" ? (
            <>
              {/* Fixed 7-Zone Pastel Header Bar (never clipped when scrolling or zooming) */}
              <div
                className="wk-lg-zone-header-bar"
                style={{ gridTemplateColumns: `repeat(${Math.max(1, visibleLayers.length)}, minmax(0, 1fr))` }}
              >
                {visibleLayers.map((l) => {
                  const shown = data?.layer_counts?.[l.type] ?? (nodesByType[l.type] || []).length;
                  const total = data?.layer_totals?.[l.type] ?? shown;
                  return (
                    <div key={l.type} className="wk-lg-zone-header-cell">
                      <button
                        type="button"
                        className="wk-lg-zone-pill"
                        style={{ background: l.tintBg, borderColor: l.tintBorder, color: l.textColor }}
                        onClick={() => setHiddenTypes((prev) => ({ ...prev, [l.type]: !prev[l.type] }))}
                        title={`点击隐藏/显示 ${l.title}（展示 ${shown} / 全库 ${total}）`}
                      >
                        {l.shortTitle} · {total.toLocaleString()}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div
                className="wk-lg-constellation-stage"
                onScroll={clearHover}
                onClick={(ev) => {
                  if (ev.target === ev.currentTarget) setSelectedId(null);
                }}
              >
                <svg
                  viewBox={`0 0 ${constellationLayout.width} ${constellationLayout.height}`}
                  preserveAspectRatio="xMidYMid meet"
                  style={
                    constellationZoom === 1
                      ? { width: "100%", height: "auto", maxHeight: "100%", display: "block", userSelect: "none" }
                      : {
                          width: Math.round(constellationLayout.width * constellationZoom),
                          height: Math.round(constellationLayout.height * constellationZoom),
                          display: "block",
                          flexShrink: 0,
                          userSelect: "none"
                        }
                  }
                  onClick={(ev) => {
                    const tag = (ev.target as Element).tagName.toLowerCase();
                    if (tag === "svg" || tag === "rect" || tag === "line") {
                      if ((ev.target as Element).getAttribute("data-bg") === "1") setSelectedId(null);
                    }
                  }}
                >
                  <defs>
                    <filter id="wkStarGlow" x="-40%" y="-40%" width="180%" height="180%">
                      <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#2563eb" floodOpacity="0.32" />
                    </filter>
                    <filter id="wkLabelShadow" x="-20%" y="-20%" width="140%" height="150%">
                      <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.12" />
                    </filter>
                  </defs>

                  {/* Transparent click-catcher background to close inspector drawer */}
                  <rect
                    data-bg="1"
                    x={0}
                    y={0}
                    width={constellationLayout.width}
                    height={constellationLayout.height}
                    fill="transparent"
                  />

                  {/* Subtle Vertical Zone Guides */}
                  {visibleLayers.map((l, idx) => {
                    if (idx === 0) return null;
                    const zx = idx * constellationLayout.zoneW;
                    return (
                      <line
                        key={l.type}
                        data-bg="1"
                        x1={zx}
                        y1={10}
                        x2={zx}
                        y2={constellationLayout.height - 10}
                        stroke="#e2e8f0"
                        strokeDasharray="4 5"
                      />
                    );
                  })}

                  {/* Idle Soft Intra-Cluster Spoke Lines */}
                  {!activeHighlightId &&
                    constellationLayout.spokeLines.map((sp, i) => (
                      <line
                        key={`sp-${i}`}
                        data-bg="1"
                        x1={sp.x1}
                        y1={sp.y1}
                        x2={sp.x2}
                        y2={sp.y2}
                        stroke={sp.color}
                        strokeWidth="0.9"
                        opacity="0.22"
                      />
                    ))}

                  {/* Cross-Layer Silk Bézier Curves with Hierarchical Edge Bundling for High-Fanout Hubs */}
                  {(() => {
                    const activeCount = activeHighlightId ? lineageEdgeSet.size : 0;
                    const useBundling = activeCount > 14;
                    const nodeLayerById: Record<string, number> = {};
                    for (const nd of visibleNodes) nodeLayerById[nd.id] = nd.layer;

                    // Precompute channel bundle midpoints for 2-hop+ indirect edges
                    const chanSums: Record<string, { sumY: number; cnt: number }> = {};
                    if (useBundling) {
                      visibleEdges.forEach((e, idx) => {
                        if (!lineageEdgeSet.has(idx) || directEdgeSet.has(idx)) return;
                        const sp = constellationLayout.pos[e.source];
                        const tp = constellationLayout.pos[e.target];
                        if (!sp || !tp) return;
                        const ck = `${nodeLayerById[e.source] ?? 0}-${nodeLayerById[e.target] ?? 0}`;
                        const entry = (chanSums[ck] ||= { sumY: 0, cnt: 0 });
                        entry.sumY += (sp.y + tp.y) * 0.5;
                        entry.cnt += 1;
                      });
                    }

                    let bgCnt = 0;
                    const drawn: Array<{
                      key: string;
                      d: string;
                      x2: number;
                      y2: number;
                      active: boolean;
                      isDirect: boolean;
                      color: string;
                      strokeW: number;
                      opacity: number;
                    }> = [];

                    visibleEdges.forEach((e, idx) => {
                      const sp = constellationLayout.pos[e.source];
                      const tp = constellationLayout.pos[e.target];
                      if (!sp || !tp) return;
                      const isActive = activeHighlightId ? lineageEdgeSet.has(idx) : false;
                      if (activeHighlightId && !isActive) return;
                      if (!isActive) {
                        if (bgCnt >= 50) return;
                        bgCnt += 1;
                      }
                      const isDirect = !useBundling || directEdgeSet.has(idx);
                      const leftToRight = sp.x <= tp.x;
                      const dx = Math.max(34, Math.abs(tp.x - sp.x) * 0.48);
                      const cx1 = leftToRight ? sp.x + dx : sp.x - dx;
                      const cx2 = leftToRight ? tp.x - dx : tp.x + dx;

                      let cy1 = sp.y;
                      let cy2 = tp.y;
                      if (useBundling && isActive && !isDirect) {
                        const ck = `${nodeLayerById[e.source] ?? 0}-${nodeLayerById[e.target] ?? 0}`;
                        const ch = chanSums[ck];
                        if (ch && ch.cnt > 1) {
                          const bundleY = ch.sumY / ch.cnt;
                          // Pull control points 65% toward channel spine to eliminate hairball tangles
                          cy1 = sp.y * 0.35 + bundleY * 0.65;
                          cy2 = tp.y * 0.35 + bundleY * 0.65;
                        }
                      }

                      const color = isActive
                        ? upEdgeSet.has(idx) && !downEdgeSet.has(idx)
                          ? "#059669"
                          : "#2563eb"
                        : "#94a3b8";
                      const strokeW = !isActive ? 1 : useBundling ? (isDirect ? 1.35 : 0.9) : 1.8;
                      const opacity = !isActive ? 0.16 : useBundling ? (isDirect ? 0.68 : 0.22) : 0.85;

                      drawn.push({
                        key: `${e.source}-${e.target}-${e.relation}-${idx}`,
                        d: `M ${sp.x.toFixed(1)} ${sp.y.toFixed(1)} C ${cx1.toFixed(1)} ${cy1.toFixed(1)}, ${cx2.toFixed(1)} ${cy2.toFixed(1)}, ${tp.x.toFixed(1)} ${tp.y.toFixed(1)}`,
                        x2: tp.x,
                        y2: tp.y,
                        active: isActive,
                        isDirect,
                        color,
                        strokeW,
                        opacity
                      });
                    });

                    // Paint indirect bundled threads behind direct highlighted arcs
                    drawn.sort((a, b) => Number(a.active) - Number(b.active) || Number(a.isDirect) - Number(b.isDirect));
                    return drawn.map((ed) => (
                      <g key={ed.key} pointerEvents="none" opacity={ed.opacity}>
                        <path d={ed.d} fill="none" stroke={ed.color} strokeWidth={ed.strokeW} />
                        {ed.active && ed.isDirect && <circle cx={ed.x2} cy={ed.y2} r={2.5} fill={ed.color} />}
                      </g>
                    ));
                  })()}

                  {/* Standard Catalog Sub-Group Micro Pill Headers (multi-group only) */}
                  {constellationLayout.subLabels.map((sl, idx) => {
                    const pw = Math.max(48, sl.text.length * 7.2 + 16);
                    return (
                      <g key={`sl-${idx}`} pointerEvents="none" opacity={activeHighlightId ? 0.3 : 0.92}>
                        <rect
                          x={sl.x - pw / 2}
                          y={sl.y - 8}
                          width={pw}
                          height={15}
                          rx={7.5}
                          fill="#fef3c7"
                          stroke="#fde68a"
                          strokeWidth="0.8"
                        />
                        <text
                          x={sl.x}
                          y={sl.y + 3}
                          fill="#92400e"
                          fontSize="9"
                          fontWeight="700"
                          textAnchor="middle"
                          style={{ userSelect: "none" }}
                        >
                          {sl.text}
                        </text>
                      </g>
                    );
                  })}

                  {/* Degree-Scaled Constellation Orbs */}
                  {visibleNodes.map((n) => {
                    const p = constellationLayout.pos[n.id];
                    if (!p) return null;
                    const lmeta = LAYER_META_BY_TYPE[n.type] || LAYERS[0];
                    const isSel = n.id === selectedId;
                    const isMatch = matchedSet.has(n.id);
                    const inLin = activeHighlightId ? lineageNodeSet.has(n.id) : false;
                    const dimmed = Boolean(activeHighlightId && !inLin && !isMatch);
                    const danger = isDangerNode(n);
                    const warn = isWarnNode(n);
                    const deg = totalDegById[n.id] || 0;
                    const orbFill = danger ? "#ef4444" : warn ? "#f59e0b" : lmeta.accent;
                    const isHub = p.r >= 11.5;

                    return (
                      <g
                        key={n.id}
                        style={{ cursor: "pointer" }}
                        opacity={dimmed ? 0.15 : deg === 0 && !isSel ? 0.62 : 1}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          clearHover();
                          setSelectedId(n.id);
                        }}
                        onMouseEnter={(ev) => {
                          const rect = ev.currentTarget.getBoundingClientRect();
                          setHoveredId(n.id);
                          setHoverAnchor({ node: n, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
                        }}
                        onMouseLeave={() => {
                          setHoveredId((prev) => (prev === n.id ? null : prev));
                          setHoverAnchor((prev) => (prev?.node.id === n.id ? null : prev));
                        }}
                      >
                        {(isHub || isSel || inLin) && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={p.r + (isSel ? 7 : 5)}
                            fill={isSel ? "#2563eb" : orbFill}
                            opacity={isSel ? 0.18 : 0.14}
                          />
                        )}
                        {(danger || warn) && !isSel && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={p.r + 3.2}
                            fill="none"
                            stroke={danger ? "#ef4444" : "#f59e0b"}
                            strokeWidth="1.6"
                            opacity="0.72"
                          />
                        )}
                        {isSel && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={p.r + 3.5}
                            fill="none"
                            stroke="#2563eb"
                            strokeWidth="2.2"
                          />
                        )}
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={p.r}
                          fill={orbFill}
                          stroke="#ffffff"
                          strokeWidth={deg === 0 ? 1.2 : 1.8}
                          strokeDasharray={deg === 0 ? "2 2" : undefined}
                          filter={isSel ? "url(#wkStarGlow)" : undefined}
                        />
                        {isHub && (
                          <text
                            x={p.x}
                            y={p.y + 3.5}
                            fill="#ffffff"
                            fontSize={p.r >= 14 ? "10" : "8.8"}
                            fontWeight="800"
                            textAnchor="middle"
                            pointerEvents="none"
                            style={{ userSelect: "none" }}
                          >
                            {deg > 99 ? "99+" : deg}
                          </text>
                        )}
                      </g>
                    );
                  })}

                  {/* Focused Mode: Smart Throttled Inline Pill Labels (flip up/down to avoid colliding orbs) */}
                  {selectedId && (() => {
                    const activeInLayer: Record<number, GraphNode[]> = {};
                    visibleNodes.forEach((n) => {
                      if (lineageNodeSet.has(n.id) && constellationLayout.pos[n.id]) {
                        (activeInLayer[n.layer] ||= []).push(n);
                      }
                    });

                    const elements: React.ReactNode[] = [];
                    Object.entries(activeInLayer).forEach(([lyrStr, list]) => {
                      const lyr = Number(lyrStr);
                      const colIdx = visibleLayers.findIndex((vl) => vl.layer === lyr);
                      const colCx = colIdx >= 0 ? colIdx * constellationLayout.zoneW + constellationLayout.zoneW / 2 : 0;
                      const isDense = list.length > 5;
                      const cap = isDense ? 4 : list.length;

                      if (isDense && colIdx >= 0) {
                        const badgeTxt = `命中 ${list.length} 项 · 右侧查看`;
                        const bw = badgeTxt.length * 8.6 + 18;
                        elements.push(
                          <g key={`cnt-${lyr}`} pointerEvents="none">
                            <rect x={colCx - bw / 2} y={6} width={bw} height={18} rx={9} fill="#eff6ff" stroke="#bfdbfe" strokeWidth="0.9" />
                            <text x={colCx} y={18.5} fill="#1d4ed8" fontSize="9.5" fontWeight="700" textAnchor="middle" style={{ userSelect: "none" }}>
                              {badgeTxt}
                            </text>
                          </g>
                        );
                      }

                      const sorted = [...list].sort(
                        (a, b) => Number(b.id === selectedId) - Number(a.id === selectedId) || (totalDegById[b.id] || 0) - (totalDegById[a.id] || 0)
                      );
                      const usedYs: number[] = [];
                      let shownCount = 0;

                      for (const n of sorted) {
                        if (shownCount >= cap && n.id !== selectedId) break;
                        const p = constellationLayout.pos[n.id];
                        const issues = getNodeIssues(n);
                        const primIss = issues.length > 0 ? ISSUE_BADGE_META[issues[0]] : null;
                        const minGap = primIss ? 54 : 44;

                        // Try below orb first; flip above if colliding with another active orb in same column
                        let lblY = p.y + p.r + 14;
                        const hitsOrbBelow = list.some((other) => {
                          if (other.id === n.id) return false;
                          const op = constellationLayout.pos[other.id];
                          return Math.abs(op.x - p.x) < 42 && Math.abs(op.y - lblY) < op.r + 12;
                        });
                        if (hitsOrbBelow && p.y - p.r - 16 > 24) {
                          lblY = p.y - p.r - 14;
                        }
                        if (n.id !== selectedId && usedYs.some((uy) => Math.abs(uy - lblY) < minGap)) continue;
                        usedYs.push(lblY);
                        shownCount += 1;

                        const shortLbl = n.label.length > 10 ? `${n.label.slice(0, 9)}…` : n.label;
                        const lblW = Math.max(54, shortLbl.length * 11 + 14);
                        const lx = Math.max(lblW / 2 + 4, Math.min(constellationLayout.width - lblW / 2 - 4, p.x));
                        const isSel = n.id === selectedId;
                        elements.push(
                          <g key={`lbl-${n.id}`} pointerEvents="none">
                            <rect
                              x={lx - lblW / 2}
                              y={lblY - 9}
                              width={lblW}
                              height={18}
                              rx={9}
                              fill={isSel ? "#eff6ff" : "#ffffff"}
                              stroke={isSel ? "#2563eb" : "#cbd5e1"}
                              strokeWidth={isSel ? 1.5 : 0.9}
                              filter="url(#wkLabelShadow)"
                            />
                            <text
                              x={lx}
                              y={lblY + 3.5}
                              fill={isSel ? "#1d4ed8" : "#0f172a"}
                              fontSize="10"
                              fontWeight={isSel ? "800" : "700"}
                              textAnchor="middle"
                              style={{ userSelect: "none" }}
                            >
                              {shortLbl}
                            </text>
                            {primIss && (
                              <>
                                <rect
                                  x={lx - 24}
                                  y={lblY + 11}
                                  width={48}
                                  height={14}
                                  rx={7}
                                  fill={primIss.bg}
                                  stroke={primIss.border}
                                  strokeWidth="0.7"
                                />
                                <text
                                  x={lx}
                                  y={lblY + 21}
                                  fill={primIss.color}
                                  fontSize="8.5"
                                  fontWeight="700"
                                  textAnchor="middle"
                                  style={{ userSelect: "none" }}
                                >
                                  {primIss.label}
                                </text>
                              </>
                            )}
                          </g>
                        );
                      }
                    });
                    return elements;
                  })()}
                </svg>
              </div>

              {/* Focused Breadcrumb Pill */}
              {selectedNode && (
                <div className="wk-lg-focus-crumb">
                  <span className="wk-lg-focus-crumb-text">
                    已聚焦：<strong style={{ color: "#0f172a" }}>{selectedNode.label}</strong>（{lineageNodeSet.size} 个关联节点）
                  </span>
                  <button type="button" className="wk-lg-focus-crumb-btn" onClick={() => setSelectedId(null)}>
                    返回全景星图
                  </button>
                </div>
              )}

              {/* Bottom Translucent Legend & Scale Dock */}
              <div className="wk-lg-bottom-dock">
                <div className="wk-lg-dot-legend-group">
                  <span style={{ fontWeight: 700, color: "#334155" }}>连线越多点越大：</span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span className="wk-lg-dot-sample" style={{ width: 9, height: 9, opacity: 0.6 }} /> 少
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span className="wk-lg-dot-sample" style={{ width: 14, height: 14 }} /> 中
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span className="wk-lg-dot-sample" style={{ width: 20, height: 20, background: "#2563eb" }} /> 枢纽
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span className="wk-lg-dot-sample" style={{ width: 10, height: 10, background: "#ef4444" }} /> 漂移/断链
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    <span className="wk-lg-dot-sample" style={{ width: 10, height: 10, background: "#f59e0b" }} /> 未对码/待配
                  </span>
                  <span style={{ color: "#059669", fontWeight: 600 }}>● 上游</span>
                  <span style={{ color: "#2563eb", fontWeight: 600 }}>● 下游</span>
                </div>
                <div className="wk-lg-dot-legend-group">
                  <span className="tabular" style={{ color: "#64748b" }}>
                    当前 {visibleNodes.length} / 全库{" "}
                    {Object.values(data?.layer_totals || data?.layer_counts || {}).reduce((a, b) => a + b, 0).toLocaleString()}
                  </span>
                  {layerLimit < 100 && (
                    <button type="button" className="wk-lg-expand-btn" onClick={handleExpandMore}>
                      + 展开至 {Math.min(605, (LAYER_LIMIT_STEPS.find((s) => s > layerLimit) || 100) * 6 + 5)} 点
                    </button>
                  )}
                  <div className="wk-lg-zoom-pill">
                    <button
                      type="button"
                      className="wk-lg-zoom-btn"
                      onClick={() => setConstellationZoom((z) => Math.max(0.7, Number((z - 0.15).toFixed(2))))}
                      title="缩小"
                    >
                      <ZoomOut size={12} />
                    </button>
                    <span className="tabular" style={{ padding: "0 4px", fontSize: 10.5, fontWeight: 600 }}>
                      {Math.round(constellationZoom * 100)}%
                    </span>
                    <button
                      type="button"
                      className="wk-lg-zoom-btn"
                      onClick={() => setConstellationZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
                      title="放大"
                    >
                      <ZoomIn size={12} />
                    </button>
                  </div>
                </div>
              </div>
            </>
          ) : displayMode === "swimlane" ? (
            <>
              <div
                className="wk-lg-swimlane-viewport"
                onScroll={() => { clearHover(); scheduleMeasure(); }}
              >
                <div
                  ref={stageRef}
                  className="wk-lg-swimlane-stage"
                  style={{
                    gridTemplateColumns: `repeat(${Math.max(1, visibleLayers.length)}, minmax(172px, 1fr))`
                  }}
                  onScroll={() => { clearHover(); scheduleMeasure(); }}
                >
                  {/* Dynamic SVG Bézier Edge Overlay (emerald = upstream, cobalt = downstream) */}
                  <svg
                    className="wk-lg-edge-overlay"
                    width={stageSize.w || undefined}
                    height={stageSize.h || undefined}
                    aria-hidden="true"
                  >
                    {edgePaths.map((ep) => {
                      const strokeColor = ep.active
                        ? ep.dir === "up"
                          ? "#059669"
                          : "#2563eb"
                        : "#94a3b8";
                      return (
                        <g key={ep.key} opacity={ep.dimmed ? 0.1 : ep.active ? 0.92 : 0.42}>
                          <path
                            d={ep.d}
                            fill="none"
                            stroke={strokeColor}
                            strokeWidth={ep.active ? 2.1 : 1.05}
                          />
                          {ep.active && <circle cx={ep.x2} cy={ep.y2} r={3} fill={strokeColor} />}
                        </g>
                      );
                    })}
                  </svg>

                  {visibleLayers.map((l) => {
                    const list = nodesByType[l.type] || [];
                    const shownApi = data?.layer_counts?.[l.type] ?? list.length;
                    const totalApi = data?.layer_totals?.[l.type] ?? shownApi;
                    const trunc = data?.truncated_by_layer?.[l.type] ?? Math.max(0, totalApi - shownApi);

                    return (
                      <div key={l.type} className="wk-lg-col">
                        <div className="wk-lg-col-head">
                          <div className="wk-lg-col-title-row">
                            <span
                              className="wk-lg-col-badge"
                              style={{ background: l.tintBg, borderColor: l.tintBorder, color: l.textColor }}
                            >
                              {l.shortTitle}
                            </span>
                            <span className="wk-lg-col-count tabular">
                              {list.length}{totalApi > shownApi ? `/${totalApi}` : ""}
                            </span>
                          </div>
                          <input
                            className="wk-lg-col-filter"
                            value={colFilters[l.type] || ""}
                            onChange={(e) => setColFilters((prev) => ({ ...prev, [l.type]: e.target.value }))}
                            placeholder={`筛选 ${l.shortTitle.replace(/^[①②③④⑤⑥⑦]\s*/, "")}...`}
                          />
                        </div>
                        <div
                          className="wk-lg-col-body"
                          ref={(el) => { colBodyRefs.current[l.type] = el; }}
                          onScroll={() => { clearHover(); scheduleMeasure(); }}
                        >
                            {list.length === 0 ? (
                              <div style={{ padding: "18px 8px", textAlign: "center", fontSize: 11, color: "#94a3b8" }}>
                                本列暂无匹配节点
                              </div>
                            ) : (
                              list.map((n) => {
                                const isSel = n.id === selectedId;
                                const isMatch = matchedSet.has(n.id);
                                const inLin = activeHighlightId ? lineageNodeSet.has(n.id) : false;
                                const dimmed = Boolean(activeHighlightId && !inLin && !isMatch);
                                const issues = getNodeIssues(n);
                                const danger = isDangerNode(n);
                                const warn = isWarnNode(n);
                                const stMeta = STATUS_DISPLAY[n.status] || { label: n.status, bg: "#f1f5f9", color: "#475569" };
                                const catType = metaStr(n, "catalog_type");
                                const ctMeta = CATALOG_TYPE_META[catType];
                                const targetType = metaStr(n, "target_type");
                                const hisMappedCnt = metaNum(n, "his_mapped_count");
                                const upTotal = metaNum(n, "upstream_total");
                                const downTotal = metaNum(n, "downstream_total");
                                const displayRef = n.type === "catalog_item"
                                  ? (metaStr(n, "insur_code") || metaStr(n, "std_code") || n.ref)
                                  : n.ref;

                                return (
                                  <button
                                    key={n.id}
                                    type="button"
                                    ref={(el) => { cardRefs.current[n.id] = el; }}
                                    className={`wk-lg-card ${danger ? "danger" : warn ? "warn" : ""} ${isSel ? "selected" : ""} ${isMatch ? "matched" : ""} ${inLin && !isSel ? "in-lineage" : ""} ${dimmed ? "dimmed" : ""}`}
                                    style={{ borderLeftColor: danger ? "#ef4444" : warn ? "#f59e0b" : l.accent }}
                                    onClick={() => setSelectedId(n.id)}
                                    onMouseEnter={() => setHoveredId(n.id)}
                                    onMouseLeave={() => setHoveredId((prev) => (prev === n.id ? null : prev))}
                                    title={`${n.label}\n${n.id} · ${stMeta.label}${issues.length ? `\n异常: ${issues.join(", ")}` : ""}`}
                                  >
                                    <div className="wk-lg-card-title">{n.label}</div>
                                    <div className="wk-lg-card-meta-row">
                                      {n.type === "catalog_item" && ctMeta && (
                                        <span className="wk-lg-mini-tag" style={{ background: ctMeta.bg, color: ctMeta.color }}>
                                          {ctMeta.label}
                                        </span>
                                      )}
                                      {n.type === "catalog_item" && targetType === "category" && (
                                        <span className="wk-lg-mini-tag" style={{ background: "#e0f2fe", color: "#0369a1" }}>分类</span>
                                      )}
                                      {n.type === "catalog_item" && targetType === "group" && (
                                        <span className="wk-lg-mini-tag" style={{ background: "#ede9fe", color: "#6d28d9" }}>专项组</span>
                                      )}
                                      {issues.length > 0 ? (
                                        issues.slice(0, 2).map((code) => {
                                          const im = ISSUE_BADGE_META[code];
                                          if (!im) return null;
                                          return (
                                            <span key={code} className="wk-lg-mini-tag" style={{ background: im.bg, color: im.color }}>
                                              {im.label}
                                            </span>
                                          );
                                        })
                                      ) : (
                                        <span className="wk-lg-mini-tag" style={{ background: stMeta.bg, color: stMeta.color }}>
                                          {n.type === "catalog_item" && hisMappedCnt > 0 ? `已对码 ${hisMappedCnt}` : stMeta.label}
                                        </span>
                                      )}
                                    </div>
                                    <div className="wk-lg-card-foot">
                                      <span className="wk-lg-card-ref">{displayRef}</span>
                                      <span className="wk-lg-card-deg tabular" title={`全库上游 ${upTotal} · 下游 ${downTotal}`}>
                                        ←{upTotal} · {downTotal}→
                                      </span>
                                    </div>
                                  </button>
                                );
                              })
                            )}
                          </div>

                        {trunc > 0 && (
                          <div className="wk-lg-col-foot">
                            <span className="tabular">还有 {trunc} 项</span>
                            {layerLimit < 100 ? (
                              <button type="button" className="wk-lg-expand-btn" onClick={handleExpandMore}>
                                展开更多
                              </button>
                            ) : (
                              <span style={{ color: "#94a3b8" }}>请用搜索定位</span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <div
                ref={topoViewportRef}
                onPointerDown={handleTopoPointerDown}
                onDoubleClick={(e) => {
                  const tag = (e.target as Element).tagName.toLowerCase();
                  if (tag === "div" || tag === "svg") fitTopoToViewport();
                }}
                style={{
                  flex: 1,
                  minHeight: 0,
                  width: "100%",
                  height: "100%",
                  overflow: "hidden",
                  position: "relative",
                  cursor: topoDragging ? "grabbing" : "grab",
                  touchAction: "none",
                  userSelect: "none"
                }}
              >
                <svg
                  width={layout.width}
                  height={layout.height}
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    transform: `translate3d(${topoPan.x}px, ${topoPan.y}px, 0) scale(${topoZoom})`,
                    transformOrigin: "0 0",
                    display: "block",
                    overflow: "visible",
                    willChange: "transform"
                  }}
                >
                  <defs>
                    <filter id="wkLightCardShadow" x="-12%" y="-15%" width="124%" height="140%">
                      <feDropShadow dx="0" dy="2" stdDeviation="2.5" floodColor="#0f172a" floodOpacity="0.06" />
                    </filter>
                    <filter id="wkLightSelectedRing" x="-15%" y="-18%" width="130%" height="145%">
                      <feDropShadow dx="0" dy="0" stdDeviation="4" floodColor="#2563eb" floodOpacity="0.32" />
                    </filter>
                  </defs>

                  {LAYERS.map((l) => {
                    const lx = 10 + l.layer * layout.colWidth;
                    const headerW = 132;
                    const headerX = lx + (layout.colWidth - headerW) / 2;
                    return (
                      <g key={l.type}>
                        {l.layer > 0 && (
                          <line x1={lx} y1={16} x2={lx} y2={layout.height - 16} stroke="#e2e8f0" strokeDasharray="4 4" />
                        )}
                        <rect x={headerX} y={16} width={headerW} height={26} rx={13} fill={l.tintBg} stroke={l.tintBorder} strokeWidth="1" />
                        <text x={lx + layout.colWidth / 2} y={33} fill={l.textColor} fontSize="11.5" fontWeight="700" textAnchor="middle">
                          {l.title}
                        </text>
                      </g>
                    );
                  })}

                  {visibleEdges.map((e, idx) => {
                    const sp = layout.pos[e.source];
                    const tp = layout.pos[e.target];
                    if (!sp || !tp) return null;
                    const active = activeHighlightId ? lineageEdgeSet.has(idx) : false;
                    const dimmed = activeHighlightId && !active;
                    const x1 = sp.cx >= tp.cx ? sp.x : sp.x + layout.nodeW;
                    const x2 = sp.cx >= tp.cx ? tp.x + layout.nodeW : tp.x;
                    const mx = (x1 + x2) / 2;
                    const d = `M ${x1} ${sp.cy} C ${mx} ${sp.cy}, ${mx} ${tp.cy}, ${x2} ${tp.cy}`;
                    return (
                      <g key={`${e.source}-${e.target}-${e.relation}-${idx}`} opacity={dimmed ? 0.16 : 1}>
                        <path d={d} fill="none" stroke={active ? "#2563eb" : "#cbd5e1"} strokeWidth={active ? 2.4 : 1.2} />
                        {active && <circle cx={x2} cy={tp.cy} r={3.2} fill="#2563eb" />}
                      </g>
                    );
                  })}

                  {visibleNodes.map((n) => {
                    const p = layout.pos[n.id];
                    if (!p) return null;
                    const lmeta = LAYER_META_BY_TYPE[n.type] || LAYERS[0];
                    const isSelected = n.id === selectedId;
                    const isMatched = matchedSet.has(n.id);
                    const inLineage = activeHighlightId ? lineageNodeSet.has(n.id) : false;
                    const issues = getNodeIssues(n);
                    const primaryIssue = issues.length > 0 ? ISSUE_BADGE_META[issues[0]] : null;
                    const warn = isWarnNode(n);
                    const danger = isDangerNode(n);
                    const dimmed = activeHighlightId && !inLineage && !isMatched;
                    const stMeta = STATUS_DISPLAY[n.status] || { label: n.status, bg: "#f1f5f9", color: "#475569" };
                    const cardFill = danger ? "#fef2f2" : warn ? "#fffbeb" : "#ffffff";
                    const cardStroke = isSelected || isMatched ? "#2563eb" : danger ? "#ef4444" : warn ? "#f59e0b" : inLineage ? "#93c5fd" : "#e2e8f0";
                    const badgeBg = primaryIssue ? primaryIssue.bg : stMeta.bg;
                    const badgeColor = primaryIssue ? primaryIssue.color : stMeta.color;
                    const badgeLabel = primaryIssue ? primaryIssue.label : stMeta.label.slice(0, 4);

                    return (
                      <g
                        key={n.id}
                        style={{ cursor: topoDragging ? "grabbing" : "pointer" }}
                        opacity={dimmed ? 0.28 : 1}
                        onClick={() => {
                          if (performance.now() < suppressTopoClickUntilRef.current) return;
                          setSelectedId(n.id);
                        }}
                      >
                        <title>{`${n.label}\n${n.id} · ${stMeta.label}${issues.length ? `\n异常: ${issues.join(", ")}` : ""}`}</title>
                        <rect
                          x={p.x}
                          y={p.y}
                          width={layout.nodeW}
                          height={layout.nodeH}
                          rx={10}
                          fill={cardFill}
                          stroke={cardStroke}
                          strokeWidth={isSelected || isMatched ? 2.2 : warn || inLineage ? 1.5 : 1}
                          filter={isSelected ? "url(#wkLightSelectedRing)" : "url(#wkLightCardShadow)"}
                        />
                        <rect x={p.x} y={p.y + 4} width={4.5} height={layout.nodeH - 8} rx={2.5} fill={danger ? "#ef4444" : warn ? "#f59e0b" : lmeta.accent} />
                        <text x={p.x + 12} y={p.y + 23} fill="#0f172a" fontSize="11.5" fontWeight="700">
                          {n.label.length > 9 ? `${n.label.slice(0, 8)}…` : n.label}
                        </text>
                        <rect x={p.x + 12} y={p.y + 36} width={56} height={17} rx={8.5} fill={badgeBg} />
                        <text x={p.x + 40} y={p.y + 48} fill={badgeColor} fontSize="9" fontWeight="700" textAnchor="middle">
                          {badgeLabel}
                        </text>
                        <text x={p.x + layout.nodeW - 8} y={p.y + 48} fill="#94a3b8" fontSize="8.5" textAnchor="end">
                          {n.ref.length > 7 ? `${n.ref.slice(0, 6)}…` : n.ref}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
              <div className="wk-lg-float-controls">
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ border: 0, padding: "3px 7px", fontSize: 11.5 }}
                  onClick={() => zoomTopoAt(topoTransformRef.current.zoom / 1.18)}
                  title="缩小"
                >
                  <ZoomOut size={13} />
                </button>
                <span className="tabular" style={{ fontSize: 11.5, color: "#475569", padding: "0 4px", minWidth: 40, textAlign: "center" }}>
                  {Math.round(topoZoom * 100)}%
                </span>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ border: 0, padding: "3px 7px", fontSize: 11.5 }}
                  onClick={() => zoomTopoAt(topoTransformRef.current.zoom * 1.18)}
                  title="放大"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ border: 0, borderLeft: "1px solid #e2e8f0", borderRadius: 0, padding: "3px 8px", fontSize: 11.5 }}
                  onClick={resetTopoOneToOne}
                >
                  1:1 原尺寸
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    border: 0,
                    borderLeft: "1px solid #e2e8f0",
                    borderRadius: 0,
                    padding: "3px 8px",
                    fontSize: 11.5,
                    color: topoFit ? "#059669" : undefined,
                    fontWeight: topoFit ? 700 : undefined
                  }}
                  onClick={fitTopoToViewport}
                >
                  7列适配
                </button>
                <span
                  style={{
                    borderLeft: "1px solid #e2e8f0",
                    padding: "3px 9px",
                    fontSize: 11,
                    color: "#94a3b8",
                    whiteSpace: "nowrap"
                  }}
                >
                  滚轮缩放 · 拖拽平移
                </span>
              </div>
            </>
          )}
        </div>

        {/* Sticky Scrollable Right Inspector (On-Demand Drawer in Constellation Mode) */}
        {(!(displayMode === "dots" && !embedded) || selectedNode) && (
        <div className="wk-lg-inspector" style={embedded ? { minHeight: 0, maxHeight: "100%", height: "100%", position: "static", overflowY: "auto" } : undefined}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #eef2f6", paddingBottom: 10 }}>
            <strong style={{ fontSize: 15, color: "#0f172a" }}>节点详情与快捷处理</strong>
            {selectedId && (
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: 12, color: "#64748b" }}
              >
                取消选中
              </button>
            )}
          </div>

          {selectedNode ? (
            (() => {
              const lmeta = LAYER_META_BY_TYPE[selectedNode.type] || LAYERS[0];
              const stMeta = STATUS_DISPLAY[selectedNode.status] || { label: selectedNode.status, bg: "#f1f5f9", color: "#475569" };
              const issues = getNodeIssues(selectedNode);
              const isDraftOrPending =
                selectedNode.status === "draft" ||
                selectedNode.status === "pending_review" ||
                selectedNode.status === "archived";
              const upTotal = metaNum(selectedNode, "upstream_total") || upstream.length;
              const downTotal = metaNum(selectedNode, "downstream_total") || downstream.length;
              const isIsolated = upTotal === 0 && downTotal === 0;
              const hasHiddenNeighbors = upTotal > upstream.length || downTotal > downstream.length;
              const isCurrentEmbeddedPolicy =
                embedded &&
                selectedNode.type === "wiki_page" &&
                focusPageId !== undefined &&
                Number(selectedNode.ref) === focusPageId;

              let healthBg = "#ecfdf5";
              let healthBorder = "#a7f3d0";
              let healthColor = "#065f46";
              let healthText = "当前节点链路健康 · 可用于合规审核";
              let healthWarn = false;

              if (issues.includes("dataset_disabled") || issues.includes("unconfigured") || selectedNode.status === "broken" || selectedNode.status === "unconfigured") {
                healthBg = "#fef2f2";
                healthBorder = "#fecaca";
                healthColor = "#991b1b";
                healthText = "取数链路未通 · 请先配置数据集或取数契约";
                healthWarn = true;
              } else if (issues.includes("drift")) {
                healthBg = "#fef2f2";
                healthBorder = "#fecaca";
                healthColor = "#991b1b";
                healthText = "存在未修补的政策/阈值漂移告警";
                healthWarn = true;
              } else if (issues.includes("lint_warn")) {
                healthBg = "#fffbeb";
                healthBorder = "#fde68a";
                healthColor = "#92400e";
                healthText = "存在待补溯源、指标待配或场景延迟等体检提醒";
                healthWarn = true;
              } else if (issues.includes("unmapped_his")) {
                healthBg = "#fffbeb";
                healthBorder = "#fde68a";
                healthColor = "#92400e";
                healthText = "标准编码未对码 · 存在漏审盲区，请前往贯标对码";
                healthWarn = true;
              } else if (issues.includes("no_wiki_basis")) {
                healthBg = "#fffbeb";
                healthBorder = "#fde68a";
                healthColor = "#92400e";
                healthText = "无政策依据（裸奔规则）· 建议绑定政策 Wiki";
                healthWarn = true;
              } else if (isDraftOrPending) {
                healthBg = "#fffbeb";
                healthBorder = "#fde68a";
                healthColor = "#92400e";
                healthText = "草稿/待复核态 · 暂未接入线上合规审核（需人工审核发布）";
                healthWarn = true;
              } else if (isIsolated) {
                healthBg = "#fffbeb";
                healthBorder = "#fde68a";
                healthColor = "#92400e";
                healthText = "孤立节点 · 尚未建立上下游血缘";
                healthWarn = true;
              }

              const catType = metaStr(selectedNode, "catalog_type");
              const ctMeta = CATALOG_TYPE_META[catType];
              const stdCode = metaStr(selectedNode, "std_code");
              const insurCode = metaStr(selectedNode, "insur_code");
              const catName = metaStr(selectedNode, "category_name");
              const spec = metaStr(selectedNode, "spec");
              const refPrice = metaStr(selectedNode, "ref_price");
              const limitScope = metaStr(selectedNode, "limit_scope_text");
              const hisMappedCnt = metaNum(selectedNode, "his_mapped_count");
              const excludeMatCnt = metaNum(selectedNode, "exclude_material_count");
              const targetType = metaStr(selectedNode, "target_type");
              const grpType = metaStr(selectedNode, "group_type");
              const grpCnt = metaNum(selectedNode, "group_member_count");

              return (
                <>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
                      <span className="pill" style={{ background: lmeta.tintBg, color: lmeta.textColor, fontSize: 11 }}>
                        {lmeta.title}
                      </span>
                      {selectedNode.type === "catalog_item" && ctMeta && (
                        <span className="pill" style={{ background: ctMeta.bg, color: ctMeta.color, fontSize: 11 }}>
                          {ctMeta.label}
                        </span>
                      )}
                      <span className="pill" style={{ background: stMeta.bg, color: stMeta.color, fontSize: 11 }}>
                        {stMeta.label}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 15.5, color: "#0f172a", lineHeight: 1.4 }}>
                      {selectedNode.label}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, fontFamily: "ui-monospace, Consolas, monospace", wordBreak: "break-all" }}>
                      {selectedNode.id}
                    </div>
                  </div>

                  {/* Rich Standard Catalog Metadata Box */}
                  {selectedNode.type === "catalog_item" && (
                    <div className="wk-lg-cat-meta-box">
                      <div style={{ fontWeight: 700, color: "#92400e", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <span>标准编码与院内对码</span>
                        <span className={`pill ${hisMappedCnt > 0 ? "pill-green" : "pill-amber"}`} style={{ fontSize: 10, padding: "1px 7px" }}>
                          {targetType === "category"
                            ? "分类规则绑定"
                            : targetType === "group"
                              ? `专项组 (${grpCnt})`
                              : hisMappedCnt > 0
                                ? `已对码 ${hisMappedCnt} 项`
                                : "未对码"}
                        </span>
                      </div>
                      {stdCode && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">系统编码</span>
                          <span className="wk-lg-cat-v" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{stdCode}</span>
                        </div>
                      )}
                      {insurCode && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">医保编码</span>
                          <span className="wk-lg-cat-v" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{insurCode}</span>
                        </div>
                      )}
                      {catName && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">所属分类</span>
                          <span className="wk-lg-cat-v">{catName}</span>
                        </div>
                      )}
                      {grpType && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">专项组型</span>
                          <span className="wk-lg-cat-v">{grpType}（{grpCnt} 成员）</span>
                        </div>
                      )}
                      {(spec || refPrice) && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">规格/参考价</span>
                          <span className="wk-lg-cat-v tabular">
                            {spec || "—"} {refPrice ? `· ¥${refPrice}` : ""}
                          </span>
                        </div>
                      )}
                      {excludeMatCnt > 0 && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">除外耗材</span>
                          <span className="wk-lg-cat-v">绑定 {excludeMatCnt} 种除外耗材</span>
                        </div>
                      )}
                      {limitScope && (
                        <div className="wk-lg-cat-kv">
                          <span className="wk-lg-cat-k">限用说明</span>
                          <span className="wk-lg-cat-v" style={{ lineHeight: 1.45, color: "#475569" }}>{limitScope}</span>
                        </div>
                      )}
                    </div>
                  )}

                  {issues.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {issues.map((code) => {
                        const im = ISSUE_BADGE_META[code];
                        if (!im) return null;
                        return (
                          <div
                            key={code}
                            style={{
                              padding: "6px 10px",
                              borderRadius: 8,
                              background: im.bg,
                              border: `1px solid ${im.border}`,
                              color: im.color,
                              fontSize: 11.5,
                              fontWeight: 600
                            }}
                          >
                            {im.label}：{im.desc}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                    {isCurrentEmbeddedPolicy ? (
                      <>
                        {onDraftRule && (
                          <button
                            type="button"
                            className="wk-btn-ai-soft"
                            style={{ width: "100%", justifyContent: "center", padding: "9px 12px" }}
                            onClick={onDraftRule}
                          >
                            <Sparkles size={14} /> AI 起草质控规则
                          </button>
                        )}
                        {onOpenFullGraph && (
                          <button
                            type="button"
                            className="btn"
                            style={{ width: "100%", padding: "7px 12px", fontSize: 12.5 }}
                            onClick={onOpenFullGraph}
                          >
                            在全局 7 层图谱中打开 <ArrowUpRight size={13} />
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        {["wiki_page", "rule", "catalog_item", "dataset", "audit_scene"].includes(selectedNode.type) && (
                          <button
                            type="button"
                            className="btn btn-primary"
                            style={{ width: "100%", padding: "9px 12px" }}
                            onClick={() => jumpToWorkbench(selectedNode)}
                          >
                            {JUMP_LABEL[selectedNode.type] || "前往工作台"} <ArrowUpRight size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn"
                          style={{ width: "100%", padding: "7px 12px", fontSize: 12.5 }}
                          onClick={() => focusOnNode(selectedNode)}
                        >
                          <Crosshair size={13} /> 以此节点聚焦全链路
                        </button>
                      </>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 6, display: "flex", justifyContent: "space-between" }}>
                      <span>上游依赖</span>
                      <span className="tabular" style={{ color: "#64748b", fontWeight: 500, fontSize: 11.5 }}>
                        当前 {upstream.length}{upTotal > upstream.length ? ` / 全库 ${upTotal}` : ""}
                      </span>
                    </div>
                    {upstream.length > 6 && (
                      <input
                        className="wk-lg-col-filter"
                        style={{ marginBottom: 6 }}
                        value={inspectorUpFilter}
                        onChange={(e) => setInspectorUpFilter(e.target.value)}
                        placeholder="过滤上游节点..."
                      />
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 145, overflowY: "auto" }}>
                      {filteredUpstream.map((u, i) => {
                        const um = LAYER_META_BY_TYPE[u.node.type] || LAYERS[0];
                        return (
                          <div key={i} className="wk-lg-edge-item" onClick={() => setSelectedId(u.node.id)}>
                            <span className="wk-status-dot" style={{ background: um.accent }} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {u.node.label}
                            </span>
                          </div>
                        );
                      })}
                      {filteredUpstream.length === 0 && <div style={{ fontSize: 12, color: "#94a3b8" }}>无匹配上游节点</div>}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#334155", marginBottom: 6, display: "flex", justifyContent: "space-between" }}>
                      <span>下游影响</span>
                      <span className="tabular" style={{ color: "#64748b", fontWeight: 500, fontSize: 11.5 }}>
                        当前 {downstream.length}{downTotal > downstream.length ? ` / 全库 ${downTotal}` : ""}
                      </span>
                    </div>
                    {downstream.length > 6 && (
                      <input
                        className="wk-lg-col-filter"
                        style={{ marginBottom: 6 }}
                        value={inspectorDownFilter}
                        onChange={(e) => setInspectorDownFilter(e.target.value)}
                        placeholder="过滤下游节点..."
                      />
                    )}
                    <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 145, overflowY: "auto" }}>
                      {filteredDownstream.map((d, i) => {
                        const dm = LAYER_META_BY_TYPE[d.node.type] || LAYERS[0];
                        return (
                          <div key={i} className="wk-lg-edge-item" onClick={() => setSelectedId(d.node.id)}>
                            <span className="wk-status-dot" style={{ background: dm.accent }} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {d.node.label}
                            </span>
                          </div>
                        );
                      })}
                      {filteredDownstream.length === 0 && <div style={{ fontSize: 12, color: "#94a3b8" }}>无匹配下游节点</div>}
                    </div>
                  </div>

                  {hasHiddenNeighbors && !isCurrentEmbeddedPolicy && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ width: "100%", color: "#2563eb", borderColor: "#93c5fd", background: "#eff6ff" }}
                      onClick={() => focusOnNode(selectedNode)}
                    >
                      展开全部关联节点（聚焦此节点）
                    </button>
                  )}

                  <div
                    className="wk-lg-health-box"
                    style={{ background: healthBg, border: `1px solid ${healthBorder}`, color: healthColor }}
                  >
                    <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 5 }}>
                      {healthWarn ? <AlertTriangle size={13} /> : <CheckCircle2 size={13} />}
                      <span>{healthText}</span>
                    </div>
                  </div>
                </>
              );
            })()
          ) : (
            <div style={{ fontSize: 12.5, color: "#64748b", lineHeight: 1.7 }}>
              从左到右严格遵循 <strong>政策Wiki → 标准编码 → 数据集 → 指标 → 词条 → 质控规则 → 审核场景</strong> 汇流。海量数据下每列可独立纵向滚动并支持本列快筛，悬停或点击卡片即可动态点亮跨层贝塞尔连线。
            </div>
          )}
        </div>
        )}
      </div>
      {/* Boundary-Aware Floating Hover Detail Card for Dot Constellation Mode */}
      {displayMode === "dots" && hoverAnchor && (() => {
        const hn = hoverAnchor.node;
        const lmeta = LAYER_META_BY_TYPE[hn.type] || LAYERS[0];
        const stMeta = STATUS_DISPLAY[hn.status] || { label: hn.status, bg: "#f1f5f9", color: "#475569" };
        const issues = getNodeIssues(hn);
        const catType = metaStr(hn, "catalog_type");
        const ctMeta = CATALOG_TYPE_META[catType];
        const stdCode = metaStr(hn, "std_code");
        const insurCode = metaStr(hn, "insur_code");
        const catName = metaStr(hn, "category_name");
        const spec = metaStr(hn, "spec");
        const refPrice = metaStr(hn, "ref_price");
        const limitScope = metaStr(hn, "limit_scope_text");
        const hisMappedCnt = metaNum(hn, "his_mapped_count");
        const upTot = metaNum(hn, "upstream_total");
        const downTot = metaNum(hn, "downstream_total");
        const totDeg = totalDegById[hn.id] || upTot + downTot;

        const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
        const vh = typeof window !== "undefined" ? window.innerHeight : 900;
        const cardW = 304;
        const flipLeft = hoverAnchor.x + cardW + 24 > vw;
        const left = flipLeft
          ? Math.max(12, hoverAnchor.x - cardW - 18)
          : Math.min(vw - cardW - 12, hoverAnchor.x + 18);
        const top = Math.max(12, Math.min(vh - 250, hoverAnchor.y - 28));

        return (
          <div className="wk-lg-hover-card" style={{ left, top }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <span className="pill" style={{ background: lmeta.tintBg, color: lmeta.textColor, fontSize: 10.5, padding: "1px 7px" }}>
                {lmeta.shortTitle}
              </span>
              {hn.type === "catalog_item" && ctMeta && (
                <span className="pill" style={{ background: ctMeta.bg, color: ctMeta.color, fontSize: 10.5, padding: "1px 7px" }}>
                  {ctMeta.label}
                </span>
              )}
              <span className="pill" style={{ background: stMeta.bg, color: stMeta.color, fontSize: 10.5, padding: "1px 7px" }}>
                {hn.type === "catalog_item" && hisMappedCnt > 0 ? `已对码 ${hisMappedCnt}` : stMeta.label}
              </span>
            </div>

            <div className="wk-lg-hover-title">{hn.label}</div>

            <div className="wk-lg-hover-meta" style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#64748b", fontSize: 10.5 }}>
              {hn.type === "catalog_item"
                ? [stdCode && `系统 ${stdCode}`, insurCode && `医保 ${insurCode}`].filter(Boolean).join(" · ") || hn.id
                : hn.id}
            </div>

            <div className="wk-lg-hover-deg tabular">
              <span>共 {totDeg} 条连线</span>
              <span style={{ color: "#94a3b8" }}>|</span>
              <span style={{ color: "#059669" }}>上游 {upTot}</span>
              <span style={{ color: "#2563eb" }}>下游 {downTot}</span>
            </div>

            {issues.length > 0 && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                {issues.map((code) => {
                  const im = ISSUE_BADGE_META[code];
                  if (!im) return null;
                  return (
                    <span key={code} className="wk-lg-mini-tag" style={{ background: im.bg, color: im.color, fontSize: 10 }}>
                      {im.label}：{im.desc}
                    </span>
                  );
                })}
              </div>
            )}

            {hn.type === "catalog_item" && (catName || spec || refPrice || limitScope) && (
              <div className="wk-lg-hover-meta">
                {catName && <div>分类：{catName}</div>}
                {(spec || refPrice) && (
                  <div className="tabular">规格/参考价：{spec || "—"} {refPrice ? `· ¥${refPrice}` : ""}</div>
                )}
                {limitScope && (
                  <div style={{ marginTop: 2, color: "#64748b" }}>
                    限用：{limitScope.length > 80 ? `${limitScope.slice(0, 78)}...` : limitScope}
                  </div>
                )}
              </div>
            )}

            <div className="wk-lg-hover-foot">
              <span>已高亮关联上下游</span>
              <span style={{ color: "#2563eb", fontWeight: 600 }}>点击锁定至右侧处理</span>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
