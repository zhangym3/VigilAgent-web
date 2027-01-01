import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Columns2,
  Database,
  History,
  Layers,
  Maximize2,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Plus,
  SlidersHorizontal,
  Stethoscope,
  Upload,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { WikiCitationDrawer } from "../../components/WikiCitationDrawer";
import { RuleBatchSelfCheckModal } from "./RuleBatchSelfCheckModal";
import { RuleSelfCheckBanner, RuleSelfCheckResult } from "./RuleSelfCheckBanner";
import { AiRuleAuthoringPanel } from "./AiRuleAuthoringPanel";
import { AstTreeCanvas } from "./AstTreeCanvas";
import { IndicatorDictionaryView, IndicatorManagerModal } from "./IndicatorManagerModal";
import { OrgRuleGovernanceDrawer } from "./OrgRuleGovernanceDrawer";
import { PublishDiffGuardModal } from "./PublishDiffGuardModal";
import { RuleBindingPanel } from "./RuleBindingPanel";
import { RuleCreateWizardModal } from "./RuleCreateWizardModal";
import { RuleLineagePanel } from "./RuleLineagePanel";
import { RuleMetaHeader } from "./RuleMetaHeader";
import { RuleSidebar } from "./RuleSidebar";
import { RuleTermLibrary } from "./RuleTermLibrary";
import { SingleRuleExportModal } from "./SingleRuleExportModal";
import { SingleRuleImportModal } from "./SingleRuleImportModal";
import {
  AstNode,
  AstPayload,
  BuiltinOption,
  CanonicalField,
  DEFAULT_CANONICAL_FIELDS,
  DEFAULT_OPS,
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  IndicatorItem,
  InterfaceOption,
  RegionPackItem,
  RuleCategoryNode,
  RuleDetail,
  RuleSummary,
  RuleTier,
  SandboxOut,
  ScopeOption,
  collectUnknownTraceReasons,
  makeBlankRule,
  resolveBindingTriggerMeta
} from "./ruleTypes";
import {
  INITIAL_SANDBOX_DRAFT,
  LiveSandboxDrawer,
  SandboxDraftState,
  SandboxVerifyTab,
  buildSandboxContext
} from "./SandboxReplayPanel";

type StudioTab = "editor" | "ai_authoring" | "terms" | "indicators";
type ScopeDrawerTab = "bindings" | "scope";

const LS_SIDEBAR_COLLAPSED = "vigil_rs_sidebar_collapsed";
const LS_DOCKED_SCOPE = "vigil_rs_docked_scope";
const LS_SPLIT_RATIO = "vigil_rs_split_ratio";

function readInitialSidebarCollapsed(): boolean {
  try {
    return window.localStorage.getItem(LS_SIDEBAR_COLLAPSED) === "1";
  } catch {
    return false;
  }
}

function readInitialDockedScope(): boolean {
  try {
    return window.localStorage.getItem(LS_DOCKED_SCOPE) === "1";
  } catch {
    return false;
  }
}

function readInitialSplitRatio(): number {
  try {
    const raw = Number(window.localStorage.getItem(LS_SPLIT_RATIO));
    if (Number.isFinite(raw) && raw >= 32 && raw <= 72) return raw;
  } catch {
    // ignore storage errors
  }
  return 58;
}

