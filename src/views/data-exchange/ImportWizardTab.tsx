import React, { useState } from "react";
import { AlertTriangle, CheckCircle2, Lock, Upload } from "lucide-react";
import {
  BundleCommitRes,
  BundleConflictPolicy,
  BundleDryRunRes,
  BundleInspectRes,
  PublishPolicy,
  commitBundle,
  dryRunBundle,
  inspectBundleUpload
} from "../../api/exchangeApi";

export const ImportWizardTab: React.FC<{ onToast: (msg: string, isErr?: boolean) => void }> = ({ onToast }) => {
  const [file, setFile] = useState<File | null>(null);
  const [decKey, setDecKey] = useState("");
  const [conflictPolicy, setConflictPolicy] = useState<BundleConflictPolicy>("upsert_merge");
  const [publishPolicy, setPublishPolicy] = useState<PublishPolicy>("force_draft");

  const [inspectRes, setInspectRes] = useState<BundleInspectRes | null>(null);
  const [dryRunRes, setDryRunRes] = useState<BundleDryRunRes | null>(null);
  const [commitRes, setCommitRes] = useState<BundleCommitRes | null>(null);
  const [busy, setBusy] = useState("");

  const handleInspect = async () => {
    if (!file) {
      onToast("请选择 .vpkg.zip 或 .vpkg.enc 资产包", true);
      return;
    }
    setBusy("inspect");
    setDryRunRes(null);
    setCommitRes(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (decKey.trim()) fd.append("decryption_key", decKey.trim());
      const res = await inspectBundleUpload(fd);
      setInspectRes(res);
      onToast(`预检解包成功：${res.job_code}`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "解包预检失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleDryRun = async () => {
    if (!inspectRes) return;
    setBusy("dry-run");
    try {
      const res = await dryRunBundle(inspectRes.job_code, {
        conflict_policy: conflictPolicy,
        publish_policy: publishPolicy,
        decryption_key: decKey.trim() || null
      });
      setDryRunRes(res);
      onToast("Dry-Run Diff 完成");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "Dry-Run 失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleCommit = async () => {
    if (!inspectRes) return;
    setBusy("commit");
    try {
      const res = await commitBundle(inspectRes.job_code, {
        conflict_policy: conflictPolicy,
        publish_policy: publishPolicy,
        decryption_key: decKey.trim() || null
      });
      setCommitRes(res);
      onToast(`导入成功：任务 ${res.job_code}`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "导入提交失败", true);
    } finally {
      setBusy("");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Step 1 */}
      <div className="va-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
        <strong style={{ fontSize: 14 }}>① 上传并验证资产包（Inspect · 防炸弹 / 验签 / AES-256-GCM 解密）</strong>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <input
            type="file"
            accept=".zip,.enc"
            onChange={(e) => {
              setFile(e.target.files?.[0] || null);
              setInspectRes(null);
              setDryRunRes(null);
              setCommitRes(null);
            }}
          />
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <Lock size={13} color="#D97706" />
            <input
              type="password"
              className="input"
              value={decKey}
              onChange={(e) => setDecKey(e.target.value)}
              placeholder="若为 .vpkg.enc 请输入解密口令"
              style={{ width: 220, fontSize: 12 }}
            />
          </div>
          <button type="button" className="va-btn va-btn-soft" onClick={() => void handleInspect()} disabled={!file || busy === "inspect"}>
            <Upload size={13} /> {busy === "inspect" ? "解包校验中..." : "上传预检"}
          </button>
        </div>
        {inspectRes && (
          <div style={{ padding: 10, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", fontSize: 12 }}>
            任务号：<strong>{inspectRes.job_code}</strong> ｜ 格式：{inspectRes.format}{inspectRes.was_encrypted ? "（已解密）" : ""} ｜ 模块数：{Object.keys(inspectRes.module_counts).length}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {Object.entries(inspectRes.module_counts).map(([k, v]) => (
                <span key={k} className="va-pill va-pill-slate" style={{ fontSize: 11 }}>{k}: {v}</span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Step 2 */}
      {inspectRes && (
        <div className="va-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <strong style={{ fontSize: 14 }}>② 冲突策略与 Dry-Run 差异预检</strong>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <select className="select" value={conflictPolicy} onChange={(e) => setConflictPolicy(e.target.value as BundleConflictPolicy)} style={{ fontSize: 12.5 }}>
              <option value="upsert_merge">合并更新（upsert_merge，保留本地独有项）</option>
              <option value="skip_existing">仅新增（skip_existing）</option>
              <option value="replace_scoped">范围镜像（replace_scoped）</option>
            </select>
            <select className="select" value={publishPolicy} onChange={(e) => setPublishPolicy(e.target.value as PublishPolicy)} style={{ fontSize: 12.5 }}>
              <option value="force_draft">规则强制置为草稿（安全推荐）</option>
              <option value="ready_only_keep_status">就绪规则保持原态，未就绪自动降草稿</option>
              <option value="ready_shadow_rollout">升级推荐：就绪新增/变更规则先 shadow 试跑</option>
              <option value="keep_status">保留原发布状态（需授权）</option>
            </select>
            <button type="button" className="va-btn va-btn-soft" onClick={() => void handleDryRun()} disabled={busy === "dry-run"}>
              {busy === "dry-run" ? "分析中..." : "执行 Dry-Run"}
            </button>
          </div>
          {dryRunRes && (
            <div>
              {dryRunRes.diff_summary.consortium_catalog_blocked && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: 8, borderRadius: 8, background: "#FEF2F2", color: "#DC2626", fontSize: 12, marginBottom: 8 }}>
                  <AlertTriangle size={14} /> 当前为医共体成员医院，提交包含共享标准目录（std_item/std_category）的包将被权限拦截 (403)。
                </div>
              )}
              {(dryRunRes.diff_summary.ignored_modules || []).length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 6, padding: 8, borderRadius: 8, background: "#FFFBEB", border: "1px solid #FCD34D", color: "#92400E", fontSize: 12, marginBottom: 8 }}>
                  <AlertTriangle size={14} /> 已自动忽略并保护目标院数据：{(dryRunRes.diff_summary.ignored_modules || []).join("、")}（零写入）。
                </div>
              )}
              {(dryRunRes.diff_summary.warnings || []).map((w) => (
                <div key={w.code} style={{ display: "flex", alignItems: "center", gap: 6, padding: 8, borderRadius: 8, background: "#FFFBEB", border: "1px solid #FCD34D", color: "#B45309", fontSize: 12, marginBottom: 8 }}>
                  <AlertTriangle size={14} /> {w.message}
                </div>
              ))}
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left" }}>
                    <th style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>模块</th>
                    <th style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>总数</th>
                    <th style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>拟新增</th>
                    <th style={{ padding: "6px 8px", borderBottom: "1px solid #E2E8F0" }}>已存在</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(dryRunRes.diff_summary.module_diff).map(([mod, d]) => (
                    <tr key={mod}>
                      <td style={{ padding: "6px 8px", borderBottom: "1px solid #F1F5F9", fontFamily: "ui-monospace, Consolas, monospace" }}>{mod}</td>
                      <td style={{ padding: "6px 8px", borderBottom: "1px solid #F1F5F9" }}>{d.total}</td>
                      <td style={{ padding: "6px 8px", borderBottom: "1px solid #F1F5F9", color: "#059669" }}>{d.insert ?? "-"}</td>
                      <td style={{ padding: "6px 8px", borderBottom: "1px solid #F1F5F9", color: "#64748B" }}>{d.existing ?? "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Step 3 */}
      {dryRunRes && !commitRes && (
        <div className="va-card" style={{ padding: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 12.5, color: "#475569" }}>
            确认后将加域级互斥锁并原子合并入库，完成后自动刷新规则与 DRG 缓存及租户基线指纹。
          </span>
          <button
            type="button"
            className="va-btn va-btn-accent"
            onClick={() => void handleCommit()}
            disabled={busy === "commit" || dryRunRes.diff_summary.consortium_catalog_blocked}
          >
            {busy === "commit" ? "正在提交入库..." : "③ 确认提交导入"}
          </button>
        </div>
      )}

      {commitRes && (
        <div className="va-card" style={{ padding: 16, background: "#ECFDF5", borderColor: "#A7F3D0", color: "#065F46" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 }}>
            <CheckCircle2 size={18} /> 资产包导入完成（{commitRes.job_code}）
          </div>
          <div style={{ fontSize: 12.5, marginTop: 6 }}>
            向量同步策略：<strong>{commitRes.vector_sync_strategy}</strong>
            {commitRes.rollback_snapshot_ready ? " ｜ 核心 5 表回滚快照已就绪" : ""}
            {(commitRes.retained_shared_assets || []).length > 0
              ? ` ｜ 回滚默认保留共享目录：${(commitRes.retained_shared_assets || []).join("、")}`
              : ""}
            {" ｜ "}写入汇总：{JSON.stringify(commitRes.counts)}
          </div>
        </div>
      )}
    </div>
  );
};
