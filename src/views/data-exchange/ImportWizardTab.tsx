import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  History,
  Lock,
  RotateCcw,
  ShieldCheck,
  Upload
} from "lucide-react";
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
import { formatBytes, labelFormat, labelModule } from "./exchangeLabels";

const CONFLICT_OPTIONS: Array<{
  value: BundleConflictPolicy;
  title: string;
  badge?: string;
  desc: string;
}> = [
  {
    value: "upsert_merge",
    title: "合并更新",
    badge: "推荐",
    desc: "已有记录按包内新版更新，同时保留本院自己新增的内容。"
  },
  {
    value: "skip_existing",
    title: "只新增不覆盖",
    desc: "遇到本院已有的编码或规则自动跳过，只补充缺少的新项。"
  },
  {
    value: "replace_scoped",
    title: "按范围替换",
    desc: "用包内内容完整对齐对应范围（请谨慎选择）。"
  }
];

const PUBLISH_OPTIONS: Array<{
  value: PublishPolicy;
  title: string;
  badge?: string;
  desc: string;
}> = [
  {
    value: "force_draft",
    title: "先存为草稿",
    badge: "最安全",
    desc: "导入的规则不立即拦截业务，人工复核确认后再启用。"
  },
  {
    value: "ready_shadow_rollout",
    title: "先试运行观察",
    desc: "数据齐备的规则只记录命中不阻断，适合正式升级前验证。"
  },
  {
    value: "ready_only_keep_status",
    title: "齐备的直接保持原态",
    desc: "所需数据已就绪的规则保持原状态，缺数据的自动降为草稿。"
  },
  {
    value: "keep_status",
    title: "完全沿用原状态",
    desc: "直接保持安装包里的启用/停用状态（需管理员授权）。"
  }
];

