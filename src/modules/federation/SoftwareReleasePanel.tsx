import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpCircle, FolderSearch, Package, Plus, RefreshCw } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  FedBatchSoftwareUpgradeResponse,
  FedNodeItem,
  FedSoftwareReleaseItem,
  FedSoftwareReleaseListResponse,
  FedSoftwareReleaseStatus
} from "./federationTypes";

interface SoftwareReleasePanelProps {
  nodes: FedNodeItem[];
  onRefreshNodes: () => Promise<void> | void;
  notify: (msg: string, isErr?: boolean) => void;
}

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", { hour12: false });
}

export const SoftwareReleasePanel: React.FC<SoftwareReleasePanelProps> = ({
  nodes,
  onRefreshNodes,
  notify
}) => {
  const [releases, setReleases] = useState<FedSoftwareReleaseItem[]>([]);
  const [latestVer, setLatestVer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Import bundle (server-side path scan — Redline #3)
  const [importOpen, setImportOpen] = useState(false);
  const [bundlePath, setBundlePath] = useState("/data/vigilagent-hub/releases/");
  const [releasesRoot, setReleasesRoot] = useState("/data/vigilagent-hub/releases");

  // Manual register form
  const [manualOpen, setManualOpen] = useState(false);
  const [manual, setManual] = useState({
    version: "",
    arch: "x86_64",
    api_image: "",
    web_image: "",
    offline_app_tar_path: "",
    bundle_download_url: "",
    package_sha256: "",
    requires_db_migration: true,
    rollback_safe: true,
    release_notes: ""
  });

  // Batch canary upgrade controls
  const [targetVersion, setTargetVersion] = useState("");
  const [selectedNodes, setSelectedNodes] = useState<Set<string>>(new Set());
  const [autoRollback, setAutoRollback] = useState(true);
  const [batchBusy, setBatchBusy] = useState(false);

  const loadReleases = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<FedSoftwareReleaseListResponse>("/api/v1/federation/admin/software-releases");
      setReleases(res.items || []);
      setLatestVer(res.latest_version || null);
      if (!targetVersion && res.latest_version) {
        setTargetVersion(res.latest_version);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载软件发布版本失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify, targetVersion]);

  useEffect(() => {
    void loadReleases();
  }, [loadReleases]);

  const publishedReleases = useMemo(
    () => releases.filter((r) => r.status === "published"),
    [releases]
  );

  const handleImportBundle = async () => {
    if (!bundlePath.trim()) {
      notify("请填写总院服务器上的统一发布包路径 (.tar.gz 或解压目录)", true);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<FedSoftwareReleaseItem>(
        "/api/v1/federation/admin/software-releases/import-bundle",
        {
          method: "POST",
          body: JSON.stringify({
            bundle_path: bundlePath.trim(),
            releases_root: releasesRoot.trim() || "/data/vigilagent-hub/releases"
          })
        }
      );
      notify(`已校验并导入软件版本 ${res.version} (${res.arch})`);
      setImportOpen(false);
      await loadReleases();
      await onRefreshNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "导入统一发布包失败", true);
    } finally {
      setLoading(false);
    }
  };

  const handlePublishManual = async () => {
    if (!manual.version.trim()) {
      notify("请填写 SemVer 版本号（如 2.1.0）", true);
      return;
    }
    setLoading(true);
    try {
      await apiFetch<FedSoftwareReleaseItem>("/api/v1/federation/admin/software-releases", {
        method: "POST",
        body: JSON.stringify({
          version: manual.version.trim(),
          arch: manual.arch,
          api_image: manual.api_image.trim() || undefined,
          web_image: manual.web_image.trim() || undefined,
          offline_app_tar_path: manual.offline_app_tar_path.trim(),
          bundle_download_url: manual.bundle_download_url.trim(),
          package_sha256: manual.package_sha256.trim(),
          requires_db_migration: manual.requires_db_migration,
          rollback_safe: manual.rollback_safe,
          release_notes: manual.release_notes.trim()
        })
      });
      notify(`软件版本 ${manual.version.trim()} 已发布`);
      setManualOpen(false);
      setManual({
        version: "",
        arch: "x86_64",
        api_image: "",
        web_image: "",
        offline_app_tar_path: "",
        bundle_download_url: "",
        package_sha256: "",
        requires_db_migration: true,
        rollback_safe: true,
        release_notes: ""
      });
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "发布软件版本失败", true);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (ver: string, status: FedSoftwareReleaseStatus) => {
    try {
      await apiFetch(`/api/v1/federation/admin/software-releases/${encodeURIComponent(ver)}/status`, {
        method: "PUT",
        body: JSON.stringify({ status })
      });
      notify(`版本 ${ver} 状态已更新为 ${status}`);
      await loadReleases();
    } catch (e) {
      notify(e instanceof Error ? e.message : "更新版本状态失败", true);
    }
  };

  const toggleNode = (code: string) => {
    setSelectedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const handleBatchUpgrade = async () => {
    const codes = Array.from(selectedNodes);
    if (!targetVersion) {
      notify("请选择目标 published 软件版本", true);
      return;
    }
    if (codes.length === 0) {
      notify("请勾选至少 1 家目标成员医院（建议先灰度 1–2 家试点）", true);
      return;
    }
    if (
      !window.confirm(
        `确认对 ${codes.length} 家成员医院批量在线升级至版本 ${targetVersion}？\n（仅重建应用层容器，PG/Redis/MinIO/Milvus 零重启；有界并发 3）`
      )
    ) {
      return;
    }
    setBatchBusy(true);
    try {
      const res = await apiFetch<FedBatchSoftwareUpgradeResponse>(
        "/api/v1/federation/admin/software-upgrade/batch",
        {
          method: "POST",
          body: JSON.stringify({
            target_version: targetVersion,
            node_codes: codes,
            auto_rollback_on_fail: autoRollback,
            max_concurrency: 3
          })
        }
      );
      notify(`已启动 ${res.total} 家医院在线升级至 ${res.target_version}，可在台账实时查看进度`);
      setSelectedNodes(new Set());
      await onRefreshNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量升级启动失败", true);
    } finally {
      setBatchBusy(false);
    }
  };

  return (
    <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A", display: "flex", alignItems: "center", gap: 8 }}>
            <Package size={16} color="#4338CA" />
            软件发布版本仓库与在线批量升级
            {latestVer && (
              <span className="pill" style={{ background: "#ECFDF5", color: "#047857", fontSize: 11 }}>
                最新 {latestVer}
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            与规则基线版本解耦。仅升级应用层容器（api / workers / web），底座零重启；支持导入统一发布包与灰度批量更新。
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-sm" onClick={() => setImportOpen((v) => !v)}>
            <FolderSearch size={13} /> 扫描导入统一包
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setManualOpen((v) => !v)}>
            <Plus size={13} /> 手工登记版本
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void loadReleases()} disabled={loading}>
            <RefreshCw size={13} /> 刷新
          </button>
        </div>
      </div>

      {importOpen && (
        <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>
            服务端目录扫描导入统一发布包（规避浏览器 3 GB 大文件上传限制）
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1.6fr 1fr auto", gap: 8 }}>
            <input
              className="input"
              placeholder="/data/vigilagent-hub/releases/vigilagent-release-2.1.0-x86_64.tar.gz"
              value={bundlePath}
              onChange={(e) => setBundlePath(e.target.value)}
            />
            <input
              className="input"
              placeholder="解压目录 /data/vigilagent-hub/releases"
              value={releasesRoot}
              onChange={(e) => setReleasesRoot(e.target.value)}
            />
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleImportBundle()} disabled={loading}>
              校验并导入
            </button>
          </div>
        </div>
      )}

      {manualOpen && (
        <div style={{ padding: 12, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>手工登记软件发布版本</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 120px 1fr 1fr", gap: 8 }}>
            <input className="input" placeholder="版本号 (如 2.1.0)" value={manual.version} onChange={(e) => setManual({ ...manual, version: e.target.value })} />
            <select className="input" value={manual.arch} onChange={(e) => setManual({ ...manual, arch: e.target.value })}>
              <option value="x86_64">x86_64</option>
              <option value="aarch64">aarch64</option>
              <option value="multi">multi</option>
            </select>
            <input className="input" placeholder="后端镜像 (默认 vigilagent-api:<ver>)" value={manual.api_image} onChange={(e) => setManual({ ...manual, api_image: e.target.value })} />
            <input className="input" placeholder="前端镜像 (默认 vigilagent-web:<ver>)" value={manual.web_image} onChange={(e) => setManual({ ...manual, web_image: e.target.value })} />
            <input className="input" style={{ gridColumn: "1 / 3" }} placeholder="增量 app.tar 路径 (选填)" value={manual.offline_app_tar_path} onChange={(e) => setManual({ ...manual, offline_app_tar_path: e.target.value })} />
            <input className="input" style={{ gridColumn: "3 / -1" }} placeholder="内网 HTTP 断点续传 URL (选填)" value={manual.bundle_download_url} onChange={(e) => setManual({ ...manual, bundle_download_url: e.target.value })} />
            <input className="input" style={{ gridColumn: "1 / 3" }} placeholder="SHA-256 校验值 (64 位 hex，选填)" value={manual.package_sha256} onChange={(e) => setManual({ ...manual, package_sha256: e.target.value })} />
            <input className="input" style={{ gridColumn: "3 / -1" }} placeholder="版本说明" value={manual.release_notes} onChange={(e) => setManual({ ...manual, release_notes: e.target.value })} />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
            <div style={{ display: "flex", gap: 16 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <input type="checkbox" checked={manual.requires_db_migration} onChange={(e) => setManual({ ...manual, requires_db_migration: e.target.checked })} />
                含增量 Alembic 迁移（强制升级前备份）
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                <input type="checkbox" checked={manual.rollback_safe} onChange={(e) => setManual({ ...manual, rollback_safe: e.target.checked })} />
                可安全热回滚 (rollback_safe)
              </label>
            </div>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handlePublishManual()} disabled={loading}>
              发布版本
            </button>
          </div>
        </div>
      )}

      {/* Release Table */}
      <div style={{ overflowX: "auto", border: "1px solid #F1F5F9", borderRadius: 8 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
          <thead>
            <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
              <th style={{ padding: "8px 10px" }}>版本号</th>
              <th style={{ padding: "8px 10px" }}>架构</th>
              <th style={{ padding: "8px 10px" }}>应用镜像</th>
              <th style={{ padding: "8px 10px" }}>迁移 / 回滚策略</th>
              <th style={{ padding: "8px 10px" }}>已部署节点</th>
              <th style={{ padding: "8px 10px" }}>状态</th>
              <th style={{ padding: "8px 10px" }}>发布时间</th>
              <th style={{ padding: "8px 10px", textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {releases.map((r) => {
              const stMeta =
                r.status === "published"
                  ? { label: "已发布", bg: "#ECFDF5", color: "#047857" }
                  : r.status === "deprecated"
                    ? { label: "已弃用", bg: "#FFFBEB", color: "#B45309" }
                    : { label: "已撤回", bg: "#FEF2F2", color: "#B91C1C" };
              return (
                <tr key={r.version} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "8px 10px", fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A" }}>
                    {r.version}
                    {r.release_notes && <div style={{ fontSize: 11, fontWeight: 400, color: "#64748B", fontFamily: "inherit" }}>{r.release_notes}</div>}
                  </td>
                  <td style={{ padding: "8px 10px", fontFamily: "ui-monospace, monospace" }}>{r.arch}</td>
                  <td style={{ padding: "8px 10px", fontSize: 11, fontFamily: "ui-monospace, monospace", color: "#475569" }}>
                    <div>{r.api_image}</div>
                    <div>{r.web_image}</div>
                  </td>
                  <td style={{ padding: "8px 10px" }}>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      <span className="pill" style={{ fontSize: 10.5, background: r.requires_db_migration ? "#EEF2FF" : "#F1F5F9", color: r.requires_db_migration ? "#4338CA" : "#475569" }}>
                        {r.requires_db_migration ? "含迁移" : "无迁移"}
                      </span>
                      <span className="pill" style={{ fontSize: 10.5, background: r.rollback_safe ? "#ECFDF5" : "#FEF2F2", color: r.rollback_safe ? "#047857" : "#B91C1C" }}>
                        {r.rollback_safe ? "可热回滚" : "不可逆"}
                      </span>
                    </div>
                  </td>
                  <td style={{ padding: "8px 10px", fontWeight: 700 }}>{r.deployed_node_count || 0} 家</td>
                  <td style={{ padding: "8px 10px" }}>
                    <span className="pill" style={{ fontSize: 10.5, background: stMeta.bg, color: stMeta.color }}>
                      {stMeta.label}
                    </span>
                  </td>
                  <td style={{ padding: "8px 10px", color: "#64748B", fontSize: 11.5 }}>{fmtTime(r.published_at)}</td>
                  <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      {r.status !== "published" && (
                        <button type="button" className="btn btn-sm" onClick={() => void handleStatusChange(r.version, "published")}>
                          重新发布
                        </button>
                      )}
                      {r.status === "published" && (
                        <>
                          <button type="button" className="btn btn-sm" onClick={() => void handleStatusChange(r.version, "deprecated")}>
                            弃用
                          </button>
                          <button type="button" className="btn btn-sm" style={{ color: "#B91C1C" }} onClick={() => void handleStatusChange(r.version, "yanked")}>
                            撤回
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {releases.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: 20, textAlign: "center", color: "#94A3B8" }}>
                  暂无软件发布版本，点击右上角「扫描导入统一包」或「手工登记版本」
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Canary / Batch Online Upgrade Strip */}
      {publishedReleases.length > 0 && nodes.length > 0 && (
        <div style={{ padding: 12, borderRadius: 8, background: "#EEF2FF", border: "1px solid #C7D2FE", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: "#3730A3", display: "inline-flex", alignItems: "center", gap: 6 }}>
              <ArrowUpCircle size={15} /> 多院灰度 / 批量在线升级（底座零重启 · 有界并发 3）
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <select className="input" style={{ height: 28, width: 130, fontSize: 12 }} value={targetVersion} onChange={(e) => setTargetVersion(e.target.value)}>
                {publishedReleases.map((r) => (
                  <option key={r.version} value={r.version}>
                    {r.version} ({r.arch})
                  </option>
                ))}
              </select>
              <label style={{ fontSize: 11.5, color: "#3730A3", display: "inline-flex", alignItems: "center", gap: 4 }}>
                <input type="checkbox" checked={autoRollback} onChange={(e) => setAutoRollback(e.target.checked)} />
                失败自动回滚
              </label>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={batchBusy || selectedNodes.size === 0}
                onClick={() => void handleBatchUpgrade()}
              >
                {batchBusy ? "发起中..." : `批量升级选中 (${selectedNodes.size} 家)`}
              </button>
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {nodes.map((n) => (
              <label
                key={n.node_code}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 8px",
                  borderRadius: 6,
                  background: "#FFFFFF",
                  border: "1px solid #C7D2FE",
                  fontSize: 11.5,
                  cursor: "pointer"
                }}
              >
                <input type="checkbox" checked={selectedNodes.has(n.node_code)} onChange={() => toggleNode(n.node_code)} />
                <span>{n.node_name}</span>
                <span style={{ color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{n.app_version || "—"}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
