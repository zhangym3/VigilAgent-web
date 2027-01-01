import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  KeyRound,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Upload,
  X
} from "lucide-react";
import { apiFetch, getAccessToken, getHostContext } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { DelegatedConsolePanel, DelegatedGroupId } from "./DelegatedConsolePanel";
import { DispatchWorkbench } from "./DispatchWorkbench";
import { DualModeTopologyPanel } from "./DualModeTopologyPanel";
import { NodeRemoteDeployModal } from "./NodeRemoteDeployModal";
import { SoftwareReleasePanel } from "./SoftwareReleasePanel";
import { VendorTemplateBatchPanel } from "./VendorTemplateBatchPanel";
import {
  FedActiveTaskSummary,
  FedAuditLogItem,
  FedChannel,
  FedDashboardResponse,
  FedInstallPolicy,
  FedManagementMode,
  FedNodeItem,
  FedNodeProbeResult,
  FedNodeWakeResult,
  FedPeriodType,
  FedReleaseItem,
  FedSyncLogItem,
  HubFoundationAudit,
  INSTALL_POLICY_LABELS,
  NODE_STATUS_META,
  ORG_LEVEL_LABELS,
  SpokeConfigView,
  SpokeFoundationReadiness,
  SpokeHardLockAudit,
  SpokeOverrideItem,
  SpokeReadonlyHealth,
  SpokeRecheckResult,
  TelemetryRollupPayload
} from "./federationTypes";

const DEFAULT_DELEGATED_MODULE_IDS = ["audit", "risk_dashboard", "rules", "iam"] as const;
const L3_INFRA_MODULE_IDS = new Set(["data_hub", "catalog", "api_center", "ai_hub"]);
const DELEGATABLE_WRITE_SCOPE_IDS = new Set(["data_hub", "catalog", "api_center", "ai_hub", "wiki", "insur"]);
const ALL_DELEGATABLE_WRITE_SCOPES = ["data_hub", "catalog", "api_center", "ai_hub", "wiki", "insur"];

const SPOKE_MODULE_OPTIONS: Array<{ id: string; label: string; tier: "L1" | "L2" | "L3"; readonlyInDelegated?: boolean }> = [
  { id: "audit", label: "临床合规智审", tier: "L1" },
  { id: "risk_dashboard", label: "风控态势与飞检", tier: "L1" },
  { id: "iam", label: "权限与组织中心", tier: "L1" },
  { id: "drg", label: "DRG / DIP 2.0 控费", tier: "L1" },
  { id: "insur", label: "慢特病·额度与2301", tier: "L1", readonlyInDelegated: true },
  { id: "rules", label: "合规规则引擎", tier: "L2", readonlyInDelegated: true },
  { id: "wiki", label: "医保政策 Wiki", tier: "L2", readonlyInDelegated: true },
  { id: "data_hub", label: "医院数据枢纽", tier: "L3", readonlyInDelegated: true },
  { id: "catalog", label: "贯标与目录中心", tier: "L3", readonlyInDelegated: true },
  { id: "api_center", label: "统一接口中心", tier: "L3", readonlyInDelegated: true },
  { id: "ai_hub", label: "AI 智算与安全", tier: "L3", readonlyInDelegated: true }
];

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

