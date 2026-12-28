import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  Database,
  FileEdit,
  Gauge,
  Link2,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Wrench
} from "lucide-react";
import { PaginationBar } from "../../components/PaginationBar";
import { apiFetch } from "../../lib/api";
import "./wikiCenter.css";

export interface TriageLintIssue {
  id: number;
  wiki_page_id: number | null;
  rule_id: number | null;
  issue_type: string;
  severity: string;
  description: string;
  suggested_patch?: Record<string, unknown>;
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
  invalid_diag_pattern: "诊断匹配异常",
  expired_policy: "政策已过期",
  missing_citation: "缺失原文溯源",
  orphan_link: "孤立图谱节点",
  threshold_conflict: "阈值规则冲突",
  scene_latency_risk: "场景延迟风险",
  tier_override_target_missing: "覆写目标缺失",
  tier_override_blocked: "底线锁冲突",
  tier_override_invalid_direction: "逆向/同级覆写",
  tier_duplicate_override: "重复覆写冲突",
  drift: "政策漂移",
  conflict: "政策冲突"
};

const AUTO_FIXABLE_SET = new Set([
  "orphan_link",
  "expired_policy",
  "version_drift",
  "scene_latency_risk",
  "dataset_or_contract_broken"
]);

const BATCH_FIX_LABEL: Record<string, string> = {
  orphan_link: "一键删除全部悬空边",
  expired_policy: "一键归档全部过期政策",
  version_drift: "一键同步全部规则版本",
  scene_latency_risk: "一键移出事前开单场景",
  dataset_or_contract_broken: "一键尝试启用关联数据集"
};

interface WikiTriageInboxProps {
  lintIssues?: TriageLintIssue[];
  onTriggerLint: () => Promise<void>;
  onResolveIssue: (issueId: number) => Promise<void>;
  onOpenPolicy: (pageId: number) => void;
  onOpenRule?: (ruleId: number) => void;
  onOpenDatasets?: () => void;
  onOpenIndicators?: () => void;
  onVerifyPolicy: (pageId: number) => Promise<void>;
  onRefreshAll: () => Promise<void>;
}

interface PaginatedLintResponse {
  total: number;
  by_issue_type: Record<string, number>;
  items: TriageLintIssue[];
}

interface PaginatedPendingResponse {
  total?: number;
  items: PendingPageItem[];
}

