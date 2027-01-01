import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Archive,
  ArrowUpRight,
  BookOpen,
  BookText,
  CheckCircle2,
  ChevronDown,
  Edit3,
  FileText,
  GitBranch,
  Link2,
  MoreHorizontal,
  PanelRightOpen,
  Plus,
  Save,
  Search,
  Send,
  Sparkles,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import { WikiCitationItem, WikiMarkdown } from "../../components/WikiMarkdown";
import { GovernanceBanner } from "../../layout/AppShell";
import { ExtensionSlot } from "../../shell/ExtensionSlot";
import { useModules } from "../../shell/ModuleContext";
import { ComplianceKnowledgeGraph } from "./ComplianceKnowledgeGraph";
import { WikiFileLibrary } from "./WikiFileLibrary";
import { TriageLintIssue, WikiTriageInbox } from "./WikiTriageInbox";
import { WikiCopilotDrawer } from "./WikiCopilotDrawer";
import { WikiExchangeModal } from "./WikiExchangeModal";
import "./wikiCenter.css";

const PAGE_TYPE_OPTIONS: Array<{ code: string; label: string }> = [
  { code: "policy_regulation", label: "医保法规与支付限定" },
  { code: "clinical_evidence", label: "临床规范与举证要求" },
  { code: "precedent_sop", label: "院内审签判例与 SOP" }
];

const EXTRA_PAGE_TYPE_LABELS: Record<string, string> = {
  drug_limit: "医保法规与支付限定",
  regulation: "医保法规与支付限定",
  material_policy: "医保法规与支付限定",
  catalog_policy: "医保法规与支付限定",
  item_limit: "医保法规与支付限定",
  service_price: "医保法规与支付限定",
  consumable_policy: "医保法规与支付限定",
  clinical_guideline: "临床规范与举证要求",
  drg_guide: "医保法规与支付限定",
  insur_policy: "医保法规与支付限定",
  precedent_case: "院内审签判例与 SOP",
  rule_guide: "院内审签判例与 SOP",
  glossary_meta: "院内审签判例与 SOP"
};

const SUB_DOMAIN_OPTIONS: Array<{ code: string; label: string }> = [
  { code: "drug", label: "药品" },
  { code: "material", label: "耗材" },
  { code: "service_item", label: "诊疗立项" },
  { code: "appeal_case", label: "判例" },
  { code: "sop", label: "SOP" }
];

const SUB_DOMAIN_LABEL: Record<string, string> = {
  drug: "药品",
  material: "耗材",
  service_item: "诊疗立项",
  price: "服务价格",
  catalog_limit: "目录限定",
  fly_check: "飞检法规",
  clinical_guideline: "临床指南",
  coding: "编码",
  indicator_def: "指标口径",
  sop: "审核SOP",
  appeal_case: "审签判例"
};

const LEGACY_TO_CANONICAL: Record<string, string> = {
  policy_regulation: "policy_regulation",
  regulation: "policy_regulation",
  drug_limit: "policy_regulation",
  material_policy: "policy_regulation",
  catalog_policy: "policy_regulation",
  item_limit: "policy_regulation",
  service_price: "policy_regulation",
  consumable_policy: "policy_regulation",
  clinical_evidence: "clinical_evidence",
  clinical_guideline: "clinical_evidence",
  drg_settlement: "policy_regulation",
  drg_guide: "policy_regulation",
  insur_policy: "policy_regulation",
  precedent_sop: "precedent_sop",
  precedent_case: "precedent_sop",
  rule_guide: "precedent_sop",
  glossary_meta: "precedent_sop"
};

const PAGE_TYPE_LABEL: Record<string, string> = {
  ...EXTRA_PAGE_TYPE_LABELS,
  ...Object.fromEntries(PAGE_TYPE_OPTIONS.map((x) => [x.code, x.label]))
};

const AUTH_LABEL: Record<number, string> = {
  1: "L1 国家法规",
  2: "L2 省市医保",
  3: "L3 院内规范",
  4: "L4 判例共识"
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  verified: { label: "已生效", cls: "pill-green" },
  pending_review: { label: "待复核", cls: "pill-amber" },
  draft: { label: "草稿", cls: "pill-gray" },
  archived: { label: "已归档", cls: "pill-red" }
};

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

interface WikiSummary {
  id: number;
  slug: string;
  title: string;
  page_type: string;
  canonical_page_type?: string;
  sub_domain?: string[];
  authority_level: number;
  version: number;
  status: string;
  owner_org_id?: string;
  is_inherited?: boolean;
  share_scope?: string;
  promotion_status?: string | null;
  has_drift?: boolean;
  open_issue_count?: number;
  open_issue_types?: string[];
  highest_issue_severity?: string | null;
}

interface WikiLinkItem {
  id: number;
  target_type: string;
  target_ref: string;
  relation_type: string;
  resolved_rule_id?: number | null;
}

interface WikiDetail {
  id: number;
  slug: string;
  page_type: string;
  canonical_page_type?: string;
  sub_domain?: string[];
  granularity?: string;
  authority_level: number;
  title: string;
  content_md: string;
  effective_from: string;
  effective_to: string;
  version: number;
  status: string;
  has_unpublished_draft?: boolean;
  verified_by: string | null;
  chunk_count?: number;
  citations: WikiCitationItem[];
  links: WikiLinkItem[];
  owner_org_id?: string;
  is_inherited?: boolean;
  share_scope?: string;
  promotion_status?: string | null;
  open_lint_issues?: TriageLintIssue[];
}

interface TreeStats {
  total_pages: number;
  by_status: { verified: number; pending_review: number; draft: number; archived: number };
  by_page_type: Record<string, number>;
  by_sub_domain?: Record<string, number>;
  open_lint_issues: number;
  drift_pages: number;
  lint_alert_pages?: number;
  attention_pages?: number;
}

interface RevisionItem {
  id: number;
  version: number;
  change_summary: string | null;
  status: string | null;
  actor_name: string | null;
  created_at: string | null;
  has_snapshot: boolean;
}

interface ReadinessItem {
  feature_code: string;
  label: string;
  kind: string;
  readiness: "native" | "configured" | "unconfigured" | "emr_fact";
  suggested_resolver: Record<string, unknown> | null;
}

interface ReadinessOut {
  page_id: number;
  title: string;
  items: ReadinessItem[];
  all_objective_ready: boolean;
  has_unstructured_evidence: boolean;
  recommended_scenes: string[];
  suggested_trigger_on: "true" | "false";
}