function fmtBytes(n: number): string {
  if (!n || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", { hour12: false });
}

function parseEndpointInput(
  raw: string,
  curScheme: "http" | "https",
  curPort: string
): { scheme: "http" | "https"; host: string; port: string } {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/^(https?):\/\/([^/?#]+)(?:[/?#].*)?$/i);
  if (urlMatch) {
    const scheme = urlMatch[1].toLowerCase() === "https" ? "https" : "http";
    const authority = urlMatch[2];
    const hpMatch = authority.match(/^(\[[^\]]+\]|[^:]+):(\d{1,5})$/);
    if (hpMatch) {
      return { scheme, host: hpMatch[1], port: hpMatch[2] };
    }
    return { scheme, host: authority, port: curPort };
  }
  const hostPortMatch = trimmed.match(/^([A-Za-z0-9.-]+):(\d{1,5})$/);
  if (hostPortMatch) {
    return { scheme: curScheme, host: hostPortMatch[1], port: hostPortMatch[2] };
  }
  return { scheme: curScheme, host: raw, port: curPort };
}

interface OfflineMetaBundle {
  release_tag: string;
  sha256: string;
  signature: string;
  decryption_key: string;
  hard_lock_hash: string;
}

const HubConsole: React.FC<{
  subTab: string;
  notify: (msg: string, isErr?: boolean) => void;
  onNavigate?: (target: NavTarget) => void;
}> = ({ subTab, notify, onNavigate }) => {
  const activeTab =
    subTab === "nodes" ||
    subTab === "dispatches" ||
    subTab === "delegated" ||
    subTab === "monitor" ||
    subTab === "topology" ||
    subTab === "releases" ||
    subTab === "dashboard"
      ? subTab
      : "cockpit";
  const [nodes, setNodes] = useState<FedNodeItem[]>([]);
  const [hubPubKey, setHubPubKey] = useState("");
  const [releases, setReleases] = useState<FedReleaseItem[]>([]);
  const [syncLogs, setSyncLogs] = useState<FedSyncLogItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<FedAuditLogItem[]>([]);
  const [auditNodeFilter, setAuditNodeFilter] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | FedManagementMode>("all");
  const [selectedBatchNodes, setSelectedBatchNodes] = useState<Set<string>>(new Set());
  const [delegatedJump, setDelegatedJump] = useState<{
    nodeCode?: string;
    group?: DelegatedGroupId;
    subTab?: string;
  }>({});
  const [foundationAudit, setFoundationAudit] = useState<HubFoundationAudit | null>(null);
  const [dashboard, setDashboard] = useState<FedDashboardResponse | null>(null);
  const [periodType, setPeriodType] = useState<FedPeriodType>("daily");
  const [periodKey, setPeriodKey] = useState("");
  const [loading, setLoading] = useState(false);

  // One-time token banner
  const [tokenBanner, setTokenBanner] = useState<{ nodeCode: string; token: string } | null>(null);

  // Register node modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newNode, setNewNode] = useState({
    node_code: "",
    node_name: "",
    org_level: "grade_2a",
    channel: "stable" as FedChannel,
    install_policy: "auto_ready_activate" as FedInstallPolicy,
    management_mode: "self_managed" as FedManagementMode,
    telemetry_enabled: true,
    service_scheme: "http" as "http" | "https",
    service_host: "",
    service_port: ""
  });

  // Edit node modal
  const [editNode, setEditNode] = useState<FedNodeItem | null>(null);
  // Remote deploy & lifecycle modal
  const [deployNode, setDeployNode] = useState<FedNodeItem | null>(null);
  // Live active async deploy/upgrade tasks keyed by node_code
  const [activeDeployTasks, setActiveDeployTasks] = useState<Record<string, FedActiveTaskSummary>>({});
  const [latestSoftwareVersion, setLatestSoftwareVersion] = useState<string | null>(null);

  // Publish release form
  const [pubForm, setPubForm] = useState({
    release_tag: "",
    channel: "stable" as FedChannel,
    install_policy_override: "",
    exchange_preset: "standard_delivery",
    min_app_version: "1.0.0",
    release_notes: ""
  });
  const [offlineMeta, setOfflineMeta] = useState<OfflineMetaBundle | null>(null);
  const [ackModalOpen, setAckModalOpen] = useState(false);
  const [ackJsonText, setAckJsonText] = useState("");

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      notify(`已复制${label}`);
    } catch {
      notify("复制失败，请手动选中复制", true);
    }
  };

  const loadActiveTasks = useCallback(async () => {
    try {
      const res = await apiFetch<{ items: Record<string, FedActiveTaskSummary> }>(
        "/api/v1/federation/admin/deploy-tasks/active"
      );
      setActiveDeployTasks(res.items || {});
    } catch {
      // keep silent if hub lacks tasks or offline
    }
  }, []);

  const loadNodes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: FedNodeItem[]; hub_signing_public_key?: string }>(
        "/api/v1/federation/admin/nodes"
      );
      setNodes(res.items || []);
      setHubPubKey(res.hub_signing_public_key || "");
      void loadActiveTasks();
      void apiFetch<{ latest_version?: string | null }>("/api/v1/federation/admin/software-releases")
        .then((sw) => setLatestSoftwareVersion(sw.latest_version || null))
        .catch(() => undefined);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载成员节点失败", true);
    } finally {
      setLoading(false);
    }
  }, [loadActiveTasks, notify]);

  useEffect(() => {
    if (Object.keys(activeDeployTasks).length === 0) return;
    const timer = window.setInterval(() => {
      void loadActiveTasks();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [activeDeployTasks, loadActiveTasks]);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    try {
      const [relRes, logRes, audRes] = await Promise.all([
        apiFetch<{ items: FedReleaseItem[] }>("/api/v1/federation/admin/releases"),
        apiFetch<{ items: FedSyncLogItem[] }>("/api/v1/federation/admin/sync-logs?limit=50"),
        apiFetch<HubFoundationAudit>("/api/v1/federation/admin/foundation-audit").catch(() => null)
      ]);
      setReleases(relRes.items || []);
      setSyncLogs(logRes.items || []);
      setFoundationAudit(audRes);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载发版记录失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ period_type: periodType });
      if (periodKey.trim()) qs.set("period_key", periodKey.trim());
      const res = await apiFetch<FedDashboardResponse>(
        `/api/v1/federation/admin/dashboard?${qs.toString()}`
      );
      setDashboard(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载脱敏监管大屏失败", true);
    } finally {
      setLoading(false);
    }
  }, [periodType, periodKey, notify]);

  const loadAuditLogs = useCallback(async () => {
    try {
      const qs = auditNodeFilter ? `?node_code=${encodeURIComponent(auditNodeFilter)}&limit=100` : "?limit=100";
      const res = await apiFetch<{ items: FedAuditLogItem[] }>(`/api/v1/federation/admin/audit-logs${qs}`);
      setAuditLogs(res.items || []);
    } catch {
      setAuditLogs([]);
    }
  }, [auditNodeFilter]);

  useEffect(() => {
    if (activeTab === "cockpit" || activeTab === "nodes" || activeTab === "dispatches" || activeTab === "delegated") {
      void loadNodes();
    }
    if (activeTab === "releases") void loadReleases();
    if (activeTab === "dashboard" || activeTab === "monitor") {
      void loadDashboard();
      if (activeTab === "monitor") {
        void loadNodes();
        void loadAuditLogs();
      }
    }
  }, [activeTab, loadNodes, loadReleases, loadDashboard, loadAuditLogs]);

  const handleCreateNode = async () => {
    if (!newNode.node_code.trim() || !newNode.node_name.trim()) {
      notify("请填写节点编码和医院名称", true);
      return;
    }
    const cleanHost = newNode.service_host.trim();
    if (newNode.management_mode === "delegated" && !cleanHost) {
      notify("代管模式必须填写分院服务的 IP / 主机名与端口", true);
      return;
    }
    const portNum = newNode.service_port.trim() ? Number(newNode.service_port.trim()) : null;
    if (portNum !== null && (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535)) {
      notify("服务端口必须为 1-65535 的整数", true);
      return;
    }
    try {
      const res = await apiFetch<FedNodeItem & { enrollment_token?: string }>(
        "/api/v1/federation/admin/nodes",
        {
          method: "POST",
          body: JSON.stringify({
            node_code: newNode.node_code.trim(),
            node_name: newNode.node_name.trim(),
            org_level: newNode.org_level,
            channel: newNode.channel,
            install_policy: newNode.install_policy,
            management_mode: newNode.management_mode,
            telemetry_enabled: newNode.telemetry_enabled,
            ...(cleanHost
              ? {
                  service_scheme: newNode.service_scheme,
                  service_host: cleanHost,
                  service_port: portNum
                }
              : {})
          })
        }
      );
      setCreateOpen(false);
      setNewNode({
        node_code: "",
        node_name: "",
        org_level: "grade_2a",
        channel: "stable",
        install_policy: "auto_ready_activate",
        management_mode: "self_managed",
        telemetry_enabled: true,
        service_scheme: "http",
        service_host: "",
        service_port: ""
      });
      if (res.enrollment_token) {
        setTokenBanner({ nodeCode: res.node_code, token: res.enrollment_token });
      }
      notify(`成员节点 [${res.node_code}] 已注册`);
      await loadNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "注册节点失败", true);
    }
  };

  const handleSaveEditNode = async () => {
    if (!editNode) return;
    const cleanHost = (editNode.service_host || "").trim();
    const rawPort = editNode.service_port;
    const portNum =
      rawPort === null || rawPort === undefined || String(rawPort) === "" ? null : Number(rawPort);
    if (portNum !== null && (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535)) {
      notify("服务端口必须为 1-65535 的整数", true);
      return;
    }
    try {
      const res = await apiFetch<FedNodeItem & { wake_result?: { triggered?: boolean; error?: string } }>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(editNode.node_code)}`,
        {
          method: "PUT",
          body: JSON.stringify({
            node_name: editNode.node_name,
            org_level: editNode.org_level,
            channel: editNode.channel,
            install_policy: editNode.install_policy,
            management_mode: editNode.management_mode || "self_managed",
            visible_modules: editNode.visible_modules ?? null,
            delegated_write_scopes: editNode.delegated_write_scopes ?? [],
            telemetry_enabled: editNode.telemetry_enabled,
            service_scheme: cleanHost ? editNode.service_scheme || "http" : null,
            service_host: cleanHost,
            service_port: cleanHost ? portNum : null
          })
        }
      );
      const wakeTip = res.wake_result
        ? res.wake_result.triggered
          ? "（已即时唤醒分院同步生效）"
          : `（保存成功，唤醒分院失败：${res.wake_result.error || "离线"}，将在下次心跳自动生效）`
        : "";
      notify(`已更新节点 [${editNode.node_code}] 策略与可见模块配置${wakeTip}`);
      setEditNode(null);
      await loadNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "更新节点失败", true);
    }
  };

  const handleProbeNode = async (nodeCode: string) => {
    try {
      const res = await apiFetch<FedNodeProbeResult>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(nodeCode)}/probe`,
        { method: "POST" }
      );
      if (res.reachable) {
        notify(
          `[${nodeCode}] 在线 (${res.latency_ms}ms) · 角色=${res.remote_role || "?"}${
            res.role_matched ? "" : "（非 spoke）"
          } · 版本=${res.remote_app_version || "-"}`,
          !res.role_matched
        );
      } else {
        notify(`[${nodeCode}] 探测失败：${res.error || `HTTP ${res.status_code}`}`, true);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "探测节点失败", true);
    }
  };

  const handleTriggerNodeSync = async (nodeCode: string) => {
    try {
      const res = await apiFetch<FedNodeWakeResult>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(nodeCode)}/trigger-sync`,
        { method: "POST", body: JSON.stringify({ reason: "manual_trigger" }) }
      );
      if (res.triggered) {
        notify(`已唤醒 [${nodeCode}] 执行即时拉取同步`);
        await loadNodes();
      } else {
        notify(`唤醒 [${nodeCode}] 失败：${res.error || `HTTP ${res.status_code}`}`, true);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "唤醒同步失败", true);
    }
  };

  const handleWakeNodesForRelease = async (tag: string) => {
    try {
      const res = await apiFetch<{ attempted: number; succeeded: number; failed: number }>(
        `/api/v1/federation/admin/releases/${encodeURIComponent(tag)}/wake-nodes`,
        { method: "POST" }
      );
      if (res.attempted === 0) {
        notify(`暂无配置了服务 IP/端口的在线分院节点（仍可通过 Pull/离线包同步）`);
      } else {
        notify(
          `已向 ${res.attempted} 家分院发送 [${tag}] 唤醒指令：成功 ${res.succeeded}，失败 ${res.failed}`,
          res.failed > 0 && res.succeeded === 0
        );
      }
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量唤醒失败", true);
    }
  };

  const handleRotateToken = async (nodeCode: string) => {
    try {
      const res = await apiFetch<{ enrollment_token?: string }>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(nodeCode)}/rotate-token`,
        { method: "POST" }
      );
      if (res.enrollment_token) {
        setTokenBanner({ nodeCode, token: res.enrollment_token });
      }
      notify(`已为 [${nodeCode}] 轮换一次性入网令牌`);
      await loadNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "轮换令牌失败", true);
    }
  };

  const handleRevokeNode = async (nodeCode: string) => {
    if (!window.confirm(`确认吊销成员节点 [${nodeCode}]？吊销后将无法再拉取规则与上报心跳。`)) return;
    try {
      await apiFetch(`/api/v1/federation/admin/nodes/${encodeURIComponent(nodeCode)}/revoke`, {
        method: "POST"
      });
      notify(`已吊销节点 [${nodeCode}]`);
      await loadNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "吊销节点失败", true);
    }
  };

  const handleDeleteNode = async (node: FedNodeItem) => {
    const warnMsg =
      node.status === "active"
        ? `节点 [${node.node_name} / ${node.node_code}] 当前处于在线已激活状态！\n删除后将立即切断其同步与遥测鉴权，并清理其同步日志与遥测记录（不影响分院本地业务运行）。确认永久删除？`
        : `确认永久删除成员节点 [${node.node_name} / ${node.node_code}] 及其同步日志与遥测记录？`;
    if (!window.confirm(warnMsg)) return;
    try {
      await apiFetch(`/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}`, {
        method: "DELETE"
      });
      if (tokenBanner?.nodeCode === node.node_code) setTokenBanner(null);
      if (editNode?.node_code === node.node_code) setEditNode(null);
      notify(`已删除成员节点 [${node.node_code}]`);
      await loadNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除节点失败", true);
    }
  };

  const handleRunFoundationAudit = async () => {
    try {
      const res = await apiFetch<HubFoundationAudit>("/api/v1/federation/admin/foundation-audit");
      setFoundationAudit(res);
      notify(
        res.portable_ok
          ? "发版基础信息预检通过：未发现阻塞级裸 SQL 数据集"
          : `预检预警：发现 ${res.summary.blocking_raw_sql_datasets} 个被生效规则引用的裸 SQL 数据集`,
        !res.portable_ok
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "基础信息预检失败", true);
    }
  };

  const handlePublishRelease = async () => {
    if (!pubForm.release_tag.trim()) {
      notify("请填写基线版本号（例如 v2026.12.1）", true);
      return;
    }
    try {
      await apiFetch("/api/v1/federation/admin/releases", {
        method: "POST",
        body: JSON.stringify({
          release_tag: pubForm.release_tag.trim(),
          channel: pubForm.channel,
          install_policy_override: pubForm.install_policy_override || null,
          exchange_preset: pubForm.exchange_preset,
          min_app_version: pubForm.min_app_version.trim() || "1.0.0",
          release_notes: pubForm.release_notes
        })
      });
      notify(`已签名发布基线版本 [${pubForm.release_tag.trim()}]`);
      setPubForm({ ...pubForm, release_tag: "", release_notes: "" });
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "发布基线包失败", true);
    }
  };

  const handlePromoteRelease = async (tag: string) => {
    try {
      await apiFetch(`/api/v1/federation/admin/releases/${encodeURIComponent(tag)}/promote`, {
        method: "POST",
        body: JSON.stringify({})
      });
      notify(`灰度版本 [${tag}] 已转正至 stable 通道`);
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "灰度转正失败", true);
    }
  };

  const handleRevokeRelease = async (tag: string) => {
    if (!window.confirm(`确认紧急撤回版本 [${tag}]？已安装该版本的分院将在下次心跳自动回滚。`)) return;
    try {
      await apiFetch(`/api/v1/federation/admin/releases/${encodeURIComponent(tag)}/revoke`, {
        method: "POST",
        body: JSON.stringify({ reason: "总院管理员紧急撤回" })
      });
      notify(`已紧急撤回版本 [${tag}]`);
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "紧急撤回失败", true);
    }
  };

  const handleDownloadOffline = async (tag: string) => {
    try {
      const resp = await fetch(
        `/api/v1/federation/admin/releases/${encodeURIComponent(tag)}/download-offline`,
        { headers: buildRawHeaders() }
      );
      if (!resp.ok) {
        throw new Error(`下载失败 (${resp.status})`);
      }
      const meta: OfflineMetaBundle = {
        release_tag: resp.headers.get("X-Release-Tag") || tag,
        sha256: resp.headers.get("X-Package-Sha256") || "",
        signature: resp.headers.get("X-Release-Signature") || "",
        decryption_key: resp.headers.get("X-Decryption-Key") || "",
        hard_lock_hash: resp.headers.get("X-Hard-Lock-Hash") || ""
      };
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${tag}.vpkg.enc`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setOfflineMeta(meta);
      notify(`已下载离线包 ${tag}.vpkg.enc，请同时保存验签与解密参数`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "下载离线包失败", true);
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
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "导入离线回执失败", true);
    }
  };

  const openDelegated = (nodeCode: string, group: DelegatedGroupId = "sync", subTabArg?: string) => {
    setDelegatedJump({ nodeCode, group, subTab: subTabArg });
    onNavigate?.({ tab: "federation", subTab: "delegated" });
  };

  if (activeTab === "cockpit") {
    const activeCount = nodes.filter((n) => n.status === "active").length;
    const delegatedCount = nodes.filter((n) => n.management_mode === "delegated").length;
    const selfCount = nodes.filter((n) => (n.management_mode || "self_managed") === "self_managed").length;
    const tamperedCount = nodes.filter((n) => !n.hard_lock_ok).length;
    const pendingReviewTotal = nodes.reduce(
      (acc, n) => acc + Number(n.readiness_summary?.pending_review_indicators || 0),
      0
    );
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>医共体全局治理指挥舱</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              统一监控自管与代管成员医院的就绪度、红线合规与待复核指标，一键进入远程代管或极简规则直发。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => void loadNodes()} disabled={loading}>
              <RefreshCw size={13} /> 刷新状态
            </button>
            <button type="button" className="btn btn-sm" onClick={() => onNavigate?.({ tab: "federation", subTab: "dispatches" })}>
              <Send size={13} /> 统一资产下发工作台
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => onNavigate?.({ tab: "federation", subTab: "nodes" })}>
              <Plus size={13} /> 成员医院台账
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
          {[
            { label: "纳管成员医院", value: nodes.length, color: "#0F172A" },
            { label: "在线已激活", value: activeCount, color: "#047857" },
            { label: "代管医院", value: delegatedCount, color: "#4338CA" },
            { label: "自管医院", value: selfCount, color: "#334155" },
            { label: "红线异常", value: tamperedCount, color: tamperedCount > 0 ? "#B91C1C" : "#047857" },
            { label: "待复核指标", value: pendingReviewTotal, color: pendingReviewTotal > 0 ? "#B45309" : "#0F172A" }
          ].map((k) => (
            <div key={k.label} className="card" style={{ padding: "12px 16px" }}>
              <div style={{ fontSize: 12, color: "#64748B" }}>{k.label}</div>
              <div style={{ fontSize: 24, fontWeight: 800, color: k.color, marginTop: 4 }}>{k.value}</div>
            </div>
          ))}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 12 }}>
          {nodes.map((n) => {
            const rs = n.readiness_summary || {};
            const isDeg = n.management_mode === "delegated";
            const st = NODE_STATUS_META[n.status] || { label: n.status, bg: "#F1F5F9", color: "#475569" };
            const revCnt = Number(rs.pending_review_indicators || 0);
            const hasCap = (n.capabilities || []).includes("delegated_proxy_v1");
            return (
              <div key={n.node_code} className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>{n.node_name}</div>
                    <div style={{ fontSize: 11.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                      {n.node_code} · {ORG_LEVEL_LABELS[n.org_level] || n.org_level}
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: 6,
                        background: isDeg ? "#EEF2FF" : "#F1F5F9",
                        color: isDeg ? "#4338CA" : "#475569"
                      }}
                    >
                      {isDeg ? "代管" : "自管"}
                    </span>
                    <span className="pill" style={{ background: st.bg, color: st.color, fontSize: 11 }}>
                      {st.label}
                    </span>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, fontSize: 11.5, background: "#F8FAFC", padding: 8, borderRadius: 8 }}>
                  <div>
                    <div style={{ color: "#64748B" }}>数据源</div>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>
                      {rs.enabled_datasource_count ?? 0}/{rs.datasource_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#64748B" }}>数据集/锁</div>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>
                      {rs.dataset_count ?? 0} / {rs.local_bound_dataset_count ?? 0}
                    </div>
                  </div>
                  <div>
                    <div style={{ color: "#64748B" }}>生效规则</div>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{rs.verified_rule_count ?? 0}</div>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    {!n.hard_lock_ok && (
                      <span className="pill" style={{ background: "#FEF2F2", color: "#B91C1C", fontSize: 11 }}>
                        红线异常
                      </span>
                    )}
                    {revCnt > 0 && (
                      <span className="pill" style={{ background: "#FFFBEB", color: "#B45309", fontSize: 11 }}>
                        待复核指标 {revCnt}
                      </span>
                    )}
                    {!hasCap && (
                      <span className="pill" style={{ background: "#F1F5F9", color: "#64748B", fontSize: 11 }}>
                        旧版分院
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    {isDeg && n.status === "active" && revCnt > 0 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#B45309", borderColor: "#FCD34D" }}
                        onClick={() => openDelegated(n.node_code, "rules", "indicators")}
                      >
                        复核指标
                      </button>
                    )}
                    {isDeg && n.status === "active" && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => openDelegated(n.node_code, "sync")}
                      >
                        进入代管
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {nodes.length === 0 && (
            <div className="card" style={{ padding: 36, textAlign: "center", color: "#94A3B8", gridColumn: "1 / -1" }}>
              暂无已注册成员医院，请前往「成员医院台账」登记分院。
            </div>
          )}
        </div>
      </div>
    );
  }

  if (activeTab === "dispatches") {
    return <DispatchWorkbench nodes={nodes} onRefreshNodes={loadNodes} notify={notify} />;
  }

  if (activeTab === "delegated") {
    return (
      <DelegatedConsolePanel
        nodes={nodes}
        initialNodeCode={delegatedJump.nodeCode}
        initialGroup={delegatedJump.group}
        initialSubTab={delegatedJump.subTab}
        onNodesUpdated={loadNodes}
        notify={notify}
      />
    );
  }

  if (activeTab === "topology") {
    return <DualModeTopologyPanel />;
  }

  if (activeTab === "nodes") {
    const filteredNodes = nodes.filter((n) =>
      modeFilter === "all" ? true : (n.management_mode || "self_managed") === modeFilter
    );
    const selectableDelegated = filteredNodes.filter(
      (n) => n.management_mode === "delegated" && n.status === "active"
    );
    const allDelegatedSelected =
      selectableDelegated.length > 0 &&
      selectableDelegated.every((n) => selectedBatchNodes.has(n.node_code));
    const toggleBatchNode = (code: string) => {
      setSelectedBatchNodes((prev) => {
        const next = new Set(prev);
        if (next.has(code)) next.delete(code);
        else next.add(code);
        return next;
      });
    };
    const toggleAllDelegated = () => {
      setSelectedBatchNodes((prev) => {
        const next = new Set(prev);
        if (allDelegatedSelected) {
          selectableDelegated.forEach((n) => next.delete(n.node_code));
        } else {
          selectableDelegated.forEach((n) => next.add(n.node_code));
        }
        return next;
      });
    };
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>成员医院节点台账</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              注册分院 Spoke 节点、选择自管/代管接入模式、分配一次性入网令牌，并校验探活与代管能力。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <div className="va-seg" style={{ padding: 2 }}>
              {([
                ["all", "全部"],
                ["self_managed", "自管"],
                ["delegated", "代管"]
              ] as const).map(([val, lbl]) => (
                <button
                  key={val}
                  type="button"
                  className={`va-seg-btn ${modeFilter === val ? "active-white" : ""}`}
                  style={{ height: 24, fontSize: 11.5, padding: "0 9px" }}
                  onClick={() => setModeFilter(val)}
                >
                  {lbl}
                </button>
              ))}
            </div>
            {hubPubKey && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void copyText(hubPubKey, "总院 Ed25519 公钥")}
              >
                <KeyRound size={13} /> 复制总院公钥
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={() => void loadNodes()} disabled={loading}>
              <RefreshCw size={13} /> 刷新
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setCreateOpen(true)}>
              <Plus size={13} /> 注册成员医院
            </button>
          </div>
        </div>

        {tokenBanner && (
          <div
            className="card"
            style={{
              padding: 14,
              background: "#FFFBEB",
              border: "1px solid #FCD34D",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap"
            }}
          >
            <div>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: "#92400E" }}>
                一次性入网令牌（仅展示一次，24 小时内有效）· 节点：{tokenBanner.nodeCode}
              </div>
              <code style={{ fontSize: 13, fontWeight: 700, color: "#0F172A", userSelect: "all" }}>
                {tokenBanner.token}
              </code>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => void copyText(tokenBanner.token, "入网令牌")}>
                <Copy size={13} /> 复制令牌
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setTokenBanner(null)}>
                <X size={13} /> 关闭
              </button>
            </div>
          </div>
        )}

        <div className="card" style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "10px 8px 10px 12px", width: 32 }}>
                  <input
                    type="checkbox"
                    title="全选在线代管医院（批量操作）"
                    disabled={selectableDelegated.length === 0}
                    checked={allDelegatedSelected}
                    onChange={toggleAllDelegated}
                  />
                </th>
                <th style={{ padding: "10px 12px" }}>节点编码 / 医院名称</th>
                <th style={{ padding: "10px 12px" }}>接入模式 / 能力</th>
                <th style={{ padding: "10px 12px" }}>服务地址 (IP:端口)</th>
                <th style={{ padding: "10px 12px" }}>医院级别</th>
                <th style={{ padding: "10px 12px" }}>状态</th>
                <th style={{ padding: "10px 12px" }}>软件版本</th>
                <th style={{ padding: "10px 12px" }}>当前基线</th>
                <th style={{ padding: "10px 12px" }}>红线校验</th>
                <th style={{ padding: "10px 12px" }}>遥测</th>
                <th style={{ padding: "10px 12px" }}>最近心跳</th>
                <th style={{ padding: "10px 12px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredNodes.map((n) => {
                const st = NODE_STATUS_META[n.status] || { label: n.status, bg: "#F1F5F9", color: "#475569" };
                const isDeg = n.management_mode === "delegated";
                const hasCap = (n.capabilities || []).includes("delegated_proxy_v1");
                return (
                  <tr key={n.node_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "10px 8px 10px 12px" }}>
                      <input
                        type="checkbox"
                        disabled={!isDeg || n.status !== "active"}
                        title={isDeg && n.status === "active" ? "选中参与批量代管操作" : "仅在线代管医院支持批量操作"}
                        checked={selectedBatchNodes.has(n.node_code)}
                        onChange={() => toggleBatchNode(n.node_code)}
                      />
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ fontWeight: 700, color: "#0F172A" }}>{n.node_name}</div>
                      <div style={{ fontSize: 11.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                        {n.node_code}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <span
                        className="pill"
                        style={{
                          background: isDeg ? "#EEF2FF" : "#F1F5F9",
                          color: isDeg ? "#4338CA" : "#475569",
                          fontSize: 11,
                          fontWeight: 700
                        }}
                      >
                        {isDeg ? "总院代管" : "分院自管"}
                      </span>
                      <div style={{ fontSize: 10.5, color: hasCap ? "#047857" : "#94A3B8", marginTop: 3 }}>
                        {hasCap ? "支持 delegated_proxy_v1" : "未上报代管能力"}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px", fontSize: 11.5 }}>
                      {n.service_url ? (
                        <a
                          href={n.service_url}
                          target="_blank"
                          rel="noreferrer"
                          style={{ fontFamily: "ui-monospace, monospace", color: "#1D4ED8", textDecoration: "none" }}
                          title="新窗口打开分院服务地址"
                        >
                          {n.service_url}
                        </a>
                      ) : (
                        <span style={{ color: "#94A3B8" }}>仅出站 / 离线</span>
                      )}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      {ORG_LEVEL_LABELS[n.org_level] || n.org_level}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 4 }}>
                        <span className="pill" style={{ background: st.bg, color: st.color, fontSize: 11 }}>
                          {st.label}
                        </span>
                        {activeDeployTasks[n.node_code] && (
                          <button
                            type="button"
                            className="pill"
                            onClick={() => setDeployNode(n)}
                            title="点击查看实时任务进度"
                            style={{
                              border: "1px solid #C7D2FE",
                              background: "#EEF2FF",
                              color: "#4338CA",
                              fontSize: 10.5,
                              fontWeight: 700,
                              cursor: "pointer"
                            }}
                          >
                            {activeDeployTasks[n.node_code].task_type === "software_upgrade" ? "升级中" : "部署中"}{" "}
                            {activeDeployTasks[n.node_code].overall_progress_pct}% ({activeDeployTasks[n.node_code].current_step_index}/{activeDeployTasks[n.node_code].total_steps})
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#0F172A" }}>
                          {n.app_version || "—"}
                        </span>
                        {latestSoftwareVersion && n.app_version === latestSoftwareVersion && (
                          <span className="pill pill-green" style={{ fontSize: 10 }}>已是最新</span>
                        )}
                        {latestSoftwareVersion && n.app_version !== latestSoftwareVersion && (
                          <button
                            type="button"
                            className="pill"
                            onClick={() => setDeployNode(n)}
                            style={{ border: "1px solid #C7D2FE", background: "#EEF2FF", color: "#4338CA", fontSize: 10, fontWeight: 700, cursor: "pointer" }}
                          >
                            可升级 → {latestSoftwareVersion}
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace" }}>
                      {n.active_release_tag || "—"}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      {n.hard_lock_ok ? (
                        <span className="pill pill-green" style={{ fontSize: 11 }}>
                          <ShieldCheck size={11} /> 合规
                        </span>
                      ) : (
                        <span className="pill" style={{ background: "#FEF2F2", color: "#B91C1C", fontSize: 11 }}>
                          <ShieldAlert size={11} /> 红线异常
                        </span>
                      )}
                    </td>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 3 }}>
                        <span className={`pill ${n.telemetry_enabled ? "pill-green" : "pill-gray"}`} style={{ fontSize: 10.5 }}>
                          {n.telemetry_enabled ? "遥测允许" : "遥测关闭"}
                        </span>
                        <span
                          className="pill"
                          style={{
                            fontSize: 10,
                            background: Array.isArray(n.visible_modules) ? "#EEF2FF" : "#F8FAFC",
                            color: Array.isArray(n.visible_modules) ? "#4338CA" : "#64748B",
                            border: "1px solid #E2E8F0"
                          }}
                          title={
                            Array.isArray(n.visible_modules)
                              ? `自定义可见模块：${n.visible_modules.join(", ") || "无"}`
                              : n.management_mode === "delegated"
                              ? "托管默认可见 4 模块"
                              : "自管默认全部模块"
                          }
                        >
                          {Array.isArray(n.visible_modules)
                            ? `自定义 ${n.visible_modules.length} 模块`
                            : n.management_mode === "delegated"
                            ? "默认 4 模块"
                            : "全部模块"}
                        </span>
                        {n.management_mode === "delegated" &&
                          Array.isArray(n.delegated_write_scopes) &&
                          n.delegated_write_scopes.length > 0 && (
                            <span
                              className="pill"
                              style={{
                                fontSize: 10,
                                background: "#FEF3C7",
                                color: "#B45309",
                                border: "1px solid #FDE68A"
                              }}
                              title={`已下放维护权：${n.delegated_write_scopes.join(", ")}`}
                            >
                              下放维护 {n.delegated_write_scopes.length} 项
                            </span>
                          )}
                      </div>
                    </td>
                    <td style={{ padding: "10px 12px", color: "#64748B", fontSize: 11.5 }}>{fmtTime(n.last_heartbeat_at)}</td>
                    <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        {n.management_mode === "delegated" && n.status === "active" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ background: "#EEF2FF", borderColor: "#C7D2FE", color: "#4338CA", fontWeight: 700 }}
                            onClick={() => openDelegated(n.node_code, "sync")}
                          >
                            进入代管
                          </button>
                        )}
                        {n.service_host && (
                          <button type="button" className="btn btn-sm" onClick={() => void handleProbeNode(n.node_code)}>
                            探测
                          </button>
                        )}
                        {n.service_host && n.status === "active" && (
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => void handleTriggerNodeSync(n.node_code)}
                          >
                            唤醒同步
                          </button>
                        )}
                        <button type="button" className="btn btn-sm" onClick={() => setDeployNode(n)}>
                          部署 / 启停
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setEditNode({ ...n })}>
                          配置策略
                        </button>
                        {n.status !== "revoked" && (
                          <>
                            <button type="button" className="btn btn-sm" onClick={() => void handleRotateToken(n.node_code)}>
                              轮换令牌
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#B91C1C" }}
                              onClick={() => void handleRevokeNode(n.node_code)}
                            >
                              吊销
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ color: "#B91C1C" }}
                          onClick={() => void handleDeleteNode(n)}
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredNodes.length === 0 && (
                <tr>
                  <td colSpan={12} style={{ padding: 36, textAlign: "center", color: "#94A3B8" }}>
                    暂无匹配的成员医院，请调整筛选条件或点击右上角「注册成员医院」
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <VendorTemplateBatchPanel
          nodes={nodes}
          selectedNodeCodes={Array.from(selectedBatchNodes)}
          onClearSelection={() => setSelectedBatchNodes(new Set())}
          onRefreshNodes={loadNodes}
          notify={notify}
        />

        <SoftwareReleasePanel
          nodes={nodes}
          onRefreshNodes={loadNodes}
          notify={notify}
        />

        {createOpen && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 90 }}>
            <div className="card" style={{ width: 520, maxWidth: "94vw", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>注册成员医院节点</div>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                节点编码（英文字母/数字/下划线）
                <input
                  className="input"
                  value={newNode.node_code}
                  placeholder="如 HOSP_EAST_01"
                  onChange={(e) => setNewNode({ ...newNode, node_code: e.target.value })}
                />
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                医院名称
                <input
                  className="input"
                  value={newNode.node_name}
                  placeholder="如 东院区人民医院"
                  onChange={(e) => setNewNode({ ...newNode, node_name: e.target.value })}
                />
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                医院级别
                <select
                  className="input"
                  value={newNode.org_level}
                  onChange={(e) => setNewNode({ ...newNode, org_level: e.target.value })}
                >
                  {Object.entries(ORG_LEVEL_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ color: "#334155", fontWeight: 600 }}>接入与治理模式</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {([
                    {
                      val: "self_managed" as FedManagementMode,
                      title: "自管模式（默认）",
                      desc: "分院自行维护配置，总院仅下发规则与接收脱敏遥测"
                    },
                    {
                      val: "delegated" as FedManagementMode,
                      title: "代管模式",
                      desc: "必填 IP:端口；配置锁定由总院远程代理，仅保留本地审方与账号自治"
                    }
                  ]).map((opt) => {
                    const active = newNode.management_mode === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setNewNode({ ...newNode, management_mode: opt.val })}
                        style={{
                          textAlign: "left",
                          padding: "8px 10px",
                          borderRadius: 8,
                          cursor: "pointer",
                          border: `1.5px solid ${active ? "#4338CA" : "#E2E8F0"}`,
                          background: active ? "#EEF2FF" : "#FFFFFF"
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: active ? "#3730A3" : "#0F172A" }}>{opt.title}</div>
                        <div style={{ fontSize: 11, color: "#64748B", marginTop: 2, lineHeight: 1.4 }}>{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ color: "#334155", fontWeight: 600 }}>
                  成员医院服务地址（可选，填写后支持在线探测与秒级唤醒同步）
                </span>
                <div style={{ display: "grid", gridTemplateColumns: "96px minmax(0, 1fr) 104px", gap: 6 }}>
                  <select
                    className="input"
                    aria-label="服务协议"
                    style={{ minWidth: 0 }}
                    value={newNode.service_scheme}
                    onChange={(e) =>
                      setNewNode({ ...newNode, service_scheme: e.target.value as "http" | "https" })
                    }
                  >
                    <option value="http">http</option>
                    <option value="https">https</option>
                  </select>
                  <input
                    className="input"
                    type="text"
                    aria-label="成员医院 IP 或主机名"
                    style={{ minWidth: 0 }}
                    placeholder="IP 或域名，如 10.12.3.45（支持直接粘贴完整 URL）"
                    value={newNode.service_host}
                    onChange={(e) => {
                      const next = parseEndpointInput(
                        e.target.value,
                        newNode.service_scheme,
                        newNode.service_port
                      );
                      setNewNode({
                        ...newNode,
                        service_scheme: next.scheme,
                        service_host: next.host,
                        service_port: next.port
                      });
                    }}
                  />
                  <input
                    className="input"
                    type="text"
                    inputMode="numeric"
                    aria-label="服务端口"
                    style={{ minWidth: 0 }}
                    placeholder="端口 8000"
                    value={newNode.service_port}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D+/g, "").slice(0, 5);
                      setNewNode({ ...newNode, service_port: digits });
                    }}
                  />
                </div>
              </div>
              <label style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  checked={newNode.telemetry_enabled}
                  onChange={(e) => setNewNode({ ...newNode, telemetry_enabled: e.target.checked })}
                />
                允许上报零隐私脱敏聚合遥测
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-sm" onClick={() => setCreateOpen(false)}>取消</button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleCreateNode()}>创建并生成入网令牌</button>
              </div>
            </div>
          </div>
        )}

        {editNode && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 90, padding: 16 }}>
            <div className="card" style={{ width: 580, maxWidth: "95vw", maxHeight: "88vh", overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>配置节点策略 · {editNode.node_code}</div>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                医院名称
                <input
                  className="input"
                  value={editNode.node_name}
                  onChange={(e) => setEditNode({ ...editNode, node_name: e.target.value })}
                />
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                医院级别
                <select
                  className="input"
                  value={editNode.org_level}
                  onChange={(e) => setEditNode({ ...editNode, org_level: e.target.value })}
                >
                  {Object.entries(ORG_LEVEL_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
              <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                <span style={{ color: "#334155", fontWeight: 600 }}>接入与治理模式（切代管将强校验能力与探活）</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  {([
                    { val: "self_managed" as FedManagementMode, title: "自管模式", desc: "分院自行维护配置" },
                    { val: "delegated" as FedManagementMode, title: "代管模式", desc: "需 IP:端口 + delegated_proxy_v1" }
                  ]).map((opt) => {
                    const curMode = editNode.management_mode || "self_managed";
                    const active = curMode === opt.val;
                    return (
                      <button
                        key={opt.val}
                        type="button"
                        onClick={() => setEditNode({ ...editNode, management_mode: opt.val })}
                        style={{
                          textAlign: "left",
                          padding: "8px 10px",
                          borderRadius: 8,
                          cursor: "pointer",
                          border: `1.5px solid ${active ? "#4338CA" : "#E2E8F0"}`,
                          background: active ? "#EEF2FF" : "#FFFFFF"
                        }}
                      >
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: active ? "#3730A3" : "#0F172A" }}>{opt.title}</div>
                        <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ color: "#334155", fontWeight: 600 }}>
                  成员医院服务地址（清空 IP 即切回仅出站/离线模式）
                </span>
                <div style={{ display: "grid", gridTemplateColumns: "96px minmax(0, 1fr) 104px", gap: 6 }}>
                  <select
                    className="input"
                    aria-label="服务协议"
                    style={{ minWidth: 0 }}
                    value={editNode.service_scheme || "http"}
                    onChange={(e) =>
                      setEditNode({ ...editNode, service_scheme: e.target.value as "http" | "https" })
                    }
                  >
                    <option value="http">http</option>
                    <option value="https">https</option>
                  </select>
                  <input
                    className="input"
                    type="text"
                    aria-label="成员医院 IP 或主机名"
                    style={{ minWidth: 0 }}
                    placeholder="IP 或域名，如 10.12.3.45（支持直接粘贴完整 URL）"
                    value={editNode.service_host || ""}
                    onChange={(e) => {
                      const next = parseEndpointInput(
                        e.target.value,
                        (editNode.service_scheme === "https" ? "https" : "http"),
                        editNode.service_port != null ? String(editNode.service_port) : ""
                      );
                      setEditNode({
                        ...editNode,
                        service_scheme: next.scheme,
                        service_host: next.host,
                        service_port: next.port ? Number(next.port) : null
                      });
                    }}
                  />
                  <input
                    className="input"
                    type="text"
                    inputMode="numeric"
                    aria-label="服务端口"
                    style={{ minWidth: 0 }}
                    placeholder="端口 8000"
                    value={editNode.service_port ?? ""}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D+/g, "").slice(0, 5);
                      setEditNode({
                        ...editNode,
                        service_port: digits ? Number(digits) : null
                      });
                    }}
                  />
                </div>
              </div>
              <div style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", borderRadius: 10, border: "1px solid #E2E8F0", background: "#F8FAFC" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ color: "#0F172A", fontWeight: 700, fontSize: 12.5 }}>
                    分院可见模块管理（保存后自动唤醒同步）
                  </span>
                  <div style={{ display: "inline-flex", gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={
                        !Array.isArray(editNode.visible_modules)
                          ? { background: "#EEF2FF", borderColor: "#A5B4FC", color: "#3730A3", fontWeight: 700, padding: "2px 8px", fontSize: 11.5 }
                          : { padding: "2px 8px", fontSize: 11.5 }
                      }
                      onClick={() =>
                        setEditNode({ ...editNode, visible_modules: null, delegated_write_scopes: [] })
                      }
                    >
                      跟随模式默认
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={
                        Array.isArray(editNode.visible_modules)
                          ? { background: "#EEF2FF", borderColor: "#A5B4FC", color: "#3730A3", fontWeight: 700, padding: "2px 8px", fontSize: 11.5 }
                          : { padding: "2px 8px", fontSize: 11.5 }
                      }
                      onClick={() => {
                        const seed =
                          Array.isArray(editNode.visible_modules)
                            ? editNode.visible_modules
                            : (editNode.management_mode || "self_managed") === "delegated"
                            ? [...DEFAULT_DELEGATED_MODULE_IDS]
                            : SPOKE_MODULE_OPTIONS.map((m) => m.id);
                        setEditNode({ ...editNode, visible_modules: seed });
                      }}
                    >
                      自定义可见模块
                    </button>
                  </div>
                </div>
                {!Array.isArray(editNode.visible_modules) ? (
                  <div style={{ fontSize: 11.5, color: "#64748B", lineHeight: 1.5 }}>
                    {(editNode.management_mode || "self_managed") === "delegated"
                      ? "当前为托管模式默认策略，分院仅展示 4 项：临床合规智审、风控态势与飞检、合规规则引擎（只读）、权限与组织中心。"
                      : "当前为自管模式默认策略，分院展示其本院已开通的全部功能模块。"}
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11.5 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "1px 7px", fontSize: 11 }}
                        onClick={() =>
                          setEditNode({
                            ...editNode,
                            visible_modules: [...DEFAULT_DELEGATED_MODULE_IDS],
                            delegated_write_scopes: []
                          })
                        }
                      >
                        托管默认 4 项
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "1px 7px", fontSize: 11 }}
                        onClick={() =>
                          setEditNode({
                            ...editNode,
                            visible_modules: SPOKE_MODULE_OPTIONS.map((m) => m.id),
                            delegated_write_scopes: [...ALL_DELEGATABLE_WRITE_SCOPES]
                          })
                        }
                      >
                        全选
                      </button>
                      <span style={{ color: "#64748B" }}>
                        已勾选 {editNode.visible_modules.length} / {SPOKE_MODULE_OPTIONS.length} 项
                        {(editNode.management_mode || "self_managed") === "delegated" &&
                        (editNode.delegated_write_scopes?.length || 0) > 0
                          ? ` · 下放维护 ${editNode.delegated_write_scopes?.length} 项`
                          : ""}
                      </span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px 10px" }}>
                      {SPOKE_MODULE_OPTIONS.map((mod) => {
                        const list = editNode.visible_modules || [];
                        const scopes = editNode.delegated_write_scopes || [];
                        const checked = list.includes(mod.id);
                        const hasWrite = scopes.includes(mod.id);
                        const isDelegatedMode = (editNode.management_mode || "self_managed") === "delegated";
                        const isL3 = L3_INFRA_MODULE_IDS.has(mod.id);
                        const canWriteToggle = isDelegatedMode && DELEGATABLE_WRITE_SCOPE_IDS.has(mod.id);
                        return (
                          <div
                            key={mod.id}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              gap: 3,
                              padding: "5px 8px",
                              borderRadius: 7,
                              background: checked ? (hasWrite && isL3 ? "#FFFBEB" : "#FFFFFF") : "transparent",
                              border: `1px solid ${checked ? (hasWrite && isL3 ? "#FCD34D" : "#C7D2FE") : "#E2E8F0"}`,
                              fontSize: 12
                            }}
                          >
                            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const nextVis = checked
                                    ? list.filter((x) => x !== mod.id)
                                    : [...list, mod.id];
                                  let nextScopes = scopes.filter((x) => nextVis.includes(x));
                                  if (!checked && isL3 && isDelegatedMode) {
                                    nextScopes = Array.from(new Set([...nextScopes, mod.id]));
                                  }
                                  setEditNode({
                                    ...editNode,
                                    visible_modules: nextVis,
                                    delegated_write_scopes: nextScopes
                                  });
                                }}
                              />
                              <span style={{ color: "#0F172A", fontWeight: checked ? 600 : 400 }}>
                                {mod.label}
                              </span>
                              {isDelegatedMode && (
                                <span
                                  style={{
                                    fontSize: 10,
                                    color: hasWrite && canWriteToggle ? "#B45309" : mod.readonlyInDelegated ? "#64748B" : "#047857",
                                    marginLeft: "auto"
                                  }}
                                >
                                  {mod.id === "rules"
                                    ? "只读"
                                    : mod.id === "wiki"
                                    ? hasWrite
                                      ? "可编辑"
                                      : "只读"
                                    : mod.id === "insur"
                                    ? hasWrite
                                      ? "含配置"
                                      : "业务可写"
                                    : isL3
                                    ? hasWrite
                                      ? "已下放"
                                      : "只读"
                                    : "可读写"}
                                </span>
                              )}
                            </label>
                            {checked && canWriteToggle && (
                              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 10.5, color: "#64748B", paddingLeft: 18, cursor: "pointer" }}>
                                <input
                                  type="checkbox"
                                  checked={hasWrite}
                                  onChange={() => {
                                    const nextScopes = hasWrite
                                      ? scopes.filter((x) => x !== mod.id)
                                      : [...scopes, mod.id];
                                    setEditNode({ ...editNode, delegated_write_scopes: nextScopes });
                                  }}
                                />
                                <span>{mod.id === "insur" ? "下放预算/白名单维护" : "下放维护权"}</span>
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <label style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 8 }}>
                <input
                  type="checkbox"
                  checked={editNode.telemetry_enabled}
                  onChange={(e) => setEditNode({ ...editNode, telemetry_enabled: e.target.checked })}
                />
                总院允许接收该节点脱敏遥测
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button type="button" className="btn btn-sm" onClick={() => setEditNode(null)}>取消</button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSaveEditNode()}>保存配置</button>
              </div>
            </div>
          </div>
        )}

        {deployNode && (
          <NodeRemoteDeployModal
            node={deployNode}
            onClose={() => setDeployNode(null)}
            onUpdated={loadNodes}
            notify={notify}
          />
        )}
      </div>
    );
  }

  if (activeTab === "releases") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>发布医共体标准基线包</div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                将规则、绑定、分组与可选 Wiki/目录打包为 Ed25519 签名加密包（天然支持跨版本幂等直达升级）
              </div>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn btn-sm" onClick={() => void handleRunFoundationAudit()}>
                <ShieldCheck size={13} /> 发版基础信息预检
              </button>
              <button type="button" className="btn btn-sm" onClick={() => setAckModalOpen(true)}>
                <Upload size={13} /> 导入离线回执
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void loadReleases()} disabled={loading}>
                <RefreshCw size={13} /> 刷新
              </button>
            </div>
          </div>

          {foundationAudit && (
            <div
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: foundationAudit.portable_ok ? "#F8FAFC" : "#FFFBEB",
                border: `1px solid ${foundationAudit.portable_ok ? "#E2E8F0" : "#FCD34D"}`,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                fontSize: 12
              }}
            >
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                <span className={`pill ${foundationAudit.portable_ok ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                  {foundationAudit.portable_ok ? "基础信息可移植" : "存在裸 SQL 风险"}
                </span>
                <span>契约数据集 <strong>{foundationAudit.summary.portable_contract_datasets}</strong></span>
                <span>内置数据集 <strong>{foundationAudit.summary.portable_local_vigil_datasets}</strong></span>
                <span>指标 <strong>{foundationAudit.summary.indicators}</strong></span>
                <span>规则术语 <strong>{foundationAudit.summary.rule_terms}</strong></span>
                <span>专项分组 <strong>{foundationAudit.summary.item_groups}</strong></span>
                <span>扩展规格 <strong>{foundationAudit.summary.esb_custom_field_specs}</strong></span>
                <span>可移植字典 <strong>{foundationAudit.summary.local_dicts}</strong></span>
              </div>
              {foundationAudit.required_contracts.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <span style={{ color: "#64748B" }}>所需 HIS 契约：</span>
                  {foundationAudit.required_contracts.map((cc) => (
                    <span key={cc} className="pill pill-blue" style={{ fontSize: 10.5, fontFamily: "ui-monospace, monospace" }}>
                      {cc}
                    </span>
                  ))}
                </div>
              )}
              {foundationAudit.non_portable_raw_sql_datasets.some((d) => d.blocking) && (
                <div style={{ color: "#92400E", lineHeight: 1.55 }}>
                  <strong>预警（以下裸 SQL 数据集在跨院下发时会被跳过，建议改为契约数据集）：</strong>
                  {foundationAudit.non_portable_raw_sql_datasets
                    .filter((d) => d.blocking)
                    .map((d) => (
                      <div key={d.dataset_code} style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}>
                        · {d.dataset_code} ({d.dataset_name}) → 影响规则：{d.referenced_by_rules.join(", ")}
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
            <input
              className="input"
              placeholder="版本号，如 v2026.12.1"
              value={pubForm.release_tag}
              onChange={(e) => setPubForm({ ...pubForm, release_tag: e.target.value })}
            />
            <select
              className="input"
              value={pubForm.channel}
              onChange={(e) => setPubForm({ ...pubForm, channel: e.target.value as FedChannel })}
            >
              <option value="stable">稳定通道 (stable)</option>
              <option value="canary">灰度通道 (canary)</option>
            </select>
            <select
              className="input"
              value={pubForm.exchange_preset}
              onChange={(e) => setPubForm({ ...pubForm, exchange_preset: e.target.value })}
            >
              <option value="standard_delivery">标准交付包 (standard_delivery)</option>
              <option value="rule_only">仅规则主体 (rule_only)</option>
              <option value="full_portable_pack">完整可移植包含Wiki/目录 (full_portable_pack)</option>
            </select>
            <select
              className="input"
              value={pubForm.install_policy_override}
              onChange={(e) => setPubForm({ ...pubForm, install_policy_override: e.target.value })}
            >
              <option value="">遵循节点默认安装策略</option>
              {Object.entries(INSTALL_POLICY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>强制覆盖：{v}</option>
              ))}
            </select>
            <input
              className="input"
              placeholder="最低引擎版本 1.0.0"
              value={pubForm.min_app_version}
              onChange={(e) => setPubForm({ ...pubForm, min_app_version: e.target.value })}
            />
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <input
              className="input"
              style={{ flex: 1 }}
              placeholder="发版说明（将展示在分院审批列表）"
              value={pubForm.release_notes}
              onChange={(e) => setPubForm({ ...pubForm, release_notes: e.target.value })}
            />
            <button type="button" className="btn btn-primary" onClick={() => void handlePublishRelease()}>
              <Send size={13} /> 签名发布基线
            </button>
          </div>
        </div>

        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
            已发布基线版本 ({releases.length})
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "10px 12px" }}>版本号</th>
                <th style={{ padding: "10px 12px" }}>通道 / 状态</th>
                <th style={{ padding: "10px 12px" }}>策略覆盖</th>
                <th style={{ padding: "10px 12px" }}>最低版本</th>
                <th style={{ padding: "10px 12px" }}>包大小 / 摘要</th>
                <th style={{ padding: "10px 12px" }}>发布时间</th>
                <th style={{ padding: "10px 12px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {releases.map((r) => (
                <tr key={r.release_tag} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "10px 12px" }}>
                    <div style={{ fontWeight: 800, fontFamily: "ui-monospace, monospace" }}>{r.release_tag}</div>
                    {r.release_notes && <div style={{ fontSize: 11, color: "#64748B" }}>{r.release_notes}</div>}
                  </td>
                  <td style={{ padding: "10px 12px", display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className={`pill ${r.channel === "canary" ? "pill-amber" : "pill-blue"}`} style={{ fontSize: 10.5 }}>
                      {r.channel}
                    </span>
                    <span
                      className="pill"
                      style={{
                        fontSize: 10.5,
                        background: r.status === "revoked" ? "#FEF2F2" : "#ECFDF5",
                        color: r.status === "revoked" ? "#B91C1C" : "#047857"
                      }}
                    >
                      {r.status === "revoked" ? "已撤回" : "已发布"}
                    </span>
                  </td>
                  <td style={{ padding: "10px 12px" }}>
                    {r.install_policy_override ? INSTALL_POLICY_LABELS[r.install_policy_override] || r.install_policy_override : "跟随节点"}
                  </td>
                  <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace" }}>{r.min_app_version}</td>
                  <td style={{ padding: "10px 12px", fontSize: 11.5, color: "#64748B" }}>
                    <div>{fmtBytes(r.package_size_bytes)}</div>
                    <div style={{ fontFamily: "ui-monospace, monospace" }}>{(r.package_sha256 || "").slice(0, 12)}…</div>
                  </td>
                  <td style={{ padding: "10px 12px", fontSize: 11.5, color: "#64748B" }}>{fmtTime(r.published_at)}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => void handleWakeNodesForRelease(r.release_tag)}
                      >
                        唤醒分院
                      </button>
                      {r.status === "published" && r.channel === "canary" && (
                        <button type="button" className="btn btn-sm btn-primary" onClick={() => void handlePromoteRelease(r.release_tag)}>
                          灰度转正
                        </button>
                      )}
                      {r.status === "published" && (
                        <>
                          <button type="button" className="btn btn-sm" onClick={() => void handleDownloadOffline(r.release_tag)}>
                            <Download size={12} /> 离线包
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ color: "#B91C1C" }}
                            onClick={() => void handleRevokeRelease(r.release_tag)}
                          >
                            紧急撤回
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {releases.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: 32, textAlign: "center", color: "#94A3B8" }}>暂无发版记录</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
            近期同步与回执日志 ({syncLogs.length})
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 12px" }}>节点</th>
                <th style={{ padding: "8px 12px" }}>版本</th>
                <th style={{ padding: "8px 12px" }}>方式 / 状态</th>
                <th style={{ padding: "8px 12px" }}>激活 / 影子 / 草稿 / 跳过</th>
                <th style={{ padding: "8px 12px" }}>时间</th>
                <th style={{ padding: "8px 12px" }}>说明</th>
              </tr>
            </thead>
            <tbody>
              {syncLogs.map((l) => (
                <tr key={l.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "8px 12px", fontFamily: "ui-monospace, monospace" }}>{l.node_code}</td>
                  <td style={{ padding: "8px 12px", fontFamily: "ui-monospace, monospace" }}>{l.release_tag}</td>
                  <td style={{ padding: "8px 12px" }}>
                    <span className={`pill ${l.status === "failed" ? "pill-red" : l.status === "rolled_back" ? "pill-amber" : "pill-green"}`} style={{ fontSize: 10.5 }}>
                      {l.delivery_mode} · {l.status}
                    </span>
                  </td>
                  <td style={{ padding: "8px 12px" }} className="tabular">
                    {l.activated_count} / {l.shadow_count} / {l.draft_count} / {l.skipped_count}
                  </td>
                  <td style={{ padding: "8px 12px", color: "#64748B" }}>{fmtTime(l.reported_at)}</td>
                  <td style={{ padding: "8px 12px", color: "#64748B" }}>{l.error_message || "—"}</td>
                </tr>
              ))}
              {syncLogs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无同步日志</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {offlineMeta && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 90 }}>
            <div className="card" style={{ width: 560, padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>离线摆渡验签与解密参数 · {offlineMeta.release_tag}</div>
              <div style={{ fontSize: 12, color: "#64748B" }}>
                已触发下载 `{offlineMeta.release_tag}.vpkg.enc`，请在隔离网分院导入时粘贴以下参数：
              </div>
              <textarea
                className="input"
                readOnly
                rows={7}
                style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}
                value={JSON.stringify(offlineMeta, null, 2)}
              />
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => void copyText(JSON.stringify(offlineMeta, null, 2), "离线参数 JSON")}>
                  <Copy size={13} /> 复制全部参数
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => setOfflineMeta(null)}>完成</button>
              </div>
            </div>
          </div>
        )}

        {ackModalOpen && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 90 }}>
            <div className="card" style={{ width: 520, padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>导入分院离线签名回执 (.ack.json)</div>
              <textarea
                className="input"
                rows={8}
                placeholder='{"node_code":"...","release_tag":"...","status":"installed","signature":"..."}'
                style={{ fontFamily: "ui-monospace, monospace", fontSize: 12 }}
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
  }

  // Dashboard tab (Zero-PII Macro Telemetry)
  const comp = dashboard?.compliance;
  const auditTotals = dashboard?.audit_totals;
  const drgTotals = dashboard?.drg_totals;
  const gaps = dashboard?.readiness_gap_totals;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="card" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>医共体脱敏监管大屏</div>
          <span className="pill" style={{ background: "#0F172A", color: "#FFFFFF", fontSize: 11 }}>
            <Lock size={11} /> 零患者隐私 · 仅聚合脱敏指标
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <select
            className="input"
            value={periodType}
            onChange={(e) => {
              setPeriodType(e.target.value as FedPeriodType);
              setPeriodKey("");
            }}
          >
            <option value="daily">按日汇总</option>
            <option value="weekly">按周汇总</option>
            <option value="monthly">按月汇总</option>
          </select>
          <select className="input" value={periodKey} onChange={(e) => setPeriodKey(e.target.value)}>
            <option value="">各节点最新周期</option>
            {(dashboard?.available_periods || []).map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
          <button type="button" className="btn btn-sm" onClick={() => void loadDashboard()} disabled={loading}>
            <RefreshCw size={13} /> 刷新
          </button>
        </div>
      </div>

      {(comp?.tampered_nodes || 0) > 0 && (
        <div
          className="card"
          style={{
            padding: 12,
            background: "#FEF2F2",
            border: "1px solid #FCA5A5",
            color: "#991B1B",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 13,
            fontWeight: 700
          }}
        >
          <AlertTriangle size={16} />
          检测到 {comp?.tampered_nodes} 家成员医院触发总院红线完整性告警，请立即在「成员节点台账」中核查！
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>活跃 / 注册成员医院</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {comp?.active_nodes ?? 0} / {comp?.total_nodes ?? 0}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
            本期已上报遥测：{dashboard?.reporting_node_count ?? 0} 家
          </div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>累计审方次数（拦截 / 提醒）</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {auditTotals?.total_runs ?? 0}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
            拦截 {auditTotals?.block_count ?? 0} · 提醒 {auditTotals?.warn_count ?? 0}
          </div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>违规 / 拟扣款金额（元）</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, color: "#B91C1C", marginTop: 4 }}>
            ¥{auditTotals?.violation_amount_yuan ?? "0.00"}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
            拟扣款：¥{auditTotals?.deduct_amount_yuan ?? "0.00"}
          </div>
        </div>
        <div className="card" style={{ padding: 14 }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>DRG 评价 / 超支例数</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
            {drgTotals?.evaluated_count ?? 0} / {drgTotals?.overrun_count ?? 0}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
            盈亏汇总：¥{drgTotals?.total_profit_loss_yuan ?? "0.00"}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 12 }}>
        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
            规则命中与申诉推翻 TopN
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 12px" }}>规则编码</th>
                <th style={{ padding: "8px 12px" }}>命中</th>
                <th style={{ padding: "8px 12px" }}>拦截/提醒</th>
                <th style={{ padding: "8px 12px" }}>申诉推翻</th>
                <th style={{ padding: "8px 12px" }}>推翻率</th>
              </tr>
            </thead>
            <tbody>
              {(dashboard?.top_rules || []).map((r) => {
                const highRate = Number(r.overturn_rate_pct) >= 30;
                return (
                  <tr key={r.rule_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "8px 12px", fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>{r.rule_code}</td>
                    <td style={{ padding: "8px 12px" }} className="tabular">{r.hit_count}</td>
                    <td style={{ padding: "8px 12px" }} className="tabular">{r.block_count} / {r.warn_count}</td>
                    <td style={{ padding: "8px 12px" }} className="tabular">{r.appeal_overturn_count}</td>
                    <td style={{ padding: "8px 12px" }}>
                      <span className={`pill ${highRate ? "pill-amber" : "pill-gray"}`} style={{ fontSize: 10.5 }}>
                        {r.overturn_rate_pct}%
                      </span>
                    </td>
                  </tr>
                );
              })}
              {(dashboard?.top_rules || []).length === 0 && (
                <tr>
                  <td colSpan={5} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无规则命中遥测数据</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 13.5 }}>分院就绪缺口汇总</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
            <div style={{ padding: 10, borderRadius: 8, background: "#F8FAFC" }}>
              <div style={{ fontSize: 11, color: "#64748B" }}>待补数据</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 800 }}>{gaps?.data_pending_count ?? 0}</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: "#F8FAFC" }}>
              <div style={{ fontSize: 11, color: "#64748B" }}>未对码项</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 800 }}>{gaps?.unmapped_code_count ?? 0}</div>
            </div>
            <div style={{ padding: 10, borderRadius: 8, background: "#F8FAFC" }}>
              <div style={{ fontSize: 11, color: "#64748B" }}>影子规则</div>
              <div className="tabular" style={{ fontSize: 18, fontWeight: 800 }}>{gaps?.shadow_rule_count ?? 0}</div>
            </div>
          </div>

          <div style={{ fontWeight: 700, fontSize: 13.5, marginTop: 4 }}>高推翻率规则预警</div>
          {(dashboard?.high_overturn_rules || []).length === 0 ? (
            <div style={{ fontSize: 12, color: "#94A3B8" }}>当前周期暂无被申诉推翻的规则</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {(dashboard?.high_overturn_rules || []).map((r) => (
                <div
                  key={r.rule_code}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "6px 10px",
                    borderRadius: 8,
                    background: "#FFFBEB",
                    fontSize: 12
                  }}
                >
                  <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{r.rule_code}</span>
                  <span style={{ color: "#B45309", fontWeight: 700 }}>{r.overturn_rate_pct}% ({r.appeal_overturn_count}/{r.hit_count})</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card" style={{ overflowX: "auto" }}>
        <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
          各成员医院脱敏指标明细
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
              <th style={{ padding: "8px 12px" }}>医院</th>
              <th style={{ padding: "8px 12px" }}>周期 / 基线</th>
              <th style={{ padding: "8px 12px" }}>审方 / 拦截</th>
              <th style={{ padding: "8px 12px" }}>违规金额(元)</th>
              <th style={{ padding: "8px 12px" }}>DRG 评价/超支</th>
              <th style={{ padding: "8px 12px" }}>红线状态</th>
              <th style={{ padding: "8px 12px" }}>上报时间</th>
            </tr>
          </thead>
          <tbody>
            {(dashboard?.node_rollups || []).map((nr) => (
              <tr key={nr.node_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                <td style={{ padding: "8px 12px" }}>
                  <div style={{ fontWeight: 700 }}>{nr.node_name}</div>
                  <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{nr.node_code}</div>
                </td>
                <td style={{ padding: "8px 12px", fontFamily: "ui-monospace, monospace" }}>
                  {nr.period_key} · {nr.active_release_tag || "—"}
                </td>
                <td style={{ padding: "8px 12px" }} className="tabular">
                  {nr.audit_summary?.total_runs ?? 0} / {nr.audit_summary?.block_count ?? 0}
                </td>
                <td style={{ padding: "8px 12px" }} className="tabular">
                  ¥{nr.audit_summary?.violation_amount_yuan ?? "0.00"}
                </td>
                <td style={{ padding: "8px 12px" }} className="tabular">
                  {nr.drg_summary?.evaluated_count ?? 0} / {nr.drg_summary?.overrun_count ?? 0}
                </td>
                <td style={{ padding: "8px 12px" }}>
                  <span className={`pill ${nr.hard_lock_ok ? "pill-green" : "pill-red"}`} style={{ fontSize: 10.5 }}>
                    {nr.hard_lock_ok ? "合规" : "异常"}
                  </span>
                </td>
                <td style={{ padding: "8px 12px", color: "#64748B" }}>{fmtTime(nr.received_at)}</td>
              </tr>
            ))}
            {(dashboard?.node_rollups || []).length === 0 && (
              <tr>
                <td colSpan={7} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>
                  当前周期暂无分院上报脱敏统计
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {activeTab === "monitor" && (
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #E2E8F0", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>
              总院远程代管与下发审计流水（{auditLogs.length}）
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <select
                className="input"
                style={{ width: 180, height: 30, fontSize: 12 }}
                value={auditNodeFilter}
                onChange={(e) => setAuditNodeFilter(e.target.value)}
              >
                <option value="">全部成员医院</option>
                {nodes.map((n) => (
                  <option key={n.node_code} value={n.node_code}>{n.node_name}</option>
                ))}
              </select>
              <button type="button" className="btn btn-sm" onClick={() => void loadAuditLogs()}>
                <RefreshCw size={12} /> 刷新审计
              </button>
            </div>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                  <th style={{ padding: "8px 14px" }}>事件</th>
                  <th style={{ padding: "8px 10px" }}>操作人</th>
                  <th style={{ padding: "8px 10px" }}>详情 / 风险标识</th>
                  <th style={{ padding: "8px 14px" }}>时间</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((lg) => {
                  const isHigh = Boolean(lg.event_detail?.high_risk);
                  return (
                    <tr key={lg.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "8px 14px", fontFamily: "ui-monospace, monospace" }}>{lg.event_type}</td>
                      <td style={{ padding: "8px 10px" }}>{lg.actor_name || lg.actor_id || "system"}</td>
                      <td style={{ padding: "8px 10px", color: "#475569" }}>
                        {isHigh && (
                          <span className="pill" style={{ background: "#FEF2F2", color: "#B91C1C", fontSize: 10.5, marginRight: 6 }}>
                            高危操作
                          </span>
                        )}
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}>
                          {JSON.stringify(lg.event_detail)}
                        </span>
                      </td>
                      <td style={{ padding: "8px 14px", color: "#64748B", whiteSpace: "nowrap" }}>{fmtTime(lg.created_at)}</td>
                    </tr>
                  );
                })}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>
                      暂无代管或下发审计流水
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

const SpokeConsole: React.FC<{
  subTab: string;
  notify: (msg: string, isErr?: boolean) => void;
  onNavigate?: (target: NavTarget) => void;
}> = ({ subTab, notify, onNavigate }) => {
  const activeTab =
    subTab === "overrides" ? "overrides" : subTab === "foundations" ? "foundations" : "sync";
  const [cfg, setCfg] = useState<SpokeConfigView | null>(null);
  const [overrides, setOverrides] = useState<SpokeOverrideItem[]>([]);
  const [hlAudit, setHlAudit] = useState<SpokeHardLockAudit | null>(null);
  const [readiness, setReadiness] = useState<SpokeFoundationReadiness | null>(null);
  const [loading, setLoading] = useState(false);

  // Enroll form
  const [enrollForm, setEnrollForm] = useState({ hub_url: "", node_code: "", enrollment_token: "" });
  // Config edit
  const [hubUrlEdit, setHubUrlEdit] = useState("");
  const [telemetryOptIn, setTelemetryOptIn] = useState(true);
  // Telemetry preview
  const [previewData, setPreviewData] = useState<TelemetryRollupPayload | null>(null);

  // Offline import form
  const [offFile, setOffFile] = useState<File | null>(null);
  const [offForm, setOffForm] = useState({
    release_tag: "",
    expected_sha256: "",
    release_signature: "",
    decryption_key: "",
    hard_lock_manifest_hash: "",
    install_policy: "auto_ready_activate"
  });

  // Override edit modal
  const [editOv, setEditOv] = useState<SpokeOverrideItem | null>(null);
  const [ovDeptsText, setOvDeptsText] = useState("");

  const loadSyncState = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SpokeConfigView>("/api/v1/federation/spoke/config");
      setCfg(res);
      setHubUrlEdit(res.hub_url || "");
      setTelemetryOptIn(res.telemetry_opt_in !== false);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载分院同步配置失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadOverridesAndAudit = useCallback(async () => {
    setLoading(true);
    try {
      const [ovRes, hlRes] = await Promise.all([
        apiFetch<{ items: SpokeOverrideItem[] }>("/api/v1/federation/spoke/overrides"),
        apiFetch<SpokeHardLockAudit>("/api/v1/federation/spoke/hard-lock-audit")
      ]);
      setOverrides(ovRes.items || []);
      setHlAudit(hlRes);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载微调与红线审计失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadReadiness = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SpokeFoundationReadiness>("/api/v1/federation/spoke/foundation-readiness");
      setReadiness(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载基础信息适配状态失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const handleRecheckReadiness = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SpokeRecheckResult>("/api/v1/federation/spoke/recheck-readiness", {
        method: "POST"
      });
      setReadiness(res.readiness);
      if (res.activated_count > 0) {
        notify(`复检完成：已激活 ${res.activated_count} 条就绪规则，剩余待适配 ${res.remaining_pending_count} 条`);
      } else {
        notify(`复检完成：暂无新增可激活规则（剩余待适配 ${res.remaining_pending_count} 条）`);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "复检就绪失败", true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "sync") void loadSyncState();
    else if (activeTab === "foundations") void loadReadiness();
    else void loadOverridesAndAudit();
  }, [activeTab, loadSyncState, loadReadiness, loadOverridesAndAudit]);

  const handleEnroll = async () => {
    if (!enrollForm.hub_url.trim() || !enrollForm.node_code.trim() || !enrollForm.enrollment_token.trim()) {
      notify("请完整填写总院地址、节点编码和一次性入网令牌", true);
      return;
    }
    try {
      await apiFetch("/api/v1/federation/spoke/enroll", {
        method: "POST",
        body: JSON.stringify(enrollForm)
      });
      notify("分院已成功入网激活");
      setEnrollForm({ hub_url: "", node_code: "", enrollment_token: "" });
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "入网激活失败", true);
    }
  };

  const handleSaveConfig = async () => {
    try {
      await apiFetch("/api/v1/federation/spoke/config", {
        method: "PUT",
        body: JSON.stringify({ hub_url: hubUrlEdit.trim(), telemetry_opt_in: telemetryOptIn })
      });
      notify("分院同步与遥测偏好已保存");
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存配置失败", true);
    }
  };

  const handleSyncNow = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ synced?: boolean; reason?: string; status?: string; action?: string }>(
        "/api/v1/federation/spoke/sync-now",
        { method: "POST" }
      );
      if (res.action === "auto_rolled_back_by_hub") {
        notify("总院已撤回当前基线，本院已自动回滚至安全版本");
      } else if (res.synced) {
        notify(`同步完成：${res.status || "已处理"}`);
      } else {
        notify(`已是最新或跳过同步：${res.reason || "up_to_date"}`);
      }
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "拉取同步失败", true);
    } finally {
      setLoading(false);
    }
  };

  const handlePreviewTelemetry = async () => {
    try {
      const res = await apiFetch<TelemetryRollupPayload>("/api/v1/federation/spoke/telemetry-preview");
      setPreviewData(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : "生成脱敏预览失败", true);
    }
  };

  const handlePushTelemetry = async () => {
    try {
      const res = await apiFetch<{ pushed?: boolean; reason?: string }>("/api/v1/federation/spoke/push-telemetry", {
        method: "POST",
        body: JSON.stringify({ period_type: "daily" })
      });
      if (res.pushed) {
        notify("脱敏聚合统计已安全上报总院");
      } else {
        notify(`未上报：${res.reason || "telemetry_disabled"}`);
      }
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "上报脱敏统计失败", true);
    }
  };

  const handleApplyStaged = async (tag: string) => {
    try {
      await apiFetch(`/api/v1/federation/spoke/apply/${encodeURIComponent(tag)}`, {
        method: "POST",
        body: JSON.stringify({})
      });
      notify(`版本 [${tag}] 已审批并生效`);
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "审批应用失败", true);
    }
  };

  const handlePromoteShadow = async (tag: string) => {
    try {
      const res = await apiFetch<{ promoted_count?: number }>(
        `/api/v1/federation/spoke/promote-shadow/${encodeURIComponent(tag)}`,
        { method: "POST" }
      );
      notify(`已将 ${res.promoted_count ?? 0} 条影子规则转正生效`);
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "影子转正失败", true);
    }
  };

  const handleRollback = async (tag: string) => {
    if (!window.confirm(`确认将基线版本 [${tag}] 一键回滚至上一状态并暂停自动重装？`)) return;
    try {
      await apiFetch(`/api/v1/federation/spoke/rollback/${encodeURIComponent(tag)}`, {
        method: "POST",
        body: JSON.stringify({ reason: "分院管理员手动回滚", pin_exclude: true })
      });
      notify(`已完成版本 [${tag}] 回滚`);
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "回滚失败", true);
    }
  };

  const handleUnpin = async (tag: string) => {
    try {
      await apiFetch(`/api/v1/federation/spoke/excluded-releases/${encodeURIComponent(tag)}`, {
        method: "DELETE"
      });
      notify(`已解除版本 [${tag}] 的重装屏蔽`);
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "解除屏蔽失败", true);
    }
  };

  const handleDownloadAck = async (tag: string) => {
    try {
      const ack = await apiFetch<Record<string, unknown>>(
        `/api/v1/federation/spoke/offline-ack/${encodeURIComponent(tag)}`
      );
      const blob = new Blob([JSON.stringify(ack, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${tag}.ack.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      notify(`已导出签名回执 ${tag}.ack.json`);
    } catch (e) {
      notify(e instanceof Error ? e.message : "导出离线回执失败", true);
    }
  };

  const handleOfflineImport = async () => {
    if (!offFile) {
      notify("请先选择 .vpkg.enc 离线发版包文件", true);
      return;
    }
    const fd = new FormData();
    fd.append("file", offFile);
    fd.append("release_tag", offForm.release_tag.trim());
    fd.append("expected_sha256", offForm.expected_sha256.trim());
    fd.append("release_signature", offForm.release_signature.trim());
    fd.append("decryption_key", offForm.decryption_key.trim());
    fd.append("hard_lock_manifest_hash", offForm.hard_lock_manifest_hash.trim());
    fd.append("install_policy", offForm.install_policy);
    try {
      const resp = await fetch("/api/v1/federation/spoke/offline-import", {
        method: "POST",
        headers: buildRawHeaders(),
        body: fd
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(String(json.message || `导入失败 (${resp.status})`));
      notify(`离线包导入完成：${String(json.status || "已处理")}`);
      setOffFile(null);
      await loadSyncState();
    } catch (e) {
      notify(e instanceof Error ? e.message : "离线导入失败", true);
    }
  };

  const handleSaveOverride = async () => {
    if (!editOv) return;
    const depts = ovDeptsText
      .split(/[,，\s]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await apiFetch(`/api/v1/federation/spoke/overrides/${editOv.rule_id}`, {
        method: "PUT",
        body: JSON.stringify({
          override_enabled: editOv.override_enabled,
          override_severity: editOv.override_severity || null,
          override_dept_blacklist: depts,
          override_params: editOv.override_params || {},
          reason: editOv.reason || ""
        })
      });
      notify("本院规则微调已保存");
      setEditOv(null);
      await loadOverridesAndAudit();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存微调失败", true);
    }
  };

  const handleDeleteOverride = async (ruleId: number) => {
    if (!window.confirm("确认清除本院微调并恢复总院默认规则设置？")) return;
    try {
      await apiFetch(`/api/v1/federation/spoke/overrides/${ruleId}`, { method: "DELETE" });
      notify("已恢复总院默认设置");
      await loadOverridesAndAudit();
    } catch (e) {
      notify(e instanceof Error ? e.message : "清除微调失败", true);
    }
  };

  if (activeTab === "foundations") {
    const sm = readiness?.summary;
    const statusLabelMap: Record<string, { label: string; cls: string }> = {
      ready_local_vigil: { label: "平台内置·就绪", cls: "pill-green" },
      ready_local_bound: { label: "本地已绑定·升级受保护", cls: "pill-blue" },
      ready_contract_mapped: { label: "契约已就绪", cls: "pill-green" },
      pending_contract_map: { label: "待接入契约", cls: "pill-amber" },
      pending_local_binding: { label: "待本地绑定", cls: "pill-amber" }
    };
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>基础信息适配（数据集 / 契约 / 字典）</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              本院本地绑定的物理数据源、SQL 与指标解析器在总院升级时自动受保护不会被覆盖；补齐缺口后可原地一键复检激活规则
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={() => void loadReadiness()} disabled={loading}>
              <RefreshCw size={13} /> 刷新
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleRecheckReadiness()} disabled={loading}>
              <CheckCircle2 size={13} /> 复检就绪并激活规则
            </button>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>总数据集 / 已就绪</div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
              {sm?.total_datasets ?? 0} / <span style={{ color: "#059669" }}>{sm?.ready_datasets ?? 0}</span>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>待适配：{sm?.pending_datasets ?? 0}</div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>所需 HIS 契约</div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
              {sm?.required_contracts ?? 0}
            </div>
            <div style={{ fontSize: 11.5, color: (sm?.missing_contracts ?? 0) > 0 ? "#B45309" : "#059669", marginTop: 2 }}>
              缺失契约：{sm?.missing_contracts ?? 0}
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>科室属性字典</div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 6, color: sm?.has_local_dept_attr_dict ? "#059669" : "#B45309" }}>
              {sm?.has_local_dept_attr_dict ? "已就绪" : "待配置"}
            </div>
          </div>
          <div className="card" style={{ padding: 14 }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>降级待激活规则</div>
            <div className="tabular" style={{ fontSize: 22, fontWeight: 800, marginTop: 4 }}>
              {sm?.pending_rules_count ?? 0}
            </div>
            <div style={{ fontSize: 11.5, color: "#1D4ED8", marginTop: 2 }}>
              当前可立即激活：{sm?.now_ready_to_activate_count ?? 0} 条
            </div>
          </div>
        </div>

        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div style={{ fontWeight: 800, fontSize: 14 }}>所需 HIS 契约与基础字典清单</div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate?.({ tab: "data_hub", subTab: "contracts" })}
            >
              前往 HIS 契约配置
            </button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {(readiness?.contracts || []).map((c) => (
              <span
                key={c.contract_code}
                className={`pill ${c.configured ? "pill-green" : "pill-amber"}`}
                style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}
                title={c.configured ? "已接入" : `阻塞规则：${c.blocked_rule_codes.join(", ") || "—"}`}
              >
                {c.contract_code} · {c.configured ? "已接入" : `待接入(${c.blocked_rule_codes.length})`}
              </span>
            ))}
            {(readiness?.contracts || []).length === 0 && (
              <span style={{ fontSize: 12, color: "#94A3B8" }}>当前总院托管规则暂无额外 HIS 契约依赖</span>
            )}
          </div>
          {(readiness?.missing_emr_buckets || []).length > 0 && (
            <div style={{ fontSize: 12, color: "#B45309" }}>
              缺失 EMR 分桶能力：{readiness?.missing_emr_buckets.join("、")}
            </div>
          )}
          {(readiness?.missing_dept_attrs || []).length > 0 && (
            <div style={{ fontSize: 12, color: "#B45309" }}>
              缺失科室属性字典项：{readiness?.missing_dept_attrs.join("、")}
            </div>
          )}
        </div>

        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "1px solid #E2E8F0" }}>
            <span style={{ fontWeight: 700 }}>声明式数据集适配状态 ({readiness?.datasets.length ?? 0})</span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate?.({ tab: "data_hub", subTab: "datasets" })}
            >
              前往声明式数据集
            </button>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "10px 12px" }}>数据集编码 / 名称</th>
                <th style={{ padding: "10px 12px" }}>绑定数据源</th>
                <th style={{ padding: "10px 12px" }}>关联契约</th>
                <th style={{ padding: "10px 12px" }}>适配状态</th>
                <th style={{ padding: "10px 12px" }}>关联总院规则数</th>
              </tr>
            </thead>
            <tbody>
              {(readiness?.datasets || []).map((ds) => {
                const smeta = statusLabelMap[ds.binding_status] || { label: ds.binding_status, cls: "pill-gray" };
                return (
                  <tr key={ds.dataset_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "10px 12px" }}>
                      <div style={{ fontWeight: 700 }}>{ds.dataset_name}</div>
                      <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{ds.dataset_code}</div>
                    </td>
                    <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace" }}>{ds.ds_code || "—"}</td>
                    <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace" }}>{ds.contract_code || "—"}</td>
                    <td style={{ padding: "10px 12px" }}>
                      <span className={`pill ${smeta.cls}`} style={{ fontSize: 11 }}>{smeta.label}</span>
                    </td>
                    <td style={{ padding: "10px 12px" }} className="tabular">{ds.dependent_rule_codes.length}</td>
                  </tr>
                );
              })}
              {(readiness?.datasets || []).length === 0 && (
                <tr>
                  <td colSpan={5} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无数据集记录</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
            因基础信息缺失降级的总院规则 ({readiness?.pending_rules.length ?? 0})
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "10px 12px" }}>规则</th>
                <th style={{ padding: "10px 12px" }}>状态</th>
                <th style={{ padding: "10px 12px" }}>缺失原因</th>
              </tr>
            </thead>
            <tbody>
              {(readiness?.pending_rules || []).map((pr) => (
                <tr key={pr.rule_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "10px 12px" }}>
                    <div style={{ fontWeight: 700 }}>{pr.rule_name}</div>
                    <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{pr.rule_code}</div>
                  </td>
                  <td style={{ padding: "10px 12px" }}>
                    <span className={`pill ${pr.can_activate_now ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                      {pr.can_activate_now ? "已补齐·可激活" : "仍缺基础信息"}
                    </span>
                  </td>
                  <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#64748B" }}>
                    {pr.missing_reasons.length > 0 ? pr.missing_reasons.join(", ") : "无缺失，点击右上角一键激活"}
                  </td>
                </tr>
              ))}
              {(readiness?.pending_rules || []).length === 0 && (
                <tr>
                  <td colSpan={3} style={{ padding: 24, textAlign: "center", color: "#059669" }}>
                    所有总院托管规则基础信息均已就绪
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (activeTab === "overrides") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          className="card"
          style={{
            padding: 16,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
            borderColor: hlAudit && !hlAudit.ok ? "#FCA5A5" : undefined,
            background: hlAudit && !hlAudit.ok ? "#FEF2F2" : undefined
          }}
        >
          <div>
            <div style={{ fontSize: 15.5, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
              {hlAudit?.ok ? <CheckCircle2 size={18} color="#059669" /> : <ShieldAlert size={18} color="#B91C1C" />}
              <span>总院红线完整性校验：{hlAudit?.ok ? "全部合规" : "检测到异常"}</span>
            </div>
            <div style={{ fontSize: 12, color: "#475569", marginTop: 4 }}>
              受保护红线规则数：{hlAudit?.hard_lock_count ?? 0} · 联合指纹：
              <code style={{ marginLeft: 4 }}>{(hlAudit?.hard_lock_fingerprint || "").slice(0, 16) || "—"}</code>
            </div>
            {hlAudit && hlAudit.tampered_rule_codes?.length > 0 && (
              <div style={{ fontSize: 12, color: "#B91C1C", fontWeight: 700, marginTop: 4 }}>
                异常规则编码：{hlAudit.tampered_rule_codes.join("、")}
              </div>
            )}
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void loadOverridesAndAudit()} disabled={loading}>
            <RefreshCw size={13} /> 立即重新校验
          </button>
        </div>

        <div className="card" style={{ overflowX: "auto" }}>
          <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
            本院规则微调与豁免台账 ({overrides.length})
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "10px 12px" }}>规则</th>
                <th style={{ padding: "10px 12px" }}>锁控级别</th>
                <th style={{ padding: "10px 12px" }}>启停覆写</th>
                <th style={{ padding: "10px 12px" }}>级别覆写</th>
                <th style={{ padding: "10px 12px" }}>豁免科室</th>
                <th style={{ padding: "10px 12px" }}>备注</th>
                <th style={{ padding: "10px 12px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {overrides.map((ov) => (
                <tr key={ov.rule_id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "10px 12px" }}>
                    <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                      <span>{ov.rule_name || `规则 #${ov.rule_id}`}</span>
                      {ov.needs_review && (
                        <span className="pill pill-amber" style={{ fontSize: 10 }}>总院已升级·待复核</span>
                      )}
                    </div>
                    <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                      {ov.rule_code || `#${ov.rule_id}`}
                    </div>
                  </td>
                  <td style={{ padding: "10px 12px" }}>{ov.lock_mode || "allow_override"}</td>
                  <td style={{ padding: "10px 12px" }}>
                    {ov.override_enabled === true ? "强制启用" : ov.override_enabled === false ? "本院豁免" : "跟随总院"}
                  </td>
                  <td style={{ padding: "10px 12px" }}>{ov.override_severity || "跟随总院"}</td>
                  <td style={{ padding: "10px 12px" }}>{(ov.override_dept_blacklist || []).join("、") || "—"}</td>
                  <td style={{ padding: "10px 12px", color: "#64748B" }}>{ov.reason || "—"}</td>
                  <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          setEditOv({ ...ov });
                          setOvDeptsText((ov.override_dept_blacklist || []).join(", "));
                        }}
                      >
                        编辑微调
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#B91C1C" }}
                        onClick={() => void handleDeleteOverride(ov.rule_id)}
                      >
                        恢复默认
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {overrides.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>
                    暂无本院微调记录（非红线规则可在规则工作台进行院内覆写）
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {editOv && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 90 }}>
            <div className="card" style={{ width: 440, padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>编辑本院微调 · {editOv.rule_code || `#${editOv.rule_id}`}</div>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                启停状态覆写
                <select
                  className="input"
                  value={editOv.override_enabled === null || editOv.override_enabled === undefined ? "" : String(editOv.override_enabled)}
                  onChange={(e) =>
                    setEditOv({
                      ...editOv,
                      override_enabled: e.target.value === "" ? null : e.target.value === "true"
                    })
                  }
                >
                  <option value="">跟随总院</option>
                  <option value="true">启用</option>
                  <option value="false">豁免停用</option>
                </select>
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                严重级别覆写
                <select
                  className="input"
                  value={editOv.override_severity || ""}
                  onChange={(e) => setEditOv({ ...editOv, override_severity: e.target.value || null })}
                >
                  <option value="">跟随总院</option>
                  <option value="block">拦截 (block)</option>
                  <option value="warn">提醒 (warn)</option>
                  <option value="info">提示 (info)</option>
                </select>
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                豁免科室编码（逗号分隔）
                <input className="input" value={ovDeptsText} onChange={(e) => setOvDeptsText(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                微调原因
                <input
                  className="input"
                  value={editOv.reason || ""}
                  onChange={(e) => setEditOv({ ...editOv, reason: e.target.value })}
                />
              </label>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setEditOv(null)}>取消</button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSaveOverride()}>保存微调</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // Spoke sync tab
  const stagedEntries = Object.entries(cfg?.staged_releases || {});
  const historyEntries = Object.entries(cfg?.release_history || {}).reverse();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {!cfg?.enrolled ? (
        <div className="card" style={{ padding: 20, maxWidth: 640, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 16, fontWeight: 800 }}>分院节点入网配对</div>
          <div style={{ fontSize: 12.5, color: "#64748B" }}>
            请输入总院联邦控制面地址及总院管理员签发的一次性入网令牌完成可信配对。
          </div>
          <input
            className="input"
            placeholder="总院地址，如 https://hub.example.org"
            value={enrollForm.hub_url}
            onChange={(e) => setEnrollForm({ ...enrollForm, hub_url: e.target.value })}
          />
          <input
            className="input"
            placeholder="本院节点编码，如 HOSP_EAST_01"
            value={enrollForm.node_code}
            onChange={(e) => setEnrollForm({ ...enrollForm, node_code: e.target.value })}
          />
          <input
            className="input"
            placeholder="一次性入网令牌"
            value={enrollForm.enrollment_token}
            onChange={(e) => setEnrollForm({ ...enrollForm, enrollment_token: e.target.value })}
          />
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="btn btn-primary" onClick={() => void handleEnroll()}>
              激活入网
            </button>
          </div>
        </div>
      ) : (
        <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 8 }}>
                <span>总院同步状态 · {cfg.node_code}</span>
                <span className="pill pill-green" style={{ fontSize: 11 }}>已入网</span>
              </div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                当前基线：{cfg.active_release_tag || "尚未安装"} · 生效策略：
                {INSTALL_POLICY_LABELS[cfg.last_effective_install_policy] || cfg.last_effective_install_policy}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn btn-sm" onClick={() => void handlePreviewTelemetry()}>
                预览脱敏统计
              </button>
              <button type="button" className="btn btn-sm" onClick={() => void handlePushTelemetry()}>
                <Send size={12} /> 上报脱敏统计
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSyncNow()} disabled={loading}>
                <RefreshCw size={12} /> 立即拉取同步
              </button>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <input
              className="input"
              style={{ flex: "1 1 260px" }}
              value={hubUrlEdit}
              onChange={(e) => setHubUrlEdit(e.target.value)}
              placeholder="总院地址"
            />
            <label style={{ fontSize: 12.5, display: "flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={telemetryOptIn}
                onChange={(e) => setTelemetryOptIn(e.target.checked)}
              />
              本院允许上报零隐私脱敏遥测
            </label>
            {cfg.hub_telemetry_enabled === false && (
              <span className="pill pill-gray" style={{ fontSize: 11 }}>总院侧已关闭接收</span>
            )}
            <button type="button" className="btn btn-sm" onClick={() => void handleSaveConfig()}>
              保存设置
            </button>
          </div>
        </div>
      )}

      {previewData && (
        <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>
              脱敏上报预览（{previewData.period_type} / {previewData.period_key} · 零患者隐私）
            </span>
            <button type="button" className="btn btn-sm" onClick={() => setPreviewData(null)}>
              <X size={12} /> 关闭
            </button>
          </div>
          <pre style={{ margin: 0, padding: 10, borderRadius: 8, background: "#0F172A", color: "#E2E8F0", fontSize: 11.5, overflowX: "auto" }}>
            {JSON.stringify(previewData, null, 2)}
          </pre>
        </div>
      )}

      {stagedEntries.length > 0 && (
        <div className="card" style={{ padding: 14, border: "1px solid #FCD34D", background: "#FFFBEB" }}>
          <div style={{ fontWeight: 800, fontSize: 13.5, color: "#92400E", marginBottom: 8 }}>
            待人工审批生效的基线版本 ({stagedEntries.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {stagedEntries.map(([tag, meta]) => (
              <div key={tag} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#FFFFFF", padding: "8px 12px", borderRadius: 8 }}>
                <div>
                  <strong style={{ fontFamily: "ui-monospace, monospace" }}>{tag}</strong>
                  <span style={{ fontSize: 12, color: "#64748B", marginLeft: 10 }}>
                    策略：{String(meta.install_policy || "manual_approval")}
                  </span>
                </div>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleApplyStaged(tag)}>
                  审批并生效
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {cfg && (cfg.pinned_excluded_releases || []).length > 0 && (
        <div className="card" style={{ padding: 12, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#475569" }}>已回滚屏蔽重装版本：</span>
          {cfg.pinned_excluded_releases.map((tag) => (
            <span key={tag} className="pill pill-amber" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontFamily: "ui-monospace, monospace" }}>{tag}</span>
              <button
                type="button"
                style={{ border: 0, background: "transparent", cursor: "pointer", fontWeight: 700, color: "#92400E", padding: 0 }}
                onClick={() => void handleUnpin(tag)}
              >
                解除屏蔽
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="card" style={{ overflowX: "auto" }}>
        <div style={{ padding: "12px 16px", fontWeight: 700, borderBottom: "1px solid #E2E8F0" }}>
          已安装版本历史 ({historyEntries.length})
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
          <thead>
            <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
              <th style={{ padding: "10px 12px" }}>版本号</th>
              <th style={{ padding: "10px 12px" }}>上一版本</th>
              <th style={{ padding: "10px 12px" }}>影子规则 / 待补数据</th>
              <th style={{ padding: "10px 12px", textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {historyEntries.map(([tag, meta]) => (
              <tr key={tag} style={{ borderBottom: "1px solid #F1F5F9" }}>
                <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>
                  {tag}
                  {cfg?.active_release_tag === tag && (
                    <span className="pill pill-green" style={{ marginLeft: 8, fontSize: 10 }}>当前生效</span>
                  )}
                </td>
                <td style={{ padding: "10px 12px", fontFamily: "ui-monospace, monospace", color: "#64748B" }}>
                  {meta.previous_release_tag || "—"}
                </td>
                <td style={{ padding: "10px 12px" }} className="tabular">
                  影子 {(meta.shadow_codes || []).length} / 降级 {(meta.downgraded_codes || []).length}
                </td>
                <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                  <div style={{ display: "inline-flex", gap: 6 }}>
                    {(meta.shadow_codes || []).length > 0 && (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void handlePromoteShadow(tag)}>
                        影子转正
                      </button>
                    )}
                    <button type="button" className="btn btn-sm" onClick={() => void handleDownloadAck(tag)}>
                      <Download size={12} /> 导出回执
                    </button>
                    <button type="button" className="btn btn-sm" style={{ color: "#B91C1C" }} onClick={() => void handleRollback(tag)}>
                      <RotateCcw size={12} /> 一键回滚
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {historyEntries.length === 0 && (
              <tr>
                <td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无已安装基线历史</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ fontWeight: 800, fontSize: 14 }}>隔离网离线包导入 (.vpkg.enc)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 8 }}>
          <input
            type="file"
            accept=".enc,.vpkg,.zip"
            onChange={(e) => setOffFile(e.target.files?.[0] || null)}
          />
          <input
            className="input"
            placeholder="版本号 release_tag"
            value={offForm.release_tag}
            onChange={(e) => setOffForm({ ...offForm, release_tag: e.target.value })}
          />
          <input
            className="input"
            placeholder="expected_sha256"
            value={offForm.expected_sha256}
            onChange={(e) => setOffForm({ ...offForm, expected_sha256: e.target.value })}
          />
          <input
            className="input"
            placeholder="release_signature"
            value={offForm.release_signature}
            onChange={(e) => setOffForm({ ...offForm, release_signature: e.target.value })}
          />
          <input
            className="input"
            placeholder="decryption_key"
            value={offForm.decryption_key}
            onChange={(e) => setOffForm({ ...offForm, decryption_key: e.target.value })}
          />
          <input
            className="input"
            placeholder="hard_lock_manifest_hash（可选）"
            value={offForm.hard_lock_manifest_hash}
            onChange={(e) => setOffForm({ ...offForm, hard_lock_manifest_hash: e.target.value })}
          />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <select
            className="input"
            value={offForm.install_policy}
            onChange={(e) => setOffForm({ ...offForm, install_policy: e.target.value })}
          >
            {Object.entries(INSTALL_POLICY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
          <button type="button" className="btn btn-primary" onClick={() => void handleOfflineImport()}>
            <Upload size={13} /> 验签并导入离线包
          </button>
        </div>
      </div>
    </div>
  );
};

const DelegatedSpokeHealthView: React.FC<{ notify: (msg: string, isErr?: boolean) => void }> = ({ notify }) => {
  const [health, setHealth] = useState<SpokeReadonlyHealth | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<SpokeReadonlyHealth>("/api/v1/federation/spoke/health-readonly");
      setHealth(res);
    } catch (e) {
      notify(e instanceof Error ? e.message : "读取运行状态失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const rs = health?.readiness_summary;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div
        className="card"
        style={{
          padding: 16,
          background: "#EEF2FF",
          border: "1px solid #C7D2FE",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Lock size={20} color="#4338CA" />
          <div>
            <div style={{ fontSize: 15.5, fontWeight: 800, color: "#1E1B4B" }}>
              当前院区已由牵头总院统一代管（只读运行状态）
            </div>
            <div style={{ fontSize: 12, color: "#4338CA", marginTop: 2 }}>
              本院仅保留实时审方、HIS 弹窗、申诉复核、Policy Wiki 查阅与本院账号组织自治；业务配置统一由牵头总院远程维护。
            </div>
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={loading}>
          <RefreshCw size={12} /> 刷新
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
        {[
          { label: "节点编码", value: health?.node_code || "—" },
          { label: "服务版本", value: health?.app_version || "—" },
          { label: "数据源就绪", value: `${rs?.enabled_datasource_count ?? 0}/${rs?.datasource_count ?? 0}` },
          { label: "生效规则数", value: rs?.verified_rule_count ?? 0 },
          { label: "红线校验", value: rs?.hard_lock_ok ? "正常" : "异常" }
        ].map((k) => (
          <div key={k.label} className="card" style={{ padding: "12px 16px" }}>
            <div style={{ fontSize: 12, color: "#64748B" }}>{k.label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#0F172A", marginTop: 4 }}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 14, fontSize: 12.5, color: "#475569", lineHeight: 1.6 }}>
        <strong>应急运维提示：</strong>如遇总院网络中断或紧急需要本院接管配置，请联系运维在宿主机设置环境变量{" "}
        <code>FEDERATION_FORCE_SELF_MANAGED=true</code> 并重启服务即可立即恢复自管写权限。
      </div>
    </div>
  );
};

export const FederationModule: React.FC<{
  subTab: string;
  role: "hub" | "spoke";
  onNavigate?: (target: NavTarget) => void;
}> = ({ subTab, role, onNavigate }) => {
  const { isDelegatedSpoke } = useModules();
  const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const notify = useCallback((msg: string, isErr = false) => {
    setToast({ msg, err: isErr });
    window.setTimeout(() => setToast((cur) => (cur?.msg === msg ? null : cur)), 3600);
  }, []);

  return (
    <div style={{ padding: 2, display: "flex", flexDirection: "column", gap: 12 }}>
      {toast && (
        <div
          className="card"
          style={{
            padding: "9px 14px",
            fontSize: 12.5,
            fontWeight: 600,
            background: toast.err ? "#FEF2F2" : "#ECFDF5",
            borderColor: toast.err ? "#FCA5A5" : "#6EE7B7",
            color: toast.err ? "#991B1B" : "#065F46",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center"
          }}
        >
          <span>{toast.msg}</span>
          <button
            type="button"
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
            onClick={() => setToast(null)}
          >
            ✕
          </button>
        </div>
      )}
      {role === "hub" ? (
        <HubConsole subTab={subTab} notify={notify} onNavigate={onNavigate} />
      ) : isDelegatedSpoke ? (
        <DelegatedSpokeHealthView notify={notify} />
      ) : (
        <SpokeConsole subTab={subTab} notify={notify} onNavigate={onNavigate} />
      )}
    </div>
  );
};

export default FederationModule;