export const WikiTriageInbox: React.FC<WikiTriageInboxProps> = ({
  onTriggerLint,
  onResolveIssue,
  onOpenPolicy,
  onOpenRule,
  onOpenDatasets,
  onOpenIndicators,
  onVerifyPolicy,
  onRefreshAll
}) => {
  const [filter, setFilter] = useState<"all" | "lint" | "review">("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [issueTypeFilter, setIssueTypeFilter] = useState("");
  const [keywordInput, setKeywordInput] = useState("");
  const [appliedKeyword, setAppliedKeyword] = useState("");
  const [pagedLintIssues, setPagedLintIssues] = useState<TriageLintIssue[]>([]);
  const [lintTotal, setLintTotal] = useState(0);
  const [byIssueType, setByIssueType] = useState<Record<string, number>>({});
  const [pendingPages, setPendingPages] = useState<PendingPageItem[]>([]);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string>("");
  const [selectedIssueIds, setSelectedIssueIds] = useState<number[]>([]);
  const [diffLines, setDiffLines] = useState<string[]>([]);
  const [diffMeta, setDiffMeta] = useState<{ prev: number | null; cur: number } | null>(null);
  const [issueDiffLines, setIssueDiffLines] = useState<string[]>([]);
  const [issueDiffMeta, setIssueDiffMeta] = useState<{ prev: number | null; cur: number } | null>(null);
  const [citFormOpen, setCitFormOpen] = useState(false);
  const [rawSources, setRawSources] = useState<Array<{ id: number; title: string }>>([]);
  const [citRawId, setCitRawId] = useState("");
  const [citSecRef, setCitSecRef] = useState("第1条");
  const [citQuote, setCitQuote] = useState("");
  const [actionMsg, setActionMsg] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    let cancelled = false;
    const loadPageData = async () => {
      setLoading(true);
      try {
        const offset = (page - 1) * pageSize;
        const makeLintQs = (lim: number, off: number) => {
          const qs = new URLSearchParams({
            status: "open",
            paginated: "true",
            limit: String(lim),
            offset: String(off)
          });
          if (issueTypeFilter) qs.set("issue_type", issueTypeFilter);
          if (appliedKeyword.trim()) qs.set("keyword", appliedKeyword.trim());
          return qs.toString();
        };
        const makeRevQs = (lim: number, off: number) => {
          const qs = new URLSearchParams({
            status: "pending_review",
            limit: String(lim),
            offset: String(off)
          });
          if (appliedKeyword.trim()) qs.set("keyword", appliedKeyword.trim());
          return qs.toString();
        };

        let nextLint: TriageLintIssue[] = [];
        let nextLintTotal = 0;
        let nextByType: Record<string, number> = {};
        let nextRev: PendingPageItem[] = [];
        let nextRevTotal = 0;

        if (filter === "lint") {
          const [lRes, rRes] = await Promise.all([
            apiFetch<PaginatedLintResponse>(`/api/v1/wiki/lint-issues?${makeLintQs(pageSize, offset)}`),
            apiFetch<PaginatedPendingResponse>(`/api/v1/wiki/pages?${makeRevQs(1, 0)}`)
          ]);
          nextLint = lRes.items || [];
          nextLintTotal = lRes.total ?? nextLint.length;
          nextByType = lRes.by_issue_type || {};
          nextRev = [];
          nextRevTotal = rRes.total ?? (rRes.items || []).length;
        } else if (filter === "review") {
          const [rRes, lRes] = await Promise.all([
            apiFetch<PaginatedPendingResponse>(`/api/v1/wiki/pages?${makeRevQs(pageSize, offset)}`),
            apiFetch<PaginatedLintResponse>(`/api/v1/wiki/lint-issues?${makeLintQs(1, 0)}`)
          ]);
          nextRev = rRes.items || [];
          nextRevTotal = rRes.total ?? nextRev.length;
          nextLint = [];
          nextLintTotal = lRes.total ?? 0;
          nextByType = lRes.by_issue_type || {};
        } else {
          const lRes = await apiFetch<PaginatedLintResponse>(
            `/api/v1/wiki/lint-issues?${makeLintQs(pageSize, offset)}`
          );
          nextLint = lRes.items || [];
          nextLintTotal = lRes.total ?? nextLint.length;
          nextByType = lRes.by_issue_type || {};
          const rem = pageSize - nextLint.length;
          if (rem > 0) {
            const revOffset = Math.max(0, offset - nextLintTotal);
            const rRes = await apiFetch<PaginatedPendingResponse>(
              `/api/v1/wiki/pages?${makeRevQs(rem, revOffset)}`
            );
            nextRev = rRes.items || [];
            nextRevTotal = rRes.total ?? nextRev.length;
          } else {
            const rRes = await apiFetch<PaginatedPendingResponse>(
              `/api/v1/wiki/pages?${makeRevQs(1, 0)}`
            );
            nextRev = [];
            nextRevTotal = rRes.total ?? (rRes.items || []).length;
          }
        }

        if (cancelled) return;
        const activeTotal =
          filter === "lint"
            ? nextLintTotal
            : filter === "review"
              ? nextRevTotal
              : nextLintTotal + nextRevTotal;
        const loadedCount = nextLint.length + nextRev.length;
        if (loadedCount === 0 && page > 1 && activeTotal > 0) {
          setPage((p) => Math.max(1, p - 1));
          return;
        }
        setPagedLintIssues(nextLint);
        setLintTotal(nextLintTotal);
        setByIssueType(nextByType);
        setPendingPages(nextRev);
        setPendingTotal(nextRevTotal);
        setSelectedIssueIds([]);
      } catch {
        if (!cancelled) {
          setPagedLintIssues([]);
          setPendingPages([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadPageData();
    return () => {
      cancelled = true;
    };
  }, [filter, page, pageSize, issueTypeFilter, appliedKeyword, reloadTick]);

  const queue: TriageItem[] = useMemo(() => {
    const lintItems: TriageItem[] = pagedLintIssues.map((iss) => ({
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
  }, [pagedLintIssues, pendingPages, filter]);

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
    setCitFormOpen(false);
    setCitQuote("");
    setIssueDiffLines([]);
    setIssueDiffMeta(null);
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
      if (
        selectedItem?.kind === "lint" &&
        selectedItem.issue.issue_type === "version_drift" &&
        selectedItem.issue.wiki_page_id &&
        selectedItem.issue.wiki_page_id > 0
      ) {
        const pid = selectedItem.issue.wiki_page_id;
        void apiFetch<{ current_version: number; previous_version: number | null; diff_lines: string[] }>(
          `/api/v1/wiki/pages/${pid}/diff`
        )
          .then((d) => {
            setIssueDiffLines(d.diff_lines || []);
            setIssueDiffMeta({ prev: d.previous_version, cur: d.current_version });
          })
          .catch(() => {
            setIssueDiffLines([]);
            setIssueDiffMeta(null);
          });
      }
    }
  }, [selectedItem?.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const triggerReload = () => setReloadTick((t) => t + 1);

  const handleLintRun = async () => {
    setBusy("lint");
    setActionErr("");
    try {
      await onTriggerLint();
      triggerReload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "巡检失败");
    } finally {
      setBusy("");
    }
  };

  const handleResolve = async (id: number) => {
    setBusy(`resolve:${id}`);
    setActionErr("");
    setActionMsg("");
    try {
      await onResolveIssue(id);
      setActionMsg(`已忽略告警 #${id}`);
      triggerReload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "忽略告警失败");
    } finally {
      setBusy("");
    }
  };

  const handleApplyFix = async (
    iss: TriageLintIssue,
    action:
      | "auto"
      | "archive_policy"
      | "extend_policy"
      | "sync_rule_version"
      | "delete_link"
      | "shift_rule_scene"
      | "enable_dataset"
  ) => {
    setBusy(`fix:${iss.id}:${action}`);
    setActionErr("");
    setActionMsg("");
    try {
      const res = await apiFetch<{ message?: string; applied_action?: string }>(
        `/api/v1/wiki/lint-issues/${iss.id}/apply-fix`,
        {
          method: "POST",
          body: JSON.stringify({ action })
        }
      );
      setActionMsg(res.message || `已完成修补 #${iss.id}`);
      await onRefreshAll();
      triggerReload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "执行修复失败");
    } finally {
      setBusy("");
    }
  };

  const handleBatchAction = async (
    action: "apply_fix" | "resolve",
    target: { issueIds?: number[]; issueType?: string }
  ) => {
    const label =
      action === "resolve"
        ? "批量忽略"
        : target.issueType
          ? BATCH_FIX_LABEL[target.issueType] || "批量修复"
          : "批量一键修复";
    const countHint = target.issueIds ? `${target.issueIds.length} 条选中告警` : `全部 ${lintTotal} 条「${ISSUE_TYPE_LABEL[target.issueType || ""] || target.issueType}」告警`;
    if (!window.confirm(`确认对 ${countHint} 执行「${label}」？`)) return;
    setBusy(`batch:${action}`);
    setActionErr("");
    setActionMsg("");
    try {
      const res = await apiFetch<{ summary?: string; succeeded: number; skipped: number; errors?: Array<{ message: string }> }>(
        "/api/v1/wiki/lint-issues/batch-action",
        {
          method: "POST",
          body: JSON.stringify({
            action,
            issue_ids: target.issueIds,
            issue_type: target.issueType
          })
        }
      );
      if (res.errors && res.errors.length > 0 && res.succeeded === 0) {
        setActionErr(`${res.summary || "批量操作未成功"}（原因：${res.errors[0].message}）`);
      } else {
        setActionMsg(res.summary || `已完成批量处理（成功 ${res.succeeded}，跳过 ${res.skipped}）`);
      }
      setSelectedIssueIds([]);
      await onRefreshAll();
      triggerReload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "批量操作失败");
    } finally {
      setBusy("");
    }
  };

  const openInlineCitationForm = async () => {
    setCitFormOpen((v) => !v);
    if (rawSources.length > 0) return;
    try {
      const res = await apiFetch<{ items?: Array<{ id: number; title: string }> }>("/api/v1/wiki/raw-sources?limit=50");
      const list = res.items || [];
      setRawSources(list);
      if (list.length > 0 && !citRawId) setCitRawId(String(list[0].id));
    } catch {
      setRawSources([]);
    }
  };

  const submitInlineCitation = async (iss: TriageLintIssue) => {
    if (!iss.wiki_page_id || iss.wiki_page_id <= 0) return;
    if (!citRawId || !citQuote.trim()) {
      setActionErr("请选择原文文件并填写引文摘录");
      return;
    }
    setBusy(`cit:${iss.id}`);
    setActionErr("");
    setActionMsg("");
    try {
      await apiFetch(`/api/v1/wiki/pages/${iss.wiki_page_id}/citations`, {
        method: "POST",
        body: JSON.stringify({
          raw_source_id: Number(citRawId),
          section_ref: citSecRef.trim() || "补充溯源",
          quote_text: citQuote.trim()
        })
      });
      setCitFormOpen(false);
      setCitQuote("");
      setActionMsg(`已补挂原文溯源并自动关闭告警 #${iss.id}`);
      await onRefreshAll();
      triggerReload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "补挂原文溯源失败");
    } finally {
      setBusy("");
    }
  };

  const handleVerify = async (pid: number) => {
    setBusy(`verify:${pid}`);
    setActionErr("");
    setActionMsg("");
    try {
      await onVerifyPolicy(pid);
      setActionMsg(`政策 #${pid} 已审核发布生效`);
      await onRefreshAll();
      triggerReload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "审核发布失败");
    } finally {
      setBusy("");
    }
  };

  const toggleSelectIssue = (id: number, checked: boolean) => {
    setSelectedIssueIds((prev) => (checked ? (prev.includes(id) ? prev : [...prev, id]) : prev.filter((x) => x !== id)));
  };

  const visibleLintIds = pagedLintIssues.map((x) => x.id);
  const allVisibleLintSelected =
    visibleLintIds.length > 0 && visibleLintIds.every((id) => selectedIssueIds.includes(id));

  const renderPatchLocator = (patch?: Record<string, unknown>) => {
    if (!patch) return null;
    const rows: Array<{ label: string; value: string }> = [];
    if (patch.feature_code) rows.push({ label: "指标编码", value: String(patch.feature_code) });
    if (patch.dataset_code) rows.push({ label: "数据集编码", value: String(patch.dataset_code) });
    if (patch.source_wiki_version !== undefined) rows.push({ label: "最新政策版本", value: `V${String(patch.source_wiki_version)}` });
    if (patch.term_code) rows.push({ label: "异常诊断词条", value: String(patch.term_code) });
    if (patch.current_pattern !== undefined && patch.current_pattern !== "") rows.push({ label: "当前匹配词", value: String(patch.current_pattern) });
    if (patch.reason) rows.push({ label: "异常原因", value: String(patch.reason) });
    if (patch.link_id !== undefined) rows.push({ label: "悬空边 ID", value: `#${String(patch.link_id)}` });
    if (patch.catalog_code) rows.push({ label: "目录编码", value: String(patch.catalog_code) });
    if (patch.metric && patch.required_op && patch.required_value !== undefined) {
      rows.push({
        label: "高层级要求阈值",
        value: `${String(patch.metric)} ${String(patch.required_op)} ${String(patch.required_value)}`
      });
    }
    if (patch.missing_target) rows.push({ label: "缺失目标规则", value: String(patch.missing_target) });
    if (patch.locked_target) rows.push({ label: "已锁定底线规则", value: String(patch.locked_target) });
    if (patch.target_code) rows.push({ label: "目标规则", value: String(patch.target_code) });
    if (Array.isArray(patch.duplicate_rules) && patch.duplicate_rules.length > 0) {
      rows.push({ label: "冲突重复规则", value: patch.duplicate_rules.map(String).join("、") });
    }
    if (Array.isArray(patch.recommended_scenes) && patch.recommended_scenes.length > 0) {
      rows.push({ label: "建议迁移场景", value: patch.recommended_scenes.map(String).join(" / ") });
    }
    if (rows.length === 0) return null;
    return (
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))",
          gap: 8,
          padding: 12,
          borderRadius: 10,
          background: "#ffffff",
          border: "1px dashed #cbd5e1",
          fontSize: 12
        }}
      >
        {rows.map((r) => (
          <div key={r.label} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <span style={{ fontSize: 11, color: "#64748b" }}>{r.label}</span>
            <span style={{ fontWeight: 700, color: "#0f172a", fontFamily: "ui-monospace, Consolas, monospace", wordBreak: "break-all" }}>
              {r.value}
            </span>
          </div>
        ))}
      </div>
    );
  };

  // Extract threshold comparison pattern (e.g. "<35g/L ... <30g/L") for clear side-by-side display
  const parseThresholds = (desc: string): { oldVal: string; newVal: string } | null => {
    const matches = desc.match(/[≤<>]=?\s*\d+(?:\.\d+)?\s*[a-zA-Z/%]+/g);
    if (matches && matches.length >= 2) {
      return { oldVal: matches[0], newVal: matches[1] };
    }
    return null;
  };

  const totalCount = lintTotal + pendingTotal;
  const activeTotal =
    filter === "lint" ? lintTotal : filter === "review" ? pendingTotal : totalCount;
  const issueTypeOptions = useMemo(
    () =>
      Object.entries(byIssueType)
        .filter(([, cnt]) => cnt > 0)
        .sort((a, b) => b[1] - a[1]),
    [byIssueType]
  );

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
            onClick={() => {
              setFilter("all");
              setPage(1);
            }}
          >
            全部 {totalCount}
          </button>
          <button
            type="button"
            className={`wk-quick-tab ${filter === "lint" ? "active" : ""}`}
            onClick={() => {
              setFilter("lint");
              setPage(1);
            }}
          >
            漂移与告警 {lintTotal}
          </button>
          <button
            type="button"
            className={`wk-quick-tab ${filter === "review" ? "active" : ""}`}
            onClick={() => {
              setFilter("review");
              setPage(1);
            }}
          >
            待复核 {pendingTotal}
          </button>
        </div>

        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <select
            className="select"
            style={{ width: 132, padding: "4px 6px", fontSize: 11.5 }}
            value={issueTypeFilter}
            onChange={(e) => {
              const val = e.target.value;
              setIssueTypeFilter(val);
              if (val && filter === "review") setFilter("lint");
              setPage(1);
            }}
          >
            <option value="">全部告警类型</option>
            {issueTypeOptions.map(([code, cnt]) => (
              <option key={code} value={code}>
                {ISSUE_TYPE_LABEL[code] || code} ({cnt})
              </option>
            ))}
          </select>
          <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
            <Search size={12} style={{ position: "absolute", left: 7, top: 8, color: "#94a3b8" }} />
            <input
              className="input"
              style={{ width: "100%", height: 28, padding: "0 8px 0 23px", fontSize: 11.5 }}
              value={keywordInput}
              onChange={(e) => setKeywordInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setAppliedKeyword(keywordInput);
                  setPage(1);
                }
              }}
              placeholder="搜告警描述或标题..."
            />
          </div>
          {appliedKeyword && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 28, padding: "0 6px", fontSize: 11 }}
              onClick={() => {
                setKeywordInput("");
                setAppliedKeyword("");
                setPage(1);
              }}
              title="清除搜索"
            >
              ✕
            </button>
          )}
        </div>

        {/* Quick fix-all-of-type or multi-select batch toolbar */}
        {visibleLintIds.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, fontSize: 11.5, color: "#475569", padding: "0 2px" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={allVisibleLintSelected}
                onChange={(e) => setSelectedIssueIds(e.target.checked ? visibleLintIds : [])}
              />
              <span>全选本页告警</span>
            </label>
            {selectedIssueIds.length > 0 && (
              <span style={{ color: "#4338ca", fontWeight: 700 }}>已选 {selectedIssueIds.length}</span>
            )}
          </div>
        )}

        {selectedIssueIds.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
              padding: "6px 8px",
              borderRadius: 8,
              background: "#eef2ff",
              border: "1px solid #c7d2fe",
              fontSize: 11.5
            }}
          >
            <button
              type="button"
              className="btn btn-sm btn-primary"
              style={{ height: 24, fontSize: 11, padding: "0 8px" }}
              disabled={busy.startsWith("batch:")}
              onClick={() => void handleBatchAction("apply_fix", { issueIds: selectedIssueIds })}
            >
              <Wrench size={11} /> 批量修复 ({selectedIssueIds.length})
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 24, fontSize: 11, padding: "0 8px" }}
              disabled={busy.startsWith("batch:")}
              onClick={() => void handleBatchAction("resolve", { issueIds: selectedIssueIds })}
            >
              批量忽略
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 24, fontSize: 11, padding: "0 6px" }}
              onClick={() => setSelectedIssueIds([])}
            >
              取消
            </button>
          </div>
        )}

        {selectedIssueIds.length === 0 &&
          issueTypeFilter &&
          AUTO_FIXABLE_SET.has(issueTypeFilter) &&
          lintTotal > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{
                width: "100%",
                justifyContent: "center",
                background: "#ecfdf5",
                borderColor: "#a7f3d0",
                color: "#047857",
                fontWeight: 700,
                fontSize: 11.5
              }}
              disabled={busy.startsWith("batch:")}
              onClick={() => void handleBatchAction("apply_fix", { issueType: issueTypeFilter })}
            >
              <Wrench size={12} /> {BATCH_FIX_LABEL[issueTypeFilter] || "一键修复同类"} ({lintTotal})
            </button>
          )}

        <div className="wk-page-list">
          {loading && (
            <div style={{ padding: 18, textAlign: "center", color: "#64748b", fontSize: 12 }}>
              加载中...
            </div>
          )}
          {!loading && queue.map((item) => {
            const active = selectedItem?.key === item.key;
            if (item.kind === "lint") {
              const iss = item.issue;
              const isBlock = iss.severity === "block";
              const checked = selectedIssueIds.includes(iss.id);
              return (
                <div
                  key={item.key}
                  onClick={() => setSelectedKey(item.key)}
                  className={`wk-triage-item ${isBlock ? "sev-block" : "sev-warn"} ${active ? "active" : ""}`}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                    <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => toggleSelectIssue(iss.id, e.target.checked)}
                      />
                      <span className={`pill ${isBlock ? "pill-red" : "pill-amber"}`} style={{ fontSize: 10.5, padding: "1px 7px" }}>
                        {ISSUE_TYPE_LABEL[iss.issue_type] || iss.issue_type}
                      </span>
                    </div>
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
          {!loading && queue.length === 0 && (
            <div style={{ padding: 24, textAlign: "center", color: "#059669", background: "#ecfdf5", borderRadius: 10, fontSize: 12.5 }}>
              <CheckCircle2 size={20} style={{ marginBottom: 6 }} />
              <div>{appliedKeyword || issueTypeFilter ? "当前筛选条件下暂无待办项" : "所有政策与规则均已同步健康，暂无待办项"}</div>
            </div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4, flexShrink: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 11.5, color: "#64748b", padding: "0 4px" }}>
            <span>每页条数</span>
            <select
              className="select"
              style={{ width: 86, padding: "2px 6px", fontSize: 11.5 }}
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value) || 20);
                setPage(1);
              }}
            >
              <option value={10}>10 条/页</option>
              <option value={20}>20 条/页</option>
              <option value={50}>50 条/页</option>
            </select>
          </div>
          <PaginationBar
            compact
            total={activeTotal}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </div>
      </div>

      {/* Right Actionable Detail Pane */}
      <div className="wk-triage-detail">
        {(actionMsg || actionErr) && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 9,
              fontSize: 12.5,
              border: `1px solid ${actionErr ? "#fecaca" : "#a7f3d0"}`,
              background: actionErr ? "#fef2f2" : "#ecfdf5",
              color: actionErr ? "#991b1b" : "#065f46",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8
            }}
          >
            <span>{actionErr || actionMsg}</span>
            <button
              type="button"
              style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}
              onClick={() => {
                setActionMsg("");
                setActionErr("");
              }}
            >
              ✕
            </button>
          </div>
        )}

        {selectedItem?.kind === "lint" ? (
          (() => {
            const iss = selectedItem.issue;
            const thr = parseThresholds(iss.description);
            const isBlock = iss.severity === "block";
            const isAutoFixable = AUTO_FIXABLE_SET.has(iss.issue_type);
            return (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #eef2f6", paddingBottom: 14 }}>
                  <div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                      <span className={`pill ${isBlock ? "pill-red" : "pill-amber"}`} style={{ fontSize: 11.5 }}>
                        <AlertTriangle size={12} /> {ISSUE_TYPE_LABEL[iss.issue_type] || iss.issue_type}
                      </span>
                      <span className="pill pill-gray" style={{ fontSize: 11 }}>严重级：{iss.severity}</span>
                      {isAutoFixable && (
                        <span className="pill pill-green" style={{ fontSize: 11 }}>支持原地一键修复</span>
                      )}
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

                {renderPatchLocator(iss.suggested_patch)}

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

                {iss.issue_type === "version_drift" && issueDiffLines.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      关联政策变更差异{issueDiffMeta ? `（v${issueDiffMeta.prev ?? "-"} → v${issueDiffMeta.cur}）` : ""}：
                    </div>
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11.5, maxHeight: 240, overflowY: "auto" }}>
                      {issueDiffLines.map((line, i) => (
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
                      ))}
                    </div>
                  </div>
                )}

                {iss.issue_type === "missing_citation" && citFormOpen && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, padding: 14, borderRadius: 10, background: "#f0fdf4", border: "1px solid #bbf7d0" }}>
                    <strong style={{ fontSize: 13, color: "#166534" }}>原地补挂原文溯源（提交后自动关闭此告警）</strong>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 140px", gap: 8 }}>
                      <select
                        className="select"
                        style={{ fontSize: 12 }}
                        value={citRawId}
                        onChange={(e) => setCitRawId(e.target.value)}
                      >
                        <option value="">选择原始政策文件...</option>
                        {rawSources.map((rs) => (
                          <option key={rs.id} value={String(rs.id)}>
                            #{rs.id} · {rs.title}
                          </option>
                        ))}
                      </select>
                      <input
                        className="input"
                        style={{ fontSize: 12 }}
                        value={citSecRef}
                        onChange={(e) => setCitSecRef(e.target.value)}
                        placeholder="条款号，如 第1条"
                      />
                    </div>
                    <textarea
                      className="input"
                      rows={3}
                      style={{ fontSize: 12, padding: 8 }}
                      value={citQuote}
                      onChange={(e) => setCitQuote(e.target.value)}
                      placeholder="粘贴原文关键条款摘录..."
                    />
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        disabled={busy === `cit:${iss.id}`}
                        onClick={() => void submitInlineCitation(iss)}
                      >
                        <Link2 size={12} /> {busy === `cit:${iss.id}` ? "挂载中..." : "保存溯源并关闭告警"}
                      </button>
                      <button type="button" className="btn btn-sm" onClick={() => setCitFormOpen(false)}>
                        取消
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ marginTop: "auto", paddingTop: 14, borderTop: "1px solid #eef2f6", display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {/* 1. orphan_link */}
                  {iss.issue_type === "orphan_link" && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleApplyFix(iss, "delete_link")}
                      disabled={busy.startsWith(`fix:${iss.id}:`)}
                    >
                      <Trash2 size={14} />
                      {busy === `fix:${iss.id}:delete_link` ? "删除中..." : "删除悬空边并修补"}
                    </button>
                  )}

                  {/* 2. expired_policy */}
                  {iss.issue_type === "expired_policy" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleApplyFix(iss, "archive_policy")}
                        disabled={busy.startsWith(`fix:${iss.id}:`)}
                      >
                        <Archive size={14} />
                        {busy === `fix:${iss.id}:archive_policy` ? "归档中..." : "一键废止归档"}
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void handleApplyFix(iss, "extend_policy")}
                        disabled={busy.startsWith(`fix:${iss.id}:`)}
                      >
                        <CalendarPlus size={14} />
                        {busy === `fix:${iss.id}:extend_policy` ? "延期中..." : "延期 1 年"}
                      </button>
                    </>
                  )}

                  {/* 3. version_drift */}
                  {iss.issue_type === "version_drift" && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleApplyFix(iss, "sync_rule_version")}
                      disabled={busy.startsWith(`fix:${iss.id}:`)}
                    >
                      <RefreshCw size={14} />
                      {busy === `fix:${iss.id}:sync_rule_version` ? "同步中..." : "同步规则至最新政策版本"}
                    </button>
                  )}

                  {/* 4. scene_latency_risk */}
                  {iss.issue_type === "scene_latency_risk" && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void handleApplyFix(iss, "shift_rule_scene")}
                      disabled={busy.startsWith(`fix:${iss.id}:`)}
                    >
                      <Wrench size={14} />
                      {busy === `fix:${iss.id}:shift_rule_scene` ? "调整中..." : "移出事前开单场景"}
                    </button>
                  )}

                  {/* 5. dataset_or_contract_broken */}
                  {iss.issue_type === "dataset_or_contract_broken" && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => void handleApplyFix(iss, "enable_dataset")}
                        disabled={busy.startsWith(`fix:${iss.id}:`)}
                      >
                        <Database size={14} />
                        {busy === `fix:${iss.id}:enable_dataset` ? "启用中..." : "重新启用该数据集"}
                      </button>
                      {onOpenDatasets && (
                        <button type="button" className="btn" onClick={onOpenDatasets}>
                          前往数据集管理 <ArrowUpRight size={14} />
                        </button>
                      )}
                    </>
                  )}

                  {/* 6. indicator_unconfigured */}
                  {iss.issue_type === "indicator_unconfigured" && onOpenIndicators && (
                    <button type="button" className="btn btn-primary" onClick={onOpenIndicators}>
                      <Gauge size={14} /> 前往指标字典配通取数 <ArrowUpRight size={14} />
                    </button>
                  )}

                  {/* 7. missing_citation */}
                  {iss.issue_type === "missing_citation" && iss.wiki_page_id && iss.wiki_page_id > 0 && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => void openInlineCitationForm()}
                    >
                      <Link2 size={14} /> 原地补挂原文溯源
                    </button>
                  )}

                  {/* Secondary navigation & ignore */}
                  {iss.rule_id && onOpenRule && (
                    <button
                      type="button"
                      className={`btn ${isAutoFixable || iss.issue_type === "indicator_unconfigured" ? "" : "btn-primary"}`}
                      onClick={() => onOpenRule(iss.rule_id!)}
                    >
                      {isAutoFixable ? "去规则中心查看/调整" : "去规则中心修复"} <ArrowUpRight size={14} />
                    </button>
                  )}
                  {iss.wiki_page_id && iss.wiki_page_id > 0 ? (
                    <button type="button" className="btn" onClick={() => onOpenPolicy(iss.wiki_page_id!)}>
                      <FileEdit size={14} /> 查看关联政策正文
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="btn"
                    style={{ marginLeft: "auto", color: "#64748b" }}
                    onClick={() => void handleResolve(iss.id)}
                    disabled={busy === `resolve:${iss.id}`}
                    title="不修改底层数据，仅关闭该告警提示"
                  >
                    {busy === `resolve:${iss.id}` ? "提交中..." : "仅忽略"}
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