export const WikiCenter: React.FC<{
  focusPageId?: number;
  externalView?: "kb" | "files" | "triage" | "graph";
  onViewChange?: (view: "kb" | "files" | "triage" | "graph") => void;
  gov?: GovernanceBanner;
  onOpenRule?: (ruleId: number) => void;
  onOpenAiAuthoring?: (pageId: number) => void;
  onOpenCatalog?: (keyword: string) => void;
  onOpenDatasets?: () => void;
  onOpenIndicators?: () => void;
  onOpenAudit?: () => void;
  onOpenModuleHub?: () => void;
  readOnly?: boolean;
}> = ({ focusPageId, externalView, onViewChange, gov, onOpenRule, onOpenAiAuthoring, onOpenCatalog, onOpenDatasets, onOpenIndicators, onOpenAudit, onOpenModuleHub, readOnly = false }) => {
  const { isEnabled } = useModules();
  const aiSlotEnabled = isEnabled("ai_hub");
  const [inlineQ, setInlineQ] = useState("");
  const [inlineBusy, setInlineBusy] = useState(false);
  const [inlineTurns, setInlineTurns] = useState<Array<{ q: string; a: string }>>([]);
  const [workspaceMode, setWorkspaceMode] = useState<"kb" | "files" | "triage" | "graph">(externalView || "kb");
  useEffect(() => {
    if (externalView) setWorkspaceMode(externalView);
  }, [externalView]);
  const switchWorkspaceMode = useCallback(
    (view: "kb" | "files" | "triage" | "graph") => {
      setWorkspaceMode(view);
      onViewChange?.(view);
    },
    [onViewChange]
  );
  const [filesRefreshSignal, setFilesRefreshSignal] = useState(0);
  const [autoOutlineRawId, setAutoOutlineRawId] = useState<number | null>(null);
  const [verifyGateOpen, setVerifyGateOpen] = useState(false);
  const [verifyExemptChecked, setVerifyExemptChecked] = useState(false);
  const [verifyExemptReason, setVerifyExemptReason] = useState("");
  const [rawSourcesBrief, setRawSourcesBrief] = useState<Array<{ id: number; title: string }>>([]);
  const [citRawId, setCitRawId] = useState("");
  const [citSecRef, setCitSecRef] = useState("第1条");
  const [citQuote, setCitQuote] = useState("");
  const [docSubTab, setDocSubTab] = useState<"content" | "lineage" | "history">("content");
  const [graphFocusPageId, setGraphFocusPageId] = useState<number | undefined>(undefined);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotInitialQ, setCopilotInitialQ] = useState<string>("");
  const [moreOpen, setMoreOpen] = useState(false);
  const [rightRailOpen, setRightRailOpen] = useState(false);
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 1280px)").matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1280px)");
    const onChange = (e: MediaQueryListEvent) => setIsNarrowViewport(e.matches);
    setIsNarrowViewport(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const [pages, setPages] = useState<WikiSummary[]>([]);
  const [totalWikiPages, setTotalWikiPages] = useState(0);
  const [stats, setStats] = useState<TreeStats | null>(null);
  const [wikiPage, setWikiPage] = useState(1);
  const [wikiPageSize] = useState(10);
  const [kw, setKw] = useState("");
  const [quickFilter, setQuickFilter] = useState<"all" | "attention" | "verified">("all");
  const [typeFilter, setTypeFilter] = useState("");
  const [subDomainFilter, setSubDomainFilter] = useState("");
  const [hideCatalogDetails, setHideCatalogDetails] = useState(false);
  const [authFilter, setAuthFilter] = useState("");

  const [detail, setDetail] = useState<WikiDetail | null>(null);
  const [activeCitIdx, setActiveCitIdx] = useState<number>(0);
  const [lintIssues, setLintIssues] = useState<TriageLintIssue[]>([]);
  const [readiness, setReadiness] = useState<ReadinessOut | null>(null);

  // In-page Revision & Diff state
  const [revisions, setRevisions] = useState<RevisionItem[]>([]);
  const [fromVer, setFromVer] = useState<string>("");
  const [toVer, setToVer] = useState<string>("");
  const [diffData, setDiffData] = useState<{ current_version: number; previous_version: number | null; diff_lines: string[] } | null>(null);

  // Inline Edit state
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editMd, setEditMd] = useState("");
  const [editType, setEditType] = useState("policy_regulation");
  const [editSubDomains, setEditSubDomains] = useState<string[]>([]);
  const [editLevel, setEditLevel] = useState(1);
  const [editFrom, setEditFrom] = useState("2020-01-01");
  const [editTo, setEditTo] = useState("2099-12-31");
  const [editNote, setEditNote] = useState("");

  // Policy-to-Rule Modal
  const [p2rOpen, setP2rOpen] = useState(false);
  const [p2rItemsText, setP2rItemsText] = useState("");
  const [p2rTriggerOn, setP2rTriggerOn] = useState<"false" | "true">("false");

  // Upload & Compile Modal
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadMode, setUploadMode] = useState<"file" | "text">("file");
  const [upFile, setUpFile] = useState<File | null>(null);
  const [upTitle, setUpTitle] = useState("");
  const [upDocNo, setUpDocNo] = useState("");
  const [upLevel, setUpLevel] = useState(1);
  const [upPageType, setUpPageType] = useState("policy_regulation");
  const [upSubDomains, setUpSubDomains] = useState<string[]>([]);
  const [upText, setUpText] = useState("");

  // Inline Quick-Card Link Adder
  const [addLinkOpen, setAddLinkOpen] = useState(false);
  const [lkTargetType, setLkTargetType] = useState("catalog_item");
  const [lkTargetRef, setLkTargetRef] = useState("");
  const [lkRelation, setLkRelation] = useState("limits");

  const [draftedRuleId, setDraftedRuleId] = useState<number | null>(null);
  const [wikiExchangeOpen, setWikiExchangeOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");

  const loadReadinessSilent = useCallback(async (pageId: number) => {
    try {
      const r = await apiFetch<ReadinessOut>(`/api/v1/wiki/pages/${pageId}/indicator-readiness`);
      setReadiness(r);
      setP2rTriggerOn(r.suggested_trigger_on);
    } catch {
      setReadiness(null);
    }
  }, []);

  const loadPageDetail = useCallback(async (pageId: number) => {
    try {
      const d = await apiFetch<WikiDetail>(`/api/v1/wiki/pages/${pageId}`);
      setDetail(d);
      setEditTitle(d.title);
      setEditMd(d.content_md);
      setEditType(d.canonical_page_type || (PAGE_TYPE_OPTIONS.some((x) => x.code === d.page_type) ? d.page_type : "policy_regulation"));
      setEditSubDomains(d.sub_domain || []);
      setEditLevel(d.authority_level);
      setEditFrom(d.effective_from);
      setEditTo(d.effective_to);
      setEditNote("");
      setActiveCitIdx(0);
      setIsEditing(false);
      setMoreOpen(false);
      setAddLinkOpen(false);
      void loadReadinessSilent(pageId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载政策正文失败");
    }
  }, [loadReadinessSilent]);

  const loadAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        limit: String(wikiPageSize),
        offset: String((wikiPage - 1) * wikiPageSize)
      });
      if (kw.trim()) qs.set("keyword", kw.trim());
      if (typeFilter) qs.set("page_type", typeFilter);
      if (subDomainFilter) qs.set("sub_domain", subDomainFilter);
      if (hideCatalogDetails) qs.set("hide_catalog_details", "true");
      if (authFilter) qs.set("authority_level", authFilter);
      if (quickFilter === "verified") qs.set("status", "verified");
      if (quickFilter === "attention") qs.set("needs_attention", "true");

      const [p, li, st] = await Promise.all([
        apiFetch<{ total?: number; items: WikiSummary[] }>(`/api/v1/wiki/pages?${qs.toString()}`),
        apiFetch<TriageLintIssue[]>("/api/v1/wiki/lint-issues?status=open"),
        apiFetch<TreeStats>("/api/v1/wiki/pages/tree-stats").catch(() => null)
      ]);
      setPages(p.items);
      setTotalWikiPages(p.total ?? p.items.length);
      setLintIssues(li);
      if (st) setStats(st);

      const targetId =
        focusPageId && p.items.some((x) => x.id === focusPageId)
          ? focusPageId
          : detail?.id && p.items.some((x) => x.id === detail.id)
            ? detail.id
            : p.items[0]?.id;
      if (targetId) await loadPageDetail(targetId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载政策知识库失败");
    }
  }, [kw, typeFilter, subDomainFilter, hideCatalogDetails, authFilter, quickFilter, wikiPage, wikiPageSize, focusPageId, detail?.id, loadPageDetail]);

  useEffect(() => {
    void loadAll();
  }, [focusPageId, wikiPage, typeFilter, subDomainFilter, hideCatalogDetails, authFilter, quickFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const fetchDiff = useCallback(async (pageId: number, fv?: string, tv?: string) => {
    const qs = new URLSearchParams();
    if (fv && tv) {
      qs.set("from_ver", fv);
      qs.set("to_ver", tv);
    }
    const res = await apiFetch<{ current_version: number; previous_version: number | null; diff_lines: string[] }>(
      `/api/v1/wiki/pages/${pageId}/diff${qs.toString() ? `?${qs.toString()}` : ""}`
    );
    setDiffData(res);
  }, []);

  // Automatically load revision history & diff when switching to the in-page history tab
  useEffect(() => {
    if (docSubTab === "history" && detail) {
      void (async () => {
        try {
          const [revRes] = await Promise.all([
            apiFetch<{ items: RevisionItem[] }>(`/api/v1/wiki/pages/${detail.id}/revisions`),
            fetchDiff(detail.id)
          ]);
          const items = revRes.items || [];
          setRevisions(items);
          const vers = Array.from(new Set(items.filter((x) => x.has_snapshot).map((x) => x.version))).sort((a, b) => a - b);
          if (vers.length >= 2) {
            setFromVer(String(vers[vers.length - 2]));
            setToVer(String(vers[vers.length - 1]));
          } else {
            setFromVer("");
            setToVer("");
          }
        } catch (e) {
          setErr(e instanceof Error ? e.message : "获取版本对比失败");
        }
      })();
    }
  }, [docSubTab, detail?.id, fetchDiff]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveEdit = async () => {
    if (!detail) return;
    setBusy("save");
    setErr("");
    try {
      const updated = await apiFetch<WikiDetail>(`/api/v1/wiki/pages/${detail.id}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle,
          content_md: editMd,
          page_type: editType,
          sub_domain: editSubDomains,
          authority_level: editLevel,
          effective_from: editFrom,
          effective_to: editTo,
          change_note: editNote.trim() || "ui_inline_edit"
        })
      });
      setDetail(updated);
      setIsEditing(false);
      setToast(
        updated.status === "pending_review"
          ? `已保存为 v${updated.version}（待复核态），审核发布前线上仍服务上一生效快照`
          : `政策已保存为 v${updated.version}`
      );
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存失败");
    } finally {
      setBusy("");
    }
  };

  const verifyPage = async (pageId?: number, opts?: { allowNoCitation?: boolean; exemptionReason?: string; bypassGate?: boolean }) => {
    const pid = pageId ?? detail?.id;
    if (!pid) return;
    if (
      !opts?.bypassGate &&
      !pageId &&
      detail &&
      detail.authority_level <= 2 &&
      detail.citations.length === 0
    ) {
      setVerifyExemptChecked(false);
      setVerifyExemptReason("");
      setCitQuote("");
      void apiFetch<{ items: Array<{ id: number; title: string }> }>("/api/v1/wiki/raw-sources?limit=50")
        .then((res) => {
          const list = res.items || [];
          setRawSourcesBrief(list);
          if (list.length > 0 && !citRawId) setCitRawId(String(list[0].id));
        })
        .catch(() => setRawSourcesBrief([]));
      setVerifyGateOpen(true);
      return;
    }
    try {
      const r = await apiFetch<{ chunk_count?: number }>(`/api/v1/wiki/pages/${pid}/verify`, {
        method: "POST",
        body: JSON.stringify({
          strict_citation_gate: Boolean(opts?.allowNoCitation),
          allow_no_citation: Boolean(opts?.allowNoCitation),
          exemption_reason: opts?.exemptionReason || null
        })
      });
      setMoreOpen(false);
      setVerifyGateOpen(false);
      setToast(`政策页 #${pid} 已人工审核生效（${r.chunk_count ?? 0} 个切片待同步）`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "审核发布失败");
    }
  };

  const attachCitationAndVerify = async () => {
    if (!detail || !citRawId || !citQuote.trim()) {
      setErr("请选择源文件并填写原文摘录");
      return;
    }
    setBusy("attach-cit");
    try {
      await apiFetch(`/api/v1/wiki/pages/${detail.id}/citations`, {
        method: "POST",
        body: JSON.stringify({
          raw_source_id: Number(citRawId),
          section_ref: citSecRef.trim() || "补充溯源",
          quote_text: citQuote.trim()
        })
      });
      setVerifyGateOpen(false);
      await loadPageDetail(detail.id);
      await verifyPage(detail.id, { bypassGate: true });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "补挂引文失败");
    } finally {
      setBusy("");
    }
  };

  const archivePage = async () => {
    if (!detail) return;
    try {
      await apiFetch(`/api/v1/wiki/pages/${detail.id}/archive`, {
        method: "POST",
        body: JSON.stringify({ reason: "人工废止归档" })
      });
      setMoreOpen(false);
      setToast(`政策页 #${detail.id} 已废止归档`);
      await loadAll();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "归档失败");
    }
  };

  const triggerLint = async () => {
    const r = await apiFetch<{ new_issues: number; auto_resolved?: number }>("/api/v1/wiki/lint", { method: "POST" });
    setToast(
      `已完成全链路巡检：新增 ${r.new_issues} 条，自动收敛 ${r.auto_resolved ?? 0} 条（已自动幂等去重）`
    );
    await loadAll();
  };

  const resolveIssue = async (issueId: number) => {
    await apiFetch(`/api/v1/wiki/lint-issues/${issueId}/resolve`, {
      method: "POST",
      body: JSON.stringify({ resolution_note: "ui_resolved" })
    });
    setToast(`已标记待办 #${issueId} 为已修补`);
    await loadAll();
  };

  const submitDraftRule = async () => {
    if (!detail) return;
    setBusy("rule");
    setErr("");
    try {
      const codes = p2rItemsText.split(/[,，\s]+/).map((x) => x.trim()).filter(Boolean);
      const r = await apiFetch<{ id: number; rule_code: string; status: string }>(
        `/api/v1/wiki/pages/${detail.id}/policy-to-rule`,
        {
          method: "POST",
          body: JSON.stringify({ item_codes: codes, trigger_on: p2rTriggerOn })
        }
      );
      setDraftedRuleId(r.id);
      setP2rOpen(false);
      setP2rItemsText("");
      setToast(`已生成规则草稿 ${r.rule_code} (#${r.id})`);
      await loadPageDetail(detail.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "AI 起草规则失败");
    } finally {
      setBusy("");
    }
  };

  const uploadAndCompile = async (openOutlineAfter = false) => {
    if (!upTitle.trim()) {
      setErr("请填写政策标题");
      return;
    }
    setBusy("compile");
    setErr("");
    try {
      let rawId: number;
      if (uploadMode === "file") {
        if (!upFile) {
          setErr("请选择要上传的政策文件 (.pdf/.docx/.md/.txt)");
          setBusy("");
          return;
        }
        const fd = new FormData();
        fd.append("file", upFile);
        fd.append("title", upTitle.trim());
        fd.append("authority_level", String(upLevel));
        if (upDocNo.trim()) fd.append("doc_no", upDocNo.trim());
        const raw = await apiFetch<{ id: number }>("/api/v1/wiki/raw-sources/upload", { method: "POST", body: fd });
        rawId = raw.id;
      } else {
        if (!upText.trim()) {
          setErr("请粘贴政策条文内容");
          setBusy("");
          return;
        }
        const raw = await apiFetch<{ id: number }>("/api/v1/wiki/raw-sources", {
          method: "POST",
          body: JSON.stringify({
            title: upTitle.trim(),
            content_text: upText.trim(),
            authority_level: upLevel,
            doc_no: upDocNo.trim() || null
          })
        });
        rawId = raw.id;
      }
      setUploadOpen(false);
      setUpTitle("");
      setUpDocNo("");
      setUpText("");
      setUpFile(null);
      setUpSubDomains([]);
      setFilesRefreshSignal((n) => n + 1);
      if (openOutlineAfter) {
        switchWorkspaceMode("files");
        setAutoOutlineRawId(rawId);
        setToast(`源文件 #${rawId} 已入库，正在提取 1→N 专题大纲...`);
        return;
      }
      const compiled = await apiFetch<{ id: number; title: string }>(`/api/v1/wiki/compile/${rawId}`, {
        method: "POST",
        body: JSON.stringify({ page_type: upPageType, sub_domain: upSubDomains })
      });
      switchWorkspaceMode("kb");
      setDocSubTab("content");
      setToast(`已上传并编译生成草稿「${compiled.title}」(#${compiled.id})`);
      await loadAll();
      await loadPageDetail(compiled.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "上传编译失败");
    } finally {
      setBusy("");
    }
  };

  const submitAddLink = async () => {
    if (!detail || !lkTargetRef.trim()) return;
    try {
      await apiFetch(`/api/v1/wiki/pages/${detail.id}/links`, {
        method: "POST",
        body: JSON.stringify({ target_type: lkTargetType, target_ref: lkTargetRef.trim(), relation_type: lkRelation })
      });
      setLkTargetRef("");
      setAddLinkOpen(false);
      setToast("已新增关联血缘");
      await loadPageDetail(detail.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "添加关联失败");
    }
  };

  const removeLink = async (linkId: number) => {
    if (!detail) return;
    try {
      await apiFetch(`/api/v1/wiki/pages/${detail.id}/links/${linkId}`, { method: "DELETE" });
      await loadPageDetail(detail.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除关联失败");
    }
  };

  const navigateLink = (lk: { target_type: string; target_ref: string; resolved_rule_id?: number | null }) => {
    if (lk.target_type === "rule" && onOpenRule) {
      const rid = lk.resolved_rule_id ?? Number(lk.target_ref);
      if (Number.isFinite(rid) && rid > 0) onOpenRule(rid);
    } else if (lk.target_type === "wiki_page") {
      const pid = Number(lk.target_ref);
      if (Number.isFinite(pid) && pid > 0) {
        switchWorkspaceMode("kb");
        setDocSubTab("content");
        void loadPageDetail(pid);
      }
    } else if (lk.target_type === "catalog_item" && onOpenCatalog) {
      const kwRef = lk.target_ref.includes(":") ? lk.target_ref.split(":")[1] : lk.target_ref;
      onOpenCatalog(kwRef);
    } else if (lk.target_type === "dataset" && onOpenDatasets) {
      onOpenDatasets();
    }
  };

  // Derived data helpers
  const driftPageIds = useMemo(() => {
    const s = new Set<number>();
    for (const iss of lintIssues) {
      if (iss.wiki_page_id) s.add(iss.wiki_page_id);
    }
    return s;
  }, [lintIssues]);

  const currentPageIssues = useMemo(() => {
    if (!detail) return [];
    if (Array.isArray(detail.open_lint_issues)) return detail.open_lint_issues;
    return lintIssues.filter((iss) => iss.wiki_page_id === detail.id);
  }, [detail, lintIssues]);

  const domainOptions = useMemo(() => {
    const agg: Record<string, number> = {
      policy_regulation: 0,
      clinical_evidence: 0,
      drg_settlement: 0,
      precedent_sop: 0
    };
    for (const [rawKey, cnt] of Object.entries(stats?.by_page_type || {})) {
      const canon = LEGACY_TO_CANONICAL[rawKey] || "policy_regulation";
      agg[canon] = (agg[canon] ?? 0) + cnt;
    }
    return PAGE_TYPE_OPTIONS.map((pt) => ({
      code: pt.code,
      label: pt.label,
      count: agg[pt.code] ?? 0
    }));
  }, [stats]);

  const pendingTotal = stats?.by_status.pending_review ?? 0;
  const todoCount = (stats?.open_lint_issues ?? lintIssues.length) + pendingTotal;
  const attentionCount = stats?.attention_pages ?? (stats?.lint_alert_pages ?? stats?.drift_pages ?? 0) + pendingTotal;
  const links = detail?.links || [];
  const ruleLinks = links.filter((lk) => lk.target_type === "rule");
  const otherLinks = links.filter((lk) => lk.target_type !== "rule");
  const citations = detail?.citations || [];
  const activeCit = citations[activeCitIdx];

  const milvusState = gov?.vector_deploy_mode === "disabled" ? "离线" : gov?.vector_index_state || "未知";
  const milvusColor =
    gov?.vector_deploy_mode === "disabled" ? "#94a3b8" : gov?.vector_index_state === "READY" ? "#10b981" : "#f59e0b";

  const askInlineCopilot = async (overrideQ?: string) => {
    const q = (overrideQ ?? inlineQ).trim();
    if (!q || inlineBusy) return;
    setInlineBusy(true);
    if (!overrideQ) setInlineQ("");
    try {
      const res = await apiFetch<{ answer: string }>("/api/v1/wiki/copilot/ask", {
        method: "POST",
        body: JSON.stringify({ question: detail ? `${detail.title}：${q}` : q })
      });
      setInlineTurns((prev) => [...prev.slice(-2), { q, a: res.answer || "未找到相关条款" }]);
    } catch (e) {
      setInlineTurns((prev) => [...prev.slice(-2), { q, a: e instanceof Error ? e.message : "问答请求失败" }]);
    } finally {
      setInlineBusy(false);
    }
  };

  const SCENE_LABEL_MAP: Record<string, string> = {
    pre_order: "事前开单",
    in_stay: "事中监测",
    pre_discharge: "预出院",
    self_check: "飞检自查"
  };

  const QUICK_PROMPTS = [
    "本条款的限用条件与适用范围是什么？",
    "临床举证需要哪些检验或病历依据？",
    "本政策关联了哪些执行规则与审核口径？"
  ];

  const readinessPct = useMemo(() => {
    const items = readiness?.items || [];
    if (items.length === 0) return 100;
    const readyCnt = items.filter((it) => it.readiness === "native" || it.readiness === "configured" || it.readiness === "emr_fact").length;
    return Math.round((readyCnt / items.length) * 100);
  }, [readiness]);

  return (
    <div className="wk-shell">
      {readOnly && (
        <div
          style={{
            padding: "8px 14px",
            borderRadius: 8,
            background: "#EEF2FF",
            border: "1px solid #C7D2FE",
            color: "#3730A3",
            fontSize: 12.5,
            fontWeight: 600,
            marginBottom: 8
          }}
        >
          只读模式：当前分院处于总院代管状态，政策百科仅支持查阅与右侧 Wiki Copilot 智能问答。
        </div>
      )}
      {/* Mode 0: Knowledge File Library (`RawSource` Ledger & 1->N Outline Compiler) */}
      {workspaceMode === "files" && (
        <WikiFileLibrary
          refreshSignal={filesRefreshSignal}
          initialOutlineRawId={autoOutlineRawId}
          onClearInitialOutline={() => setAutoOutlineRawId(null)}
          onOpenUpload={() => setUploadOpen(true)}
          onCompiledPages={async (firstPageId, message) => {
            if (message) setToast(message);
            await loadAll();
            if (firstPageId) {
              switchWorkspaceMode("kb");
              setDocSubTab("content");
              await loadPageDetail(firstPageId);
            }
          }}
          onOpenPage={(pid) => {
            switchWorkspaceMode("kb");
            setDocSubTab("content");
            void loadPageDetail(pid);
          }}
        />
      )}

      {/* Mode 1: Unified Triage & Diff Inbox */}
      {workspaceMode === "triage" && (
        <WikiTriageInbox
          lintIssues={lintIssues}
          onTriggerLint={triggerLint}
          onResolveIssue={resolveIssue}
          onOpenPolicy={(pid) => {
            switchWorkspaceMode("kb");
            setDocSubTab("content");
            void loadPageDetail(pid);
          }}
          onOpenRule={onOpenRule}
          onOpenDatasets={onOpenDatasets}
          onOpenIndicators={onOpenIndicators}
          onVerifyPolicy={verifyPage}
          onRefreshAll={loadAll}
        />
      )}

      {/* Mode 2: Bright Light Dot-Grid 7-Layer Compliance Lineage Graph */}
      {workspaceMode === "graph" && (
        <ComplianceKnowledgeGraph
          focusPageId={graphFocusPageId}
          onOpenWikiPage={(pid) => {
            switchWorkspaceMode("kb");
            setDocSubTab("content");
            void loadPageDetail(pid);
          }}
          onOpenRule={onOpenRule}
          onOpenCatalog={onOpenCatalog}
          onOpenDatasets={onOpenDatasets}
          onOpenAudit={onOpenAudit}
          onGraphBuilt={() => void loadAll()}
        />
      )}

      {/* Mode 3: 3-Column v5 Policy Knowledge Base Workspace */}
      {workspaceMode === "kb" && (
        <div className="va-wiki-grid">
          {/* Col 1: Left Policy Navigator */}
          <aside className="va-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 9, position: "static", height: "100%", minHeight: 0, maxHeight: "100%", overflow: "hidden" }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 4 }}>
              {([
                ["1", "L1国家"],
                ["2", "L2省市"],
                ["3", "L3院内"],
                ["4", "L4判例"]
              ] as const).map(([val, lbl]) => {
                const act = authFilter === val;
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => { setAuthFilter(act ? "" : val); setWikiPage(1); }}
                    style={{
                      border: act ? "1px solid #A7F3D0" : "1px solid transparent",
                      background: act ? "#ECFDF5" : "#F8FAFC",
                      color: act ? "#047857" : "#475569",
                      borderRadius: 7,
                      padding: "4px 2px",
                      fontSize: 11,
                      fontWeight: act ? 700 : 600,
                      cursor: "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>

            <div className="wk-search-wrap">
              <span className="wk-search-icon"><Search size={14} /></span>
              <input
                className="wk-search-input"
                value={kw}
                onChange={(e) => setKw(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    setWikiPage(1);
                    void loadAll();
                  }
                }}
                placeholder="搜索政策、药品、项目或文号..."
              />
              {kw && (
                <button
                  type="button"
                  className="wk-search-clear"
                  onClick={() => {
                    setKw("");
                    setWikiPage(1);
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            <div className="wk-quick-tabs">
              <button
                type="button"
                className={`wk-quick-tab ${quickFilter === "all" ? "active" : ""}`}
                onClick={() => { setQuickFilter("all"); setWikiPage(1); }}
              >
                全部 {stats?.total_pages ?? totalWikiPages}
              </button>
              <button
                type="button"
                className={`wk-quick-tab ${quickFilter === "attention" ? "active" : ""}`}
                onClick={() => { setQuickFilter("attention"); setWikiPage(1); }}
              >
                <span className="wk-dot-warn" /> 需关注 {attentionCount}
              </button>
              <button
                type="button"
                className={`wk-quick-tab ${quickFilter === "verified" ? "active" : ""}`}
                onClick={() => { setQuickFilter("verified"); setWikiPage(1); }}
              >
                已生效 {stats?.by_status.verified ?? 0}
              </button>
            </div>

            <div className="wk-filter-row">
              <select
                className="select"
                value={typeFilter}
                onChange={(e) => { setTypeFilter(e.target.value); setWikiPage(1); }}
                style={{ fontSize: 12, padding: "5px 8px" }}
              >
                <option value="">全部 3 大主类</option>
                {domainOptions.map((d) => (
                  <option key={d.code} value={d.code}>
                    {d.label} ({d.count})
                  </option>
                ))}
              </select>
              <select
                className="select"
                value={authFilter}
                onChange={(e) => { setAuthFilter(e.target.value); setWikiPage(1); }}
                style={{ fontSize: 12, padding: "5px 8px" }}
              >
                <option value="">全部级别</option>
                <option value="1">L1 国家法规</option>
                <option value="2">L2 省市医保</option>
                <option value="3">L3 院内规范</option>
                <option value="4">L4 判例共识</option>
              </select>
            </div>

            <div className="wk-subdomain-row">
              <button
                type="button"
                className={`wk-subdomain-chip ${!subDomainFilter ? "active" : ""}`}
                onClick={() => { setSubDomainFilter(""); setWikiPage(1); }}
              >
                全部
              </button>
              {SUB_DOMAIN_OPTIONS.slice(0, 5).map((sd) => {
                const active = subDomainFilter === sd.code;
                return (
                  <button
                    key={sd.code}
                    type="button"
                    className={`wk-subdomain-chip ${active ? "active" : ""}`}
                    onClick={() => { setSubDomainFilter(active ? "" : sd.code); setWikiPage(1); }}
                  >
                    {sd.label}
                  </button>
                );
              })}
            </div>

            <label className="wk-hide-detail-toggle">
              <input
                type="checkbox"
                checked={hideCatalogDetails}
                onChange={(e) => { setHideCatalogDetails(e.target.checked); setWikiPage(1); }}
              />
              <span>隐藏未绑规则立项明细</span>
            </label>

            <div className="wk-page-list">
              {pages.map((p) => {
                const active = detail?.id === p.id;
                const sb = STATUS_BADGE[p.status] || { label: p.status, cls: "pill-gray" };
                const hasDrift = p.has_drift !== undefined ? p.has_drift : driftPageIds.has(p.id);
                const issueCount = p.open_issue_count ?? (hasDrift ? 1 : 0);
                const issueTip = (p.open_issue_types || [])
                  .map((t) => ISSUE_TYPE_LABEL[t] || t)
                  .join("、");
                return (
                  <div
                    key={p.id}
                    className={`wk-nav-item ${active ? "active" : ""}`}
                    onClick={() => void loadPageDetail(p.id)}
                  >
                    <div className="wk-nav-item-title">{p.title}</div>
                    <div className="wk-nav-item-meta">
                      <span>
                        L{p.authority_level} · {sb.label} v{p.version}
                      </span>
                      {hasDrift ? (
                        <span className="wk-tag-drift" title={issueTip || "政策漂移告警"}>
                          漂移
                        </span>
                      ) : p.highest_issue_severity === "block" ? (
                        <span className="wk-tag-lint-block" title={issueTip || "体检阻塞异常"}>
                          异常
                        </span>
                      ) : issueCount > 0 ? (
                        <span className="wk-tag-lint-warn" title={issueTip || "体检提醒"}>
                          体检 {issueCount}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
              {pages.length === 0 && (
                <div style={{ padding: 20, textAlign: "center", color: "#94a3b8", fontSize: 12.5 }}>
                  当前筛选下暂无政策文档
                </div>
              )}
            </div>

            <div className="wk-nav-footer" style={{ flexWrap: "wrap", gap: 6 }}>
              <PaginationBar
                compact
                total={totalWikiPages}
                page={wikiPage}
                pageSize={wikiPageSize}
                onPageChange={setWikiPage}
              />
              <div style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, paddingTop: 4, borderTop: "1px solid #F1F5F9" }}>
                <span style={{ fontSize: 11.5, color: "#64748B" }}>
                  已发布生效 <strong className="tabular" style={{ color: "#059669" }}>{stats?.by_status.verified ?? 0}</strong> 篇
                </span>
                {!readOnly && (
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 24, fontSize: 11, padding: "0 8px" }}
                    onClick={() => setWikiExchangeOpen(true)}
                  >
                    导入导出
                  </button>
                  <button
                    type="button"
                    className="va-btn va-btn-sm"
                    style={{ height: 24, fontSize: 11, padding: "0 8px", borderColor: "#A7F3D0", color: "#047857", background: "#ECFDF5" }}
                    onClick={() => setUploadOpen(true)}
                  >
                    <Plus size={11} /> 上传编译
                  </button>
                </div>
                )}
              </div>
            </div>
          </aside>

          {/* Col 2: Spacious Editorial Reading Workspace */}
          <section className="va-card" style={{ padding: "18px 22px", minWidth: 0, height: "100%", minHeight: 0, maxHeight: "100%", overflowY: docSubTab === "lineage" ? "hidden" : "auto", display: "flex", flexDirection: "column", gap: 12 }}>
            {(toast || err) && (
              <div
                style={{
                  padding: "9px 12px",
                  borderRadius: 9,
                  background: err ? "var(--danger-soft)" : "var(--primary-soft)",
                  color: err ? "var(--danger)" : "var(--primary)",
                  fontSize: 12.5,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8
                }}
              >
                <span>{err || toast}</span>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  {draftedRuleId && onOpenRule && (
                    <button className="btn btn-sm btn-primary" onClick={() => onOpenRule(draftedRuleId)}>
                      去规则中心编辑 →
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => { setErr(""); setToast(""); }}
                    style={{ border: 0, background: "transparent", cursor: "pointer" }}
                  >
                    ✕
                  </button>
                </div>
              </div>
            )}

            {detail ? (
              <>
                {/* Top Context & Clear Primary/Secondary Actions */}
                <div className="wk-doc-header">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="wk-doc-breadcrumb">
                      {PAGE_TYPE_LABEL[detail.canonical_page_type || detail.page_type] || detail.page_type} / {AUTH_LABEL[detail.authority_level] || `L${detail.authority_level}`}
                    </div>
                    <h2 className="wk-doc-title">{detail.title}</h2>
                    <div className="wk-doc-meta-row">
                      <span className={`pill ${(STATUS_BADGE[detail.status] || { cls: "pill-gray" }).cls}`} style={{ fontSize: 11.5 }}>
                        {detail.status === "verified" ? "✓ " : ""}
                        {(STATUS_BADGE[detail.status] || { label: detail.status }).label} v{detail.version}
                      </span>
                      {(detail.sub_domain || []).map((sd) => (
                        <span key={sd} className="pill pill-gray" style={{ fontSize: 11, padding: "1px 7px" }}>
                          {SUB_DOMAIN_LABEL[sd] || sd}
                        </span>
                      ))}
                      <span className="tabular">有效期 {detail.effective_from} ~ {detail.effective_to}</span>
                      {detail.verified_by && <span>核验人：{detail.verified_by}</span>}
                    </div>
                  </div>

                  <div className="wk-doc-actions">
                    <button className="btn btn-sm" onClick={() => setIsEditing(!isEditing)}>
                      <Edit3 size={13} /> {isEditing ? "取消编辑" : "在线编辑"}
                    </button>
                    {isEditing && (
                      <button className="btn btn-sm btn-primary" onClick={() => void saveEdit()} disabled={busy === "save"}>
                        <Save size={13} /> 保存新版本
                      </button>
                    )}
                    <button
                      className="wk-btn-ai-soft"
                      style={{ padding: "4px 11px", fontSize: 12 }}
                      onClick={() => {
                        if (onOpenAiAuthoring) {
                          onOpenAiAuthoring(detail.id);
                        } else {
                          setP2rOpen(true);
                        }
                      }}
                      disabled={busy === "rule"}
                    >
                      <Sparkles size={13} /> {onOpenAiAuthoring ? "拆解为多条规则 →" : "AI 起草规则"}
                    </button>
                    {detail.share_scope === "consortium" && (
                      <span className="va-pill va-pill-emerald" style={{ fontSize: 11 }}>
                        {detail.is_inherited ? "总院共享" : "医共体共享"}
                      </span>
                    )}
                    {!readOnly && !detail.is_inherited && detail.share_scope !== "consortium" && detail.authority_level >= 3 && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ fontSize: 11.5 }}
                        disabled={detail.promotion_status === "pending_primary"}
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/v1/wiki/pages/${detail.id}/promote`, {
                              method: "POST",
                              body: JSON.stringify({ action: "request", reason: "申请晋升至医共体公共判例库" })
                            });
                            await loadPageDetail(detail.id);
                          } catch {
                            // error shown by api layer
                          }
                        }}
                      >
                        {detail.promotion_status === "pending_primary" ? "已提报待审核" : "提报医共体共享"}
                      </button>
                    )}
                    {!readOnly && detail.status !== "verified" && !detail.is_inherited && (
                      <button className="btn btn-primary btn-sm" onClick={() => void verifyPage()}>
                        <Send size={13} /> 审核发布
                      </button>
                    )}
                    {!readOnly && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setMoreOpen((v) => !v)}
                    >
                      更多 <ChevronDown size={13} />
                    </button>
                    )}
                    {isNarrowViewport && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ borderColor: "#C7D2FE", background: "#EEF2FF", color: "#4338CA", fontWeight: 600 }}
                        onClick={() => setRightRailOpen(true)}
                      >
                        <PanelRightOpen size={13} /> 关联规则与 Copilot{ruleLinks.length > 0 ? ` (${ruleLinks.length})` : ""}
                      </button>
                    )}
                    {moreOpen && (
                      <div className="wk-more-menu" onMouseLeave={() => setMoreOpen(false)}>
                        <button type="button" className="wk-more-item" onClick={() => void verifyPage()}>
                          <CheckCircle2 size={13} style={{ color: "#059669" }} /> 重新核验发布
                        </button>
                        <button
                          type="button"
                          className="wk-more-item"
                          onClick={() => {
                            setMoreOpen(false);
                            setDocSubTab("history");
                          }}
                        >
                          <MoreHorizontal size={13} /> 查看版本历史
                        </button>
                        {detail.status !== "archived" && (
                          <button type="button" className="wk-more-item danger" onClick={() => void archivePage()}>
                            <Archive size={13} /> 废止归档
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Execution Lineage Strip (v5) */}
                {!isEditing && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      flexWrap: "wrap",
                      background: "#F8FAFC",
                      border: "1px solid #EEF2F6",
                      borderRadius: 10,
                      padding: "8px 12px",
                      fontSize: 11.5
                    }}
                  >
                    <span style={{ color: "#64748B", fontWeight: 700 }}>执行血缘</span>
                    <span className="va-pill va-pill-emerald" style={{ fontSize: 11 }}>
                      政策条款 ({citations.length})
                    </span>
                    <span style={{ color: "#94A3B8" }}>→</span>
                    <span className="va-pill va-pill-sky" style={{ fontSize: 11 }}>
                      {readiness?.items.length ?? 0} 个临床指标
                    </span>
                    <span style={{ color: "#94A3B8" }}>→</span>
                    <span className="va-pill va-pill-indigo" style={{ fontSize: 11 }}>
                      {ruleLinks.length} 条生效规则
                    </span>
                    <span style={{ color: "#94A3B8" }}>→</span>
                    <span className="va-pill va-pill-slate" style={{ fontSize: 11 }}>
                      {readiness?.recommended_scenes?.length
                        ? readiness.recommended_scenes.map((sc) => SCENE_LABEL_MAP[sc] || sc).join(" / ")
                        : "事前开单 / 事中监测 / 预出院"}
                    </span>
                  </div>
                )}

                {/* Contextual Inline Drift Alert Banner or Green Lint Pass */}
                {currentPageIssues.length > 0 ? (
                  <div className="wk-drift-banner">
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "wrap" }}>
                      <AlertTriangle size={15} style={{ flexShrink: 0, color: "#d97706" }} />
                      <span className="pill pill-amber" style={{ fontSize: 10.5, padding: "1px 6px", flexShrink: 0 }}>
                        {ISSUE_TYPE_LABEL[currentPageIssues[0].issue_type] || currentPageIssues[0].issue_type}
                      </span>
                      <span>{currentPageIssues[0].description}</span>
                      {currentPageIssues.length > 1 && (
                        <span style={{ fontSize: 11.5, color: "#92400e", fontWeight: 600 }}>
                          （共 {currentPageIssues.length} 项待处理）
                        </span>
                      )}
                    </div>
                    <div className="wk-drift-actions">
                      {currentPageIssues[0].rule_id && onOpenRule ? (
                        <button
                          type="button"
                          className="wk-link-amber"
                          onClick={() => onOpenRule(currentPageIssues[0].rule_id!)}
                        >
                          去同步规则 →
                        </button>
                      ) : null}
                      {(currentPageIssues.length > 1 || !currentPageIssues[0].rule_id || !onOpenRule) && (
                        <button
                          type="button"
                          className="wk-link-amber"
                          onClick={() => switchWorkspaceMode("triage")}
                        >
                          {currentPageIssues.length > 1 ? "查看全部 →" : "去待办处理 →"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="wk-link-muted"
                        onClick={() => void resolveIssue(currentPageIssues[0].id)}
                      >
                        忽略
                      </button>
                    </div>
                  </div>
                ) : (
                  !isEditing && (
                    <div
                      style={{
                        background: "#ECFDF5",
                        border: "1px solid #A7F3D0",
                        borderRadius: 9,
                        padding: "9px 12px",
                        fontSize: 12,
                        color: "#065F46",
                        display: "flex",
                        alignItems: "center",
                        gap: 7
                      }}
                    >
                      <CheckCircle2 size={14} style={{ color: "#059669", flexShrink: 0 }} />
                      <span><strong>Wiki Lint 体检通过：</strong>本条款与院内 {ruleLinks.length} 条执行规则口径一致，无政策冲突或断链指标。</span>
                    </div>
                  )
                )}

                {detail.status === "pending_review" && (
                  <div className="wk-drift-banner" style={{ background: "#eff6ff", borderColor: "#bfdbfe", color: "#1e40af" }}>
                    <span>当前存在待复核修订草稿（v{detail.version}）。点击「审核发布」前，线上审核与 AI 问答将继续服务上一生效快照。</span>
                  </div>
                )}

                {/* Edit Form vs Ergonomic Reading / Lineage / History Sub-tabs */}
                {isEditing ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} style={{ fontSize: 16, fontWeight: 700 }} />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8 }}>
                      <select className="select" value={editLevel} onChange={(e) => setEditLevel(Number(e.target.value))} style={{ fontSize: 12 }}>
                        <option value={1}>L1 国家法规</option>
                        <option value={2}>L2 省市医保</option>
                        <option value={3}>L3 院内规范</option>
                        <option value={4}>L4 判例共识</option>
                      </select>
                      <select className="select" value={editType} onChange={(e) => setEditType(e.target.value)} style={{ fontSize: 12 }}>
                        {PAGE_TYPE_OPTIONS.map((pt) => (
                          <option key={pt.code} value={pt.code}>{pt.label}</option>
                        ))}
                      </select>
                      <input className="input" type="date" value={editFrom} onChange={(e) => setEditFrom(e.target.value)} style={{ fontSize: 12 }} />
                      <input className="input" type="date" value={editTo} onChange={(e) => setEditTo(e.target.value)} style={{ fontSize: 12 }} />
                    </div>
                    <div className="wk-subdomain-row" style={{ gap: 6 }}>
                      <span style={{ fontSize: 12, color: "#64748b" }}>业务对象标签：</span>
                      {SUB_DOMAIN_OPTIONS.map((sd) => {
                        const checked = editSubDomains.includes(sd.code);
                        return (
                          <button
                            key={sd.code}
                            type="button"
                            className={`wk-subdomain-chip ${checked ? "active" : ""}`}
                            onClick={() =>
                              setEditSubDomains((prev) =>
                                checked ? prev.filter((x) => x !== sd.code) : [...prev, sd.code]
                              )
                            }
                          >
                            {sd.label}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      className="input"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="变更说明（将写入不可变版本审计日志）"
                      style={{ fontSize: 12 }}
                    />
                    <textarea className="textarea" rows={16} value={editMd} onChange={(e) => setEditMd(e.target.value)} style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 13 }} />
                  </div>
                ) : (
                  <>
                    <div className="wk-doc-subtabs">
                      <button
                        type="button"
                        className={`wk-doc-subtab ${docSubTab === "content" ? "active" : ""}`}
                        onClick={() => setDocSubTab("content")}
                      >
                        条文与举证
                      </button>
                      <button
                        type="button"
                        className={`wk-doc-subtab ${docSubTab === "lineage" ? "active" : ""}`}
                        onClick={() => setDocSubTab("lineage")}
                      >
                        7层血缘预览
                      </button>
                      <button
                        type="button"
                        className={`wk-doc-subtab ${docSubTab === "history" ? "active" : ""}`}
                        onClick={() => setDocSubTab("history")}
                      >
                        版本历史与对比 (v{detail.version})
                      </button>
                    </div>

                    {/* Subtab 1: Spacious Editorial Reading */}
                    {docSubTab === "content" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        <div className="wk-reading-col">
                          <div style={{ fontSize: 14, lineHeight: 1.8 }}>
                            <WikiMarkdown
                              content={detail.content_md}
                              citations={citations}
                              onCitationClick={(anchor) => {
                                const idx = citations.findIndex((c) => (c.section_ref || "").includes(anchor));
                                if (idx >= 0) setActiveCitIdx(idx);
                              }}
                            />
                          </div>

                          {/* Elevated Original Citation Card */}
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                              <span style={{ fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
                                原文溯源 ({citations.length})
                              </span>
                              {citations.map((c, idx) => (
                                <button
                                  key={c.id}
                                  type="button"
                                  className={`btn btn-sm ${idx === activeCitIdx ? "btn-primary" : ""}`}
                                  style={{ borderRadius: 999, padding: "2px 9px", fontSize: 11 }}
                                  onClick={() => setActiveCitIdx(idx)}
                                >
                                  {c.section_ref}
                                </button>
                              ))}
                            </div>
                            {activeCit ? (
                              <div className="wk-citation-card">
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8 }}>
                                  <strong style={{ color: "#1d4ed8", fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}>
                                    <BookText size={13} /> 原文摘录 · {activeCit.section_ref}
                                  </strong>
                                  <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                                    RawSource #{activeCit.raw_source_id}
                                  </span>
                                </div>
                                <div style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.7 }}>
                                  {activeCit.quote_text}
                                </div>
                              </div>
                            ) : (
                              <div style={{ fontSize: 12.5, color: "#94a3b8" }}>当前政策页暂无挂载原文条款锚点。</div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Subtab 2: Embedded 7-Layer Lineage Preview */}
                    {docSubTab === "lineage" && (
                      <div style={{ flex: 1, minHeight: 0, display: "flex", flexDirection: "column" }}>
                        <ComplianceKnowledgeGraph
                          focusPageId={detail.id}
                          embedded
                          onOpenWikiPage={(pid) => {
                            setDocSubTab("content");
                            void loadPageDetail(pid);
                          }}
                          onOpenRule={onOpenRule}
                          onOpenCatalog={onOpenCatalog}
                          onOpenDatasets={onOpenDatasets}
                          onOpenAudit={onOpenAudit}
                          onGraphBuilt={() => void loadAll()}
                          onDraftRule={() => setP2rOpen(true)}
                          onAddLink={() => {
                            setDocSubTab("content");
                            setAddLinkOpen(true);
                          }}
                          onOpenFullGraph={() => {
                            setGraphFocusPageId(detail.id);
                            switchWorkspaceMode("graph");
                          }}
                        />
                      </div>
                    )}

                    {/* Subtab 3: In-Page Version History & Diff (No Modal!) */}
                    {docSubTab === "history" && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <strong style={{ fontSize: 14, color: "#0f172a" }}>
                            版本差异对比：{diffData ? `v${diffData.previous_version ?? "-"} → v${diffData.current_version}` : "加载中..."}
                          </strong>
                          {revisions.filter((r) => r.has_snapshot).length >= 2 && (
                            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                              <select className="select" value={fromVer} onChange={(e) => setFromVer(e.target.value)} style={{ fontSize: 12 }}>
                                {revisions.filter((r) => r.has_snapshot).map((r) => (
                                  <option key={`f-${r.id}`} value={String(r.version)}>v{r.version} ({r.status})</option>
                                ))}
                              </select>
                              <span>→</span>
                              <select className="select" value={toVer} onChange={(e) => setToVer(e.target.value)} style={{ fontSize: 12 }}>
                                {revisions.filter((r) => r.has_snapshot).map((r) => (
                                  <option key={`t-${r.id}`} value={String(r.version)}>v{r.version} ({r.status})</option>
                                ))}
                              </select>
                              <button className="btn btn-sm btn-primary" onClick={() => void fetchDiff(detail.id, fromVer, toVer)}>对比</button>
                            </div>
                          )}
                        </div>
                        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14, fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12, maxHeight: 420, overflowY: "auto" }}>
                          {diffData && diffData.diff_lines.length > 0 ? (
                            diffData.diff_lines.map((line, i) => (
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
                            <div style={{ color: "#64748b" }}>暂无版本差异记录。</div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </>
            ) : (
              <div style={{ margin: "auto", textAlign: "center", color: "#94a3b8", fontSize: 13.5, padding: "48px 16px" }}>
                请从左侧选择一篇政策查看条文、执行血缘与规则转换
              </div>
            )}
          </section>

          {/* Col 3: Right Rail (Linked Rules + Policy-to-Rule + Inline AI Copilot Slot) */}
          {!isNarrowViewport && (
            <aside style={{ display: "flex", flexDirection: "column", gap: 12, position: "static", height: "100%", minHeight: 0, maxHeight: "100%", overflow: "hidden", minWidth: 0 }}>
              <div className="va-card" style={{ padding: 15, display: "flex", flexDirection: "column", gap: 11 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>关联规则与政策转规则</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                  {ruleLinks.map((lk) => (
                    <button
                      key={lk.id}
                      type="button"
                      className="va-pill va-pill-indigo"
                      style={{ cursor: "pointer", fontSize: 11 }}
                      onClick={() => navigateLink(lk)}
                    >
                      #{lk.target_ref}
                    </button>
                  ))}
                  {ruleLinks.length === 0 && (
                    <span style={{ fontSize: 12, color: "#94A3B8" }}>暂未绑定质控规则</span>
                  )}
                </div>

                <div style={{ background: "#F8FAFC", border: "1px solid #EEF2F6", borderRadius: 10, padding: "10px 12px" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                    <span style={{ fontWeight: 700, color: "#0F172A" }}>指标就绪度体检</span>
                    <span className="tabular" style={{ fontWeight: 800, color: "#059669" }}>{readinessPct}%</span>
                  </div>
                  <div style={{ height: 7, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                    <div style={{ height: "100%", width: `${readinessPct}%`, borderRadius: 999, background: "linear-gradient(90deg, #059669, #34D399)" }} />
                  </div>
                  <div style={{ fontSize: 11, color: "#64748B", marginTop: 6 }}>
                    {readiness?.items.length
                      ? `共识别 ${readiness.items.length} 项临床指标依赖`
                      : "客观指标无额外取数阻断"}
                  </div>
                </div>

                <button
                  type="button"
                  className="va-btn va-btn-accent"
                  style={{ width: "100%" }}
                  disabled={!detail}
                  onClick={() => {
                    if (!detail) return;
                    if (onOpenAiAuthoring) onOpenAiAuthoring(detail.id);
                    else setP2rOpen(true);
                  }}
                >
                  <Sparkles size={13} /> Policy-to-Rule 生成规则草稿
                </button>
              </div>

              <ExtensionSlot provider="ai_hub" hostLabel="医保政策 Wiki" title="AI智算" className="va-slot-grow" onGoModuleHub={onOpenModuleHub}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 13, fontWeight: 800, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Sparkles size={13} style={{ color: "#D97706" }} /> Wiki Copilot 问答
                  </span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 160, overflowY: "auto" }}>
                  {inlineTurns.length === 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ fontSize: 12, color: "#78350F", background: "rgba(255,255,255,0.75)", borderRadius: 9, padding: "11px 11px", lineHeight: 1.55 }}>
                        针对当前政策条款随时提问，回答基于 L1–L4 已生效快照并保留条款溯源。
                      </div>
                      <div style={{ fontSize: 11, fontWeight: 700, color: "#92400E", marginTop: 2 }}>快捷追问：</div>
                      {QUICK_PROMPTS.map((qp) => (
                        <button
                          key={qp}
                          type="button"
                          disabled={inlineBusy}
                          onClick={() => void askInlineCopilot(qp)}
                          style={{
                            textAlign: "left",
                            fontSize: 12,
                            color: "#78350F",
                            background: "#FFFFFF",
                            border: "1px solid #FDE68A",
                            borderRadius: 9,
                            padding: "8px 11px",
                            cursor: "pointer",
                            lineHeight: 1.4
                          }}
                        >
                          {qp} →
                        </button>
                      ))}
                    </div>
                  ) : (
                    inlineTurns.map((t, idx) => (
                      <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <div style={{ alignSelf: "flex-end", maxWidth: "90%", background: "#0F172A", color: "#FFFFFF", borderRadius: "10px 10px 2px 10px", padding: "7px 10px", fontSize: 12 }}>
                          {t.q}
                        </div>
                        <div style={{ alignSelf: "flex-start", maxWidth: "95%", background: "#ECFDF5", border: "1px solid #A7F3D0", color: "#065F46", borderRadius: "10px 10px 10px 2px", padding: "8px 10px", fontSize: 12, lineHeight: 1.55 }}>
                          {t.a}
                        </div>
                      </div>
                    ))
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                  <input
                    className="input"
                    style={{ flex: 1, fontSize: 12, height: 32, padding: "0 10px", background: "#FFFFFF" }}
                    value={inlineQ}
                    onChange={(e) => setInlineQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void askInlineCopilot();
                    }}
                    placeholder="继续追问本政策或引用条款..."
                  />
                  <button
                    type="button"
                    className="va-btn va-btn-accent"
                    style={{ width: 34, padding: 0, flexShrink: 0 }}
                    disabled={inlineBusy || !inlineQ.trim()}
                    onClick={() => void askInlineCopilot()}
                    title="发送"
                  >
                    <Send size={13} />
                  </button>
                </div>
              </ExtensionSlot>
            </aside>
          )}
        </div>
      )}

      {/* Narrow-viewport Slide-over Right Rail for WikiCenter */}
      {workspaceMode === "kb" && isNarrowViewport && rightRailOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            display: "flex",
            justifyContent: "flex-end",
            background: "rgba(15, 23, 42, 0.28)"
          }}
          onClick={() => setRightRailOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 380,
              maxWidth: "92vw",
              height: "100%",
              background: "#F8FAFC",
              borderLeft: "1px solid var(--border)",
              boxShadow: "-12px 0 32px rgba(15, 23, 42, 0.14)",
              padding: 14,
              display: "flex",
              flexDirection: "column",
              gap: 12,
              overflowY: "auto"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 14, color: "#0F172A" }}>关联规则与 Wiki Copilot</strong>
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "4px 6px" }}
                onClick={() => setRightRailOpen(false)}
                aria-label="关闭侧栏"
              >
                <X size={14} />
              </button>
            </div>
            <div className="va-card" style={{ padding: 15, display: "flex", flexDirection: "column", gap: 11 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>关联规则与政策转规则</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                {ruleLinks.map((lk) => (
                  <button
                    key={lk.id}
                    type="button"
                    className="va-pill va-pill-indigo"
                    style={{ cursor: "pointer", fontSize: 11 }}
                    onClick={() => {
                      setRightRailOpen(false);
                      navigateLink(lk);
                    }}
                  >
                    #{lk.target_ref}
                  </button>
                ))}
                {ruleLinks.length === 0 && (
                  <span style={{ fontSize: 12, color: "#94A3B8" }}>暂未绑定质控规则</span>
                )}
              </div>

              <div style={{ background: "#F8FAFC", border: "1px solid #EEF2F6", borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 6 }}>
                  <span style={{ fontWeight: 700, color: "#0F172A" }}>指标就绪度体检</span>
                  <span className="tabular" style={{ fontWeight: 800, color: "#059669" }}>{readinessPct}%</span>
                </div>
                <div style={{ height: 7, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                  <div style={{ height: "100%", width: `${readinessPct}%`, borderRadius: 999, background: "linear-gradient(90deg, #059669, #34D399)" }} />
                </div>
                <div style={{ fontSize: 11, color: "#64748B", marginTop: 6 }}>
                  {readiness?.items.length
                    ? `共识别 ${readiness.items.length} 项临床指标依赖`
                    : "客观指标无额外取数阻断"}
                </div>
              </div>

              <button
                type="button"
                className="va-btn va-btn-accent"
                style={{ width: "100%" }}
                disabled={!detail}
                onClick={() => {
                  if (!detail) return;
                  setRightRailOpen(false);
                  if (onOpenAiAuthoring) onOpenAiAuthoring(detail.id);
                  else setP2rOpen(true);
                }}
              >
                <Sparkles size={13} /> Policy-to-Rule 生成规则草稿
              </button>
            </div>

            <ExtensionSlot provider="ai_hub" hostLabel="医保政策 Wiki" title="AI智算" className="va-slot-grow" onGoModuleHub={onOpenModuleHub}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Sparkles size={13} style={{ color: "#D97706" }} /> Wiki Copilot 问答
                </span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 160, overflowY: "auto" }}>
                {inlineTurns.length === 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 12, color: "#78350F", background: "rgba(255,255,255,0.75)", borderRadius: 9, padding: "11px 11px", lineHeight: 1.55 }}>
                      针对当前政策条款随时提问，回答基于 L1–L4 已生效快照并保留条款溯源。
                    </div>
                    <div style={{ fontSize: 11, fontWeight: 700, color: "#92400E", marginTop: 2 }}>快捷追问：</div>
                    {QUICK_PROMPTS.map((qp) => (
                      <button
                        key={qp}
                        type="button"
                        disabled={inlineBusy}
                        onClick={() => void askInlineCopilot(qp)}
                        style={{
                          textAlign: "left",
                          fontSize: 12,
                          color: "#78350F",
                          background: "#FFFFFF",
                          border: "1px solid #FDE68A",
                          borderRadius: 9,
                          padding: "8px 11px",
                          cursor: "pointer",
                          lineHeight: 1.4
                        }}
                      >
                        {qp} →
                      </button>
                    ))}
                  </div>
                ) : (
                  inlineTurns.map((t, idx) => (
                    <div key={idx} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      <div style={{ alignSelf: "flex-end", maxWidth: "90%", background: "#0F172A", color: "#FFFFFF", borderRadius: "10px 10px 2px 10px", padding: "7px 10px", fontSize: 12 }}>
                        {t.q}
                      </div>
                      <div style={{ alignSelf: "flex-start", maxWidth: "95%", background: "#ECFDF5", border: "1px solid #A7F3D0", color: "#065F46", borderRadius: "10px 10px 10px 2px", padding: "8px 10px", fontSize: 12, lineHeight: 1.55 }}>
                        {t.a}
                      </div>
                    </div>
                  ))
                )}
              </div>
              <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                <input
                  className="input"
                  style={{ flex: 1, fontSize: 12, height: 32, padding: "0 10px", background: "#FFFFFF" }}
                  value={inlineQ}
                  onChange={(e) => setInlineQ(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void askInlineCopilot();
                  }}
                  placeholder="继续追问本政策或引用条款..."
                />
                <button
                  type="button"
                  className="va-btn va-btn-accent"
                  style={{ width: 34, padding: 0, flexShrink: 0 }}
                  disabled={inlineBusy || !inlineQ.trim()}
                  onClick={() => void askInlineCopilot()}
                  title="发送"
                >
                  <Send size={13} />
                </button>
              </div>
            </ExtensionSlot>
          </aside>
        </div>
      )}

      {/* Slide-Over On-Demand AI Policy Copilot Drawer (Extension Slot: ai_hub) */}
      {aiSlotEnabled && (
        <WikiCopilotDrawer
          open={copilotOpen}
          onClose={() => setCopilotOpen(false)}
          verifiedCount={stats?.by_status.verified ?? 0}
          currentPolicy={detail ? { id: detail.id, title: detail.title } : null}
          initialQuestion={copilotInitialQ}
          onClearInitialQuestion={() => setCopilotInitialQ("")}
          onOpenPolicy={(pid) => {
            switchWorkspaceMode("kb");
            setDocSubTab("content");
            void loadPageDetail(pid);
          }}
          onOpenRule={onOpenRule}
        />
      )}

      {/* Upload & Compile Modal */}
      {uploadOpen && (
        <div className="modal-backdrop" onClick={() => setUploadOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 560 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong style={{ fontSize: 16 }}>上传医保政策原文并自动编译 Wiki</strong>
              <div style={{ display: "flex", gap: 6, marginTop: "auto" }}>
                <button className={`btn btn-sm ${uploadMode === "file" ? "btn-primary" : ""}`} onClick={() => setUploadMode("file")}>
                  <Upload size={12} /> 上传文件
                </button>
                <button className={`btn btn-sm ${uploadMode === "text" ? "btn-primary" : ""}`} onClick={() => setUploadMode("text")}>
                  粘贴文本
                </button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
              <input className="input" value={upTitle} onChange={(e) => setUpTitle(e.target.value)} placeholder="政策标题（如：2026版人血白蛋白支付限定）" />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
                <input className="input" value={upDocNo} onChange={(e) => setUpDocNo(e.target.value)} placeholder="文号（选填，如：医保发〔2026〕1号）" />
                <select className="select" value={upLevel} onChange={(e) => setUpLevel(Number(e.target.value))}>
                  <option value={1}>L1 国家法规/目录</option>
                  <option value={2}>L2 省级/市级医保</option>
                  <option value={3}>L3 院内规范决议</option>
                  <option value={4}>L4 专家共识/判例</option>
                </select>
                <select className="select" value={upPageType} onChange={(e) => setUpPageType(e.target.value)}>
                  {PAGE_TYPE_OPTIONS.map((pt) => (
                    <option key={pt.code} value={pt.code}>{pt.label}</option>
                  ))}
                </select>
              </div>
              <div className="wk-subdomain-row" style={{ gap: 6 }}>
                <span style={{ fontSize: 12, color: "#64748b" }}>业务标签（可多选）：</span>
                {SUB_DOMAIN_OPTIONS.map((sd) => {
                  const checked = upSubDomains.includes(sd.code);
                  return (
                    <button
                      key={sd.code}
                      type="button"
                      className={`wk-subdomain-chip ${checked ? "active" : ""}`}
                      onClick={() =>
                        setUpSubDomains((prev) =>
                          checked ? prev.filter((x) => x !== sd.code) : [...prev, sd.code]
                        )
                      }
                    >
                      {sd.label}
                    </button>
                  );
                })}
              </div>
              {uploadMode === "file" ? (
                <div style={{ border: "1.5px dashed var(--border)", borderRadius: 10, padding: 18, textAlign: "center", background: "#f8fafc" }}>
                  <input
                    type="file"
                    accept=".pdf,.docx,.md,.txt"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setUpFile(f);
                      if (f && !upTitle.trim()) setUpTitle(f.name.replace(/\.[^.]+$/, ""));
                    }}
                  />
                  <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 6 }}>
                    支持 PDF / DOCX / Markdown / TXT（自动保留页码与段落溯源锚点）
                  </div>
                </div>
              ) : (
                <textarea className="textarea" rows={6} value={upText} onChange={(e) => setUpText(e.target.value)} placeholder="粘贴政策条文内容，提交后自动保存并编译为草稿 Wiki..." />
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn" onClick={() => setUploadOpen(false)}>取消</button>
                <button className="btn" onClick={() => void uploadAndCompile(false)} disabled={busy === "compile"}>
                  {busy === "compile" ? "编译中..." : "快速单篇编译"}
                </button>
                <button className="btn btn-primary" onClick={() => void uploadAndCompile(true)} disabled={busy === "compile"}>
                  {busy === "compile" ? "处理中..." : "上传并拆解多篇 (1→N)"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* L1/L2 Citation Gate Modal */}
      {verifyGateOpen && detail && (
        <div className="modal-backdrop" onClick={() => setVerifyGateOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 540 }}>
            <strong style={{ fontSize: 16 }}>L{detail.authority_level} 政策发布前溯源核验（No Quote, No Fact）</strong>
            <div style={{ fontSize: 12.5, color: "#475569", marginTop: 6 }}>
              当前政策页尚未挂载任何原文条款锚点。建议补挂已入库源文件引文后再发布，或显式勾选人工豁免。
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12, padding: 12, borderRadius: 8, background: "#f8fafc", border: "1px solid #e2e8f0" }}>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>方式一：补挂已有源文件引文并发布</div>
              <select className="select" value={citRawId} onChange={(e) => setCitRawId(e.target.value)} style={{ fontSize: 12 }}>
                <option value="">-- 选择知识文件台账源文件 --</option>
                {rawSourcesBrief.map((rs) => (
                  <option key={rs.id} value={String(rs.id)}>#{rs.id} {rs.title}</option>
                ))}
              </select>
              <input className="input" value={citSecRef} onChange={(e) => setCitSecRef(e.target.value)} placeholder="条款/页码（如 P.12 第3条）" style={{ fontSize: 12 }} />
              <textarea className="textarea" rows={3} value={citQuote} onChange={(e) => setCitQuote(e.target.value)} placeholder="粘贴原文精确摘录句段..." style={{ fontSize: 12 }} />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => void attachCitationAndVerify()} disabled={busy === "attach-cit"}>
                  {busy === "attach-cit" ? "提交中..." : "补挂引文并发布"}
                </button>
              </div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10, padding: 12, borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: 600, color: "#92400e", cursor: "pointer" }}>
                <input type="checkbox" checked={verifyExemptChecked} onChange={(e) => setVerifyExemptChecked(e.target.checked)} />
                方式二：暂无红头文件原文，人工豁免溯源门禁直接发布
              </label>
              {verifyExemptChecked && (
                <input className="input" value={verifyExemptReason} onChange={(e) => setVerifyExemptReason(e.target.value)} placeholder="填写豁免说明（将写入 WikiRevision 审计日志）" style={{ fontSize: 12 }} />
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setVerifyGateOpen(false)}>取消</button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={!verifyExemptChecked}
                  onClick={() => void verifyPage(detail.id, { allowNoCitation: true, exemptionReason: verifyExemptReason, bypassGate: true })}
                >
                  豁免并审核发布
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Policy-to-Rule Modal */}
      {p2rOpen && (
        <div className="modal-backdrop" onClick={() => setP2rOpen(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <strong style={{ fontSize: 16 }}>AI 起草规则（优先复用原子词条）</strong>
            <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-sub)", marginBottom: 4 }}>真值极性 (trigger_on)</div>
                <select className="select" value={p2rTriggerOn} onChange={(e) => setP2rTriggerOn(e.target.value as "false" | "true")}>
                  <option value="false">false — 合规准入断言（满足放行 / 不满足违规）</option>
                  <option value="true">true — 违规命中断言（命中即违规）</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-sub)", marginBottom: 4 }}>绑定项目编码（可选，逗号/空格分隔）</div>
                <input
                  className="input"
                  value={p2rItemsText}
                  onChange={(e) => setP2rItemsText(e.target.value)}
                  placeholder="例如：XA05BA01, ALB_01（留空默认取政策绑定编码）"
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="btn" onClick={() => setP2rOpen(false)}>取消</button>
                <button className="btn btn-primary" onClick={() => void submitDraftRule()} disabled={busy === "rule"}>
                  {busy === "rule" ? "起草中..." : "生成草稿规则"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      <WikiExchangeModal
        open={wikiExchangeOpen}
        onClose={() => setWikiExchangeOpen(false)}
        onImported={(text) => {
          setToast(text);
          void loadAll();
        }}
      />
    </div>
  );
};
