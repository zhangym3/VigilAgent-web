import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowUpRight, CheckCircle2, FileEdit, RefreshCw, Send } from "lucide-react";
import { apiFetch } from "../../lib/api";
import "./wikiCenter.css";

export interface TriageLintIssue {
  id: number;
  wiki_page_id: number | null;
  rule_id: number | null;
  issue_type: string;
  severity: string;
  description: string;
  status: string;
}

interface PendingPageItem {
  id: number;
  title: string;
  page_type: string;
  authority_level: number;
  version: number;
  status: string;
}

type TriageItem =
  | { kind: "lint"; key: string; issue: TriageLintIssue }
  | { kind: "review"; key: string; page: PendingPageItem };

const ISSUE_TYPE_LABEL: Record<string, string> = {
  threshold_drift: "规则阈值漂移",
  version_drift: "版本漂移",
  indicator_unconfigured: "指标待配通",
  dataset_or_contract_broken: "数据集/契约断链",
  expired_policy: "政策已过期",
  missing_citation: "缺失原文溯源",
  orphan_link: "孤立图谱节点",
  threshold_conflict: "阈值规则冲突",
  scene_latency_risk: "场景延迟风险"
};

interface WikiTriageInboxProps {
  lintIssues: TriageLintIssue[];
  onTriggerLint: () => Promise<void>;
  onResolveIssue: (issueId: number) => Promise<void>;
  onOpenPolicy: (pageId: number) => void;
  onOpenRule?: (ruleId: number) => void;
  onVerifyPolicy: (pageId: number) => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

export const WikiTriageInbox: React.FC<WikiTriageInboxProps> = ({
  lintIssues,
  onTriggerLint,
  onResolveIssue,
  onOpenPolicy,
  onOpenRule,
  onVerifyPolicy,
  onRefreshAll
}) => {
  const [filter, setFilter] = useState<"all" | "lint" | "review">("all");
  const [pendingPages, setPendingPages] = useState<PendingPageItem[]>([]);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [diffLines, setDiffLines] = useState<string[]>([]);
  const [diffMeta, setDiffMeta] = useState<{ prev: number | null; cur: number } | null>(null);
  const [loadingPending, setLoadingPending] = useState(false);
  const [busy, setBusy] = useState("");

  const loadPending = async () => {
    setLoadingPending(true);
    try {
      const res = await apiFetch<{ items: PendingPageItem[] }>(
        "/api/v1/wiki/pages?status=pending_review&limit=50&offset=0"
      );
      setPendingPages(res.items || []);
    } catch {
      setPendingPages([]);
    } finally {
      setLoadingPending(false);
    }
  };

  useEffect(() => {
    void loadPending();
  }, [lintIssues.length]);

  const queue: TriageItem[] = useMemo(() => {
    const lintItems: TriageItem[] = lintIssues.map((iss) => ({
      kind: "lint",
      key: `lint:${iss.id}`,
      issue: iss
    }));
    const revItems: TriageItem[] = pendingPages.map((pg) => ({
      kind: "review",
      key: `review:${pg.id}`,
      page: pg
    }));
    if (filter === "lint") return lintItems;
    if (filter === "review") return revItems;
    return [...lintItems, ...revItems];
  }, [lintIssues, pendingPages, filter]);

  const selectedItem = useMemo(
    () => queue.find((x) => x.key === selectedKey) || queue[0] || null,
    [queue, selectedKey]
  );

  useEffect(() => {
    if (selectedItem && selectedItem.key !== selectedKey) {
      setSelectedKey(selectedItem.key);
    }
  }, [selectedItem, selectedKey]);

  useEffect(() => {
    if (selectedItem?.kind === "review") {
      const pid = selectedItem.page.id;
      void apiFetch<{ current_version: number; previous_version: number | null; diff_lines: string[] }>(
        `/api/v1/wiki/pages/${pid}/diff`
      )
        .then((d) => {
          setDiffLines(d.diff_lines || []);
          setDiffMeta({ prev: d.previous_version, cur: d.current_version });
        })
        .catch(() => {
          setDiffLines([]);
          setDiffMeta(null);
        });
    } else {
      setDiffLines([]);
      setDiffMeta(null);
    }
  }, [selectedItem?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLintRun = async () => {
    setBusy("lint");
    try {
      await onTriggerLint();
      await loadPending();
    } finally {
      setBusy("");
    }
  };

  const handleResolve = async (id: number) => {
    setBusy(`resolve:${id}`);
    try {
      await onResolveIssue(id);
      await loadPending();
    } finally {
      setBusy("");
    }
  };

  const handleVerify = async (pid: number) => {
    setBusy(`verify:${pid}`);
    try {
      await onVerifyPolicy(pid);
      await loadPending();
      await onRefreshAll();
    } finally {
      setBusy("");
    }
  };

  // Extract threshold comparison pattern (e.g. "<35g/L ... <30g/L") for clear side-by-side display
  const parseThresholds = (desc: string): { oldVal: string; newVal: string } | null => {
    const matches = desc.match(/[≤<>]=?\s*\d+(?:\.\d+)?\s*[a-zA-Z/%]+/g);
    if (matches && matches.length >= 2) {
      return { oldVal: matches[0], newVal: matches[1] };
    }
    return null;
  };

  const totalCount = lintIssues.length + pendingPages.length;

  return (
    <div className="wk-triage-grid">
      {/* Left Queue */}
      <div className="wk-triage-queue">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <strong style={{ fontSize: 15, color: "#0f172a" }}>待办队列 ({totalCount})</strong>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void handleLintRun()}
            disabled={busy === "lint"}
          >
            <RefreshCw size={12} /> {busy === "lint" ? "巡检中..." : "立即巡检"}
          </button>
        </div>

        <div className="wk-quick-tabs" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className={`wk-quick-tab ${filter === "all" ? "active" : ""}`}
            onClick={() => setFilter("all")}
          >
            全部 {totalCount}
          </button>
          <button
            type="button"
            className={`wk-quick-tab ${filter === "lint" ? "active" : ""}`}
            onClick={() => setFilter("lint")}
          >
            漂移与告警 {lintIssues.length}
          </button>
          <button
            type="button"
            className={`wk-quick-tab ${filter === "review" ? "active" : ""}`}
            onClick={() => setFilter("review")}
          >
            待复核 {pendingPages.length}
          </button>
        </div>

        <div className="wk-page-list">
          {queue.map((item) => {
            const active = selectedItem?.key === item.key;
            if (item.kind === "lint") {
              const iss = item.issue;
              const isBlock = iss.severity === "block";
              return (
                <div
                  key={item.key}
                  onClick={() => setSelectedKey(item.key)}
                  className={`wk-triage-item ${isBlock ? "sev-block" : "sev-warn"} ${active ? "active" : ""}`}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                    <span className={`pill ${isBlock ? "pill-red" : "pill-amber"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                      {ISSUE_TYPE_LABEL[iss.issue_type] || iss.issue_type}
                    </span>
                    <span style={{ fontSize: 10.5, color: "#64748b" }}>#{iss.id}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "#0f172a", fontWeight: 600, lineHeight: 1.45 }}>
                    {iss.description.length > 48 ? `${iss.description.slice(0, 46)}…` : iss.description}
                  </div>
                </div>
              );
            }
            const pg = item.page;
            return (
              <div
                key={item.key}
                onClick={() => setSelectedKey(item.key)}
                className={`wk-triage-item sev-review ${active ? "active" : ""}`}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                    待复核修订
                  </span>
                  <span style={{ fontSize: 10.5, color: "#64748b" }}>v{pg.version}</span>
                </div>
                <div style={{ fontSize: 12.5, color: "#0f172a", fontWeight: 600, lineHeight: 1.45 }}>
                  {pg.title}
                </div>
              </div>
            );
          })}
          {!loadingPending && queue.length === 0 && (
            <div style={{ padding: 24, textAlign: "center", color: "#059669", background: "#ecfdf5", borderRadius: 10, fontSize: 12.5 }}>
              <CheckCircle2 size={20} style={{ marginBottom: 6 }} />
              <div>所有政策与规则均已同步健康，暂无待办项</div>
            </div>
          )}
        </div>
      </div>

      {/* Right Actionable Detail Pane */}
      <div className="wk-triage-detail">
        {selectedItem?.kind === "lint" ? (
          (() => {
            const iss = selectedItem.issue;
            const thr = parseThresholds(iss.description);
            const isBlock = iss.severity === "block";
            return (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #eef2f6", paddingBottom: 14 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span className={`pill ${isBlock ? "pill-red" : "pill-amber"}`} style={{ fontSize: 11.5 }}>
                        <AlertTriangle size={12} /> {ISSUE_TYPE_LABEL[iss.issue_type] || iss.issue_type}
                      </span>
                      <span className="pill pill-gray" style={{ fontSize: 11 }}>严重级：{iss.severity}</span>
                    </div>
                    <h3 style={{ margin: 0, fontSize: 19, color: "#0f172a" }}>
                      治理待办 #{iss.id} · {ISSUE_TYPE_LABEL[iss.issue_type] || iss.issue_type}
                    </h3>
                  </div>
                  <span className="pill pill-amber" style={{ fontSize: 11.5 }}>待处理</span>
                </div>

                <div style={{ padding: 14, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 13.5, lineHeight: 1.65, color: "#1e293b" }}>
                  {iss.description}
                </div>

                {thr && (
                  <div className="wk-diff-compare">
                    <div className="wk-diff-old">
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>− 原规则 / 原有阈值</div>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>{thr.oldVal}</div>
                    </div>
                    <div className="wk-diff-new">
                      <div style={{ fontWeight: 700, marginBottom: 4 }}>+ 最新政策标准</div>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>{thr.newVal}</div>
                    </div>
                  </div>
                )}

                <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid #eef2f6", display: "flex", gap: 10, flexWrap: "wrap" }}>
                  {iss.rule_id && onOpenRule && (
                    <button type="button" className="btn btn-primary" onClick={() => onOpenRule(iss.rule_id!)}>
                      去规则中心同步修复 <ArrowUpRight size={14} />
                    </button>
                  )}
                  {iss.wiki_page_id && (
                    <button type="button" className="btn" onClick={() => onOpenPolicy(iss.wiki_page_id!)}>
                      <FileEdit size={14} /> 查看关联政策正文
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void handleResolve(iss.id)}
                    disabled={busy === `resolve:${iss.id}`}
                  >
                    <CheckCircle2 size={14} style={{ color: "#059669" }} />
                    {busy === `resolve:${iss.id}` ? "提交中..." : "标记已修补"}
                  </button>
                </div>
              </>
            );
          })()
        ) : selectedItem?.kind === "review" ? (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #eef2f6", paddingBottom: 14 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <span className="pill pill-blue" style={{ fontSize: 11.5 }}>待复核修订草稿</span>
                  <span className="pill pill-gray" style={{ fontSize: 11 }}>
                    L{selectedItem.page.authority_level} · v{selectedItem.page.version}
                  </span>
                </div>
                <h3 style={{ margin: 0, fontSize: 19, color: "#0f172a" }}>{selectedItem.page.title}</h3>
              </div>
              {diffMeta && (
                <span className="pill pill-gray tabular" style={{ fontSize: 11.5 }}>
                  对比：v{diffMeta.prev ?? "-"} → v{diffMeta.cur}
                </span>
              )}
            </div>

            <div style={{ fontSize: 12.5, color: "#475569" }}>
              人工审核发布前，线上审核与 AI 政策问答将继续服务上一已发布快照。以下为本次修订差异：
            </div>

            <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12, maxHeight: 340, overflowY: "auto" }}>
              {diffLines.length > 0 ? (
                diffLines.map((line, i) => (
                  <div
                    key={i}
                    style={{
                      padding: "1px 6px",
                      borderRadius: 4,
                      background: line.startsWith("+") ? "#ecfdf5" : line.startsWith("-") ? "#fef2f2" : "transparent",
                      color: line.startsWith("+") ? "#065f46" : line.startsWith("-") ? "#991b1b" : "#334155",
                      whiteSpace: "pre-wrap"
                    }}
                  >
                    {line}
                  </div>
                ))
              ) : (
                <div style={{ color: "#64748b" }}>暂无历史差异（可能为首次草稿），可点击下方打开正文复核。</div>
              )}
            </div>

            <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid #eef2f6", display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void handleVerify(selectedItem.page.id)}
                disabled={busy === `verify:${selectedItem.page.id}`}
              >
                <Send size={14} /> {busy === `verify:${selectedItem.page.id}` ? "发布中..." : "审核发布生效"}
              </button>
              <button type="button" className="btn" onClick={() => onOpenPolicy(selectedItem.page.id)}>
                <FileEdit size={14} /> 打开政策正文编辑
              </button>
            </div>
          </>
        ) : (
          <div style={{ margin: "auto", textAlign: "center", color: "#64748b", fontSize: 13.5 }}>
            当前没有待处理的漂移告警或待复核修订，可点击左侧「立即巡检」发起全链路检查。
          </div>
        )}
      </div>
    </div>
  );
};
