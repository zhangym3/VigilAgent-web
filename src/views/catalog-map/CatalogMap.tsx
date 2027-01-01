import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Lock, Plus, Upload } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { AllMappingPanel } from "./AllMappingPanel";
import { CatalogImportPanel, ImportCenterTab } from "./CatalogImportPanel";
import { ConfirmedMappingPanel } from "./ConfirmedMappingPanel";
import { HisCodeManager } from "./HisCodeManager";
import { MappingEditModal } from "./MappingEditModal";
import { RuleUnmappedPanel } from "./RuleUnmappedPanel";
import { StdCodeManager } from "./StdCodeManager";
import { TodoMappingPanel } from "./TodoMappingPanel";
import {
  BUILTIN_CATALOG_TYPE_ITEMS,
  CanonicalCatalogType,
  CAT_PILLS,
  CatalogMappingItem,
  CatalogTargetTypeItem,
  fetchCatalogTargetTypes,
  HisSourceSummary,
  ImportTargetType,
  MappingFacets,
  normalizeCanonicalCat,
  PresetStdTarget,
  RuleUnmappedItem,
  RuleUnmappedResponse
} from "./catalogTypes";

type CenterTab = "his_hub" | "std_hub";
type HisViewMode = "workbench" | "ledger";
type StatusTab = "todo" | "confirmed" | "all" | "rule_unmapped";

