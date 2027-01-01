import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Layers, Plus, Search, Trash2, X } from "lucide-react";
import { DeptCodePicker, formatDeptLabel, useOrgDeptOptions } from "../../components/DeptCodePicker";
import { apiFetch } from "../../lib/api";
import { RuleQuickMapDrawer } from "./RuleQuickMapDrawer";
import { ScopeSimulatorModal } from "./ScopeSimulatorModal";
import {
  AUDIT_SCENE_OPTIONS,
  AuditSceneKey,
  BindingEffect,
  BindingTargetType,
  DATE_BASIS_OPTIONS,
  DEFAULT_PATIENT_SCOPES,
  DEFAULT_VISIT_SCOPES,
  DeptMatchBasis,
  DeptScopeMode,
  EffectiveDateBasis,
  InterfaceOption,
  QUAL_SCORE_BAND_META,
  QualScoreBand,
  RolloutMode,
  RuleBindingRow,
  RuleCategoryNode,
  RuleDetail,
  RuleKind,
  RuleRegulatoryMeta,
  RuleSeverity,
  RuleTrack,
  SELF_PAY_POLICY_OPTIONS,
  SEVERITY_META,
  ScopeOption,
  SelfPayPolicy,
  describeRuleScopeCn,
  resolveSelfPayPolicy,
  severityMeta
} from "./ruleTypes";

const QUICK_INTERFACE_CODES = ["1010", "1011", "1012", "1013", "2012", "1020", "2001", "2301"] as const;

interface RuleBindingPanelProps {
  ruleForm: RuleDetail;
  categories: RuleCategoryNode[];
  interfaces: InterfaceOption[];
  visitScopeOptions?: ScopeOption[];
  patientScopeOptions?: ScopeOption[];
  sectionMode?: "all" | "bindings" | "scope";
  readOnly?: boolean;
  onRuleChange: (next: RuleDetail) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
  onCountsChanged?: (
    total: number,
    counts: { item: number; category: number; interface: number },
    mutated?: boolean,
    interfaceCodes?: string[]
  ) => void;
}

interface CatalogPickItem {
  code: string;
  name: string;
  extra?: string;
}

interface CoveragePreview {
  include_item_count: number;
  exclude_item_count: number;
  include_category_count: number;
  exclude_category_count: number;
  interface_count: number;
  covered_std_items: number;
  mapped_his_items: number;
  unmapped_std_items: number;
  category_breakdown: Array<{
    category_code: string;
    category_name: string;
    std_count: number;
    mapped_count: number;
  }>;
}

interface BatchCandidateItem {
  std_code: string;
  item_name: string;
  generic_name?: string | null;
  insur_code?: string | null;
  spec?: string | null;
  manufacturer?: string | null;
  catalog_type: string;
  category_code?: string | null;
  is_mapped_in_his: boolean;
}

