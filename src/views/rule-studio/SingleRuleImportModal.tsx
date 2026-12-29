import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Play, Upload, X } from "lucide-react";
import {
  DistributionMode,
  ImportMode,
  PublishPolicy,
  SingleRuleAttachOptions,
  SingleRuleDryRunRes,
  commitSingleRule,
  dryRunSingleRuleJson,
  dryRunSingleRuleUpload
} from "../../api/exchangeApi";

interface SingleRuleImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (ruleId: number, ruleCode: string, openSandbox: boolean) => void;
}

const ATTACH_LABELS: Array<{ key: keyof SingleRuleAttachOptions; countKey: string; label: string }> = [
  { key: "include_bindings", countKey: "rule_bindings", label: "3D 规则绑定" },
  { key: "include_terms", countKey: "terms", label: "原子词条" },
  { key: "include_indicators", countKey: "indicators", label: "临床指标" },
  { key: "include_item_groups", countKey: "rule_item_groups", label: "12 类专项分组" },
  { key: "include_catalog_refs", countKey: "std_items", label: "三目与除外耗材" },
  { key: "include_policies", countKey: "policy_settings", label: "通用业务策略" },
  { key: "include_local_dicts", countKey: "local_dicts", label: "本地迁移业务字典" },
  { key: "include_his_datasets", countKey: "his_datasets", label: "HIS 数据集模板" },
  { key: "include_wiki", countKey: "wiki_pages", label: "溯源政策 Wiki" }
];

