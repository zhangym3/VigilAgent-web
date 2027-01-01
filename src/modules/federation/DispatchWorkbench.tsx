import React, { useCallback, useEffect, useState } from "react";
import { Plus, Upload, X } from "lucide-react";
import { apiFetch, getAccessToken, getHostContext } from "../../lib/api";
import { DispatchBlueprintsTab } from "./DispatchBlueprintsTab";
import { DispatchComposerTab } from "./DispatchComposerTab";
import { DispatchFleetTab } from "./DispatchFleetTab";
import { DispatchRunsTab } from "./DispatchRunsTab";
import "./dispatchWorkbench.css";
import {
  FedDeliveryMode,
  FedDispatchBlueprintItem,
  FedFleetAssetItem,
  FedFleetAssetResponse,
  FedInstallPolicy,
  FedNodeItem,
  FedReleaseItem,
  FedRuleDispatchItem,
  FedWorkbenchCatalogItem,
  FedWorkbenchCatalogResponse,
  FedWorkbenchOptions,
  FedWorkbenchPreviewResponse
} from "./federationTypes";

type WorkbenchTab = "composer" | "runs" | "fleet" | "blueprints";

function buildRawHeaders(): Record<string, string> {
  const ctx = getHostContext();
  const token = getAccessToken() || ctx.jwtToken;
  const h: Record<string, string> = {
    "X-Tenant-Org": ctx.tenantOrgId,
    "X-Dept-Code": ctx.deptCode,
    "X-Actor-Id": ctx.actorId,
    "X-Actor-Role": ctx.actorRole,
    "X-Actor-Name": encodeURIComponent(ctx.actorName)
  };
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

const DEFAULT_OPTIONS: FedWorkbenchOptions = {
  dataset_sql_mode: "skeleton",
  block_raw_sql: false,
  protect_local: true,
  include_closure_bindings: true,
  include_closure_features: true,
  include_closure_groups: true,
  include_closure_datasets: true,
  include_wiki_citations: true
};

export const DispatchWorkbench: React.FC<{
  nodes: FedNodeItem[];
  onRefreshNodes: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}> = ({ nodes, onRefreshNodes, notify }) => {
  const [subTab, setSubTab] = useState<WorkbenchTab>("composer");
  const [catalog, setCatalog] = useState<FedWorkbenchCatalogItem[]>([]);
  const [runs, setRuns] = useState<FedRuleDispatchItem[]>([]);
  const [fleetItems, setFleetItems] = useState<FedFleetAssetItem[]>([]);
  const [fleetAttention, setFleetAttention] = useState(0);
  const [blueprints, setBlueprints] = useState<FedDispatchBlueprintItem[]>([]);
  const [releases, setReleases] = useState<FedReleaseItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Composer state
  const [selectedAssetIds, setSelectedAssetIds] = useState<Set<string>>(new Set());
  const [selectedNodeCodes, setSelectedNodeCodes] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<"upsert" | "disable" | "revoke">("upsert");
  const [deliveryMode, setDeliveryMode] = useState<FedDeliveryMode>("online_wake");
  const [installPolicy, setInstallPolicy] = useState<FedInstallPolicy>("auto_ready_activate");
  const [options, setOptions] = useState<FedWorkbenchOptions>({ ...DEFAULT_OPTIONS });
  const [note, setNote] = useState("");
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [preview, setPreview] = useState<FedWorkbenchPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [lastOpenRunCode, setLastOpenRunCode] = useState<string | null>(null);

  // Modals
  const [bpModalOpen, setBpModalOpen] = useState(false);
  const [bpTitle, setBpTitle] = useState("");
  const [bpDesc, setBpDesc] = useState("");
  const [ackModalOpen, setAckModalOpen] = useState(false);
  const [ackJsonText, setAckJsonText] = useState("");

  const loadCatalog = useCallback(async () => {
    try {
      const res = await apiFetch<FedWorkbenchCatalogResponse>("/api/v1/federation/admin/workbench/catalog");
      setCatalog(res.items || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载资产目录失败", true);
    }
  }, [notify]);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: FedRuleDispatchItem[] }>("/api/v1/federation/admin/dispatches?limit=80");
      setRuns(res.items || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载下发批次失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadFleet = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<FedFleetAssetResponse>("/api/v1/federation/admin/workbench/fleet-assets");
      setFleetItems(res.items || []);
      setFleetAttention(res.attention_count || 0);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载分院资产台账失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadBlueprints = useCallback(async () => {
    try {
      const [bpRes, relRes] = await Promise.all([
        apiFetch<{ items: FedDispatchBlueprintItem[] }>("/api/v1/federation/admin/workbench/blueprints"),
        apiFetch<{ items: FedReleaseItem[] }>("/api/v1/federation/admin/releases").catch(() => ({ items: [] }))
      ]);
      setBlueprints(bpRes.items || []);
      setReleases(relRes.items || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载方案模板失败", true);
    }
  }, [notify]);

  useEffect(() => {
    void loadCatalog();
    void loadRuns();
    void loadFleet();
    void loadBlueprints();
  }, [loadCatalog, loadRuns, loadFleet, loadBlueprints]);

  // Debounced server-side pre-flight preview
  useEffect(() => {
    if (selectedAssetIds.size === 0) {
      setPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      void apiFetch<FedWorkbenchPreviewResponse>("/api/v1/federation/admin/workbench/preview", {
        method: "POST",
        body: JSON.stringify({
          asset_ids: Array.from(selectedAssetIds),
          target_node_codes: Array.from(selectedNodeCodes),
          action,
          options
        })
      })
        .then((res) => setPreview(res))
        .catch(() => setPreview(null))
        .finally(() => setPreviewLoading(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [selectedAssetIds, selectedNodeCodes, action, options]);

  const applyPreset = (key: string) => {
    setActivePreset(key);
    if (key === "rules_delta") {
      setAction("upsert");
      setSelectedAssetIds(new Set(catalog.filter((c) => c.asset_type === "rule").slice(0, 5).map((c) => c.id)));
      setNote("日常合规规则与依赖闭包增量同步");
    } else if (key === "his_only") {
      setAction("upsert");
      const hisTypes = new Set(["dataset", "vendor_template", "contract_spec", "his_macro", "emr_pipeline"]);
      setSelectedAssetIds(new Set(catalog.filter((c) => hisTypes.has(c.asset_type)).slice(0, 8).map((c) => c.id)));
      setNote("纯 HIS 取数数据集与适配模板同步（不含规则）");
    } else if (key === "wiki_catalog") {
      setAction("upsert");
      const knowTypes = new Set(["wiki_page", "std_catalog", "exclude_material", "chronic_policy"]);
      setSelectedAssetIds(new Set(catalog.filter((c) => knowTypes.has(c.asset_type)).slice(0, 8).map((c) => c.id)));
      setNote("季度医保政策 Wiki、标准目录与慢病政策更新");
    } else if (key === "cold_start") {
      setAction("upsert");
      const pick = new Set<string>();
      catalog.filter((c) => c.asset_type === "rule").slice(0, 3).forEach((c) => pick.add(c.id));
      catalog.filter((c) => c.asset_type === "dataset").slice(0, 3).forEach((c) => pick.add(c.id));
      catalog.filter((c) => c.asset_type === "wiki_page").slice(0, 2).forEach((c) => pick.add(c.id));
      pick.add("module_policy:DELEGATED_DEFAULT_4");
      setSelectedAssetIds(pick);
      setNote("新接入分院多域冷启动套装");
    } else if (key === "module_policy") {
      setAction("upsert");
      setSelectedAssetIds(new Set(["module_policy:DELEGATED_DEFAULT_4"]));
      setNote("批量下发分院可见模块策略");
    } else if (key === "emergency_stop") {
      setAction("disable");
      setSelectedAssetIds(new Set(catalog.filter((c) => c.asset_type === "rule").slice(0, 2).map((c) => c.id)));
      setNote("紧急停用止损");
    }
  };

  const handleSubmitDispatch = async (isCanary: boolean) => {
    const assetIds = Array.from(selectedAssetIds);
    if (assetIds.length === 0) {
      notify("请至少选择 1 项待下发资产", true);
      return;
    }
    const targetNodes = isCanary
      ? nodes.filter((n) => n.channel === "canary" && n.status === "active").map((n) => n.node_code)
      : Array.from(selectedNodeCodes);
    const effectiveNodes =
      isCanary && targetNodes.length === 0
        ? Array.from(selectedNodeCodes).slice(0, 1)
        : targetNodes;
    if (deliveryMode !== "offline_vpkg" && effectiveNodes.length === 0) {
      notify("请至少选择 1 家目标成员医院", true);
      return;
    }
    setDispatching(true);
    try {
      const res = await apiFetch<FedRuleDispatchItem>("/api/v1/federation/admin/workbench/dispatches", {
        method: "POST",
        body: JSON.stringify({
          asset_ids: assetIds,
          target_node_codes: effectiveNodes,
          action,
          delivery_mode: deliveryMode,
          install_policy: installPolicy,
          is_canary: isCanary,
          note: note.trim(),
          options
        })
      });
      notify(
        `${isCanary ? "灰度试点批次" : "统一下发批次"} ${res.dispatch_code} 已创建（${assetIds.length} 项资产 → ${effectiveNodes.length} 家医院）`
      );
      setLastOpenRunCode(res.dispatch_code);
      setSubTab("runs");
      await Promise.all([loadRuns(), loadFleet()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "创建下发批次失败", true);
    } finally {
      setDispatching(false);
    }
  };

  const handleRetryNode = async (dispatchCode: string, nodeCode: string) => {
    try {
      await apiFetch(`/api/v1/federation/admin/workbench/dispatches/${encodeURIComponent(dispatchCode)}/retry-node`, {
        method: "POST",
        body: JSON.stringify({ node_code: nodeCode })
      });
      notify(`已重新唤醒 [${nodeCode}] 签收批次 ${dispatchCode}`);
      await loadRuns();
    } catch (e) {
      notify(e instanceof Error ? e.message : "重试唤醒失败", true);
    }
  };

  const handleExpandRun = async (dispatchCode: string, nodeCodes: string[]) => {
    try {
      await apiFetch(`/api/v1/federation/admin/workbench/dispatches/${encodeURIComponent(dispatchCode)}/expand`, {
        method: "POST",
        body: JSON.stringify({ target_node_codes: nodeCodes, wake_nodes: true })
      });
      notify(`批次 ${dispatchCode} 已复用原签名包扩量至其余 ${nodeCodes.length} 家医院`);
      await Promise.all([loadRuns(), loadFleet()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "扩量下发失败", true);
    }
  };

  const handleRevokeRun = async (dispatchCode: string, nodeCodes?: string[], reason?: string, assetIds?: string[]) => {
    if (!window.confirm(`确认撤回批次 ${dispatchCode}？\n规则将移除定义与绑定；非规则资产仅停用/归档保护本地引用。`)) return;
    try {
      await apiFetch(`/api/v1/federation/admin/workbench/dispatches/${encodeURIComponent(dispatchCode)}/revoke`, {
        method: "POST",
        body: JSON.stringify({
          target_node_codes: nodeCodes || null,
          asset_ids: assetIds || null,
          reason: reason || "",
          wake_nodes: true
        })
      });
      notify(`已提交撤回指令：${dispatchCode}`);
      await Promise.all([loadRuns(), loadFleet()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "撤回批次失败", true);
    }
  };

  const handleDownloadOfflineDispatch = async (dispatchCode: string) => {
    try {
      const resp = await fetch(
        `/api/v1/federation/admin/workbench/dispatches/${encodeURIComponent(dispatchCode)}/download-offline`,
        { headers: buildRawHeaders() }
      );
      if (!resp.ok) throw new Error(`下载失败 (${resp.status})`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${dispatchCode}.vpkg.enc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`已下载离线加密包 ${dispatchCode}.vpkg.enc`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "下载离线包失败", true);
    }
  };

  const handleDownloadReleaseOffline = async (tag: string) => {
    try {
      const resp = await fetch(
        `/api/v1/federation/admin/releases/${encodeURIComponent(tag)}/download-offline`,
        { headers: buildRawHeaders() }
      );
      if (!resp.ok) throw new Error(`下载失败 (${resp.status})`);
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${tag}.vpkg.enc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`已下载基线离线包 ${tag}.vpkg.enc`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "下载基线离线包失败", true);
    }
  };

  const handleSyncFleet = async (entries: Array<{ node_code: string; asset_id: string }>) => {
    try {
      const res = await apiFetch<{ total_batches: number }>("/api/v1/federation/admin/workbench/fleet-assets/sync", {
        method: "POST",
        body: JSON.stringify({ items: entries, wake_nodes: true })
      });
      notify(`已创建 ${res.total_batches} 个追平下发批次`);
      await Promise.all([loadRuns(), loadFleet()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量追平失败", true);
    }
  };

  const handleSaveBlueprint = async () => {
    if (!bpTitle.trim()) {
      notify("请填写方案模板名称", true);
      return;
    }
    const ids = Array.from(selectedAssetIds);
    if (ids.length === 0) {
      notify("请先在「新建下发任务」勾选至少 1 项资产", true);
      return;
    }
    try {
      await apiFetch("/api/v1/federation/admin/workbench/blueprints", {
        method: "POST",
        body: JSON.stringify({
          title: bpTitle.trim(),
          description: bpDesc.trim(),
          action,
          dataset_sql_mode: options.dataset_sql_mode,
          asset_ids: ids
        })
      });
      notify(`已保存组合方案模板「${bpTitle.trim()}」`);
      setBpModalOpen(false);
      setBpTitle("");
      setBpDesc("");
      await loadBlueprints();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存模板失败", true);
    }
  };

  const handleLoadBlueprint = (bp: FedDispatchBlueprintItem) => {
    const nextIds = new Set<string>(bp.asset_ids || []);
    if (Array.isArray(bp.asset_prefixes) && bp.asset_prefixes.length > 0) {
      catalog.forEach((c) => {
        if (bp.asset_prefixes!.some((pf) => c.id.startsWith(pf))) nextIds.add(c.id);
      });
    }
    setAction((bp.action === "disable" || bp.action === "revoke" ? bp.action : "upsert"));
    setOptions((prev) => ({ ...prev, dataset_sql_mode: bp.dataset_sql_mode || "skeleton" }));
    setSelectedAssetIds(nextIds);
    setActivePreset(null);
    setNote(`基于模板「${bp.title}」创建下发任务`);
    setSubTab("composer");
    notify(`已载入方案模板「${bp.title}」（${nextIds.size} 项资产）`);
  };

  const handleDeleteBlueprint = async (code: string) => {
    if (!window.confirm("确认删除该自定义下发方案模板？")) return;
    try {
      await apiFetch(`/api/v1/federation/admin/workbench/blueprints/${encodeURIComponent(code)}`, { method: "DELETE" });
      notify("已删除方案模板");
      await loadBlueprints();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除模板失败", true);
    }
  };

  const handleIngestAck = async () => {
    try {
      const parsed = JSON.parse(ackJsonText);
      await apiFetch("/api/v1/federation/admin/offline-ack", {
        method: "POST",
        body: JSON.stringify(parsed)
      });
      setAckModalOpen(false);
      setAckJsonText("");
      notify("离线回执验签通过并已入库");
      await Promise.all([loadRuns(), loadFleet()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : "导入离线回执失败", true);
    }
  };

  return (
    <div className="va-dwb-root">
      <div className="va-dwb-header">
        <div className="va-dwb-header-top">
          <div>
            <div className="va-dwb-title">
              <span>统一资产下发工作台</span>
              <span className="pill pill-blue" style={{ fontSize: 11 }}>fed_dispatch_v3</span>
              <span className="pill pill-green" style={{ fontSize: 11 }}>零凭据 / 零PII 护栏</span>
            </div>
            <div className="va-dwb-desc">
              支持规则治理、数据与 HIS 适配、政策 Wiki 与标准目录、控费政策、平台模块策略 5 大资产域自由编排与签收闭环。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={() => setAckModalOpen(true)}>
              <Upload size={12} /> 导入离线回执
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8", fontWeight: 700 }}
              onClick={() => setBpModalOpen(true)}
            >
              <Plus size={12} /> 保存清单为模板
            </button>
          </div>
        </div>

        <div className="va-dwb-subtabs">
          <button type="button" className={`va-dwb-subtab ${subTab === "composer" ? "active" : ""}`} onClick={() => setSubTab("composer")}>
            <span>1. 新建下发任务</span>
            <span className="va-dwb-tab-count">{selectedAssetIds.size}</span>
          </button>
          <button type="button" className={`va-dwb-subtab ${subTab === "runs" ? "active" : ""}`} onClick={() => setSubTab("runs")}>
            <span>2. 在途任务与批次矩阵</span>
            <span className="va-dwb-tab-count">{runs.length}</span>
          </button>
          <button type="button" className={`va-dwb-subtab ${subTab === "fleet" ? "active" : ""}`} onClick={() => setSubTab("fleet")}>
            <span>3. 分院资产全景台账</span>
            <span className="va-dwb-tab-count">{fleetAttention > 0 ? `${fleetAttention} 待处理` : fleetItems.length}</span>
          </button>
          <button type="button" className={`va-dwb-subtab ${subTab === "blueprints" ? "active" : ""}`} onClick={() => setSubTab("blueprints")}>
            <span>4. 下发模板与基线库</span>
            <span className="va-dwb-tab-count">{blueprints.length}</span>
          </button>
        </div>
      </div>

      {subTab === "composer" && (
        <DispatchComposerTab
          catalog={catalog}
          nodes={nodes}
          selectedAssetIds={selectedAssetIds}
          selectedNodeCodes={selectedNodeCodes}
          action={action}
          deliveryMode={deliveryMode}
          installPolicy={installPolicy}
          options={options}
          note={note}
          preview={preview}
          previewLoading={previewLoading}
          dispatching={dispatching}
          activePreset={activePreset}
          onSetActivePreset={setActivePreset}
          onApplyPreset={applyPreset}
          onToggleAsset={(id) => {
            setActivePreset(null);
            setSelectedAssetIds((prev) => {
              const next = new Set(prev);
              if (next.has(id)) next.delete(id);
              else next.add(id);
              return next;
            });
          }}
          onSelectAssets={setSelectedAssetIds}
          onToggleNode={(code) => {
            setSelectedNodeCodes((prev) => {
              const next = new Set(prev);
              if (next.has(code)) next.delete(code);
              else next.add(code);
              return next;
            });
          }}
          onSelectNodes={setSelectedNodeCodes}
          onSetAction={setAction}
          onSetDeliveryMode={setDeliveryMode}
          onSetInstallPolicy={setInstallPolicy}
          onUpdateOptions={(patch) => setOptions((prev) => ({ ...prev, ...patch }))}
          onSetNote={setNote}
          onSubmit={handleSubmitDispatch}
          onRefreshCatalog={loadCatalog}
        />
      )}

      {subTab === "runs" && (
        <DispatchRunsTab
          runs={runs}
          nodes={nodes}
          loading={loading}
          initialOpenCode={lastOpenRunCode}
          onRefresh={loadRuns}
          onRetryNode={handleRetryNode}
          onExpandRun={handleExpandRun}
          onRevokeRun={(dc, nc, r) => handleRevokeRun(dc, nc, r)}
          onDownloadOffline={handleDownloadOfflineDispatch}
        />
      )}

      {subTab === "fleet" && (
        <DispatchFleetTab
          items={fleetItems}
          nodes={nodes}
          loading={loading}
          onRefresh={loadFleet}
          onSyncSelected={handleSyncFleet}
          onRevokeOne={(dc, nc, aid) => handleRevokeRun(dc, [nc], "从资产全景台账撤回", [aid])}
        />
      )}

      {subTab === "blueprints" && (
        <DispatchBlueprintsTab
          blueprints={blueprints}
          releases={releases}
          nodes={nodes}
          onLoadBlueprint={handleLoadBlueprint}
          onDeleteBlueprint={handleDeleteBlueprint}
          onOpenSaveModal={() => setBpModalOpen(true)}
          onRefreshNodes={onRefreshNodes}
          onDownloadReleaseOffline={handleDownloadReleaseOffline}
          notify={notify}
        />
      )}

      {bpModalOpen && (
        <div className="va-dwb-backdrop" style={{ justifyContent: "center", alignItems: "center" }} onClick={() => setBpModalOpen(false)}>
          <div className="card" style={{ width: 460, maxWidth: "94vw", padding: 18, display: "flex", flexDirection: "column", gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>保存当前清单为方案模板</strong>
              <button type="button" className="btn btn-sm" onClick={() => setBpModalOpen(false)}><X size={14} /></button>
            </div>
            <div style={{ fontSize: 12, color: "#64748B" }}>已包含当前勾选的 <strong>{selectedAssetIds.size}</strong> 项跨资产域清单与默认 SQL 策略。</div>
            <input className="input" placeholder="模板名称，如：基层季度联合更新包" value={bpTitle} onChange={(e) => setBpTitle(e.target.value)} />
            <input className="input" placeholder="说明备注（可选）" value={bpDesc} onChange={(e) => setBpDesc(e.target.value)} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setBpModalOpen(false)}>取消</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSaveBlueprint()}>保存模板</button>
            </div>
          </div>
        </div>
      )}

      {ackModalOpen && (
        <div className="va-dwb-backdrop" style={{ justifyContent: "center", alignItems: "center" }} onClick={() => setAckModalOpen(false)}>
          <div className="card" style={{ width: 480, maxWidth: "94vw", padding: 18, display: "flex", flexDirection: "column", gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 15 }}>导入离线回执 JSON</strong>
              <button type="button" className="btn btn-sm" onClick={() => setAckModalOpen(false)}><X size={14} /></button>
            </div>
            <textarea
              className="input"
              style={{ height: 140, padding: 10, fontFamily: "ui-monospace, monospace", fontSize: 12 }}
              placeholder='{"node_code":"...","release_tag":"...","status":"installed","ack_hmac":"..."}'
              value={ackJsonText}
              onChange={(e) => setAckJsonText(e.target.value)}
            />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => setAckModalOpen(false)}>取消</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleIngestAck()}>验签并入库</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