export const ImportWizardTab: React.FC<{
  onToast: (msg: string, isErr?: boolean) => void;
  onGoHistory?: () => void;
}> = ({ onToast, onGoHistory }) => {
  const [file, setFile] = useState<File | null>(null);
  const [isDrag, setIsDrag] = useState(false);
  const [decKey, setDecKey] = useState("");
  const [conflictPolicy, setConflictPolicy] = useState<BundleConflictPolicy>("upsert_merge");
  const [publishPolicy, setPublishPolicy] = useState<PublishPolicy>("force_draft");

  const [inspectRes, setInspectRes] = useState<BundleInspectRes | null>(null);
  const [dryRunRes, setDryRunRes] = useState<BundleDryRunRes | null>(null);
  const [commitRes, setCommitRes] = useState<BundleCommitRes | null>(null);
  const [busy, setBusy] = useState("");

  const isEncFile = Boolean(file && file.name.toLowerCase().endsWith(".enc"));

  const resetAll = () => {
    setFile(null);
    setDecKey("");
    setInspectRes(null);
    setDryRunRes(null);
    setCommitRes(null);
  };

  const pickFile = (next: File | null) => {
    setFile(next);
    setInspectRes(null);
    setDryRunRes(null);
    setCommitRes(null);
  };

  const handleInspect = async () => {
    if (!file) {
      onToast("请先选择一个 .vpkg.zip 或 .vpkg.enc 安装包", true);
      return;
    }
    if (isEncFile && !decKey.trim()) {
      onToast("这是加密安装包 (.enc)，请先输入解密口令", true);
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
      onToast(`校验通过：已识别 ${Object.keys(res.module_counts).length} 类资产（任务 ${res.job_code}）`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "上传校验失败，请检查文件或口令", true);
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
      onToast("差异预览完成，请核对无误后再点击「确认正式入库」");
    } catch (e) {
      onToast(e instanceof Error ? e.message : "差异预览失败", true);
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
      onToast(`导入成功：任务 ${res.job_code} 已完成入库`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "导入提交失败", true);
    } finally {
      setBusy("");
    }
  };

  const step1Done = Boolean(inspectRes);
  const step2Done = Boolean(dryRunRes);
  const step3Done = Boolean(commitRes);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Visual 3-Step Progress Bar */}
      <div className="va-dx-stepper" aria-label="导入步骤进度">
        <div className={`va-dx-stepper-item ${step1Done ? "is-done" : "is-active"}`}>
          <span className="va-dx-stepper-circle">{step1Done ? <Check size={14} /> : "1"}</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>上传并校验包</div>
            <div style={{ fontSize: 11.5, opacity: 0.85 }}>安全验签 / 解密读取</div>
          </div>
        </div>
        <div className={`va-dx-stepper-item ${step2Done ? "is-done" : step1Done ? "is-active" : ""}`}>
          <span className="va-dx-stepper-circle">{step2Done ? <Check size={14} /> : "2"}</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>预览变更差异</div>
            <div style={{ fontSize: 11.5, opacity: 0.85 }}>尚未写入，先看影响</div>
          </div>
        </div>
        <div className={`va-dx-stepper-item ${step3Done ? "is-done" : step2Done ? "is-active" : ""}`}>
          <span className="va-dx-stepper-circle">{step3Done ? <Check size={14} /> : "3"}</span>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>确认正式入库</div>
            <div style={{ fontSize: 11.5, opacity: 0.85 }}>出错支持一键撤回</div>
          </div>
        </div>
      </div>

      {/* Step 1: Upload & Inspect */}
      <div className="va-dx-card">
        <div className="va-dx-card-hdr">
          <div>
            <div className="va-dx-step-title">
              <span className="va-dx-step-num">1</span>
              <span>上传并校验安装包</span>
            </div>
            <div className="va-dx-subtext" style={{ marginTop: 3 }}>
              这一步只做安全检查和读取清单，不会修改本院任何线上数据。
            </div>
          </div>
          {(file || inspectRes) && (
            <button type="button" className="va-dx-btn va-dx-btn-sm" onClick={resetAll}>
              <RotateCcw size={12.5} />
              重新选择文件
            </button>
          )}
        </div>

        <div
          className={`va-dx-dropzone ${isDrag ? "is-drag" : ""} ${file ? "has-file" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setIsDrag(true);
          }}
          onDragLeave={() => setIsDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDrag(false);
            const dropped = e.dataTransfer.files?.[0] || null;
            if (dropped) pickFile(dropped);
          }}
        >
          <input
            type="file"
            accept=".zip,.enc"
            className="va-dx-dropzone-input"
            aria-label="上传资产安装包"
            onChange={(e) => pickFile(e.target.files?.[0] || null)}
          />
          <div className="va-dx-dropzone-icon">
            <Upload size={20} />
          </div>
          {file ? (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: "#0e7490" }}>{file.name}</div>
              <div style={{ fontSize: 12, color: "#64748b" }}>
                大小：{formatBytes(file.size)}
                {isEncFile ? " · 已识别为加密安装包，请在下方输入口令" : " · 点击或拖拽可更换"}
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 13.5, fontWeight: 600, color: "#0f172a" }}>
                点击选择或拖拽安装包到此处
              </div>
              <div style={{ fontSize: 12, color: "#64748b" }}>
                支持本系统导出的 <code>.vpkg.zip</code> 或加密包 <code>.vpkg.enc</code>
              </div>
            </>
          )}
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flex: "1 1 280px" }}>
            <Lock size={15} color={isEncFile ? "#b45309" : "#94a3b8"} />
            <input
              type="password"
              className={`va-dx-input ${isEncFile && !decKey.trim() ? "is-warn" : ""}`}
              style={{ maxWidth: 320 }}
              value={decKey}
              onChange={(e) => setDecKey(e.target.value)}
              placeholder={isEncFile ? "必填：请输入该加密包的解密口令" : "若是加密包 (.enc) 请填写解密口令"}
            />
          </div>
          <button
            type="button"
            className="va-dx-btn va-dx-btn-primary"
            disabled={!file || busy === "inspect"}
            onClick={() => void handleInspect()}
          >
            <ShieldCheck size={15} />
            {busy === "inspect" ? "正在校验解包..." : "开始校验安装包"}
          </button>
        </div>

        {inspectRes && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="va-dx-callout success">
              <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                校验通过！任务号 <strong className="va-dx-mono">{inspectRes.job_code}</strong> · 文件类型：
                <strong>{labelFormat(inspectRes.format)}</strong>
                {inspectRes.was_encrypted ? "（已解密）" : ""} · 共包含{" "}
                <strong>{Object.keys(inspectRes.module_counts).length}</strong> 类资产：
              </span>
            </div>
            <div className="va-dx-mod-grid">
              {Object.entries(inspectRes.module_counts).map(([k, v]) => (
                <div key={k} className="va-dx-mod-chip" title={k}>
                  <span className="va-dx-mod-chip-name">{labelModule(k)}</span>
                  <span className="va-dx-mod-chip-num">{v.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Conflict Policy & Diff Preview */}
      {inspectRes && (
        <div className="va-dx-card">
          <div>
            <div className="va-dx-step-title">
              <span className="va-dx-step-num">2</span>
              <span>选择处理方式并预览差异</span>
            </div>
            <div className="va-dx-subtext" style={{ marginTop: 3 }}>
              设定遇到相同编码或规则时怎么处理；点击「预览变更差异」后可先看到新增与已有数量。
            </div>
          </div>

          <div className="va-dx-field">
            <span className="va-dx-field-label">遇到已存在的数据时如何处理？</span>
            <div className="va-dx-radio-grid">
              {CONFLICT_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`va-dx-radio-card ${conflictPolicy === opt.value ? "active" : ""}`}
                  onClick={() => setConflictPolicy(opt.value)}
                >
                  <span className="va-dx-radio-title">
                    {opt.title}
                    {opt.badge && <span className="va-dx-badge va-dx-badge-cyan">{opt.badge}</span>}
                  </span>
                  <span className="va-dx-radio-desc">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="va-dx-field">
            <span className="va-dx-field-label">导入后的新规则是否立即生效？</span>
            <div className="va-dx-radio-grid">
              {PUBLISH_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  className={`va-dx-radio-card ${publishPolicy === opt.value ? "active" : ""}`}
                  onClick={() => setPublishPolicy(opt.value)}
                >
                  <span className="va-dx-radio-title">
                    {opt.title}
                    {opt.badge && <span className="va-dx-badge va-dx-badge-green">{opt.badge}</span>}
                  </span>
                  <span className="va-dx-radio-desc">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="va-dx-btn va-dx-btn-soft"
              disabled={busy === "dry-run"}
              onClick={() => void handleDryRun()}
            >
              {busy === "dry-run" ? "正在比对差异..." : "预览变更差异（不写入）"}
              <ArrowRight size={14} />
            </button>
          </div>

          {dryRunRes && (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {dryRunRes.diff_summary.consortium_catalog_blocked && (
                <div className="va-dx-callout danger">
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    当前医院为医共体成员院，标准共享目录由牵头总院统一维护，因此系统将拦截写入此包含标准目录的资产包。
                  </span>
                </div>
              )}

              {(dryRunRes.diff_summary.ignored_modules || []).length > 0 && (
                <div className="va-dx-callout warn">
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>
                    为保护本院现有数据，以下内容已自动跳过不写入：
                    <strong>
                      {(dryRunRes.diff_summary.ignored_modules || []).map(labelModule).join("、")}
                    </strong>
                  </span>
                </div>
              )}

              {(dryRunRes.diff_summary.warnings || []).map((w) => (
                <div key={w.code} className="va-dx-callout warn">
                  <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
                  <span>{w.message}</span>
                </div>
              ))}

              <div className="va-dx-table-wrap">
                <table className="va-dx-table">
                  <thead>
                    <tr>
                      <th>资产模块</th>
                      <th style={{ textAlign: "right" }}>包内总数</th>
                      <th style={{ textAlign: "right" }}>预计新增</th>
                      <th style={{ textAlign: "right" }}>本院已有</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(dryRunRes.diff_summary.module_diff).map(([mod, d]) => (
                      <tr key={mod}>
                        <td>
                          <strong>{labelModule(mod)}</strong>
                          <span style={{ marginLeft: 8, fontSize: 11, color: "#94a3b8" }} className="va-dx-mono">
                            {mod}
                          </span>
                        </td>
                        <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {d.total.toLocaleString()}
                        </td>
                        <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {d.insert != null ? (
                            <span className="va-dx-badge va-dx-badge-green">+{d.insert.toLocaleString()}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                        <td style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {d.existing != null ? (
                            <span className="va-dx-badge va-dx-badge-slate">{d.existing.toLocaleString()}</span>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Step 3: Commit */}
      {dryRunRes && !commitRes && (
        <div className="va-dx-action-bar">
          <div className="va-dx-summary-line">
            确认无误后将安全写入本院数据库，并自动留存快照。如果导入后发现问题，随时可在「<strong>操作记录与撤回</strong>」中一键退回。
          </div>
          <button
            type="button"
            className="va-dx-btn va-dx-btn-primary"
            disabled={busy === "commit" || dryRunRes.diff_summary.consortium_catalog_blocked}
            onClick={() => void handleCommit()}
          >
            {busy === "commit" ? "正在正式入库..." : "③ 确认正式入库"}
          </button>
        </div>
      )}

      {commitRes && (
        <div className="va-dx-card" style={{ background: "#ecfdf5", borderColor: "#a7f3d0" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#065f46", fontSize: 15, fontWeight: 700 }}>
            <CheckCircle2 size={20} />
            导入成功！（任务号 {commitRes.job_code}）
          </div>
          <div style={{ fontSize: 12.5, color: "#047857", lineHeight: 1.6 }}>
            {commitRes.rollback_snapshot_ready
              ? "已自动保存回滚快照，如需还原可随时撤回。"
              : "已写入完成并刷新系统缓存。"}
            {(commitRes.retained_shared_assets || []).length > 0
              ? ` 若后续撤回，将默认保留共享目录：${(commitRes.retained_shared_assets || []).map(labelModule).join("、")}。`
              : ""}
          </div>

          <div className="va-dx-mod-grid">
            {Object.entries(commitRes.counts || {}).map(([k, v]) => (
              <div key={k} className="va-dx-mod-chip" style={{ background: "#ffffff", borderColor: "#a7f3d0" }} title={k}>
                <span className="va-dx-mod-chip-name">{labelModule(k)}</span>
                <span className="va-dx-mod-chip-num" style={{ color: "#047857" }}>
                  {Number(v).toLocaleString()}
                </span>
              </div>
            ))}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="va-dx-btn" onClick={resetAll}>
              继续导入下一个包
            </button>
            {onGoHistory && (
              <button type="button" className="va-dx-btn va-dx-btn-primary" onClick={onGoHistory}>
                <History size={14} />
                查看操作记录 / 撤回
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