export const RuleStudio: React.FC<{
  focusRuleId?: number;
  focusWikiPageId?: number;
  initialTab?: StudioTab;
  readOnly?: boolean;
  onNavigate?: (target: NavTarget) => void;
  onSubTabChange?: (tab: StudioTab) => void;
  onOpenWiki?: (pageId: number) => void;
  onOpenModuleHub?: () => void;
  onOpenSettings?: (subMode: "audit_policy") => void;
  onOpenRegionPacks?: () => void;
}> = ({ focusRuleId, focusWikiPageId, initialTab, readOnly = false, onNavigate, onSubTabChange, onOpenWiki, onOpenRegionPacks }) => {
  const { isEnabled, federation, isDelegatedSpoke, delegatedTarget } = useModules();
  const isReadOnly = Boolean(readOnly || isDelegatedSpoke);
  const isDelegatedRemote = Boolean(delegatedTarget);
  const wikiEnabled = !isReadOnly && isEnabled("wiki");
  const [wikiDrawerPageId, setWikiDrawerPageId] = useState<number | null>(null);
  const [batchSelfCheckOpen, setBatchSelfCheckOpen] = useState(false);
  const [selfCheckRes, setSelfCheckRes] = useState<RuleSelfCheckResult | null>(null);
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab || "editor");
  const hasAutoSelectedRef = useRef(false);
  const switchTab = useCallback(
    (nextTab: StudioTab) => {
      setActiveTab(nextTab);
      onSubTabChange?.(nextTab);
    },
    [onSubTabChange]
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [replayOpen, setReplayOpen] = useState(false);
  const [scopeDrawerOpen, setScopeDrawerOpen] = useState(false);
  const [scopeDrawerTab, setScopeDrawerTab] = useState<ScopeDrawerTab>("bindings");
  const [lineageDrawerOpen, setLineageDrawerOpen] = useState(false);
  const [scopeHighlighted, setScopeHighlighted] = useState(false);
  const scopePaneRef = useRef<HTMLDivElement | null>(null);
  const scopeHighlightTimerRef = useRef<number | null>(null);

  // Progressive-disclosure layout: default Zen canvas + triggered drawers; optional Split Dock on >=1480px
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== "undefined" ? window.innerWidth : 1440
  );
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(readInitialSidebarCollapsed);
  const [dockedScope, setDockedScope] = useState<boolean>(readInitialDockedScope);
  const [splitRatio, setSplitRatio] = useState<number>(readInitialSplitRatio);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const splitWrapRef = useRef<HTMLDivElement | null>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);

  const canDockSplit = viewportWidth >= 1480;
  const isDockedSplit = dockedScope && canDockSplit;

  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(LS_SIDEBAR_COLLAPSED, next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const updateDockedScope = useCallback((next: boolean) => {
    setDockedScope(next);
    if (next) setScopeDrawerOpen(false);
    try {
      window.localStorage.setItem(LS_DOCKED_SCOPE, next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, []);

  const openScopeTab = useCallback(
    (tab: ScopeDrawerTab) => {
      setScopeDrawerTab(tab);
      if (!isDockedSplit) {
        setLineageDrawerOpen(false);
        setScopeDrawerOpen(true);
      }
    },
    [isDockedSplit]
  );

  const resetSplitRatio = useCallback(() => {
    setSplitRatio(58);
    try {
      window.localStorage.setItem(LS_SPLIT_RATIO, "58");
    } catch {
      // ignore storage errors
    }
  }, []);

  const startResizeSplit = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const wrap = splitWrapRef.current;
    if (!wrap) return;
    setDraggingSplit(true);
    let latestRatio = splitRatio;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (ev: MouseEvent) => {
      const rect = wrap.getBoundingClientRect();
      if (rect.width <= 0) return;
      const pct = ((ev.clientX - rect.left) / rect.width) * 100;
      latestRatio = Math.max(32, Math.min(72, Math.round(pct * 10) / 10));
      setSplitRatio(latestRatio);
    };
    const cleanup = () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      setDraggingSplit(false);
      dragCleanupRef.current = null;
    };
    const onUp = () => {
      cleanup();
      try {
        window.localStorage.setItem(LS_SPLIT_RATIO, String(latestRatio));
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    dragCleanupRef.current = cleanup;
  }, [splitRatio]);

  useEffect(() => {
    const onResize = () => setViewportWidth(window.innerWidth);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setScopeDrawerOpen(false);
        setLineageDrawerOpen(false);
      }
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("keydown", onKey);
      dragCleanupRef.current?.();
      if (scopeHighlightTimerRef.current) window.clearTimeout(scopeHighlightTimerRef.current);
    };
  }, []);

  // Feature metadata
  const [canonicalFields, setCanonicalFields] = useState<CanonicalField[]>(DEFAULT_CANONICAL_FIELDS);
  const [indicators, setIndicators] = useState<IndicatorItem[]>([]);
  const [indManagerOpen, setIndManagerOpen] = useState(false);
  const [operators, setOperators] = useState<string[]>(DEFAULT_OPS);
  const [builtins, setBuiltins] = useState<BuiltinOption[]>([]);
  const [interfaces, setInterfaces] = useState<InterfaceOption[]>([]);
  const [visitScopeOptions, setVisitScopeOptions] = useState<ScopeOption[]>(DEFAULT_VISIT_SCOPES);
  const [patientScopeOptions, setPatientScopeOptions] = useState<ScopeOption[]>(DEFAULT_PATIENT_SCOPES);

  // Category tree & paginated rules
  const [categories, setCategories] = useState<RuleCategoryNode[]>([]);
  const [regionPacks, setRegionPacks] = useState<RegionPackItem[]>([]);
  const [totalAllRules, setTotalAllRules] = useState(0);
  const [uncategorizedCount, setUncategorizedCount] = useState(0);
  const [missingTermsTotal, setMissingTermsTotal] = useState(0);

  const [rules, setRules] = useState<RuleSummary[]>([]);
  const [rulesTotal, setRulesTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [loadingRules, setLoadingRules] = useState(false);

  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [bindingTypeFilter, setBindingTypeFilter] = useState<"" | "interface" | "item" | "category">("");
  const [missingOnly, setMissingOnly] = useState(false);

  // Editor state
  const [ruleForm, setRuleForm] = useState<RuleDetail>(() => makeBlankRule({ rule_tier: "hospital" }));
  const [isDraftSession, setIsDraftSession] = useState(false);
  const isDraftSessionRef = useRef<boolean>(isDraftSession);
  isDraftSessionRef.current = isDraftSession;
  const selectedRuleIdRef = useRef<number | undefined>(ruleForm.id);
  selectedRuleIdRef.current = ruleForm.id;
  const hasActiveRuleFilters = Boolean(
    keyword.trim() || statusFilter || categoryFilter || bindingTypeFilter || missingOnly
  );
  const showEmptyWorkspace = !ruleForm.id && (isReadOnly || !isDraftSession);
  const [viewMode, setViewMode] = useState<"visual" | "json">("visual");
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(makeBlankRule({ rule_tier: "hospital" }).ast_payload, null, 2)
  );
  const [sandboxDraft, setSandboxDraft] = useState<SandboxDraftState>(INITIAL_SANDBOX_DRAFT);
  const [sandboxOut, setSandboxOut] = useState<SandboxOut | null>(null);
  const [snapshotVersion, setSnapshotVersion] = useState<number | null>(null);
  const [lineageRefreshKey, setLineageRefreshKey] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [publishGuardOpen, setPublishGuardOpen] = useState(false);
  const [orgGovOpen, setOrgGovOpen] = useState(false);
  const [singleExportOpen, setSingleExportOpen] = useState(false);
  const [singleImportOpen, setSingleImportOpen] = useState(false);

  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const notify = useCallback((text: string, isErr = false) => {
    if (isErr) {
      setErr(text);
      setMsg("");
    } else {
      setMsg(text);
      setErr("");
    }
  }, []);

  const focusScopeBindings = useCallback(() => {
    setScopeDrawerTab("bindings");
    if (!isDockedSplit) {
      setLineageDrawerOpen(false);
      setScopeDrawerOpen(true);
    }
    setScopeHighlighted(true);
    if (scopeHighlightTimerRef.current) window.clearTimeout(scopeHighlightTimerRef.current);
    scopeHighlightTimerRef.current = window.setTimeout(() => setScopeHighlighted(false), 2200);
    notify("请在「编码绑定」中添加项目、分类或接口绑定");
    window.setTimeout(() => {
      window.requestAnimationFrame(() => {
        const pane = scopePaneRef.current;
        const target = pane?.querySelector<HTMLElement>('[data-binding-input="true"]');
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
          target.focus();
        }
      });
    }, 60);
  }, [isDockedSplit, notify]);

  const handleBindingCountsChanged = useCallback(
    (
      tot: number,
      cnts: { item: number; category: number; interface: number },
      mutated = false,
      interfaceCodes?: string[]
    ) => {
      let countsChanged = false;
      setRuleForm((prev) => {
        const prevCnts = prev.binding_counts_by_type;
        const prevIfaces = prev.interface_codes || [];
        const sameIfaces =
          interfaceCodes === undefined ||
          (prevIfaces.length === interfaceCodes.length &&
            prevIfaces.every((c, idx) => c === interfaceCodes[idx]));
        if (
          prev.binding_total === tot &&
          prevCnts?.item === cnts.item &&
          prevCnts?.category === cnts.category &&
          prevCnts?.interface === cnts.interface &&
          sameIfaces
        ) {
          return prev;
        }
        countsChanged = true;
        return {
          ...prev,
          binding_total: tot,
          binding_counts_by_type: cnts,
          ...(interfaceCodes !== undefined ? { interface_codes: interfaceCodes } : {})
        };
      });
      if (mutated || countsChanged) {
        setLineageRefreshKey((k) => k + 1);
      }
    },
    []
  );

  const loadMetadata = useCallback(async () => {
    const [fSettled, cSettled, iSettled, rpSettled] = await Promise.allSettled([
      apiFetch<{
        canonical_fields: CanonicalField[];
        indicators?: IndicatorItem[];
        operators: string[];
        builtins?: BuiltinOption[];
        interfaces?: InterfaceOption[];
        visit_scope_options?: ScopeOption[];
        patient_scope_options?: ScopeOption[];
      }>("/api/v1/rules/features"),
      apiFetch<{
        total_rules: number;
        uncategorized_count: number;
        missing_terms_total: number;
        categories: RuleCategoryNode[];
      }>("/api/v1/rules/categories?only_active_tier=true"),
      apiFetch<{ items: IndicatorItem[] }>("/api/v1/rules/indicators?limit=1000"),
      apiFetch<{ packs: RegionPackItem[] }>("/api/v1/rules/region-packs")
    ]);
    if (rpSettled.status === "fulfilled") {
      setRegionPacks(rpSettled.value.packs || []);
    }

    let nextCanonical = DEFAULT_CANONICAL_FIELDS;
    let fallbackIndicatorsFromFeatures: IndicatorItem[] = [];

    if (fSettled.status === "fulfilled") {
      const fRes = fSettled.value;
      if (fRes.canonical_fields?.length) {
        nextCanonical = fRes.canonical_fields;
        setCanonicalFields(fRes.canonical_fields);
      }
      if (fRes.indicators?.length) fallbackIndicatorsFromFeatures = fRes.indicators;
      if (fRes.operators?.length) setOperators(fRes.operators);
      if (fRes.builtins?.length) setBuiltins(fRes.builtins);
      if (fRes.interfaces?.length) setInterfaces(fRes.interfaces);
      if (fRes.visit_scope_options?.length) setVisitScopeOptions(fRes.visit_scope_options);
      if (fRes.patient_scope_options?.length) setPatientScopeOptions(fRes.patient_scope_options);
    } else {
      notify(fSettled.reason instanceof Error ? fSettled.reason.message : "加载规则特性失败", true);
    }

    if (cSettled.status === "fulfilled") {
      const cRes = cSettled.value;
      setCategories(cRes.categories || []);
      setTotalAllRules(cRes.total_rules || 0);
      setUncategorizedCount(cRes.uncategorized_count || 0);
      setMissingTermsTotal(cRes.missing_terms_total || 0);
    } else {
      notify(cSettled.reason instanceof Error ? cSettled.reason.message : "加载规则分类失败", true);
    }

    if (iSettled.status === "fulfilled" && iSettled.value.items?.length) {
      setIndicators(iSettled.value.items);
    } else if (fallbackIndicatorsFromFeatures.length > 0) {
      setIndicators(fallbackIndicatorsFromFeatures);
    } else {
      setIndicators(
        nextCanonical.map((cf) => ({
          id: null,
          feature_code: `NATIVE_${cf.code}`,
          code: cf.code,
          name: cf.name,
          category: "核心",
          data_type: (cf.data_type === "number" ? "number" : "string") as IndicatorItem["data_type"],
          source_kind: "engine_native",
          source_label: "原生直取",
          usage_count: 0,
          is_active: true
        }))
      );
    }
  }, [notify]);

  const loadRulesPage = useCallback(async () => {
    setLoadingRules(true);
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize),
        only_active_tier: "true"
      });
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      if (statusFilter) qs.set("status", statusFilter);
      if (categoryFilter) qs.set("category_code", categoryFilter);
      if (bindingTypeFilter) qs.set("binding_type", bindingTypeFilter);
      if (missingOnly) qs.set("has_missing_terms", "true");
      const res = await apiFetch<{ total: number; items: RuleSummary[] }>(`/api/v1/rules?${qs.toString()}`);
      const nextItems = res.items || [];
      const nextTotal = res.total || 0;
      setRules(nextItems);
      setRulesTotal(nextTotal);
      if (!hasActiveRuleFilters && nextTotal === 0 && selectedRuleIdRef.current) {
        hasAutoSelectedRef.current = false;
        setIsDraftSession(false);
        const blank = makeBlankRule({ rule_tier: "hospital" });
        setRuleForm(blank);
        setJsonText(JSON.stringify(blank.ast_payload, null, 2));
        setSandboxOut(null);
        setScopeDrawerOpen(false);
        setLineageDrawerOpen(false);
        setDrawerOpen(false);
      }
      return nextItems;
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载规则列表失败", true);
      return [];
    } finally {
      setLoadingRules(false);
    }
  }, [page, keyword, statusFilter, categoryFilter, bindingTypeFilter, missingOnly, hasActiveRuleFilters, notify]);

  const selectRuleById = useCallback(
    async (id: number, shouldSwitchToEditor = true, locateInSidebar = false) => {
      setErr("");
      try {
        const detail = await apiFetch<RuleDetail>(`/api/v1/rules/${id}`);
        const normalized: RuleDetail = {
          ...detail,
          visit_scopes: Array.isArray(detail.visit_scopes) ? detail.visit_scopes : [],
          patient_scopes: Array.isArray(detail.patient_scopes) ? detail.patient_scopes : [],
          ast_payload: detail.ast_payload || { trigger_on: "true", workflow_guard: true, root: { node_type: "And", children: [] } },
          action_config: detail.action_config || { memo: "" },
          bindings: detail.bindings || []
        };
        hasAutoSelectedRef.current = true;
        setIsDraftSession(false);
        setRuleForm(normalized);
        setJsonText(JSON.stringify(normalized.ast_payload, null, 2));
        setSandboxOut(null);
        setViewMode("visual");
        if (locateInSidebar && (normalized.rule_code || normalized.rule_name)) {
          setStatusFilter("");
          setCategoryFilter("");
          setBindingTypeFilter("");
          setMissingOnly(false);
          setPage(1);
          setKeyword((normalized.rule_code || normalized.rule_name || "").trim());
        }
        if (shouldSwitchToEditor) switchTab("editor");
        setLineageRefreshKey((k) => k + 1);
      } catch (e) {
        notify(e instanceof Error ? e.message : "读取规则详情失败", true);
      }
    },
    [notify, switchTab]
  );

  const selectedRuleSummary = useMemo<RuleSummary | null>(() => {
    if (!ruleForm.id) return null;
    return {
      ...ruleForm,
      id: ruleForm.id,
      binding_count: ruleForm.binding_total ?? ruleForm.binding_count ?? ruleForm.bindings.length
    };
  }, [ruleForm]);

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (focusRuleId) {
      setActiveTab("editor");
      void selectRuleById(focusRuleId, false, true);
      return;
    }
    if (focusWikiPageId) {
      setActiveTab("ai_authoring");
      return;
    }
    const targetTab: StudioTab = initialTab || "editor";
    setActiveTab(targetTab);
    if (targetTab === "editor" && !hasAutoSelectedRef.current && !ruleForm.id) {
      void loadRulesPage().then((items) => {
        if (items.length > 0 && !hasAutoSelectedRef.current && !selectedRuleIdRef.current && !isDraftSessionRef.current) {
          void selectRuleById(items[0].id, false);
        }
      });
    }
  }, [focusRuleId, focusWikiPageId, initialTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab !== "editor") return;
    const t = window.setTimeout(() => {
      void loadRulesPage().then((items) => {
        if (items.length > 0 && !hasAutoSelectedRef.current && !selectedRuleIdRef.current && !isDraftSessionRef.current) {
          void selectRuleById(items[0].id, false);
        }
      });
    }, 180);
    return () => window.clearTimeout(t);
  }, [activeTab, page, keyword, statusFilter, categoryFilter, bindingTypeFilter, missingOnly, isReadOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  const syncJsonToForm = (): RuleDetail | null => {
    if (viewMode === "visual") return ruleForm;
    try {
      const parsed = JSON.parse(jsonText) as AstPayload;
      const updated = { ...ruleForm, ast_payload: parsed };
      setRuleForm(updated);
      return updated;
    } catch {
      notify("JSON 语法错误，请检查大括号或引号", true);
      return null;
    }
  };

  const handleAstChange = (nextAst: AstPayload) => {
    setRuleForm((prev) => ({
      ...prev,
      ast_payload: nextAst,
      missing_terms_count: Array.isArray(nextAst.missing_terms) ? nextAst.missing_terms.length : 0
    }));
    setJsonText(JSON.stringify(nextAst, null, 2));
  };

  const saveRule = async (
    overrideStatus?: "draft" | "verified" | "disabled",
    options?: { syncToLatestWikiVersion?: boolean }
  ) => {
    const hubGov = ruleForm.action_config?.hub_governance;
    if (
      federation.role === "spoke" &&
      hubGov?.origin === "hub_managed" &&
      hubGov?.lock_mode === "hard_lock"
    ) {
      notify("总院红线锁定规则，分院不可直接修改、停用或删除", true);
      return;
    }
    const synced = syncJsonToForm();
    if (!synced) return;
    setBusy("save");
    try {
      const nextWikiVersion = options?.syncToLatestWikiVersion
        ? synced.latest_wiki_version ?? synced.source_wiki_version ?? null
        : synced.source_wiki_version ?? null;
      const payload: Record<string, unknown> = {
        rule_code: synced.rule_code,
        rule_name: synced.rule_name,
        category_code: synced.category_code || null,
        rule_track: synced.rule_track,
        rule_kind: synced.rule_kind,
        severity: synced.severity,
        status: overrideStatus ?? synced.status,
        visit_scopes: synced.visit_scopes,
        patient_scopes: synced.patient_scopes,
        effective_from: synced.effective_from || "2020-01-01",
        effective_to: synced.effective_to || "2099-12-31",
        ast_payload: synced.ast_payload,
        action_config: synced.action_config,
        source_wiki_page_id: synced.source_wiki_page_id ?? null,
        source_wiki_version: nextWikiVersion
      };
      if (options?.syncToLatestWikiVersion) {
        payload.sync_to_latest_wiki_version = true;
      }
      if (!synced.id) {
        payload.bindings = synced.bindings;
      }
      const saved = synced.id
        ? await apiFetch<RuleDetail & { snapshot_version?: number }>(`/api/v1/rules/${synced.id}`, {
            method: "PUT",
            body: JSON.stringify(payload)
          })
        : await apiFetch<RuleDetail & { snapshot_version?: number }>("/api/v1/rules", {
            method: "POST",
            body: JSON.stringify(payload)
          });
      setRuleForm(saved);
      setIsDraftSession(false);
      setJsonText(JSON.stringify(saved.ast_payload, null, 2));
      setLineageRefreshKey((k) => k + 1);
      if (saved.snapshot_version) setSnapshotVersion(saved.snapshot_version);
      const baseSavedMsg = `规则 [${saved.rule_code}] 已保存并刷新引擎 (v${saved.snapshot_version ?? "-"})`;
      if ((overrideStatus ?? synced.status) === "verified") {
        const uncfg = collectUnconfiguredIndicators(saved.ast_payload);
        if (uncfg.length > 0) {
          notify(`${baseSavedMsg} · 提醒：以下指标尚未绑定自动取数规则，请确认 HIS 显式传参或前往「指标字典」配置：${uncfg.join("、")}`);
        } else {
          notify(baseSavedMsg);
        }
      } else {
        notify(baseSavedMsg);
      }
      await Promise.all([loadRulesPage(), loadMetadata()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存规则失败", true);
    } finally {
      setBusy("");
    }
  };

  const collectUnconfiguredIndicators = useCallback(
    (ast: AstPayload | undefined): string[] => {
      const found: string[] = [];
      const seen = new Set<string>();
      const byCode = new Map(indicators.map((i) => [i.code, i]));
      const walk = (node?: AstNode | null) => {
        if (!node) return;
        if (node.node_type === "And" || node.node_type === "Or") {
          for (const ch of node.children || []) walk(ch);
          return;
        }
        if (node.node_type === "Not") {
          walk(node.child);
          return;
        }
        const f = String(node.field || "").trim();
        if (!f || seen.has(f)) return;
        const meta = byCode.get(f);
        if (meta && (meta.connection_status === "unconfigured" || (meta.source_kind !== "engine_native" && !meta.is_connected && !meta.resolver?.mode))) {
          seen.add(f);
          found.push(`${meta.name}(${f})`);
        }
      };
      walk(ast?.root);
      return found;
    },
    [indicators]
  );

  const changeStatus = async (status: "draft" | "verified" | "disabled") => {
    const hubGov = ruleForm.action_config?.hub_governance;
    if (
      federation.role === "spoke" &&
      hubGov?.origin === "hub_managed" &&
      hubGov?.lock_mode === "hard_lock"
    ) {
      notify("总院红线锁定规则，分院不可直接修改、停用或删除", true);
      return;
    }
    if (!ruleForm.id) {
      await saveRule(status);
      return;
    }
    setBusy("status");
    try {
      const res = await apiFetch<{ status: string; rule_version?: string; snapshot_version: number }>(
        `/api/v1/rules/${ruleForm.id}/status`,
        { method: "POST", body: JSON.stringify({ status }) }
      );
      setRuleForm((prev) => ({
        ...prev,
        status: res.status as RuleDetail["status"],
        rule_version: res.rule_version ?? prev.rule_version
      }));
      setSnapshotVersion(res.snapshot_version);
      const verSuffix = res.rule_version ? ` · v${res.rule_version}` : "";
      const baseMsg = `规则已切换为「${status === "verified" ? "生效" : status === "disabled" ? "停用" : "草稿"}」${verSuffix} (快照#${res.snapshot_version})`;
      if (status === "verified") {
        const uncfg = collectUnconfiguredIndicators(ruleForm.ast_payload);
        if (uncfg.length > 0) {
          notify(`${baseMsg} · 提醒：以下指标尚未绑定自动取数规则，请确认 HIS 显式传参或前往「指标字典」配置：${uncfg.join("、")}`);
        } else {
          notify(baseMsg);
        }
      } else {
        notify(baseMsg);
      }
      await loadRulesPage();
    } catch (e) {
      notify(e instanceof Error ? e.message : "切换状态失败", true);
    } finally {
      setBusy("");
    }
  };

  const changeRuleRegionPack = async (next: {
    rule_tier: RuleTier;
    region_pack: string | null;
    region_pack_name: string | null;
  }) => {
    const prevRc =
      ruleForm.action_config?.region_config && typeof ruleForm.action_config.region_config === "object"
        ? ruleForm.action_config.region_config
        : {};
    const updatedForm: RuleDetail = {
      ...ruleForm,
      rule_tier: next.rule_tier,
      region_pack: next.region_pack,
      region_pack_name: next.region_pack_name,
      action_config: {
        ...(ruleForm.action_config || {}),
        region_config: {
          ...prevRc,
          rule_tier: next.rule_tier,
          region_pack: next.region_pack
        }
      }
    };
    const label =
      next.rule_tier === "hospital"
        ? "院内"
        : next.rule_tier === "national"
          ? "国家通用"
          : next.region_pack_name || next.region_pack || next.rule_tier;
    if (!ruleForm.id) {
      setRuleForm(updatedForm);
      notify(`已切换当前草稿归属为「${label}」（保存或发布时生效）`);
      return;
    }
    setBusy("tier_assign");
    try {
      const res = await apiFetch<{ snapshot_version: number }>(
        "/api/v1/rules/batch-tier-assign",
        {
          method: "POST",
          body: JSON.stringify({
            rule_ids: [ruleForm.id],
            rule_tier: next.rule_tier,
            region_pack: next.region_pack
          })
        }
      );
      setRuleForm(updatedForm);
      setSnapshotVersion(res.snapshot_version);
      const packMeta = next.region_pack
        ? regionPacks.find((p) => p.pack_code === next.region_pack)
        : undefined;
      const inactiveNote =
        (next.rule_tier === "province" || next.rule_tier === "city") && packMeta && !packMeta.is_active
          ? "（该包当前未激活，可前往「地区规则包」查看或启用）"
          : "";
      notify(`已将规则 [${ruleForm.rule_code}] 归属修改为「${label}」并热刷新 (v${res.snapshot_version})${inactiveNote}`);
      await loadRulesPage();
    } catch (e) {
      notify(e instanceof Error ? e.message : "修改规则归属包失败", true);
    } finally {
      setBusy("");
    }
  };

  const confirmPublishWithSave = async (
    allowUnbound: boolean,
    targetRegion?: { rule_tier: RuleTier; region_pack: string | null }
  ) => {
    const synced = syncJsonToForm();
    if (!synced) return;
    setBusy("publish");
    try {
      const nextActionConfig: Record<string, unknown> = { ...(synced.action_config || {}) };
      if (targetRegion) {
        const prevRc =
          nextActionConfig.region_config && typeof nextActionConfig.region_config === "object"
            ? (nextActionConfig.region_config as Record<string, unknown>)
            : {};
        nextActionConfig.region_config = {
          ...prevRc,
          rule_tier: targetRegion.rule_tier,
          region_pack: targetRegion.region_pack
        };
      }
      const payload: Record<string, unknown> = {
        rule_code: synced.rule_code,
        rule_name: synced.rule_name,
        category_code: synced.category_code || null,
        rule_track: synced.rule_track,
        rule_kind: synced.rule_kind,
        severity: synced.severity,
        status: synced.id ? synced.status : "draft",
        visit_scopes: synced.visit_scopes,
        patient_scopes: synced.patient_scopes,
        effective_from: synced.effective_from || "2020-01-01",
        effective_to: synced.effective_to || "2099-12-31",
        ast_payload: synced.ast_payload,
        action_config: nextActionConfig,
        source_wiki_page_id: synced.source_wiki_page_id ?? null,
        source_wiki_version: synced.source_wiki_version ?? null
      };
      if (!synced.id) {
        payload.bindings = synced.bindings;
      }
      const saved = synced.id
        ? await apiFetch<RuleDetail & { snapshot_version?: number }>(`/api/v1/rules/${synced.id}`, {
            method: "PUT",
            body: JSON.stringify(payload)
          })
        : await apiFetch<RuleDetail & { snapshot_version?: number }>("/api/v1/rules", {
            method: "POST",
            body: JSON.stringify(payload)
          });
      const res = await apiFetch<{ status: string; snapshot_version: number }>(
        `/api/v1/rules/${saved.id}/status`,
        { method: "POST", body: JSON.stringify({ status: "verified", allow_unbound: allowUnbound }) }
      );
      const updated = { ...saved, status: res.status as RuleDetail["status"] };
      setRuleForm(updated);
      setIsDraftSession(false);
      setJsonText(JSON.stringify(updated.ast_payload, null, 2));
      setSnapshotVersion(res.snapshot_version);
      setLineageRefreshKey((k) => k + 1);
      setPublishGuardOpen(false);
      const baseMsg = `规则 [${updated.rule_code}] 已保存并发布生效 (v${res.snapshot_version})`;
      const uncfg = collectUnconfiguredIndicators(updated.ast_payload);
      if (uncfg.length > 0) {
        notify(`${baseMsg} · 提醒：以下指标尚未绑定自动取数规则：${uncfg.join("、")}`);
      } else {
        notify(baseMsg);
      }
      await Promise.all([loadRulesPage(), loadMetadata()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存并发布失败", true);
    } finally {
      setBusy("");
    }
  };

  const cloneExistingRuleForReuse = async (
    ruleId: number,
    wikiPageId?: number | null,
    wikiVersion?: number | null
  ) => {
    setBusy("clone");
    try {
      const params = new URLSearchParams({ include_bindings: "true" });
      if (wikiPageId) params.set("source_wiki_page_id", String(wikiPageId));
      if (wikiVersion) params.set("source_wiki_version", String(wikiVersion));
      const cloned = await apiFetch<RuleDetail & { snapshot_version?: number }>(
        `/api/v1/rules/${ruleId}/clone?${params.toString()}`,
        { method: "POST" }
      );
      setRuleForm(cloned);
      setIsDraftSession(false);
      setJsonText(JSON.stringify(cloned.ast_payload, null, 2));
      if (cloned.snapshot_version) setSnapshotVersion(cloned.snapshot_version);
      setSandboxOut(null);
      setLineageRefreshKey((k) => k + 1);
      hasAutoSelectedRef.current = true;
      switchTab("editor");
      notify(
        `已克隆规则生成草稿 [${cloned.rule_code}]${wikiPageId ? ` 并关联政策 Wiki #${wikiPageId}` : ""}`
      );
      await Promise.all([loadRulesPage(), loadMetadata()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "克隆规则失败", true);
    } finally {
      setBusy("");
    }
  };

  const cloneCurrentRule = async () => {
    if (!ruleForm.id) return;
    setBusy("clone");
    try {
      const cloned = await apiFetch<RuleDetail & { snapshot_version?: number }>(
        `/api/v1/rules/${ruleForm.id}/clone?include_bindings=true`,
        { method: "POST" }
      );
      setRuleForm(cloned);
      setIsDraftSession(false);
      setJsonText(JSON.stringify(cloned.ast_payload, null, 2));
      if (cloned.snapshot_version) setSnapshotVersion(cloned.snapshot_version);
      notify(`已复制生成草稿 [${cloned.rule_code}]`);
      await Promise.all([loadRulesPage(), loadMetadata()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "复制规则失败", true);
    } finally {
      setBusy("");
    }
  };

  const deleteCurrentRule = async () => {
    if (!ruleForm.id) return;
    const hubGov = ruleForm.action_config?.hub_governance;
    if (
      federation.role === "spoke" &&
      hubGov?.origin === "hub_managed" &&
      hubGov?.lock_mode === "hard_lock"
    ) {
      notify("总院红线锁定规则，分院不可直接修改、停用或删除", true);
      return;
    }
    setBusy("delete");
    try {
      await apiFetch(`/api/v1/rules/${ruleForm.id}`, { method: "DELETE" });
      hasAutoSelectedRef.current = false;
      setIsDraftSession(false);
      const blank = makeBlankRule({ rule_tier: "hospital" });
      setRuleForm(blank);
      setJsonText(JSON.stringify(blank.ast_payload, null, 2));
      setSandboxOut(null);
      setScopeDrawerOpen(false);
      setLineageDrawerOpen(false);
      setDrawerOpen(false);
      notify("已删除草稿/停用规则");
      const [remaining] = await Promise.all([loadRulesPage(), loadMetadata()]);
      if (remaining.length > 0) {
        await selectRuleById(remaining[0].id, false);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除失败", true);
    } finally {
      setBusy("");
    }
  };

  const runSandbox = async (overrideDraft?: SandboxDraftState) => {
    const synced = syncJsonToForm();
    if (!synced) return;
    setBusy("sandbox");
    try {
      const effDraft = overrideDraft || sandboxDraft;
      const ctx = buildSandboxContext(
        effDraft,
        synced.bindings?.[0]?.item_code,
        synced.bindings?.[0]?.item_name || undefined
      );
      const res = await apiFetch<SandboxOut>("/api/v1/audit/sandbox", {
        method: "POST",
        body: JSON.stringify({
          rule_id: synced.id ?? null,
          rule_code: synced.rule_code || null,
          ast_payload: synced.ast_payload,
          action_config: synced.action_config || null,
          context: ctx,
          check_scope: effDraft.checkScope,
          scene: effDraft.scene,
          visit_scopes: synced.visit_scopes,
          patient_scopes: synced.patient_scopes,
          effective_from: synced.effective_from || "2020-01-01",
          effective_to: synced.effective_to || "2099-12-31",
          bindings: synced.id ? undefined : synced.bindings
        })
      });
      setSandboxOut(res);
      const labelMap: Record<string, string> = {};
      for (const f of canonicalFields) labelMap[f.code] = f.name;
      for (const ind of indicators) labelMap[ind.code] = ind.name;
      const firstUnknown = res.needs_review ? collectUnknownTraceReasons(res.trace, labelMap)[0] : undefined;
      notify(
        res.trace?.node_type === "ScopeFiltered"
          ? `未命中适用范围（${res.elapsed_us}µs）· ${res.trace.detail || "已跳过"}`
          : res.trace?.node_type === "SelfPayExempt"
            ? `自费项目免检放行（${res.elapsed_us}µs）`
            : res.needs_review
              ? `需转事中复核（缺少依据，${res.elapsed_us}µs）${firstUnknown ? ` · ${firstUnknown.label}：${firstUnknown.reason}` : ""}`
              : res.triggered
                ? `命中违规 → 求值=${res.value} (${res.elapsed_us}µs)`
                : `合规通过 → 求值=${res.value} (${res.elapsed_us}µs)`
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "试算失败", true);
    } finally {
      setBusy("");
    }
  };

  const generateFromNl = async (prompt: string) => {
    setBusy("nl");
    try {
      const res = await apiFetch<{
        rule_name: string;
        severity: RuleDetail["severity"];
        rule_kind: RuleDetail["rule_kind"];
        ast_payload: AstPayload;
        action_config: { memo?: string };
      }>("/api/v1/rules/nl-to-ast", {
        method: "POST",
        body: JSON.stringify({ prompt })
      });
      setRuleForm((prev) => ({
        ...prev,
        rule_name: res.rule_name || prompt.slice(0, 36),
        severity: res.severity || prev.severity,
        rule_kind: res.rule_kind || prev.rule_kind,
        ast_payload: res.ast_payload,
        action_config: { ...(prev.action_config || {}), ...(res.action_config || { memo: prompt }) }
      }));
      setJsonText(JSON.stringify(res.ast_payload, null, 2));
      setSandboxOut(null);
      notify("AI 已拆解生成条件积木，请核对白话翻译后保存或发布");
    } catch (e) {
      notify(e instanceof Error ? e.message : "智能生成失败", true);
    } finally {
      setBusy("");
    }
  };

  const reloadEngine = async () => {
    setBusy("reload");
    try {
      const res = await apiFetch<{ snapshot_version: number; verified_rules: number }>(
        "/api/v1/rules/reload-cache",
        { method: "POST" }
      );
      setSnapshotVersion(res.snapshot_version);
      notify(`L1 内存引擎已热重载 → v${res.snapshot_version}（${res.verified_rules} 条生效规则）`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "热重载失败", true);
    } finally {
      setBusy("");
    }
  };

  const bindTotal = ruleForm.binding_total ?? ruleForm.bindings.length;
  const missCnt = ruleForm.missing_terms_count ?? 0;

  return (
    <div className={activeTab === "editor" ? "va-page-fill va-rs-page" : "va-page-fill"}>
      {/* Inline Toast Feedback */}
      {(msg || err) && (
        <div
          className="va-card"
          style={{
            padding: "6px 12px",
            fontSize: 12,
            flexShrink: 0,
            borderColor: err ? "#fecaca" : "#C7D2FE",
            background: err ? "var(--danger-soft)" : "#EEF2FF",
            color: err ? "var(--danger)" : "#4338CA",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>{err || msg}</span>
          <button
            type="button"
            onClick={() => {
              setErr("");
              setMsg("");
            }}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Tab 1: Full-Width Meta Header + 3-Column v5 Rule Studio */}
      {activeTab === "editor" && (
        <>
          {isReadOnly && (
            <div
              style={{
                padding: "7px 14px",
                borderRadius: 9,
                background: "#EEF2FF",
                border: "1px solid #C7D2FE",
                color: "#3730A3",
                fontSize: 12,
                fontWeight: 600,
                flexShrink: 0
              }}
            >
              总院托管只读视图 · 仅展示牵头总院已下发至本院的规则明细、条件逻辑、编码绑定与适用范围（如需调整请联系牵头总院统一下发）
            </div>
          )}
          {!showEmptyWorkspace && (
            <>
              <RuleMetaHeader
                ruleForm={ruleForm}
                categories={categories}
                visitScopeOptions={visitScopeOptions}
                patientScopeOptions={patientScopeOptions}
                busy={busy}
                readOnly={isReadOnly}
                federationRole={federation.role}
                snapshotVersion={snapshotVersion}
                onReloadEngine={isReadOnly ? undefined : () => void reloadEngine()}
                onChange={setRuleForm}
                onSave={() => void saveRule()}
                onChangeStatus={(st) => {
                  if (st === "verified") {
                    if (!syncJsonToForm()) return;
                    setPublishGuardOpen(true);
                  } else {
                    void changeStatus(st);
                  }
                }}
                onClone={() => void cloneCurrentRule()}
                onDelete={() => void deleteCurrentRule()}
                onOpenDrawer={() => {
                  setDrawerOpen(true);
                  void runSandbox();
                }}
                onOpenReplay={isReadOnly ? undefined : () => setReplayOpen(true)}
                onJumpToScope={focusScopeBindings}
                onOpenWikiDrawer={isReadOnly ? undefined : (pid) => setWikiDrawerPageId(pid)}
                onSyncWikiVersion={isReadOnly ? undefined : () => void saveRule(undefined, { syncToLatestWikiVersion: true })}
                onOpenOrgGovernance={isReadOnly ? undefined : () => setOrgGovOpen(true)}
                onExportRule={isReadOnly ? undefined : () => setSingleExportOpen(true)}
                onOpenRegionPacks={isReadOnly ? undefined : onOpenRegionPacks}
                regionPacks={regionPacks}
                onChangeRegionPack={isReadOnly ? undefined : (n) => void changeRuleRegionPack(n)}
              />

              <RuleSelfCheckBanner
                ruleId={ruleForm.id}
                refreshKey={lineageRefreshKey}
                isDelegatedSpoke={isDelegatedSpoke}
                onNavigate={onNavigate}
                onOpenBatchCheck={() => setBatchSelfCheckOpen(true)}
                onStatusLoaded={setSelfCheckRes}
              />
            </>
          )}

          <div className={sidebarCollapsed ? "va-rs-layout sidebar-collapsed" : "va-rs-layout"}>
            {/* Col 1: Collapsible Rule Sidebar */}
            {sidebarCollapsed ? (
              <div className="va-card va-rs-rail">
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ width: 32, height: 30, padding: 0 }}
                  onClick={toggleSidebarCollapsed}
                  title="展开规则列表"
                  aria-label="展开规则列表"
                >
                  <PanelLeftOpen size={15} />
                </button>
                {!isReadOnly && (
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-soft"
                    style={{ width: 32, height: 30, padding: 0 }}
                    onClick={() => setWizardOpen(true)}
                    title="新建规则向导"
                    aria-label="新建规则向导"
                  >
                    <Plus size={15} />
                  </button>
                )}
                <span className="va-rs-rail-label">规则列表</span>
                <span className="va-pill va-pill-slate tabular" style={{ fontSize: 10, padding: "1px 5px" }}>
                  {rulesTotal}
                </span>
                {missingTermsTotal > 0 && (
                  <button
                    type="button"
                    className="va-pill va-pill-red tabular"
                    style={{ fontSize: 10, padding: "2px 5px", cursor: "pointer" }}
                    onClick={() => {
                      setKeyword("");
                      setStatusFilter("");
                      setCategoryFilter("");
                      setBindingTypeFilter("");
                      setMissingOnly(true);
                      setPage(1);
                      toggleSidebarCollapsed();
                    }}
                    title={`待修断链 ${missingTermsTotal} 处，点击展开筛选`}
                  >
                    !{missingTermsTotal}
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0, height: "100%", minHeight: 0, overflow: "hidden" }}>
                <div style={{ display: "flex", gap: 5, flexShrink: 0, justifyContent: isReadOnly ? "space-between" : "flex-start", alignItems: "center" }}>
                  {isReadOnly ? (
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#475569", paddingLeft: 4 }}>
                      已下发规则 ({rulesTotal})
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="va-btn va-btn-soft"
                        style={{ flex: 1, height: 32, borderRadius: 9, minWidth: 0, padding: "0 8px", fontSize: 12 }}
                        onClick={() => setWizardOpen(true)}
                      >
                        <Plus size={14} /> 新建向导
                      </button>
                      <button
                        type="button"
                        className="va-btn"
                        style={{ height: 32, borderRadius: 9, padding: "0 8px", fontSize: 12 }}
                        onClick={() => setSingleImportOpen(true)}
                        title="导入单条规则 (.vrule.json / .vpkg.zip)"
                      >
                        <Upload size={13} /> 导入
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="va-btn"
                    style={{ width: 32, height: 32, borderRadius: 9, padding: 0, flexShrink: 0 }}
                    onClick={toggleSidebarCollapsed}
                    title="收起规则列表以扩大编辑区"
                    aria-label="收起规则列表"
                  >
                    <PanelLeftClose size={14} />
                  </button>
                </div>
                {missingTermsTotal > 0 && (
                  <button
                    type="button"
                    className="va-pill va-pill-red"
                    style={{ cursor: "pointer", justifyContent: "center", width: "100%", flexShrink: 0 }}
                    onClick={() => {
                      setKeyword("");
                      setStatusFilter("");
                      setCategoryFilter("");
                      setBindingTypeFilter("");
                      setMissingOnly(true);
                      setPage(1);
                    }}
                  >
                    ⚠ 待修断链 {missingTermsTotal} 处
                  </button>
                )}
                <RuleSidebar
                  readOnly={isReadOnly}
                  rules={rules}
                  total={rulesTotal}
                  page={page}
                  pageSize={pageSize}
                  loading={loadingRules}
                  selectedRuleId={ruleForm.id}
                  selectedRule={selectedRuleSummary}
                  categories={categories}
                  totalAllRules={totalAllRules}
                  uncategorizedCount={uncategorizedCount}
                  missingTermsTotal={missingTermsTotal}
                  keyword={keyword}
                  statusFilter={statusFilter}
                  categoryFilter={categoryFilter}
                  bindingTypeFilter={bindingTypeFilter}
                  missingOnly={missingOnly}
                  onKeywordChange={(v) => {
                    setKeyword(v);
                    setPage(1);
                  }}
                  onStatusFilterChange={(v) => {
                    setStatusFilter(v);
                    setPage(1);
                  }}
                  onCategoryFilterChange={(c) => {
                    setCategoryFilter(c);
                    setPage(1);
                  }}
                  onBindingTypeFilterChange={(bt) => {
                    setBindingTypeFilter(bt);
                    setPage(1);
                  }}
                  onMissingOnlyChange={(v) => {
                    setMissingOnly(v);
                    setPage(1);
                  }}
                  onPageChange={setPage}
                  onSelectRule={(id) => void selectRuleById(id)}
                />
              </div>
            )}

            {/* Right Main Area: Trigger Strip + Zen AST Canvas (or optional 2K Split Dock) */}
            <div className="va-rs-right-col">
              {showEmptyWorkspace ? (
                <div
                  className="va-card"
                  style={{
                    flex: 1,
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    padding: "48px 24px",
                    textAlign: "center",
                    gap: 12,
                    minHeight: 320
                  }}
                >
                  <div
                    style={{
                      width: 48,
                      height: 48,
                      borderRadius: 12,
                      background: "#F1F5F9",
                      border: "1px solid #E2E8F0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#64748B"
                    }}
                  >
                    <Layers size={22} />
                  </div>
                  {loadingRules ? (
                    <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
                      {isReadOnly ? "正在加载已下发规则..." : "正在加载规则列表..."}
                    </div>
                  ) : totalAllRules === 0 && rulesTotal === 0 && !hasActiveRuleFilters ? (
                    isReadOnly ? (
                      <>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
                          暂无总院已下发规则
                        </div>
                        <div style={{ fontSize: 13, color: "#64748B", maxWidth: 460, lineHeight: 1.6 }}>
                          牵头总院尚未向本院下发规则，或此前已下发的规则已全部撤销。如需启用审核规则，请联系牵头总院在「规则下发」中统一下发。
                        </div>
                      </>
                    ) : isDelegatedRemote ? (
                      <>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
                          当前代管分院暂无规则
                        </div>
                        <div style={{ fontSize: 13, color: "#64748B", maxWidth: 480, lineHeight: 1.6 }}>
                          「{delegatedTarget?.nodeName || "该分院"}」当前尚未配置或下发任何规则。共性规则建议优先通过「统一资产下发工作台」统一下发，如需维护该分院个性化规则可点击下方按钮创建或导入。
                        </div>
                        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                          <button
                            type="button"
                            className="va-btn va-btn-soft"
                            onClick={() => setWizardOpen(true)}
                          >
                            <Plus size={14} /> 新建向导
                          </button>
                          <button
                            type="button"
                            className="va-btn"
                            onClick={() => setSingleImportOpen(true)}
                          >
                            <Upload size={13} /> 导入规则
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
                          暂无规则
                        </div>
                        <div style={{ fontSize: 13, color: "#64748B", maxWidth: 460, lineHeight: 1.6 }}>
                          当前尚未创建任何合规审核规则，可通过新建向导快速创建，或从外部导入规则包。
                        </div>
                        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                          <button
                            type="button"
                            className="va-btn va-btn-soft"
                            onClick={() => setWizardOpen(true)}
                          >
                            <Plus size={14} /> 新建向导
                          </button>
                          <button
                            type="button"
                            className="va-btn"
                            onClick={() => setSingleImportOpen(true)}
                          >
                            <Upload size={13} /> 导入规则
                          </button>
                        </div>
                      </>
                    )
                  ) : rulesTotal === 0 ? (
                    <>
                      <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
                        {isReadOnly ? "当前筛选条件下暂无已下发规则" : "当前筛选条件下暂无匹配规则"}
                      </div>
                      <div style={{ fontSize: 13, color: "#64748B", maxWidth: 420, lineHeight: 1.6 }}>
                        可点击下方按钮或左侧「显示全部」重置筛选条件。
                      </div>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        onClick={() => {
                          setKeyword("");
                          setStatusFilter("");
                          setCategoryFilter("");
                          setBindingTypeFilter("");
                          setMissingOnly(false);
                          setPage(1);
                        }}
                      >
                        重置筛选条件
                      </button>
                    </>
                  ) : (
                    <>
                      <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A" }}>
                        {isReadOnly ? "请在左侧选择一条已下发规则查看" : "请在左侧选择一条规则查看或编辑"}
                      </div>
                      <div style={{ fontSize: 13, color: "#64748B", maxWidth: 420, lineHeight: 1.6 }}>
                        点击左侧列表中的任意规则，即可查看其条件逻辑、编码绑定、适用范围与数据源血缘。
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <>
              {/* Slim Trigger Strip (non-essential panels open on demand) */}
              {(() => {
                const ifaceCodes =
                  ruleForm.interface_codes && ruleForm.interface_codes.length > 0
                    ? ruleForm.interface_codes
                    : (ruleForm.bindings || [])
                        .filter((b) => b.target_type === "interface")
                        .map((b) => b.item_code);
                const triggerMeta = resolveBindingTriggerMeta(ruleForm.binding_counts_by_type, ifaceCodes);
                const vRaw = ruleForm.visit_scopes || [];
                const visitSummary =
                  vRaw.length === 0 || vRaw.includes("*")
                    ? "全场景"
                    : vRaw.map((v) => visitScopeOptions.find((x) => x.code === v)?.name || v).join("/");
                const catName =
                  ruleForm.category_name ||
                  categories.find((c) => c.code === ruleForm.category_code)?.name ||
                  "";
                return (
                  <div className="va-rs-trigger-bar">
                    <div className="va-rs-trigger-group">
                      <button
                        type="button"
                        className={`va-rs-trigger-btn ${
                          (isDockedSplit && scopeDrawerTab === "bindings") || (scopeDrawerOpen && scopeDrawerTab === "bindings")
                            ? "active"
                            : ""
                        }`}
                        onClick={() => openScopeTab("bindings")}
                        title={`打开编码绑定面板（${triggerMeta.label}）`}
                      >
                        <Layers size={12} />
                        <span>编码绑定</span>
                        <span className="va-rs-trigger-count tabular">{bindTotal}</span>
                        {triggerMeta.shortLabel && (
                          <span style={{ fontSize: 10.5, color: "#64748B", fontWeight: 500 }}>
                            {triggerMeta.shortLabel}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        className={`va-rs-trigger-btn ${
                          (isDockedSplit && scopeDrawerTab === "scope") || (scopeDrawerOpen && scopeDrawerTab === "scope")
                            ? "active"
                            : ""
                        }`}
                        onClick={() => openScopeTab("scope")}
                        title={`打开适用范围与属性${catName ? ` · 分类：${catName}` : ""}`}
                      >
                        <SlidersHorizontal size={12} />
                        <span>适用范围</span>
                        <span style={{ fontSize: 10.5, color: "#64748B", fontWeight: 500 }}>
                          {visitSummary}
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`va-rs-trigger-btn ${lineageDrawerOpen ? "active" : ""}`}
                        onClick={() => {
                          setScopeDrawerOpen(false);
                          setLineageDrawerOpen((v) => !v);
                        }}
                        title="查看规则数据来源体检、关联排斥/合并分组"
                      >
                        <Database size={12} />
                        <span>血缘与数据源</span>
                      </button>

                      <button
                        type="button"
                        className="va-rs-trigger-btn"
                        onClick={() => setBatchSelfCheckOpen(true)}
                        title="打开全院规则可用性自检报告"
                        style={
                          selfCheckRes?.usability_status === "blocked"
                            ? { background: "#FEF2F2", borderColor: "#FECACA", color: "#B91C1C", fontWeight: 700 }
                            : selfCheckRes?.usability_status === "degraded"
                            ? { background: "#FFFBEB", borderColor: "#FCD34D", color: "#B45309", fontWeight: 700 }
                            : undefined
                        }
                      >
                        <Stethoscope size={12} />
                        <span>
                          {selfCheckRes?.usability_status === "blocked"
                            ? `自检不可用(${selfCheckRes.blocking_count})`
                            : selfCheckRes?.usability_status === "degraded"
                            ? `自检预警(${selfCheckRes.warning_count})`
                            : "规则自检"}
                        </span>
                      </button>

                      {wikiEnabled && (
                        ruleForm.source_wiki_page_id ? (
                          <button
                            type="button"
                            className="va-rs-trigger-btn"
                            style={{ background: "#ECFDF5", borderColor: "#A7F3D0", color: "#047857" }}
                            onClick={() => setWikiDrawerPageId(ruleForm.source_wiki_page_id!)}
                            title="查看关联政策 Wiki 原文"
                          >
                            <BookOpen size={12} />
                            <span>政策 #{ruleForm.source_wiki_page_id}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="va-rs-trigger-btn muted"
                            onClick={() => {
                              setScopeDrawerOpen(false);
                              setLineageDrawerOpen(true);
                            }}
                            title="当前规则暂未关联政策依据，点击查看血缘详情"
                          >
                            <BookOpen size={12} />
                            <span>未关联政策</span>
                          </button>
                        )
                      )}
                    </div>

                    <div className="va-rs-trigger-group">
                      {missCnt > 0 && (
                        <span className="va-pill va-pill-red" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                          断链 {missCnt}
                        </span>
                      )}
                      {ruleForm.rule_version && (
                        <span
                          className="va-pill va-pill-indigo tabular"
                          style={{ fontSize: 10.5, padding: "1px 7px", fontFamily: "ui-monospace, monospace" }}
                          title="规则语义版本号（草稿为空，首次发布定版 1.0）"
                        >
                          v{ruleForm.rule_version}
                        </span>
                      )}
                      <span style={{ fontSize: 11, color: "#94A3B8", whiteSpace: "nowrap" }}>
                        Kleene · L1 热更新
                      </span>
                      {canDockSplit && (
                        <button
                          type="button"
                          className={`va-rs-trigger-btn ${isDockedSplit ? "active" : ""}`}
                          onClick={() => updateDockedScope(!dockedScope)}
                          title={isDockedSplit ? "收起右侧分屏，回归专注画布" : "在右侧固定展开分屏对照"}
                        >
                          {isDockedSplit ? <Maximize2 size={12} /> : <Columns2 size={12} />}
                          <span>{isDockedSplit ? "专注画布" : "分屏对照"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Main Workspace: Default Full-Width Zen AST Canvas, or Optional 2K Split Dock */}
              <div
                ref={splitWrapRef}
                className={isDockedSplit ? "va-rs-split" : "va-rs-split mode-single"}
              >
                <div
                  className="va-card va-rs-pane va-rs-pane-ast"
                  style={isDockedSplit ? { flex: `0 0 calc(${splitRatio}% - 5px)` } : undefined}
                >
                  <AstTreeCanvas
                    ruleCode={ruleForm.rule_code}
                    ruleName={ruleForm.rule_name}
                    astPayload={ruleForm.ast_payload}
                    actionConfig={ruleForm.action_config}
                    severity={ruleForm.severity}
                    canonicalFields={canonicalFields}
                    indicators={indicators}
                    operators={operators}
                    builtins={builtins}
                    viewMode={viewMode}
                    jsonText={jsonText}
                    traceRoot={sandboxOut?.trace}
                    busyNl={busy === "nl"}
                    readOnly={isReadOnly}
                    onAstChange={handleAstChange}
                    onActionConfigChange={(ac) => setRuleForm((prev) => ({ ...prev, action_config: ac }))}
                    onViewModeChange={(mode) => {
                      if (mode === "json") {
                        setJsonText(JSON.stringify(ruleForm.ast_payload, null, 2));
                        setViewMode("json");
                      } else if (syncJsonToForm()) {
                        setViewMode("visual");
                      }
                    }}
                    onJsonTextChange={setJsonText}
                    onApplyNlDraft={(p) => void generateFromNl(p)}
                    onOpenIndicatorManager={() => setIndManagerOpen(true)}
                  />
                </div>

                {isDockedSplit && (
                  <>
                    <div
                      className={draggingSplit ? "va-rs-resizer dragging" : "va-rs-resizer"}
                      onMouseDown={startResizeSplit}
                      onDoubleClick={resetSplitRatio}
                      title="拖拽调整左右分屏比例（双击重置）"
                      role="separator"
                      aria-orientation="vertical"
                    />
                    <div
                      ref={scopePaneRef}
                      className="va-card va-rs-pane va-rs-pane-scope"
                      style={{
                        flex: "1 1 0%",
                        transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                        ...(scopeHighlighted
                          ? { borderColor: "#4F46E5", boxShadow: "0 0 0 3px rgba(79, 70, 229, 0.28)" }
                          : {})
                      }}
                    >
                      <div className="va-rs-pane-head">
                        <div className="va-seg">
                          <button
                            type="button"
                            className={`va-seg-btn ${scopeDrawerTab === "bindings" ? "active" : ""}`}
                            onClick={() => setScopeDrawerTab("bindings")}
                          >
                            编码绑定 ({bindTotal})
                          </button>
                          <button
                            type="button"
                            className={`va-seg-btn ${scopeDrawerTab === "scope" ? "active" : ""}`}
                            onClick={() => setScopeDrawerTab("scope")}
                          >
                            适用范围与属性
                          </button>
                        </div>
                        <button
                          type="button"
                          className="va-btn va-btn-sm"
                          style={{ height: 24, padding: "0 7px", fontSize: 11 }}
                          onClick={() => updateDockedScope(false)}
                          title="取消固定，收起至触发抽屉"
                        >
                          <PinOff size={11} /> 收起
                        </button>
                      </div>
                      <RuleBindingPanel
                        ruleForm={ruleForm}
                        categories={categories}
                        interfaces={interfaces}
                        visitScopeOptions={visitScopeOptions}
                        patientScopeOptions={patientScopeOptions}
                        sectionMode={scopeDrawerTab}
                        readOnly={isReadOnly}
                        onRuleChange={setRuleForm}
                        onNotify={notify}
                        onCountsChanged={handleBindingCountsChanged}
                      />
                    </div>
                  </>
                )}
              </div>
                </>
              )}
            </div>
          </div>

          {/* Slide-over Drawer: Scope & Bindings (triggered on demand) */}
          {!showEmptyWorkspace && !isDockedSplit && scopeDrawerOpen && (
            <>
              <div className="rs-drawer-backdrop" onClick={() => setScopeDrawerOpen(false)} />
              <aside
                ref={scopePaneRef}
                className="rs-drawer va-rs-pane-scope"
                style={{
                  width: "min(840px, 94vw)",
                  display: "flex",
                  flexDirection: "column",
                  ...(scopeHighlighted ? { boxShadow: "0 0 0 3px rgba(79, 70, 229, 0.35), 0 18px 48px rgba(15, 23, 42, 0.18)" } : {})
                }}
              >
                <div className="rs-drawer-head" style={{ gap: 10, flexWrap: "wrap", padding: "10px 14px" }}>
                  <div className="va-seg">
                    <button
                      type="button"
                      className={`va-seg-btn ${scopeDrawerTab === "bindings" ? "active" : ""}`}
                      onClick={() => setScopeDrawerTab("bindings")}
                    >
                      编码绑定 ({bindTotal})
                    </button>
                    <button
                      type="button"
                      className={`va-seg-btn ${scopeDrawerTab === "scope" ? "active" : ""}`}
                      onClick={() => setScopeDrawerTab("scope")}
                    >
                      适用范围与属性
                    </button>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {canDockSplit && (
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        onClick={() => updateDockedScope(true)}
                        title="固定到右侧分屏常驻显示"
                      >
                        <Pin size={12} /> 钉住右侧分屏
                      </button>
                    )}
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      style={{ padding: "0 8px" }}
                      onClick={() => setScopeDrawerOpen(false)}
                      aria-label="关闭抽屉"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 14 }}>
                  <RuleBindingPanel
                    ruleForm={ruleForm}
                    categories={categories}
                    interfaces={interfaces}
                    visitScopeOptions={visitScopeOptions}
                    patientScopeOptions={patientScopeOptions}
                    sectionMode={scopeDrawerTab}
                    readOnly={isReadOnly}
                    onRuleChange={setRuleForm}
                    onNotify={notify}
                    onCountsChanged={handleBindingCountsChanged}
                  />
                </div>
              </aside>
            </>
          )}

          {/* Slide-over Drawer: Rule Lineage & Data Sources (triggered on demand) */}
          {!showEmptyWorkspace && lineageDrawerOpen && (
            <>
              <div className="rs-drawer-backdrop" onClick={() => setLineageDrawerOpen(false)} />
              <aside
                className="rs-drawer"
                style={{ width: "min(760px, 94vw)", display: "flex", flexDirection: "column" }}
              >
                <div className="rs-drawer-head" style={{ padding: "11px 16px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <Database size={15} color="#4F46E5" />
                    <strong style={{ fontSize: 14, color: "#0F172A" }}>规则血缘、数据来源与关联分组</strong>
                  </div>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ padding: "0 8px" }}
                    onClick={() => setLineageDrawerOpen(false)}
                    aria-label="关闭血缘抽屉"
                  >
                    <X size={14} />
                  </button>
                </div>
                <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 14 }}>
                  <RuleLineagePanel
                    ruleId={ruleForm.id}
                    refreshKey={lineageRefreshKey}
                    defaultExpanded
                    embedded
                    onOpenIndicatorManager={() => setIndManagerOpen(true)}
                    onOpenWikiDrawer={(pid) => setWikiDrawerPageId(pid)}
                    onNotify={notify}
                  />
                </div>
              </aside>
            </>
          )}
        </>
      )}

      {/* Tab 2: Reusable Term Library */}
      {activeTab === "terms" && (
        <RuleTermLibrary
          canonicalFields={canonicalFields}
          indicators={indicators}
          builtins={builtins}
          onJumpToRule={(rid) => void selectRuleById(rid)}
          onOpenIndicators={() => switchTab("indicators")}
          onNotify={notify}
        />
      )}

      {/* Tab 3: First-class Indicator Dictionary */}
      {activeTab === "indicators" && (
        <IndicatorDictionaryView
          active
          onIndicatorsUpdated={() => void loadMetadata()}
          onNotify={notify}
        />
      )}

      {/* Tab: AI 6-step Rule Authoring Mode (1 Wiki -> M Rules) */}
      {activeTab === "ai_authoring" && (
        <AiRuleAuthoringPanel
          initialWikiPageId={focusWikiPageId}
          onApplyDraft={(draft) => {
            setRuleForm(draft);
            setIsDraftSession(!draft.id);
            setJsonText(JSON.stringify(draft.ast_payload, null, 2));
            setSandboxOut(null);
            hasAutoSelectedRef.current = true;
            switchTab("editor");
            notify("已载入 AI 装配的规则草稿（含 AST、推荐极性与绑定编码），请核对后保存");
          }}
          onBatchSaved={(firstRuleId) => {
            void loadRulesPage();
            if (firstRuleId) {
              void selectRuleById(firstRuleId);
            } else {
              switchTab("editor");
            }
          }}
          onOpenExistingRule={(rid) => {
            switchTab("editor");
            void selectRuleById(rid);
          }}
          onCloneExistingRule={cloneExistingRuleForReuse}
          onNotify={notify}
        />
      )}

      {/* Slide-over Live Sandbox Drawer (hidden by default; opened from header button) */}
      <LiveSandboxDrawer
        open={drawerOpen}
        ruleCode={ruleForm.rule_code}
        ruleName={ruleForm.rule_name}
        severity={ruleForm.severity}
        memo={String(ruleForm.action_config?.memo || "")}
        astPayload={ruleForm.ast_payload}
        canonicalFields={canonicalFields}
        indicators={indicators}
        draft={sandboxDraft}
        sandboxOut={sandboxOut}
        busySandbox={busy === "sandbox"}
        onDraftChange={setSandboxDraft}
        onRun={(ov) => void runSandbox(ov)}
        onClose={() => setDrawerOpen(false)}
      />

      {/* Slide-over Historical Replay Drawer (hidden by default; opened from header button) */}
      {replayOpen && (
        <>
          <div className="rs-drawer-backdrop" onClick={() => setReplayOpen(false)} />
          <aside
            className="rs-drawer"
            style={{ width: "min(760px, 94vw)", display: "flex", flexDirection: "column" }}
          >
            <div
              style={{
                padding: "12px 16px",
                borderBottom: "1px solid #E2E8F0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                flexShrink: 0
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <History size={15} color="#4F46E5" />
                <strong style={{ fontSize: 14, color: "#0F172A" }}>历史病例回放与轨迹验证</strong>
              </div>
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ padding: "0 8px" }}
                onClick={() => setReplayOpen(false)}
              >
                <X size={14} />
              </button>
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 14 }}>
              <SandboxVerifyTab
                ruleId={ruleForm.id}
                severity={ruleForm.severity}
                memo={String(ruleForm.action_config?.memo || "")}
                astPayload={ruleForm.ast_payload}
                visitScopes={ruleForm.visit_scopes}
                patientScopes={ruleForm.patient_scopes}
                effectiveFrom={ruleForm.effective_from}
                effectiveTo={ruleForm.effective_to}
                actionConfig={ruleForm.action_config}
                bindings={ruleForm.id ? undefined : ruleForm.bindings}
                canonicalFields={canonicalFields}
                indicators={indicators}
                draft={sandboxDraft}
                sandboxOut={sandboxOut}
                busySandbox={busy === "sandbox"}
                sampleItemCode={ruleForm.bindings?.[0]?.item_code}
                sampleItemName={ruleForm.bindings?.[0]?.item_name || undefined}
                onDraftChange={setSandboxDraft}
                onRunManualSandbox={(ov) => void runSandbox(ov)}
                onApplyTrace={(trace, triggered, value, needsReview) => {
                  setSandboxOut({
                    value,
                    triggered,
                    short_circuited: false,
                    needs_review: needsReview,
                    elapsed_us: 0,
                    trace
                  });
                  setReplayOpen(false);
                  notify("已将真实病例求值轨迹同步到积木画布");
                }}
                onNotify={notify}
              />
            </div>
          </aside>
        </>
      )}

      {/* Database-driven Indicator Dictionary Manager */}
      <IndicatorManagerModal
        open={indManagerOpen}
        onClose={() => setIndManagerOpen(false)}
        onIndicatorsUpdated={() => void loadMetadata()}
        onNotify={notify}
      />

      <RuleBatchSelfCheckModal
        open={batchSelfCheckOpen}
        isDelegatedSpoke={isDelegatedSpoke}
        onClose={() => setBatchSelfCheckOpen(false)}
        onSelectRule={(id) => {
          setBatchSelfCheckOpen(false);
          void selectRuleById(id);
        }}
      />

      <WikiCitationDrawer
        open={wikiDrawerPageId !== null}
        pageId={wikiDrawerPageId}
        onClose={() => setWikiDrawerPageId(null)}
        onOpenWikiPage={onOpenWiki}
      />

      <RuleCreateWizardModal
        open={wizardOpen}
        categories={categories}
        interfaces={interfaces}
        visitScopeOptions={visitScopeOptions}
        patientScopeOptions={patientScopeOptions}
        indicators={indicators}
        allowRegionSelect
        defaultRegionConfig={{ rule_tier: "hospital" }}
        onClose={() => setWizardOpen(false)}
        onRuleCreated={(created) => {
          setRuleForm(created);
          setIsDraftSession(false);
          setJsonText(JSON.stringify(created.ast_payload, null, 2));
          if (created.snapshot_version) setSnapshotVersion(created.snapshot_version);
          setSandboxOut(null);
          hasAutoSelectedRef.current = true;
          switchTab("editor");
          setLineageRefreshKey((k) => k + 1);
          void Promise.all([loadRulesPage(), loadMetadata()]);
        }}
        onRuleCreatedAndPublish={(created) => {
          setRuleForm(created);
          setIsDraftSession(false);
          setJsonText(JSON.stringify(created.ast_payload, null, 2));
          if (created.snapshot_version) setSnapshotVersion(created.snapshot_version);
          setSandboxOut(null);
          hasAutoSelectedRef.current = true;
          switchTab("editor");
          setLineageRefreshKey((k) => k + 1);
          setPublishGuardOpen(true);
          void Promise.all([loadRulesPage(), loadMetadata()]);
        }}
        onOpenAiAuthoring={() => switchTab("ai_authoring")}
        onCreateBlankExpert={(rc) => {
          const blank = makeBlankRule(rc || { rule_tier: "hospital" });
          setRuleForm(blank);
          setIsDraftSession(true);
          setJsonText(JSON.stringify(blank.ast_payload, null, 2));
          setSandboxOut(null);
          hasAutoSelectedRef.current = true;
          switchTab("editor");
          notify("已新建空白 AST 草稿（专家模式）");
        }}
        onNotify={notify}
      />

      <PublishDiffGuardModal
        open={publishGuardOpen}
        ruleForm={ruleForm}
        busyPublish={busy === "publish"}
        onClose={() => setPublishGuardOpen(false)}
        onConfirmPublish={confirmPublishWithSave}
        onJumpToScope={focusScopeBindings}
        onJumpToVerify={() => setReplayOpen(true)}
      />

      <OrgRuleGovernanceDrawer
        open={orgGovOpen}
        rule={ruleForm}
        onClose={() => setOrgGovOpen(false)}
        onSaved={(text) => {
          notify(text);
          void loadRulesPage();
          if (ruleForm.id) void selectRuleById(ruleForm.id);
        }}
      />

      <SingleRuleExportModal
        open={singleExportOpen}
        ruleCode={ruleForm.rule_code}
        ruleName={ruleForm.rule_name}
        onClose={() => setSingleExportOpen(false)}
        onExported={(text) => notify(text)}
      />

      <SingleRuleImportModal
        open={singleImportOpen}
        onClose={() => setSingleImportOpen(false)}
        onImported={(rid, rcode, openSandbox) => {
          notify(`已成功导入规则 ${rcode}`);
          void Promise.all([loadRulesPage(), loadMetadata()]);
          void selectRuleById(rid);
          if (openSandbox) {
            setDrawerOpen(true);
          }
        }}
      />
    </div>
  );
};
