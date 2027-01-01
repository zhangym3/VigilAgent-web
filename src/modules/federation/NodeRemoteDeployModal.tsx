import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  Copy,
  Database,
  Download,
  FileText,
  FolderOpen,
  HardDrive,
  KeyRound,
  Layers,
  Loader2,
  Package,
  Play,
  RefreshCw,
  Rocket,
  RotateCcw,
  Save,
  Server,
  ShieldCheck,
  Sliders,
  Square,
  Terminal,
  X,
  XCircle
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import "./deployModal.css";
import {
  FedContainerStatus,
  FedDeployProfile,
  FedDeployTask,
  FedDeployTaskLogLine,
  FedDeployTaskStep,
  FedLifecycleAction,
  FedLifecycleResult,
  FedMiddlewareMode,
  FedNodeDeployConfig,
  FedNodeItem,
  FedRemoteDeployResult,
  FedSeedProfile,
  FedSoftwareReleaseItem,
  FedSoftwareReleaseListResponse,
  FedSshTestResult
} from "./federationTypes";

type ModalTab = "ops" | "config" | "release";

interface NodeRemoteDeployModalProps {
  node: FedNodeItem;
  onClose: () => void;
  onUpdated: () => Promise<void> | void;
  notify: (msg: string, isErr?: boolean) => void;
}

interface DeployFormState {
  ssh_host: string;
  ssh_port: string;
  ssh_username: string;
  ssh_password: string;
  ssh_private_key: string;
  sudo_password: string;
  deploy_dir: string;
  data_root_dir: string;
  docker_data_root: string;
  api_port: string;
  web_port: string;
  hub_public_url: string;
  target_app_version: string;
  deploy_profile: FedDeployProfile;
  seed_profile: FedSeedProfile;
  auto_install_docker: boolean;
  offline_only: boolean;
  auto_open_firewall: boolean;
  pg_mode: "managed" | "external";
  external_pg_dsn: string;
  redis_mode: "managed" | "external";
  external_redis_cache_url: string;
  external_redis_queue_url: string;
  minio_mode: FedMiddlewareMode;
  external_minio_endpoint: string;
  external_minio_access_key: string;
  external_minio_secret_key: string;
  external_minio_bucket: string;
  external_minio_use_ssl: boolean;
  milvus_mode: FedMiddlewareMode;
  external_milvus_uri: string;
  external_milvus_db: string;
  external_milvus_token: string;
  enable_ai_worker: boolean;
  allow_delegated_manage: boolean;
  api_image: string;
  web_image: string;
  pg_image: string;
  redis_image: string;
  minio_image: string;
  mc_image: string;
  etcd_image: string;
  milvus_image: string;
  offline_tar_path: string;
  offline_docker_tgz_path: string;
  bundle_download_base_url: string;
  bootstrap_admin_username: string;
  bootstrap_admin_password: string;
}

const DEFAULT_FORM: DeployFormState = {
  ssh_host: "",
  ssh_port: "22",
  ssh_username: "root",
  ssh_password: "",
  ssh_private_key: "",
  sudo_password: "",
  deploy_dir: "/opt/vigilagent-spoke",
  data_root_dir: "/data/vigilagent-spoke",
  docker_data_root: "/data/docker",
  api_port: "8090",
  web_port: "8080",
  hub_public_url: "",
  target_app_version: "1.0.1",
  deploy_profile: "full",
  seed_profile: "auto",
  auto_install_docker: true,
  offline_only: false,
  auto_open_firewall: true,
  pg_mode: "managed",
  external_pg_dsn: "",
  redis_mode: "managed",
  external_redis_cache_url: "",
  external_redis_queue_url: "",
  minio_mode: "managed",
  external_minio_endpoint: "",
  external_minio_access_key: "",
  external_minio_secret_key: "",
  external_minio_bucket: "vigilagent-docs",
  external_minio_use_ssl: false,
  milvus_mode: "managed",
  external_milvus_uri: "",
  external_milvus_db: "vigilagent",
  external_milvus_token: "",
  enable_ai_worker: true,
  allow_delegated_manage: true,
  api_image: "vigilagent-api:1.0.1",
  web_image: "vigilagent-web:1.0.1",
  pg_image: "postgres:16-alpine",
  redis_image: "redis:7-alpine",
  minio_image: "minio/minio:RELEASE.2024-11-07T00-52-20Z",
  mc_image: "minio/mc:RELEASE.2024-11-17T19-35-25Z",
  etcd_image: "quay.io/coreos/etcd:v3.5.14",
  milvus_image: "milvusdb/milvus:v2.5.4",
  offline_tar_path: "",
  offline_docker_tgz_path: "",
  bundle_download_base_url: "",
  bootstrap_admin_username: "admin",
  bootstrap_admin_password: ""
};

const TASK_STATUS_LABEL: Record<string, { label: string; bg: string; color: string }> = {
  queued: { label: "排队中", bg: "#F1F5F9", color: "#475569" },
  running: { label: "执行中", bg: "#EEF2FF", color: "#4338CA" },
  succeeded: { label: "部署成功", bg: "#ECFDF5", color: "#047857" },
  failed: { label: "执行失败", bg: "#FEF2F2", color: "#B91C1C" },
  rolled_back: { label: "已回滚", bg: "#FFFBEB", color: "#B45309" }
};

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", { hour12: false });
}

