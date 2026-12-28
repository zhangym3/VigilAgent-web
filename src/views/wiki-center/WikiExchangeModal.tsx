import React, { useEffect, useState } from "react";
import { CheckCircle2, Download, Upload, X } from "lucide-react";
import {
  PublishPolicy,
  WikiCommitRes,
  WikiConflictPolicy,
  WikiDryRunRes,
  WikiExportFormat,
  WikiStatusFilter,
  commitWikiImport,
  dryRunWikiUpload,
  exportWikiFull
} from "../../api/exchangeApi";

interface WikiExchangeModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (msg: string) => void;
}

export const WikiExchangeModal: React.FC<WikiExchangeModalProps> = ({ open, onClose, onImported }) => {
  const [tab, setTab] = useState<"export" | "import">("export");

  // Export state
  const [expFmt, setExpFmt] = useState<WikiExportFormat>("vpkg");
  const [statusFilter, setStatusFilter] = useState<WikiStatusFilter>("all");
  const [incBlobs, setIncBlobs] = useState(true);
  const [incRevs, setIncRevs] = useState(true);
  const [incLint, setIncLint] = useState(false);
  const [releaseTag, setReleaseTag] = useState("");

  // Import state
  const [file, setFile] = useState<File | null>(null);
  const [conflictPolicy, setConflictPolicy] = useState<WikiConflictPolicy>("upsert");
  const [publishPolicy, setPublishPolicy] = useState<PublishPolicy>("force_draft");
  const [linkRules, setLinkRules] = useState(true);
  const [adoptBlobs, setAdoptBlobs] = useState(true);
  const [adoptRevs, setAdoptRevs] = useState(true);
  const [adoptLint, setAdoptLint] = useState(false);
  const [dryRunRes, setDryRunRes] = useState<WikiDryRunRes | null>(null);
  const [commitRes, setCommitRes] = useState<WikiCommitRes | null>(null);

  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (open) {
      setErr("");
      setDryRunRes(null);
      setCommitRes(null);
      setFile(null);
    }
  }, [open]);

  if (!open) return null;

  const handleExport = async () => {
    setBusy("export");
    setErr("");
    try {
      const res = await exportWikiFull({
        format: expFmt,
        status_filter: statusFilter,
        distribution_mode: "same_org",
        include_raw_blobs: incBlobs,
        include_revisions: incRevs,
        include_lint_issues: incLint,
        release_tag: releaseTag.trim() || null
      });
      onImported(`知识库导出完成：${res.filename}`);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "导出失败");
    } finally {
      setBusy("");
    }
  };

  const handleDryRun = async () => {
    if (!file) {
      setErr("请选择 .vpkg.zip 知识库包");
      return;
    }
    setBusy("dry-run");
    setErr("");
    setCommitRes(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("conflict_policy", conflictPolicy);
      fd.append("publish_policy", publishPolicy);
      fd.append("link_rules", linkRules ? "true" : "false");
      fd.append("adopt_raw_blobs", adoptBlobs ? "true" : "false");
      fd.append("adopt_revisions", adoptRevs ? "true" : "false");
      fd.append("adopt_lint_issues", adoptLint ? "true" : "false");
      const res = await dryRunWikiUpload(fd);
      setDryRunRes(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "预检失败");
    } finally {
      setBusy("");
    }
  };

  const handleCommit = async () => {
    if (!dryRunRes) return;
    setBusy("commit");
    setErr("");
    try {
      const res = await commitWikiImport({
        job_code: dryRunRes.job_code,
        conflict_policy: conflictPolicy,
        publish_policy: publishPolicy,
        link_rules: linkRules,
        adopt_raw_blobs: adoptBlobs,
        adopt_revisions: adoptRevs,
        adopt_lint_issues: adoptLint
      });
      setCommitRes(res);
      onImported(`知识库导入完成（新增 ${res.counts.wiki_pages_inserted ?? 0} 页，缝合规则 ${res.stitched_rule_codes.length} 条）`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提交导入失败");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 660, maxHeight: "88vh", overflowY: "auto" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <strong style={{ fontSize: 15.5 }}>LLM 政策知识库全量导入导出</strong>
          <button type="button" onClick={onClose} style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748B" }}>
            <X size={16} />
          </button>
        </div>

        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          <button type="button" className={`va-btn va-btn-sm ${tab === "export" ? "va-btn-accent" : ""}`} onClick={() => setTab("export")}>
            <Download size={13} /> 全量导出
          </button>
          <button type="button" className={`va-btn va-btn-sm ${tab === "import" ? "va-btn-accent" : ""}`} onClick={() => setTab("import")}>
            <Upload size={13} /> 全量导入
          </button>
        </div>

        {tab === "export" ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>导出格式</div>
                <select className="select" value={expFmt} onChange={(e) => setExpFmt(e.target.value as WikiExportFormat)} style={{ width: "100%", fontSize: 12.5 }}>
                  <option value="vpkg">全量迁移包（.vpkg.zip，含 6 表 + 原文）</option>
                  <option value="wiki_md">Markdown 归档（.wiki-md.zip，可读审阅）</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>页面范围</div>
                <select className="select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as WikiStatusFilter)} style={{ width: "100%", fontSize: 12.5 }}>
                  <option value="all">全状态（含草稿 / 待复核 / 已归档）</option>
                  <option value="verified_only">仅已发布生效（verified）</option>
                </select>
              </div>
            </div>

            <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 7, fontSize: 12 }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={incBlobs} onChange={(e) => setIncBlobs(e.target.checked)} disabled={expFmt === "wiki_md"} />
                打包成对原始政策文件（.txt + .sections.json，按 SHA-256 去重）
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={incRevs} onChange={(e) => setIncRevs(e.target.checked)} />
                包含版本修订审计日志（wiki_revision）
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={incLint} onChange={(e) => setIncLint(e.target.checked)} />
                包含政策体检工单（wiki_lint_issue，跨院建议关闭）
              </label>
            </div>

            <input
              className="input"
              value={releaseTag}
              onChange={(e) => setReleaseTag(e.target.value)}
              placeholder="版本标签（可选，如 2026.12-wiki-v1）"
              style={{ fontSize: 12.5 }}
            />

            {err && <div style={{ padding: "8px 10px", borderRadius: 8, background: "#FEF2F2", color: "#DC2626", fontSize: 12 }}>{err}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" onClick={onClose}>取消</button>
              <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void handleExport()} disabled={busy === "export"}>
                <Download size={13} /> {busy === "export" ? "打包中..." : "立即导出下载"}
              </button>
            </div>
          </div>
        ) : commitRes ? (
          <div style={{ padding: 16, borderRadius: 12, background: "#ECFDF5", border: "1px solid #A7F3D0" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: "#065F46" }}>
              <CheckCircle2 size={18} /> 知识库导入完成（任务 {commitRes.job_code}）
            </div>
            <div style={{ fontSize: 12.5, color: "#047857", marginTop: 8, lineHeight: 1.7 }}>
              原文新建：{commitRes.counts.raw_sources_created ?? 0} ｜ 恢复对象文件：{commitRes.counts.blobs_restored ?? 0}<br />
              知识页新增：{commitRes.counts.wiki_pages_inserted ?? 0} ｜ 更新：{commitRes.counts.wiki_pages_updated ?? 0} ｜ 跳过：{commitRes.counts.wiki_pages_skipped ?? 0}<br />
              引文：{commitRes.counts.wiki_citations ?? 0} ｜ 图谱边：{commitRes.counts.wiki_links ?? 0} ｜ 双向缝合规则：{commitRes.stitched_rule_codes.length}<br />
              向量同步策略：<strong>{commitRes.vector_sync_strategy === "needs_rebuild" ? "超过批量阈值，已标记 NEEDS_REBUILD（请前往 AI 智算中心触发重建）" : commitRes.vector_sync_strategy === "outbox_incremental" ? `已投递增量 Outbox（upsert ${commitRes.counts.vector_outbox_upserts ?? 0} / delete ${commitRes.counts.vector_outbox_deletes ?? 0}）` : "无需向量同步"}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 12 }}>
              <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={onClose}>完成</button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ padding: 12, borderRadius: 10, border: "1px dashed #CBD5E1", background: "#F8FAFC" }}>
              <input
                type="file"
                accept=".zip"
                onChange={(e) => {
                  setFile(e.target.files?.[0] || null);
                  setDryRunRes(null);
                }}
              />
              {file && <div style={{ fontSize: 12, color: "#475569", marginTop: 6 }}>已选：{file.name}</div>}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>冲突策略</div>
                <select className="select" value={conflictPolicy} onChange={(e) => setConflictPolicy(e.target.value as WikiConflictPolicy)} style={{ width: "100%", fontSize: 12 }}>
                  <option value="upsert">按 (slug, version) 覆盖更新（保 ID）</option>
                  <option value="skip_existing">已存在则跳过</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>发布状态门禁</div>
                <select className="select" value={publishPolicy} onChange={(e) => setPublishPolicy(e.target.value as PublishPolicy)} style={{ width: "100%", fontSize: 12 }}>
                  <option value="force_draft">全部强制置为草稿（推荐）</option>
                  <option value="keep_status">保留原状态（需授权）</option>
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6, fontSize: 12, background: "#F8FAFC", padding: 10, borderRadius: 8, border: "1px solid #E2E8F0" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={linkRules} onChange={(e) => setLinkRules(e.target.checked)} />
                自动双向缝合目标库规则溯源
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={adoptBlobs} onChange={(e) => setAdoptBlobs(e.target.checked)} />
                恢复成对原文与章节文件
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={adoptRevs} onChange={(e) => setAdoptRevs(e.target.checked)} />
                导入修订审计轨迹
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={adoptLint} onChange={(e) => setAdoptLint(e.target.checked)} />
                导入体检工单
              </label>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="va-btn va-btn-sm va-btn-soft" onClick={() => void handleDryRun()} disabled={busy === "dry-run"}>
                {busy === "dry-run" ? "预检中..." : "① 上传并执行 Dry-Run 预检"}
              </button>
            </div>

            {dryRunRes && (
              <div style={{ border: "1px solid #A7F3D0", background: "#ECFDF5", borderRadius: 10, padding: 12, fontSize: 12, color: "#065F46", lineHeight: 1.7 }}>
                <strong>预检摘要（{dryRunRes.job_code}）</strong><br />
                原文：新增 {dryRunRes.diff_summary.raw_sources.insert} / 复用 {dryRunRes.diff_summary.raw_sources.existing_dedup}（含正文 {dryRunRes.diff_summary.raw_sources.txt_blobs}、章节 {dryRunRes.diff_summary.raw_sources.section_blobs}）<br />
                知识页：新增 {dryRunRes.diff_summary.wiki_pages.insert} / 更新 {dryRunRes.diff_summary.wiki_pages.update} / 无变更 {dryRunRes.diff_summary.wiki_pages.unchanged}<br />
                引文 {dryRunRes.diff_summary.wiki_citations} ｜ 图谱边 {dryRunRes.diff_summary.wiki_links} ｜ 可自动缝合规则：<strong>{dryRunRes.diff_summary.rule_stitch_preview.matched_rule_codes.length}</strong> 条
              </div>
            )}

            {err && <div style={{ padding: "8px 10px", borderRadius: 8, background: "#FEF2F2", color: "#DC2626", fontSize: 12 }}>{err}</div>}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" onClick={onClose}>取消</button>
              <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void handleCommit()} disabled={!dryRunRes || busy === "commit"}>
                {busy === "commit" ? "提交中..." : "② 确认导入知识库"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
