import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, CheckCircle2, X } from "lucide-react";
import { ApiError, apiDownload, apiFetch, getHostContext } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import {
  AiAppealDraftResult,
  AppealAttachmentRow,
  AuditEventItem,
  BatchAction,
  CenterTab,
  DeptOption,
  EncounterCounts,
  EncounterSummary,
  PatientWorkflowAction,
  PreOrderManualPassResponse,
  PreOrderReverifyResponse,
  QueueFilter,
  QueueScope,
  ReviewRole,
  SelfPayComparisonRow,
  SelfPayRevertToInsurResponse,
  VerifyFailureDetail,
  VerifyFeedbackBanner,
  VerifyFindingsResponse,
  HisSyncSummary,
  formatHisSyncBadge,
  humanizeVerifyMessage,
  WorkbenchData,
  WorkbenchFinding,
  WorkbenchSceneMode,
  WorkflowModalMode,
} from "./auditTypes";
import { PatientQueuePanel } from "./PatientQueuePanel";
import { FindingListPanel } from "./FindingListPanel";
import { DrawerTab, EvidenceDrawer } from "./EvidenceDrawer";
import { PreOrderRunDetailDrawer } from "./PreOrderRunDetailDrawer";
import { SpecialApprovalModal, SpecialModalType } from "./SpecialApprovalModal";
import { PullHisAuditModal } from "./PullHisAuditModal";
import { PreDischargeGateBlock, WorkflowActionModal } from "./WorkflowActionModal";

const EMPTY_COUNTS: EncounterCounts = {
  all: 0,
  blocking: 0,
  high_risk: 0,
  pre_discharge: 0,
  appealing: 0,
  readmission: 0,
};

