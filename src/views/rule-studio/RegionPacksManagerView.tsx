import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  FolderTree,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { RuleCreateWizardModal } from "./RuleCreateWizardModal";
import { RegionPackTreeSelect } from "./RegionPackTreeSelect";
import {
  RegionPackExportModal,
  RegionPackInstallModal
} from "./RegionPackPortabilityModals";
import {
  ActiveRegionPackEntry,
  ActiveRegionPacksSummary,
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  IndicatorItem,
  InterfaceOption,
  RULE_TIER_META,
  RegionPackItem,
  RegionPackTier,
  RuleCategoryNode,
  RuleDetail,
  RuleSummary,
  RuleTier,
  ScopeOption,
  makeBlankRule
} from "./ruleTypes";

interface RegionPacksManagerViewProps {
  onOpenRule: (ruleId: number) => void;
  onOpenGroups: () => void;
  onOpenExchange: () => void;
  onOpenAiAuthoring?: () => void;
}

export const RegionPacksManagerView: React.FC<RegionPacksManagerViewProps> = ({
  onOpenRule,
  onOpenGroups,
  onOpenExchange,
  onOpenAiAuthoring
}) => {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const rulesSectionRef = useRef<HTMLDivElement | null>(null);

  // Active stack + pack registry state
  const [packs, setPacks] = useState<RegionPackItem[]>([]);
  const [tierSummary, setTierSummary] = useState<
    Record<string, { total: number; verified: number; group_count: number }>
  >({});
  const [provStack, setProvStack] = useState<ActiveRegionPackEntry[]>([]);
  const [cityStack, setCityStack] = useState<ActiveRegionPackEntry[]>([]);
  const [legacyPolicy, setLegacyPolicy] = useState("treat_as_national");
  const [inheritPrimary, setInheritPrimary] = useState(true);
  const [inheritSource, setInheritSource] = useState("self");
  const [hospitalAdmdvs, setHospitalAdmdvs] = useState("");
  const [snapshotVersion, setSnapshotVersion] = useState<number | null>(null);
  const [updatedReason, setUpdatedReason] = useState("");
  const [overriddenCount, setOverriddenCount] = useState(0);
  const [drgHints, setDrgHints] = useState<
    Array<{ pack_code: string; pack_name: string; default_drg_version: string }>
  >([]);
  const [cityProvFilter, setCityProvFilter] = useState<string>("__selected__");

  // Registry filter + tree expand state + Create/Edit modal
  const [packTierTab, setPackTierTab] = useState<"" | "hospital" | RegionPackTier>("");
  const [collapsedProvs, setCollapsedProvs] = useState<Record<string, boolean>>({});
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [editingPack, setEditingPack] = useState<RegionPackItem | null>(null);
  const [pfCode, setPfCode] = useState("");
  const [pfName, setPfName] = useState("");
  const [pfTier, setPfTier] = useState<RegionPackTier>("city");
  const [pfAdmdvs, setPfAdmdvs] = useState("");
  const [pfParent, setPfParent] = useState("");
  const [pfDrg, setPfDrg] = useState("");
  const [pfDesc, setPfDesc] = useState("");
  const [pfStatus, setPfStatus] = useState<"active" | "archived">("active");

  // Portability modals (export / install)
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportInitialCodes, setExportInitialCodes] = useState<string[]>([]);
  const [installModalOpen, setInstallModalOpen] = useState(false);

  // Section 3: Rules browser & batch tier assignment
  const [ruleTierFilter, setRuleTierFilter] = useState<"" | RuleTier>("");
  const [rulePackFilter, setRulePackFilter] = useState("");
  const [ruleCategoryFilter, setRuleCategoryFilter] = useState("");
  const [includeChildPacks, setIncludeChildPacks] = useState(false);
  const [ruleStatusFilter, setRuleStatusFilter] = useState("");
  const [ruleKeyword, setRuleKeyword] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [treePanelOpen, setTreePanelOpen] = useState(true);
  const [filterTreeTab, setFilterTreeTab] = useState<"pack" | "category">("pack");
  const [packTreeSearch, setPackTreeSearch] = useState("");
  const [catTreeSearch, setCatTreeSearch] = useState("");
  const [collapsedFilterProvs, setCollapsedFilterProvs] = useState<Record<string, boolean>>({});
  const [collapsedFilterCats, setCollapsedFilterCats] = useState<Record<string, boolean>>({});
  const [ruleCategories, setRuleCategories] = useState<RuleCategoryNode[]>([]);
  const [uncategorizedRulesCount, setUncategorizedRulesCount] = useState(0);
  const [totalAllRulesCount, setTotalAllRulesCount] = useState(0);
  const [rulePage, setRulePage] = useState(1);
  const rulePageSize = 20;
  const [rules, setRules] = useState<RuleSummary[]>([]);
  const [rulesTotal, setRulesTotal] = useState(0);
  const [loadingRules, setLoadingRules] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Batch bar target
  const [batchTier, setBatchTier] = useState<RuleTier>("province");
  const [batchPack, setBatchPack] = useState("");
  const [batchLock, setBatchLock] = useState<"" | "lock" | "unlock">("");
  const [batchNonLocal, setBatchNonLocal] = useState<"" | "skip" | "keep">("");

  // Single-rule tier config modal
  const [singleRule, setSingleRule] = useState<RuleSummary | null>(null);
  const [srTier, setSrTier] = useState<RuleTier>("national");
  const [srPack, setSrPack] = useState("");
  const [srOverrideCode, setSrOverrideCode] = useState("");
  const [srLocked, setSrLocked] = useState(false);
  const [srSkipNonLocal, setSrSkipNonLocal] = useState(false);

  // Rule Create Wizard modal (pre-filled with tier & pack)
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardLoaded, setWizardLoaded] = useState(false);
  const [wizardCategories, setWizardCategories] = useState<RuleCategoryNode[]>([]);
  const [wizardInterfaces, setWizardInterfaces] = useState<InterfaceOption[]>([]);
  const [wizardVisitScopes, setWizardVisitScopes] = useState<ScopeOption[]>(DEFAULT_VISIT_SCOPES);
  const [wizardPatientScopes, setWizardPatientScopes] = useState<ScopeOption[]>(DEFAULT_PATIENT_SCOPES);
  const [wizardIndicators, setWizardIndicators] = useState<IndicatorItem[]>([]);
  const [wizardDefaultRegion, setWizardDefaultRegion] = useState<{
    rule_tier: RuleTier;
    region_pack?: string | null;
    pack_name?: string | null;
  }>({ rule_tier: "national" });

  const openCreateRuleWizard = useCallback(
    async (region: { rule_tier: RuleTier; region_pack?: string | null; pack_name?: string | null }) => {
      setWizardDefaultRegion(region);
      setWizardOpen(true);
      if (wizardLoaded) return;
      try {
        const [fSettled, cSettled, iSettled] = await Promise.allSettled([
          apiFetch<{
            interfaces?: InterfaceOption[];
            visit_scope_options?: ScopeOption[];
            patient_scope_options?: ScopeOption[];
          }>("/api/v1/rules/features"),
          apiFetch<{ categories: RuleCategoryNode[] }>("/api/v1/rules/categories"),
          apiFetch<{ items: IndicatorItem[] }>("/api/v1/rules/indicators?limit=1000")
        ]);
        if (fSettled.status === "fulfilled") {
          if (fSettled.value.interfaces?.length) setWizardInterfaces(fSettled.value.interfaces);
          if (fSettled.value.visit_scope_options?.length) setWizardVisitScopes(fSettled.value.visit_scope_options);
          if (fSettled.value.patient_scope_options?.length) setWizardPatientScopes(fSettled.value.patient_scope_options);
        }
        if (cSettled.status === "fulfilled") {
          setWizardCategories(cSettled.value.categories || []);
        }
        if (iSettled.status === "fulfilled") {
          setWizardIndicators(iSettled.value.items || []);
        }
        setWizardLoaded(true);
      } catch {
        // Non-fatal: wizard keeps fallback defaults
      }
    },
    [wizardLoaded]
  );

  const handleCreateBlankInPack = async (regionConfig?: {
    rule_tier: RuleTier;
    region_pack?: string | null;
  }) => {
    const blank = makeBlankRule(regionConfig || wizardDefaultRegion);
    try {
      const created = await apiFetch<RuleDetail>("/api/v1/rules", {
        method: "POST",
        body: JSON.stringify({
          rule_code: blank.rule_code,
          rule_name: blank.rule_name,
          category_code: blank.category_code || null,
          rule_track: blank.rule_track,
          rule_kind: blank.rule_kind,
          severity: blank.severity,
          status: "draft",
          visit_scopes: blank.visit_scopes,
          patient_scopes: blank.patient_scopes,
          effective_from: blank.effective_from,
          effective_to: blank.effective_to,
          ast_payload: blank.ast_payload,
          action_config: blank.action_config,
          bindings: []
        })
      });
      notify(`已创建空白草稿规则 [${created.rule_code}]`);
      await Promise.all([loadPacksAndStack(), loadRules()]);
      if (created.id) onOpenRule(created.id);
    } catch (e) {
      notify(e instanceof Error ? e.message : "创建空白规则失败", true);
    }
  };

  const notify = useCallback((text: string, isErr = false) => {
    if (isErr) {
      setErr(text);
      setMsg("");
    } else {
      setMsg(text);
      setErr("");
    }
  }, []);

  const loadPacksAndStack = useCallback(async () => {
    try {
      const [pRes, aRes, cRes] = await Promise.all([
        apiFetch<{
          packs: RegionPackItem[];
          tier_summary: Record<string, { total: number; verified: number; group_count: number }>;
        }>("/api/v1/rules/region-packs"),
        apiFetch<ActiveRegionPacksSummary>("/api/v1/rules/region-packs/active"),
        apiFetch<{
          total_rules?: number;
          uncategorized_count?: number;
          categories?: RuleCategoryNode[];
        }>("/api/v1/rules/categories").catch(() => null)
      ]);
      setPacks(pRes.packs || []);
      setTierSummary(pRes.tier_summary || {});
      setProvStack(aRes.province_packs || []);
      setCityStack(aRes.city_packs || []);
      setLegacyPolicy(aRes.legacy_untagged_policy || "treat_as_national");
      setInheritPrimary(aRes.inherit_from_primary ?? true);
      setInheritSource(aRes.inheritance_source || "self");
      setHospitalAdmdvs(aRes.hospital_admdvs || "");
      setSnapshotVersion(aRes.snapshot_version ?? null);
      setOverriddenCount(Object.keys(aRes.overridden_rule_codes || {}).length);
      if (cRes) {
        const cats = cRes.categories || [];
        setRuleCategories(cats);
        setWizardCategories(cats);
        setUncategorizedRulesCount(cRes.uncategorized_count || 0);
        setTotalAllRulesCount(cRes.total_rules || 0);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载地区规则包失败", true);
    }
  }, [notify]);

  const loadRules = useCallback(async () => {
    setLoadingRules(true);
    try {
      const qs = new URLSearchParams({
        limit: String(rulePageSize),
        offset: String((rulePage - 1) * rulePageSize)
      });
      if (ruleTierFilter) qs.set("rule_tier", ruleTierFilter);
      if (rulePackFilter) qs.set("region_pack", rulePackFilter);
      if (ruleTierFilter === "province" && rulePackFilter && includeChildPacks) {
        qs.set("include_child_packs", "true");
      }
      if (ruleCategoryFilter) qs.set("category_code", ruleCategoryFilter);
      if (ruleStatusFilter) qs.set("status", ruleStatusFilter);
      if (appliedKeyword.trim()) qs.set("keyword", appliedKeyword.trim());
      const res = await apiFetch<{ total: number; items: RuleSummary[] }>(`/api/v1/rules?${qs.toString()}`);
      setRules(res.items || []);
      setRulesTotal(res.total || 0);
      setSelectedIds([]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载规则列表失败", true);
    } finally {
      setLoadingRules(false);
    }
  }, [rulePage, ruleTierFilter, rulePackFilter, includeChildPacks, ruleCategoryFilter, ruleStatusFilter, appliedKeyword, notify]);

  useEffect(() => {
    void loadPacksAndStack();
  }, [loadPacksAndStack]);

  useEffect(() => {
    void loadRules();
  }, [loadRules]);

  const moveItem = (
    list: ActiveRegionPackEntry[],
    idx: number,
    dir: -1 | 1,
    setter: (next: ActiveRegionPackEntry[]) => void
  ) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setter(copy);
  };

  const toggleStackPack = (tier: RegionPackTier, pack: RegionPackItem) => {
    const cur = tier === "province" ? provStack : cityStack;
    const setter = tier === "province" ? setProvStack : setCityStack;
    if (cur.some((x) => x.pack_code === pack.pack_code)) {
      setter(cur.filter((x) => x.pack_code !== pack.pack_code));
    } else {
      setter([
        ...cur,
        {
          pack_code: pack.pack_code,
          pack_name: pack.pack_name,
          tier,
          admdvs: pack.admdvs || "",
          mode: "enforce"
        }
      ]);
    }
  };

  const saveActiveStack = async () => {
    setBusy("save_active");
    try {
      const res = await apiFetch<{
        snapshot_version: number;
        active_rule_count: number;
        overridden_rule_count: number;
        active_group_count: number;
        drg_version_hints: Array<{ pack_code: string; pack_name: string; default_drg_version: string }>;
      }>("/api/v1/rules/region-packs/active", {
        method: "PUT",
        body: JSON.stringify({
          province_packs: provStack.map((x) => ({ pack_code: x.pack_code, mode: "enforce" })),
          city_packs: cityStack.map((x) => ({ pack_code: x.pack_code, mode: "enforce" })),
          legacy_untagged_policy: legacyPolicy,
          inherit_from_primary: inheritPrimary,
          updated_reason: updatedReason.trim()
        })
      });
      setDrgHints(res.drg_version_hints || []);
      setSnapshotVersion(res.snapshot_version);
      setOverriddenCount(res.overridden_rule_count || 0);
      setUpdatedReason("");
      notify(
        `已更新四级生效栈 → 快照 v${res.snapshot_version}（生效规则 ${res.active_rule_count} 条，覆写抑制 ${res.overridden_rule_count} 条，生效分组 ${res.active_group_count} 组）`
      );
      await Promise.all([loadPacksAndStack(), loadRules()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存生效地区包失败", true);
    } finally {
      setBusy("");
    }
  };

  const openCreatePack = (preset?: { tier?: RegionPackTier; parent_pack_code?: string }) => {
    const nextTier: RegionPackTier =
      preset?.tier || (packTierTab === "province" || packTierTab === "city" ? packTierTab : "province");
    setEditingPack(null);
    setPfCode("");
    setPfName("");
    setPfTier(nextTier);
    setPfAdmdvs("");
    setPfParent(nextTier === "city" ? preset?.parent_pack_code || "" : "");
    setPfDrg("");
    setPfDesc("");
    setPfStatus("active");
    setPackModalOpen(true);
  };

  const openEditPack = (p: RegionPackItem) => {
    setEditingPack(p);
    setPfCode(p.pack_code);
    setPfName(p.pack_name);
    setPfTier(p.tier);
    setPfAdmdvs(p.admdvs || "");
    setPfParent(p.parent_pack_code || "");
    setPfDrg(p.default_drg_version || "");
    setPfDesc(p.description || "");
    setPfStatus(p.status);
    setPackModalOpen(true);
  };

  const savePackModal = async () => {
    if (!pfName.trim() || (!editingPack && !pfCode.trim())) {
      notify("请填写地区包编码与名称", true);
      return;
    }
    setBusy("save_pack");
    try {
      if (editingPack) {
        await apiFetch(`/api/v1/rules/region-packs/${encodeURIComponent(editingPack.pack_code)}`, {
          method: "PUT",
          body: JSON.stringify({
            pack_name: pfName.trim(),
            admdvs: pfAdmdvs.trim(),
            parent_pack_code: pfParent.trim().toUpperCase() || null,
            default_drg_version: pfDrg.trim() || null,
            description: pfDesc.trim(),
            status: pfStatus
          })
        });
        notify(`已更新地区包「${pfName.trim()}」`);
      } else {
        await apiFetch("/api/v1/rules/region-packs", {
          method: "POST",
          body: JSON.stringify({
            pack_code: pfCode.trim().toUpperCase(),
            pack_name: pfName.trim(),
            tier: pfTier,
            admdvs: pfAdmdvs.trim(),
            parent_pack_code: pfParent.trim().toUpperCase() || null,
            default_drg_version: pfDrg.trim() || null,
            description: pfDesc.trim(),
            status: pfStatus
          })
        });
        notify(`已新增地区包「${pfName.trim()}」`);
      }
      setPackModalOpen(false);
      await loadPacksAndStack();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存地区包失败", true);
    } finally {
      setBusy("");
    }
  };

  const deletePack = async (code: string) => {
    setBusy(`del_${code}`);
    try {
      await apiFetch(`/api/v1/rules/region-packs/${encodeURIComponent(code)}`, { method: "DELETE" });
      notify(`已删除地区包 ${code}`);
      if (rulePackFilter === code) {
        setRulePackFilter("");
        setIncludeChildPacks(false);
      }
      await loadPacksAndStack();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除地区包失败", true);
    } finally {
      setBusy("");
    }
  };

  const jumpToPackRules = (p: RegionPackItem) => {
    setRuleTierFilter(p.tier);
    setRulePackFilter(p.pack_code);
    setIncludeChildPacks(false);
    setRulePage(1);
    setTreePanelOpen(true);
    setFilterTreeTab("pack");
    if (p.tier === "city" && p.parent_pack_code) {
      setCollapsedFilterProvs((prev) => ({ ...prev, [p.parent_pack_code!]: false }));
    }
    window.setTimeout(() => {
      rulesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const applyBatchAssign = async () => {
    if (selectedIds.length === 0) return;
    if ((batchTier === "province" || batchTier === "city") && !batchPack) {
      notify("划归省份/地市层时必须选择目标地区包", true);
      return;
    }
    setBusy("batch_assign");
    try {
      const body: Record<string, unknown> = {
        rule_ids: selectedIds,
        rule_tier: batchTier,
        region_pack: batchTier === "province" || batchTier === "city" ? batchPack : null
      };
      if (batchLock === "lock") body.lock_against_override = true;
      if (batchLock === "unlock") body.lock_against_override = false;
      if (batchNonLocal === "skip") body.skip_for_non_local_patient = true;
      if (batchNonLocal === "keep") body.skip_for_non_local_patient = false;
      const res = await apiFetch<{ updated_count: number; snapshot_version: number }>(
        "/api/v1/rules/batch-tier-assign",
        { method: "POST", body: JSON.stringify(body) }
      );
      setSnapshotVersion(res.snapshot_version);
      notify(`已批量划归 ${res.updated_count} 条规则至「${RULE_TIER_META[batchTier].label}」${batchPack && (batchTier === "province" || batchTier === "city") ? ` · ${batchPack}` : ""}（快照 v${res.snapshot_version}）`);
      await Promise.all([loadPacksAndStack(), loadRules()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量划归失败", true);
    } finally {
      setBusy("");
    }
  };

  const openSingleRuleModal = (r: RuleSummary) => {
    const rt: RuleTier = r.rule_tier || "national";
    setSingleRule(r);
    setSrTier(rt);
    setSrPack(r.region_pack || "");
    setSrOverrideCode(r.overrides_rule_code || "");
    setSrLocked(Boolean(r.lock_against_override));
    setSrSkipNonLocal(Boolean(r.skip_for_non_local_patient));
  };

  const quickAssignRulePack = async (r: RuleSummary, val: string) => {
    const [rt, rp] = val.split("::");
    const nt: RuleTier =
      rt === "province" || rt === "city" || rt === "national" ? rt : "hospital";
    const np = nt === "province" || nt === "city" ? rp || null : null;
    if ((nt === "province" || nt === "city") && !np) {
      notify("省份/地市包必须指定具体地区包", true);
      return;
    }
    setBusy(`qassign_${r.id}`);
    try {
      const res = await apiFetch<{ snapshot_version: number }>(
        "/api/v1/rules/batch-tier-assign",
        {
          method: "POST",
          body: JSON.stringify({
            rule_ids: [r.id],
            rule_tier: nt,
            region_pack: np
          })
        }
      );
      setSnapshotVersion(res.snapshot_version);
      const label =
        nt === "hospital"
          ? "院内"
          : nt === "national"
            ? "国家通用"
            : packs.find((p) => p.pack_code === np)?.pack_name || np || nt;
      notify(`已将 [${r.rule_code}] 划归至「${label}」（快照 v${res.snapshot_version}）`);
      await Promise.all([loadPacksAndStack(), loadRules()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "修改规则归属包失败", true);
    } finally {
      setBusy("");
    }
  };

  const saveSingleRuleConfig = async () => {
    if (!singleRule) return;
    if ((srTier === "province" || srTier === "city") && !srPack) {
      notify("省份/地市层规则必须指定所属地区包", true);
      return;
    }
    setBusy("single_assign");
    try {
      const res = await apiFetch<{ snapshot_version: number }>(
        "/api/v1/rules/batch-tier-assign",
        {
          method: "POST",
          body: JSON.stringify({
            rule_ids: [singleRule.id],
            rule_tier: srTier,
            region_pack: srTier === "province" || srTier === "city" ? srPack : null,
            overrides_rule_code: srOverrideCode.trim(),
            lock_against_override: srLocked,
            skip_for_non_local_patient: srSkipNonLocal
          })
        }
      );
      setSnapshotVersion(res.snapshot_version);
      setSingleRule(null);
      notify(`已更新规则 [${singleRule.rule_code}] 的层级与地区覆盖配置（快照 v${res.snapshot_version}）`);
      await Promise.all([loadPacksAndStack(), loadRules()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "更新规则层级失败", true);
    } finally {
      setBusy("");
    }
  };

  const packTree = useMemo(() => {
    const bySort = (a: RegionPackItem, b: RegionPackItem) =>
      (a.sort_order ?? 100) - (b.sort_order ?? 100) || a.pack_code.localeCompare(b.pack_code);
    const provinces = packs.filter((p) => p.tier === "province").sort(bySort);
    const provCodeSet = new Set(provinces.map((p) => p.pack_code));
    const provNameMap = new Map(provinces.map((p) => [p.pack_code, p.pack_name]));
    const childrenByProv = new Map<string, RegionPackItem[]>();
    const orphanCities: RegionPackItem[] = [];
    for (const c of packs.filter((p) => p.tier === "city").sort(bySort)) {
      const parent = c.parent_pack_code || "";
      if (parent && provCodeSet.has(parent)) {
        const list = childrenByProv.get(parent) || [];
        list.push(c);
        childrenByProv.set(parent, list);
      } else {
        orphanCities.push(c);
      }
    }
    const allCities = packs.filter((p) => p.tier === "city").sort(bySort);
    return { provinces, provNameMap, childrenByProv, orphanCities, allCities };
  }, [packs]);

  const toggleProvExpand = (code: string) => {
    setCollapsedProvs((prev) => ({ ...prev, [code]: !prev[code] }));
  };

  const allProvsCollapsed =
    packTree.provinces.length > 0 &&
    packTree.provinces.every((pr) => Boolean(collapsedProvs[pr.pack_code]));

  const toggleAllProvs = () => {
    if (allProvsCollapsed) {
      setCollapsedProvs({});
    } else {
      const next: Record<string, boolean> = {};
      for (const pr of packTree.provinces) next[pr.pack_code] = true;
      setCollapsedProvs(next);
    }
  };

  const visibleCityPacks = useMemo(() => {
    const activeCities = packTree.allCities.filter((p) => p.status === "active");
    const selectedProvCodes = new Set(provStack.map((x) => x.pack_code));
    if (selectedProvCodes.size > 0) {
      if (cityProvFilter === "__selected__") {
        return activeCities.filter((c) => c.parent_pack_code && selectedProvCodes.has(c.parent_pack_code));
      }
      if (cityProvFilter && selectedProvCodes.has(cityProvFilter)) {
        return activeCities.filter((c) => c.parent_pack_code === cityProvFilter);
      }
      return activeCities;
    }
    if (cityProvFilter && cityProvFilter !== "__selected__") {
      return activeCities.filter((c) => c.parent_pack_code === cityProvFilter);
    }
    return activeCities;
  }, [packTree.allCities, provStack, cityProvFilter]);

  const allTierTotal = useMemo(() => {
    return (
      (tierSummary.national?.total ?? 0) +
      (tierSummary.province?.total ?? 0) +
      (tierSummary.city?.total ?? 0) +
      (tierSummary.hospital?.total ?? 0)
    );
  }, [tierSummary]);

  const packSearchLow = packTreeSearch.trim().toLowerCase();
  const visibleFilterPackTree = useMemo(() => {
    const matchPack = (p: RegionPackItem) =>
      !packSearchLow ||
      (p.pack_name || "").toLowerCase().includes(packSearchLow) ||
      (p.pack_code || "").toLowerCase().includes(packSearchLow) ||
      (p.admdvs || "").toLowerCase().includes(packSearchLow);
    const matchText = (txts: string[]) =>
      !packSearchLow || txts.some((t) => t.toLowerCase().includes(packSearchLow));
    const showNational = matchText(["国家", "国家通用", "national"]);
    const showHospital = matchText(["院内", "本院", "独立包", "hospital"]);
    const provinces = packTree.provinces
      .map((prov) => {
        const allChildren = packTree.childrenByProv.get(prov.pack_code) || [];
        const provMatches = matchPack(prov);
        const matchedChildren = packSearchLow ? allChildren.filter(matchPack) : allChildren;
        if (packSearchLow && !provMatches && matchedChildren.length === 0) return null;
        return {
          prov,
          allChildren,
          children: packSearchLow
            ? provMatches && matchedChildren.length === 0
              ? allChildren
              : matchedChildren
            : allChildren
        };
      })
      .filter(
        (x): x is { prov: RegionPackItem; allChildren: RegionPackItem[]; children: RegionPackItem[] } =>
          x !== null
      );
    const orphans = packSearchLow
      ? packTree.orphanCities.filter(matchPack)
      : packTree.orphanCities;
    return { showNational, showHospital, provinces, orphans };
  }, [packTree, packSearchLow]);

  const categoryTree = useMemo(() => {
    const codeSet = new Set(ruleCategories.map((c) => c.code));
    const nodeByCode = new Map(ruleCategories.map((c) => [c.code, c]));
    const childrenByParent = new Map<string, RuleCategoryNode[]>();
    const roots: RuleCategoryNode[] = [];
    for (const c of ruleCategories) {
      if (c.parent_code && codeSet.has(c.parent_code)) {
        const list = childrenByParent.get(c.parent_code) || [];
        list.push(c);
        childrenByParent.set(c.parent_code, list);
      } else {
        roots.push(c);
      }
    }
    return { roots, childrenByParent, nodeByCode };
  }, [ruleCategories]);

  const catSearchLow = catTreeSearch.trim().toLowerCase();
  const matchedCatCodes = useMemo(() => {
    if (!catSearchLow) return null;
    const keep = new Set<string>();
    const visit = (node: RuleCategoryNode): boolean => {
      const selfHit =
        (node.name || "").toLowerCase().includes(catSearchLow) ||
        (node.code || "").toLowerCase().includes(catSearchLow);
      const children = categoryTree.childrenByParent.get(node.code) || [];
      let childHit = false;
      for (const ch of children) {
        if (visit(ch)) childHit = true;
      }
      if (selfHit || childHit) {
        keep.add(node.code);
        return true;
      }
      return false;
    };
    for (const r of categoryTree.roots) visit(r);
    return keep;
  }, [categoryTree, catSearchLow]);

  const selectedProvChildren = useMemo(() => {
    if (ruleTierFilter !== "province" || !rulePackFilter) return [];
    return packTree.childrenByProv.get(rulePackFilter) || [];
  }, [ruleTierFilter, rulePackFilter, packTree.childrenByProv]);

  const selectedProvChildRuleTotal = useMemo(
    () => selectedProvChildren.reduce((acc, c) => acc + (c.rule_count ?? 0), 0),
    [selectedProvChildren]
  );

  const allFilterProvsCollapsed =
    packTree.provinces.length > 0 &&
    packTree.provinces.every((pr) => Boolean(collapsedFilterProvs[pr.pack_code]));

  const allFilterCatsCollapsed = useMemo(() => {
    const parents = ruleCategories.filter(
      (c) => (categoryTree.childrenByParent.get(c.code) || []).length > 0
    );
    return parents.length > 0 && parents.every((c) => Boolean(collapsedFilterCats[c.code]));
  }, [ruleCategories, categoryTree.childrenByParent, collapsedFilterCats]);

  const toggleAllFilterTree = () => {
    if (filterTreeTab === "pack") {
      if (allFilterProvsCollapsed) {
        setCollapsedFilterProvs({});
      } else {
        const next: Record<string, boolean> = {};
        for (const pr of packTree.provinces) next[pr.pack_code] = true;
        setCollapsedFilterProvs(next);
      }
    } else {
      if (allFilterCatsCollapsed) {
        setCollapsedFilterCats({});
      } else {
        const next: Record<string, boolean> = {};
        for (const c of ruleCategories) {
          if ((categoryTree.childrenByParent.get(c.code) || []).length > 0) {
            next[c.code] = true;
          }
        }
        setCollapsedFilterCats(next);
      }
    }
  };

  const resetAllRuleFilters = () => {
    setRuleTierFilter("");
    setRulePackFilter("");
    setIncludeChildPacks(false);
    setRuleCategoryFilter("");
    setRuleStatusFilter("");
    setRuleKeyword("");
    setAppliedKeyword("");
    setRulePage(1);
  };

  const activeFilterChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; onClear: () => void }> = [];
    if (rulePackFilter) {
      const pName = packs.find((p) => p.pack_code === rulePackFilter)?.pack_name || rulePackFilter;
      chips.push({
        key: "pack",
        label: `地区包：${pName}${ruleTierFilter === "province" && includeChildPacks ? "（含下级地市）" : ""}`,
        onClear: () => {
          setRuleTierFilter("");
          setRulePackFilter("");
          setIncludeChildPacks(false);
          setRulePage(1);
        }
      });
    } else if (ruleTierFilter) {
      chips.push({
        key: "tier",
        label: `层级：${RULE_TIER_META[ruleTierFilter]?.label || ruleTierFilter}`,
        onClear: () => {
          setRuleTierFilter("");
          setRulePage(1);
        }
      });
    }
    if (ruleCategoryFilter) {
      const cName =
        ruleCategoryFilter === "__uncategorized__"
          ? "未分类"
          : categoryTree.nodeByCode.get(ruleCategoryFilter)?.name || ruleCategoryFilter;
      chips.push({
        key: "cat",
        label: `分类：${cName}`,
        onClear: () => {
          setRuleCategoryFilter("");
          setRulePage(1);
        }
      });
    }
    if (ruleStatusFilter) {
      const sMap: Record<string, string> = { verified: "生效中", draft: "草稿", disabled: "停用" };
      chips.push({
        key: "status",
        label: `状态：${sMap[ruleStatusFilter] || ruleStatusFilter}`,
        onClear: () => {
          setRuleStatusFilter("");
          setRulePage(1);
        }
      });
    }
    if (appliedKeyword.trim()) {
      chips.push({
        key: "kw",
        label: `关键词：${appliedKeyword.trim()}`,
        onClear: () => {
          setRuleKeyword("");
          setAppliedKeyword("");
          setRulePage(1);
        }
      });
    }
    return chips;
  }, [rulePackFilter, ruleTierFilter, includeChildPacks, ruleCategoryFilter, ruleStatusFilter, appliedKeyword, packs, categoryTree.nodeByCode]);

  const totalPages = Math.max(1, Math.ceil(rulesTotal / rulePageSize));
  const allOnPageSelected = rules.length > 0 && rules.every((r) => selectedIds.includes(r.id));

  const renderCategoryTreeNodes = (nodes: RuleCategoryNode[], depth: number): React.ReactNode[] => {
    const out: React.ReactNode[] = [];
    for (const node of nodes) {
      if (matchedCatCodes && !matchedCatCodes.has(node.code)) continue;
      const children = (categoryTree.childrenByParent.get(node.code) || []).filter(
        (ch) => !matchedCatCodes || matchedCatCodes.has(ch.code)
      );
      const hasChildren = children.length > 0;
      const isExpanded = catSearchLow ? true : !collapsedFilterCats[node.code];
      const active = ruleCategoryFilter === node.code;
      out.push(
        <div
          key={node.code}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 4,
            padding: `5px 8px 5px ${6 + depth * 14}px`,
            borderRadius: 6,
            cursor: "pointer",
            fontSize: 12,
            background: active ? "#EEF2FF" : "transparent",
            color: active ? "#3730A3" : "#1E293B",
            fontWeight: active ? 700 : 500
          }}
          onClick={() => {
            setRuleCategoryFilter(node.code);
            setRulePage(1);
          }}
        >
          {hasChildren ? (
            <button
              type="button"
              style={{
                border: 0,
                background: "transparent",
                padding: 0,
                width: 14,
                height: 14,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#64748B",
                cursor: "pointer",
                flexShrink: 0
              }}
              onClick={(e) => {
                e.stopPropagation();
                setCollapsedFilterCats((prev) => ({ ...prev, [node.code]: !prev[node.code] }));
              }}
            >
              {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
          ) : (
            <span style={{ width: 14, flexShrink: 0 }} />
          )}
          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={node.name}>
            {node.name}
          </span>
          <span
            className="tabular"
            style={{
              fontSize: 10.5,
              color: active ? "#4338CA" : "#64748B",
              background: active ? "#E0E7FF" : "#E2E8F0",
              borderRadius: 999,
              padding: "0 6px",
              flexShrink: 0
            }}
          >
            {node.rule_count ?? 0}
          </span>
        </div>
      );
      if (hasChildren && isExpanded) {
        out.push(...renderCategoryTreeNodes(children, depth + 1));
      }
    }
    return out;
  };

  const renderStackRows = (
    tier: RegionPackTier,
    list: ActiveRegionPackEntry[],
    setter: (next: ActiveRegionPackEntry[]) => void
  ) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {list.length === 0 && (
        <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "4px 2px" }}>
          未启用任何{tier === "province" ? "省级" : "地市/统筹区"}规则包
        </div>
      )}
      {list.map((item, idx) => {
        const meta = packs.find((p) => p.pack_code === item.pack_code);
        const totalCnt = meta?.rule_count ?? 0;
        const verifiedCnt = meta?.verified_rule_count ?? 0;
        const grpCnt = meta?.group_count ?? 0;
        return (
          <div
            key={item.pack_code}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 10px",
              borderRadius: 8,
              border: `1px solid ${RULE_TIER_META[tier].border}`,
              background: RULE_TIER_META[tier].bg,
              fontSize: 12
            }}
          >
            <span className="tabular" style={{ fontWeight: 700, color: RULE_TIER_META[tier].color, width: 24 }}>
              #{idx + 1}
            </span>
            <span style={{ fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {item.pack_name || item.pack_code}
              <span style={{ fontWeight: 400, color: "#64748B", marginLeft: 6, fontSize: 11 }}>
                {item.pack_code}
                {item.admdvs ? ` · ${item.admdvs}` : ""}
              </span>
            </span>
            <span
              className="tabular"
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: RULE_TIER_META[tier].color,
                background: "rgba(255,255,255,0.75)",
                border: `1px solid ${RULE_TIER_META[tier].border}`,
                borderRadius: 999,
                padding: "1px 8px",
                whiteSpace: "nowrap",
                flexShrink: 0
              }}
            >
              {totalCnt} 条（生效 {verifiedCnt}）{grpCnt > 0 ? ` · ${grpCnt} 组` : ""}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "0 5px", height: 24 }}
              disabled={idx === 0}
              onClick={() => moveItem(list, idx, -1, setter)}
              title="上移（降低优先级）"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "0 5px", height: 24 }}
              disabled={idx === list.length - 1}
              onClick={() => moveItem(list, idx, 1, setter)}
              title="下移（提高优先级）"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "0 5px", height: 24, color: "#DC2626" }}
              onClick={() => setter(list.filter((_, i) => i !== idx))}
              title="移出激活栈"
            >
              <Trash2 size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 24 }}>
      {/* Header */}
      <div
        className="card"
        style={{
          padding: "14px 16px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap"
        }}
      >
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Layers size={18} color="#4F46E5" />
            <span style={{ fontSize: 16, fontWeight: 800 }}>地区规则包与四级生效管理</span>
            {hospitalAdmdvs && (
              <span className="pill pill-indigo" style={{ fontSize: 11 }}>
                本院统筹区：{hospitalAdmdvs}
              </span>
            )}
            {snapshotVersion !== null && (
              <span className="pill pill-gray" style={{ fontSize: 11 }}>
                快照 v{snapshotVersion}
              </span>
            )}
            {inheritSource === "primary" && (
              <span className="pill pill-blue" style={{ fontSize: 11 }}>
                继承总院生效栈
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 3 }}>
            统一维护国家 / 省份 / 地市 / 本院四级规则包及激活顺序。<strong>「规则工作室」仅展示当前生效规则</strong>，无需关心地区包归属。
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setInstallModalOpen(true)}
          >
            <Upload size={12} /> 安装地区包
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setExportInitialCodes([]);
              setExportModalOpen(true);
            }}
          >
            <Download size={12} /> 导出地区包
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void Promise.all([loadPacksAndStack(), loadRules()])}>
            <RefreshCw size={12} /> 刷新
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenGroups}>
            专项分组维护 →
          </button>
          <button type="button" className="btn btn-sm" onClick={onOpenExchange}>
            数据交换导入导出 →
          </button>
        </div>
      </div>

      {/* Inline toast */}
      {(msg || err) && (
        <div
          className="card"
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
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
            onClick={() => {
              setMsg("");
              setErr("");
            }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Section 1: 4-Tier Active Stack */}
      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
        <strong style={{ fontSize: 14 }}>一、四级生效栈编排（国家 → 省份 → 地市 → 本院）</strong>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ padding: 10, borderRadius: 10, border: `1px solid ${RULE_TIER_META.national.border}`, background: RULE_TIER_META.national.bg }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: RULE_TIER_META.national.color }}>
              [1] 国家层 · 默认始终生效
            </div>
            <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>
              规则 {tierSummary.national?.total ?? 0} 条（已发布 {tierSummary.national?.verified ?? 0}）· 分组 {tierSummary.national?.group_count ?? 0} 组
            </div>
          </div>
          <div style={{ padding: 10, borderRadius: 10, border: `1px solid ${RULE_TIER_META.hospital.border}`, background: RULE_TIER_META.hospital.bg }}>
            <div style={{ fontSize: 12.5, fontWeight: 800, color: RULE_TIER_META.hospital.color }}>
              [4] 院内（独立包）· 始终生效
            </div>
            <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>
              规则 {tierSummary.hospital?.total ?? 0} 条（已发布 {tierSummary.hospital?.verified ?? 0}）· 分组 {tierSummary.hospital?.group_count ?? 0} 组 · 导出默认剥离
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div style={{ padding: 10, borderRadius: 10, border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 12.5, color: RULE_TIER_META.province.color }}>
                [2] 省份层（可多选叠加，靠后优先 · 共 {tierSummary.province?.total ?? 0} 条）
              </strong>
              <span style={{ fontSize: 11, color: "#64748B" }}>已选 {provStack.length} 个</span>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {packTree.provinces
                .filter((p) => p.status === "active")
                .map((p) => {
                  const checked = provStack.some((x) => x.pack_code === p.pack_code);
                  return (
                    <label
                      key={p.pack_code}
                      title={`共 ${p.rule_count ?? 0} 条规则（已发布 ${p.verified_rule_count ?? 0} 条）`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        borderRadius: 999,
                        fontSize: 12,
                        cursor: "pointer",
                        border: `1px solid ${checked ? RULE_TIER_META.province.color : "#CBD5E1"}`,
                        background: checked ? RULE_TIER_META.province.bg : "#FFFFFF",
                        color: checked ? RULE_TIER_META.province.color : "#334155",
                        fontWeight: checked ? 600 : 400
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStackPack("province", p)}
                      />
                      <span>{p.pack_name}</span>
                      <span
                        className="tabular"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          padding: "0 6px",
                          borderRadius: 999,
                          background: checked ? "rgba(255,255,255,0.85)" : "#F1F5F9",
                          color: checked ? RULE_TIER_META.province.color : "#64748B"
                        }}
                      >
                        {p.rule_count ?? 0} 条
                      </span>
                    </label>
                  );
                })}
            </div>
            {renderStackRows("province", provStack, setProvStack)}
          </div>

          <div style={{ padding: 10, borderRadius: 10, border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 12.5, color: RULE_TIER_META.city.color }}>
                [3] 地市/统筹区层（可多选叠加，靠后优先 · 共 {tierSummary.city?.total ?? 0} 条）
              </strong>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <select
                  className="input"
                  style={{ height: 28, padding: "0 8px", lineHeight: "normal", fontSize: 11.5, width: 155 }}
                  value={
                    provStack.length > 0
                      ? cityProvFilter === "" || cityProvFilter === "__selected__" || provStack.some((x) => x.pack_code === cityProvFilter)
                        ? cityProvFilter
                        : "__selected__"
                      : cityProvFilter === "__selected__"
                        ? ""
                        : cityProvFilter
                  }
                  onChange={(e) => setCityProvFilter(e.target.value)}
                >
                  {provStack.length > 0 ? (
                    <>
                      <option value="__selected__">已选省包下</option>
                      {provStack.map((pr) => (
                        <option key={pr.pack_code} value={pr.pack_code}>
                          仅 {pr.pack_name || pr.pack_code}
                        </option>
                      ))}
                      <option value="">全部地市包</option>
                    </>
                  ) : (
                    <>
                      <option value="">全部地市包</option>
                      {packTree.provinces
                        .filter((p) => p.status === "active")
                        .map((pr) => (
                          <option key={pr.pack_code} value={pr.pack_code}>
                            {pr.pack_name}
                          </option>
                        ))}
                    </>
                  )}
                </select>
                <span style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>已选 {cityStack.length} 个</span>
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {visibleCityPacks.length === 0 ? (
                <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>当前筛选省包下暂无地市/统筹区包</span>
              ) : (
                visibleCityPacks.map((p) => {
                  const checked = cityStack.some((x) => x.pack_code === p.pack_code);
                  return (
                    <label
                      key={p.pack_code}
                      title={`共 ${p.rule_count ?? 0} 条规则（已发布 ${p.verified_rule_count ?? 0} 条）`}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 10px",
                        borderRadius: 999,
                        fontSize: 12,
                        cursor: "pointer",
                        border: `1px solid ${checked ? RULE_TIER_META.city.color : "#CBD5E1"}`,
                        background: checked ? RULE_TIER_META.city.bg : "#FFFFFF",
                        color: checked ? RULE_TIER_META.city.color : "#334155",
                        fontWeight: checked ? 600 : 400
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStackPack("city", p)}
                      />
                      <span>{p.pack_name}</span>
                      <span
                        className="tabular"
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          padding: "0 6px",
                          borderRadius: 999,
                          background: checked ? "rgba(255,255,255,0.85)" : "#F1F5F9",
                          color: checked ? RULE_TIER_META.city.color : "#64748B"
                        }}
                      >
                        {p.rule_count ?? 0} 条
                      </span>
                    </label>
                  );
                })
              )}
            </div>
            {renderStackRows("city", cityStack, setCityStack)}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>未分类规则：</span>
            <select className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12, width: 185 }} value={legacyPolicy} onChange={(e) => setLegacyPolicy(e.target.value)}>
              <option value="treat_as_national">默认归为国家层</option>
              <option value="treat_as_hospital">默认归为本院层</option>
              <option value="inactive">暂不激活</option>
              {packs.map((p) => (
                <option key={p.pack_code} value={`pack:${p.pack_code}`}>
                  视同 {p.pack_name}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
            <input type="checkbox" checked={inheritPrimary} onChange={(e) => setInheritPrimary(e.target.checked)} />
            <span>医共体分院继承总院激活栈</span>
          </label>
          <input
            className="input"
            style={{ height: 30, padding: "0 10px", lineHeight: "normal", fontSize: 12, flex: 1, minWidth: 160 }}
            value={updatedReason}
            onChange={(e) => setUpdatedReason(e.target.value)}
            placeholder="变更原因（写入审计日志）..."
          />
          <button type="button" className="btn btn-sm btn-primary" disabled={busy === "save_active"} onClick={() => void saveActiveStack()}>
            <Save size={12} /> {busy === "save_active" ? "保存并热刷新..." : "保存生效栈并热重载"}
          </button>
        </div>

        {overriddenCount > 0 && (
          <div style={{ fontSize: 11.5, color: "#047857" }}>
            当前快照中共有 <strong>{overriddenCount}</strong> 条低层级规则被更高层级正式规则覆盖抑制。
          </div>
        )}

        {drgHints.length > 0 && (
          <div style={{ fontSize: 12, padding: "8px 10px", borderRadius: 8, background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E40AF" }}>
            提示（不会自动修改默认 DRG 版本）：所激活地区包推荐配套 DRG/DIP 版本为{" "}
            {drgHints.map((h) => `${h.pack_name}→${h.default_drg_version}`).join("；")}，请按需人工核对。
          </div>
        )}
      </div>

      {/* Section 2: Region Pack Registry Tree CRUD */}
      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 14 }}>二、规则包注册表（院内独立包 / 省包 / 地市包）</strong>
            <div style={{ display: "flex", gap: 4 }}>
              {([
                ["", "树形总览"],
                ["hospital", "院内独立包"],
                ["province", "省级包"],
                ["city", "地市/统筹区包"]
              ] as const).map(([tk, tl]) => (
                <button
                  key={tk || "all"}
                  type="button"
                  className={`btn btn-sm ${packTierTab === tk ? "btn-primary" : ""}`}
                  style={{ height: 24, fontSize: 11.5, padding: "0 10px" }}
                  onClick={() => setPackTierTab(tk)}
                >
                  {tl}
                </button>
              ))}
            </div>
            {packTierTab === "" && packTree.provinces.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 24, fontSize: 11, padding: "0 8px" }}
                onClick={toggleAllProvs}
              >
                {allProvsCollapsed ? "全部展开" : "全部收起"}
              </button>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => openCreatePack({ tier: packTierTab === "city" ? "city" : "province" })}
          >
            <Plus size={12} /> {packTierTab === "city" ? "新增地市包" : "新增省包"}
          </button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table className="table" style={{ width: "100%", fontSize: 12 }}>
            <thead>
              <tr>
                <th>地区包（省 → 市）</th>
                <th>包编码</th>
                <th>区划码</th>
                <th>配套DRG</th>
                <th>规则(生效) / 分组</th>
                <th>状态</th>
                <th style={{ textAlign: "right", width: 320 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const renderPackRow = (
                  p: RegionPackItem,
                  opts?: { isChild?: boolean; isProvInTree?: boolean; childCount?: number }
                ) => {
                  const childCount = opts?.childCount ?? 0;
                  const isCollapsed = Boolean(collapsedProvs[p.pack_code]);
                  const hasChildren = childCount > 0;
                  const canDelete =
                    !p.is_active &&
                    (p.rule_count ?? 0) === 0 &&
                    (p.group_count ?? 0) === 0 &&
                    !hasChildren;
                  const parentLabel =
                    packTierTab === "city" && p.parent_pack_code
                      ? packTree.provNameMap.get(p.parent_pack_code) || p.parent_pack_code
                      : "";
                  return (
                    <tr
                      key={p.pack_code}
                      style={opts?.isProvInTree ? { background: "#F8FAFC" } : undefined}
                    >
                      <td style={{ paddingLeft: opts?.isChild ? 34 : 10 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {opts?.isProvInTree && (
                            <button
                              type="button"
                              onClick={() => toggleProvExpand(p.pack_code)}
                              style={{
                                border: 0,
                                background: "transparent",
                                padding: 2,
                                display: "inline-flex",
                                alignItems: "center",
                                cursor: "pointer",
                                color: "#64748B"
                              }}
                              title={isCollapsed ? "展开下属市包" : "收起下属市包"}
                            >
                              {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
                            </button>
                          )}
                          {opts?.isChild && (
                            <span style={{ color: "#94A3B8", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12 }}>
                              └
                            </span>
                          )}
                          <span
                            className="pill"
                            style={{
                              fontSize: 10,
                              padding: "0 6px",
                              background: RULE_TIER_META[p.tier].bg,
                              color: RULE_TIER_META[p.tier].color,
                              border: `1px solid ${RULE_TIER_META[p.tier].border}`,
                              flexShrink: 0
                            }}
                          >
                            {RULE_TIER_META[p.tier].shortLabel}
                          </span>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              <span style={{ fontWeight: p.tier === "province" ? 700 : 600 }}>
                                {p.pack_name}
                              </span>
                              {opts?.isProvInTree && hasChildren && (
                                <span style={{ fontSize: 10.5, color: "#64748B" }}>
                                  含 {childCount} 个市包
                                </span>
                              )}
                              {parentLabel && (
                                <span style={{ fontSize: 10.5, color: "#64748B" }}>
                                  隶属：{parentLabel}
                                </span>
                              )}
                            </div>
                            {p.description && (
                              <div
                                style={{
                                  fontSize: 11,
                                  color: "#64748B",
                                  maxWidth: 300,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap"
                                }}
                              >
                                {p.description}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600, fontSize: 11.5 }}>
                        {p.pack_code}
                      </td>
                      <td style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{p.admdvs || "-"}</td>
                      <td style={{ fontSize: 11.5 }}>{p.default_drg_version || "-"}</td>
                      <td className="tabular">
                        {p.rule_count ?? 0}({p.verified_rule_count ?? 0}) / {p.group_count ?? 0}
                      </td>
                      <td>
                        {p.status === "archived" ? (
                          <span className="pill pill-gray" style={{ fontSize: 10.5 }}>已归档</span>
                        ) : p.is_active ? (
                          <span className="pill pill-green" style={{ fontSize: 10.5 }}>
                            生效中
                          </span>
                        ) : (
                          <span className="pill pill-gray" style={{ fontSize: 10.5 }}>未激活</span>
                        )}
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        {p.tier === "province" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                            onClick={() => openCreatePack({ tier: "city", parent_pack_code: p.pack_code })}
                          >
                            <Plus size={11} /> 市包
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                          onClick={() =>
                            void openCreateRuleWizard({
                              rule_tier: p.tier,
                              region_pack: p.pack_code,
                              pack_name: p.pack_name
                            })
                          }
                        >
                          <Plus size={11} /> 建规则
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                          onClick={() => jumpToPackRules(p)}
                        >
                          查看规则
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                          onClick={() => openEditPack(p)}
                        >
                          <Edit3 size={11} /> 编辑
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                          onClick={() => {
                            setExportInitialCodes([p.pack_code]);
                            setExportModalOpen(true);
                          }}
                        >
                          <Download size={11} /> 导出
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ height: 24, padding: "0 7px", fontSize: 11, color: "#DC2626" }}
                          disabled={busy === `del_${p.pack_code}` || !canDelete}
                          onClick={() => void deletePack(p.pack_code)}
                          title={
                            hasChildren
                              ? "请先移出或删除下属地市包"
                              : canDelete
                                ? "删除空闲地区包"
                                : "仅未激活且无规则/分组引用的地区包可删除"
                          }
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  );
                };

                const renderHospitalIndependentRow = () => (
                  <tr key="__HOSPITAL_PACK__" style={{ background: RULE_TIER_META.hospital.bg }}>
                    <td style={{ paddingLeft: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          className="pill"
                          style={{
                            fontSize: 10,
                            padding: "0 6px",
                            background: "#FFFFFF",
                            color: RULE_TIER_META.hospital.color,
                            border: `1px solid ${RULE_TIER_META.hospital.border}`,
                            flexShrink: 0
                          }}
                        >
                          院内
                        </span>
                        <div>
                          <div style={{ fontWeight: 700, color: RULE_TIER_META.hospital.color }}>院内</div>
                          <div style={{ fontSize: 11, color: "#64748B" }}>
                            本院独有规则 · 独立维护 · 始终生效 · 对外导出默认剥离
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600, fontSize: 11.5 }}>
                      HOSPITAL
                    </td>
                    <td style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{hospitalAdmdvs || "-"}</td>
                    <td style={{ fontSize: 11.5 }}>-</td>
                    <td className="tabular">
                      {tierSummary.hospital?.total ?? 0}({tierSummary.hospital?.verified ?? 0}) / {tierSummary.hospital?.group_count ?? 0}
                    </td>
                    <td>
                      <span className="pill pill-green" style={{ fontSize: 10.5 }}>始终生效</span>
                    </td>
                    <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                        onClick={() =>
                          void openCreateRuleWizard({
                            rule_tier: "hospital",
                            region_pack: null,
                            pack_name: "院内"
                          })
                        }
                      >
                        <Plus size={11} /> 建规则
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }}
                        onClick={() => {
                          setRuleTierFilter("hospital");
                          setRulePackFilter("");
                          setRulePage(1);
                          window.setTimeout(() => {
                            rulesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                          }, 60);
                        }}
                      >
                        查看规则
                      </button>
                      <span style={{ fontSize: 11, color: "#94A3B8", padding: "0 6px" }}>内置独立包</span>
                    </td>
                  </tr>
                );

                if (packTierTab === "hospital") {
                  return [renderHospitalIndependentRow()];
                }

                if (packTierTab === "province") {
                  if (packTree.provinces.length === 0) {
                    return (
                      <tr>
                        <td colSpan={7} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                          暂无省级规则包
                        </td>
                      </tr>
                    );
                  }
                  return packTree.provinces.map((pr) =>
                    renderPackRow(pr, {
                      childCount: packTree.childrenByProv.get(pr.pack_code)?.length || 0
                    })
                  );
                }

                if (packTierTab === "city") {
                  if (packTree.allCities.length === 0) {
                    return (
                      <tr>
                        <td colSpan={7} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                          暂无地市/统筹区规则包
                        </td>
                      </tr>
                    );
                  }
                  return packTree.allCities.map((c) => renderPackRow(c));
                }

                if (packTree.provinces.length === 0 && packTree.orphanCities.length === 0) {
                  return (
                    <tr>
                      <td colSpan={7} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                        暂无符合条件的地区规则包
                      </td>
                    </tr>
                  );
                }

                const nodes: React.ReactNode[] = [renderHospitalIndependentRow()];
                for (const pr of packTree.provinces) {
                  const kids = packTree.childrenByProv.get(pr.pack_code) || [];
                  nodes.push(
                    renderPackRow(pr, { isProvInTree: true, childCount: kids.length })
                  );
                  if (!collapsedProvs[pr.pack_code]) {
                    for (const kid of kids) {
                      nodes.push(renderPackRow(kid, { isChild: true }));
                    }
                  }
                }
                if (packTree.orphanCities.length > 0) {
                  nodes.push(
                    <tr key="__orphan_header__" style={{ background: "#F8FAFC" }}>
                      <td colSpan={7} style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>
                        未挂靠省包的地市/统筹区（{packTree.orphanCities.length}）
                      </td>
                    </tr>
                  );
                  for (const oc of packTree.orphanCities) {
                    nodes.push(renderPackRow(oc, { isChild: true }));
                  }
                }
                return nodes;
              })()}
            </tbody>
          </table>
        </div>
      </div>

      {/* Section 3: Rules Browser & Batch Tier Assignment */}
      <div ref={rulesSectionRef} className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div>
            <strong style={{ fontSize: 14 }}>三、包内规则浏览与批量归属（共 {rulesTotal} 条）</strong>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
              勾选多条规则可批量划归到指定层级或地区包；单条可配置「覆盖低层级规则编码」
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() =>
              void openCreateRuleWizard({
                rule_tier: ruleTierFilter || "national",
                region_pack:
                  ruleTierFilter === "province" || ruleTierFilter === "city"
                    ? rulePackFilter || null
                    : null
              })
            }
          >
            <Plus size={12} /> 新建规则
          </button>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: treePanelOpen ? "252px minmax(0, 1fr)" : "minmax(0, 1fr)",
            gap: 12,
            alignItems: "start"
          }}
        >
          {/* Left Tree Filter Panel */}
          {treePanelOpen && (
            <aside
              style={{
                border: "1px solid #E2E8F0",
                borderRadius: 10,
                background: "#F8FAFC",
                padding: 10,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                maxHeight: 620,
                overflow: "hidden"
              }}
            >
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 4,
                  background: "#E2E8F0",
                  padding: 3,
                  borderRadius: 8
                }}
              >
                <button
                  type="button"
                  onClick={() => setFilterTreeTab("pack")}
                  style={{
                    border: 0,
                    borderRadius: 6,
                    padding: "4px 6px",
                    fontSize: 11.5,
                    fontWeight: filterTreeTab === "pack" ? 700 : 500,
                    background: filterTreeTab === "pack" ? "#FFFFFF" : "transparent",
                    color: filterTreeTab === "pack" ? "#0F172A" : "#475569",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4
                  }}
                >
                  <Layers size={11} /> 地区包树
                  {(ruleTierFilter || rulePackFilter) && (
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#4F46E5" }} />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTreeTab("category")}
                  style={{
                    border: 0,
                    borderRadius: 6,
                    padding: "4px 6px",
                    fontSize: 11.5,
                    fontWeight: filterTreeTab === "category" ? 700 : 500,
                    background: filterTreeTab === "category" ? "#FFFFFF" : "transparent",
                    color: filterTreeTab === "category" ? "#0F172A" : "#475569",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 4
                  }}
                >
                  <FolderTree size={11} /> 规则分类树
                  {ruleCategoryFilter && (
                    <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#4F46E5" }} />
                  )}
                </button>
              </div>

              <div style={{ display: "flex", gap: 4, alignItems: "center" }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <Search size={11} style={{ position: "absolute", left: 7, top: 8, color: "#94A3B8" }} />
                  <input
                    className="input"
                    style={{ width: "100%", height: 27, padding: "0 8px 0 22px", fontSize: 11.5, background: "#FFFFFF" }}
                    value={filterTreeTab === "pack" ? packTreeSearch : catTreeSearch}
                    onChange={(e) =>
                      filterTreeTab === "pack"
                        ? setPackTreeSearch(e.target.value)
                        : setCatTreeSearch(e.target.value)
                    }
                    placeholder={filterTreeTab === "pack" ? "搜索省/市/独立包..." : "搜索分类..."}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 27, padding: "0 6px", fontSize: 10.5, whiteSpace: "nowrap" }}
                  onClick={toggleAllFilterTree}
                  title="全部展开或收起"
                >
                  {(filterTreeTab === "pack" ? allFilterProvsCollapsed : allFilterCatsCollapsed) ? "展开" : "收起"}
                </button>
              </div>

              <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 2, paddingRight: 2 }}>
                {filterTreeTab === "pack" ? (
                  <>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "5px 8px",
                        borderRadius: 6,
                        cursor: "pointer",
                        fontSize: 12,
                        background: !ruleTierFilter && !rulePackFilter ? "#EEF2FF" : "transparent",
                        color: !ruleTierFilter && !rulePackFilter ? "#3730A3" : "#1E293B",
                        fontWeight: !ruleTierFilter && !rulePackFilter ? 700 : 600
                      }}
                      onClick={() => {
                        setRuleTierFilter("");
                        setRulePackFilter("");
                        setIncludeChildPacks(false);
                        setRulePage(1);
                      }}
                    >
                      <span>全部规则</span>
                      <span
                        className="tabular"
                        style={{
                          fontSize: 10.5,
                          padding: "0 6px",
                          borderRadius: 999,
                          background: !ruleTierFilter && !rulePackFilter ? "#E0E7FF" : "#E2E8F0",
                          color: !ruleTierFilter && !rulePackFilter ? "#4338CA" : "#64748B"
                        }}
                      >
                        {allTierTotal}
                      </span>
                    </div>

                    {(visibleFilterPackTree.showNational || visibleFilterPackTree.showHospital) && (
                      <>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748B", padding: "6px 8px 2px" }}>
                          独立包
                        </div>
                        {visibleFilterPackTree.showNational && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "5px 8px 5px 14px",
                              borderRadius: 6,
                              cursor: "pointer",
                              fontSize: 12,
                              background: ruleTierFilter === "national" && !rulePackFilter ? "#EEF2FF" : "transparent",
                              color: ruleTierFilter === "national" && !rulePackFilter ? "#3730A3" : "#1E293B",
                              fontWeight: ruleTierFilter === "national" && !rulePackFilter ? 700 : 500
                            }}
                            onClick={() => {
                              setRuleTierFilter("national");
                              setRulePackFilter("");
                              setIncludeChildPacks(false);
                              setRulePage(1);
                            }}
                          >
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10B981", flexShrink: 0 }} />
                            <span style={{ flex: 1 }}>国家通用</span>
                            <span className="tabular" style={{ fontSize: 10.5, padding: "0 6px", borderRadius: 999, background: "#E2E8F0", color: "#475569" }}>
                              {tierSummary.national?.total ?? 0}
                            </span>
                          </div>
                        )}
                        {visibleFilterPackTree.showHospital && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "5px 8px 5px 14px",
                              borderRadius: 6,
                              cursor: "pointer",
                              fontSize: 12,
                              background: ruleTierFilter === "hospital" && !rulePackFilter ? "#EEF2FF" : "transparent",
                              color: ruleTierFilter === "hospital" && !rulePackFilter ? "#3730A3" : "#1E293B",
                              fontWeight: ruleTierFilter === "hospital" && !rulePackFilter ? 700 : 500
                            }}
                            onClick={() => {
                              setRuleTierFilter("hospital");
                              setRulePackFilter("");
                              setIncludeChildPacks(false);
                              setRulePage(1);
                            }}
                          >
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: "#10B981", flexShrink: 0 }} />
                            <span style={{ flex: 1 }}>院内（独立包）</span>
                            <span className="tabular" style={{ fontSize: 10.5, padding: "0 6px", borderRadius: 999, background: "#E2E8F0", color: "#475569" }}>
                              {tierSummary.hospital?.total ?? 0}
                            </span>
                          </div>
                        )}
                      </>
                    )}

                    {(visibleFilterPackTree.provinces.length > 0 || visibleFilterPackTree.orphans.length > 0) && (
                      <>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748B", padding: "8px 8px 2px", display: "flex", justifyContent: "space-between" }}>
                          <span>省 / 市地区包</span>
                          <span style={{ fontWeight: 400, fontSize: 10, color: "#94A3B8" }}>绿点=已激活</span>
                        </div>
                        {visibleFilterPackTree.provinces.map(({ prov, allChildren, children }) => {
                          const hasChildren = children.length > 0;
                          const isExpanded = packSearchLow ? true : !collapsedFilterProvs[prov.pack_code];
                          const isSelected = ruleTierFilter === "province" && rulePackFilter === prov.pack_code;
                          const childSum = allChildren.reduce((a, c) => a + (c.rule_count ?? 0), 0);
                          return (
                            <div key={prov.pack_code} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 4,
                                  padding: "5px 8px 5px 6px",
                                  borderRadius: 6,
                                  cursor: "pointer",
                                  fontSize: 12,
                                  background: isSelected ? "#EEF2FF" : "transparent",
                                  color: isSelected ? "#3730A3" : "#1E293B",
                                  fontWeight: isSelected ? 700 : 600
                                }}
                                title={
                                  allChildren.length > 0
                                    ? `本省 ${prov.rule_count ?? 0} 条 · 含下级地市共 ${(prov.rule_count ?? 0) + childSum} 条`
                                    : `${prov.pack_code} · ${prov.rule_count ?? 0} 条`
                                }
                                onClick={() => {
                                  setRuleTierFilter("province");
                                  setRulePackFilter(prov.pack_code);
                                  setRulePage(1);
                                }}
                              >
                                {hasChildren ? (
                                  <button
                                    type="button"
                                    style={{
                                      border: 0,
                                      background: "transparent",
                                      padding: 0,
                                      width: 14,
                                      height: 14,
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      color: "#64748B",
                                      cursor: "pointer",
                                      flexShrink: 0
                                    }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setCollapsedFilterProvs((prev) => ({
                                        ...prev,
                                        [prov.pack_code]: !prev[prov.pack_code]
                                      }));
                                    }}
                                  >
                                    {isExpanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                  </button>
                                ) : (
                                  <span style={{ width: 14, flexShrink: 0 }} />
                                )}
                                <span
                                  style={{
                                    width: 6,
                                    height: 6,
                                    borderRadius: "50%",
                                    background: prov.is_active ? "#10B981" : "#CBD5E1",
                                    flexShrink: 0
                                  }}
                                />
                                <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                  {prov.pack_name}
                                </span>
                                {prov.status === "archived" && (
                                  <span style={{ fontSize: 9.5, color: "#94A3B8", border: "1px solid #CBD5E1", borderRadius: 4, padding: "0 3px" }}>
                                    归档
                                  </span>
                                )}
                                <span
                                  className="tabular"
                                  style={{
                                    fontSize: 10.5,
                                    padding: "0 6px",
                                    borderRadius: 999,
                                    background: isSelected ? "#E0E7FF" : "#E2E8F0",
                                    color: isSelected ? "#4338CA" : "#64748B",
                                    flexShrink: 0
                                  }}
                                >
                                  {prov.rule_count ?? 0}
                                </span>
                              </div>
                              {hasChildren && isExpanded && (
                                <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                                  {children.map((city) => {
                                    const cSelected = ruleTierFilter === "city" && rulePackFilter === city.pack_code;
                                    return (
                                      <div
                                        key={city.pack_code}
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: 5,
                                          padding: "4px 8px 4px 24px",
                                          borderRadius: 6,
                                          cursor: "pointer",
                                          fontSize: 11.5,
                                          background: cSelected ? "#EEF2FF" : "transparent",
                                          color: cSelected ? "#3730A3" : "#334155",
                                          fontWeight: cSelected ? 700 : 400
                                        }}
                                        onClick={() => {
                                          setRuleTierFilter("city");
                                          setRulePackFilter(city.pack_code);
                                          setIncludeChildPacks(false);
                                          setRulePage(1);
                                        }}
                                      >
                                        <span style={{ color: "#CBD5E1", fontSize: 10 }}>└</span>
                                        <span
                                          style={{
                                            width: 5.5,
                                            height: 5.5,
                                            borderRadius: "50%",
                                            background: city.is_active ? "#10B981" : "#CBD5E1",
                                            flexShrink: 0
                                          }}
                                        />
                                        <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                          {city.pack_name}
                                        </span>
                                        <span className="tabular" style={{ fontSize: 10.5, color: cSelected ? "#4338CA" : "#64748B", flexShrink: 0 }}>
                                          {city.rule_count ?? 0}
                                        </span>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}

                        {visibleFilterPackTree.orphans.length > 0 && (
                          <>
                            <div style={{ fontSize: 10, color: "#94A3B8", padding: "6px 8px 2px" }}>
                              其他地市/统筹区
                            </div>
                            {visibleFilterPackTree.orphans.map((city) => {
                              const cSelected = ruleTierFilter === "city" && rulePackFilter === city.pack_code;
                              return (
                                <div
                                  key={city.pack_code}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 5,
                                    padding: "4px 8px 4px 14px",
                                    borderRadius: 6,
                                    cursor: "pointer",
                                    fontSize: 11.5,
                                    background: cSelected ? "#EEF2FF" : "transparent",
                                    color: cSelected ? "#3730A3" : "#334155",
                                    fontWeight: cSelected ? 700 : 400
                                  }}
                                  onClick={() => {
                                    setRuleTierFilter("city");
                                    setRulePackFilter(city.pack_code);
                                    setIncludeChildPacks(false);
                                    setRulePage(1);
                                  }}
                                >
                                  <span
                                    style={{
                                      width: 5.5,
                                      height: 5.5,
                                      borderRadius: "50%",
                                      background: city.is_active ? "#10B981" : "#CBD5E1",
                                      flexShrink: 0
                                    }}
                                  />
                                  <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                                    {city.pack_name}
                                  </span>
                                  <span className="tabular" style={{ fontSize: 10.5, color: "#64748B", flexShrink: 0 }}>
                                    {city.rule_count ?? 0}
                                  </span>
                                </div>
                              );
                            })}
                          </>
                        )}
                      </>
                    )}
                    {!visibleFilterPackTree.showNational &&
                      !visibleFilterPackTree.showHospital &&
                      visibleFilterPackTree.provinces.length === 0 &&
                      visibleFilterPackTree.orphans.length === 0 && (
                        <div style={{ padding: 14, textAlign: "center", color: "#94A3B8", fontSize: 11.5 }}>
                          未找到匹配的地区包
                        </div>
                      )}
                  </>
                ) : (
                  <>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "5px 8px",
                        borderRadius: 6,
                        cursor: "pointer",
                        fontSize: 12,
                        background: ruleCategoryFilter === "" ? "#EEF2FF" : "transparent",
                        color: ruleCategoryFilter === "" ? "#3730A3" : "#1E293B",
                        fontWeight: ruleCategoryFilter === "" ? 700 : 600
                      }}
                      onClick={() => {
                        setRuleCategoryFilter("");
                        setRulePage(1);
                      }}
                    >
                      <span>全部分类</span>
                      <span
                        className="tabular"
                        style={{
                          fontSize: 10.5,
                          padding: "0 6px",
                          borderRadius: 999,
                          background: ruleCategoryFilter === "" ? "#E0E7FF" : "#E2E8F0",
                          color: ruleCategoryFilter === "" ? "#4338CA" : "#64748B"
                        }}
                      >
                        {totalAllRulesCount}
                      </span>
                    </div>
                    {renderCategoryTreeNodes(categoryTree.roots, 0)}
                    {uncategorizedRulesCount > 0 && (!catSearchLow || "未分类".includes(catSearchLow)) && (
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          padding: "5px 8px 5px 20px",
                          borderRadius: 6,
                          cursor: "pointer",
                          fontSize: 12,
                          background: ruleCategoryFilter === "__uncategorized__" ? "#EEF2FF" : "transparent",
                          color: ruleCategoryFilter === "__uncategorized__" ? "#3730A3" : "#475569",
                          fontWeight: ruleCategoryFilter === "__uncategorized__" ? 700 : 500
                        }}
                        onClick={() => {
                          setRuleCategoryFilter("__uncategorized__");
                          setRulePage(1);
                        }}
                      >
                        <span>未分类</span>
                        <span className="tabular" style={{ fontSize: 10.5, padding: "0 6px", borderRadius: 999, background: "#E2E8F0", color: "#64748B" }}>
                          {uncategorizedRulesCount}
                        </span>
                      </div>
                    )}
                    {ruleCategories.length === 0 && uncategorizedRulesCount === 0 && (
                      <div style={{ padding: 14, textAlign: "center", color: "#94A3B8", fontSize: 11.5 }}>
                        暂无规则分类树配置
                      </div>
                    )}
                  </>
                )}
              </div>
            </aside>
          )}

          {/* Right Toolbar + Batch Bar + Table */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 30, padding: "0 9px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={() => setTreePanelOpen((v) => !v)}
              >
                {treePanelOpen ? <PanelLeftClose size={13} /> : <PanelLeftOpen size={13} />}
                {treePanelOpen ? "收起树" : "展开筛选树"}
              </button>

              {ruleTierFilter === "province" && rulePackFilter && selectedProvChildren.length > 0 && (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    height: 30,
                    padding: "0 9px",
                    borderRadius: 6,
                    border: includeChildPacks ? "1px solid #A5B4FC" : "1px solid #CBD5E1",
                    background: includeChildPacks ? "#EEF2FF" : "#FFFFFF",
                    color: includeChildPacks ? "#4338CA" : "#334155",
                    fontSize: 11.5,
                    fontWeight: includeChildPacks ? 600 : 400,
                    cursor: "pointer"
                  }}
                >
                  <input
                    type="checkbox"
                    checked={includeChildPacks}
                    onChange={(e) => {
                      setIncludeChildPacks(e.target.checked);
                      setRulePage(1);
                    }}
                  />
                  <span>含下级地市（+{selectedProvChildRuleTotal} 条）</span>
                </label>
              )}

              <select
                className="input"
                style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12, width: 110 }}
                value={ruleStatusFilter}
                onChange={(e) => {
                  setRuleStatusFilter(e.target.value);
                  setRulePage(1);
                }}
              >
                <option value="">全部状态</option>
                <option value="verified">生效中</option>
                <option value="draft">草稿</option>
                <option value="disabled">停用</option>
              </select>
              <div style={{ position: "relative", flex: 1, minWidth: 180 }}>
                <Search size={12} style={{ position: "absolute", left: 8, top: 8, color: "#94a3b8" }} />
                <input
                  className="input"
                  style={{ width: "100%", height: 30, padding: "0 10px 0 26px", lineHeight: "normal", fontSize: 12 }}
                  value={ruleKeyword}
                  onChange={(e) => setRuleKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      setRulePage(1);
                      setAppliedKeyword(ruleKeyword);
                    }
                  }}
                  placeholder="搜规则编码或名称，回车查询..."
                />
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{ height: 30 }}
                onClick={() => {
                  setRulePage(1);
                  setAppliedKeyword(ruleKeyword);
                }}
              >
                查询
              </button>
            </div>

            {activeFilterChips.length > 0 && (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
                <span style={{ color: "#64748B" }}>当前筛选：</span>
                {activeFilterChips.map((chip) => (
                  <span
                    key={chip.key}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "2px 8px",
                      borderRadius: 999,
                      background: "#EEF2FF",
                      border: "1px solid #C7D2FE",
                      color: "#3730A3",
                      fontWeight: 600
                    }}
                  >
                    {chip.label}
                    <button
                      type="button"
                      style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer", color: "inherit", display: "inline-flex" }}
                      onClick={chip.onClear}
                      title="移除此筛选"
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  style={{ border: 0, background: "transparent", color: "#64748B", fontSize: 11.5, cursor: "pointer", textDecoration: "underline" }}
                  onClick={resetAllRuleFilters}
                >
                  重置筛选
                </button>
              </div>
            )}

        {/* Batch Assign Bar */}
        {selectedIds.length > 0 && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: "#EEF2FF",
              border: "1px solid #C7D2FE",
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
              fontSize: 12
            }}
          >
            <strong style={{ color: "#4338CA" }}>已选 {selectedIds.length} 条</strong>
            <RegionPackTreeSelect
              variant="input"
              width={230}
              ariaLabel="选择批量划归的目标规则包"
              value={{
                rule_tier: batchTier,
                region_pack: batchTier === "province" || batchTier === "city" ? batchPack || null : null
              }}
              packs={packs}
              onChange={(next) => {
                setBatchTier(next.rule_tier);
                setBatchPack(next.region_pack || "");
              }}
            />
            <select className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12, width: 120 }} value={batchLock} onChange={(e) => setBatchLock(e.target.value as "" | "lock" | "unlock")}>
              <option value="">锁控不修改</option>
              <option value="lock">设为底线锁定</option>
              <option value="unlock">解除底线锁定</option>
            </select>
            <select className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12, width: 130 }} value={batchNonLocal} onChange={(e) => setBatchNonLocal(e.target.value as "" | "skip" | "keep")}>
              <option value="">异地设置不改</option>
              <option value="skip">异地患者跳过</option>
              <option value="keep">异地患者照常查</option>
            </select>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy === "batch_assign"} onClick={() => void applyBatchAssign()}>
              批量划归 ({selectedIds.length} 条)
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setSelectedIds([])}>
              取消选择
            </button>
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table className="table" style={{ width: "100%", fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ width: 32 }}>
                  <input
                    type="checkbox"
                    checked={allOnPageSelected}
                    onChange={(e) =>
                      setSelectedIds(e.target.checked ? rules.map((r) => r.id) : [])
                    }
                  />
                </th>
                <th>规则编码</th>
                <th>规则名称</th>
                <th>层级 / 地区包</th>
                <th>生效态</th>
                <th>标记</th>
                <th style={{ textAlign: "right", width: 165 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {loadingRules ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                    加载中...
                  </td>
                </tr>
              ) : rules.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>
                    当前筛选条件下暂无规则
                  </td>
                </tr>
              ) : (
                rules.map((r) => {
                  const tKey: RuleTier = r.rule_tier || "national";
                  const tMeta = RULE_TIER_META[tKey] || RULE_TIER_META.national;
                  const tState = r.tier_active_state || "active";
                  return (
                    <tr key={r.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, r.id] : prev.filter((id) => id !== r.id)
                            )
                          }
                        />
                      </td>
                      <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600 }}>{r.rule_code}</td>
                      <td>
                        <div style={{ maxWidth: 360, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.rule_name}>
                          {r.rule_name}
                        </div>
                      </td>
                      <td>
                        <RegionPackTreeSelect
                          variant="compact"
                          ariaLabel={`修改规则 ${r.rule_code} 归属包`}
                          value={{
                            rule_tier: tKey,
                            region_pack: r.region_pack || null,
                            region_pack_name: r.region_pack_name
                          }}
                          packs={packs}
                          disabled={busy === `qassign_${r.id}`}
                          onChange={(next) =>
                            void quickAssignRulePack(
                              r,
                              next.rule_tier === "province" || next.rule_tier === "city"
                                ? `${next.rule_tier}::${next.region_pack || ""}`
                                : `${next.rule_tier}::`
                            )
                          }
                        />
                      </td>
                      <td>
                        {(tState === "active" || tState === "shadow") && <span className="pill pill-green" style={{ fontSize: 10.5 }}>生效</span>}
                        {tState === "inactive" && <span className="pill pill-gray" style={{ fontSize: 10.5 }}>未激活</span>}
                        {tState === "overridden" && (
                          <span className="pill pill-gray" style={{ fontSize: 10.5 }} title={`已被 ${r.overridden_by_rule_code} 覆盖`}>
                            已被覆盖
                          </span>
                        )}
                      </td>
                      <td style={{ fontSize: 11, color: "#475569" }}>
                        {r.overrides_rule_code && <span style={{ marginRight: 6 }}>覆:{r.overrides_rule_code}</span>}
                        {r.lock_against_override && <span className="pill pill-red" style={{ fontSize: 10, marginRight: 4 }}>锁</span>}
                        {r.skip_for_non_local_patient && <span className="pill pill-blue" style={{ fontSize: 10 }}>异地跳过</span>}
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <button type="button" className="btn btn-sm" style={{ height: 24, padding: "0 7px", fontSize: 11, marginRight: 4 }} onClick={() => openSingleRuleModal(r)}>
                          层级配置
                        </button>
                        <button type="button" className="btn btn-sm" style={{ height: 24, padding: "0 7px", fontSize: 11 }} onClick={() => onOpenRule(r.id)}>
                          <ExternalLink size={11} /> 编辑规则
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
          <span style={{ color: "var(--text-muted)" }}>共 <strong className="tabular">{rulesTotal}</strong> 条</span>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <button type="button" className="btn btn-sm" disabled={rulePage <= 1} onClick={() => setRulePage((p) => Math.max(1, p - 1))}>
              <ChevronLeft size={12} />
            </button>
            <span className="tabular">{rulePage} / {totalPages}</span>
            <button type="button" className="btn btn-sm" disabled={rulePage >= totalPages} onClick={() => setRulePage((p) => Math.min(totalPages, p + 1))}>
              <ChevronRight size={12} />
            </button>
          </div>
        </div>
          </div>
        </div>
      </div>

      {/* Create / Edit Region Pack Modal */}
      {packModalOpen && (
        <div className="modal-backdrop" onClick={() => setPackModalOpen(false)}>
          <div className="modal-box" style={{ width: "min(520px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>
                {editingPack ? `编辑地区包：${editingPack.pack_code}` : "新增省/市地区规则包"}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setPackModalOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>包编码 *</span>
                <input
                  className="input"
                  style={{ fontFamily: "ui-monospace, Consolas, monospace" }}
                  disabled={Boolean(editingPack)}
                  value={pfCode}
                  onChange={(e) => setPfCode(e.target.value.toUpperCase())}
                  placeholder="如 JL_JILIN_DRG"
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>层级 *</span>
                <select
                  className="select"
                  disabled={Boolean(editingPack)}
                  value={pfTier}
                  onChange={(e) => {
                    const nt = e.target.value as RegionPackTier;
                    setPfTier(nt);
                    if (nt === "province") setPfParent("");
                  }}
                >
                  <option value="province">省份层</option>
                  <option value="city">地市/统筹区层</option>
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                <span style={{ fontWeight: 600 }}>包名称 *</span>
                <input className="input" value={pfName} onChange={(e) => setPfName(e.target.value)} placeholder="如 吉林·吉林市" />
              </label>
              <label
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  fontSize: 12,
                  gridColumn: pfTier === "province" ? "1 / -1" : "auto"
                }}
              >
                <span style={{ fontWeight: 600 }}>医保行政区划码 admdvs</span>
                <input className="input" style={{ fontFamily: "ui-monospace, Consolas, monospace" }} value={pfAdmdvs} onChange={(e) => setPfAdmdvs(e.target.value)} placeholder="如 220200" />
              </label>
              {pfTier === "city" && (
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600 }}>所属省包（可选）</span>
                  <select className="select" value={pfParent} onChange={(e) => setPfParent(e.target.value)}>
                    <option value="">不挂靠省包</option>
                    {packTree.provinces.map((pr) => (
                      <option key={pr.pack_code} value={pr.pack_code}>
                        {pr.pack_name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>推荐配套 DRG/DIP 版本</span>
                <input className="input" value={pfDrg} onChange={(e) => setPfDrg(e.target.value)} placeholder="如 JL_CC_DRG_20" />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>包状态</span>
                <select className="select" value={pfStatus} onChange={(e) => setPfStatus(e.target.value as "active" | "archived")}>
                  <option value="active">启用</option>
                  <option value="archived">归档（不可新激活）</option>
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                <span style={{ fontWeight: 600 }}>说明</span>
                <textarea className="input" rows={2} value={pfDesc} onChange={(e) => setPfDesc(e.target.value)} placeholder="适用政策文号、口径说明..." />
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setPackModalOpen(false)}>取消</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy === "save_pack"} onClick={() => void savePackModal()}>
                {busy === "save_pack" ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Single-rule Tier Config Modal */}
      {singleRule && (
        <div className="modal-backdrop" onClick={() => setSingleRule(null)}>
          <div className="modal-box" style={{ width: "min(480px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 14.5 }}>
                规则层级配置：{singleRule.rule_code}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setSingleRule(null)}>
                <X size={14} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginBottom: 10 }}>{singleRule.rule_name}</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>所属层级 / 地区包</span>
                <RegionPackTreeSelect
                  variant="input"
                  width="100%"
                  ariaLabel="选择规则所属层级与地区包"
                  value={{
                    rule_tier: srTier,
                    region_pack: srTier === "province" || srTier === "city" ? srPack || null : null
                  }}
                  packs={packs}
                  onChange={(next) => {
                    setSrTier(next.rule_tier);
                    setSrPack(next.region_pack || "");
                  }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>覆盖低层级规则编码（可选）</span>
                <input
                  className="input"
                  style={{ fontFamily: "ui-monospace, Consolas, monospace" }}
                  value={srOverrideCode}
                  onChange={(e) => setSrOverrideCode(e.target.value)}
                  placeholder="留空则与低层级规则并存"
                />
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={srLocked} onChange={(e) => setSrLocked(e.target.checked)} />
                <span>锁定防下级/本院覆写（底线红线）</span>
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input type="checkbox" checked={srSkipNonLocal} onChange={(e) => setSrSkipNonLocal(e.target.checked)} />
                <span>异地参保患者跳过（仅限本地待遇规则）</span>
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setSingleRule(null)}>取消</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busy === "single_assign"} onClick={() => void saveSingleRuleConfig()}>
                {busy === "single_assign" ? "保存中..." : "保存并热重载"}
              </button>
            </div>
          </div>
        </div>
      )}

      <RuleCreateWizardModal
        open={wizardOpen}
        categories={wizardCategories}
        interfaces={wizardInterfaces}
        visitScopeOptions={wizardVisitScopes}
        patientScopeOptions={wizardPatientScopes}
        indicators={wizardIndicators}
        allowRegionSelect
        regionPacks={packs}
        defaultRegionConfig={wizardDefaultRegion}
        onClose={() => setWizardOpen(false)}
        onRuleCreated={(created) => {
          const tierLbl = created.rule_tier ? RULE_TIER_META[created.rule_tier]?.label || created.rule_tier : "";
          notify(
            `已新建规则 [${created.rule_code}]${tierLbl ? `并归入「${tierLbl}」` : ""}${created.region_pack ? ` · ${created.region_pack}` : ""}`
          );
          void Promise.all([loadPacksAndStack(), loadRules()]);
        }}
        onOpenAiAuthoring={() => {
          setWizardOpen(false);
          onOpenAiAuthoring?.();
        }}
        onCreateBlankExpert={(rc) => void handleCreateBlankInPack(rc)}
        onNotify={notify}
      />

      <RegionPackExportModal
        open={exportModalOpen}
        packs={packs}
        initialPackCodes={exportInitialCodes}
        onClose={() => setExportModalOpen(false)}
        onNotify={notify}
      />

      <RegionPackInstallModal
        open={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        onInstalled={(res) => {
          setSnapshotVersion(res.snapshot_version);
          notify(
            `已安装地区包 ${res.installed_packs.join("、")}${res.activated_packs.length > 0 ? `并已激活` : ""}（快照 v${res.snapshot_version}）`
          );
          void Promise.all([loadPacksAndStack(), loadRules()]);
        }}
        onJumpToPack={(code, tier) => {
          setRuleTierFilter(tier);
          setRulePackFilter(code);
          setIncludeChildPacks(false);
          setRulePage(1);
          setTreePanelOpen(true);
          setFilterTreeTab("pack");
          window.setTimeout(() => {
            rulesSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          }, 80);
        }}
      />
    </div>
  );
};
