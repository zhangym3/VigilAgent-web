import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, RefreshCw, RotateCcw, X } from "lucide-react";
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

export const ExchangeHistoryTab: React.FC<{ onToast: (msg: string, isErr?: boolean) => void }> = ({ onToast }) => {
  const [baseline, setBaseline] = useState<BaselineStatusRes | null>(null);
  const [jobs, setJobs] = useState<ExchangeJobItem[]>([]);
  const [dirFilter, setDirFilter] = useState("");
  const [loading, setLoading] = useState(false);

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
      onToast(e instanceof Error ? e.message : "加载台账失败", true);
    } finally {
      setLoading(false);
    }
  }, [dirFilter, onToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openRollback = async (jobCode: string) => {
    try {
      const res = await dryRunRollback(jobCode);
      setRbPolicy("skip_modified");
      setRbModal(res);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "回滚预检失败", true);
    }
  };

  const confirmRollback = async () => {
    if (!rbModal) return;
    setBusyRb(true);
    try {
      await executeRollback(rbModal.job_code, rbPolicy);
      onToast(`任务 ${rbModal.job_code} 已成功回滚`);
      setRbModal(null);
      void loadData();
    } catch (e) {
      onToast(e instanceof Error ? e.message : "回滚失败", true);
    } finally {
      setBusyRb(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Consortium Baseline Card */}
      {baseline && (
        <div className="va-card" style={{ padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <strong style={{ fontSize: 14 }}>当前租户版本基线指纹（{baseline.tenant_org_id} · {baseline.org_role}）</strong>
            <button type="button" className="va-btn va-btn-sm" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
          </div>
          <div style={{ fontSize: 12.5, color: "#475569" }}>
            {baseline.baseline ? (
              <>
                标签：<strong>{baseline.baseline.release_tag || "未命名"}</strong> ｜ 指纹：
                <code style={{ marginLeft: 4 }}>{(baseline.baseline.baseline_fingerprint || "").slice(0, 28)}...</code> ｜
                时间：{baseline.baseline.imported_at || "-"}
              </>
            ) : (
              "尚未记录导入基线指纹"
            )}
          </div>
          {baseline.members.length > 0 && (
            <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 8 }}>
              {baseline.members.map((m) => (
                <span key={m.org_code} className={`va-pill ${m.is_aligned ? "va-pill-emerald" : "va-pill-amber"}`}>
                  {m.org_name}（{m.org_code}）：{m.is_aligned ? "已对齐" : "版本滞后"}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Jobs table */}
      <div className="va-card" style={{ padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <strong style={{ fontSize: 14 }}>交换历史台账</strong>
          <select className="select" value={dirFilter} onChange={(e) => setDirFilter(e.target.value)} style={{ fontSize: 12 }}>
            <option value="">全部方向</option>
            <option value="export">导出 (export)</option>
            <option value="import">导入 (import)</option>
            <option value="rollback">回滚 (rollback)</option>
          </select>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", textAlign: "left" }}>
                <th style={{ padding: "7px 8px", borderBottom: "1px solid #E2E8F0" }}>任务号</th>
                <th style={{ padding: "7px 8px", borderBottom: "1px solid #E2E8F0" }}>方向 / 类型</th>
                <th style={{ padding: "7px 8px", borderBottom: "1px solid #E2E8F0" }}>格式</th>
                <th style={{ padding: "7px 8px", borderBottom: "1px solid #E2E8F0" }}>状态</th>
                <th style={{ padding: "7px 8px", borderBottom: "1px solid #E2E8F0" }}>操作人 / 时间</th>
                <th style={{ padding: "7px 8px", borderBottom: "1px solid #E2E8F0" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((j) => (
                <tr key={j.job_code}>
                  <td style={{ padding: "7px 8px", borderBottom: "1px solid #F1F5F9", fontFamily: "ui-monospace, Consolas, monospace" }}>{j.job_code}</td>
                  <td style={{ padding: "7px 8px", borderBottom: "1px solid #F1F5F9" }}>{j.direction} · {j.bundle_type}</td>
                  <td style={{ padding: "7px 8px", borderBottom: "1px solid #F1F5F9" }}>{j.format}</td>
                  <td style={{ padding: "7px 8px", borderBottom: "1px solid #F1F5F9" }}>
                    <span className={`va-pill ${j.status === "succeeded" ? "va-pill-emerald" : j.status === "rolled_back" ? "va-pill-slate" : "va-pill-amber"}`}>
                      {j.status}
                    </span>
                  </td>
                  <td style={{ padding: "7px 8px", borderBottom: "1px solid #F1F5F9", color: "#64748B" }}>
                    {j.actor_name_snapshot || j.actor_id} · {j.created_at ? j.created_at.slice(0, 19).replace("T", " ") : "-"}
                  </td>
                  <td style={{ padding: "7px 8px", borderBottom: "1px solid #F1F5F9" }}>
                    <div style={{ display: "flex", gap: 6 }}>
                      {j.direction === "export" && j.status === "succeeded" && (
                        <button type="button" className="va-btn va-btn-sm" onClick={() => void downloadExportJob(j.job_code)}>
                          <Download size={12} /> 下载
                        </button>
                      )}
                      {j.direction === "import" && j.status === "succeeded" && j.rollback_snapshot_ready && (
                        <button type="button" className="va-btn va-btn-sm" style={{ color: "#B45309", borderColor: "#FCD34D" }} onClick={() => void openRollback(j.job_code)}>
                          <RotateCcw size={12} /> 回滚
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {jobs.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: 20, textAlign: "center", color: "#94A3B8" }}>暂无交换记录</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Optimistic-lock Rollback Confirmation Modal */}
      {rbModal && (
        <div className="modal-backdrop" onClick={() => setRbModal(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <strong style={{ fontSize: 15 }}>确认回滚任务 {rbModal.job_code}</strong>
              <button type="button" onClick={() => setRbModal(null)} style={{ border: 0, background: "transparent", cursor: "pointer" }}><X size={15} /></button>
            </div>
            <div style={{ fontSize: 12.5, color: "#475569", lineHeight: 1.7, marginBottom: 10 }}>
              可还原规则：{rbModal.restorable_rules.length} 条 ｜ 可移除新建规则：{rbModal.removable_rules.length} 条<br />
              可还原 Wiki：{rbModal.restorable_wiki_pages.length} 页 ｜ 可移除新建 Wiki：{rbModal.removable_wiki_pages.length} 页
            </div>
            {rbModal.protected_by_audit.length > 0 && (
              <div style={{ padding: 8, borderRadius: 8, background: "#EFF6FF", color: "#1D4ED8", fontSize: 12, marginBottom: 8 }}>
                有 {rbModal.protected_by_audit.length} 条新建规则已被历史审计记录引用，回滚时将自动执行<strong>软撤销（disabled）</strong>保护审计链。
              </div>
            )}
            {rbModal.modified_conflicts.length > 0 && (
              <div style={{ padding: 8, borderRadius: 8, background: "#FFFBEB", color: "#B45309", fontSize: 12, marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 700 }}>
                  <AlertTriangle size={13} /> 检测到 {rbModal.modified_conflicts.length} 项乐观锁冲突（导入后已被人工修改）：
                </div>
                <div style={{ marginTop: 4 }}>{rbModal.modified_conflicts.map((c) => `${c.entity}:${c.code}`).join("、")}</div>
              </div>
            )}
            <select className="select" value={rbPolicy} onChange={(e) => setRbPolicy(e.target.value as ConflictResolution)} style={{ width: "100%", fontSize: 12.5, marginBottom: 12 }}>
              <option value="skip_modified">跳过后续人工修改项（安全推荐）</option>
              <option value="force_overwrite">强制覆盖还原</option>
            </select>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" onClick={() => setRbModal(null)}>取消</button>
              <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void confirmRollback()} disabled={busyRb}>
                {busyRb ? "回滚中..." : "确认执行回滚"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