function defaultDischargeLocal(): string {
  const d = new Date(Date.now() + 24 * 3600 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T10:00`;
}

function formatLocalIsoWithOffset(localDateTimeStr: string): string {
  const raw = localDateTimeStr.trim();
  if (!raw) return raw;
  // Already carries explicit timezone offset or trailing Z
  if (/[zZ]$|[+-]\d{2}:\d{2}$/.test(raw)) return raw;
  const normalized = raw.length === 16 ? `${raw}:00` : raw;
  const parsed = new Date(normalized);
  const offsetMin = Number.isNaN(parsed.getTime()) ? -480 : parsed.getTimezoneOffset();
  const sign = offsetMin <= 0 ? "+" : "-";
  const absMin = Math.abs(offsetMin);
  const hh = String(Math.floor(absMin / 60)).padStart(2, "0");
  const mm = String(absMin % 60).padStart(2, "0");
  return `${normalized}${sign}${hh}:${mm}`;
}

const AUDITOR_ROLE_SET = new Set([
  "auditor",
  "insur_auditor",
  "insur_admin",
  "sys_admin",
  "admin",
  "super_admin",
  "director",
  "operator",
  "system",
]);

const DEPT_REVIEWER_ROLE_SET = new Set([
  "dept_director",
  "dept_head",
  "chief_physician",
  ...AUDITOR_ROLE_SET,
]);

const PROTECTED_PRE_ORDER_HANDLE_METHODS = new Set([
  "his_popup_self_pay",
  "his_popup_cancelled",
  "manual_pass",
  "manual_self_pay",
  "self_pay_to_insur",
  "special_approval",
  "insur_approved",
  "doctor_self_pay",
]);

export const AuditWorkbench: React.FC<{
  focusEncounterId?: number;
  initialDeptCode?: string;
  initialQueueFilter?: QueueFilter;
  initialSceneMode?: WorkbenchSceneMode;
  onOpenWiki?: (pageId: number) => void;
  onOpenRule?: (ruleId: number) => void;
  onOpenModuleHub?: () => void;
  onOpenApprovalCategory?: (category: string) => void;
}> = ({ focusEncounterId, initialDeptCode, initialQueueFilter, initialSceneMode, onOpenWiki, onOpenRule, onOpenModuleHub, onOpenApprovalCategory }) => {
  const auth = useAuth();
  const effectiveRoles = useMemo(() => {
    const raw = auth.user
      ? [...(auth.user.roles || []), auth.user.primary_role]
      : [getHostContext().actorRole || "operator"];
    return Array.from(
      new Set(raw.map((r) => (r || "").trim().toLowerCase()).filter(Boolean))
    );
  }, [auth.user]);
  const isHostAuditor = useMemo(
    () =>
      effectiveRoles.some((r) => AUDITOR_ROLE_SET.has(r)) ||
      auth.hasAnyPerm("audit:appeal:approve", "audit:special:manage"),
    [effectiveRoles, auth]
  );
  const canDeptReview = useMemo(
    () =>
      isHostAuditor ||
      effectiveRoles.some((r) => DEPT_REVIEWER_ROLE_SET.has(r)) ||
      auth.hasPerm("audit:appeal:dept_approve"),
    [isHostAuditor, effectiveRoles, auth]
  );
  // Queue state
  const roleManualRef = useRef(false);
  const wbAbortRef = useRef<AbortController | null>(null);
  const wbReqSeqRef = useRef(0);
  const [role, setRole] = useState<ReviewRole>(() =>
    isHostAuditor ? "auditor" : "doctor"
  );
  useEffect(() => {
    if (!roleManualRef.current && isHostAuditor && role !== "auditor") {
      setRole("auditor");
    }
  }, [isHostAuditor, role]);
  const [queueCollapsed, setQueueCollapsed] = useState(false);
  const [scope, setScope] = useState<QueueScope>("active");
  const [filterTab, setFilterTab] = useState<QueueFilter>(initialQueueFilter ?? "all");
  const [deptCode, setDeptCode] = useState(initialDeptCode ?? "");
  const [depts, setDepts] = useState<DeptOption[]>([]);
  const [searchKw, setSearchKw] = useState("");
  const [hideZeroFee, setHideZeroFee] = useState(false);
  const [counts, setCounts] = useState<EncounterCounts>(EMPTY_COUNTS);
  const [queueTotal, setQueueTotal] = useState(0);
  const [encounters, setEncounters] = useState<EncounterSummary[]>([]);
  const [encPage, setEncPage] = useState(1);
  const encPageSize = 10;
  const [queueLoading, setQueueLoading] = useState(false);

  // Selected encounter & workbench state
  const [selectedEncId, setSelectedEncId] = useState<number | null>(null);
  const [wb, setWb] = useState<WorkbenchData | null>(null);
  const [wbLoading, setWbLoading] = useState(false);
  const [wbLoadedScene, setWbLoadedScene] = useState<WorkbenchSceneMode | null>(null);
  const [centerTab, setCenterTab] = useState<CenterTab>("summary");

  // Finding filters & pagination
  const [sceneMode, setSceneMode] = useState<WorkbenchSceneMode>(initialSceneMode ?? "workbench");
  const [grouped, setGrouped] = useState(true);
  const [sevFilter, setSevFilter] = useState("");
  const [woFilter, setWoFilter] = useState<"all" | "open" | "done">("open");
  const [showSelfPayInSummary, setShowSelfPayInSummary] = useState(false);
  const [findingKw, setFindingKw] = useState("");
  const [findingPage, setFindingPage] = useState(1);
  const findingPageSize = 10;
  const [checkedKeys, setCheckedKeys] = useState<string[]>([]);
  const [quotaAmountInput, setQuotaAmountInput] = useState("");

  // Events
  const [events, setEvents] = useState<AuditEventItem[]>([]);
  const [eventsLoading, setEventsLoading] = useState(false);

  // Evidence slide-over drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("rule");
  const [drawerFinding, setDrawerFinding] = useState<WorkbenchFinding | null>(null);
  const [drawerFocusPulse, setDrawerFocusPulse] = useState(0);
  const [isNarrowViewport, setIsNarrowViewport] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(max-width: 1360px)").matches : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1360px)");
    const onChange = (e: MediaQueryListEvent) => setIsNarrowViewport(e.matches);
    setIsNarrowViewport(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Modals
  const [showSpecialModal, setShowSpecialModal] = useState(false);
  const [spType, setSpType] = useState<SpecialModalType>("fixed_appr");
  const [spCode, setSpCode] = useState("");
  const [spScopeItems, setSpScopeItems] = useState<string[]>([]);
  const [spValidUntil, setSpValidUntil] = useState("");
  const [spReason, setSpReason] = useState("");

  const [showPullModal, setShowPullModal] = useState(false);
  const [pullVisitNo, setPullVisitNo] = useState("");
  const [pullVisitType, setPullVisitType] = useState("20");
  const [pullScene, setPullScene] = useState<"pre_discharge" | "in_stay">("pre_discharge");

  const [wfModal, setWfModal] = useState<{
    mode: WorkflowModalMode;
    findingIds: number[];
    label: string;
    action?: BatchAction;
    primaryFindingId?: number;
  } | null>(null);
  const [wfReason, setWfReason] = useState("");
  const [wfModalQuota, setWfModalQuota] = useState("");
  const [wfModalQuotaQty, setWfModalQuotaQty] = useState("");
  const [wfModalValidUntil, setWfModalValidUntil] = useState("");
  const [wfNoticeSigned, setWfNoticeSigned] = useState(false);
  const [wfMarkSelfPay, setWfMarkSelfPay] = useState(false);
  const [wfAttachments, setWfAttachments] = useState<File[]>([]);
  const [drawerAttachments, setDrawerAttachments] = useState<AppealAttachmentRow[]>([]);
  const [drawerAttachmentsLoading, setDrawerAttachmentsLoading] = useState(false);
  const [wfAiDraftLoading, setWfAiDraftLoading] = useState(false);
  const [wfAiDraftMeta, setWfAiDraftMeta] = useState<AiAppealDraftResult | null>(null);
  const [wfDischargeAt, setWfDischargeAt] = useState(defaultDischargeLocal);
  const [wfRunPriceCheck, setWfRunPriceCheck] = useState(true);
  const [wfGateBlocked, setWfGateBlocked] = useState<PreDischargeGateBlock | null>(null);

  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [err, setErr] = useState("");
  const [workflowNotice, setWorkflowNotice] = useState<{ title: string; detail: string } | null>(null);
  const [verifyFeedback, setVerifyFeedback] = useState<VerifyFeedbackBanner | null>(null);

  useEffect(() => {
    if (!workflowNotice) return;
    const timer = window.setTimeout(() => setWorkflowNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [workflowNotice]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 4500);
    return () => window.clearTimeout(timer);
  }, [toast]);
  const [preOrderDetailTarget, setPreOrderDetailTarget] = useState<{ runId: number; findingId?: number } | null>(null);
  const [preOrderDetailRefreshKey, setPreOrderDetailRefreshKey] = useState(0);

  const keyOf = (f: WorkbenchFinding) => f.group_key || String(f.id);

  const loadDepts = useCallback(async (curScope: QueueScope) => {
    try {
      const list = await apiFetch<DeptOption[]>(`/api/v1/audit/depts?scope=${curScope}`);
      setDepts(list);
    } catch {
      // non-fatal
    }
  }, []);

  const loadEvents = useCallback(async (encounterId: number) => {
    setEventsLoading(true);
    try {
      const list = await apiFetch<AuditEventItem[]>(`/api/v1/audit/events?encounter_id=${encounterId}&limit=100`);
      setEvents(list);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载审核日志失败");
    } finally {
      setEventsLoading(false);
    }
  }, []);

  const loadWorkbench = useCallback(
    async (
      encounterId: number,
      opts?: { page?: number; grouped?: boolean; sev?: string; wo?: "all" | "open" | "done"; kw?: string; showSelfPay?: boolean; sceneMode?: WorkbenchSceneMode }
    ) => {
      if (wbAbortRef.current) {
        wbAbortRef.current.abort();
      }
      const ac = new AbortController();
      wbAbortRef.current = ac;
      const reqSeq = ++wbReqSeqRef.current;
      setWbLoading(true);
      try {
        const effPage = opts?.page ?? findingPage;
        const effGrouped = opts?.grouped ?? grouped;
        const effSev = opts?.sev ?? sevFilter;
        const effWo = opts?.wo ?? woFilter;
        const effKw = opts?.kw ?? findingKw;
        const effShowSelfPay = opts?.showSelfPay ?? showSelfPayInSummary;
        const effSceneMode = opts?.sceneMode ?? sceneMode;

        const qs = new URLSearchParams({
          grouped: String(effGrouped),
          written_off: effWo,
          exclude_self_pay_notices: String(!effShowSelfPay),
          page: String(effPage),
          page_size: String(findingPageSize),
        });
        if (effSceneMode === "pre_order") qs.set("scene", "pre_order");
        if (effSev) qs.set("severity", effSev);
        if (effKw.trim()) qs.set("keyword", effKw.trim());

        const data = await apiFetch<WorkbenchData>(
          `/api/v1/audit/encounters/${encounterId}/workbench?${qs.toString()}`,
          { signal: ac.signal }
        );
        if (reqSeq !== wbReqSeqRef.current) return;
        const respTotal = Number(data.pagination?.total ?? 0);
        const maxPage = Math.max(1, Math.ceil(respTotal / findingPageSize));
        if (effPage > maxPage && (data.findings || []).length === 0 && respTotal > 0) {
          setFindingPage(maxPage);
          void loadWorkbench(encounterId, { ...opts, page: maxPage });
          return;
        }
        if (opts?.page !== undefined && opts.page !== findingPage) {
          setFindingPage(opts.page);
        }
        setWb(data);
        setWbLoadedScene(effSceneMode);
        const list = data.findings || [];
        setCheckedKeys(effSceneMode === "pre_order" ? [] : list.filter((f) => !f.is_written_off).map(keyOf));
        setDrawerFinding((prev) => {
          if (!prev) return list[0] || null;
          const pid = prev.latest_finding_id || prev.id;
          return list.find((x) => (x.latest_finding_id || x.id) === pid) || list[0] || null;
        });
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
        if (reqSeq !== wbReqSeqRef.current) return;
        setErr(e instanceof Error ? e.message : "加载病例明细失败");
      } finally {
        if (wbAbortRef.current === ac) wbAbortRef.current = null;
        if (reqSeq === wbReqSeqRef.current) setWbLoading(false);
      }
    },
    [findingPage, grouped, sevFilter, woFilter, findingKw, showSelfPayInSummary, sceneMode]
  );

  const loadQueue = useCallback(
    async (preferEncId?: number | null, opts?: { refreshWorkbench?: boolean }) => {
      const shouldRefreshWb = opts?.refreshWorkbench ?? true;
      setQueueLoading(true);
      try {
        const qs = new URLSearchParams({
          scope,
          filter_type: filterTab,
          limit: String(encPageSize),
          offset: String((encPage - 1) * encPageSize),
        });
        if (deptCode) qs.set("dept_code", deptCode);
        if (searchKw.trim()) qs.set("keyword", searchKw.trim());
        if (hideZeroFee) qs.set("hide_zero_fee", "true");

        const res = await apiFetch<{
          counts: EncounterCounts;
          total: number;
          items: EncounterSummary[];
        }>(`/api/v1/audit/encounters?${qs.toString()}`);
        setCounts(res.counts);
        setQueueTotal(res.total ?? res.counts[filterTab] ?? res.items.length);
        setEncounters(res.items);

        if (!shouldRefreshWb) {
          if (preferEncId) setSelectedEncId(preferEncId);
          return;
        }

        const desired = preferEncId ?? focusEncounterId ?? selectedEncId;
        const targetId =
          desired && res.items.some((x) => x.encounter_id === desired)
            ? desired
            : res.items[0]?.encounter_id ?? null;

        if (targetId !== null) {
          const encChanged = targetId !== selectedEncId;
          setSelectedEncId(targetId);
          if (encChanged) {
            setFindingPage(1);
            await loadWorkbench(targetId, { page: 1 });
          } else {
            await loadWorkbench(targetId);
          }
          if (centerTab === "logs" || centerTab === "sync") void loadEvents(targetId);
        } else if (!preferEncId) {
          setSelectedEncId(null);
          setWb(null);
          setWbLoadedScene(null);
        }
      } catch (e) {
        setErr(e instanceof Error ? e.message : "加载待处理患者队列失败");
      } finally {
        setQueueLoading(false);
      }
    },
    [scope, filterTab, deptCode, encPage, searchKw, hideZeroFee, focusEncounterId, selectedEncId, loadWorkbench, centerTab, loadEvents]
  );

  useEffect(() => {
    if (initialDeptCode !== undefined) {
      setDeptCode(initialDeptCode);
      setEncPage(1);
    }
    if (initialQueueFilter !== undefined) {
      setFilterTab(initialQueueFilter);
      setEncPage(1);
    }
    if (initialSceneMode !== undefined) {
      setSceneMode(initialSceneMode);
      setFindingPage(1);
      setCheckedKeys([]);
    }
  }, [initialDeptCode, initialQueueFilter, initialSceneMode]);

  useEffect(() => {
    void loadDepts(scope);
  }, [scope, loadDepts]);

  useEffect(() => {
    void loadQueue();
  }, [scope, filterTab, deptCode, encPage, hideZeroFee, focusEncounterId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if ((centerTab === "logs" || centerTab === "sync") && selectedEncId) {
      void loadEvents(selectedEncId);
    }
  }, [centerTab, selectedEncId, loadEvents]);

  const findings = wb?.findings || [];

  const { selectedFindingIds, selectedViolSum, selectedPreOrderReverifyIds } = useMemo(() => {
    const ids: number[] = [];
    const poIds: number[] = [];
    let sum = 0;
    for (const f of findings) {
      if (checkedKeys.includes(keyOf(f))) {
        const fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
        for (const id of fids) {
          if (!ids.includes(id)) ids.push(id);
        }
        if (f.sub_findings && f.sub_findings.length > 0) {
          for (const sf of f.sub_findings) {
            const isProt =
              sf.is_written_off &&
              Boolean(sf.handle_method) &&
              PROTECTED_PRE_ORDER_HANDLE_METHODS.has(String(sf.handle_method));
            if (!isProt && !poIds.includes(sf.id)) {
              poIds.push(sf.id);
            }
          }
        } else {
          const isProt =
            f.is_written_off &&
            Boolean(f.handle_method) &&
            PROTECTED_PRE_ORDER_HANDLE_METHODS.has(String(f.handle_method));
          if (!isProt) {
            for (const id of fids) {
              if (!poIds.includes(id)) poIds.push(id);
            }
          }
        }
        sum += Number(f.violation_amount || 0);
      }
    }
    return {
      selectedFindingIds: ids,
      selectedViolSum: sum.toFixed(2),
      selectedPreOrderReverifyIds: poIds,
    };
  }, [findings, checkedKeys]);

  const loadFindingAttachments = useCallback(async (findingId: number | null) => {
    if (!findingId) {
      setDrawerAttachments([]);
      return;
    }
    setDrawerAttachmentsLoading(true);
    try {
      const list = await apiFetch<AppealAttachmentRow[]>(`/api/v1/appeals/findings/${findingId}/attachments`);
      setDrawerAttachments(list);
    } catch {
      setDrawerAttachments([]);
    } finally {
      setDrawerAttachmentsLoading(false);
    }
  }, []);

  const uploadFindingAttachment = useCallback(
    async (findingId: number, file: File, category = "clinical_evidence") => {
      const form = new FormData();
      form.append("file", file);
      form.append("category", category);
      try {
        await apiFetch<AppealAttachmentRow>(`/api/v1/appeals/findings/${findingId}/attachments`, {
          method: "POST",
          body: form,
        });
        setToast(`已上传佐证附件：${file.name}`);
        await loadFindingAttachments(findingId);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "上传佐证附件失败");
      }
    },
    [loadFindingAttachments]
  );

  const deleteFindingAttachment = useCallback(
    async (attachmentId: string, findingId: number) => {
      try {
        await apiFetch(`/api/v1/appeals/attachments/${attachmentId}`, { method: "DELETE" });
        setToast("已删除佐证附件");
        await loadFindingAttachments(findingId);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "删除佐证附件失败");
      }
    },
    [loadFindingAttachments]
  );

  const downloadFindingAttachment = useCallback(async (att: AppealAttachmentRow) => {
    try {
      await apiDownload(att.download_url, att.filename);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "下载佐证附件失败");
    }
  }, []);

  useEffect(() => {
    if (drawerOpen && drawerFinding) {
      void loadFindingAttachments(drawerFinding.latest_finding_id || drawerFinding.id);
    }
  }, [drawerOpen, drawerFinding, loadFindingAttachments]);

  const runFindingsActionDirect = useCallback(
    async (
      findingIds: number[],
      action: BatchAction,
      opts?: {
        doctorReason?: string;
        auditorComment?: string;
        customQuota?: string;
        customQuotaQty?: string;
        validUntil?: string;
        noticeSigned?: boolean;
        attachments?: File[];
        primaryFindingId?: number;
      }
    ) => {
      if (!wb?.encounter.id || findingIds.length === 0) return;
      let effFindingIds = findingIds;
      if (action === "self_pay") {
        const ifaceIds = new Set<number>();
        for (const f of wb.findings || []) {
          const ic = String(f.item_code || "");
          if (ic.startsWith("IFACE_") || ic === "ENCOUNTER") {
            const fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
            for (const id of fids) ifaceIds.add(id);
          }
        }
        if (ifaceIds.size > 0) {
          effFindingIds = findingIds.filter((id) => !ifaceIds.has(id));
          if (effFindingIds.length === 0) {
            setErr("接口级门禁事件（如 IFACE_1010）不属于可转自费的收费项目，请先处理对应门禁项后重新校验。");
            return;
          }
        }
      }
      setBusy(action);
      setErr("");
      try {
        const expectedStatuses: Record<string, string> = {};
        const targetIdSet = new Set(effFindingIds);
        for (const f of wb.findings || []) {
          const fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
          const st = f.appeal?.status || "none";
          for (const id of fids) {
            if (targetIdSet.has(id)) {
              expectedStatuses[String(id)] = st;
            }
          }
        }
        const res = await apiFetch<{
          processed: number;
          skipped: number;
          written_off_count: number;
          his_writeback_status?: string;
          his_writeback_plugin?: string;
          his_writeback_count?: number;
        }>(
          "/api/v1/appeals/batch-findings-action",
          {
            method: "POST",
            body: JSON.stringify({
              encounter_id: wb.encounter.id,
              finding_ids: effFindingIds.slice(0, 500),
              action,
              doctor_reason: opts?.doctorReason?.trim() || null,
              auditor_comment: opts?.auditorComment?.trim() || null,
              approved_quota_amount:
                (action === "approve" || action === "to_insur") && (opts?.customQuota ?? quotaAmountInput).trim()
                  ? (opts?.customQuota ?? quotaAmountInput).trim()
                  : null,
              approved_quota_qty:
                (action === "approve" || action === "to_insur") && opts?.customQuotaQty?.trim()
                  ? opts.customQuotaQty.trim()
                  : null,
              valid_until:
                (action === "approve" || action === "to_insur") && opts?.validUntil?.trim()
                  ? opts.validUntil.trim()
                  : null,
              notice_signed: Boolean(opts?.noticeSigned),
              expected_statuses: Object.keys(expectedStatuses).length > 0 ? expectedStatuses : null,
            }),
          }
        );

        let uploadedCnt = 0;
        if (opts?.attachments && opts.attachments.length > 0 && opts.primaryFindingId) {
          for (const file of opts.attachments) {
            try {
              const form = new FormData();
              form.append("file", file);
              form.append("category", "clinical_evidence");
              await apiFetch(`/api/v1/appeals/findings/${opts.primaryFindingId}/attachments`, {
                method: "POST",
                body: form,
              });
              uploadedCnt += 1;
            } catch {
              // continue uploading remaining attachments
            }
          }
          if (drawerOpen && drawerFinding && (drawerFinding.latest_finding_id || drawerFinding.id) === opts.primaryFindingId) {
            void loadFindingAttachments(opts.primaryFindingId);
          }
        }

        const labelMap: Record<BatchAction, string> = {
          approve: "核准通过",
          dept_approve: "科室初审通过",
          reject: "驳回申诉",
          self_pay: "转成自费",
          appeal: "提交申诉",
          revoke: "撤消处置",
          apply_insur: "申请自费转医保",
          to_insur: "转成医保",
        };
        const wbHintMap: Record<string, string> = {
          synced: " · HIS回写：已同步",
          local_only: " · HIS回写：仅本地生效（未配置院端回写插件）",
          queued_compensation: " · HIS回写：失败，已进入异步补偿队列",
          partial: " · HIS回写：部分已同步",
        };
        const wbHint = res.his_writeback_status ? wbHintMap[res.his_writeback_status] || "" : "";
        const attHint = uploadedCnt > 0 ? ` · 已上传附件 ${uploadedCnt} 个` : "";
        const autoCloseHint =
          action === "appeal" && res.written_off_count > 0
            ? "（命中模式1直通策略，已自助确认闭环）"
            : "";
        let msg = `已执行「${labelMap[action]}」：处理 ${res.processed} 条（跳过 ${res.skipped} 条，核销 ${res.written_off_count} 条）${autoCloseHint}${wbHint}${attHint}`;
        if (wb.charges && wb.charges.length > 0) {
          if (action === "approve" || action === "to_insur" || action === "self_pay" || action === "revoke") {
            const reScene = wb.encounter.status === "in_stay" ? "in_stay" : "pre_discharge";
            const re = await apiFetch<{ can_discharge: boolean | null; decision: string }>(
              `/api/v1/audit/encounters/${wb.encounter.id}/recheck?scene=${reScene}`,
              { method: "POST" }
            );
            msg += reScene === "pre_discharge"
              ? ` · 放行门禁：${re.can_discharge ? "准予放行" : `状态=${re.decision}`}`
              : ` · 已刷新在院校验（结论=${re.decision}）`;
          }
        }
        setToast(msg);
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        if (centerTab === "logs" || centerTab === "sync") {
          void loadEvents(wb.encounter.id);
        }
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setErr("该疑点已被其他人员更新，已自动刷新最新状态");
          await loadWorkbench(wb.encounter.id);
          await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        } else {
          setErr(e instanceof Error ? e.message : "处置操作失败");
        }
      } finally {
        setBusy("");
      }
    },
    [wb, quotaAmountInput, loadWorkbench, loadQueue, centerTab, loadEvents, drawerOpen, drawerFinding, loadFindingAttachments]
  );

  const openActionModalOrRun = useCallback(
    (findingIds: number[], action: BatchAction, targetLabel: string, customQuota?: string) => {
      if (findingIds.length === 0) return;
      if (action === "appeal") {
        setWfReason("");
        setWfAiDraftMeta(null);
        setWfAttachments([]);
        setWfModal({ mode: "appeal", findingIds, label: targetLabel, action, primaryFindingId: findingIds[0] });
        return;
      }
      if (action === "dept_approve") {
        setWfReason("");
        setWfAiDraftMeta(null);
        setWfModal({ mode: "dept_approve", findingIds, label: targetLabel, action, primaryFindingId: findingIds[0] });
        return;
      }
      if (action === "reject") {
        setWfReason("");
        setWfAiDraftMeta(null);
        setWfModal({ mode: "reject", findingIds, label: targetLabel, action, primaryFindingId: findingIds[0] });
        return;
      }
      if (action === "apply_insur") {
        setWfReason("");
        setWfAiDraftMeta(null);
        setWfAttachments([]);
        setWfModal({ mode: "apply_insur", findingIds, label: targetLabel, action, primaryFindingId: findingIds[0] });
        return;
      }
      if (action === "self_pay") {
        setWfReason("");
        setWfNoticeSigned(false);
        setWfAiDraftMeta(null);
        setWfModal({ mode: "self_pay", findingIds, label: targetLabel, action, primaryFindingId: findingIds[0] });
        return;
      }
      if (action === "approve") {
        setWfReason("");
        setWfAiDraftMeta(null);
        setWfModalQuota(customQuota ?? quotaAmountInput);
        setWfModalQuotaQty("");
        setWfModalValidUntil("");
        setWfModal({ mode: "pass", findingIds, label: targetLabel, action, primaryFindingId: findingIds[0] });
        return;
      }
      void runFindingsActionDirect(findingIds, action, { customQuota });
    },
    [runFindingsActionDirect, quotaAmountInput]
  );

  const runBatch = useCallback(
    (action: BatchAction) => {
      openActionModalOrRun(selectedFindingIds, action, `已选 ${selectedFindingIds.length} 条疑点明细`);
    },
    [openActionModalOrRun, selectedFindingIds]
  );

  const runSingle = useCallback(
    (f: WorkbenchFinding, action: BatchAction) => {
      const fids =
        f.scene === "pre_order" &&
        action !== "revoke" &&
        action !== "to_insur" &&
        action !== "apply_insur" &&
        f.open_finding_ids &&
        f.open_finding_ids.length > 0
          ? f.open_finding_ids
          : f.finding_ids && f.finding_ids.length > 0
            ? f.finding_ids
            : [f.id];
      openActionModalOrRun(fids, action, f.item_name || f.item_code || "当前疑点");
    },
    [openActionModalOrRun]
  );

  const handleGenerateAiDraft = useCallback(async () => {
    const fid = wfModal?.primaryFindingId;
    if (!fid) return;
    setWfAiDraftLoading(true);
    setErr("");
    try {
      const res = await apiFetch<AiAppealDraftResult>(`/api/v1/appeals/findings/${fid}/ai-draft`, {
        method: "POST",
        body: JSON.stringify({ clinical_context: wfReason.trim() }),
      });
      setWfAiDraftMeta(res);
      if (res.ai_draft_reason) {
        setWfReason(res.ai_draft_reason);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "生成 AI 申诉草稿失败");
    } finally {
      setWfAiDraftLoading(false);
    }
  }, [wfModal, wfReason]);

  const executePatientWorkflow = useCallback(
    async (
      action: PatientWorkflowAction,
      opts?: { reason?: string; dischargeAt?: string; runPriceCheck?: boolean; forceOverride?: boolean }
    ): Promise<boolean> => {
      if (!wb?.encounter.id) return false;
      setBusy(action);
      setErr("");
      try {
        const res = await apiFetch<{
          encounter_id: number;
          status: string;
          action: string;
          blocked?: boolean;
          message?: string;
          price_issues?: PreDischargeGateBlock["price_issues"];
          unsigned_self_pay_items?: PreDischargeGateBlock["unsigned_self_pay_items"];
          open_pre_order_items?: PreDischargeGateBlock["open_pre_order_items"];
        }>(`/api/v1/audit/encounters/${wb.encounter.id}/workflow-action`, {
          method: "POST",
          body: JSON.stringify({
            action,
            reason: opts?.reason?.trim() || null,
            discharge_at: opts?.dischargeAt ? formatLocalIsoWithOffset(opts.dischargeAt) : null,
            ...(action === "pre_discharge"
              ? {
                  run_price_check: opts?.runPriceCheck ?? wfRunPriceCheck,
                  force_override: Boolean(opts?.forceOverride),
                }
              : {}),
          }),
        });
        if (res.blocked) {
          setWfGateBlocked({
            message: res.message || "预出院前预检未通过，请处理以下阻断项",
            price_issues: res.price_issues || [],
            unsigned_self_pay_items: res.unsigned_self_pay_items || [],
            open_pre_order_items: res.open_pre_order_items || [],
          });
          return false;
        }
        setWfGateBlocked(null);
        setVerifyFeedback(null);
        const patientLabel = `${wb.encounter.patient_name_masked || "患者"}（${wb.encounter.visit_no}）`;
        const map: Record<PatientWorkflowAction, string> = {
          insur_approve: "整案审核通过，已归入已审归档队列",
          undo_insur_approve: "已撤消整案审核，患者回到预出院待审",
          pre_discharge: "已办理预出院，患者进入预出院待审队列",
          undo_pre_discharge: "已撤销预出院，患者状态已恢复为「在院」，原计划出院时间已清空",
          transfer_dept: "已登记转出科室留痕",
          undo_transfer_dept: "已撤消转科状态，患者回到在院",
          inp_repeat: "已登记二次住院指征说明（特批备案 + 日志）",
        };
        if (action === "undo_pre_discharge") {
          setToast("");
          setWorkflowNotice({
            title: "撤销预出院已完成",
            detail: `${patientLabel} 已恢复为「在院」状态，原计划出院时间已清空`,
          });
        } else if (action === "pre_discharge") {
          setToast("");
          setWorkflowNotice({
            title: "预出院办理已完成",
            detail: `${patientLabel} 已进入「预出院待审」队列`,
          });
        } else {
          setToast(`${map[action]}（状态=${res.status}）`);
        }
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
        return true;
      } catch (e) {
        setErr(e instanceof Error ? e.message : "患者流程操作失败");
        return false;
      } finally {
        setBusy("");
      }
    },
    [wb, wfRunPriceCheck, loadWorkbench, loadQueue, centerTab, loadEvents]
  );

  const handlePatientAction = useCallback(
    (action: PatientWorkflowAction) => {
      if (!wb?.encounter) return;
      if (action === "pre_discharge") {
        setWfReason("");
        setWfGateBlocked(null);
        setWfDischargeAt(defaultDischargeLocal());
        setWfModal({
          mode: "pre_discharge",
          findingIds: [],
          label: `${wb.encounter.patient_name_masked || "患者"}（${wb.encounter.visit_no}）`,
        });
        return;
      }
      if (action === "undo_pre_discharge") {
        setWfReason("");
        setWfGateBlocked(null);
        setWfModal({
          mode: "undo_pre_discharge",
          findingIds: [],
          label: `${wb.encounter.patient_name_masked || "患者"}（${wb.encounter.visit_no}）`,
        });
        return;
      }
      if (action === "inp_repeat") {
        setWfReason("");
        setWfGateBlocked(null);
        setWfModal({
          mode: "inp_repeat",
          findingIds: [],
          label: `${wb.encounter.patient_name_masked || "患者"}（${wb.encounter.visit_no}）`,
        });
        return;
      }
      void executePatientWorkflow(action);
    },
    [wb, executePatientWorkflow]
  );

  const selectSameKind = useCallback(() => {
    if (findings.length === 0) return;
    const first = findings.find((f) => checkedKeys.includes(keyOf(f))) || findings[0];
    const matchRule = first.rule_id;
    const matchItem = first.item_code;
    const matchedKeys = findings
      .filter((f) => (matchRule != null && f.rule_id === matchRule) || (matchItem && f.item_code === matchItem))
      .map(keyOf);
    setCheckedKeys((prev) => Array.from(new Set([...prev, ...matchedKeys])));
    setToast(`已按同类项目/规则选中 ${matchedKeys.length} 组疑点`);
  }, [findings, checkedKeys]);

  // Safe keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      if (showSpecialModal || showPullModal || Boolean(wfModal) || drawerOpen) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      if (selectedFindingIds.length === 0 || busy) return;
      if (role === "doctor") {
        if (e.key.toLowerCase() === "a") void runBatch("self_pay");
        if (e.key.toLowerCase() === "s") void runBatch("appeal");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [showSpecialModal, showPullModal, wfModal, drawerOpen, selectedFindingIds.length, busy, role, runBatch]);

  const recheckEncounter = async () => {
    if (!wb?.encounter.id) return;
    setBusy("recheck");
    setErr("");
    setVerifyFeedback(null);
    const reScene = wb.encounter.status === "in_stay" ? "in_stay" : "pre_discharge";
    try {
      const re = await apiFetch<{
        can_discharge: boolean | null;
        decision: string;
        rule_hit_count: number;
        latency_ms: number;
        diagnostics?: {
          zero_hit_summary?: string;
          his_sync_summary?: HisSyncSummary;
          his_delta_sync?: {
            live?: boolean;
            inserted?: number;
            refunded_rows?: number;
            written_off?: number;
          };
        };
      }>(
        `/api/v1/audit/encounters/${wb.encounter.id}/recheck?scene=${reScene}&sync_his_delta=true`,
        { method: "POST" }
      );
      const diagHint = re.diagnostics?.zero_hit_summary ? ` · ${re.diagnostics.zero_hit_summary}` : "";
      const ds = re.diagnostics?.his_delta_sync;
      const deltaParts: string[] = [];
      if (ds && (Number(ds.inserted || 0) > 0 || Number(ds.refunded_rows || 0) > 0 || Number(ds.written_off || 0) > 0)) {
        if (Number(ds.inserted || 0) > 0) deltaParts.push(`新增 ${ds.inserted} 笔`);
        if (Number(ds.refunded_rows || 0) > 0) deltaParts.push(`退费 ${ds.refunded_rows} 笔`);
        if (Number(ds.written_off || 0) > 0) deltaParts.push(`销账 ${ds.written_off} 条`);
      }
      const deltaHint = deltaParts.length > 0 ? ` · HIS增量：${deltaParts.join(" / ")}` : "";
      const syncHint = re.diagnostics?.his_sync_summary
        ? ` · ${formatHisSyncBadge(Boolean(re.diagnostics.his_sync_summary.charges_live || re.diagnostics.his_sync_summary.diagnoses_live), re.diagnostics.his_sync_summary)}`
        : "";
      if (re.decision === "no_charge_items") {
        setToast("未获取到在院费用明细，已阻止空放行。请先通过「费用同步 / + 转入」同步费用。");
      } else if (reScene === "pre_discharge") {
        setToast(`预出院校验完成 (${re.latency_ms}ms)：命中 ${re.rule_hit_count} 条，结论=${re.decision}，放行=${String(re.can_discharge)}${deltaHint}${syncHint}${diagHint}`);
      } else {
        setToast(`在院监测校验完成 (${re.latency_ms}ms)：命中 ${re.rule_hit_count} 条，结论=${re.decision}${deltaHint}${syncHint}${diagHint}`);
      }
      await loadWorkbench(wb.encounter.id);
      await loadQueue(wb.encounter.id, { refreshWorkbench: false });
      if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "病例重算失败");
    } finally {
      setBusy("");
    }
  };

  const verifyFindings = useCallback(
    async (findingIds: number[], busyKey: string) => {
      if (!wb?.encounter.id || findingIds.length === 0) return;
      const uniq = Array.from(new Set(findingIds));
      if (uniq.length > 20) {
        setErr("单次批量校验最多选择 20 条疑点");
        return;
      }
      setBusy(busyKey);
      setErr("");
      setToast("");
      setVerifyFeedback(null);
      const reScene = wb.encounter.status === "in_stay" ? "in_stay" : "pre_discharge";
      try {
        const expectedStatuses: Record<string, string> = {};
        const targetIdSet = new Set(uniq);
        for (const f of wb.findings || []) {
          const fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
          const st = f.appeal?.status || (f.is_written_off ? "written_off" : "none");
          for (const id of fids) {
            if (targetIdSet.has(id)) {
              expectedStatuses[String(id)] = st;
            }
          }
        }
        const res = await apiFetch<VerifyFindingsResponse>(
          `/api/v1/audit/encounters/${wb.encounter.id}/verify-findings`,
          {
            method: "POST",
            body: JSON.stringify({
              finding_ids: uniq,
              expected_statuses: Object.keys(expectedStatuses).length > 0 ? expectedStatuses : null,
              scene: reScene,
            }),
          }
        );
        const extraBadges: string[] = [];
        if (res.insur_2302_cancelled > 0) {
          extraBadges.push(`已撤销医保上传 ${res.insur_2302_cancelled} 项`);
        }
        if (reScene === "pre_discharge" && res.can_discharge !== null) {
          extraBadges.push(`放行门禁：${res.can_discharge ? "准予放行" : "仍阻断"}`);
        }
        const syncBadge = formatHisSyncBadge(res.his_live, res.his_sync_summary);
        const allFailed = Array.isArray(res.failed_details) ? res.failed_details : [];
        if (allFailed.length > 0 && (res.outcome === "still_violating" || res.outcome === "partial")) {
          const title =
            res.outcome === "partial"
              ? `核验完成：已销账/通过 ${res.written_off_count} 条，仍有 ${res.still_violating_count} 条规则未满足`
              : `核验未通过：仍有 ${res.still_violating_count} 条规则未满足`;
          setVerifyFeedback({
            tone: res.outcome === "still_violating" ? "error" : "warn",
            title,
            syncBadge,
            extraBadges,
            failedDetails: allFailed,
          });
          setErr("");
          setToast("");
        } else {
          const suffixParts = [...extraBadges, syncBadge];
          const suffix = suffixParts.length > 0 ? ` · ${suffixParts.join(" · ")}` : "";
          const displayMsg = humanizeVerifyMessage(res.message);
          if (res.outcome === "still_violating") {
            setErr(`${displayMsg}${suffix}`);
          } else {
            setToast(`${displayMsg}${suffix}`);
          }
        }
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) {
          setErr(e.message || "事中审核明细[审核状态已经改变，请刷新后操作]");
          await loadWorkbench(wb.encounter.id);
          await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        } else {
          setErr(e instanceof Error ? e.message : "明细校验失败");
        }
      } finally {
        setBusy("");
      }
    },
    [wb, loadWorkbench, loadQueue, centerTab, loadEvents]
  );

  const verifySingleFinding = useCallback(
    (f: WorkbenchFinding) => {
      const fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
      void verifyFindings(fids, `verify:${keyOf(f)}`);
    },
    [verifyFindings]
  );

  const verifyBatchFindings = useCallback(() => {
    void verifyFindings(selectedFindingIds, "verify_batch");
  }, [verifyFindings, selectedFindingIds]);

  const reverifyPreOrderFindings = useCallback(
    async (
      findingIds: number[] | null,
      busyKey: string,
      opts?: { includeReverifyPassed?: boolean; clearSelection?: boolean }
    ) => {
      if (!wb?.encounter.id) return;
      if (findingIds !== null && findingIds.length === 0) return;
      setBusy(busyKey);
      setErr("");
      setToast("");
      setVerifyFeedback(null);
      try {
        const res = await apiFetch<PreOrderReverifyResponse>(
          `/api/v1/audit/encounters/${wb.encounter.id}/pre-order/reverify`,
          {
            method: "POST",
            body: JSON.stringify({
              finding_ids: findingIds ? Array.from(new Set(findingIds)) : null,
              include_reverify_passed: Boolean(opts?.includeReverifyPassed),
            }),
          }
        );
        const fs = res.his_fetch_summary || {};
        const fetchHint = res.his_live
          ? `HIS实时抓取：诊断${fs.diag_count ?? 0}条 / 病历${fs.emr_doc_count ?? 0}份 / 费用${fs.charge_count ?? 0}笔`
          : "HIS未连接，已使用本地数据校验";
        const allFailed = Array.isArray(res.failed_details) ? res.failed_details : [];
        if (allFailed.length > 0 && (res.outcome === "still_violating" || res.outcome === "partial")) {
          const title =
            res.outcome === "partial"
              ? `HIS 重验完成：已通过 ${res.passed_count} 条，仍有 ${res.still_violating_count} 条规则未满足`
              : `HIS 重验未通过：仍有 ${res.still_violating_count} 条规则未满足`;
          setVerifyFeedback({
            tone: res.outcome === "still_violating" ? "error" : "warn",
            title,
            syncBadge: fetchHint,
            extraBadges: [],
            failedDetails: allFailed,
          });
          setErr("");
          setToast("");
        } else {
          const msg = `${humanizeVerifyMessage(res.message)} · ${fetchHint}`;
          if (res.outcome === "still_violating") {
            setErr(msg);
          } else {
            setToast(msg);
          }
        }
        if (opts?.clearSelection) {
          setCheckedKeys([]);
        }
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        setPreOrderDetailRefreshKey((k) => k + 1);
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "事前拦截 HIS 重验失败");
      } finally {
        setBusy("");
      }
    },
    [wb, loadWorkbench, loadQueue, centerTab, loadEvents]
  );

  const manualPassPreOrderFindings = useCallback(
    async (
      findingIds: number[],
      opts?: {
        reason?: string;
        markSelfPay?: boolean;
      }
    ) => {
      if (!wb?.encounter.id || findingIds.length === 0) return;
      setBusy("po_manual_pass");
      setErr("");
      try {
        const res = await apiFetch<PreOrderManualPassResponse>(
          `/api/v1/audit/encounters/${wb.encounter.id}/pre-order/manual-pass`,
          {
            method: "POST",
            body: JSON.stringify({
              finding_ids: Array.from(new Set(findingIds)),
              reason: opts?.reason?.trim() || null,
              mark_self_pay: Boolean(opts?.markSelfPay),
            }),
          }
        );
        setToast(res.message);
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        setPreOrderDetailRefreshKey((k) => k + 1);
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "登记通过失败");
      } finally {
        setBusy("");
      }
    },
    [wb, loadWorkbench, loadQueue, centerTab, loadEvents]
  );

  const revokePreOrderManualPass = useCallback(
    async (findingIds: number[], busyKey: string) => {
      if (!wb?.encounter.id || findingIds.length === 0) return;
      setBusy(busyKey);
      setErr("");
      try {
        const res = await apiFetch<{ message: string }>(
          `/api/v1/audit/encounters/${wb.encounter.id}/pre-order/revoke-pass`,
          {
            method: "POST",
            body: JSON.stringify({
              finding_ids: Array.from(new Set(findingIds)),
              reason: "工作台撤消事前拦截登记通过",
            }),
          }
        );
        setToast(res.message);
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        setPreOrderDetailRefreshKey((k) => k + 1);
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "撤消登记通过失败");
      } finally {
        setBusy("");
      }
    },
    [wb, loadWorkbench, loadQueue, centerTab, loadEvents]
  );

  const openPreOrderManualPassModal = useCallback((findingIds: number[], label: string) => {
    if (findingIds.length === 0) return;
    setWfReason("");
    setWfAiDraftMeta(null);
    setWfMarkSelfPay(false);
    setWfModal({
      mode: "pre_order_manual_pass",
      findingIds: Array.from(new Set(findingIds)),
      label,
      primaryFindingId: findingIds[0],
    });
  }, []);

  const preOrderReverifySingle = useCallback(
    (f: WorkbenchFinding) => {
      let fids: number[];
      if (f.open_finding_ids && f.open_finding_ids.length > 0) {
        fids = f.open_finding_ids;
      } else if (f.sub_findings && f.sub_findings.length > 0) {
        const eligible = f.sub_findings
          .filter(
            (sf) =>
              !sf.is_written_off ||
              !sf.handle_method ||
              !PROTECTED_PRE_ORDER_HANDLE_METHODS.has(sf.handle_method)
          )
          .map((sf) => sf.id);
        fids =
          eligible.length > 0
            ? eligible
            : f.finding_ids && f.finding_ids.length > 0
              ? f.finding_ids
              : [f.id];
      } else {
        fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
      }
      void reverifyPreOrderFindings(fids, `po_reverify:${keyOf(f)}`);
    },
    [reverifyPreOrderFindings]
  );

  const preOrderReverifyBatch = useCallback(() => {
    if (selectedPreOrderReverifyIds.length === 0) {
      setToast("所选记录均已通过弹窗转自费/人工登记闭环，无需重复 HIS 重验");
      return;
    }
    void reverifyPreOrderFindings(selectedPreOrderReverifyIds, "po_reverify_batch", {
      clearSelection: true,
    });
  }, [reverifyPreOrderFindings, selectedPreOrderReverifyIds]);

  const preOrderReverifyAll = useCallback(
    (includeReverifyPassed = false) => {
      void reverifyPreOrderFindings(
        null,
        includeReverifyPassed ? "po_reverify_all_passed" : "po_reverify_all",
        { includeReverifyPassed, clearSelection: true }
      );
    },
    [reverifyPreOrderFindings]
  );

  const preOrderManualPassSingle = useCallback(
    (f: WorkbenchFinding) => {
      const fids =
        f.open_finding_ids && f.open_finding_ids.length > 0
          ? f.open_finding_ids
          : f.finding_ids && f.finding_ids.length > 0
            ? f.finding_ids
            : [f.id];
      openPreOrderManualPassModal(fids, f.item_name || f.item_code || "事前拦截记录");
    },
    [openPreOrderManualPassModal]
  );

  const preOrderManualPassBatch = useCallback(() => {
    openPreOrderManualPassModal(selectedFindingIds, `已选 ${selectedFindingIds.length} 条事前拦截记录`);
  }, [openPreOrderManualPassModal, selectedFindingIds]);

  const revertSelfPayItemsToInsur = useCallback(
    async (items: Array<{ item_code: string; item_name?: string }>) => {
      if (!wb?.encounter.id || items.length === 0) return;
      const codes = Array.from(new Set(items.map((it) => it.item_code.trim()).filter(Boolean)));
      if (codes.length === 0) return;
      setBusy("self_pay_revert_insur");
      setErr("");
      try {
        const res = await apiFetch<SelfPayRevertToInsurResponse>(
          `/api/v1/audit/encounters/${wb.encounter.id}/self-pay/revert-to-insur`,
          {
            method: "POST",
            body: JSON.stringify({
              item_codes: codes,
              reason: "工作台自费项目重新转回医保",
            }),
          }
        );
        setToast(res.message);
        await loadWorkbench(wb.encounter.id);
        await loadQueue(wb.encounter.id, { refreshWorkbench: false });
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "自费项目重新转医保失败");
      } finally {
        setBusy("");
      }
    },
    [wb, loadWorkbench, loadQueue, centerTab, loadEvents]
  );

  const preOrderRevokeSingle = useCallback(
    (f: WorkbenchFinding) => {
      const fids = f.finding_ids && f.finding_ids.length > 0 ? f.finding_ids : [f.id];
      void revokePreOrderManualPass(fids, `po_revoke:${keyOf(f)}`);
    },
    [revokePreOrderManualPass]
  );

  const confirmWorkflowModal = useCallback(() => {
    if (!wfModal) return;
    const trimmed = wfReason.trim();
    const { mode, findingIds } = wfModal;
    if ((mode === "appeal" || mode === "reject" || mode === "apply_insur" || mode === "inp_repeat") && !trimmed) return;

    if (mode === "pre_discharge") {
      void executePatientWorkflow("pre_discharge", {
        reason: trimmed,
        dischargeAt: wfDischargeAt,
        runPriceCheck: wfRunPriceCheck,
      }).then((ok) => {
        if (ok) {
          setWfModal(null);
          setWfGateBlocked(null);
        }
      });
      return;
    }
    if (mode === "undo_pre_discharge") {
      void executePatientWorkflow("undo_pre_discharge", {
        reason: trimmed,
      }).then((ok) => {
        if (ok) {
          setWfModal(null);
          setWfGateBlocked(null);
        }
      });
      return;
    }
    setWfModal(null);
    setWfAiDraftMeta(null);
    if (mode === "inp_repeat") {
      void executePatientWorkflow("inp_repeat", { reason: trimmed });
      return;
    }
    if (mode === "appeal") {
      const filesToUpload = [...wfAttachments];
      setWfAttachments([]);
      void runFindingsActionDirect(findingIds, "appeal", {
        doctorReason: trimmed,
        attachments: filesToUpload,
        primaryFindingId: wfModal.primaryFindingId,
      });
      return;
    }
    if (mode === "dept_approve") {
      void runFindingsActionDirect(findingIds, "dept_approve", {
        auditorComment: trimmed || "科主任初审同意，呈报医保办复核",
      });
      return;
    }
    if (mode === "reject") {
      void runFindingsActionDirect(findingIds, "reject", { auditorComment: trimmed });
      return;
    }
    if (mode === "apply_insur") {
      const filesToUpload = [...wfAttachments];
      setWfAttachments([]);
      void runFindingsActionDirect(findingIds, "apply_insur", {
        doctorReason: trimmed,
        attachments: filesToUpload,
        primaryFindingId: wfModal.primaryFindingId,
      });
      return;
    }
    if (mode === "self_pay") {
      void runFindingsActionDirect(findingIds, "self_pay", {
        doctorReason: trimmed || undefined,
        noticeSigned: wfNoticeSigned,
      });
      return;
    }
    if (mode === "pre_order_manual_pass") {
      void manualPassPreOrderFindings(findingIds, {
        reason: trimmed || undefined,
        markSelfPay: wfMarkSelfPay,
      });
      return;
    }
    void runFindingsActionDirect(findingIds, "approve", {
      auditorComment: role === "auditor" ? trimmed || "病历指征充分，准予通过" : undefined,
      doctorReason: role === "doctor" ? trimmed || "符合临床指征" : undefined,
      customQuota: wfModalQuota,
      customQuotaQty: wfModalQuotaQty,
      validUntil: wfModalValidUntil ? `${wfModalValidUntil}T23:59:59+08:00` : undefined,
    });
  }, [wfModal, wfReason, wfModalQuota, wfModalQuotaQty, wfModalValidUntil, wfNoticeSigned, wfMarkSelfPay, wfAttachments, wfDischargeAt, wfRunPriceCheck, executePatientWorkflow, runFindingsActionDirect, manualPassPreOrderFindings, role]);

  const syncCurrentEncounter = useCallback(async () => {
    if (!wb?.encounter.visit_no) return;
    setBusy("sync_current");
    setErr("");
    const syncScene = wb.encounter.status === "in_stay" ? "in_stay" : "pre_discharge";
    try {
      const res = await apiFetch<{ encounter_id: number; visit_no: string; charges_pulled: number }>(
        "/api/v1/audit/encounters/pull-and-audit",
        {
          method: "POST",
          body: JSON.stringify({
            visit_no: wb.encounter.visit_no,
            visit_type: wb.encounter.visit_type || "20",
            scene: syncScene,
          }),
        }
      );
      setToast(`已同步 ${res.visit_no} 最新 HIS 费用（新增 ${res.charges_pulled} 笔）并完成校验`);
      await loadWorkbench(res.encounter_id);
      await loadQueue(res.encounter_id, { refreshWorkbench: false });
      if (centerTab === "logs" || centerTab === "sync") void loadEvents(res.encounter_id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "同步当前患者 HIS 费用失败");
    } finally {
      setBusy("");
    }
  }, [wb, loadWorkbench, loadQueue, centerTab, loadEvents]);

  const submitSpecialApproval = async () => {
    if (!wb?.encounter.id || !spReason.trim()) return;
    setBusy("special");
    try {
      const asAuditor = role === "auditor" && isHostAuditor;
      const ep = asAuditor ? "/api/v1/special-approvals" : "/api/v1/special-approvals/apply";
      await apiFetch(ep, {
        method: "POST",
        body: JSON.stringify({
          encounter_id: wb.encounter.id,
          approval_type: spType,
          item_or_diag_code: spCode.trim() || null,
          scope_items: spType === "fixed_appr" ? spScopeItems : [],
          reason_text: spReason.trim(),
          valid_until: spValidUntil ? `${spValidUntil}T23:59:59Z` : null,
        }),
      });
      setShowSpecialModal(false);
      setSpReason("");
      setSpCode("");
      setSpScopeItems([]);
      setSpValidUntil("");
      let msg = asAuditor ? "已核准登记特批备案记录" : "已提交特批申请，待医保办审批";
      if (asAuditor && wb.charges && wb.charges.length > 0) {
        const reScene = wb.encounter.status === "in_stay" ? "in_stay" : "pre_discharge";
        const re = await apiFetch<{ can_discharge: boolean | null; decision: string }>(
          `/api/v1/audit/encounters/${wb.encounter.id}/recheck?scene=${reScene}`,
          { method: "POST" }
        );
        msg += reScene === "pre_discharge"
          ? ` · 已重算预出院门禁（放行=${re.can_discharge ? "是" : "否"}，结论=${re.decision}）`
          : ` · 已刷新在院校验（结论=${re.decision}）`;
      }
      setToast(msg);
      await loadWorkbench(wb.encounter.id);
      await loadQueue(wb.encounter.id, { refreshWorkbench: false });
      if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "登记特批失败");
    } finally {
      setBusy("");
    }
  };

  const revokeSpecial = async (approvalId: number) => {
    if (!wb?.encounter.id) return;
    try {
      await apiFetch(`/api/v1/special-approvals/${approvalId}/revoke`, {
        method: "POST",
        body: JSON.stringify({ reason: "工作台人工撤消" }),
      });
      let msg = "已撤消特批备案并记入审计日志";
      if (wb.charges && wb.charges.length > 0) {
        const reScene = wb.encounter.status === "in_stay" ? "in_stay" : "pre_discharge";
        const re = await apiFetch<{ can_discharge: boolean | null; decision: string }>(
          `/api/v1/audit/encounters/${wb.encounter.id}/recheck?scene=${reScene}`,
          { method: "POST" }
        );
        msg += reScene === "pre_discharge"
          ? ` · 已重算预出院门禁（放行=${re.can_discharge ? "是" : "否"}，结论=${re.decision}）`
          : ` · 已刷新在院校验（结论=${re.decision}）`;
      }
      setToast(msg);
      await loadWorkbench(wb.encounter.id);
      await loadQueue(wb.encounter.id, { refreshWorkbench: false });
      if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "撤消特批失败");
    }
  };

  const submitPullAndAudit = async () => {
    if (!pullVisitNo.trim()) return;
    setBusy("pull");
    setErr("");
    try {
      const res = await apiFetch<{ encounter_id: number; visit_no: string; charges_pulled: number }>(
        "/api/v1/audit/encounters/pull-and-audit",
        {
          method: "POST",
          body: JSON.stringify({
            visit_no: pullVisitNo.trim(),
            visit_type: pullVisitType,
            scene: pullScene,
          }),
        }
      );
      setShowPullModal(false);
      setPullVisitNo("");
      setToast(`已从 HIS 拉取 ${res.visit_no}（${res.charges_pulled} 笔费用）并完成校验`);
      setScope("active");
      setFilterTab("all");
      setSelectedEncId(res.encounter_id);
      await loadWorkbench(res.encounter_id, { page: 1 });
      await loadQueue(res.encounter_id, { refreshWorkbench: false });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "从 HIS 拉取病例失败");
    } finally {
      setBusy("");
    }
  };

  const confirmSelfPayNotices = useCallback(
    async (items: SelfPayComparisonRow[]) => {
      if (!wb?.encounter.id || items.length === 0) return;
      setBusy("self_pay_confirm");
      setErr("");
      try {
        const res = await apiFetch<{ confirmed: number }>(
          `/api/v1/audit/encounters/${wb.encounter.id}/self-pay-notices/confirm`,
          {
            method: "POST",
            body: JSON.stringify({
              items: items.map((it) => ({
                item_code: it.item_code,
                item_name: it.item_name,
                unit_price: it.unit_price,
                qty: it.qty,
              })),
            }),
          }
        );
        setToast(`已确认 ${res.confirmed} 项自费项目告知书签署`);
        await loadWorkbench(wb.encounter.id);
        if (centerTab === "logs" || centerTab === "sync") void loadEvents(wb.encounter.id);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "确认自费告知书失败");
      } finally {
        setBusy("");
      }
    },
    [wb, loadWorkbench, centerTab, loadEvents]
  );

  const exportCsv = () => {
    if (!wb) return;
    const header = ["项目编码", "项目名称", "规则编码", "规则名称", "严重级别", "违规金额", "已核销", "处理方式", "处理时间", "处理人", "申诉状态", "申诉理由", "审核批注"];
    const lines = [header.join(",")];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    for (const f of findings) {
      lines.push(
        [
          f.item_code,
          f.item_name,
          f.rule_code,
          f.rule_name,
          f.severity,
          f.violation_amount,
          f.is_written_off ? "是" : "否",
          f.handle_method_label || (f.is_written_off ? "已核销" : "待处理"),
          f.handled_at || "",
          f.handled_by || "",
          f.appeal?.status || "",
          f.appeal?.doctor_reason || "",
          f.appeal?.auditor_comment || "",
        ]
          .map(esc)
          .join(",")
      );
    }
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit_${wb.encounter.visit_no}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(`已导出 ${wb.encounter.visit_no} 审核明细 CSV`);
  };

  return (
    <div className={`va-audit-grid ${queueCollapsed ? "queue-collapsed" : ""} drawer-closed`}>
      <PatientQueuePanel
        role={role}
        collapsed={queueCollapsed}
        onToggleCollapse={() => setQueueCollapsed((c) => !c)}
        scope={scope}
        onScopeChange={(s) => {
          setEncPage(1);
          setDeptCode("");
          setScope(s);
        }}
        filterTab={filterTab}
        onFilterTabChange={(t) => {
          setEncPage(1);
          setFilterTab(t);
        }}
        deptCode={deptCode}
        onDeptCodeChange={(d) => {
          setEncPage(1);
          setDeptCode(d);
        }}
        depts={depts}
        searchKw={searchKw}
        onSearchKwChange={setSearchKw}
        onSearchSubmit={() => {
          setEncPage(1);
          void loadQueue();
        }}
        hideZeroFee={hideZeroFee}
        onHideZeroFeeChange={(v) => {
          setEncPage(1);
          setHideZeroFee(v);
        }}
        counts={counts}
        total={queueTotal}
        encounters={encounters}
        encPage={encPage}
        encPageSize={encPageSize}
        onPageChange={setEncPage}
        selectedEncId={selectedEncId}
        onSelectEnc={(id) => {
          const picked = encounters.find((x) => x.encounter_id === id);
          // Only auto-locate pre_order view when there are genuinely unprocessed pre-order items
          const preCnt =
            picked?.pre_order_open_count ??
            picked?.approval_badges?.pre_order_open ??
            0;
          const autoPreOrder = Boolean(picked && picked.finding_count === 0 && preCnt > 0);
          const nextScene: WorkbenchSceneMode = autoPreOrder ? "pre_order" : "workbench";
          const nextWo: "all" | "open" | "done" = autoPreOrder ? "all" : "open";
          setSelectedEncId(id);
          setSceneMode(nextScene);
          setWoFilter(nextWo);
          setCenterTab("summary");
          setFindingPage(1);
          setDrawerOpen(false);
          setVerifyFeedback(null);
          if (autoPreOrder) {
            setToast(`该患者在院/出院无未核销疑点，已自动定位至 事前开单拦截（${preCnt} 条）`);
          }
          void loadWorkbench(id, { page: 1, sceneMode: nextScene, wo: nextWo });
          if (centerTab === "logs" || centerTab === "sync") void loadEvents(id);
        }}
        onSelectEncPreOrder={(id) => {
          setSelectedEncId(id);
          setSceneMode("pre_order");
          setWoFilter("all");
          setCenterTab("summary");
          setFindingPage(1);
          setDrawerOpen(false);
          void loadWorkbench(id, { page: 1, sceneMode: "pre_order", wo: "all" });
        }}
        onOpenPullModal={() => setShowPullModal(true)}
        loading={queueLoading}
      />

      <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 0, height: "100%", minHeight: 0, overflow: "hidden" }}>
        <FindingListPanel
        wb={wb}
        wbLoading={wbLoading}
        wbLoadedScene={wbLoadedScene}
        clinicalVitals={wb?.clinical_vitals}
        role={role}
        canSwitchRole={isHostAuditor}
        canDeptReview={canDeptReview}
        onRoleChange={(r) => {
          if (r === "auditor" && !isHostAuditor) return;
          roleManualRef.current = true;
          setRole(r);
        }}
        centerTab={centerTab}
        onCenterTabChange={(tab) => {
          setCenterTab(tab);
          if (
            selectedEncId &&
            (tab === "selfbill" || tab === "special_approvals" || tab === "drg_applies" || tab === "summary")
          ) {
            void loadWorkbench(selectedEncId);
          }
        }}
        sceneMode={sceneMode}
        onSceneModeChange={(m) => {
          const nextWo: "all" | "open" | "done" = m === "pre_order" ? "all" : "open";
          setCenterTab("summary");
          setSceneMode(m);
          setWoFilter(nextWo);
          setFindingPage(1);
          setCheckedKeys([]);
          if (selectedEncId) void loadWorkbench(selectedEncId, { page: 1, sceneMode: m, wo: nextWo });
        }}
        grouped={grouped}
        onGroupedChange={(g) => {
          setGrouped(g);
          setFindingPage(1);
          if (selectedEncId) void loadWorkbench(selectedEncId, { grouped: g, page: 1 });
        }}
        sevFilter={sevFilter}
        onSevFilterChange={(v) => {
          setSevFilter(v);
          setFindingPage(1);
          if (selectedEncId) void loadWorkbench(selectedEncId, { sev: v, page: 1 });
        }}
        woFilter={woFilter}
        onWoFilterChange={(v) => {
          setWoFilter(v);
          setFindingPage(1);
          if (selectedEncId) void loadWorkbench(selectedEncId, { wo: v, page: 1 });
        }}
        findingKw={findingKw}
        onFindingKwChange={setFindingKw}
        showSelfPayInSummary={showSelfPayInSummary}
        onToggleShowSelfPayInSummary={() => {
          const next = !showSelfPayInSummary;
          setShowSelfPayInSummary(next);
          setFindingPage(1);
          if (selectedEncId) void loadWorkbench(selectedEncId, { page: 1, showSelfPay: next });
        }}
        onFindingSearchSubmit={() => {
          setFindingPage(1);
          if (selectedEncId) void loadWorkbench(selectedEncId, { page: 1, kw: findingKw });
        }}
        findingPage={findingPage}
        findingPageSize={findingPageSize}
        onFindingPageChange={(p) => {
          setFindingPage(p);
          if (selectedEncId) void loadWorkbench(selectedEncId, { page: p });
        }}
        checkedKeys={checkedKeys}
        onToggleCheck={(k) =>
          setCheckedKeys((prev) => (prev.includes(k) ? prev.filter((x) => x !== k) : [...prev, k]))
        }
        onToggleCheckAll={() => {
          const allSelected = findings.length > 0 && findings.every((f) => checkedKeys.includes(keyOf(f)));
          setCheckedKeys(allSelected ? [] : findings.map(keyOf));
        }}
        onSelectSameKind={selectSameKind}
        onClearSelection={() => setCheckedKeys([])}
        selectedFindingIdsCount={selectedFindingIds.length}
        selectedPreOrderReverifyCount={selectedPreOrderReverifyIds.length}
        selectedViolSum={selectedViolSum}
        quotaAmountInput={quotaAmountInput}
        onQuotaAmountChange={setQuotaAmountInput}
        onRunBatch={runBatch}
        onSingleAction={runSingle}
        onPatientAction={handlePatientAction}
        onRecheck={() => void recheckEncounter()}
        onVerifyFinding={verifySingleFinding}
        onVerifyBatch={verifyBatchFindings}
        onPreOrderReverifyFinding={preOrderReverifySingle}
        onPreOrderReverifyBatch={preOrderReverifyBatch}
        onPreOrderReverifyAll={preOrderReverifyAll}
        onPreOrderManualPassFinding={preOrderManualPassSingle}
        onPreOrderManualPassBatch={preOrderManualPassBatch}
        onPreOrderRevokePassFinding={preOrderRevokeSingle}
        onOpenPreOrderRunDetail={(runId, findingId) => setPreOrderDetailTarget({ runId, findingId })}
        onRevertSelfPayToInsur={(items) => void revertSelfPayItemsToInsur(items)}
        onSyncCurrent={() => void syncCurrentEncounter()}
        onOpenSpecialModal={() => setShowSpecialModal(true)}
        onOpenApprovalCategory={(category) => {
          if (category === "fixed_appr" || category === "repeat_hospitalization" || category === "special_item_quota") {
            setCenterTab("special_approvals");
          } else if (category === "drg_apply") {
            setCenterTab("drg_applies");
          } else if (category === "self_pay_notice") {
            setCenterTab("selfbill");
          } else if (category === "pre_order_force") {
            setCenterTab("summary");
            setSceneMode("pre_order");
            setWoFilter("open");
            setFindingPage(1);
            if (selectedEncId) void loadWorkbench(selectedEncId, { page: 1, sceneMode: "pre_order", wo: "open" });
          } else {
            onOpenApprovalCategory?.(category);
          }
        }}
        drawerOpen={drawerOpen}
        onToggleDrawer={() => setDrawerOpen((v) => !v)}
        onReloadWorkbench={(msg) => {
          if (msg) setToast(msg);
          if (selectedEncId) {
            void loadWorkbench(selectedEncId);
            void loadQueue(selectedEncId, { refreshWorkbench: false });
          }
        }}
        onOpenDrawer={(f, tab) => {
          setDrawerFinding(f);
          setDrawerTab(tab);
          setDrawerOpen(true);
          setDrawerFocusPulse((n) => n + 1);
        }}
        onConfirmSelfPayNotices={(items) => void confirmSelfPayNotices(items)}
        onExportCsv={exportCsv}
        onPrint={() => window.print()}
        events={events}
        eventsLoading={eventsLoading}
        activeDrawerFindingId={drawerOpen && drawerFinding ? drawerFinding.latest_finding_id || drawerFinding.id : null}
        busy={busy}
        verifyFeedback={verifyFeedback}
        onInspectFailedDetail={(detail: VerifyFailureDetail) => {
          const list = wb?.findings || [];
          const hit =
            list.find(
              (x) =>
                x.id === detail.finding_id ||
                x.latest_finding_id === detail.finding_id ||
                (x.finding_ids || []).includes(detail.finding_id)
            ) ||
            list.find(
              (x) =>
                Boolean(detail.item_code) &&
                x.item_code === detail.item_code &&
                (detail.rule_id != null ? x.rule_id === detail.rule_id : true)
            ) ||
            null;
          if (hit) {
            setDrawerFinding(hit);
          }
          setDrawerTab("rule");
          setDrawerOpen(true);
          setDrawerFocusPulse((n) => n + 1);
        }}
        onClearBanner={() => {
          setErr("");
          setToast("");
          setVerifyFeedback(null);
        }}
      />
      </div>

      {drawerOpen && (
      <EvidenceDrawer
        open
        docked={false}
        focusPulseKey={drawerFocusPulse}
        tab={drawerTab}
        onTabChange={setDrawerTab}
        wb={wb}
        finding={drawerFinding}
        role={role}
        canDeptReview={canDeptReview}
        busy={busy}
        attachments={drawerAttachments}
        attachmentsLoading={drawerAttachmentsLoading}
        onUploadAttachment={(fid, file, cat) => void uploadFindingAttachment(fid, file, cat)}
        onDownloadAttachment={(att) => void downloadFindingAttachment(att)}
        onDeleteAttachment={(attId, fid) => void deleteFindingAttachment(attId, fid)}
        onOpenWiki={onOpenWiki}
        onOpenRule={onOpenRule}
        onOpenSpecialModal={() => setShowSpecialModal(true)}
        onOpenModuleHub={onOpenModuleHub}
        onTriggerAiAppeal={(finding) => {
          setDrawerFinding(finding);
          runSingle(finding, "appeal");
        }}
        onVerifyFinding={verifySingleFinding}
        onPreOrderReverify={preOrderReverifySingle}
        onPreOrderManualPass={preOrderManualPassSingle}
        onPreOrderRevokePass={preOrderRevokeSingle}
        onOpenPreOrderRunDetail={(runId, findingId) => setPreOrderDetailTarget({ runId, findingId })}
        onClose={() => setDrawerOpen(false)}
        onAction={runSingle}
        onRevokeSpecial={(id) => void revokeSpecial(id)}
      />
      )}

      <SpecialApprovalModal
        open={showSpecialModal}
        spType={spType}
        onSpTypeChange={setSpType}
        spCode={spCode}
        onSpCodeChange={setSpCode}
        spScopeItems={spScopeItems}
        onSpScopeItemsChange={setSpScopeItems}
        spValidUntil={spValidUntil}
        onSpValidUntilChange={setSpValidUntil}
        spReason={spReason}
        onSpReasonChange={setSpReason}
        isAuditor={role === "auditor" && isHostAuditor}
        onClose={() => setShowSpecialModal(false)}
        onSubmit={() => void submitSpecialApproval()}
        busy={busy === "special"}
      />

      <PullHisAuditModal
        open={showPullModal}
        visitNo={pullVisitNo}
        onVisitNoChange={setPullVisitNo}
        visitType={pullVisitType}
        onVisitTypeChange={setPullVisitType}
        scene={pullScene}
        onSceneChange={setPullScene}
        onClose={() => setShowPullModal(false)}
        onSubmit={() => void submitPullAndAudit()}
        busy={busy === "pull"}
      />

      <WorkflowActionModal
        open={Boolean(wfModal)}
        mode={wfModal?.mode || "reject"}
        targetLabel={wfModal?.label || ""}
        encounterInfo={wb?.encounter ?? null}
        itemCount={wfModal?.findingIds.length || 0}
        reason={wfReason}
        onReasonChange={setWfReason}
        dischargeAt={wfDischargeAt}
        onDischargeAtChange={setWfDischargeAt}
        runPriceCheck={wfRunPriceCheck}
        onRunPriceCheckChange={setWfRunPriceCheck}
        quotaAmount={wfModalQuota}
        onQuotaAmountChange={setWfModalQuota}
        quotaQty={wfModalQuotaQty}
        onQuotaQtyChange={setWfModalQuotaQty}
        validUntil={wfModalValidUntil}
        onValidUntilChange={setWfModalValidUntil}
        noticeSigned={wfNoticeSigned}
        onNoticeSignedChange={setWfNoticeSigned}
        markSelfPay={wfMarkSelfPay}
        onMarkSelfPayChange={setWfMarkSelfPay}
        attachments={wfAttachments}
        onAttachmentsChange={setWfAttachments}
        canGenerateAiDraft={Boolean(wfModal?.primaryFindingId)}
        onGenerateAiDraft={() => void handleGenerateAiDraft()}
        aiDraftLoading={wfAiDraftLoading}
        aiDraftMeta={wfAiDraftMeta}
        gateBlocked={wfGateBlocked}
        onForceOverride={(overrideReason) => {
          const trimmed = (overrideReason ?? wfReason).trim();
          if (!trimmed) return;
          void executePatientWorkflow("pre_discharge", {
            reason: trimmed,
            dischargeAt: wfDischargeAt,
            runPriceCheck: wfRunPriceCheck,
            forceOverride: true,
          }).then((ok) => {
            if (ok) {
              setWfModal(null);
              setWfGateBlocked(null);
            }
          });
        }}
        onJumpSelfBill={() => {
          setWfModal(null);
          setWfGateBlocked(null);
          setCenterTab("selfbill");
        }}
        onJumpPreOrder={() => {
          setWfModal(null);
          setWfGateBlocked(null);
          setCenterTab("summary");
          setSceneMode("pre_order");
          setWoFilter("open");
          setFindingPage(1);
          if (selectedEncId) {
            void loadWorkbench(selectedEncId, { page: 1, sceneMode: "pre_order", wo: "open" });
          }
        }}
        onClose={() => {
          setWfModal(null);
          setWfGateBlocked(null);
          setWfAiDraftMeta(null);
        }}
        onConfirm={confirmWorkflowModal}
        busy={Boolean(busy)}
      />

      <PreOrderRunDetailDrawer
        open={Boolean(preOrderDetailTarget)}
        runId={preOrderDetailTarget?.runId ?? null}
        initialFindingId={preOrderDetailTarget?.findingId ?? null}
        refreshKey={preOrderDetailRefreshKey}
        isAuditor={role === "auditor" && isHostAuditor}
        busyKey={busy}
        onClose={() => setPreOrderDetailTarget(null)}
        onReverify={(opts) => {
          void reverifyPreOrderFindings(opts.findingIds ?? null, opts.key);
        }}
        onManualPass={(opts) => {
          if (opts.findingIds && opts.findingIds.length > 0) {
            openPreOrderManualPassModal(opts.findingIds, opts.label);
          } else {
            const ids = (wb?.findings || [])
              .filter((x) => x.scene === "pre_order" && !x.is_written_off && x.audit_run_id === opts.auditRunId)
              .flatMap((x) => (x.finding_ids && x.finding_ids.length > 0 ? x.finding_ids : [x.id]));
            if (ids.length > 0) {
              openPreOrderManualPassModal(ids, opts.label);
            }
          }
        }}
        onRevokePass={(_encId, fid, key) => {
          void revokePreOrderManualPass([fid], key);
        }}
        onOpenWiki={onOpenWiki}
      />

      {(err || workflowNotice || toast) &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role={err ? "alert" : "status"}
            aria-live={err ? "assertive" : "polite"}
            style={{
              position: "fixed",
              top: "calc(var(--va-bar-h, 56px) + 12px)",
              left: "50%",
              transform: "translateX(-50%)",
              zIndex: 2000,
              background: err ? "#FEF2F2" : "#ECFDF5",
              border: `1px solid ${err ? "#FCA5A5" : "#6EE7B7"}`,
              color: err ? "#991B1B" : "#065F46",
              borderRadius: 10,
              padding: "10px 14px",
              boxShadow: "0 12px 30px rgba(15, 23, 42, 0.16)",
              display: "flex",
              alignItems: "center",
              gap: 10,
              maxWidth: "min(560px, 92vw)",
            }}
          >
            {err ? (
              <AlertTriangle size={18} color="#DC2626" style={{ flexShrink: 0 }} />
            ) : (
              <CheckCircle2 size={18} color="#059669" style={{ flexShrink: 0 }} />
            )}
            <div style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
              {err ? (
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "#991B1B", lineHeight: 1.4 }}>{err}</span>
              ) : workflowNotice ? (
                <>
                  <strong style={{ fontSize: 13.5, color: "#065F46" }}>{workflowNotice.title}</strong>
                  <span style={{ fontSize: 12, color: "#047857", lineHeight: 1.4 }}>{workflowNotice.detail}</span>
                </>
              ) : (
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "#065F46", lineHeight: 1.4 }}>{toast}</span>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                if (err) setErr("");
                else if (workflowNotice) setWorkflowNotice(null);
                else setToast("");
              }}
              aria-label="关闭提示"
              style={{
                border: 0,
                background: "transparent",
                color: err ? "#B91C1C" : "#047857",
                cursor: "pointer",
                padding: 2,
                display: "flex",
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              <X size={15} />
            </button>
          </div>,
          document.body
        )}
    </div>
  );
};