function fmtDuration(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function fmtBytesMB(bytes?: number): string {
  const b = Number(bytes || 0);
  if (b <= 0) return "0 MB";
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function hasLoopback(val: string): boolean {
  const s = val.trim().toLowerCase();
  return Boolean(s && (s.includes("127.0.0.1") || s.includes("localhost")));
}

function isContainerUp(c: FedContainerStatus): boolean {
  const st = String(c.state || "").toLowerCase();
  const status = String(c.status || "").toLowerCase();
  return st === "running" || status.includes("up") || status.includes("exited (0)");
}

function mwModeLabel(mode: FedMiddlewareMode | "managed" | "external"): string {
  if (mode === "external") return "复用外部";
  if (mode === "disabled") return "不启用";
  return "容器托管";
}

function groupStepsByStage(steps: FedDeployTaskStep[]): Array<{ stage: string; items: FedDeployTaskStep[] }> {
  const groups: Array<{ stage: string; items: FedDeployTaskStep[] }> = [];
  for (const st of steps) {
    const label = st.stage || "执行步骤";
    const last = groups[groups.length - 1];
    if (last && last.stage === label) {
      last.items.push(st);
    } else {
      groups.push({ stage: label, items: [st] });
    }
  }
  return groups;
}

export const NodeRemoteDeployModal: React.FC<NodeRemoteDeployModalProps> = ({
  node,
  onClose,
  onUpdated,
  notify
}) => {
  const [activeTab, setActiveTab] = useState<ModalTab>("ops");
  const tabInitializedRef = useRef(false);

  const [form, setForm] = useState<DeployFormState>(DEFAULT_FORM);
  const [meta, setMeta] = useState<FedNodeDeployConfig | null>(null);
  const [containers, setContainers] = useState<FedContainerStatus[]>([]);
  const [logText, setLogText] = useState("");
  const [sshTest, setSshTest] = useState<FedSshTestResult | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [useKeyAuth, setUseKeyAuth] = useState(false);
  const [autoEnroll, setAutoEnroll] = useState(true);
  const [busy, setBusy] = useState<string>("");

  // Async task & granular progress state
  const [activeTask, setActiveTask] = useState<FedDeployTask | null>(null);
  const [taskLogs, setTaskLogs] = useState<FedDeployTaskLogLine[]>([]);
  const [stepFilter, setStepFilter] = useState<string>("all");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [swReleases, setSwReleases] = useState<FedSoftwareReleaseItem[]>([]);
  const [upgradeTargetVer, setUpgradeTargetVer] = useState("");
  const [autoRollbackOnFail, setAutoRollbackOnFail] = useState(true);
  const nextSeqRef = useRef<number>(0);
  const pollTimerRef = useRef<number | null>(null);
  const termEndRef = useRef<HTMLDivElement | null>(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  // Close on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const loadConfig = useCallback(async (): Promise<FedNodeDeployConfig | null> => {
    try {
      const cfg = await apiFetch<FedNodeDeployConfig>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/deploy-config`
      );
      setMeta(cfg);
      setForm({
        ssh_host: cfg.ssh_host || node.service_host || "",
        ssh_port: String(cfg.ssh_port || 22),
        ssh_username: cfg.ssh_username || "root",
        ssh_password: "",
        ssh_private_key: "",
        sudo_password: "",
        deploy_dir: cfg.deploy_dir || "/opt/vigilagent-spoke",
        data_root_dir: cfg.data_root_dir || "/data/vigilagent-spoke",
        docker_data_root: cfg.docker_data_root || "/data/docker",
        api_port: String(cfg.api_port || node.service_port || 8090),
        web_port: String(cfg.web_port || 8080),
        hub_public_url: cfg.hub_public_url || "",
        target_app_version: cfg.target_app_version || "1.0.1",
        deploy_profile: cfg.deploy_profile === "lite" ? "lite" : "full",
        seed_profile: (cfg.seed_profile as FedSeedProfile) || "auto",
        auto_install_docker: cfg.auto_install_docker ?? true,
        offline_only: Boolean(cfg.offline_only),
        auto_open_firewall: cfg.auto_open_firewall ?? true,
        pg_mode: cfg.pg_mode === "external" ? "external" : "managed",
        external_pg_dsn: "",
        redis_mode: cfg.redis_mode === "external" ? "external" : "managed",
        external_redis_cache_url: "",
        external_redis_queue_url: "",
        minio_mode: cfg.minio_mode || (cfg.enable_minio ? "managed" : "disabled"),
        external_minio_endpoint: cfg.external_minio_endpoint || "",
        external_minio_access_key: cfg.external_minio_access_key || "",
        external_minio_secret_key: "",
        external_minio_bucket: cfg.external_minio_bucket || "vigilagent-docs",
        external_minio_use_ssl: Boolean(cfg.external_minio_use_ssl),
        milvus_mode: cfg.milvus_mode || (cfg.enable_milvus ? "managed" : "disabled"),
        external_milvus_uri: cfg.external_milvus_uri || "",
        external_milvus_db: cfg.external_milvus_db || "vigilagent",
        external_milvus_token: "",
        enable_ai_worker: cfg.enable_ai_worker ?? true,
        allow_delegated_manage: cfg.allow_delegated_manage ?? true,
        api_image: cfg.api_image || DEFAULT_FORM.api_image,
        web_image: cfg.web_image || DEFAULT_FORM.web_image,
        pg_image: cfg.pg_image || DEFAULT_FORM.pg_image,
        redis_image: cfg.redis_image || DEFAULT_FORM.redis_image,
        minio_image: cfg.minio_image || DEFAULT_FORM.minio_image,
        mc_image: cfg.mc_image || DEFAULT_FORM.mc_image,
        etcd_image: cfg.etcd_image || DEFAULT_FORM.etcd_image,
        milvus_image: cfg.milvus_image || DEFAULT_FORM.milvus_image,
        offline_tar_path: cfg.offline_tar_path || "",
        offline_docker_tgz_path: cfg.offline_docker_tgz_path || "",
        bundle_download_base_url: cfg.bundle_download_base_url || "",
        bootstrap_admin_username: cfg.bootstrap_admin_username || "admin",
        bootstrap_admin_password: ""
      });
      setUseKeyAuth(Boolean(cfg.has_ssh_private_key && !cfg.has_ssh_password));
      setContainers(cfg.last_runtime_status?.containers || []);
      if (cfg.last_deploy_log) setLogText(cfg.last_deploy_log);
      return cfg;
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载部署配置失败", true);
      return null;
    }
  }, [node.node_code, node.service_host, node.service_port, notify]);

  const pollTaskOnce = useCallback(
    async (taskId: string, resetSeq = false) => {
      try {
        const since = resetSeq ? 0 : nextSeqRef.current;
        const t = await apiFetch<FedDeployTask>(
          `/api/v1/federation/admin/deploy-tasks/${encodeURIComponent(taskId)}?since_seq=${since}`
        );
        setActiveTask(t);
        if (resetSeq) {
          setTaskLogs(t.log_lines || []);
        } else if (t.log_lines && t.log_lines.length > 0) {
          setTaskLogs((prev) => {
            const seen = new Set(prev.map((l) => l.seq));
            const merged = [...prev];
            for (const ln of t.log_lines) {
              if (!seen.has(ln.seq)) merged.push(ln);
            }
            return merged.slice(-500);
          });
        }
        nextSeqRef.current = t.next_seq || nextSeqRef.current;

        for (const st of t.steps || []) {
          if (st.sub_metrics?.containers && st.sub_metrics.containers.length > 0) {
            setContainers(st.sub_metrics.containers);
          }
        }

        if (t.status === "succeeded" || t.status === "failed" || t.status === "rolled_back") {
          stopPolling();
          setBusy("");
          notify(
            t.status === "succeeded"
              ? "一键部署任务执行完成！"
              : `部署失败：${t.error_message || t.error_code || "请检查失败步骤日志"}`,
            t.status !== "succeeded"
          );
          await loadConfig();
          await onUpdated();
        }
      } catch {
        // Keep polling transiently; stop only on unmount
      }
    },
    [loadConfig, notify, onUpdated, stopPolling]
  );

  const startPollingTask = useCallback(
    (taskId: string) => {
      stopPolling();
      nextSeqRef.current = 0;
      setTaskLogs([]);
      void pollTaskOnce(taskId, true);
      pollTimerRef.current = window.setInterval(() => {
        void pollTaskOnce(taskId, false);
      }, 2000);
    },
    [pollTaskOnce, stopPolling]
  );

  // Initial load & smart default tab selection
  useEffect(() => {
    let active = true;
    void (async () => {
      const [cfgRes, taskRes, swRes] = await Promise.allSettled([
        loadConfig(),
        apiFetch<{ items: FedDeployTask[] }>(
          `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/deploy-tasks?limit=1`
        ),
        apiFetch<FedSoftwareReleaseListResponse>("/api/v1/federation/admin/software-releases")
      ]);
      if (!active) return;

      const cfg = cfgRes.status === "fulfilled" ? cfgRes.value : null;
      const latest = taskRes.status === "fulfilled" ? taskRes.value.items?.[0] : undefined;
      if (latest) {
        setActiveTask(latest);
        setTaskLogs(latest.log_lines || []);
        nextSeqRef.current = latest.next_seq || 0;
        if (latest.status === "running" || latest.status === "queued") {
          setBusy("deploy");
          startPollingTask(latest.task_id);
        }
      }
      if (swRes.status === "fulfilled") {
        const pub = (swRes.value.items || []).filter((r) => r.status === "published");
        setSwReleases(pub);
        if (pub.length > 0) setUpgradeTargetVer(swRes.value.latest_version || pub[0].version);
      }

      if (!tabInitializedRef.current) {
        tabInitializedRef.current = true;
        const hasOpsContext = Boolean(
          latest || cfg?.last_deploy_status || cfg?.ssh_host || node.service_host
        );
        setActiveTab(hasOpsContext ? "ops" : "config");
      }
    })();

    return () => {
      active = false;
      stopPolling();
    };
  }, [loadConfig, node.node_code, node.service_host, startPollingTask, stopPolling]);

  useEffect(() => {
    if (activeTab === "ops") {
      termEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [taskLogs.length, activeTab]);

  const applyProfile = (profile: FedDeployProfile) => {
    if (profile === "full") {
      setForm((prev) => ({
        ...prev,
        deploy_profile: "full",
        minio_mode: prev.minio_mode === "disabled" ? "managed" : prev.minio_mode,
        milvus_mode: prev.milvus_mode === "disabled" ? "managed" : prev.milvus_mode,
        enable_ai_worker: true
      }));
    } else {
      setForm((prev) => ({
        ...prev,
        deploy_profile: "lite",
        minio_mode: prev.minio_mode === "external" ? "external" : "managed",
        milvus_mode: prev.milvus_mode === "external" ? "external" : "disabled",
        enable_ai_worker: false
      }));
    }
  };

  const loopbackAlerts = useMemo(() => {
    const out: string[] = [];
    if (form.pg_mode === "external" && hasLoopback(form.external_pg_dsn)) out.push("外部 PostgreSQL DSN");
    if (form.redis_mode === "external" && (hasLoopback(form.external_redis_cache_url) || hasLoopback(form.external_redis_queue_url))) {
      out.push("外部 Redis 地址");
    }
    if (form.minio_mode === "external" && hasLoopback(form.external_minio_endpoint)) out.push("外部 MinIO 地址");
    if (form.milvus_mode === "external" && hasLoopback(form.external_milvus_uri)) out.push("外部 Milvus 地址");
    return out;
  }, [form]);

  const buildPayload = () => {
    const payload: Record<string, unknown> = {
      ssh_host: form.ssh_host.trim(),
      ssh_port: Number(form.ssh_port) || 22,
      ssh_username: form.ssh_username.trim() || "root",
      deploy_dir: form.deploy_dir.trim() || "/opt/vigilagent-spoke",
      data_root_dir: form.data_root_dir.trim() || "/data/vigilagent-spoke",
      docker_data_root: form.docker_data_root.trim() || "/data/docker",
      api_port: Number(form.api_port) || 8090,
      web_port: Number(form.web_port) || 8080,
      hub_public_url: form.hub_public_url.trim(),
      target_app_version: form.target_app_version.trim() || "1.0.1",
      deploy_profile: form.deploy_profile,
      seed_profile: form.seed_profile,
      auto_install_docker: form.auto_install_docker,
      offline_only: form.offline_only,
      auto_open_firewall: form.auto_open_firewall,
      pg_mode: form.pg_mode,
      redis_mode: form.redis_mode,
      minio_mode: form.milvus_mode === "managed" && form.minio_mode === "disabled" ? "managed" : form.minio_mode,
      external_minio_endpoint: form.external_minio_endpoint.trim(),
      external_minio_access_key: form.external_minio_access_key.trim(),
      external_minio_bucket: form.external_minio_bucket.trim() || "vigilagent-docs",
      external_minio_use_ssl: form.external_minio_use_ssl,
      milvus_mode: form.milvus_mode,
      external_milvus_uri: form.external_milvus_uri.trim(),
      external_milvus_db: form.external_milvus_db.trim() || "vigilagent",
      enable_ai_worker: form.enable_ai_worker,
      allow_delegated_manage: form.allow_delegated_manage,
      api_image: form.api_image.trim(),
      web_image: form.web_image.trim(),
      pg_image: form.pg_image.trim(),
      redis_image: form.redis_image.trim(),
      minio_image: form.minio_image.trim(),
      mc_image: form.mc_image.trim(),
      etcd_image: form.etcd_image.trim(),
      milvus_image: form.milvus_image.trim(),
      offline_tar_path: form.offline_tar_path.trim(),
      offline_docker_tgz_path: form.offline_docker_tgz_path.trim(),
      bundle_download_base_url: form.bundle_download_base_url.trim(),
      bootstrap_admin_username: form.bootstrap_admin_username.trim() || "admin"
    };
    if (form.ssh_password.trim()) payload.ssh_password = form.ssh_password;
    if (form.ssh_private_key.trim()) payload.ssh_private_key = form.ssh_private_key;
    if (form.sudo_password.trim()) payload.sudo_password = form.sudo_password;
    if (form.bootstrap_admin_password.trim()) payload.bootstrap_admin_password = form.bootstrap_admin_password;
    if (form.external_pg_dsn.trim()) payload.external_pg_dsn = form.external_pg_dsn.trim();
    if (form.external_redis_cache_url.trim()) payload.external_redis_cache_url = form.external_redis_cache_url.trim();
    if (form.external_redis_queue_url.trim()) payload.external_redis_queue_url = form.external_redis_queue_url.trim();
    if (form.external_minio_secret_key.trim()) payload.external_minio_secret_key = form.external_minio_secret_key.trim();
    if (form.external_milvus_token.trim()) payload.external_milvus_token = form.external_milvus_token.trim();
    return payload;
  };

  const handleSave = async (silent = false): Promise<boolean> => {
    setBusy("save");
    try {
      const saved = await apiFetch<FedNodeDeployConfig>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/deploy-config`,
        { method: "PUT", body: JSON.stringify(buildPayload()) }
      );
      setMeta(saved);
      setForm((prev) => ({
        ...prev,
        ssh_password: "",
        ssh_private_key: "",
        sudo_password: "",
        bootstrap_admin_password: "",
        external_pg_dsn: "",
        external_redis_cache_url: "",
        external_redis_queue_url: "",
        external_minio_secret_key: "",
        external_milvus_token: ""
      }));
      if (!silent) notify("部署配置已加密保存");
      return true;
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存部署配置失败", true);
      return false;
    } finally {
      setBusy("");
    }
  };

  const handleTestSsh = async () => {
    const ok = await handleSave(true);
    if (!ok) return;
    setBusy("test");
    try {
      const res = await apiFetch<FedSshTestResult>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/deploy-test-ssh`,
        { method: "POST" }
      );
      setSshTest(res);
      const lines = [
        `=== SSH 环境预检 ${res.ssh_host}:${res.ssh_port} ===`,
        `系统/架构/内核: ${res.os_info || "—"} | ${res.arch || "—"} | ${res.kernel || "—"}`,
        `SELinux / 账号: ${res.selinux || "—"} | ${res.is_root ? "root" : "非 root（自动 sudo）"}`,
        `Docker / Compose: ${res.docker_version || "未安装"} | ${res.compose_cmd || "未安装"}`,
        `磁盘余量 (/data 或 /): ${res.disk_summary || "—"}`
      ];
      if (res.preflight_warnings && res.preflight_warnings.length > 0) {
        lines.push("--- 提醒 ---");
        res.preflight_warnings.forEach((w) => lines.push(`! ${w}`));
      }
      if (res.error) lines.push(`提示: ${res.error}`);
      setLogText(lines.join("\n"));
      notify(res.ok ? "SSH 与 Docker 环境就绪" : res.error || "SSH 预检发现待安装项", !res.ok);
    } catch (e) {
      notify(e instanceof Error ? e.message : "SSH 连通性测试失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleDeploy = async () => {
    if (!form.ssh_host.trim() || !form.hub_public_url.trim()) {
      setActiveTab("config");
      notify("请先填写目标主机 IP 和总院回调地址", true);
      return;
    }
    if (loopbackAlerts.length > 0) {
      notify(`请注意：${loopbackAlerts.join("、")} 包含 127.0.0.1/localhost，容器内无法访问宿主机！`, true);
    }
    const mwSummary = `PG=${form.pg_mode} / Redis=${form.redis_mode} / MinIO=${form.minio_mode} / Milvus=${form.milvus_mode}`;
    if (
      !window.confirm(
        `确认向 ${form.ssh_host} 发起两拍式一键部署 ${node.node_name}？\n规格：${form.deploy_profile}（${mwSummary}）\n数据根目录：${form.data_root_dir}\nDocker 目录：${form.docker_data_root}`
      )
    ) {
      return;
    }
    const ok = await handleSave(true);
    if (!ok) return;
    setActiveTab("ops");
    setBusy("deploy");
    setStepFilter("all");
    setErrorsOnly(false);
    try {
      const res = await apiFetch<FedRemoteDeployResult>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/deploy`,
        {
          method: "POST",
          body: JSON.stringify({ auto_enroll: autoEnroll, async_mode: true })
        }
      );
      if (res.task_id) {
        if (res.task) setActiveTask(res.task);
        startPollingTask(res.task_id);
        notify("异步部署任务已启动，正在实时跟踪进度...");
      } else {
        setLogText(res.log || `部署状态: ${res.status}`);
        setBusy("");
        await loadConfig();
        await onUpdated();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "启动部署任务失败";
      notify(msg, true);
      setBusy("");
    }
  };

  const handleSoftwareUpgrade = async () => {
    if (!upgradeTargetVer) {
      notify("请选择目标软件发布版本", true);
      return;
    }
    const rel = swReleases.find((r) => r.version === upgradeTargetVer);
    if (
      !window.confirm(
        `确认在线升级 ${node.node_name} 至版本 ${upgradeTargetVer}？\n（仅重建应用层容器，PG/Redis/MinIO/Milvus 零重启${rel && !rel.rollback_safe ? "\n注意：该版本标记为不可逆迁移！" : ""}）`
      )
    ) {
      return;
    }
    setActiveTab("ops");
    setBusy("upgrade");
    setStepFilter("all");
    setErrorsOnly(false);
    try {
      const res = await apiFetch<FedRemoteDeployResult>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/software-upgrade`,
        {
          method: "POST",
          body: JSON.stringify({
            target_version: upgradeTargetVer,
            auto_rollback_on_fail: autoRollbackOnFail,
            async_mode: true
          })
        }
      );
      if (res.task_id) {
        if (res.task) setActiveTask(res.task);
        startPollingTask(res.task_id);
        notify(`已发起在线升级至 ${upgradeTargetVer}，正在实时跟踪进度...`);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "启动在线升级失败", true);
      setBusy("");
    }
  };

  const handleSoftwareRollback = async () => {
    const prevVer = meta?.previous_software_version || "";
    if (!prevVer) {
      notify("当前节点没有可回滚的上一版本", true);
      return;
    }
    if (!window.confirm(`确认将 ${node.node_name} 回滚至上一软件版本 ${prevVer}？`)) return;
    setBusy("rollback");
    try {
      const res = await apiFetch<{ ok: boolean; to_version: string; error?: string | null }>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/software-rollback`,
        { method: "POST", body: JSON.stringify({ force_unsafe: false }) }
      );
      notify(res.ok ? `已回滚至版本 ${res.to_version}` : res.error || "回滚失败", !res.ok);
      await loadConfig();
      await onUpdated();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "回滚失败";
      if (msg.includes("rollback_safe=false") && window.confirm(`${msg}\n\n是否确认强制执行回滚？`)) {
        const res2 = await apiFetch<{ ok: boolean; to_version: string; error?: string | null }>(
          `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/software-rollback`,
          { method: "POST", body: JSON.stringify({ force_unsafe: true }) }
        );
        notify(res2.ok ? `已强制回滚至版本 ${res2.to_version}` : res2.error || "回滚失败", !res2.ok);
        await loadConfig();
        await onUpdated();
      } else {
        notify(msg, true);
      }
    } finally {
      setBusy("");
    }
  };

  const handleLifecycle = async (action: FedLifecycleAction) => {
    if (action === "stop" && !window.confirm(`确认停止成员医院 ${node.node_name} 的所有容器服务？`)) {
      return;
    }
    setBusy(action);
    try {
      const res = await apiFetch<FedLifecycleResult>(
        `/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}/lifecycle`,
        { method: "POST", body: JSON.stringify({ action, tail: 120 }) }
      );
      if (res.containers && res.containers.length > 0) {
        setContainers(res.containers);
      } else if (action === "stop") {
        setContainers((prev) => prev.map((c) => ({ ...c, state: "exited", status: "stopped" })));
      }
      setLogText(res.output || res.error || `操作 ${action} 已完成`);
      notify(res.ok ? `远程操作 ${action} 成功` : res.error || `操作 ${action} 失败`, !res.ok);
    } catch (e) {
      notify(e instanceof Error ? e.message : `远程操作 ${action} 失败`, true);
    } finally {
      setBusy("");
    }
  };

  const filteredTaskLogs = useMemo(() => {
    if (!activeTask || taskLogs.length === 0) return [];
    return taskLogs.filter((ln) => {
      if (stepFilter !== "all" && ln.step_key !== stepFilter) return false;
      if (errorsOnly && ln.level !== "ERROR" && ln.level !== "WARN") return false;
      return true;
    });
  }, [activeTask, errorsOnly, stepFilter, taskLogs]);

  const displayedLogText = useMemo(() => {
    if (activeTask && taskLogs.length > 0) {
      if (filteredTaskLogs.length === 0) return "当前筛选条件下暂无日志";
      return filteredTaskLogs
        .map((ln) => {
          const tsShort = ln.ts ? ln.ts.slice(11, 19) : "";
          return `${tsShort} [${ln.step_key}] ${ln.level}  ${ln.text}`;
        })
        .join("\n");
    }
    return logText || "等待执行指令...";
  }, [activeTask, filteredTaskLogs, logText, taskLogs.length]);

  const copyText = async (text: string, msg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(msg);
    } catch {
      notify("复制失败，请手动复制", true);
    }
  };

  const downloadLog = () => {
    const blob = new Blob([displayedLogText], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${node.node_code}-deploy.log`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const isRunningTask = activeTask?.status === "running" || activeTask?.status === "queued";
  const currentVersionLabel = meta?.current_software_version || node.app_version || "未记录";
  const externalCount = [
    form.pg_mode === "external",
    form.redis_mode === "external",
    form.minio_mode === "external",
    form.milvus_mode === "external"
  ].filter(Boolean).length;
  const runningContainerCount = containers.filter(isContainerUp).length;
  const stepGroups = useMemo(() => groupStepsByStage(activeTask?.steps || []), [activeTask?.steps]);

  const deployStatusMeta = isRunningTask
    ? { label: `部署中 ${activeTask?.overall_progress_pct || 0}%`, bg: "#EEF2FF", color: "#4338CA", dot: "#4338CA" }
    : meta?.last_deploy_status === "deployed"
      ? {
          label: `已部署${meta.current_software_version ? ` v${meta.current_software_version}` : ""}`,
          bg: "#ECFDF5",
          color: "#047857",
          dot: "#059669"
        }
      : meta?.last_deploy_status === "failed"
        ? { label: "最近部署失败", bg: "#FEF2F2", color: "#B91C1C", dot: "#DC2626" }
        : meta?.last_deploy_status === "health_timeout"
          ? { label: "健康检查超时", bg: "#FFFBEB", color: "#B45309", dot: "#D97706" }
          : { label: "未部署", bg: "#F1F5F9", color: "#475569", dot: "#94A3B8" };

  const taskStatusInfo =
    TASK_STATUS_LABEL[activeTask?.status || ""] || {
      label: activeTask?.status || "—",
      bg: "#F1F5F9",
      color: "#475569"
    };

  const renderPreflightBanner = () => {
    if (!sshTest) return null;
    const isOk = sshTest.ok;
    return (
      <div className={`va-dm-preflight-banner ${isOk ? "ok" : "warn"}`}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 700, color: isOk ? "#065F46" : "#92400E" }}>
            {isOk ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
            <span>{isOk ? "SSH 与 Docker 环境预检通过" : sshTest.error || "SSH 预检发现待安装项"}</span>
          </div>
          <button type="button" className="btn btn-sm" style={{ height: 24, padding: "0 8px", fontSize: 11 }} onClick={() => setSshTest(null)}>
            收起
          </button>
        </div>
        <div className="va-dm-preflight-chips">
          <span className="va-dm-chip">架构 {sshTest.arch || "—"}</span>
          <span className="va-dm-chip">内核 {sshTest.kernel || "—"}</span>
          <span className="va-dm-chip">SELinux {sshTest.selinux || "—"}</span>
          <span className="va-dm-chip">{sshTest.is_root ? "root" : "sudo 提权"}</span>
          <span className="va-dm-chip">{sshTest.compose_cmd || "未检测到 Compose"}</span>
          {sshTest.disk_summary && <span className="va-dm-chip">{sshTest.disk_summary}</span>}
        </div>
        {sshTest.preflight_warnings && sshTest.preflight_warnings.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11.5, color: "#92400E" }}>
            {sshTest.preflight_warnings.map((w, idx) => (
              <div key={idx}>• {w}</div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="va-dm-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="va-dm-dialog" role="dialog" aria-modal="true" aria-label={`远程部署控制台 · ${node.node_name}`}>
        {/* Sticky Header + 3-Tab Nav */}
        <header className="va-dm-header">
          <div className="va-dm-header-top">
            <div className="va-dm-brand">
              <div className="va-dm-brand-icon">
                <Server size={20} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div className="va-dm-title-row">
                  <span className="va-dm-title">{node.node_name} · 远程部署控制台</span>
                  <span className="va-dm-pill" style={{ background: deployStatusMeta.bg, color: deployStatusMeta.color }}>
                    <span className="va-dm-tab-dot" style={{ background: deployStatusMeta.dot }} />
                    {deployStatusMeta.label}
                  </span>
                </div>
                <div className="va-dm-meta-chips">
                  <span className="va-dm-chip">{node.node_code}</span>
                  <span className="va-dm-chip">
                    {form.ssh_host ? `${form.ssh_username || "root"}@${form.ssh_host}:${form.ssh_port || "22"}` : "未配置主机"}
                  </span>
                  <span className="va-dm-chip">两拍式离线编排</span>
                  {meta?.last_deploy_at && (
                    <span className="va-dm-chip">
                      <Clock size={11} /> 最近 {fmtTime(meta.last_deploy_at)}
                    </span>
                  )}
                </div>
              </div>
            </div>
            <button type="button" className="va-dm-close-btn" onClick={onClose} title="关闭（Esc，后台任务不受影响）">
              <X size={16} />
            </button>
          </div>

          <nav className="va-dm-tabs" aria-label="部署控制台导航">
            <button
              type="button"
              className={`va-dm-tab ${activeTab === "ops" ? "active" : ""}`}
              onClick={() => setActiveTab("ops")}
            >
              <Activity size={14} />
              <span>部署与运维</span>
              {(isRunningTask || activeTask?.status === "failed") && (
                <span
                  className="va-dm-tab-dot"
                  style={{ background: isRunningTask ? "#4338CA" : "#DC2626" }}
                />
              )}
            </button>
            <button
              type="button"
              className={`va-dm-tab ${activeTab === "config" ? "active" : ""}`}
              onClick={() => setActiveTab("config")}
            >
              <Sliders size={14} />
              <span>主机与部署配置</span>
              {externalCount > 0 && <span className="va-dm-tab-count">复用 {externalCount}</span>}
            </button>
            <button
              type="button"
              className={`va-dm-tab ${activeTab === "release" ? "active" : ""}`}
              onClick={() => setActiveTab("release")}
            >
              <Package size={14} />
              <span>版本升级与回滚</span>
              {swReleases.length > 0 && <span className="va-dm-tab-count">{swReleases.length}</span>}
            </button>
          </nav>
        </header>

        {/* Scrollable Content Body */}
        <div className="va-dm-body">
          {/* ==================== TAB 1: OPS ==================== */}
          {activeTab === "ops" && (
            <>
              {/* Summary KPI Strip */}
              <div className="va-dm-kpi-strip">
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><Server size={12} /> 目标主机</div>
                  <div className="va-dm-kpi-value" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {form.ssh_host || "未配置"}
                  </div>
                  <div className="va-dm-kpi-sub">
                    API :{form.api_port || "8090"} · Web :{form.web_port || "8080"}
                  </div>
                </div>
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><Package size={12} /> 软件版本</div>
                  <div className="va-dm-kpi-value" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {currentVersionLabel === "未记录" ? "未记录" : `v${currentVersionLabel.replace(/^v/i, "")}`}
                  </div>
                  <div className="va-dm-kpi-sub">
                    目标配置 v{(form.target_app_version || "1.0.1").replace(/^v/i, "")}
                  </div>
                </div>
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><Layers size={12} /> 环境与中间件</div>
                  <div className="va-dm-kpi-value">
                    {form.deploy_profile === "full" ? "完整全依赖" : "轻量核心"}
                  </div>
                  <div className="va-dm-kpi-sub">
                    {externalCount > 0 ? `复用外部 ${externalCount} 项 · 其余托管` : "全部托管（或按需关闭）"}
                  </div>
                </div>
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><ShieldCheck size={12} /> 容器运行态</div>
                  <div className="va-dm-kpi-value">
                    {containers.length > 0 ? `${runningContainerCount} / ${containers.length} 运行中` : "待采集"}
                  </div>
                  <div className="va-dm-kpi-sub">
                    {containers.length > 0 ? "点击「刷新状态」同步最新状态" : "部署后自动拉取容器清单"}
                  </div>
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="va-dm-toolbar">
                <div className="va-dm-toolbar-left">
                  <button
                    type="button"
                    className="va-dm-deploy-btn"
                    onClick={() => void handleDeploy()}
                    disabled={Boolean(busy) || isRunningTask}
                  >
                    {isRunningTask ? <Loader2 size={14} className="va-dm-spin" /> : <Rocket size={14} />}
                    <span>
                      {isRunningTask
                        ? `部署执行中 (${activeTask?.overall_progress_pct || 0}%)`
                        : "一键部署全套环境"}
                    </span>
                  </button>
                  <label style={{ fontSize: 12, color: "#475569", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input type="checkbox" checked={autoEnroll} onChange={(e) => setAutoEnroll(e.target.checked)} />
                    健康检查通过后自动入网
                  </label>
                </div>

                <div className="va-dm-toolbar-right">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => void handleTestSsh()}
                    disabled={Boolean(busy) || isRunningTask}
                  >
                    <RefreshCw size={12} className={busy === "test" ? "va-dm-spin" : undefined} />
                    {busy === "test" ? "预检中..." : "SSH 预检"}
                  </button>

                  <div className="va-dm-action-group" role="group" aria-label="容器生命周期操作">
                    <button type="button" onClick={() => void handleLifecycle("start")} disabled={Boolean(busy) || isRunningTask}>
                      <Play size={12} /> 启动
                    </button>
                    <button type="button" onClick={() => void handleLifecycle("restart")} disabled={Boolean(busy) || isRunningTask}>
                      <RotateCcw size={12} /> 重启
                    </button>
                    <button type="button" className="danger" onClick={() => void handleLifecycle("stop")} disabled={Boolean(busy) || isRunningTask}>
                      <Square size={12} /> 停止
                    </button>
                  </div>

                  <div className="va-dm-action-group" role="group" aria-label="状态与日志">
                    <button type="button" onClick={() => void handleLifecycle("status")} disabled={Boolean(busy) || isRunningTask}>
                      <RefreshCw size={12} /> 刷新状态
                    </button>
                    <button type="button" onClick={() => void handleLifecycle("logs")} disabled={Boolean(busy) || isRunningTask}>
                      <FileText size={12} /> 后端日志
                    </button>
                  </div>
                </div>
              </div>

              {renderPreflightBanner()}

              {/* Split View: Left 8-Step Stepper / Right Dark Terminal */}
              <div className="va-dm-split">
                <div className="va-dm-split-left">
                  {activeTask ? (
                    <div className="va-dm-progress-card">
                      <div className="va-dm-progress-head">
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>
                              总进度 {activeTask.overall_progress_pct}%
                            </span>
                            <span style={{ fontSize: 12, color: "#64748B" }}>
                              步骤 {activeTask.current_step_index}/{activeTask.total_steps}
                            </span>
                            <span className="va-dm-pill" style={{ background: taskStatusInfo.bg, color: taskStatusInfo.color }}>
                              {taskStatusInfo.label}
                            </span>
                          </div>
                          <span style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                            耗时 {fmtDuration(activeTask.elapsed_sec)} · {activeTask.task_id}
                          </span>
                        </div>

                        <div className="va-dm-progress-bar">
                          <div
                            className="va-dm-progress-fill"
                            style={{
                              width: `${Math.max(0, Math.min(100, activeTask.overall_progress_pct))}%`,
                              background:
                                activeTask.status === "failed"
                                  ? "#DC2626"
                                  : activeTask.status === "succeeded"
                                    ? "#059669"
                                    : "linear-gradient(90deg, #4338CA, #2563EB)"
                            }}
                          />
                        </div>

                        {activeTask.error_message && (
                          <div className="va-dm-error-box">
                            <div className="va-dm-error-head">
                              <span className="va-dm-error-title">
                                <XCircle size={14} /> 执行报错详情
                              </span>
                              <div className="va-dm-error-actions">
                                <button
                                  type="button"
                                  className="va-dm-error-mini-btn"
                                  onClick={() => void copyText(activeTask.error_message || "", "已复制报错信息")}
                                >
                                  <Copy size={11} /> 复制报错
                                </button>
                                <button
                                  type="button"
                                  className="va-dm-error-mini-btn"
                                  onClick={() => {
                                    setStepFilter("all");
                                    setErrorsOnly(true);
                                  }}
                                >
                                  <Terminal size={11} /> 定位异常日志
                                </button>
                              </div>
                            </div>
                            <pre className="va-dm-error-detail">{activeTask.error_message}</pre>
                          </div>
                        )}
                      </div>

                      <div>
                        {stepGroups.map((grp) => (
                          <React.Fragment key={grp.stage}>
                            <div className="va-dm-stage-hdr">{grp.stage}</div>
                            {grp.items.map((st) => {
                              const selected = stepFilter === st.step_key;
                              const sm = st.sub_metrics;
                              return (
                                <div
                                  key={st.step_key}
                                  className={`va-dm-step-row ${selected ? "selected" : ""} ${st.status === "failed" ? "failed" : ""}`}
                                  onClick={() => setStepFilter(selected ? "all" : st.step_key)}
                                  title="点击仅查看该步骤日志"
                                >
                                  <div className="va-dm-step-top">
                                    <div className="va-dm-step-main">
                                      {st.status === "done" && <CheckCircle2 size={15} color="#059669" style={{ flexShrink: 0 }} />}
                                      {st.status === "running" && <Loader2 size={15} color="#4338CA" className="va-dm-spin" style={{ flexShrink: 0 }} />}
                                      {st.status === "failed" && <XCircle size={15} color="#DC2626" style={{ flexShrink: 0 }} />}
                                      {(st.status === "pending" || st.status === "skipped") && (
                                        <Circle size={15} color="#94A3B8" style={{ flexShrink: 0 }} />
                                      )}
                                      <span className="va-dm-step-idx">
                                        {String(st.step_index).padStart(2, "0")}
                                      </span>
                                      <span className="va-dm-step-title">{st.title}</span>
                                    </div>
                                    <span className="va-dm-step-dur">
                                      {st.duration_sec > 0 ? fmtDuration(st.duration_sec) : "—"}
                                    </span>
                                  </div>

                                  {st.summary && (
                                    <div className={`va-dm-step-summary ${st.status === "failed" ? "err" : ""}`}>
                                      {st.summary}
                                    </div>
                                  )}

                                  {sm && sm.total_bytes && sm.total_bytes > 0 && st.status === "running" && (
                                    <div style={{ paddingLeft: 23, display: "flex", alignItems: "center", gap: 8, fontSize: 11, color: "#475569" }}>
                                      <div style={{ flex: 1, height: 5, borderRadius: 99, background: "#E2E8F0", overflow: "hidden" }}>
                                        <div style={{ width: `${st.progress_pct}%`, height: "100%", background: "#4338CA" }} />
                                      </div>
                                      <span style={{ fontFamily: "ui-monospace, monospace" }}>
                                        {fmtBytesMB(sm.transferred_bytes)} / {fmtBytesMB(sm.total_bytes)}
                                        {sm.speed_kbps ? ` · ${sm.speed_kbps} KB/s` : ""}
                                      </span>
                                    </div>
                                  )}

                                  {sm && sm.containers && sm.containers.length > 0 && (
                                    <div className="va-dm-step-chips">
                                      {sm.containers.map((c, idx) => {
                                        const ok = isContainerUp(c);
                                        return (
                                          <span
                                            key={`${c.service}-${idx}`}
                                            className="va-dm-pill"
                                            style={{
                                              fontSize: 10.5,
                                              padding: "1px 7px",
                                              background: ok ? "#ECFDF5" : "#FFFBEB",
                                              color: ok ? "#047857" : "#B45309"
                                            }}
                                          >
                                            {c.service}: {c.state || c.status}
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div
                      className="va-dm-section-card"
                      style={{ alignItems: "center", justifyContent: "center", textAlign: "center", padding: "54px 24px", flex: 1 }}
                    >
                      <div className="va-dm-brand-icon" style={{ width: 48, height: 48, opacity: 0.92 }}>
                        <Rocket size={22} />
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A", marginTop: 4 }}>
                        尚未发起远程部署任务
                      </div>
                      <div style={{ fontSize: 12.5, color: "#64748B", maxWidth: 380, lineHeight: 1.6 }}>
                        请先确认「主机与部署配置」中的 SSH、目录与回调地址正确无误，然后点击上方「一键部署全套环境」，总院将自动按两拍式流程完成安装并实时展示 8 步进度。
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 6 }}>
                        <button type="button" className="btn btn-sm" onClick={() => setActiveTab("config")}>
                          <Sliders size={13} /> 检查配置
                        </button>
                        <button type="button" className="va-dm-deploy-btn" style={{ height: 30, padding: "0 12px" }} onClick={() => void handleDeploy()}>
                          <Rocket size={13} /> 立即部署
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Right Pane: Dark Diagnostic Terminal */}
                <div className="va-dm-split-right">
                  <div className="va-dm-terminal-card">
                    <div className="va-dm-terminal-bar">
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Terminal size={13} color="#818CF8" />
                        诊断终端
                        {stepFilter !== "all" && (
                          <span style={{ fontSize: 10.5, padding: "1px 6px", borderRadius: 4, background: "#312E81", color: "#C7D2FE" }}>
                            {stepFilter}
                          </span>
                        )}
                      </span>
                      <div className="va-dm-terminal-tools">
                        {activeTask && (
                          <>
                            <select
                              className="va-dm-select-sm"
                              style={{ maxWidth: 148 }}
                              value={stepFilter}
                              onChange={(e) => setStepFilter(e.target.value)}
                            >
                              <option value="all">全部步骤</option>
                              {(activeTask.steps || []).map((st) => (
                                <option key={st.step_key} value={st.step_key}>
                                  {String(st.step_index).padStart(2, "0")} {st.title}
                                </option>
                              ))}
                            </select>
                            <label style={{ fontSize: 11, color: "#CBD5E1", display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                              <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} />
                              仅异常
                            </label>
                          </>
                        )}
                        <button type="button" className="va-dm-term-btn" onClick={() => void copyText(displayedLogText, "已复制终端日志")}>
                          <Copy size={11} /> 复制
                        </button>
                        <button type="button" className="va-dm-term-btn" onClick={downloadLog}>
                          <Download size={11} /> 下载
                        </button>
                      </div>
                    </div>

                    <div className="va-dm-terminal-body">
                      {activeTask && taskLogs.length > 0 ? (
                        filteredTaskLogs.length > 0 ? (
                          filteredTaskLogs.map((ln) => {
                            const tsShort = ln.ts ? ln.ts.slice(11, 19) : "";
                            const lvlClass =
                              ln.level === "ERROR"
                                ? "va-dm-log-error"
                                : ln.level === "WARN"
                                  ? "va-dm-log-warn"
                                  : "va-dm-log-info";
                            return (
                              <div key={ln.seq} className={`va-dm-log-line ${lvlClass}`}>
                                {tsShort && <span className="va-dm-log-ts">{tsShort}</span>}
                                <span className="va-dm-log-key">[{ln.step_key}]</span>
                                <span>{ln.text}</span>
                              </div>
                            );
                          })
                        ) : (
                          <div style={{ color: "#64748B" }}>当前筛选条件下暂无日志</div>
                        )
                      ) : (
                        <div className="va-dm-log-line va-dm-log-info">{logText || "等待执行指令..."}</div>
                      )}
                      <div ref={termEndRef} />
                    </div>
                  </div>
                </div>
              </div>

              {/* Container Runtime Table */}
              <div className="va-dm-table-wrap">
                <div style={{ padding: "10px 14px", borderBottom: "1px solid #E2E8F0", display: "flex", alignItems: "center", justifyContent: "space-between", background: "#FFFFFF" }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                    远端容器运行清单
                  </span>
                  <span style={{ fontSize: 11.5, color: "#64748B" }}>
                    共 {containers.length} 个 · {runningContainerCount} 运行中
                  </span>
                </div>
                <div style={{ overflowX: "auto" }}>
                  <table className="va-dm-table">
                    <thead>
                      <tr>
                        <th>服务名</th>
                        <th>容器名</th>
                        <th>状态</th>
                        <th>运行详情</th>
                      </tr>
                    </thead>
                    <tbody>
                      {containers.map((c, idx) => {
                        const ok = isContainerUp(c);
                        return (
                          <tr key={`${c.service}-${idx}`}>
                            <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>{c.service || "—"}</td>
                            <td style={{ fontFamily: "ui-monospace, monospace", color: "#475569" }}>{c.name || "—"}</td>
                            <td>
                              <span
                                className="va-dm-pill"
                                style={{
                                  fontSize: 10.5,
                                  padding: "1px 7px",
                                  background: ok ? "#ECFDF5" : "#FEF2F2",
                                  color: ok ? "#047857" : "#B91C1C"
                                }}
                              >
                                {c.state || "unknown"}
                              </span>
                            </td>
                            <td style={{ color: "#64748B" }}>{c.status || "—"}</td>
                          </tr>
                        );
                      })}
                      {containers.length === 0 && (
                        <tr>
                          <td colSpan={4} style={{ padding: 18, textAlign: "center", color: "#94A3B8" }}>
                            暂无容器状态记录，部署后或点击「刷新状态」获取实时列表
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ==================== TAB 2: CONFIG ==================== */}
          {activeTab === "config" && (
            <>
              {renderPreflightBanner()}

              {/* Card A: Host & SSH Auth */}
              <div className="va-dm-section-card">
                <div className="va-dm-section-hdr">
                  <div className="va-dm-section-title-wrap">
                    <span className="va-dm-section-icon"><KeyRound size={15} /></span>
                    <div>
                      <div className="va-dm-section-title">主机连接与 SSH 认证</div>
                      <div className="va-dm-section-sub">所有 SSH 凭据与 sudo 密码均经 Fernet 加密存储，页面留空保存不会覆盖已有密钥</div>
                    </div>
                  </div>
                  <div className="va-dm-seg">
                    <button
                      type="button"
                      className={`va-dm-seg-btn ${!useKeyAuth ? "active" : ""}`}
                      onClick={() => setUseKeyAuth(false)}
                    >
                      密码认证 {meta?.has_ssh_password && <span style={{ color: "#059669" }}>●</span>}
                    </button>
                    <button
                      type="button"
                      className={`va-dm-seg-btn ${useKeyAuth ? "active" : ""}`}
                      onClick={() => setUseKeyAuth(true)}
                    >
                      私钥认证 {meta?.has_ssh_private_key && <span style={{ color: "#059669" }}>●</span>}
                    </button>
                  </div>
                </div>

                <div className="va-dm-grid-4">
                  <label className="va-dm-field">
                    <span className="va-dm-label">目标主机 IP / 域名</span>
                    <input className="va-dm-input va-dm-input-mono" placeholder="如 192.168.10.25" value={form.ssh_host} onChange={(e) => setForm({ ...form, ssh_host: e.target.value })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">SSH 端口</span>
                    <input className="va-dm-input va-dm-input-mono" value={form.ssh_port} onChange={(e) => setForm({ ...form, ssh_port: e.target.value.replace(/\D+/g, "").slice(0, 5) })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">SSH 账号</span>
                    <input className="va-dm-input va-dm-input-mono" placeholder="root" value={form.ssh_username} onChange={(e) => setForm({ ...form, ssh_username: e.target.value })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">目标软件版本</span>
                    <input
                      className="va-dm-input va-dm-input-mono"
                      placeholder="1.0.1"
                      value={form.target_app_version}
                      onChange={(e) => {
                        const nextVer = e.target.value;
                        const cleanVer = nextVer.trim();
                        setForm((prev) => ({
                          ...prev,
                          target_app_version: nextVer,
                          api_image:
                            cleanVer && (!prev.api_image.trim() || /^vigilagent-api:/.test(prev.api_image.trim()))
                              ? `vigilagent-api:${cleanVer}`
                              : prev.api_image,
                          web_image:
                            cleanVer && (!prev.web_image.trim() || /^vigilagent-web:/.test(prev.web_image.trim()))
                              ? `vigilagent-web:${cleanVer}`
                              : prev.web_image
                        }));
                      }}
                    />
                  </label>
                </div>

                <div className="va-dm-grid-2">
                  <label className="va-dm-field">
                    <span className="va-dm-label">
                      {!useKeyAuth ? "SSH 登录密码" : "SSH PEM 私钥"}
                      {!useKeyAuth && meta?.has_ssh_password && <span className="va-dm-pill" style={{ background: "#ECFDF5", color: "#047857", fontSize: 10 }}>已加密保存</span>}
                      {useKeyAuth && meta?.has_ssh_private_key && <span className="va-dm-pill" style={{ background: "#ECFDF5", color: "#047857", fontSize: 10 }}>已加密保存</span>}
                    </span>
                    {!useKeyAuth ? (
                      <input
                        className="va-dm-input"
                        type="password"
                        autoComplete="new-password"
                        placeholder={meta?.has_ssh_password ? "留空则保留已加密保存的 SSH 密码" : "请输入 SSH 密码"}
                        value={form.ssh_password}
                        onChange={(e) => setForm({ ...form, ssh_password: e.target.value })}
                      />
                    ) : (
                      <textarea
                        className="va-dm-textarea"
                        rows={2}
                        placeholder={meta?.has_ssh_private_key ? "留空则保留已加密保存的 SSH 私钥" : "粘贴 RSA/Ed25519/ECDSA PEM 私钥"}
                        value={form.ssh_private_key}
                        onChange={(e) => setForm({ ...form, ssh_private_key: e.target.value })}
                      />
                    )}
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">
                      sudo 提权密码
                      <span className="va-dm-label-hint">（非 root 可选）</span>
                      {meta?.has_sudo_password && <span className="va-dm-pill" style={{ background: "#ECFDF5", color: "#047857", fontSize: 10 }}>已存</span>}
                    </span>
                    <input
                      className="va-dm-input"
                      type="password"
                      autoComplete="new-password"
                      placeholder="留空默认复用 SSH 密码"
                      value={form.sudo_password}
                      onChange={(e) => setForm({ ...form, sudo_password: e.target.value })}
                    />
                  </label>
                </div>
              </div>

              {/* Card B: Directories, Ports & Bootstrap Admin */}
              <div className="va-dm-section-card">
                <div className="va-dm-section-hdr">
                  <div className="va-dm-section-title-wrap">
                    <span className="va-dm-section-icon"><FolderOpen size={15} /></span>
                    <div>
                      <div className="va-dm-section-title">目录路径、端口与初始管理员</div>
                      <div className="va-dm-section-sub">所有组件持久化数据与 Docker 引擎目录统一解耦至 /data 分区</div>
                    </div>
                  </div>
                </div>

                <div className="va-dm-grid-3">
                  <label className="va-dm-field">
                    <span className="va-dm-label">编排配置目录 <span className="va-dm-label-hint">deploy_dir</span></span>
                    <input className="va-dm-input va-dm-input-mono" value={form.deploy_dir} onChange={(e) => setForm({ ...form, deploy_dir: e.target.value })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">组件数据根目录 <span className="va-dm-label-hint">data_root_dir</span></span>
                    <input className="va-dm-input va-dm-input-mono" value={form.data_root_dir} onChange={(e) => setForm({ ...form, data_root_dir: e.target.value })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">Docker 引擎目录 <span className="va-dm-label-hint">docker_data_root</span></span>
                    <input className="va-dm-input va-dm-input-mono" value={form.docker_data_root} onChange={(e) => setForm({ ...form, docker_data_root: e.target.value })} />
                  </label>
                </div>

                <div className="va-dm-grid-5">
                  <label className="va-dm-field">
                    <span className="va-dm-label">API 端口</span>
                    <input className="va-dm-input va-dm-input-mono" value={form.api_port} onChange={(e) => setForm({ ...form, api_port: e.target.value.replace(/\D+/g, "").slice(0, 5) })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">Web 端口</span>
                    <input className="va-dm-input va-dm-input-mono" value={form.web_port} onChange={(e) => setForm({ ...form, web_port: e.target.value.replace(/\D+/g, "").slice(0, 5) })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">总院回调地址 <span className="va-dm-label-hint">分院可达</span></span>
                    <input className="va-dm-input va-dm-input-mono" placeholder="http://192.168.10.10:8090" value={form.hub_public_url} onChange={(e) => setForm({ ...form, hub_public_url: e.target.value })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">初始管理员账号</span>
                    <input className="va-dm-input va-dm-input-mono" value={form.bootstrap_admin_username} onChange={(e) => setForm({ ...form, bootstrap_admin_username: e.target.value })} />
                  </label>
                  <label className="va-dm-field">
                    <span className="va-dm-label">管理员密码</span>
                    <input className="va-dm-input" type="password" autoComplete="new-password" placeholder="留空自动生成/不覆盖" value={form.bootstrap_admin_password} onChange={(e) => setForm({ ...form, bootstrap_admin_password: e.target.value })} />
                  </label>
                </div>
              </div>

              {/* Card C: Profile & Runtime Policies */}
              <div className="va-dm-section-card">
                <div className="va-dm-section-hdr">
                  <div className="va-dm-section-title-wrap">
                    <span className="va-dm-section-icon"><Layers size={15} /></span>
                    <div>
                      <div className="va-dm-section-title">环境规格与运行策略</div>
                      <div className="va-dm-section-sub">按目标医院硬件资源与合规要求选择部署规格及自动化行为</div>
                    </div>
                  </div>
                </div>

                <div className="va-dm-grid-2">
                  {([
                    {
                      key: "full" as FedDeployProfile,
                      title: "完整全依赖环境（推荐）",
                      badge: "full",
                      desc: "托管或复用 PG16 + Redis7 + MinIO + Etcd + Milvus + 全套 Workers + Nginx 前端"
                    },
                    {
                      key: "lite" as FedDeployProfile,
                      title: "轻量核心环境",
                      badge: "lite",
                      desc: "仅 PG16 + Redis7 + MinIO + 核心 API/HIS/定时/Web（关闭 Etcd/Milvus/AI Worker）"
                    }
                  ]).map((item) => {
                    const active = form.deploy_profile === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={`va-dm-profile-card ${active ? "active" : ""}`}
                        onClick={() => applyProfile(item.key)}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span style={{ fontSize: 13, fontWeight: 700, color: active ? "#3730A3" : "#0F172A" }}>{item.title}</span>
                          <span
                            className="va-dm-pill"
                            style={{
                              fontSize: 10,
                              background: active ? "#C7D2FE" : "#F1F5F9",
                              color: active ? "#3730A3" : "#475569"
                            }}
                          >
                            {item.badge}
                          </span>
                        </div>
                        <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4, lineHeight: 1.45 }}>{item.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div style={{ marginTop: 12, padding: "10px 12px", borderRadius: 10, border: "1px solid #E2E8F0", background: "#F8FAFC", display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div>
                      <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                        初始基础数据策略（步骤 7）
                      </div>
                      <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                        {form.seed_profile === "auto"
                          ? node.management_mode === "delegated"
                            ? "当前节点为托管模式，自动解析为纯空库（规则与数据集全空，由总院按需下发）"
                            : "当前节点为自管模式，自动解析为全量导入内置基础数据"
                          : form.seed_profile === "empty"
                          ? "仅初始化表结构、角色权限与管理员账号，规则、数据集、国标目录与 Wiki 全部留空"
                          : form.seed_profile === "catalog_only"
                          ? "仅预置国家标准目录与 DRG 编码库，规则与数据集保持为空"
                          : "导入全量内置规则、数据集、国标目录、DRG 与政策 Wiki"}
                      </div>
                    </div>
                    <div className="va-dm-seg">
                      {([
                        { key: "auto" as FedSeedProfile, label: "自动按模式" },
                        { key: "empty" as FedSeedProfile, label: "纯空库" },
                        { key: "catalog_only" as FedSeedProfile, label: "仅国标/DRG" },
                        { key: "full" as FedSeedProfile, label: "全量数据" }
                      ]).map((sp) => (
                        <button
                          key={sp.key}
                          type="button"
                          className={`va-dm-seg-btn ${form.seed_profile === sp.key ? "active" : ""}`}
                          onClick={() => setForm({ ...form, seed_profile: sp.key })}
                        >
                          {sp.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="va-dm-toggle-grid">
                  {[
                    {
                      checked: form.auto_install_docker,
                      title: "自动安装 Docker / Compose",
                      desc: "裸机缺运行时优先使用离线包安装",
                      onChange: (v: boolean) => setForm({ ...form, auto_install_docker: v })
                    },
                    {
                      checked: form.offline_only,
                      title: "纯离线模式",
                      desc: "禁止访问外网安装 Docker 运行时",
                      onChange: (v: boolean) => setForm({ ...form, offline_only: v })
                    },
                    {
                      checked: form.auto_open_firewall,
                      title: `自动放行端口 (${form.api_port}/${form.web_port})`,
                      desc: "兼容 firewalld 与 ufw",
                      onChange: (v: boolean) => setForm({ ...form, auto_open_firewall: v })
                    },
                    {
                      checked: form.enable_ai_worker,
                      title: "启用 AI Worker",
                      desc: "支持异步文档向量化与智审队列",
                      onChange: (v: boolean) => setForm({ ...form, enable_ai_worker: v })
                    },
                    {
                      checked: form.allow_delegated_manage,
                      title: "允许总院远程代管",
                      desc: "授权牵头总院远程维护基础配置",
                      onChange: (v: boolean) => setForm({ ...form, allow_delegated_manage: v })
                    }
                  ].map((opt) => (
                    <label key={opt.title} className={`va-dm-toggle-item ${opt.checked ? "checked" : ""}`}>
                      <input
                        type="checkbox"
                        checked={opt.checked}
                        onChange={(e) => opt.onChange(e.target.checked)}
                        style={{ marginTop: 2 }}
                      />
                      <div>
                        <div className="va-dm-toggle-title">{opt.title}</div>
                        <div className="va-dm-toggle-desc">{opt.desc}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Card D: Middleware Strategy (Segmented Controls - Zero Clipping!) */}
              <div className="va-dm-section-card">
                <div className="va-dm-section-hdr">
                  <div className="va-dm-section-title-wrap">
                    <span className="va-dm-section-icon"><Database size={15} /></span>
                    <div>
                      <div className="va-dm-section-title">中间件托管与复用策略</div>
                      <div className="va-dm-section-sub">支持逐项切换「容器托管」或「复用已有中间件」，外部模式下自动跳过对应容器与离线包传输</div>
                    </div>
                  </div>
                  <span className="va-dm-pill" style={{ background: externalCount > 0 ? "#EEF2FF" : "#F1F5F9", color: externalCount > 0 ? "#4338CA" : "#475569" }}>
                    PG {mwModeLabel(form.pg_mode)} · Redis {mwModeLabel(form.redis_mode)} · MinIO {mwModeLabel(form.minio_mode)} · Milvus {mwModeLabel(form.milvus_mode)}
                  </span>
                </div>

                {loopbackAlerts.length > 0 && (
                  <div style={{ padding: "8px 12px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FCD34D", color: "#92400E", fontSize: 12, display: "flex", alignItems: "center", gap: 7 }}>
                    <AlertTriangle size={15} />
                    红线提醒：{loopbackAlerts.join("、")} 含 127.0.0.1/localhost，容器内无法通过回环访问宿主机，请改填宿主机局域网 IP！
                  </div>
                )}

                <div className="va-dm-mw-grid">
                  {/* PostgreSQL */}
                  <div className={`va-dm-mw-card ${form.pg_mode === "external" ? "external" : ""}`}>
                    <div className="va-dm-mw-head">
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>PostgreSQL 16</span>
                      <div className="va-dm-seg">
                        <button type="button" className={`va-dm-seg-btn ${form.pg_mode === "managed" ? "active" : ""}`} onClick={() => setForm({ ...form, pg_mode: "managed" })}>容器托管</button>
                        <button type="button" className={`va-dm-seg-btn ${form.pg_mode === "external" ? "active" : ""}`} onClick={() => setForm({ ...form, pg_mode: "external" })}>复用外部</button>
                      </div>
                    </div>
                    {form.pg_mode === "external" ? (
                      <input
                        className="va-dm-input va-dm-input-mono"
                        type="password"
                        placeholder={meta?.has_external_pg_dsn ? "留空保留已加密 DSN" : "postgresql+asyncpg://user:pass@IP:5432/vigilagent"}
                        value={form.external_pg_dsn}
                        onChange={(e) => setForm({ ...form, external_pg_dsn: e.target.value })}
                      />
                    ) : (
                      <div style={{ fontSize: 11.5, color: "#64748B" }}>
                        自动拉起独立容器，数据挂载至 <code>{form.data_root_dir}/postgres</code>
                      </div>
                    )}
                  </div>

                  {/* Redis */}
                  <div className={`va-dm-mw-card ${form.redis_mode === "external" ? "external" : ""}`}>
                    <div className="va-dm-mw-head">
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>Redis 7</span>
                      <div className="va-dm-seg">
                        <button type="button" className={`va-dm-seg-btn ${form.redis_mode === "managed" ? "active" : ""}`} onClick={() => setForm({ ...form, redis_mode: "managed" })}>容器托管</button>
                        <button type="button" className={`va-dm-seg-btn ${form.redis_mode === "external" ? "active" : ""}`} onClick={() => setForm({ ...form, redis_mode: "external" })}>复用外部</button>
                      </div>
                    </div>
                    {form.redis_mode === "external" ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                        <input
                          className="va-dm-input va-dm-input-mono"
                          type="password"
                          placeholder={meta?.has_external_redis_cache_url ? "留空保留缓存 Redis URL" : "缓存: redis://:pass@IP:6379/6"}
                          value={form.external_redis_cache_url}
                          onChange={(e) => setForm({ ...form, external_redis_cache_url: e.target.value })}
                        />
                        <input
                          className="va-dm-input va-dm-input-mono"
                          type="password"
                          placeholder={meta?.has_external_redis_queue_url ? "留空保留队列 Redis URL" : "队列(可同上): redis://:pass@IP:6379/7"}
                          value={form.external_redis_queue_url}
                          onChange={(e) => setForm({ ...form, external_redis_queue_url: e.target.value })}
                        />
                      </div>
                    ) : (
                      <div style={{ fontSize: 11.5, color: "#64748B" }}>
                        自动拉起独立容器，数据挂载至 <code>{form.data_root_dir}/redis</code>
                      </div>
                    )}
                  </div>

                  {/* MinIO */}
                  <div className={`va-dm-mw-card ${form.minio_mode === "external" ? "external" : ""}`}>
                    <div className="va-dm-mw-head">
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>MinIO 对象存储</span>
                      <div className="va-dm-seg">
                        <button type="button" className={`va-dm-seg-btn ${form.minio_mode === "managed" ? "active" : ""}`} onClick={() => setForm({ ...form, minio_mode: "managed" })}>容器托管</button>
                        <button type="button" className={`va-dm-seg-btn ${form.minio_mode === "external" ? "active" : ""}`} onClick={() => setForm({ ...form, minio_mode: "external" })}>复用外部</button>
                        {form.milvus_mode !== "managed" && (
                          <button type="button" className={`va-dm-seg-btn ${form.minio_mode === "disabled" ? "active-muted" : ""}`} onClick={() => setForm({ ...form, minio_mode: "disabled" })}>不启用</button>
                        )}
                      </div>
                    </div>
                    {form.minio_mode === "external" ? (
                      <div className="va-dm-grid-2" style={{ gap: 7 }}>
                        <input className="va-dm-input va-dm-input-mono" placeholder="IP:9000" value={form.external_minio_endpoint} onChange={(e) => setForm({ ...form, external_minio_endpoint: e.target.value })} />
                        <input className="va-dm-input va-dm-input-mono" placeholder="Bucket (vigilagent-docs)" value={form.external_minio_bucket} onChange={(e) => setForm({ ...form, external_minio_bucket: e.target.value })} />
                        <input className="va-dm-input va-dm-input-mono" placeholder="Access Key" value={form.external_minio_access_key} onChange={(e) => setForm({ ...form, external_minio_access_key: e.target.value })} />
                        <input className="va-dm-input" type="password" placeholder={meta?.has_external_minio_secret_key ? "留空保留 Secret Key" : "Secret Key"} value={form.external_minio_secret_key} onChange={(e) => setForm({ ...form, external_minio_secret_key: e.target.value })} />
                      </div>
                    ) : (
                      <div style={{ fontSize: 11.5, color: "#64748B" }}>
                        {form.minio_mode === "disabled"
                          ? "已关闭（仅在 Milvus 非托管时允许关闭）"
                          : `自动拉起并初始化 Bucket，数据挂载至 ${form.data_root_dir}/minio`}
                      </div>
                    )}
                  </div>

                  {/* Etcd + Milvus */}
                  <div className={`va-dm-mw-card ${form.milvus_mode === "external" ? "external" : ""}`}>
                    <div className="va-dm-mw-head">
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>Etcd + Milvus 向量库</span>
                      <div className="va-dm-seg">
                        <button
                          type="button"
                          className={`va-dm-seg-btn ${form.milvus_mode === "managed" ? "active" : ""}`}
                          onClick={() =>
                            setForm({
                              ...form,
                              milvus_mode: "managed",
                              minio_mode: form.minio_mode === "disabled" ? "managed" : form.minio_mode
                            })
                          }
                        >
                          容器托管
                        </button>
                        <button type="button" className={`va-dm-seg-btn ${form.milvus_mode === "external" ? "active" : ""}`} onClick={() => setForm({ ...form, milvus_mode: "external" })}>复用外部</button>
                        <button type="button" className={`va-dm-seg-btn ${form.milvus_mode === "disabled" ? "active-muted" : ""}`} onClick={() => setForm({ ...form, milvus_mode: "disabled" })}>不启用</button>
                      </div>
                    </div>
                    {form.milvus_mode === "external" ? (
                      <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 7 }}>
                        <input className="va-dm-input va-dm-input-mono" placeholder="http://IP:19530" value={form.external_milvus_uri} onChange={(e) => setForm({ ...form, external_milvus_uri: e.target.value })} />
                        <input className="va-dm-input va-dm-input-mono" placeholder="DB (vigilagent)" value={form.external_milvus_db} onChange={(e) => setForm({ ...form, external_milvus_db: e.target.value })} />
                        <input className="va-dm-input" style={{ gridColumn: "1 / -1" }} type="password" placeholder={meta?.has_external_milvus_token ? "留空保留 Token" : "Token（选填）"} value={form.external_milvus_token} onChange={(e) => setForm({ ...form, external_milvus_token: e.target.value })} />
                      </div>
                    ) : (
                      <div style={{ fontSize: 11.5, color: "#64748B" }}>
                        {form.milvus_mode === "disabled"
                          ? "已关闭（轻量核心模式仅保留确定性规则审方）"
                          : `自动拉起 Etcd 与 Milvus Standalone，数据挂载至 ${form.data_root_dir}/milvus`}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Card E: Collapsible Advanced Settings */}
              <div className="va-dm-section-card" style={{ padding: "12px 16px" }}>
                <button
                  type="button"
                  onClick={() => setAdvancedOpen((v) => !v)}
                  style={{ background: "none", border: "none", padding: 0, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", textAlign: "left" }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 13, fontWeight: 700, color: "#4338CA" }}>
                    {advancedOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                    <HardDrive size={14} />
                    高级设置：镜像标签与离线制品源覆盖
                  </span>
                  <span style={{ fontSize: 11.5, color: "#64748B" }}>
                    留空时自动使用总院 <code>/data/vigilagent/releases/{form.target_app_version || "1.0.1"}/</code> 离线制品仓
                  </span>
                </button>
                {advancedOpen && (
                  <div className="va-dm-grid-2" style={{ marginTop: 12 }}>
                    <label className="va-dm-field">
                      <span className="va-dm-label">总院离线镜像包路径 <span className="va-dm-label-hint">.tar</span></span>
                      <input className="va-dm-input va-dm-input-mono" placeholder="留空自动发现 /data/vigilagent/releases/<版本>/images/" value={form.offline_tar_path} onChange={(e) => setForm({ ...form, offline_tar_path: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">总院离线 Docker+Compose 包 <span className="va-dm-label-hint">.tgz</span></span>
                      <input className="va-dm-input va-dm-input-mono" placeholder="留空自动发现 /data/vigilagent/releases/<版本>/runtime/" value={form.offline_docker_tgz_path} onChange={(e) => setForm({ ...form, offline_docker_tgz_path: e.target.value })} />
                    </label>
                    <label className="va-dm-field" style={{ gridColumn: "1 / -1" }}>
                      <span className="va-dm-label">内网 HTTP 只读制品地址 <span className="va-dm-label-hint">选填，优先于 SFTP</span></span>
                      <input className="va-dm-input va-dm-input-mono" placeholder="如 http://192.168.10.10:9080/bundles" value={form.bundle_download_base_url} onChange={(e) => setForm({ ...form, bundle_download_base_url: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">后端镜像 <span className="va-dm-label-hint">api_image</span></span>
                      <input className="va-dm-input va-dm-input-mono" value={form.api_image} onChange={(e) => setForm({ ...form, api_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">前端镜像 <span className="va-dm-label-hint">web_image</span></span>
                      <input className="va-dm-input va-dm-input-mono" value={form.web_image} onChange={(e) => setForm({ ...form, web_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">PostgreSQL 镜像</span>
                      <input className="va-dm-input va-dm-input-mono" value={form.pg_image} onChange={(e) => setForm({ ...form, pg_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">Redis 镜像</span>
                      <input className="va-dm-input va-dm-input-mono" value={form.redis_image} onChange={(e) => setForm({ ...form, redis_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">MinIO 镜像</span>
                      <input className="va-dm-input va-dm-input-mono" value={form.minio_image} onChange={(e) => setForm({ ...form, minio_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">MinIO Client (mc) 镜像</span>
                      <input className="va-dm-input va-dm-input-mono" value={form.mc_image} onChange={(e) => setForm({ ...form, mc_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">Etcd 镜像</span>
                      <input className="va-dm-input va-dm-input-mono" value={form.etcd_image} onChange={(e) => setForm({ ...form, etcd_image: e.target.value })} />
                    </label>
                    <label className="va-dm-field">
                      <span className="va-dm-label">Milvus 镜像</span>
                      <input className="va-dm-input va-dm-input-mono" value={form.milvus_image} onChange={(e) => setForm({ ...form, milvus_image: e.target.value })} />
                    </label>
                  </div>
                )}
              </div>
            </>
          )}

          {/* ==================== TAB 3: RELEASE ==================== */}
          {activeTab === "release" && (
            <>
              <div className="va-dm-kpi-strip" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><Package size={12} /> 当前运行版本</div>
                  <div className="va-dm-kpi-value" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {currentVersionLabel === "未记录" ? "未记录" : `v${currentVersionLabel.replace(/^v/i, "")}`}
                  </div>
                  <div className="va-dm-kpi-sub">成功部署或升级后自动更新</div>
                </div>
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><RotateCcw size={12} /> 可回滚上一版本</div>
                  <div className="va-dm-kpi-value" style={{ fontFamily: "ui-monospace, monospace" }}>
                    {meta?.previous_software_version ? `v${meta.previous_software_version.replace(/^v/i, "")}` : "暂无"}
                  </div>
                  <div className="va-dm-kpi-sub">
                    {meta?.previous_software_version ? "支持一键回退应用镜像" : "首次升级后生成回滚点"}
                  </div>
                </div>
                <div className="va-dm-kpi-card">
                  <div className="va-dm-kpi-label"><ArrowUpCircle size={12} /> 节点目标版本配置</div>
                  <div className="va-dm-kpi-value" style={{ fontFamily: "ui-monospace, monospace" }}>
                    v{(form.target_app_version || "1.0.1").replace(/^v/i, "")}
                  </div>
                  <div className="va-dm-kpi-sub">用于首次部署与离线制品发现</div>
                </div>
              </div>

              <div className="va-dm-section-card">
                <div className="va-dm-section-hdr">
                  <div className="va-dm-section-title-wrap">
                    <span className="va-dm-section-icon"><ArrowUpCircle size={15} /></span>
                    <div>
                      <div className="va-dm-section-title">在线应用层升级（中间件零重启）</div>
                      <div className="va-dm-section-sub">升级前自动执行 PG 逻辑备份，仅重建 API/Worker/Web 容器，不影响 PG/Redis/MinIO/Milvus</div>
                    </div>
                  </div>
                  <label style={{ fontSize: 12, color: "#334155", display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                    <input type="checkbox" checked={autoRollbackOnFail} onChange={(e) => setAutoRollbackOnFail(e.target.checked)} />
                    升级失败自动回滚
                  </label>
                </div>

                {swReleases.length > 0 ? (
                  <>
                    <div className="va-dm-release-grid">
                      {swReleases.map((rel) => {
                        const active = upgradeTargetVer === rel.version;
                        return (
                          <button
                            key={rel.version}
                            type="button"
                            className={`va-dm-release-card ${active ? "active" : ""}`}
                            onClick={() => setUpgradeTargetVer(rel.version)}
                          >
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                              <span style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A", fontFamily: "ui-monospace, monospace" }}>
                                v{rel.version.replace(/^v/i, "")}
                              </span>
                              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                                <span className="va-dm-chip">{rel.arch}</span>
                                <span
                                  className="va-dm-pill"
                                  style={{
                                    fontSize: 10.5,
                                    background: rel.rollback_safe ? "#ECFDF5" : "#FFFBEB",
                                    color: rel.rollback_safe ? "#047857" : "#B45309"
                                  }}
                                >
                                  {rel.rollback_safe ? "可安全回滚" : "不可逆迁移"}
                                </span>
                              </div>
                            </div>
                            <div style={{ fontSize: 11.5, color: "#64748B", lineHeight: 1.5 }}>
                              {rel.release_notes || "未填写发布说明"}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                      <button
                        type="button"
                        className="va-dm-deploy-btn"
                        onClick={() => void handleSoftwareUpgrade()}
                        disabled={Boolean(busy) || isRunningTask || !upgradeTargetVer}
                      >
                        <ArrowUpCircle size={14} /> 发起在线升级至 {upgradeTargetVer || "所选版本"}
                      </button>
                    </div>
                  </>
                ) : (
                  <div style={{ padding: "28px 16px", textAlign: "center", borderRadius: 10, background: "#F8FAFC", border: "1px dashed #CBD5E1", color: "#64748B", fontSize: 12.5 }}>
                    总院尚未在「软件发布管理」中登记已发布版本；如需首次部署，请切换至「部署与运维」使用统一发布仓。
                  </div>
                )}
              </div>

              {meta?.previous_software_version && (
                <div className="va-dm-section-card" style={{ borderColor: "#FDE68A", background: "#FFFBEB" }}>
                  <div className="va-dm-section-hdr">
                    <div className="va-dm-section-title-wrap">
                      <span className="va-dm-section-icon" style={{ background: "#FEF3C7", color: "#B45309" }}>
                        <RotateCcw size={15} />
                      </span>
                      <div>
                        <div className="va-dm-section-title" style={{ color: "#92400E" }}>
                          快速回滚至上一版本 v{meta.previous_software_version.replace(/^v/i, "")}
                        </div>
                        <div className="va-dm-section-sub" style={{ color: "#A16207" }}>
                          将应用容器切回上一版本镜像；若目标版本涉及不可逆数据库迁移，系统会再次提示确认
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ borderColor: "#F59E0B", color: "#92400E", background: "#FFFFFF" }}
                      onClick={() => void handleSoftwareRollback()}
                      disabled={Boolean(busy) || isRunningTask}
                    >
                      <RotateCcw size={13} /> 回滚至 {meta.previous_software_version}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Sticky Footer */}
        <footer className="va-dm-footer">
          <div className="va-dm-footer-hint">
            {activeTab === "config" && "建议先点击「测试 SSH 连接」校验架构、内核、SELinux 与 /data 磁盘空间。"}
            {activeTab === "ops" && (isRunningTask ? "异步部署任务后台执行中，关闭弹窗不会中断部署。" : "点击左侧任意步骤行可快速筛选右侧诊断终端日志。")}
            {activeTab === "release" && "升级与回滚均仅重建应用层容器，数据库与缓存零重启。"}
          </div>
          <div className="va-dm-footer-actions">
            {activeTab === "config" && (
              <>
                <button type="button" className="btn btn-sm" onClick={() => void handleTestSsh()} disabled={Boolean(busy) || isRunningTask}>
                  <RefreshCw size={13} className={busy === "test" ? "va-dm-spin" : undefined} />
                  {busy === "test" ? "检测中..." : "测试 SSH 连接"}
                </button>
                <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSave(false)} disabled={Boolean(busy) || isRunningTask}>
                  <Save size={13} /> {busy === "save" ? "保存中..." : "保存配置"}
                </button>
              </>
            )}
            <button type="button" className="btn btn-sm" onClick={onClose}>
              关闭
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
};