export const SingleRuleImportModal: React.FC<SingleRuleImportModalProps> = ({
  open,
  onClose,
  onImported
}) => {
  const [sourceTab, setSourceTab] = useState<"file" | "json">("file");
  const [file, setFile] = useState<File | null>(null);
  const [jsonText, setJsonText] = useState("");
  const [distMode, setDistMode] = useState<DistributionMode>("cross_org");
  const [mode, setMode] = useState<ImportMode>("upsert");
  const [newRuleCode, setNewRuleCode] = useState("");
  const [newRuleName, setNewRuleName] = useState("");
  const [publishPolicy, setPublishPolicy] = useState<PublishPolicy>("force_draft");
  const [resetUnmappedDepts, setResetUnmappedDepts] = useState(false);

  const [dryRunRes, setDryRunRes] = useState<SingleRuleDryRunRes | null>(null);
  const [adopt, setAdopt] = useState<SingleRuleAttachOptions | null>(null);
  const [deptMapping, setDeptMapping] = useState<Record<string, string>>({});
  const [commitResult, setCommitResult] = useState<{ rule_id: number; rule_code: string; rule_status: string } | null>(null);

  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (open) {
      setFile(null);
      setJsonText("");
      setDryRunRes(null);
      setAdopt(null);
      setDeptMapping({});
      setCommitResult(null);
      setNewRuleCode("");
      setNewRuleName("");
      setMode("upsert");
      setPublishPolicy("force_draft");
      setErr("");
    }
  }, [open]);

  if (!open) return null;

  const runDryRun = async () => {
    setBusy("dry-run");
    setErr("");
    setCommitResult(null);
    try {
      let res: SingleRuleDryRunRes;
      if (sourceTab === "file") {
        if (!file) throw new Error("请先选择 .vrule.json 或 .vpkg.zip 文件");
        const fd = new FormData();
        fd.append("file", file);
        fd.append("distribution_mode", distMode);
        fd.append("mode", mode);
        if (newRuleCode.trim()) fd.append("new_rule_code", newRuleCode.trim());
        if (newRuleName.trim()) fd.append("new_rule_name", newRuleName.trim());
        fd.append("publish_policy", publishPolicy);
        res = await dryRunSingleRuleUpload(fd);
      } else {
        if (!jsonText.trim()) throw new Error("请粘贴 .vrule.json 内容");
        res = await dryRunSingleRuleJson({
          vrule_json: jsonText.trim(),
          distribution_mode: distMode,
          mode,
          new_rule_code: newRuleCode.trim() || null,
          new_rule_name: newRuleName.trim() || null,
          publish_policy: publishPolicy
        });
      }
      setDryRunRes(res);
      setAdopt({ ...res.diff_summary.adopted_attachments });
      const suggested: Record<string, string> = {};
      for (const u of res.diff_summary.health.unmatched_depts || []) {
        if (u.suggested_dept_code) suggested[u.source_dept_code] = u.suggested_dept_code;
      }
      setDeptMapping(suggested);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "预检失败");
    } finally {
      setBusy("");
    }
  };

  const runCommit = async () => {
    if (!dryRunRes) return;
    setBusy("commit");
    setErr("");
    try {
      const res = await commitSingleRule({
        job_code: dryRunRes.job_code,
        mode,
        new_rule_code: newRuleCode.trim() || null,
        new_rule_name: newRuleName.trim() || null,
        adopt_attachments: adopt || undefined,
        publish_policy: publishPolicy,
        dept_mapping: deptMapping,
        reset_unmapped_depts: resetUnmappedDepts
      });
      setCommitResult({ rule_id: res.rule_id, rule_code: res.rule_code, rule_status: res.rule_status });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提交导入失败");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 720, maxHeight: "88vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Upload size={18} color="#4F46E5" />
            <strong style={{ fontSize: 15.5 }}>导入单条规则（支持二次裁剪与克隆）</strong>
          </div>
          <button type="button" onClick={onClose} style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748B" }}>
            <X size={16} />
          </button>
        </div>

        {/* Success view */}
        {commitResult ? (
          <div style={{ padding: 18, borderRadius: 12, background: "#ECFDF5", border: "1px solid #A7F3D0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#065F46", fontWeight: 700, fontSize: 14.5 }}>
              <CheckCircle2 size={18} /> 规则导入成功：{commitResult.rule_code}（状态：{commitResult.rule_status}）
            </div>
            <div style={{ fontSize: 12.5, color: "#047857", marginTop: 6 }}>
              已生成前置回滚快照并广播规则缓存失效，可前往规则工作台查看或直接进入沙箱回放验证。
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={() => {
                  onImported(commitResult.rule_id, commitResult.rule_code, false);
                  onClose();
                }}
              >
                打开规则详情
              </button>
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-accent"
                onClick={() => {
                  onImported(commitResult.rule_id, commitResult.rule_code, true);
                  onClose();
                }}
              >
                <Play size={12} /> 立即沙箱回放
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Source switcher */}
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <button type="button" className={`va-btn va-btn-sm ${sourceTab === "file" ? "va-btn-soft" : ""}`} onClick={() => setSourceTab("file")}>
                上传文件 (.vrule.json / .vpkg.zip)
              </button>
              <button type="button" className={`va-btn va-btn-sm ${sourceTab === "json" ? "va-btn-soft" : ""}`} onClick={() => setSourceTab("json")}>
                粘贴 JSON 内容
              </button>
            </div>

            {sourceTab === "file" ? (
              <div style={{ padding: 12, borderRadius: 10, border: "1px dashed #CBD5E1", background: "#F8FAFC", marginBottom: 12 }}>
                <input
                  type="file"
                  accept=".json,.zip"
                  onChange={(e) => {
                    setFile(e.target.files?.[0] || null);
                    setDryRunRes(null);
                  }}
                />
                {file && <div style={{ fontSize: 12, color: "#475569", marginTop: 6 }}>已选：{file.name}（{file.size} 字节）</div>}
              </div>
            ) : (
              <textarea
                className="textarea"
                rows={5}
                value={jsonText}
                onChange={(e) => {
                  setJsonText(e.target.value);
                  setDryRunRes(null);
                }}
                placeholder="在此粘贴导出的 .vrule.json 文本..."
                style={{ width: "100%", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11.5, marginBottom: 12 }}
              />
            )}

            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 10 }}>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>导入模式</div>
                <select className="select" value={mode} onChange={(e) => setMode(e.target.value as ImportMode)} style={{ width: "100%", fontSize: 12 }}>
                  <option value="upsert">覆盖更新（原地保 ID）</option>
                  <option value="clone_as_new">克隆为新规则（强制草稿）</option>
                  <option value="skip_if_exists">仅新建（存在则跳过）</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>分发来源</div>
                <select className="select" value={distMode} onChange={(e) => setDistMode(e.target.value as DistributionMode)} style={{ width: "100%", fontSize: 12 }}>
                  <option value="cross_org">跨院分发</option>
                  <option value="same_org">同构迁移</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>发布门禁</div>
                <select className="select" value={publishPolicy} onChange={(e) => setPublishPolicy(e.target.value as PublishPolicy)} style={{ width: "100%", fontSize: 12 }}>
                  <option value="force_draft">强制草稿（安全推荐）</option>
                  <option value="ready_only_keep_status">就绪保持原态，未就绪降草稿</option>
                  <option value="ready_shadow_rollout">就绪规则先 shadow 试跑</option>
                  <option value="keep_status">保留原发布状态（需授权）</option>
                </select>
              </div>
            </div>

            {mode === "clone_as_new" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
                <input className="input" value={newRuleCode} onChange={(e) => setNewRuleCode(e.target.value)} placeholder="新规则编码（留空自动生成）" style={{ fontSize: 12 }} />
                <input className="input" value={newRuleName} onChange={(e) => setNewRuleName(e.target.value)} placeholder="新规则名称（可选）" style={{ fontSize: 12 }} />
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
              <button type="button" className="va-btn va-btn-sm va-btn-soft" onClick={() => void runDryRun()} disabled={busy === "dry-run"}>
                {busy === "dry-run" ? "预检中..." : "① 执行 Dry-Run 预检与体检"}
              </button>
            </div>

            {/* Dry-Run Preview & Secondary Pruning */}
            {dryRunRes && adopt && (
              <div style={{ border: "1px solid #C7D2FE", borderRadius: 10, padding: 12, background: "#F8FAFC", marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <strong style={{ fontSize: 13 }}>预检结果：{dryRunRes.diff_summary.target_rule_code}</strong>
                  <span className={`va-pill ${dryRunRes.diff_summary.rule_action === "insert" ? "va-pill-emerald" : "va-pill-amber"}`}>
                    动作：{dryRunRes.diff_summary.rule_action}
                  </span>
                </div>

                {/* Health warnings */}
                {dryRunRes.diff_summary.health.warnings.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 10 }}>
                    {dryRunRes.diff_summary.health.warnings.map((w, i) => (
                      <div
                        key={i}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                          fontSize: 12,
                          padding: "5px 8px",
                          borderRadius: 6,
                          background: w.level === "error" ? "#FEF2F2" : "#FFFBEB",
                          color: w.level === "error" ? "#DC2626" : "#B45309"
                        }}
                      >
                        <AlertTriangle size={13} /> [{w.code}] {w.message}
                      </div>
                    ))}
                  </div>
                )}

                {/* Secondary pruning checkboxes */}
                <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                  二次裁剪包内附带数据（取消勾选即跳过写入，复用本院数据）
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 6, marginBottom: 10 }}>
                  {ATTACH_LABELS.map((it) => {
                    const cnt = dryRunRes.diff_summary.available_attachments[it.countKey] ?? 0;
                    return (
                      <label key={it.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: cnt > 0 ? "#0F172A" : "#94A3B8" }}>
                        <input
                          type="checkbox"
                          disabled={cnt === 0}
                          checked={Boolean(adopt[it.key]) && cnt > 0}
                          onChange={(e) => setAdopt((prev) => (prev ? { ...prev, [it.key]: e.target.checked } : prev))}
                        />
                        {it.label}（包内 {cnt}）
                      </label>
                    );
                  })}
                </div>

                {/* Cross-org dept remapping */}
                {dryRunRes.diff_summary.health.unmatched_depts.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px solid #E2E8F0" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>跨院科室编码重映射</span>
                      <label style={{ fontSize: 11.5, color: "#64748B", display: "flex", alignItems: "center", gap: 4 }}>
                        <input type="checkbox" checked={resetUnmappedDepts} onChange={(e) => setResetUnmappedDepts(e.target.checked)} />
                        未映射科室重置为全院通用
                      </label>
                    </div>
                    {dryRunRes.diff_summary.health.unmatched_depts.map((u) => (
                      <div key={u.source_dept_code} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, fontSize: 12 }}>
                        <span style={{ minWidth: 160 }}>
                          {u.source_dept_code}（{u.source_dept_name || "未知名称"}）→
                        </span>
                        <input
                          className="input"
                          value={deptMapping[u.source_dept_code] || ""}
                          onChange={(e) => setDeptMapping((prev) => ({ ...prev, [u.source_dept_code]: e.target.value }))}
                          placeholder="输入本院科室编码"
                          style={{ fontSize: 12, height: 26 }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {err && (
              <div style={{ padding: "8px 10px", borderRadius: 8, background: "#FEF2F2", color: "#DC2626", fontSize: 12, marginBottom: 10 }}>
                {err}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" onClick={onClose}>取消</button>
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-accent"
                onClick={() => void runCommit()}
                disabled={!dryRunRes || busy === "commit"}
              >
                {busy === "commit" ? "提交中..." : "② 确认导入并生成回滚快照"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