export const CatalogMap: React.FC<{
  focusKeyword?: string;
  externalSubTab?: "map" | "std" | "his" | "types" | "import";
  readOnly?: boolean;
  isDelegatedSpoke?: boolean;
  onNavigate?: (target: NavTarget) => void;
}> = ({ focusKeyword, externalSubTab, readOnly = false, isDelegatedSpoke = false, onNavigate }) => {
  const { isEnabled } = useModules();
  const aiSlotEnabled = isEnabled("ai_hub");
  const [tab, setTab] = useState<CenterTab>("his_hub");
  const [hisView, setHisView] = useState<HisViewMode>("workbench");
  const [stdInitialView, setStdInitialView] = useState<"list" | "types">("list");
  const [selectedDsCode, setSelectedDsCode] = useState("");
  const [catType, setCatType] = useState<"" | CanonicalCatalogType>("");
  const [statusTab, setStatusTab] = useState<StatusTab>("todo");
  const [kw, setKw] = useState(focusKeyword || "");

  const [facets, setFacets] = useState<MappingFacets>({
    all_total: 0,
    todo_count: 0,
    high_confidence_count: 0,
    confirmed_count: 0,
    by_catalog: {}
  });

  const [datasources, setDatasources] = useState<Array<{ ds_code: string; ds_name: string }>>([]);
  const [hisSummaries, setHisSummaries] = useState<HisSourceSummary[]>([]);
  const [catalogTypes, setCatalogTypes] = useState<CatalogTargetTypeItem[]>(BUILTIN_CATALOG_TYPE_ITEMS);
  const [refreshTick, setRefreshTick] = useState(0);

  // Shared modals
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CatalogMappingItem | null>(null);
  const [presetStdTarget, setPresetStdTarget] = useState<PresetStdTarget | null>(null);
  const [ruleUnmappedMeta, setRuleUnmappedMeta] = useState<{ totalUnmapped: number; totalRuleBound: number }>({
    totalUnmapped: 0,
    totalRuleBound: 0
  });
  const [todoBucketSignal, setTodoBucketSignal] = useState<{ bucket: "all" | "high" | "candidate" | "unmatched"; seq: number } | null>(null);
  const [editDefaultDs, setEditDefaultDs] = useState("DEFAULT");
  const [importOpen, setImportOpen] = useState(false);
  const [importTab, setImportTab] = useState<ImportCenterTab>("his");
  const [importStdTarget, setImportStdTarget] = useState<Exclude<ImportTargetType, "his">>("std_charge");
  const [importDsCode, setImportDsCode] = useState("DEFAULT");

  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const confirmLockRef = useRef(false);

  useEffect(() => {
    if (focusKeyword) {
      setTab("his_hub");
      setHisView("workbench");
      setStatusTab("all");
      setCatType("");
      setSelectedDsCode("");
      setKw(focusKeyword);
    }
  }, [focusKeyword]);

  useEffect(() => {
    if (!externalSubTab) return;
    if (externalSubTab === "import") {
      if (!readOnly) setImportOpen(true);
    } else if (externalSubTab === "std") {
      setStdInitialView("list");
      setTab("std_hub");
    } else if (externalSubTab === "types") {
      setStdInitialView("types");
      setTab("std_hub");
    } else if (externalSubTab === "his") {
      setTab("his_hub");
      setHisView("ledger");
    } else {
      setTab("his_hub");
      setHisView("workbench");
    }
  }, [externalSubTab, readOnly]);

  const loadMeta = useCallback(async () => {
    try {
      const [dsRes, sumRes, typeList] = await Promise.all([
        apiFetch<Array<{ ds_code: string; ds_name: string }>>("/api/v1/his-bridge/datasources").catch(() => []),
        apiFetch<{ items: HisSourceSummary[] }>("/api/v1/catalog/his-summary").catch(() => ({ items: [] })),
        fetchCatalogTargetTypes(true)
      ]);
      setDatasources(Array.isArray(dsRes) ? dsRes : []);
      setHisSummaries(sumRes.items || []);
      if (typeList.length > 0) setCatalogTypes(typeList);
    } catch {
      // keep defaults
    }
  }, []);

  useEffect(() => {
    void loadMeta();
  }, [loadMeta, refreshTick]);

  const loadRuleUnmappedCount = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ limit: "1", offset: "0" });
      if (selectedDsCode) qs.set("source_ds_code", selectedDsCode);
      const res = await apiFetch<RuleUnmappedResponse>(
        `/api/v1/catalog/rule-unmapped-items?${qs.toString()}`
      );
      setRuleUnmappedMeta({
        totalUnmapped: res.total_unmapped || 0,
        totalRuleBound: res.total_rule_bound_items || 0
      });
    } catch {
      // keep previous count
    }
  }, [selectedDsCode]);

  useEffect(() => {
    if (tab === "his_hub" && hisView === "workbench") {
      void loadRuleUnmappedCount();
    }
  }, [tab, hisView, loadRuleUnmappedCount, refreshTick]);

  const activeProgress = useMemo(() => {
    const matched = selectedDsCode
      ? hisSummaries.filter((s) => s.source_ds_code === selectedDsCode)
      : hisSummaries;
    let total = 0;
    let autoConfirmed = 0;
    let manualConfirmed = 0;
    let todo = 0;
    let hi = 0;
    for (const s of matched) {
      total += s.total;
      autoConfirmed += s.auto_confirmed;
      manualConfirmed += s.manual_confirmed;
      todo += s.todo_count;
      hi += s.high_confidence_count;
    }
    const confirmed = autoConfirmed + manualConfirmed;
    const pct = total > 0 ? Math.round((confirmed * 100) / total) : 0;
    return { total, autoConfirmed, manualConfirmed, todo, hi, pct };
  }, [hisSummaries, selectedDsCode]);

  const batchConfirmHigh = async () => {
    if (confirmLockRef.current) return;
    confirmLockRef.current = true;
    setConfirmBusy(true);
    try {
      const res = await apiFetch<{ confirmed_count: number }>("/api/v1/catalog/mappings/batch-confirm", {
        method: "POST",
        body: JSON.stringify({
          source_ds_code: selectedDsCode || null,
          catalog_type: catType || null,
          min_confidence: "0.9500"
        })
      });
      setMsg(`已一键批审确认 ${res.confirmed_count} 条高置信度（≥95%）对码记录`);
      setRefreshTick((t) => t + 1);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "批量确认失败");
    } finally {
      confirmLockRef.current = false;
      setConfirmBusy(false);
    }
  };

  const dynamicCatPills = useMemo(() => {
    const active = catalogTypes.filter((t) => t.is_active);
    if (active.length === 0) return CAT_PILLS;
    return [
      { label: "全部", value: "" },
      ...active.map((t) => ({ label: t.short_label || t.label, value: t.code }))
    ];
  }, [catalogTypes]);

  const autoBarPct = activeProgress.total > 0 ? (activeProgress.autoConfirmed * 100) / activeProgress.total : 0;
  const manBarPct = activeProgress.total > 0 ? (activeProgress.manualConfirmed * 100) / activeProgress.total : 0;

  return (
    <div className="va-page-fill">
      {readOnly && (
        <div
          className="va-card"
          style={{
            padding: "8px 14px",
            background: "#EEF2FF",
            borderColor: "#C7D2FE",
            color: "#3730A3",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 12.5
          }}
        >
          <Lock size={14} style={{ flexShrink: 0 }} />
          <span>
            当前医院处于总院托管模式，<strong>贯标与目录中心为只读查阅</strong>；如需本院维护对码或编码库，请联系牵头总院在「模块开关」中下放贯标维护权。
          </span>
        </div>
      )}

      {/* Unified view switcher for HIS 编码与对码 */}
      {tab === "his_hub" && (
        <div className="va-card" style={{ padding: "8px 14px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>HIS 编码与对码</span>
            <div className="va-seg">
              <button
                type="button"
                className={`va-seg-btn ${hisView === "workbench" ? "active" : ""}`}
                onClick={() => setHisView("workbench")}
              >
                智能对码工作台
              </button>
              <button
                type="button"
                className={`va-seg-btn ${hisView === "ledger" ? "active" : ""}`}
                onClick={() => setHisView("ledger")}
              >
                HIS 编码台账（含科室与属性字典）
              </button>
            </div>
          </div>
          {!readOnly && (
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={() => {
                  setEditingItem(null);
                  setPresetStdTarget(null);
                  setEditDefaultDs(selectedDsCode || "DEFAULT");
                  setEditModalOpen(true);
                }}
              >
                <Plus size={12} /> 新增 HIS 编码
              </button>
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={() => {
                  setImportTab("his");
                  setImportDsCode(selectedDsCode || "DEFAULT");
                  setImportOpen(true);
                }}
              >
                <Upload size={12} /> 批量导入
              </button>
            </div>
          )}
        </div>
      )}

      {(msg || err) && (
        <div
          className="va-card"
          style={{
            padding: "8px 14px",
            borderColor: err ? "#fecaca" : "#6ee7b7",
            background: err ? "var(--danger-soft)" : "var(--success-soft)",
            color: err ? "var(--danger)" : "var(--success)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 12.5
          }}
        >
          <span>{err || msg}</span>
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => {
              setErr("");
              setMsg("");
            }}
          >
            关闭
          </button>
        </div>
      )}

      {/* ==================== TAB 1: HIS 编码与对码 — 智能对码工作台 ==================== */}
      {tab === "his_hub" && hisView === "workbench" && (
        <>
          {/* Full-Width v5 Progress + Filter Card */}
          <div className="va-card" style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Row 1: Progress bar + 3 KPI pills */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
              <div style={{ flex: "1 1 380px", display: "flex", flexDirection: "column", gap: 7 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>全院目录贯标总进度</span>
                    <select
                      className="select"
                      style={{ width: "auto", minWidth: 130, height: 26, fontSize: 11.5, padding: "0 8px", borderRadius: 7 }}
                      value={selectedDsCode}
                      onChange={(e) => {
                        setSelectedDsCode(e.target.value);
                      }}
                    >
                      <option value="">全部对接系统</option>
                      {hisSummaries.map((s) => (
                        <option key={s.source_ds_code} value={s.source_ds_code}>
                          {s.ds_name} ({s.source_ds_code})
                        </option>
                      ))}
                    </select>
                  </div>
                  <strong className="tabular" style={{ fontSize: 17, fontWeight: 800, color: "#0891B2" }}>
                    {activeProgress.pct}%
                  </strong>
                </div>
                <div style={{ height: 9, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.min(100, autoBarPct + manBarPct)}%`,
                      borderRadius: 999,
                      background: "linear-gradient(90deg, #0891B2 0%, #10B981 100%)",
                      transition: "width 0.3s ease"
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab("rule_unmapped");
                  }}
                  title="查看已启用规则绑定但尚未完成 HIS 对码的项目"
                  style={{
                    padding: "8px 14px",
                    borderRadius: 10,
                    background: statusTab === "rule_unmapped" ? "#FEE2E2" : "#FEF2F2",
                    border: statusTab === "rule_unmapped" ? "1.5px solid #DC2626" : "1px solid #FECACA",
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 11.5, color: "#B91C1C", fontWeight: 700 }}>规则未对码</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#B91C1C", fontWeight: 800 }}>
                    {ruleUnmappedMeta.totalUnmapped.toLocaleString("zh-CN")}
                  </strong>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab("todo");
                  }}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 10,
                    background: "#FFFBEB",
                    border: statusTab === "todo" ? "1.5px solid #D97706" : "1px solid #FDE68A",
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 11.5, color: "#B45309", fontWeight: 600 }}>待对码</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#B45309", fontWeight: 800 }}>{facets.todo_count.toLocaleString("zh-CN")}</strong>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab("todo");
                    setTodoBucketSignal((prev) => ({ bucket: "high", seq: (prev?.seq || 0) + 1 }));
                  }}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 10,
                    background: "#ECFEFF",
                    border: "1px solid #A5F3FC",
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    cursor: "pointer"
                  }}
                >
                  <span style={{ fontSize: 11.5, color: "#0E7490", fontWeight: 600 }}>高置信待审</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#0E7490", fontWeight: 800 }}>{facets.high_confidence_count.toLocaleString("zh-CN")}</strong>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusTab("confirmed");
                  }}
                  style={{
                    padding: "8px 14px",
                    borderRadius: 10,
                    background: "#ECFDF5",
                    border: statusTab === "confirmed" ? "1.5px solid #059669" : "1px solid #A7F3D0",
                    display: "flex",
                    alignItems: "baseline",
                    gap: 6,
                    cursor: "pointer",
                  }}
                >
                  <span style={{ fontSize: 11.5, color: "#047857", fontWeight: 600 }}>已贯标</span>
                  <strong className="tabular" style={{ fontSize: 18, color: "#047857", fontWeight: 800 }}>{facets.confirmed_count.toLocaleString("zh-CN")}</strong>
                </button>
              </div>
            </div>

            {/* Row 2: Category Pills + Status Tabs + Actions */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, paddingTop: 10, borderTop: "1px solid #EEF2F6" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                <div className="va-seg">
                  {dynamicCatPills.map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      className={`va-seg-btn ${catType === p.value ? "active" : ""}`}
                      onClick={() => {
                        setCatType(p.value);
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="va-seg">
                  <button type="button" className={`va-seg-btn ${statusTab === "todo" ? "active-white" : ""}`} onClick={() => setStatusTab("todo")}>
                    待对码 ({facets.todo_count})
                  </button>
                  <button type="button" className={`va-seg-btn ${statusTab === "confirmed" ? "active-white" : ""}`} onClick={() => setStatusTab("confirmed")}>
                    已对码 ({facets.confirmed_count})
                  </button>
                  <button type="button" className={`va-seg-btn ${statusTab === "all" ? "active-white" : ""}`} onClick={() => setStatusTab("all")}>
                    全部 ({facets.all_total})
                  </button>
                  <button
                    type="button"
                    className={`va-seg-btn ${statusTab === "rule_unmapped" ? "active-white" : ""}`}
                    style={statusTab === "rule_unmapped" ? { color: "#B91C1C", fontWeight: 700 } : { color: "#B91C1C" }}
                    onClick={() => setStatusTab("rule_unmapped")}
                  >
                    规则未对码 ({ruleUnmappedMeta.totalUnmapped})
                  </button>
                </div>
              </div>

              {!readOnly && (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="va-btn va-btn-sm va-btn-accent"
                    disabled={facets.high_confidence_count === 0 || confirmBusy}
                    onClick={() => void batchConfirmHigh()}
                  >
                    {confirmBusy ? "批审中..." : `一键确认高置信项 (${facets.high_confidence_count})`}
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 2-Column v5 Split */}
          {statusTab === "rule_unmapped" ? (
            <RuleUnmappedPanel
              selectedDsCode={selectedDsCode}
              catType={catType}
              refreshTick={refreshTick}
              catalogTypes={catalogTypes}
              onOpenCreateForRuleItem={(item: RuleUnmappedItem) => {
                setEditingItem(null);
                setPresetStdTarget({
                  std_code: item.rule_std_code || item.item_code,
                  insur_code: item.national_insur_code || item.insur_code,
                  std_name: item.item_name,
                  std_category_code: item.category_code,
                  catalog_type: item.catalog_type,
                });
                setEditDefaultDs(selectedDsCode || "DEFAULT");
                setEditModalOpen(true);
              }}
              onJumpToTodo={(keyword) => {
                setStatusTab("todo");
                setKw(keyword);
              }}
              onSummaryChange={setRuleUnmappedMeta}
              onMessage={setMsg}
              onError={setErr}
              onChanged={() => setRefreshTick((t) => t + 1)}
            />
          ) : statusTab === "confirmed" ? (
            <ConfirmedMappingPanel
              selectedDsCode={selectedDsCode}
              catType={catType}
              refreshTick={refreshTick}
              catalogTypes={catalogTypes}
              onOpenEdit={(item) => {
                setEditingItem(item);
                setPresetStdTarget(null);
                setEditDefaultDs(item.source_ds_code || selectedDsCode || "DEFAULT");
                setEditModalOpen(true);
              }}
              onFacetsUpdate={setFacets}
              onMessage={setMsg}
              onError={setErr}
              onChanged={() => setRefreshTick((t) => t + 1)}
            />
          ) : statusTab === "todo" ? (
            <TodoMappingPanel
              selectedDsCode={selectedDsCode}
              catType={catType}
              refreshTick={refreshTick}
              catalogTypes={catalogTypes}
              aiSlotEnabled={aiSlotEnabled}
              bucketSignal={todoBucketSignal}
              modalOpen={editModalOpen || importOpen}
              onOpenEdit={(item) => {
                setEditingItem(item);
                setPresetStdTarget(null);
                setEditDefaultDs(item.source_ds_code || selectedDsCode || "DEFAULT");
                setEditModalOpen(true);
              }}
              onFacetsUpdate={setFacets}
              onMessage={setMsg}
              onError={setErr}
              onChanged={() => setRefreshTick((t) => t + 1)}
            />
          ) : (
            <AllMappingPanel
              selectedDsCode={selectedDsCode}
              catType={catType}
              refreshTick={refreshTick}
              catalogTypes={catalogTypes}
              aiSlotEnabled={aiSlotEnabled}
              initialKeyword={kw}
              onOpenEdit={(item) => {
                setEditingItem(item);
                setPresetStdTarget(null);
                setEditDefaultDs(item.source_ds_code || selectedDsCode || "DEFAULT");
                setEditModalOpen(true);
              }}
              onFacetsUpdate={setFacets}
              onMessage={setMsg}
              onError={setErr}
              onChanged={() => setRefreshTick((t) => t + 1)}
            />
          )}
        </>
      )}

      {/* ==================== TAB 1b: HIS 编码与对码 — HIS 编码台账 ==================== */}
      {tab === "his_hub" && hisView === "ledger" && (
        <HisCodeManager
          summaries={hisSummaries}
          datasources={datasources}
          refreshTick={refreshTick}
          catalogTypes={catalogTypes}
          onEnterWorkbench={(ds) => {
            setSelectedDsCode(ds);
            setHisView("workbench");
          }}
          onOpenCreate={(ds) => {
            if (readOnly) return;
            setEditingItem(null);
            setEditDefaultDs(ds || "DEFAULT");
            setEditModalOpen(true);
          }}
          onOpenEdit={(item) => {
            if (readOnly) return;
            setEditingItem(item);
            setEditDefaultDs(item.source_ds_code || "DEFAULT");
            setEditModalOpen(true);
          }}
          onOpenImport={(ds) => {
            if (readOnly) return;
            setImportTab("his");
            setImportDsCode(ds || "DEFAULT");
            setImportOpen(true);
          }}
          onMessage={setMsg}
          onError={setErr}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* ==================== TAB 2: 统一国家编码库 ==================== */}
      {tab === "std_hub" && (
        <StdCodeManager
          initialView={stdInitialView}
          readOnly={readOnly}
          refreshTick={refreshTick}
          catalogTypes={catalogTypes}
          onOpenImport={(target) => {
            if (readOnly) return;
            setImportTab("std");
            setImportStdTarget(target);
            setImportOpen(true);
          }}
          onOpenRuleGroups={
            !isDelegatedSpoke && onNavigate
              ? () => onNavigate({ tab: "rules", subTab: "groups" })
              : undefined
          }
          onJumpToMapWithCat={(catCode, _m, ctype) => {
            if (ctype && ctype !== "his_fee") setCatType(normalizeCanonicalCat(ctype));
            setKw(catCode);
            setStatusTab("all");
            setTab("his_hub");
            setHisView("workbench");
          }}
          onMessage={setMsg}
          onError={setErr}
          onChanged={() => setRefreshTick((t) => t + 1)}
        />
      )}

      {/* SHARED MODAL: 新增 / 编辑 对接系统编码 */}
      <MappingEditModal
        open={editModalOpen}
        editingItem={editingItem}
        presetStdTarget={presetStdTarget}
        datasources={datasources}
        catalogTypes={catalogTypes}
        defaultDsCode={editDefaultDs}
        defaultCatalogType={catType || "charge"}
        onClose={() => {
          setEditModalOpen(false);
          setPresetStdTarget(null);
        }}
        onSaved={(saved) => {
          setPresetStdTarget(null);
          setMsg(`已保存院内 HIS 编码「${saved.his_item_code}」`);
          setRefreshTick((t) => t + 1);
        }}
        onError={setErr}
      />

      {/* SHARED MODAL: Excel / CSV 批量导入中心 */}
      <CatalogImportPanel
        open={importOpen}
        defaultTab={importTab}
        defaultStdTarget={importStdTarget}
        datasources={datasources}
        catalogTypes={catalogTypes}
        defaultDsCode={importDsCode}
        onClose={() => setImportOpen(false)}
        onHisImported={(r) => {
          setMsg(
            `HIS 编码导入 ${r.valid_rows} 条：新增 ${r.created}、更新 ${r.updated}、保护跳过 ${r.protected_skipped ?? 0}（L1自动贯通 ${r.l1_auto_confirmed ?? 0}）`
          );
          setRefreshTick((t) => t + 1);
        }}
        onStdImported={(r) => {
          setMsg(
            `国家编码导入 ${r.valid_rows} 条：新增 ${r.created}、更新 ${r.updated}、无变化 ${r.unchanged ?? 0}、软停用 ${r.deactivated ?? 0}` +
              ((r.impact_count ?? 0) > 0 ? `（影响 ${r.impact_count} 条已确认对码）` : "")
          );
          setRefreshTick((t) => t + 1);
        }}
        onJumpToAffected={(keyword) => {
          setImportOpen(false);
          setTab("his_hub");
          setHisView("workbench");
          setStatusTab("all");
          setKw(keyword);
        }}
      />
    </div>
  );
};
