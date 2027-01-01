import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, Download, RefreshCw, RotateCcw, ShieldCheck, X } from "lucide-react";
import {
  BaselineStatusRes,
  ConflictResolution,
  ExchangeJobItem,
  RollbackDryRunRes,
  downloadExportJob,
  dryRunRollback,
  executeRollback,
  fetchExchangeBaseline,
  fetchExchangeJobs
} from "../../api/exchangeApi";
import {
  copyTextSafe,
  formatTimeShort,
  labelBundleType,
  labelDirection,
  labelFormat,
  labelJobStatus
} from "./exchangeLabels";

const DIR_FILTERS: Array<{ value: string; label: string }> = [
  { value: "", label: "全部记录" },
  { value: "export", label: "打包导出" },
  { value: "import", label: "安全导入" },
  { value: "rollback", label: "撤回还原" }
];

export const ExchangeHistoryTab: React.FC<{ onToast: (msg: string, isErr?: boolean) => void }> = ({ onToast }) => {
  const [baseline, setBaseline] = useState<BaselineStatusRes | null>(null);
  const [jobs, setJobs] = useState<ExchangeJobItem[]>([]);
  const [dirFilter, setDirFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedFp, setCopiedFp] = useState(false);

  const [rbModal, setRbModal] = useState<RollbackDryRunRes | null>(null);
  const [rbPolicy, setRbPolicy] = useState<ConflictResolution>("skip_modified");
  const [busyRb, setBusyRb] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [bl, j] = await Promise.all([
        fetchExchangeBaseline(),
        fetchExchangeJobs({ direction: dirFilter || undefined, limit: 50 })
      ]);
      setBaseline(bl);
      setJobs(j.items);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "加载操作记录失败", true);
    } finally {
      setLoading(false);
    }
  }, [dirFilter, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!rbModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setRbModal(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rbModal]);

  const openRollback = async (jobCode: string) => {
    try {
      const res = await dryRunRollback(jobCode);
      setRbPolicy("skip_modified");
      setRbModal(res);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "撤回预检失败", true);
    }
  };

  const confirmRollback = async () => {
    if (!rbModal) return;
    setBusyRb(true);
    try {
      await executeRollback(rbModal.job_code, rbPolicy);
      onToast(`已完成撤回：任务 ${rbModal.job_code} 已安全还原`);
      setRbModal(null);
      void loadData();
    } catch (e) {
      onToast(e instanceof Error ? e.message : "撤回失败", true);
    } finally {
      setBusyRb(false);
    }
  };

  const handleCopyFp = async (fp: string) => {
    const ok = await copyTextSafe(fp);
    if (ok) {
      setCopiedFp(true);
      onToast("已复制版本指纹");
      window.setTimeout(() => setCopiedFp(false), 1500);
    }
  };

  const fp = baseline?.baseline?.baseline_fingerprint || "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Current Version Baseline Card */}
      {baseline && (
        <div className="va-dx-card">
          <div className="va-dx-card-hdr">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <ShieldCheck size={18} color="#0891b2" />
              <strong style={{ fontSize: 14.5 }}>本院当前资产版本</strong>
              <span className="va-dx-badge va-dx-badge-slate">
                {baseline.tenant_org_id}
              </span>
            </div>
            <button type="button" className="va-dx-btn va-dx-btn-sm" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw size={13} />
              刷新
            </button>
          </div>

          {baseline.baseline ? (
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", fontSize: 13, color: "#334155" }}>
              <div>
                版本标签：<strong style={{ color: "#0f172a" }}>{baseline.baseline.release_tag || "未命名版本"}</strong>
              </div>
              <div>
                导入时间：<strong>{formatTimeShort(baseline.baseline.imported_at)}</strong>
              </div>
              {fp && (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  版本指纹：
                  <code className="va-dx-mono" style={{ fontSize: 11.5, background: "#f1f5f9", padding: "2px 6px", borderRadius: 5 }} title={fp}>
                    {fp.slice(0, 18)}…
                  </code>
                  <button
                    type="button"
                    className="va-dx-btn va-dx-btn-sm"
                    style={{ height: 24, padding: "0 7px" }}
                    onClick={() => void handleCopyFp(fp)}
                    title="复制完整指纹"
                  >
                    {copiedFp ? <Check size={11} color="#059669" /> : <Copy size={11} />}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="va-dx-subtext">尚未通过「安全导入」记录过资产包版本。</div>
          )}

          {baseline.members.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, paddingTop: 4 }}>
              {baseline.members.map((m) => (
                <span
                  key={m.org_code}
                  className={`va-dx-badge ${m.is_aligned ? "va-dx-badge-green" : "va-dx-badge-amber"}`}
                >
                  {m.org_name}（{m.org_code}）：{m.is_aligned ? "版本一致" : "待更新"}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Jobs History Table */}
      <div className="va-dx-card">
        <div className="va-dx-card-hdr">
          <strong style={{ fontSize: 14.5 }}>历史操作记录</strong>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {DIR_FILTERS.map((f) => (
              <button
                key={f.value || "all"}
                type="button"
                className={`va-dx-filter-chip ${dirFilter === f.value ? "active" : ""}`}
                onClick={() => setDirFilter(f.value)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="va-dx-table-wrap">
          <table className="va-dx-table">
            <thead>
              <tr>
                <th>任务号</th>
                <th>操作类型</th>
                <th>内容 / 文件格式</th>
                <th>状态</th>
                <th>操作人与时间</th>
                <th style={{ textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {jobs.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: "center", padding: 32, color: "#94a3b8" }}>
                    {loading ? "正在加载记录..." : "暂无相关操作记录"}
                  </td>
                </tr>
              ) : (
                jobs.map((j) => {
                  const dirMeta = labelDirection(j.direction);
                  const stMeta = labelJobStatus(j.status);
                  return (
                    <tr key={j.job_code}>
                      <td className="va-dx-mono" style={{ fontSize: 12, color: "#334155" }}>
                        {j.job_code}
                      </td>
                      <td>
                        <span className={`va-dx-badge ${dirMeta.badgeCls}`}>{dirMeta.label}</span>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, color: "#0f172a" }}>{labelBundleType(j.bundle_type)}</div>
                        <div style={{ fontSize: 11.5, color: "#64748b" }}>{labelFormat(j.format)}</div>
                      </td>
                      <td>
                        <span className={`va-dx-badge ${stMeta.badgeCls}`}>{stMeta.label}</span>
                      </td>
                      <td>
                        <div style={{ fontSize: 12.5, color: "#1e293b" }}>{j.actor_name_snapshot || j.actor_id}</div>
                        <div style={{ fontSize: 11.5, color: "#64748b" }}>{formatTimeShort(j.created_at)}</div>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: 6 }}>
                          {j.direction === "export" && j.status === "succeeded" && (
                            <button
                              type="button"
                              className="va-dx-btn va-dx-btn-soft va-dx-btn-sm"
                              onClick={() => void downloadExportJob(j.job_code)}
                            >
                              <Download size={12.5} />
                              重新下载
                            </button>
                          )}
                          {j.direction === "import" && j.status === "succeeded" && j.rollback_snapshot_ready && (
                            <button
                              type="button"
                              className="va-dx-btn va-dx-btn-warn va-dx-btn-sm"
                              onClick={() => void openRollback(j.job_code)}
                            >
                              <RotateCcw size={12.5} />
                              撤回此次导入
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Plain-Language Rollback Confirmation Modal */}
      {rbModal && (
        <div className="va-dx-modal-backdrop" onClick={() => setRbModal(null)}>
          <div
            className="va-dx-modal"
            role="dialog"
            aria-modal="true"
            aria-label="确认撤回导入"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: "#0f172a" }}>
                  确认撤回此次导入？
                </h3>
                <div className="va-dx-subtext" style={{ marginTop: 2 }}>
                  任务号：<span className="va-dx-mono">{rbModal.job_code}</span>
                </div>
              </div>
              <button
                type="button"
                className="va-dx-btn va-dx-btn-sm"
                aria-label="关闭弹窗"
                onClick={() => setRbModal(null)}
              >
                <X size={14} />
              </button>
            </div>

            <div className="va-dx-modal-stats">
              <div className="va-dx-modal-stat">
                <div className="va-dx-modal-stat-label">将还原的已有规则</div>
                <div className="va-dx-modal-stat-val">{rbModal.restorable_rules.length} 条</div>
              </div>
              <div className="va-dx-modal-stat">
                <div className="va-dx-modal-stat-label">将移除的新建规则</div>
                <div className="va-dx-modal-stat-val">{rbModal.removable_rules.length} 条</div>
              </div>
              <div className="va-dx-modal-stat">
                <div className="va-dx-modal-stat-label">将还原的政策页</div>
                <div className="va-dx-modal-stat-val">{rbModal.restorable_wiki_pages.length} 页</div>
              </div>
              <div className="va-dx-modal-stat">
                <div className="va-dx-modal-stat-label">将移除的新建政策页</div>
                <div className="va-dx-modal-stat-val">{rbModal.removable_wiki_pages.length} 页</div>
              </div>
            </div>

            {rbModal.protected_by_audit.length > 0 && (
              <div className="va-dx-callout info">
                <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                <span>
                  其中有 <strong>{rbModal.protected_by_audit.length}</strong> 条新建规则已经被历史审核记录使用，撤回时会自动转为<strong>停用</strong>而非物理删除，确保审计记录完整可查。
                </span>
              </div>
            )}

            {rbModal.modified_conflicts.length > 0 && (
              <div className="va-dx-callout warn" style={{ flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  <AlertTriangle size={15} />
                  发现 {rbModal.modified_conflicts.length} 项在导入后被人工改过：
                </div>
                <div style={{ fontSize: 11.5 }}>
                  {rbModal.modified_conflicts.map((c) => `${c.code}`).join("、")}
                </div>
              </div>
            )}

            <div className="va-dx-field">
              <span className="va-dx-field-label">如果某项在导入后被人工修改过，怎么处理？</span>
              <div className="va-dx-radio-grid">
                <button
                  type="button"
                  className={`va-dx-radio-card ${rbPolicy === "skip_modified" ? "active" : ""}`}
                  onClick={() => setRbPolicy("skip_modified")}
                >
                  <span className="va-dx-radio-title">
                    保留后续人工修改
                    <span className="va-dx-badge va-dx-badge-green">推荐</span>
                  </span>
                  <span className="va-dx-radio-desc">只撤回未动过的部分，不覆盖同事后来手工调整的规则。</span>
                </button>
                <button
                  type="button"
                  className={`va-dx-radio-card ${rbPolicy === "force_overwrite" ? "active" : ""}`}
                  onClick={() => setRbPolicy("force_overwrite")}
                >
                  <span className="va-dx-radio-title">全部强行退回导入前</span>
                  <span className="va-dx-radio-desc">忽略后续人工改动，严格恢复到导入前的原始状态。</span>
                </button>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-dx-btn" onClick={() => setRbModal(null)}>
                先不撤回
              </button>
              <button
                type="button"
                className="va-dx-btn va-dx-btn-primary"
                disabled={busyRb}
                onClick={() => void confirmRollback()}
              >
                {busyRb ? "正在撤回还原..." : "确认撤回还原"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
