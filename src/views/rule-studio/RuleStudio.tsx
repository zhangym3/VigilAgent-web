import React, { useCallback, useEffect, useRef, useState } from "react";
import { History, Plus, Upload, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { ExtensionSlot } from "../../shell/ExtensionSlot";
import { WikiCitationDrawer } from "../../components/WikiCitationDrawer";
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
  makeBlankRule
} from "./ruleTypes";
import {
  INITIAL_SANDBOX_DRAFT,
  LiveSandboxDrawer,
  SandboxDraftState,
  SandboxVerifyTab,
  buildSandboxContext
} from "./SandboxReplayPanel";

type StudioTab = "editor" | "ai_authoring" | "terms" | "indicators";

export const RuleStudio: React.FC<{
  focusRuleId?: number;
  focusWikiPageId?: number;
  initialTab?: StudioTab;
  onSubTabChange?: (tab: StudioTab) => void;
  onOpenWiki?: (pageId: number) => void;
  onOpenModuleHub?: () => void;
  onOpenSettings?: (subMode: "audit_policy") => void;
  onOpenRegionPacks?: () => void;
}> = ({ focusRuleId, focusWikiPageId, initialTab, onSubTabChange, onOpenWiki, onOpenModuleHub, onOpenRegionPacks }) => {
  const [wikiDrawerPageId, setWikiDrawerPageId] = useState<number | null>(null);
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
  const [scopeHighlighted, setScopeHighlighted] = useState(false);
  const scopePaneRef = useRef<HTMLDivElement | null>(null);
  const scopeHighlightTimerRef = useRef<number | null>(null);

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
    setScopeHighlighted(true);
    if (scopeHighlightTimerRef.current) window.clearTimeout(scopeHighlightTimerRef.current);
    scopeHighlightTimerRef.current = window.setTimeout(() => setScopeHighlighted(false), 2200);
    notify("请在右侧「适用范围与编码绑定」添加项目、分类或接口绑定");
    window.requestAnimationFrame(() => {
      const pane = scopePaneRef.current;
      pane?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const target = pane?.querySelector<HTMLElement>('[data-binding-input="true"]');
      if (target) {
        target.scrollIntoView({ behavior: "smooth", block: "center" });
        target.focus();
      }
    });
  }, [notify]);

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
      }>("/api/v1/rules/categories"),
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
      setRules(res.items || []);
      setRulesTotal(res.total || 0);
      return res.items || [];
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载规则列表失败", true);
      return [];
    } finally {
      setLoadingRules(false);
    }
  }, [page, keyword, statusFilter, categoryFilter, bindingTypeFilter, missingOnly, notify]);

  const selectRuleById = useCallback(
    async (id: number, shouldSwitchToEditor = true) => {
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
        setRuleForm(normalized);
        setJsonText(JSON.stringify(normalized.ast_payload, null, 2));
        setSandboxOut(null);
        setViewMode("visual");
        if (shouldSwitchToEditor) switchTab("editor");
        setLineageRefreshKey((k) => k + 1);
      } catch (e) {
        notify(e instanceof Error ? e.message : "读取规则详情失败", true);
      }
    },
    [notify, switchTab]
  );

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    if (focusRuleId) {
      setActiveTab("editor");
      void selectRuleById(focusRuleId, false);
      return;
    }
    if (focusWikiPageId) {
      setActiveTab("ai_authoring");
      return;
    }
    const targetTab: StudioTab = initialTab || "editor";
    setActiveTab(targetTab);
    if (targetTab === "editor" && !hasAutoSelectedRef.current && !ruleForm.id && !ruleForm.rule_name && !ruleForm.rule_code) {
      void loadRulesPage().then((items) => {
        if (items.length > 0 && !hasAutoSelectedRef.current) {
          void selectRuleById(items[0].id, false);
        }
      });
    }
  }, [focusRuleId, focusWikiPageId, initialTab]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activeTab !== "editor") return;
    const t = window.setTimeout(() => {
      void loadRulesPage();
    }, 180);
    return () => window.clearTimeout(t);
  }, [activeTab, page, keyword, statusFilter, categoryFilter, bindingTypeFilter, missingOnly]); // eslint-disable-line react-hooks/exhaustive-deps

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
    if (!ruleForm.id) {
      await saveRule(status);
      return;
    }
    setBusy("status");
    try {
      const res = await apiFetch<{ status: string; snapshot_version: number }>(
        `/api/v1/rules/${ruleForm.id}/status`,
        { method: "POST", body: JSON.stringify({ status }) }
      );
      setRuleForm((prev) => ({ ...prev, status: res.status as RuleDetail["status"] }));
      setSnapshotVersion(res.snapshot_version);
      const baseMsg = `规则已切换为「${status === "verified" ? "生效" : status === "disabled" ? "停用" : "草稿"}」(v${res.snapshot_version})`;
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
    setBusy("delete");
    try {
      await apiFetch(`/api/v1/rules/${ruleForm.id}`, { method: "DELETE" });
      const blank = makeBlankRule({ rule_tier: "hospital" });
      setRuleForm(blank);
      setJsonText(JSON.stringify(blank.ast_payload, null, 2));
      setSandboxOut(null);
      notify("已删除草稿/停用规则");
      await Promise.all([loadRulesPage(), loadMetadata()]);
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
              ? `需转事中复核 (UNKNOWN，${res.elapsed_us}µs)${firstUnknown ? ` · ${firstUnknown.label}：${firstUnknown.reason}` : ""}`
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
    <div className="va-page-fill">
      {/* Inline Toast Feedback */}
      {(msg || err) && (
        <div
          className="va-card"
          style={{
            padding: "8px 14px",
            fontSize: 12.5,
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
          <RuleMetaHeader
            ruleForm={ruleForm}
            categories={categories}
            visitScopeOptions={visitScopeOptions}
            patientScopeOptions={patientScopeOptions}
            busy={busy}
            snapshotVersion={snapshotVersion}
            onReloadEngine={() => void reloadEngine()}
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
            onOpenReplay={() => setReplayOpen(true)}
            onJumpToScope={focusScopeBindings}
            onOpenWikiDrawer={(pid) => setWikiDrawerPageId(pid)}
            onSyncWikiVersion={() => void saveRule(undefined, { syncToLatestWikiVersion: true })}
            onOpenOrgGovernance={() => setOrgGovOpen(true)}
            onExportRule={() => setSingleExportOpen(true)}
            onOpenRegionPacks={onOpenRegionPacks}
            regionPacks={regionPacks}
            onChangeRegionPack={(n) => void changeRuleRegionPack(n)}
          />

          <div className="va-rs-layout">
            {/* Col 1: New Rule CTA + Rule Sidebar + Linked Wiki Slot */}
            <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0, height: "100%", minHeight: 0, overflow: "hidden" }}>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="va-btn va-btn-soft"
                  style={{ flex: 1, height: 34, borderRadius: 10 }}
                  onClick={() => setWizardOpen(true)}
                >
                  <Plus size={14} /> 新建规则向导
                </button>
                <button
                  type="button"
                  className="va-btn"
                  style={{ height: 34, borderRadius: 10, padding: "0 10px" }}
                  onClick={() => setSingleImportOpen(true)}
                  title="导入单条规则 (.vrule.json / .vpkg.zip)"
                >
                  <Upload size={13} /> 导入
                </button>
              </div>
              {missingTermsTotal > 0 && (
                <button
                  type="button"
                  className="va-pill va-pill-red"
                  style={{ cursor: "pointer", justifyContent: "center", width: "100%" }}
                  onClick={() => {
                    setMissingOnly(true);
                    setPage(1);
                  }}
                >
                  ⚠ 待修断链 {missingTermsTotal} 处
                </button>
              )}
              <RuleSidebar
                rules={rules}
                total={rulesTotal}
                page={page}
                pageSize={pageSize}
                loading={loadingRules}
                selectedRuleId={ruleForm.id}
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
              <ExtensionSlot provider="wiki" hostLabel="合规规则引擎" title="政策Wiki" onGoModuleHub={onOpenModuleHub}>
                <div style={{ fontSize: 12, color: "#065F46", fontWeight: 600 }}>
                  {ruleForm.source_wiki_page_id ? `已关联政策 Wiki #${ruleForm.source_wiki_page_id}` : "可在规则血缘中绑定依据政策"}
                </div>
                {ruleForm.source_wiki_page_id && (
                  <button
                    type="button"
                    onClick={() => setWikiDrawerPageId(ruleForm.source_wiki_page_id!)}
                    style={{ border: 0, background: "transparent", padding: 0, textAlign: "left", color: "#047857", fontSize: 11.5, fontWeight: 700, cursor: "pointer" }}
                  >
                    查看关联政策原文 →
                  </button>
                )}
              </ExtensionSlot>
            </div>

            {/* Right Wide Split: AST Logic (left) + Scope & Bindings (right) */}
            <div className="va-rs-split">
              {/* Pane 1: AST Logic & Lineage */}
              <div
                className="va-card"
                style={{
                  padding: 12,
                  minWidth: 0,
                  height: "100%",
                  minHeight: 0,
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <strong style={{ fontSize: 13.5, color: "#0F172A" }}>AST 判定逻辑与血缘</strong>
                    <span className="va-pill va-pill-indigo" style={{ fontSize: 10.5 }}>Kleene 三值逻辑</span>
                    {missCnt > 0 && <span className="va-pill va-pill-red" style={{ fontSize: 10.5 }}>断链 {missCnt}</span>}
                  </div>
                  <span style={{ fontSize: 11, color: "#64748B" }}>热更新 L1 快照</span>
                </div>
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
                <RuleLineagePanel
                  ruleId={ruleForm.id}
                  refreshKey={lineageRefreshKey}
                  onOpenIndicatorManager={() => setIndManagerOpen(true)}
                  onOpenWikiDrawer={(pid) => setWikiDrawerPageId(pid)}
                  onNotify={notify}
                />
              </div>

              {/* Pane 2: Scope & Bindings */}
              <div
                ref={scopePaneRef}
                className="va-card"
                style={{
                  padding: 12,
                  minWidth: 0,
                  height: "100%",
                  minHeight: 0,
                  overflowY: "auto",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  transition: "border-color 0.2s ease, box-shadow 0.2s ease",
                  ...(scopeHighlighted
                    ? { borderColor: "#4F46E5", boxShadow: "0 0 0 3px rgba(79, 70, 229, 0.28)" }
                    : {})
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 13.5, color: "#0F172A" }}>适用范围与编码绑定</strong>
                  <span className="va-pill va-pill-slate" style={{ fontSize: 10.5 }}>已绑定 {bindTotal} 项</span>
                </div>
                <RuleBindingPanel
                  ruleForm={ruleForm}
                  categories={categories}
                  interfaces={interfaces}
                  visitScopeOptions={visitScopeOptions}
                  patientScopeOptions={patientScopeOptions}
                  onRuleChange={setRuleForm}
                  onNotify={notify}
                  onCountsChanged={handleBindingCountsChanged}
                />
              </div>
            </div>
          </div>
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