export const RuleBindingPanel: React.FC<RuleBindingPanelProps> = ({
  ruleForm,
  categories,
  interfaces,
  visitScopeOptions = DEFAULT_VISIT_SCOPES,
  patientScopeOptions = DEFAULT_PATIENT_SCOPES,
  sectionMode = "all",
  readOnly = false,
  onRuleChange,
  onNotify,
  onCountsChanged
}) => {
  const ruleId = ruleForm.id;
  const draftBindings = ruleForm.bindings;
  const ac = ruleForm.action_config || {};
  const { byCodeMap: deptByCode } = useOrgDeptOptions();

  const onCountsChangedRef = useRef(onCountsChanged);
  onCountsChangedRef.current = onCountsChanged;
  const onNotifyRef = useRef(onNotify);
  onNotifyRef.current = onNotify;
  const loadSeqRef = useRef(0);
  const ifaceSeqRef = useRef(0);
  const prevRuleIdRef = useRef(ruleId);
  const autoTargetRuleKeyRef = useRef<string | null>(null);
  const isReadOnly = Boolean(readOnly || ruleForm.is_inherited);

  const pickPreferredTargetType = (c: {
    item: number;
    category: number;
    interface: number;
  }): BindingTargetType => {
    if (c.interface > 0 && c.item === 0) return "interface";
    if (c.category > 0 && c.item === 0) return "category";
    return "item";
  };

  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [deptSectionOpen, setDeptSectionOpen] = useState(false);
  const [regSectionOpen, setRegSectionOpen] = useState(false);
  const [fixedParamText, setFixedParamText] = useState("");
  const [fixedParamErr, setFixedParamErr] = useState("");
  const [simOpen, setSimOpen] = useState(false);
  const [newScopeDept, setNewScopeDept] = useState("");

  const [targetType, setTargetType] = useState<BindingTargetType>("item");
  const [effectFilter, setEffectFilter] = useState<"" | BindingEffect>("");
  const [onlyUnmapped, setOnlyUnmapped] = useState(false);
  const [quickMapOpen, setQuickMapOpen] = useState(false);
  const [quickMapMode, setQuickMapMode] = useState<"single" | "queue">("single");
  const [quickMapQueue, setQuickMapQueue] = useState<RuleBindingRow[]>([]);
  const [quickMapIdx, setQuickMapIdx] = useState(0);
  const [quickMapPeers, setQuickMapPeers] = useState<RuleBindingRow[]>([]);
  const [quickMapLoading, setQuickMapLoading] = useState(false);
  const [rows, setRows] = useState<RuleBindingRow[]>([]);
  const [boundInterfaceRows, setBoundInterfaceRows] = useState<RuleBindingRow[]>([]);
  const [quickBusyCode, setQuickBusyCode] = useState<string>("");
  const [counts, setCounts] = useState({ item: 0, category: 0, interface: 0 });
  const [excludeCounts, setExcludeCounts] = useState({ item: 0, category: 0, interface: 0 });
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [filterKw, setFilterKw] = useState("");
  const [loading, setLoading] = useState(false);

  const [newEffect, setNewEffect] = useState<BindingEffect>("include");
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [searchText, setSearchText] = useState("");
  const [selectedPick, setSelectedPick] = useState<CatalogPickItem | null>(null);
  const [newDept, setNewDept] = useState("");
  const [newOvrSev, setNewOvrSev] = useState<string>("");
  const formatPickDisplay = (p: CatalogPickItem) =>
    p.name && p.name !== p.code ? `${p.name} (${p.code})` : p.code;
  const pickPageSize = 10;
  const [picks, setPicks] = useState<CatalogPickItem[]>([]);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickLoading, setPickLoading] = useState(false);
  const [pickPage, setPickPage] = useState(1);
  const [pickTotal, setPickTotal] = useState(0);
  const [pickQuery, setPickQuery] = useState("");
  const pickSeqRef = useRef(0);
  const pickBoxRef = useRef<HTMLDivElement | null>(null);

  const resetPicker = useCallback(() => {
    pickSeqRef.current += 1;
    setPickOpen(false);
    setPicks([]);
    setPickPage(1);
    setPickTotal(0);
    setPickQuery("");
    setPickLoading(false);
  }, []);

  useEffect(() => {
    if (!pickOpen) return;
    const handleMouseDown = (ev: MouseEvent) => {
      if (pickBoxRef.current && !pickBoxRef.current.contains(ev.target as Node)) {
        setPickOpen(false);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    return () => document.removeEventListener("mousedown", handleMouseDown);
  }, [pickOpen]);

  const [coverage, setCoverage] = useState<CoveragePreview | null>(null);
  const [coverageKey, setCoverageKey] = useState(0);

  // Batch candidate picker modal
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchKw, setBatchKw] = useState("");
  const [batchPrefix, setBatchPrefix] = useState("");
  const [batchCatalogType, setBatchCatalogType] = useState("");
  const [batchMappedOnly, setBatchMappedOnly] = useState(false);
  const [batchLoading, setBatchLoading] = useState(false);
  const [batchItems, setBatchItems] = useState<BatchCandidateItem[]>([]);
  const [batchSelected, setBatchSelected] = useState<Record<string, boolean>>({});
  const [batchEffect, setBatchEffect] = useState<BindingEffect>("include");
  const [batchDept, setBatchDept] = useState("");
  const [batchOvrSev, setBatchOvrSev] = useState("");
  const [batchSubmitting, setBatchSubmitting] = useState(false);

  useEffect(() => {
    const fp = ruleForm.action_config?.fixed_params;
    setFixedParamText(fp ? JSON.stringify(fp, null, 2) : "");
    setFixedParamErr("");
  }, [ruleForm.id, ruleForm.action_config?.fixed_params]);

  const scopeSummaryCn = useMemo(
    () => describeRuleScopeCn(ruleForm, visitScopeOptions, patientScopeOptions),
    [ruleForm, visitScopeOptions, patientScopeOptions]
  );

  const patchActionConfig = (patch: Record<string, unknown>) => {
    onRuleChange({
      ...ruleForm,
      action_config: { ...(ruleForm.action_config || {}), ...patch }
    });
  };

  const toggleScope = (field: "visit_scopes" | "patient_scopes", code: string) => {
    const cur = (ruleForm[field] || []).filter((c) => c !== "*");
    const next = cur.includes(code) ? cur.filter((c) => c !== code) : [...cur, code];
    onRuleChange({ ...ruleForm, [field]: next });
  };

  const setWildcardScope = (field: "visit_scopes" | "patient_scopes") => {
    const cur = ruleForm[field] || [];
    const isAll = cur.length === 0 || cur.includes("*");
    onRuleChange({
      ...ruleForm,
      [field]: isAll ? (field === "visit_scopes" ? ["20"] : ["31"]) : []
    });
  };

  const toggleScene = (sceneKey: AuditSceneKey) => {
    const cur = Array.isArray(ac.audit_scenes) ? ac.audit_scenes : [];
    const next = cur.includes(sceneKey) ? cur.filter((s) => s !== sceneKey) : [...cur, sceneKey];
    patchActionConfig({ audit_scenes: next });
  };

  const handleSelfPayPolicyChange = (policy: SelfPayPolicy) => {
    patchActionConfig({
      self_pay_policy: policy,
      apply_to_self_pay: policy !== "insur_only"
    });
  };

  const addDeptScopeCode = (code: string) => {
    const clean = code.trim();
    if (!clean) return;
    const cur = Array.isArray(ac.dept_scope_codes) ? ac.dept_scope_codes : [];
    if (cur.includes(clean)) return;
    patchActionConfig({ dept_scope_codes: [...cur, clean] });
    setNewScopeDept("");
  };

  const removeDeptScopeCode = (code: string) => {
    const cur = Array.isArray(ac.dept_scope_codes) ? ac.dept_scope_codes : [];
    patchActionConfig({ dept_scope_codes: cur.filter((c) => c !== code) });
  };

  const applyFixedParams = (raw: string) => {
    setFixedParamText(raw);
    if (!raw.trim()) {
      setFixedParamErr("");
      patchActionConfig({ fixed_params: null });
      return;
    }
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      setFixedParamErr("");
      patchActionConfig({ fixed_params: parsed });
    } catch {
      setFixedParamErr("固定参数需为合法 JSON");
    }
  };

  const loadInterfaceBindings = useCallback(
    async (
      targetCounts?: { item: number; category: number; interface: number },
      mutated = false
    ) => {
      if (!ruleId) return;
      const seq = ++ifaceSeqRef.current;
      try {
        const res = await apiFetch<{
          counts_by_type?: { item: number; category: number; interface: number };
          items: RuleBindingRow[];
        }>(`/api/v1/rules/${ruleId}/bindings?target_type=interface&limit=50`);
        if (seq !== ifaceSeqRef.current) return;
        const ifaceItems = res.items || [];
        setBoundInterfaceRows(ifaceItems);
        const codes = Array.from(
          new Set(
            ifaceItems
              .filter((it) => it.is_active !== false)
              .map((it) => String(it.item_code || "").trim())
              .filter(Boolean)
          )
        );
        const effCounts = targetCounts || res.counts_by_type;
        if (effCounts) {
          onCountsChangedRef.current?.(
            (effCounts.item || 0) + (effCounts.category || 0) + (effCounts.interface || 0),
            effCounts,
            mutated,
            codes
          );
        }
      } catch {
        // Keep existing interface overview chips on transient failure
      }
    },
    [ruleId]
  );

  useEffect(() => {
    if (prevRuleIdRef.current !== ruleId) {
      prevRuleIdRef.current = ruleId;
      setPage(1);
      setFilterKw("");
      setEffectFilter("");
      setOnlyUnmapped(false);
      setQuickMapOpen(false);
      setQuickMapQueue([]);
      setQuickMapIdx(0);
      setQuickMapPeers([]);
      setNewCode("");
      setNewName("");
      setSearchText("");
      setSelectedPick(null);
      resetPicker();
      setBoundInterfaceRows([]);
      if (ruleId && ruleForm.binding_counts_by_type) {
        const preferred = pickPreferredTargetType(ruleForm.binding_counts_by_type);
        setTargetType(preferred);
        autoTargetRuleKeyRef.current = String(ruleId);
      } else {
        autoTargetRuleKeyRef.current = null;
      }
    }
  }, [ruleId, ruleForm.binding_counts_by_type]);

  useEffect(() => {
    if (!ruleId) return;
    void loadInterfaceBindings();
    return () => {
      ifaceSeqRef.current += 1;
    };
  }, [ruleId, loadInterfaceBindings]);

  const loadServerBindings = useCallback(
    async (notifyMutation = false) => {
      if (!ruleId) return;
      const seq = ++loadSeqRef.current;
      setLoading(true);
      try {
        const qs = new URLSearchParams({
          target_type: targetType,
          limit: String(pageSize),
          offset: String((page - 1) * pageSize)
        });
        if (effectFilter) qs.set("binding_effect", effectFilter);
        if (targetType === "item" && onlyUnmapped) qs.set("mapping_status", "unmapped");
        if (filterKw.trim()) qs.set("keyword", filterKw.trim());
        const res = await apiFetch<{
          total: number;
          counts_by_type: { item: number; category: number; interface: number };
          exclude_counts_by_type?: { item: number; category: number; interface: number };
          items: RuleBindingRow[];
        }>(`/api/v1/rules/${ruleId}/bindings?${qs.toString()}`);
        if (seq !== loadSeqRef.current) return;
        const nextCounts = res.counts_by_type || { item: 0, category: 0, interface: 0 };
        const nextItems = res.items || [];
        setRows(nextItems);
        setTotal(res.total || 0);
        setCounts(nextCounts);
        setExcludeCounts(res.exclude_counts_by_type || { item: 0, category: 0, interface: 0 });
        if (autoTargetRuleKeyRef.current !== String(ruleId)) {
          autoTargetRuleKeyRef.current = String(ruleId);
          if ((nextCounts[targetType] || 0) === 0) {
            const preferred = pickPreferredTargetType(nextCounts);
            if (preferred !== targetType) {
              setTargetType(preferred);
              setPage(1);
            }
          }
        }
        const canReuseIfaceItems =
          targetType === "interface" && !filterKw.trim() && !effectFilter && page === 1;
        if (canReuseIfaceItems) {
          setBoundInterfaceRows(nextItems);
          const codes = Array.from(
            new Set(
              nextItems
                .filter((it) => it.is_active !== false)
                .map((it) => String(it.item_code || "").trim())
                .filter(Boolean)
            )
          );
          onCountsChangedRef.current?.(
            (nextCounts.item || 0) + (nextCounts.category || 0) + (nextCounts.interface || 0),
            nextCounts,
            notifyMutation,
            codes
          );
        } else {
          onCountsChangedRef.current?.(
            (nextCounts.item || 0) + (nextCounts.category || 0) + (nextCounts.interface || 0),
            nextCounts,
            notifyMutation
          );
          if (notifyMutation) {
            void loadInterfaceBindings(nextCounts, false);
          }
        }
        if (notifyMutation) setCoverageKey((k) => k + 1);
      } catch (e) {
        if (seq !== loadSeqRef.current) return;
        onNotifyRef.current(e instanceof Error ? e.message : "加载三维绑定失败", true);
      } finally {
        if (seq === loadSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [ruleId, targetType, effectFilter, onlyUnmapped, page, filterKw, loadInterfaceBindings]
  );

  useEffect(() => {
    if (!ruleId) return;
    void loadServerBindings(false);
    return () => {
      loadSeqRef.current += 1;
    };
  }, [ruleId, loadServerBindings]);

  useEffect(() => {
    if (ruleId) return;
    const list = draftBindings || [];
    const c = { item: 0, category: 0, interface: 0 };
    const ec = { item: 0, category: 0, interface: 0 };
    for (const b of list) {
      c[b.target_type] = (c[b.target_type] || 0) + 1;
      if (b.binding_effect === "exclude") ec[b.target_type] = (ec[b.target_type] || 0) + 1;
    }
    setCounts(c);
    setExcludeCounts(ec);
    setBoundInterfaceRows(list.filter((b) => b.target_type === "interface"));
    const totalDraft = c.item + c.category + c.interface;
    if (totalDraft > 0 && autoTargetRuleKeyRef.current !== "__draft__" && (c[targetType] || 0) === 0) {
      autoTargetRuleKeyRef.current = "__draft__";
      const preferred = pickPreferredTargetType(c);
      if (preferred !== targetType) {
        setTargetType(preferred);
      }
    }
    const kw = filterKw.trim().toLowerCase();
    const filtered = list.filter((b) => {
      const eff = b.binding_effect || "include";
      const mappedCnt = b.his_item_count ?? b.his_items?.length ?? 0;
      return (
        b.target_type === targetType &&
        (!effectFilter || eff === effectFilter) &&
        (!(targetType === "item" && onlyUnmapped) || mappedCnt === 0) &&
        (!kw ||
          b.item_code.toLowerCase().includes(kw) ||
          (b.item_name || "").toLowerCase().includes(kw))
      );
    });
    setTotal(filtered.length);
    setRows(filtered.slice((page - 1) * pageSize, page * pageSize));
    setLoading(false);
  }, [ruleId, draftBindings, targetType, effectFilter, onlyUnmapped, page, filterKw]);

  // Coverage preview (works for both saved rule bindings and draft bindings)
  useEffect(() => {
    let cancelled = false;
    const loadPreview = async () => {
      let sourceBindings: RuleBindingRow[] = [];
      if (ruleId) {
        try {
          const allRes = await apiFetch<{ items: RuleBindingRow[] }>(
            `/api/v1/rules/${ruleId}/bindings?limit=200`
          );
          sourceBindings = allRes.items || [];
        } catch {
          sourceBindings = rows;
        }
      } else {
        sourceBindings = draftBindings || [];
      }
      if (sourceBindings.length === 0) {
        if (!cancelled) setCoverage(null);
        return;
      }
      try {
        const res = await apiFetch<CoveragePreview>("/api/v1/rules/bindings/coverage-preview", {
          method: "POST",
          body: JSON.stringify({
            bindings: sourceBindings.map((b) => ({
              target_type: b.target_type,
              binding_effect: b.binding_effect || "include",
              item_code: b.item_code,
              item_name: b.item_name,
              dept_code: b.dept_code,
              override_severity: b.override_severity,
              is_active: b.is_active
            }))
          })
        });
        if (!cancelled) setCoverage(res);
      } catch {
        if (!cancelled) setCoverage(null);
      }
    };
    void loadPreview();
    return () => {
      cancelled = true;
    };
  }, [ruleId, coverageKey, draftBindings]); // eslint-disable-line react-hooks/exhaustive-deps

  const searchCatalog = async (kw: string, mode: BindingTargetType, targetPage = 1) => {
    if (mode === "interface") return;
    const cleanKw = kw.trim();
    const safePage = Math.max(1, targetPage);
    const offset = (safePage - 1) * pickPageSize;
    const seq = ++pickSeqRef.current;

    setPickLoading(true);
    setPickOpen(true);
    setPickQuery(cleanKw);
    setPickPage(safePage);

    const qs = new URLSearchParams({
      limit: String(pickPageSize),
      offset: String(offset)
    });
    if (cleanKw) qs.set("keyword", cleanKw);

    try {
      if (mode === "item") {
        const res = await apiFetch<{
          total?: number;
          items: Array<{
            std_code: string;
            item_name?: string;
            std_name?: string;
            generic_name?: string | null;
            insur_code?: string | null;
          }>;
        }>(`/api/v1/catalog/std-items?${qs.toString()}`);
        if (seq !== pickSeqRef.current) return;
        const mapped = (res.items || []).map((i) => ({
          code: i.std_code,
          name: (i.item_name || i.std_name || i.generic_name || "").trim(),
          extra: i.insur_code ? `国码:${i.insur_code}` : undefined
        }));
        setPicks(mapped);
        setPickTotal(typeof res.total === "number" ? res.total : mapped.length);
      } else {
        const res = await apiFetch<
          Array<{ category_code: string; category_name: string; catalog_type: string }> |
          { total?: number; items: Array<{ category_code: string; category_name: string; catalog_type: string }> }
        >(`/api/v1/catalog/std-categories?${qs.toString()}`);
        if (seq !== pickSeqRef.current) return;
        const list = Array.isArray(res) ? res : res.items || [];
        const mapped = list.map((c) => ({
          code: c.category_code,
          name: c.category_name,
          extra: c.catalog_type
        }));
        setPicks(mapped);
        setPickTotal(
          Array.isArray(res)
            ? list.length
            : typeof res.total === "number"
              ? res.total
              : mapped.length
        );
      }
    } catch (e) {
      if (seq !== pickSeqRef.current) return;
      setPicks([]);
      setPickTotal(0);
      onNotifyRef.current(e instanceof Error ? e.message : "检索目录失败", true);
    } finally {
      if (seq === pickSeqRef.current) {
        setPickLoading(false);
      }
    }
  };

  const handleAdd = async () => {
    const code = newCode.trim();
    if (!code) return;
    const itemName =
      newName.trim() ||
      (targetType === "interface" ? interfaces.find((i) => i.code === code)?.name || code : code);

    const newRow: RuleBindingRow = {
      target_type: targetType,
      binding_effect: newEffect,
      item_code: code,
      item_name: itemName,
      dept_code: newDept.trim() || null,
      override_severity: (newOvrSev as RuleSeverity) || null,
      is_active: true
    };

    if (!ruleId) {
      const curList = draftBindings || [];
      if (
        curList.some(
          (b) =>
            b.target_type === targetType &&
            (b.binding_effect || "include") === newEffect &&
            b.item_code === code &&
            (b.dept_code || null) === newRow.dept_code
        )
      ) {
        return;
      }
      onRuleChange({ ...ruleForm, bindings: [...curList, newRow] });
      setNewCode("");
      setNewName("");
      setSearchText("");
      setSelectedPick(null);
      setNewDept("");
      setNewOvrSev("");
      setPickOpen(false);
      return;
    }

    try {
      const res = await apiFetch<{ added: number; skipped: number; snapshot_version: number }>(
        `/api/v1/rules/${ruleId}/bindings/batch`,
        { method: "POST", body: JSON.stringify({ bindings: [newRow] }) }
      );
      setNewCode("");
      setNewName("");
      setSearchText("");
      setSelectedPick(null);
      setNewDept("");
      setNewOvrSev("");
      setPickOpen(false);
      onNotify(
        res.added > 0
          ? `已添加${newEffect === "exclude" ? "排除" : "包含"}绑定 [${code}] 并热刷新 L1 缓存 (v${res.snapshot_version})`
          : `绑定 [${code}] 已存在，已跳过`
      );
      await loadServerBindings(res.added > 0);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "添加绑定失败", true);
    }
  };

  const handlePatch = async (row: RuleBindingRow, patch: Partial<RuleBindingRow>) => {
    if (!ruleId || !row.id) {
      const curList = draftBindings || [];
      onRuleChange({
        ...ruleForm,
        bindings: curList.map((b) =>
          b.target_type === row.target_type &&
          (b.binding_effect || "include") === (row.binding_effect || "include") &&
          b.item_code === row.item_code &&
          (b.dept_code || null) === (row.dept_code || null)
            ? { ...b, ...patch }
            : b
        )
      });
      return;
    }
    try {
      await apiFetch(`/api/v1/rules/${ruleId}/bindings/${row.id}`, {
        method: "PUT",
        body: JSON.stringify({
          binding_effect: patch.binding_effect !== undefined ? patch.binding_effect : (row.binding_effect || "include"),
          dept_code: patch.dept_code !== undefined ? patch.dept_code : row.dept_code,
          override_severity: patch.override_severity !== undefined ? patch.override_severity : row.override_severity,
          is_active: patch.is_active !== undefined ? patch.is_active : row.is_active
        })
      });
      onNotify(`已更新绑定 [${row.item_code}]`);
      await loadServerBindings(true);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "更新绑定失败", true);
    }
  };

  const handleToggleQuickInterface = async (code: string) => {
    if (isReadOnly) return;
    const existing = boundInterfaceRows.find(
      (b) => b.item_code === code && (b.binding_effect || "include") === "include"
    );
    const label = interfaces.find((i) => i.code === code)?.name || code;

    if (!ruleId) {
      const curList = draftBindings || [];
      if (existing) {
        onRuleChange({
          ...ruleForm,
          bindings: curList.filter(
            (b) =>
              !(
                b.target_type === "interface" &&
                (b.binding_effect || "include") === "include" &&
                b.item_code === code
              )
          )
        });
      } else {
        onRuleChange({
          ...ruleForm,
          bindings: [
            ...curList,
            {
              target_type: "interface",
              binding_effect: "include",
              item_code: code,
              item_name: label,
              dept_code: null,
              override_severity: null,
              is_active: true
            }
          ]
        });
      }
      return;
    }

    setQuickBusyCode(code);
    try {
      if (existing?.id) {
        await apiFetch(`/api/v1/rules/${ruleId}/bindings/${existing.id}`, { method: "DELETE" });
        onNotify(`已移除接口事件 [${code} · ${label}]`);
      } else {
        const res = await apiFetch<{ added: number; skipped: number; snapshot_version: number }>(
          `/api/v1/rules/${ruleId}/bindings/batch`,
          {
            method: "POST",
            body: JSON.stringify({
              bindings: [
                {
                  target_type: "interface",
                  binding_effect: "include",
                  item_code: code,
                  item_name: label,
                  dept_code: null,
                  override_severity: null,
                  is_active: true
                }
              ]
            })
          }
        );
        onNotify(
          res.added > 0
            ? `已添加接口事件 [${code} · ${label}] (v${res.snapshot_version})`
            : `接口事件 [${code}] 已存在`
        );
      }
      await Promise.all([loadServerBindings(true), loadInterfaceBindings()]);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "切换接口事件绑定失败", true);
    } finally {
      setQuickBusyCode("");
    }
  };

  const handleDelete = async (row: RuleBindingRow) => {
    if (!ruleId || !row.id) {
      const curList = draftBindings || [];
      onRuleChange({
        ...ruleForm,
        bindings: curList.filter(
          (b) =>
            !(
              b.target_type === row.target_type &&
              (b.binding_effect || "include") === (row.binding_effect || "include") &&
              b.item_code === row.item_code &&
              (b.dept_code || null) === (row.dept_code || null)
            )
        )
      });
      return;
    }
    try {
      await apiFetch(`/api/v1/rules/${ruleId}/bindings/${row.id}`, { method: "DELETE" });
      onNotify(`已移除绑定 [${row.item_code}]`);
      await loadServerBindings(true);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "移除绑定失败", true);
    }
  };

  const searchBatchCandidates = async () => {
    setBatchLoading(true);
    try {
      const qs = new URLSearchParams({ limit: "100" });
      if (batchKw.trim()) qs.set("keyword", batchKw.trim());
      if (batchPrefix.trim()) qs.set("code_prefix", batchPrefix.trim());
      if (batchCatalogType) qs.set("catalog_type", batchCatalogType);
      if (batchMappedOnly) qs.set("mapped_only", "true");
      const res = await apiFetch<{ total: number; items: BatchCandidateItem[] }>(
        `/api/v1/rules/bindings/batch-candidates?${qs.toString()}`
      );
      setBatchItems(res.items || []);
      setBatchSelected({});
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "检索批量候选项目失败", true);
    } finally {
      setBatchLoading(false);
    }
  };

  const handleBatchAddCommit = async () => {
    const picked = batchItems.filter((i) => batchSelected[i.std_code]);
    if (picked.length === 0) {
      onNotify("请先勾选要添加的项目", true);
      return;
    }
    const batchRows: RuleBindingRow[] = picked.map((it) => ({
      target_type: "item",
      binding_effect: batchEffect,
      item_code: it.std_code,
      item_name: it.item_name,
      dept_code: batchDept.trim() || null,
      override_severity: (batchOvrSev as RuleSeverity) || null,
      is_active: true
    }));
    if (!ruleId) {
      const curList = draftBindings || [];
      const sigs = new Set(
        curList.map((b) => `${b.target_type}|${b.binding_effect || "include"}|${b.item_code}|${b.dept_code || ""}`)
      );
      const toAdd = batchRows.filter(
        (b) => !sigs.has(`${b.target_type}|${b.binding_effect || "include"}|${b.item_code}|${b.dept_code || ""}`)
      );
      onRuleChange({ ...ruleForm, bindings: [...curList, ...toAdd] });
      onNotify(`已批量加入 ${toAdd.length} 项到草稿绑定`);
      setBatchOpen(false);
      return;
    }
    setBatchSubmitting(true);
    try {
      const res = await apiFetch<{ added: number; skipped: number; snapshot_version: number }>(
        `/api/v1/rules/${ruleId}/bindings/batch`,
        { method: "POST", body: JSON.stringify({ bindings: batchRows }) }
      );
      onNotify(`批量添加完成：新增 ${res.added} 项，跳过重复 ${res.skipped} 项 (v${res.snapshot_version})`);
      setBatchOpen(false);
      await loadServerBindings(res.added > 0);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "批量添加绑定失败", true);
    } finally {
      setBatchSubmitting(false);
    }
  };

  const openQuickMap = useCallback(
    async (mode: "single" | "queue", focusRow?: RuleBindingRow) => {
      setQuickMapLoading(true);
      try {
        let allItemRows: RuleBindingRow[] = [];
        if (ruleId) {
          const res = await apiFetch<{ items: RuleBindingRow[] }>(
            `/api/v1/rules/${ruleId}/bindings?target_type=item&limit=200`
          );
          allItemRows = res.items || [];
        } else {
          allItemRows = (draftBindings || []).filter((b) => b.target_type === "item");
        }
        const mappedRows = allItemRows.filter((r) => (r.his_item_count ?? r.his_items?.length ?? 0) > 0);
        if (mode === "single") {
          if (!focusRow) return;
          const freshFocus = allItemRows.find((r) => r.item_code === focusRow.item_code) || focusRow;
          setQuickMapMode("single");
          setQuickMapQueue([freshFocus]);
          setQuickMapIdx(0);
          setQuickMapPeers(mappedRows);
          setQuickMapOpen(true);
        } else {
          const unmappedRows = allItemRows.filter(
            (r) => (r.his_item_count ?? r.his_items?.length ?? 0) === 0
          );
          if (unmappedRows.length === 0) {
            onNotifyRef.current("当前未对码项来自目录分类展开，请前往目录对码中心处理");
            return;
          }
          setQuickMapMode("queue");
          setQuickMapQueue(unmappedRows);
          setQuickMapIdx(0);
          setQuickMapPeers(mappedRows);
          setQuickMapOpen(true);
        }
      } catch (e) {
        onNotifyRef.current(e instanceof Error ? e.message : "加载待对码项目失败", true);
      } finally {
        setQuickMapLoading(false);
      }
    },
    [ruleId, draftBindings]
  );

  const handleQuickMapSuccess = useCallback(
    async (mappedItemCode: string) => {
      if (ruleId) {
        await loadServerBindings(false);
      }
      setCoverageKey((k) => k + 1);
      if (quickMapMode === "single") {
        setQuickMapOpen(false);
        return;
      }
      if (ruleId) {
        try {
          const res = await apiFetch<{ items: RuleBindingRow[] }>(
            `/api/v1/rules/${ruleId}/bindings?target_type=item&limit=200`
          );
          const allItemRows = res.items || [];
          const mappedRows = allItemRows.filter((r) => (r.his_item_count ?? r.his_items?.length ?? 0) > 0);
          setQuickMapPeers(mappedRows);
        } catch {
          // Keep existing peers on transient error
        }
      }
      setQuickMapQueue((prev) => {
        const remaining = prev.filter((it) => it.item_code !== mappedItemCode);
        if (remaining.length === 0) {
          setQuickMapOpen(false);
          onNotifyRef.current("本规则全部直接绑定项已完成对码");
        } else {
          setQuickMapIdx((i) => Math.min(i, remaining.length - 1));
        }
        return remaining;
      });
    },
    [ruleId, loadServerBindings, quickMapMode]
  );

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const visitIsAll = !ruleForm.visit_scopes || ruleForm.visit_scopes.length === 0 || ruleForm.visit_scopes.includes("*");
  const patientIsAll = !ruleForm.patient_scopes || ruleForm.patient_scopes.length === 0 || ruleForm.patient_scopes.includes("*");
  const selectedScenes = Array.isArray(ac.audit_scenes) ? ac.audit_scenes : [];
  const deptScopeMode = (ac.dept_scope_mode || "all") as DeptScopeMode;
  const deptScopeCodes = Array.isArray(ac.dept_scope_codes) ? ac.dept_scope_codes : [];
  const deptMatchBasis = (ac.dept_match_basis || "encounter_dept") as DeptMatchBasis;
  const rolloutMode = (ac.rollout_mode || "enforce") as RolloutMode;
  const dateBasis = (ac.effective_date_basis || "eval_time") as EffectiveDateBasis;
  const selfPayPolicy = resolveSelfPayPolicy(ac);
  const allBatchChecked = batchItems.length > 0 && batchItems.every((i) => batchSelected[i.std_code]);

  const showBindings = sectionMode !== "scope";
  const showScope = sectionMode !== "bindings";
  const hasRegMeta = Boolean(
    ac.regulatory_meta?.qual_score_band ||
      ac.regulatory_meta?.negative_list_code ||
      ac.regulatory_meta?.policy_doc_ref
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, flexShrink: 0, minWidth: 0 }}>
      {/* Plain-Chinese Scope Summary + Simulator Trigger */}
      {showScope && (
      <div
        style={{
          background: "#eef2ff",
          border: "1px solid #c7d2fe",
          borderRadius: 10,
          padding: "8px 12px",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap"
        }}
      >
        <div style={{ fontSize: 12.5, color: "#312e81", lineHeight: 1.5, flex: "1 1 320px" }}>
          <strong style={{ marginRight: 6 }}>适用范围白话摘要：</strong>
          {scopeSummaryCn}
        </div>
        <button
          type="button"
          className="btn btn-sm"
          style={{ background: "#fff", borderColor: "#a5b4fc", color: "#4338ca", flexShrink: 0 }}
          onClick={() => setSimOpen(true)}
        >
          <Search size={12} /> 范围诊断模拟
        </button>
      </div>
      )}

      {/* Card A: 3D Bindings */}
      {showBindings && (
      <div
        style={{
          background: "#ffffff",
          border: "1px solid var(--border)",
          borderRadius: 10,
          padding: 11,
          display: "flex",
          flexDirection: "column",
          gap: 10
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 13, color: "#0F172A" }}>
              A · 绑定适用对象（支持项目 / 分类 / 接口事件，可选）
            </strong>
            {isReadOnly && (
              <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                总院下发 · 只读查看
              </span>
            )}
          </div>
          <span className="pill pill-blue" style={{ fontSize: 11, fontWeight: 700 }}>
            共 {(counts.item || 0) + (counts.category || 0) + (counts.interface || 0)} 项
          </span>
        </div>

        {/* Cross-dimension bound objects quick overview */}
        <div
          style={{
            display: "flex",
            gap: 6,
            flexWrap: "wrap",
            alignItems: "center",
            padding: "8px 10px",
            borderRadius: 8,
            background: "#f8fafc",
            border: "1px dashed #cbd5e1",
            minHeight: 36
          }}
        >
          {boundInterfaceRows.map((b) => {
            const eff: BindingEffect = b.binding_effect || "include";
            const label = b.item_name || interfaces.find((i) => i.code === b.item_code)?.name || b.item_code;
            const isExcl = eff === "exclude";
            return (
              <span
                key={`ov-iface-${b.id || b.item_code}-${eff}`}
                className={`pill ${isExcl ? "pill-red" : "pill-blue"}`}
                style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}
                onClick={() => {
                  setTargetType("interface");
                  setPage(1);
                }}
                title="点击查看接口事件绑定详情"
              >
                {isExcl ? "排除接口" : "接口"} · {b.item_code} {label !== b.item_code ? label : ""}
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDelete(b);
                    }}
                    style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit", display: "inline-flex" }}
                    title="移除该接口事件绑定"
                  >
                    <X size={10} />
                  </button>
                )}
              </span>
            );
          })}
          {counts.category > 0 && (
            <button
              type="button"
              className="pill pill-purple"
              style={{ fontSize: 11, cursor: "pointer", border: 0 }}
              onClick={() => {
                setTargetType("category");
                setPage(1);
              }}
            >
              目录分类 · {counts.category} 项
            </button>
          )}
          {counts.item > 0 && (
            <button
              type="button"
              className="pill pill-gray"
              style={{ fontSize: 11, cursor: "pointer", border: "1px solid #cbd5e1", background: "#fff" }}
              onClick={() => {
                setTargetType("item");
                setPage(1);
              }}
            >
              标准项目 · {counts.item} 项
            </button>
          )}
          {boundInterfaceRows.length === 0 && counts.category === 0 && counts.item === 0 && (
            <span style={{ fontSize: 11.5, color: "#94a3b8" }}>
              暂未绑定适用对象（可在下方选择标准项目 / 目录分类 / 接口事件添加）
            </span>
          )}
        </div>

      {/* Coverage Preview Bar */}
      {coverage && (
        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "center",
            padding: "7px 12px",
            borderRadius: 8,
            background: coverage.unmapped_std_items > 0 ? "#fffbeb" : "#f0fdf4",
            border: `1px solid ${coverage.unmapped_std_items > 0 ? "#fde68a" : "#bbf7d0"}`,
            fontSize: 11.5
          }}
        >
          <Layers size={13} style={{ color: coverage.unmapped_std_items > 0 ? "#b45309" : "#15803d" }} />
          <span>有效覆盖标准项 <strong>{coverage.covered_std_items}</strong></span>
          <span>本院已对码 <strong>{coverage.mapped_his_items}</strong></span>
          {coverage.unmapped_std_items > 0 && (
            <button
              type="button"
              disabled={quickMapLoading}
              onClick={() => void openQuickMap("queue")}
              style={{
                border: "1px solid #f59e0b",
                background: "#fef3c7",
                color: "#92400e",
                borderRadius: 6,
                padding: "2px 9px",
                fontSize: 11.5,
                fontWeight: 700,
                cursor: quickMapLoading ? "wait" : "pointer",
                marginLeft: "auto"
              }}
              title="按队列逐条处理本规则直接绑定的未对码项目"
            >
              {quickMapLoading ? "加载队列..." : `未对码 ${coverage.unmapped_std_items} 项 · 一键逐条对码 →`}
            </button>
          )}
          {(coverage.exclude_item_count > 0 || coverage.exclude_category_count > 0) && (
            <span style={{ color: "#dc2626" }}>
              已排除 {coverage.exclude_item_count} 项 / {coverage.exclude_category_count} 分类
            </span>
          )}
        </div>
      )}

      {/* Lower 3D Binding Section */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div className="rs-chip-row">
          {(
            [
              { k: "item", label: `标准项目 (${counts.item}${excludeCounts.item ? ` / 排${excludeCounts.item}` : ""})` },
              { k: "category", label: `目录分类 (${counts.category}${excludeCounts.category ? ` / 排${excludeCounts.category}` : ""})` },
              { k: "interface", label: `接口事件 (${counts.interface}${excludeCounts.interface ? ` / 排${excludeCounts.interface}` : ""})` }
            ] as const
          ).map((t) => (
            <button
              key={t.k}
              type="button"
              className={`rs-chip ${targetType === t.k ? "active" : ""}`}
              onClick={() => {
                setTargetType(t.k);
                setPage(1);
                if (t.k !== "item") {
                  setOnlyUnmapped(false);
                  setQuickMapOpen(false);
                }
                setNewCode("");
                setNewName("");
                setSearchText("");
                setSelectedPick(null);
                resetPicker();
              }}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <select
            className="select"
            value={effectFilter}
            onChange={(e) => {
              setEffectFilter(e.target.value as "" | BindingEffect);
              setPage(1);
            }}
            style={{ width: 96, height: 28, fontSize: 11.5 }}
          >
            <option value="">全部作用</option>
            <option value="include">仅包含</option>
            <option value="exclude">仅排除</option>
          </select>
          {targetType === "item" && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                setOnlyUnmapped((v) => !v);
                setPage(1);
              }}
              style={{
                height: 28,
                fontSize: 11.5,
                padding: "0 9px",
                background: onlyUnmapped ? "#fffbeb" : "#fff",
                borderColor: onlyUnmapped ? "#f59e0b" : "var(--border)",
                color: onlyUnmapped ? "#b45309" : "var(--text-sub)",
                fontWeight: onlyUnmapped ? 700 : 500
              }}
            >
              仅看未对码{onlyUnmapped ? " ✓" : ""}
            </button>
          )}
          <div style={{ position: "relative" }}>
            <Search size={12} style={{ position: "absolute", left: 8, top: 8, color: "#94a3b8" }} />
            <input
              className="input"
              value={filterKw}
              onChange={(e) => {
                setFilterKw(e.target.value);
                setPage(1);
              }}
              placeholder={targetType === "item" ? "过滤标准码/本院码/名称..." : "过滤编码/名称..."}
              style={{ width: 170, fontSize: 11.5, paddingLeft: 24, height: 28 }}
            />
          </div>
          {targetType === "item" && !isReadOnly && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 28 }}
              onClick={() => {
                setBatchOpen(true);
                setBatchItems([]);
                setBatchSelected({});
              }}
            >
              <Plus size={12} /> 批量按通用名/前缀
            </button>
          )}
        </div>
      </div>

      {targetType === "interface" && !isReadOnly && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ fontSize: 11.5, color: "#64748b" }}>常用接口事件：</span>
          {QUICK_INTERFACE_CODES.map((code) => {
            const hit = interfaces.find((x) => x.code === code);
            const selected = boundInterfaceRows.some(
              (x) => x.item_code === code && (x.binding_effect || "include") === "include"
            );
            const busyThis = quickBusyCode === code;
            return (
              <button
                key={code}
                type="button"
                disabled={busyThis}
                className="btn btn-sm"
                onClick={() => void handleToggleQuickInterface(code)}
                style={{
                  fontSize: 11.5,
                  height: 26,
                  padding: "0 9px",
                  background: selected ? "#eef2ff" : "#fff",
                  borderColor: selected ? "#818cf8" : "var(--border)",
                  color: selected ? "#3730a3" : "var(--text-sub)",
                  fontWeight: selected ? 700 : 500,
                  opacity: busyThis ? 0.6 : 1
                }}
              >
                {selected ? "✓ " : "+ "}
                {code} · {hit?.name || "事件"}
              </button>
            );
          })}
        </div>
      )}

      {!isReadOnly && (
      <div
        ref={pickBoxRef}
        style={{
          display: "flex",
          gap: 6,
          flexWrap: "wrap",
          alignItems: "center",
          position: "relative",
          background: "#f8fafc",
          padding: 8,
          borderRadius: 8,
          border: "1px solid var(--border)"
        }}
      >
        <select
          className="select"
          value={newEffect}
          onChange={(e) => setNewEffect(e.target.value as BindingEffect)}
          style={{ width: 78, fontSize: 12, color: newEffect === "exclude" ? "#dc2626" : undefined }}
        >
          <option value="include">包含</option>
          <option value="exclude">排除</option>
        </select>

        {targetType === "interface" ? (
          <select
            className="select"
            data-binding-input="true"
            value={newCode}
            onChange={(e) => {
              const code = e.target.value;
              setNewCode(code);
              setNewName(interfaces.find((i) => i.code === code)?.name || "");
            }}
            style={{ flex: "1 1 150px", minWidth: 130, fontSize: 12 }}
          >
            <option value="">-- 选择标准业务触发环节 --</option>
            {interfaces.map((ev) => (
              <option key={ev.code} value={ev.code}>
                {ev.code} · {ev.name}
              </option>
            ))}
          </select>
        ) : (
          <>
            <div
              style={{
                position: "relative",
                flex: "1 1 180px",
                minWidth: 150,
                display: "flex",
                alignItems: "center"
              }}
            >
              <input
                className="input"
                data-binding-input="true"
                value={searchText}
                title={
                  selectedPick
                    ? [formatPickDisplay(selectedPick), selectedPick.extra].filter(Boolean).join(" · ")
                    : undefined
                }
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchText(val);
                  setNewCode(val);
                  if (selectedPick) {
                    if (!val.trim() && newName === (selectedPick.name || selectedPick.code)) {
                      setNewName("");
                    }
                    setSelectedPick(null);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    const kw = selectedPick ? (selectedPick.name || selectedPick.code) : searchText;
                    void searchCatalog(kw, targetType, 1);
                  } else if (e.key === "Escape") {
                    setPickOpen(false);
                  }
                }}
                placeholder={
                  targetType === "item"
                    ? "输入标准编码/名称，回车或点检索..."
                    : "输入目录分类编码/名称，回车或点检索..."
                }
                style={{ width: "100%", fontSize: 12, paddingRight: searchText ? 24 : undefined }}
              />
              {searchText && (
                <button
                  type="button"
                  aria-label="清空已选项目"
                  onClick={() => {
                    if (selectedPick && newName === (selectedPick.name || selectedPick.code)) {
                      setNewName("");
                    }
                    setSearchText("");
                    setNewCode("");
                    setSelectedPick(null);
                  }}
                  style={{
                    position: "absolute",
                    right: 6,
                    border: 0,
                    background: "transparent",
                    color: "#94a3b8",
                    cursor: "pointer",
                    padding: 0,
                    display: "inline-flex",
                    alignItems: "center"
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
            <button
              type="button"
              className="btn btn-sm"
              disabled={pickLoading}
              onClick={() => {
                const kw = selectedPick ? (selectedPick.name || selectedPick.code) : searchText;
                void searchCatalog(kw, targetType, 1);
              }}
            >
              <Search size={12} /> {pickLoading ? "检索中..." : "检索"}
            </button>
          </>
        )}
        <input
          className="input"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="名称备注"
          style={{ flex: "1 1 105px", minWidth: 96, fontSize: 12 }}
        />
        <DeptCodePicker
          value={newDept}
          onChange={setNewDept}
          placeholder="限定科室(全院)"
          allowClear
          clearLabel="全院通用"
          width={145}
        />
        <select
          className="select"
          value={newOvrSev}
          onChange={(e) => setNewOvrSev(e.target.value)}
          style={{ flex: "0 1 116px", minWidth: 100, fontSize: 12 }}
        >
          <option value="">跟随规则级别</option>
          {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
            <option key={k} value={k}>覆写:{SEVERITY_META[k].label}</option>
          ))}
        </select>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleAdd()}>
          <Plus size={12} /> 添加绑定
        </button>

        {pickOpen && (() => {
          const pickTotalPages = Math.max(1, Math.ceil(pickTotal / pickPageSize));
          return (
            <div
              className="card"
              style={{
                position: "absolute",
                top: 44,
                left: 8,
                width: 520,
                maxWidth: "calc(100% - 16px)",
                zIndex: 50,
                padding: 0,
                display: "flex",
                flexDirection: "column",
                overflow: "hidden",
                boxShadow: "var(--shadow-elevated)"
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 11,
                  color: "var(--text-muted)",
                  padding: "6px 10px",
                  borderBottom: "1px solid var(--border)",
                  background: "#f8fafc"
                }}
              >
                <span>
                  {pickLoading
                    ? "检索中..."
                    : `点击选中（共 ${pickTotal} 项${pickQuery ? ` · 关键词「${pickQuery}」` : ""}）`}
                </span>
                <button
                  type="button"
                  aria-label="关闭检索结果"
                  onClick={() => setPickOpen(false)}
                  style={{ border: 0, background: "transparent", cursor: "pointer", padding: "0 2px" }}
                >
                  ✕
                </button>
              </div>
              <div
                style={{
                  maxHeight: 240,
                  overflowY: "auto",
                  padding: "4px 6px",
                  opacity: pickLoading ? 0.55 : 1,
                  transition: "opacity 0.12s ease"
                }}
              >
                {pickLoading && picks.length === 0 && (
                  <div style={{ padding: "16px 8px", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                    检索中...
                  </div>
                )}
                {!pickLoading && picks.length === 0 && (
                  <div style={{ padding: "16px 8px", textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
                    {targetType === "item" ? "未检索到匹配的标准项目" : "未检索到匹配的目录分类"}
                  </div>
                )}
                {picks.map((p, idx) => (
                  <div
                    key={`${p.code}-${idx}`}
                    title={[p.name, p.code, p.extra].filter(Boolean).join(" | ")}
                    onClick={() => {
                      setSelectedPick(p);
                      setNewCode(p.code);
                      setNewName(p.name || p.code);
                      setSearchText(formatPickDisplay(p));
                      setPickOpen(false);
                    }}
                    style={{
                      padding: "6px 8px",
                      borderRadius: 6,
                      cursor: "pointer",
                      fontSize: 12,
                      display: "flex",
                      flexDirection: "column",
                      gap: 2,
                      borderBottom: "1px solid #f1f5f9"
                    }}
                  >
                    <strong
                      style={{
                        color: "#0f172a",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap"
                      }}
                    >
                      {p.name || p.code}
                    </strong>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 10.5,
                        color: "var(--text-muted)",
                        fontFamily: "ui-monospace, Consolas, monospace"
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {p.code}
                      </span>
                      {p.extra && <span style={{ flexShrink: 0 }}>{p.extra}</span>}
                    </div>
                  </div>
                ))}
              </div>
              {pickTotal > pickPageSize && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 10px",
                    borderTop: "1px solid var(--border)",
                    background: "#f8fafc",
                    fontSize: 11,
                    color: "var(--text-sub)"
                  }}
                >
                  <span>
                    第 {pickPage} / {pickTotalPages} 页（每页 {pickPageSize} 项）
                  </span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 22, padding: "0 6px", fontSize: 11 }}
                      disabled={pickLoading || pickPage <= 1}
                      onClick={() => void searchCatalog(pickQuery, targetType, pickPage - 1)}
                    >
                      <ChevronLeft size={11} /> 上一页
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 22, padding: "0 6px", fontSize: 11 }}
                      disabled={pickLoading || pickPage >= pickTotalPages}
                      onClick={() => void searchCatalog(pickQuery, targetType, pickPage + 1)}
                    >
                      下一页 <ChevronRight size={11} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })()}
      </div>
      )}

      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: -4 }}>
        冲突优先级：具体项目 &gt; 子分类 &gt; 父分类；限定科室 &gt; 全院通用；同权重时「排除」优先于「包含」。
      </div>

      <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflowX: "auto", flexShrink: 0 }}>
        <table className="table rs-bindings-table" style={{ width: "100%" }}>
          <thead>
            <tr>
              <th style={{ width: 66, whiteSpace: "nowrap" }}>作用</th>
              <th style={{ minWidth: 105, whiteSpace: "nowrap" }}>目标编码</th>
              {targetType === "item" && (
                <th style={{ minWidth: 112, whiteSpace: "nowrap" }}>本院编码</th>
              )}
              <th style={{ minWidth: 85, whiteSpace: "nowrap" }}>名称</th>
              <th style={{ width: 125, whiteSpace: "nowrap" }}>限定科室</th>
              <th style={{ width: 98, whiteSpace: "nowrap" }}>覆写级别</th>
              <th style={{ width: 48, whiteSpace: "nowrap" }}>启用</th>
              <th style={{ width: 36, whiteSpace: "nowrap" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr><td colSpan={targetType === "item" ? 8 : 7} style={{ textAlign: "center", padding: 14, color: "var(--text-muted)" }}>加载中...</td></tr>
            )}
            {!loading &&
              rows.map((row, idx) => {
                const eff: BindingEffect = row.binding_effect || "include";
                const isQuickMapActive =
                  quickMapOpen && quickMapQueue[quickMapIdx]?.item_code === row.item_code;
                return (
                  <tr
                    key={row.id || `${row.target_type}-${eff}-${row.item_code}-${idx}`}
                    style={{
                      background: isQuickMapActive
                        ? "#eef2ff"
                        : eff === "exclude"
                          ? "#fef2f2"
                          : undefined
                    }}
                  >
                    <td>
                      <select
                        className="select"
                        value={eff}
                        disabled={isReadOnly}
                        onChange={(e) => void handlePatch(row, { binding_effect: e.target.value as BindingEffect })}
                        style={{
                          height: 24,
                          fontSize: 11,
                          padding: "0 4px",
                          color: eff === "exclude" ? "#b91c1c" : "#1d4ed8",
                          fontWeight: 700
                        }}
                      >
                        <option value="include">包含</option>
                        <option value="exclude">排除</option>
                      </select>
                    </td>
                    <td
                      style={{
                        fontFamily: "ui-monospace, Consolas, monospace",
                        wordBreak: "break-all",
                        minWidth: 105,
                        maxWidth: 185
                      }}
                    >
                      {row.item_code}
                    </td>
                    {targetType === "item" && (() => {
                      const hisItems =
                        row.his_items && row.his_items.length > 0
                          ? row.his_items
                          : (row.his_item_codes || []).map((c) => ({
                              code: c,
                              name: null as string | null,
                              match_kind: "direct" as const
                            }));
                      const hisCount = row.his_item_count ?? hisItems.length;
                      if (hisCount === 0) {
                        return (
                          <td style={{ whiteSpace: "nowrap" }}>
                            <button
                              type="button"
                              onClick={() => void openQuickMap("single", row)}
                              style={{
                                border: "1px solid #fde68a",
                                background: "#fffbeb",
                                color: "#b45309",
                                borderRadius: 5,
                                padding: "2px 7px",
                                fontSize: 11,
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap"
                              }}
                              title="打开右侧便捷对码抽屉"
                            >
                              未对码 · 去对码
                            </button>
                          </td>
                        );
                      }
                      const shown = hisItems.slice(0, 2);
                      const kindLabel = (k?: string) =>
                        k === "bridge" ? " (双轨桥接)" : k === "alt" ? " (附加标准码)" : "";
                      const tooltipLines = hisItems
                        .slice(0, 10)
                        .map((it) => `${it.code}${it.name ? ` · ${it.name}` : ""}${kindLabel(it.match_kind)}`);
                      if (hisCount > 10) tooltipLines.push(`等共 ${hisCount} 项`);
                      return (
                        <td title={tooltipLines.join("\n")} style={{ minWidth: 112, maxWidth: 200 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                            {shown.map((it) => (
                              <span
                                key={it.code}
                                style={{
                                  background: "#F0FDF4",
                                  color: "#166534",
                                  border: "1px solid #BBF7D0",
                                  borderRadius: 4,
                                  padding: "1px 5px",
                                  fontSize: 11,
                                  fontFamily: "ui-monospace, Consolas, monospace",
                                  whiteSpace: "nowrap",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 3
                                }}
                              >
                                {it.code}
                                {it.match_kind === "bridge" && (
                                  <span
                                    style={{
                                      background: "#e0e7ff",
                                      color: "#3730a3",
                                      borderRadius: 3,
                                      padding: "0 3px",
                                      fontSize: 9.5,
                                      fontWeight: 700,
                                      fontFamily: "sans-serif"
                                    }}
                                  >
                                    桥
                                  </span>
                                )}
                                {it.match_kind === "alt" && (
                                  <span
                                    style={{
                                      background: "#f3e8ff",
                                      color: "#6b21a8",
                                      borderRadius: 3,
                                      padding: "0 3px",
                                      fontSize: 9.5,
                                      fontWeight: 700,
                                      fontFamily: "sans-serif"
                                    }}
                                  >
                                    附
                                  </span>
                                )}
                              </span>
                            ))}
                            {hisCount > 2 && (
                              <span
                                className="tabular"
                                style={{
                                  background: "#F1F5F9",
                                  color: "#475569",
                                  border: "1px solid #CBD5E1",
                                  borderRadius: 4,
                                  padding: "1px 4px",
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  whiteSpace: "nowrap"
                                }}
                              >
                                +{hisCount - 2}
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })()}
                    <td style={{ minWidth: 85 }}>
                      <strong>{row.item_name || interfaces.find((i) => i.code === row.item_code)?.name || "-"}</strong>
                    </td>
                    <td>
                      {isReadOnly ? (
                        <span style={{ fontSize: 11.5, color: "var(--text-sub)" }}>
                          {row.dept_code ? formatDeptLabel(row.dept_code, deptByCode) : "全院通用"}
                        </span>
                      ) : (
                        <DeptCodePicker
                          value={row.dept_code || ""}
                          onChange={(val) => {
                            const v = val.trim() || null;
                            if (v !== (row.dept_code || null)) void handlePatch(row, { dept_code: v });
                          }}
                          placeholder="全院通用"
                          allowClear
                          clearLabel="全院通用"
                          compact
                        />
                      )}
                    </td>
                    <td>
                      <select
                        className="select"
                        value={row.override_severity || ""}
                        onChange={(e) => void handlePatch(row, { override_severity: (e.target.value as RuleSeverity) || null })}
                        style={{ height: 25, fontSize: 11.5, padding: "0 4px" }}
                        disabled={isReadOnly || eff === "exclude"}
                      >
                        <option value="">跟随规则</option>
                        {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
                          <option key={k} value={k}>
                            {severityMeta(k).label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <label className="toggle">
                        <input
                          type="checkbox"
                          checked={row.is_active}
                          disabled={isReadOnly}
                          onChange={(e) => void handlePatch(row, { is_active: e.target.checked })}
                        />
                        <span className="toggle-slider blue" />
                      </label>
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => void handleDelete(row)}
                        style={{
                          border: 0,
                          background: "transparent",
                          color: isReadOnly ? "#cbd5e1" : "#94a3b8",
                          cursor: isReadOnly ? "not-allowed" : "pointer"
                        }}
                        title={isReadOnly ? "总院下发规则只读" : "移除绑定"}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
            {!loading && rows.length === 0 && (
              <tr>
                <td colSpan={targetType === "item" ? 8 : 7} style={{ textAlign: "center", padding: 18, color: "var(--text-muted)" }}>
                  当前维度暂无绑定记录，可在上方快速添加或批量筛选加入
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {total > pageSize && (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11.5 }}>
          <span style={{ color: "var(--text-muted)" }}>共 {total} 条绑定</span>
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={12} />
            </button>
            <span className="tabular">{page} / {totalPages}</span>
            <button type="button" className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              <ChevronRight size={12} />
            </button>
          </div>
        </div>
      )}
      </div>
      )}

      {/* Scope & Basic Attributes Card (B) */}
      {showScope && (
      <fieldset disabled={isReadOnly} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <div
        style={{
          background: "#f8fafc",
          border: "1px solid var(--border)",
          borderRadius: 10,
          padding: 11,
          display: "flex",
          flexDirection: "column",
          gap: 10
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 13, color: "#0F172A" }}>B · 适用范围与基础属性</strong>
        </div>
        <div className="rs-grid-code-cat">
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>规则编码</div>
            <input
              className="input"
              value={ruleForm.rule_code || ""}
              onChange={(e) => onRuleChange({ ...ruleForm, rule_code: e.target.value })}
              style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12 }}
            />
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>所属规则分类</div>
            <select
              className="select"
              value={ruleForm.category_code || ""}
              onChange={(e) => onRuleChange({ ...ruleForm, category_code: e.target.value || null })}
            >
              <option value="">未分类</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rule Kind & Execution Track (always visible) */}
        <div className="rs-grid-2col">
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>规则类型</div>
            <select
              className="select"
              value={ruleForm.rule_kind}
              onChange={(e) => onRuleChange({ ...ruleForm, rule_kind: e.target.value as RuleKind })}
            >
              <option value="ast">条件积木 (ast)</option>
              <option value="python_builtin">原生公式 (python_builtin)</option>
              <option value="operator">专项算子 (operator)</option>
              <option value="builtin">系统内建 (builtin)</option>
              <option value="semantic">语义规则 (semantic)</option>
            </select>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>执行轨道</div>
            <select
              className="select"
              value={ruleForm.rule_track}
              onChange={(e) => onRuleChange({ ...ruleForm, rule_track: e.target.value as RuleTrack })}
            >
              <option value="deterministic">确定性快轨</option>
              <option value="ai_assisted">AI辅助慢轨</option>
            </select>
          </div>
        </div>

        {/* Visit & Patient Scopes */}
        <div className="rs-grid-2col">
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)", marginBottom: 5 }}>就诊范围（不限或可多选）</div>
            <div className="rs-chip-row">
              <button
                type="button"
                onClick={() => setWildcardScope("visit_scopes")}
                className={`rs-chip ${visitIsAll ? "primary-active" : ""}`}
              >
                全场景
              </button>
              {visitScopeOptions.map((opt) => {
                const checked = !visitIsAll && (ruleForm.visit_scopes || []).includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleScope("visit_scopes", opt.code)}
                    className={`rs-chip ${checked ? "primary-active" : ""}`}
                  >
                    {opt.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)", marginBottom: 5 }}>参保人群（不限或可多选）</div>
            <div className="rs-chip-row">
              <button
                type="button"
                onClick={() => setWildcardScope("patient_scopes")}
                className={`rs-chip ${patientIsAll ? "primary-active" : ""}`}
              >
                全人群
              </button>
              {patientScopeOptions.map((opt) => {
                const checked = !patientIsAll && (ruleForm.patient_scopes || []).includes(opt.code);
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => toggleScope("patient_scopes", opt.code)}
                    className={`rs-chip ${checked ? "primary-active" : ""}`}
                  >
                    {opt.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Audit Scenes & Rollout Mode */}
        <div className="rs-grid-scene-rollout">
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 600, color: "var(--text-sub)", marginBottom: 5 }}>
              生效审核阶段（留空表示全部阶段）
            </div>
            <div className="rs-chip-row">
              <button
                type="button"
                onClick={() => patchActionConfig({ audit_scenes: [] })}
                className={`rs-chip ${selectedScenes.length === 0 ? "primary-active" : ""}`}
              >
                全阶段
              </button>
              {AUDIT_SCENE_OPTIONS.map((sc) => (
                <button
                  key={sc.code}
                  type="button"
                  onClick={() => toggleScene(sc.code)}
                  className={`rs-chip ${selectedScenes.includes(sc.code) ? "primary-active" : ""}`}
                >
                  {sc.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>单规则执行模式</div>
            <select
              className="select"
              value={rolloutMode}
              onChange={(e) => patchActionConfig({ rollout_mode: e.target.value as RolloutMode })}
              style={{ fontSize: 12 }}
            >
              <option value="enforce">正式执行（按级别处置）</option>
              <option value="shadow">灰度观察（仅记录不拦截）</option>
            </select>
          </div>
        </div>

        {/* Effective Date Window + Date Basis + Self-Pay Policy */}
        <div className="rs-grid-date-policy">
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>生效日期</div>
            <input
              type="date"
              className="input"
              value={ruleForm.effective_from || "2020-01-01"}
              onChange={(e) => onRuleChange({ ...ruleForm, effective_from: e.target.value })}
            />
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>失效日期</div>
            <input
              type="date"
              className="input"
              value={ruleForm.effective_to || "2099-12-31"}
              onChange={(e) => onRuleChange({ ...ruleForm, effective_to: e.target.value })}
            />
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>有效期判定口径</div>
            <select
              className="select"
              value={dateBasis}
              onChange={(e) => patchActionConfig({ effective_date_basis: e.target.value as EffectiveDateBasis })}
              style={{ fontSize: 12 }}
            >
              {DATE_BASIS_OPTIONS.map((o) => (
                <option key={o.code} value={o.code}>{o.label}</option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 3 }}>自费处置策略（联动自费免检开关）</div>
            <select
              className="select"
              value={selfPayPolicy}
              onChange={(e) => handleSelfPayPolicyChange(e.target.value as SelfPayPolicy)}
              style={{ fontSize: 12 }}
            >
              {SELF_PAY_POLICY_OPTIONS.map((o) => (
                <option key={o.code} value={o.code}>
                  {o.label} — {o.desc}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Rule-level Department Scope (collapsible) */}
        <div className="rs-collapsible-sec">
          <button
            type="button"
            className="rs-collapsible-head"
            onClick={() => setDeptSectionOpen((v) => !v)}
          >
            <span>{deptSectionOpen ? "▾" : "▸"} 规则级科室范围</span>
            <span
              className={`pill ${deptScopeMode === "all" ? "pill-gray" : "pill-blue"}`}
              style={{ fontSize: 10.5, padding: "1px 7px" }}
            >
              {deptScopeMode === "all"
                ? "全院通用"
                : deptScopeMode === "include"
                  ? `限 ${deptScopeCodes.length} 科室`
                  : `排 ${deptScopeCodes.length} 科室`}
            </span>
          </button>
          {deptSectionOpen && (
            <div className="rs-collapsible-body">
              <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                <div className="rs-chip-row">
                  {(
                    [
                      { k: "all", label: "全院通用" },
                      { k: "include", label: "仅限指定科室" },
                      { k: "exclude", label: "全院排除指定科室" }
                    ] as const
                  ).map((m) => (
                    <button
                      key={m.k}
                      type="button"
                      className={`rs-chip ${deptScopeMode === m.k ? "primary-active" : ""}`}
                      onClick={() => patchActionConfig({ dept_scope_mode: m.k })}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {deptScopeMode !== "all" && (
                  <select
                    className="select"
                    value={deptMatchBasis}
                    onChange={(e) => patchActionConfig({ dept_match_basis: e.target.value as DeptMatchBasis })}
                    style={{ width: 155, fontSize: 11.5, height: 28 }}
                  >
                    <option value="encounter_dept">按就诊科室匹配</option>
                    <option value="order_dept">按开单科室匹配</option>
                    <option value="either">就诊/开单任一命中</option>
                  </select>
                )}
              </div>
              {deptScopeMode !== "all" && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <DeptCodePicker
                    value={newScopeDept}
                    onChange={setNewScopeDept}
                    onSelectAndCommit={(code) => addDeptScopeCode(code)}
                    placeholder="添加科室..."
                    allowClear={false}
                    width={210}
                    compact
                  />
                  <button type="button" className="btn btn-sm" onClick={() => addDeptScopeCode(newScopeDept)}>
                    <Plus size={12} /> 添加科室
                  </button>
                  <div className="rs-chip-row" style={{ gap: 5 }}>
                    {deptScopeCodes.map((dc) => (
                      <span
                        key={dc}
                        className={`pill ${deptScopeMode === "exclude" ? "pill-red" : "pill-blue"}`}
                        style={{ fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        {deptScopeMode === "exclude" ? "排:" : "限:"}
                        {formatDeptLabel(dc, deptByCode)}
                        <button
                          type="button"
                          onClick={() => removeDeptScopeCode(dc)}
                          style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0, color: "inherit" }}
                        >
                          <X size={10} />
                        </button>
                      </span>
                    ))}
                    {deptScopeCodes.length === 0 && (
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>暂未选择科室（留空则等同全院通用）</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Regulatory score band & negative list metadata (collapsible) */}
        <div className="rs-collapsible-sec">
          <button
            type="button"
            className="rs-collapsible-head"
            onClick={() => setRegSectionOpen((v) => !v)}
          >
            <span>{regSectionOpen ? "▾" : "▸"} 监管记分与负面清单（选填）</span>
            <span className={`pill ${hasRegMeta ? "pill-blue" : "pill-gray"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
              {hasRegMeta ? "已配置" : "未配置"}
            </span>
          </button>
          {regSectionOpen && (
            <div className="rs-collapsible-body">
              <div className="rs-grid-reg-meta">
                <select
                  aria-label="潜在记分档次"
                  className="select"
                  style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }}
                  value={ac.regulatory_meta?.qual_score_band || ""}
                  onChange={(e) => {
                    const nextMeta: RuleRegulatoryMeta = {
                      ...(ac.regulatory_meta || {}),
                      qual_score_band: (e.target.value || null) as QualScoreBand | null
                    };
                    patchActionConfig({ regulatory_meta: nextMeta });
                  }}
                >
                  <option value="">不标注记分档次</option>
                  {(Object.keys(QUAL_SCORE_BAND_META) as QualScoreBand[]).map((k) => (
                    <option key={k} value={k}>
                      {QUAL_SCORE_BAND_META[k].shortLabel}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="豁免类别"
                  className="select"
                  style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }}
                  value={ac.regulatory_meta?.exemption_class || "fund_only"}
                  onChange={(e) => {
                    const nextMeta: RuleRegulatoryMeta = {
                      ...(ac.regulatory_meta || {}),
                      exemption_class: e.target.value as "fund_only" | "clinical_safety"
                    };
                    patchActionConfig({ regulatory_meta: nextMeta });
                  }}
                >
                  <option value="fund_only">基金支付类（可豁免）</option>
                  <option value="clinical_safety">临床安全类（不可豁免）</option>
                </select>
                <input
                  aria-label="负面清单编码"
                  className="input"
                  style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }}
                  value={ac.regulatory_meta?.negative_list_code || ""}
                  onChange={(e) => {
                    const nextMeta: RuleRegulatoryMeta = {
                      ...(ac.regulatory_meta || {}),
                      negative_list_code: e.target.value || null
                    };
                    patchActionConfig({ regulatory_meta: nextMeta });
                  }}
                  placeholder="如：JL-NEG-C06"
                />
                <input
                  aria-label="政策依据文号"
                  className="input"
                  style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }}
                  value={ac.regulatory_meta?.policy_doc_ref || ""}
                  onChange={(e) => {
                    const nextMeta: RuleRegulatoryMeta = {
                      ...(ac.regulatory_meta || {}),
                      policy_doc_ref: e.target.value || null
                    };
                    patchActionConfig({ regulatory_meta: nextMeta });
                  }}
                  placeholder="如：吉医保规〔2025〕1号"
                />
              </div>
            </div>
          )}
        </div>

        <div className="rs-collapsible-sec">
          <button
            type="button"
            className="rs-collapsible-head"
            onClick={() => setAdvancedOpen((v) => !v)}
          >
            <span>{advancedOpen ? "▾" : "▸"} 高级：规则固定参数模板</span>
            <span className={`pill ${fixedParamText.trim() ? "pill-blue" : "pill-gray"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
              {fixedParamText.trim() ? "已配置" : "未配置"}
            </span>
          </button>
          {advancedOpen && (
            <div className="rs-collapsible-body">
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                规则固定参数模板（参数化规则阈值与选项配置）
              </div>
              <textarea
                className="textarea"
                rows={2}
                value={fixedParamText}
                onChange={(e) => applyFixedParams(e.target.value)}
                placeholder='例如：{"包含自费": 1, "主收费数量": 3}'
                style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12, background: "#fff" }}
              />
              {fixedParamErr && <div style={{ fontSize: 11, color: "var(--danger)" }}>{fixedParamErr}</div>}
            </div>
          )}
        </div>
      </div>
      </fieldset>
      )}

      {/* Batch Add Modal */}
      {batchOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1120,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16
          }}
          onClick={() => setBatchOpen(false)}
        >
          <div
            className="card"
            style={{ width: "min(860px, 96vw)", maxHeight: "88vh", display: "flex", flexDirection: "column", padding: 0, overflow: "hidden" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--border)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <strong style={{ fontSize: 14.5 }}>批量按通用名 / 国码前缀添加绑定</strong>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>支持一次勾选多规格厂牌并标注本院对码状态</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setBatchOpen(false)}><X size={14} /></button>
            </div>
            <div style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, overflowY: "auto", flex: 1 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  className="input"
                  value={batchKw}
                  onChange={(e) => setBatchKw(e.target.value)}
                  placeholder="通用名/品名关键词（如 人血白蛋白）"
                  style={{ flex: 1, minWidth: 180, fontSize: 12 }}
                />
                <input
                  className="input"
                  value={batchPrefix}
                  onChange={(e) => setBatchPrefix(e.target.value)}
                  placeholder="编码前缀（如 XB05）"
                  style={{ width: 150, fontSize: 12 }}
                />
                <select className="select" value={batchCatalogType} onChange={(e) => setBatchCatalogType(e.target.value)} style={{ width: 110, fontSize: 12 }}>
                  <option value="">全部目录</option>
                  <option value="drug">药品</option>
                  <option value="charge">诊疗</option>
                  <option value="material">耗材</option>
                </select>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, cursor: "pointer" }}>
                  <input type="checkbox" checked={batchMappedOnly} onChange={(e) => setBatchMappedOnly(e.target.checked)} />
                  仅看已对码
                </label>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void searchBatchCandidates()} disabled={batchLoading}>
                  <Search size={12} /> {batchLoading ? "检索中..." : "查询"}
                </button>
              </div>
              <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflowY: "auto", maxHeight: 330 }}>
                <table className="table" style={{ width: "100%", fontSize: 11.5, margin: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 34 }}>
                        <input
                          type="checkbox"
                          checked={allBatchChecked}
                          onChange={(e) => {
                            const next: Record<string, boolean> = {};
                            if (e.target.checked) for (const it of batchItems) next[it.std_code] = true;
                            setBatchSelected(next);
                          }}
                        />
                      </th>
                      <th>标准码 / 国码</th>
                      <th>名称 / 通用名</th>
                      <th>规格 / 厂家</th>
                      <th style={{ width: 78 }}>院内对码</th>
                    </tr>
                  </thead>
                  <tbody>
                    {batchItems.map((it) => (
                      <tr key={it.std_code}>
                        <td>
                          <input
                            type="checkbox"
                            checked={Boolean(batchSelected[it.std_code])}
                            onChange={(e) => setBatchSelected((p) => ({ ...p, [it.std_code]: e.target.checked }))}
                          />
                        </td>
                        <td style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                          <div>{it.std_code}</div>
                          {it.insur_code && <div style={{ color: "var(--text-muted)", fontSize: 10.5 }}>{it.insur_code}</div>}
                        </td>
                        <td>
                          <strong>{it.item_name}</strong>
                          {it.generic_name && <div style={{ color: "var(--text-muted)", fontSize: 10.5 }}>{it.generic_name}</div>}
                        </td>
                        <td style={{ fontSize: 11, color: "var(--text-sub)" }}>{[it.spec, it.manufacturer].filter(Boolean).join(" / ") || "-"}</td>
                        <td>
                          <span className={`pill ${it.is_mapped_in_his ? "pill-green" : "pill-gray"}`} style={{ fontSize: 10 }}>
                            {it.is_mapped_in_his ? "已对码" : "未对码"}
                          </span>
                        </td>
                      </tr>
                    ))}
                    {!batchLoading && batchItems.length === 0 && (
                      <tr><td colSpan={5} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>请输入关键词或编码前缀后点击「查询」</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
            <div style={{ padding: "10px 16px", borderTop: "1px solid var(--border)", background: "#f8fafc", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <select className="select" value={batchEffect} onChange={(e) => setBatchEffect(e.target.value as BindingEffect)} style={{ width: 82, fontSize: 12 }}>
                  <option value="include">包含</option>
                  <option value="exclude">排除</option>
                </select>
                <DeptCodePicker value={batchDept} onChange={setBatchDept} placeholder="限定科室(全院)" allowClear clearLabel="全院通用" compact width={165} />
                <select className="select" value={batchOvrSev} onChange={(e) => setBatchOvrSev(e.target.value)} style={{ width: 120, fontSize: 12 }}>
                  <option value="">跟随规则级别</option>
                  {(Object.keys(SEVERITY_META) as RuleSeverity[]).map((k) => (
                    <option key={k} value={k}>覆写:{SEVERITY_META[k].label}</option>
                  ))}
                </select>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <span style={{ fontSize: 12, color: "var(--text-sub)" }}>
                  已选 <strong>{Object.values(batchSelected).filter(Boolean).length}</strong> 项
                </span>
                <button type="button" className="btn btn-sm" onClick={() => setBatchOpen(false)}>取消</button>
                <button type="button" className="btn btn-sm btn-primary" disabled={batchSubmitting} onClick={() => void handleBatchAddCommit()}>
                  {batchSubmitting ? "提交中..." : "批量加入绑定"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ScopeSimulatorModal
        open={simOpen}
        ruleId={ruleId}
        defaultItemCode={rows[0]?.item_code || draftBindings?.[0]?.item_code || ""}
        visitScopeOptions={visitScopeOptions}
        patientScopeOptions={patientScopeOptions}
        onClose={() => setSimOpen(false)}
        onNotify={onNotify}
      />

      <RuleQuickMapDrawer
        open={quickMapOpen}
        queue={quickMapQueue}
        activeIndex={quickMapIdx}
        queueMode={quickMapMode === "queue"}
        mappedPeers={quickMapPeers}
        onChangeIndex={setQuickMapIdx}
        onClose={() => setQuickMapOpen(false)}
        onNotify={onNotify}
        onMappedSuccess={handleQuickMapSuccess}
      />
    </div>
  );
};
