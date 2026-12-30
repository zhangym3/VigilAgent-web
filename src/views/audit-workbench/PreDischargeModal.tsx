import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatExemptionNoteCn, getNodeDisplayCn } from "../../lib/traceDisplay";
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  FileWarning,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  parseFixedStayRanges,
  type His01DateRange,
  type His01EvalTraceNode,
} from "../his-popup/his01Model";
import { formatIfaceSingleClause } from "./ifaceGateHelper";

export interface PreDischargePriceIssue {
  rule_code?: string;
  category: string;
  detail: string;
  severity?: string;
  eval_trace?: {
    trace?: His01EvalTraceNode;
    failed_terms?: string[];
  } | null;
  insur_memo?: string;
}

export interface PreDischargeGateBlock {
  message: string;
  price_issues: PreDischargePriceIssue[];
  unsigned_self_pay_items: Array<{ item_code: string; item_name: string }>;
  open_pre_order_items?: Array<{
    finding_id: number;
    item_code: string;
    item_name: string;
    severity?: string;
    rule_memo?: string;
  }>;
}

export interface PreDischargeEncounterInfo {
  patient_name_masked?: string | null;
  visit_no?: string;
  dept_name?: string | null;
  status?: string;
  admit_at?: string | null;
  discharge_at?: string | null;
  stay_days?: number | null;
}

interface ParsedPreDischargePriceItem {
  key: string;
  name: string;
  severity: "block" | "warn";
  badgeExtra?: string;
  summary: string;
  ranges: His01DateRange[];
  extraNotes: string[];
  tipCallout?: string;
  exemptionNote?: string;
  actionTip: string;
  ruleCodes: string[];
  insurMemo?: string;
  rawDetail: string;
}

interface ParsedGateResult {
  items: ParsedPreDischargePriceItem[];
  passedItems: string[];
  totalUnderDays: number;
  totalOverDays: number;
}

interface PreDischargeModalProps {
  open: boolean;
  targetLabel: string;
  encounterInfo?: PreDischargeEncounterInfo | null;
  reason: string;
  onReasonChange: (v: string) => void;
  dischargeAt: string;
  onDischargeAtChange: (v: string) => void;
  runPriceCheck?: boolean;
  onRunPriceCheckChange?: (v: boolean) => void;
  gateBlocked?: PreDischargeGateBlock | null;
  onForceOverride?: (overrideReason?: string) => void;
  onJumpSelfBill?: () => void;
  onJumpPreOrder?: () => void;
  onClose: () => void;
  onConfirm: () => void;
  busy?: boolean;
}

const STANDARD_CHIPS = ["正常出院", "转院继续治疗", "好转自动出院"];
const OVERRIDE_CHIPS = ["已在 HIS 线下核对处理", "特殊科室/免收情形", "紧急出院后补录费用"];
const PRICE_SCOPE_PILLS = ["床位", "护理", "诊查", "医废", "血糖"];

const STATUS_LABEL_MAP: Record<string, string> = {
  in_stay: "在院",
  pre_discharge: "预出院待审",
  discharged: "已审核归档",
  transferred: "已转科",
};

function canonicalFeeKey(nameOrText: string): string | null {
  const s = String(nameOrText || "").trim();
  if (!s) return null;
  if (s.includes("床位费")) return "床位费";
  if (s.includes("护理费")) return "护理费";
  if (s.includes("诊查费") || s.includes("诊察费")) return "诊查费";
  if (s.includes("医疗废物处置费") || s.includes("医废")) return "医疗废物处置费";
  if (s.includes("血糖监测") || s.includes("电脑血糖")) return "电脑血糖监测";
  return null;
}

function normalizeDisplayName(rawName: string): string {
  const canon = canonicalFeeKey(rawName);
  if (canon) return canon;
  const cleaned = String(rawName || "")
    .trim()
    .replace(/^物价-/, "")
    .replace(/合规$/, "")
    .replace(/合规则$/, "");
  return cleaned || String(rawName || "合规校验项").trim();
}

function normalizePassedLabel(rawName: string): string {
  const canon = canonicalFeeKey(rawName);
  if (canon) return `${canon}合规`;
  return String(rawName || "").trim();
}

function normalizeSeverity(raw?: string): "block" | "warn" {
  const s = String(raw || "").toLowerCase();
  if (s === "warn" || s === "warning" || s === "info" || s === "tip") return "warn";
  return "block";
}

function defaultActionTip(name: string, ranges: His01DateRange[], extraNotes: string[]): string {
  const hasUnder = ranges.some((r) => r.label.includes("少收费"));
  const hasOver = ranges.some((r) => r.label.includes("多收费"));
  if (name.includes("血糖")) return "核对血糖监测计费次数";
  if (hasUnder && hasOver) return "去 HIS 补退费并核对时间";
  if (hasUnder) return "去 HIS 补费或核对出院时间";
  if (hasOver) return "去 HIS 退费或核对出院时间";
  if (extraNotes.some((n) => n.includes("医嘱"))) return "核对 HIS 护理医嘱起止时间";
  return "去 HIS 核对费用明细";
}

function countTotalDates(ranges: His01DateRange[]): number {
  return ranges.reduce((acc, r) => acc + r.count, 0);
}

function mergePriceItem(
  map: Map<string, ParsedPreDischargePriceItem>,
  incoming: ParsedPreDischargePriceItem
) {
  const existing = map.get(incoming.key);
  if (!existing) {
    map.set(incoming.key, incoming);
    return;
  }
  const mergedRules = Array.from(new Set([...existing.ruleCodes, ...incoming.ruleCodes].filter(Boolean)));
  const mergedSev: "block" | "warn" =
    existing.severity === "block" || incoming.severity === "block" ? "block" : "warn";
  const mergedMemo = existing.insurMemo || incoming.insurMemo;
  const mergedExemption = existing.exemptionNote || incoming.exemptionNote;

  const existingScore = countTotalDates(existing.ranges) * 10 + existing.extraNotes.length * 2 + existing.rawDetail.length / 1000;
  const incomingScore = countTotalDates(incoming.ranges) * 10 + incoming.extraNotes.length * 2 + incoming.rawDetail.length / 1000;
  const winner = incomingScore > existingScore ? incoming : existing;

  map.set(incoming.key, {
    ...winner,
    severity: mergedSev,
    ruleCodes: mergedRules,
    insurMemo: mergedMemo,
    exemptionNote: mergedExemption,
  });
}

function hasFixedFeePattern(rawDetail: string): boolean {
  return (
    /(?:床位|护理|诊查|诊察|医疗废物处置)费异常[：:]/.test(rawDetail) ||
    /\[\d{4}-\d{2}-\d{2}\](?:少收费|多收费|出院日多收费)/.test(rawDetail) ||
    /(?:入科前|出院后)\[\d{4}-\d{2}-\d{2}\]多收费/.test(rawDetail)
  );
}

function splitLegacyDetailSegments(category: string, rawDetail: string): Array<{ label: string; detail: string }> {
  let body = String(rawDetail || "").trim();
  if (!body) return [];

  // Strip redundant `${category}（实测：...）` wrapper if present
  const catTrim = String(category || "").trim();
  if (catTrim && body.startsWith(catTrim)) {
    const rest = body.slice(catTrim.length).trim();
    const wrapMatch = rest.match(/^[（(]实测[：:]\s*(.*)[）)]$/s);
    if (wrapMatch) {
      body = wrapMatch[1].trim();
    } else if (rest.startsWith("：") || rest.startsWith(":")) {
      body = rest.slice(1).trim();
    }
  } else {
    const genericWrap = body.match(/^.*?[（(]实测[：:]\s*(.*)[）)]$/s);
    if (genericWrap && genericWrap[1].includes("物价-")) {
      body = genericWrap[1].trim();
    }
  }

  // Split multiple `物价-...合规：` blocks if concatenated in one string
  const markerRe = /(?:^|[；;]\s*)(物价-[^：:；;]{1,30}?(?:合规|合规则))[：:]/g;
  const matches: Array<{ index: number; end: number; label: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRe.exec(body)) !== null) {
    matches.push({ index: m.index, end: m.index + m[0].length, label: m[1].trim() });
  }
  if (matches.length === 0) {
    return [{ label: category || "物价合规核验", detail: body }];
  }
  return matches.map((cur, idx) => {
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].index : body.length;
    const segDetail = body.slice(cur.end, nextStart).replace(/^[；;\s]+|[；;\s]+$/g, "").trim();
    return { label: cur.label, detail: segDetail };
  });
}

function parsePreDischargeGateBlock(
  gateBlocked: PreDischargeGateBlock | null | undefined,
  dischargeAt: string
): ParsedGateResult {
  if (!gateBlocked || !gateBlocked.price_issues || gateBlocked.price_issues.length === 0) {
    return { items: [], passedItems: [], totalUnderDays: 0, totalOverDays: 0 };
  }

  const outShort = dischargeAt ? dischargeAt.replace("T", " ").slice(0, 16) : "";
  const itemMap = new Map<string, ParsedPreDischargePriceItem>();
  const passedSet = new Set<string>();

  for (let i = 0; i < gateBlocked.price_issues.length; i += 1) {
    const pi = gateBlocked.price_issues[i];
    const sev = normalizeSeverity(pi.severity);
    const rc = String(pi.rule_code || "").trim();
    const insurMemo = String(pi.insur_memo || "").trim() || undefined;
    const traceRoot = pi.eval_trace?.trace;

    if (traceRoot && typeof traceRoot === "object") {
      let addedFromTrace = 0;

      const walk = (node: His01EvalTraceNode | undefined, extraExemption?: string) => {
        if (!node) return;
        const children = Array.isArray(node.children) ? node.children : [];

        if (children.length === 0) {
          const resUpper = String(node.result || "").toUpperCase();
          const field = String(node.field || "").trim();
          const termCode = String(node.term_code || "").trim();
          const termName = String(node.term_name || field || termCode || pi.category || "校验项").trim();
          const rawDetail = String(node.detail || "").trim();

          if (resUpper === "TRUE") {
            const pLabel = normalizePassedLabel(termName);
            if (pLabel) passedSet.add(pLabel);
            return;
          }
          if (resUpper !== "FALSE") return;

          const canon = canonicalFeeKey(termName) || canonicalFeeKey(rawDetail);
          const key = canon || termCode || termName || field || `issue-${i}-${addedFromTrace}`;
          const displayName = canon || normalizeDisplayName(termName);

          let ranges: His01DateRange[] = [];
          let extraNotes: string[] = [];
          let badgeExtra: string | undefined;
          let tipCallout: string | undefined;
          let summary = getNodeDisplayCn(node) || formatIfaceSingleClause(rawDetail, termName, field) || "未通过预检";

          if (field === "OutAmount" || hasFixedFeePattern(rawDetail)) {
            const parsed = parseFixedStayRanges(rawDetail, termName, outShort);
            ranges = parsed.ranges;
            extraNotes = parsed.extraNotes;
            badgeExtra = parsed.badgeExtra || undefined;
            tipCallout = parsed.tipCallout || undefined;
            summary = parsed.summary;
          }

          mergePriceItem(itemMap, {
            key,
            name: displayName,
            severity: sev,
            badgeExtra,
            summary,
            ranges,
            extraNotes,
            tipCallout,
            exemptionNote: extraExemption,
            actionTip: defaultActionTip(displayName, ranges, extraNotes),
            ruleCodes: rc ? [rc] : [],
            insurMemo,
            rawDetail,
          });
          addedFromTrace += 1;
          return;
        }

        // De-noise Or branch combining PatDeptType exemption + OutAmount check
        if (node.node_type === "Or" && String(node.result || "").toUpperCase() !== "TRUE") {
          const hasPatDeptExemption = children.some(
            (c) => String(c.field || "").trim() === "PatDeptType" && String(c.result || "").toUpperCase() !== "TRUE"
          );
          const hasOutAmount = children.some((c) => String(c.field || "").trim() === "OutAmount");
          if (hasPatDeptExemption && hasOutAmount) {
            const deptNode = children.find((c) => String(c.field || "").trim() === "PatDeptType");
            const note = formatExemptionNoteCn(deptNode);
            for (const ch of children) {
              if (String(ch.field || "").trim() === "PatDeptType") continue;
              walk(ch, String(ch.field || "").trim() === "OutAmount" ? note : undefined);
            }
            return;
          }
        }

        for (const ch of children) {
          walk(ch, extraExemption);
        }
      };

      walk(traceRoot);
      if (addedFromTrace > 0) continue;
    }

    // Fallback: no eval_trace (e.g. native GATE_2012_YLFW or legacy string)
    const segments = splitLegacyDetailSegments(pi.category, pi.detail);
    for (let sIdx = 0; sIdx < segments.length; sIdx += 1) {
      const seg = segments[sIdx];
      const canon = canonicalFeeKey(seg.label) || canonicalFeeKey(seg.detail);
      const key = canon || normalizeDisplayName(seg.label) || `legacy-${i}-${sIdx}`;
      const displayName = canon || normalizeDisplayName(seg.label);

      let ranges: His01DateRange[] = [];
      let extraNotes: string[] = [];
      let badgeExtra: string | undefined;
      let tipCallout: string | undefined;
      let summary = formatIfaceSingleClause(seg.detail, seg.label) || seg.detail || "未通过预检";

      if (hasFixedFeePattern(seg.detail)) {
        const parsed = parseFixedStayRanges(seg.detail, seg.label, outShort);
        ranges = parsed.ranges;
        extraNotes = parsed.extraNotes;
        badgeExtra = parsed.badgeExtra || undefined;
        tipCallout = parsed.tipCallout || undefined;
        summary = parsed.summary;
      }

      mergePriceItem(itemMap, {
        key,
        name: displayName,
        severity: sev,
        badgeExtra,
        summary,
        ranges,
        extraNotes,
        tipCallout,
        actionTip: defaultActionTip(displayName, ranges, extraNotes),
        ruleCodes: rc ? [rc] : [],
        insurMemo,
        rawDetail: seg.detail,
      });
    }
  }

  const items = Array.from(itemMap.values());
  const failedCanonicalKeys = new Set(items.map((it) => canonicalFeeKey(it.name) || it.name));

  // Filter out passed items that failed in another overlapping rule
  const passedItems = Array.from(passedSet).filter((label) => {
    const canon = canonicalFeeKey(label);
    if (canon && failedCanonicalKeys.has(canon)) return false;
    if (failedCanonicalKeys.has(label.replace(/合规$/, ""))) return false;
    return true;
  });

  let totalUnderDays = 0;
  let totalOverDays = 0;
  for (const it of items) {
    for (const r of it.ranges) {
      if (r.unit !== "日") continue;
      if (r.label.includes("少收费")) totalUnderDays += r.count;
      else if (r.label.includes("多收费")) totalOverDays += r.count;
    }
  }

  return { items, passedItems, totalUnderDays, totalOverDays };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toDatetimeLocalValue(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

function parseLocalDatetime(raw: string): Date | null {
  const s = String(raw || "").trim();
  if (!s) return null;
  const hasTz = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(s);
  const dt = new Date(hasTz ? s : s.replace(" ", "T"));
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export const PreDischargeModal: React.FC<PreDischargeModalProps> = ({
  open,
  targetLabel,
  encounterInfo,
  reason,
  onReasonChange,
  dischargeAt,
  onDischargeAtChange,
  runPriceCheck = true,
  onRunPriceCheckChange,
  gateBlocked,
  onForceOverride,
  onJumpSelfBill,
  onJumpPreOrder,
  onClose,
  onConfirm,
  busy = false,
}) => {
  const forceReasonRef = useRef<HTMLTextAreaElement | null>(null);
  const [forceReason, setForceReason] = useState("");
  const [expandedDates, setExpandedDates] = useState<Record<string, boolean>>({});
  const [showAllDates, setShowAllDates] = useState<Record<string, boolean>>({});
  const [expandedTraces, setExpandedTraces] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expandAllPreOrder, setExpandAllPreOrder] = useState(false);
  const [expandAllSelfPay, setExpandAllSelfPay] = useState(false);
  const [checkedSnapshot, setCheckedSnapshot] = useState<{ dischargeAt: string; runPriceCheck: boolean } | null>(null);

  useEffect(() => {
    if (gateBlocked) {
      setCheckedSnapshot({ dischargeAt, runPriceCheck });
      setForceReason("");
    } else {
      setCheckedSnapshot(null);
      setForceReason("");
    }
    // Only capture snapshot when gateBlocked reference changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gateBlocked]);

  useEffect(() => {
    if (!open) {
      setForceReason("");
      setExpandedDates({});
      setShowAllDates({});
      setExpandedTraces({});
      setCopiedKey(null);
      setExpandAllPreOrder(false);
      setExpandAllSelfPay(false);
    }
  }, [open]);

  const parsedGate = useMemo(
    () => parsePreDischargeGateBlock(gateBlocked, dischargeAt),
    [gateBlocked, dischargeAt]
  );

  const isDirtySinceCheck = Boolean(
    gateBlocked &&
      checkedSnapshot &&
      (checkedSnapshot.dischargeAt !== dischargeAt || checkedSnapshot.runPriceCheck !== runPriceCheck)
  );

  const preOrderItems = gateBlocked?.open_pre_order_items || [];
  const unsignedSelfPayItems = gateBlocked?.unsigned_self_pay_items || [];
  const hasPreOrderBlock = preOrderItems.length > 0;
  const canForceOverride = Boolean(gateBlocked && onForceOverride && !hasPreOrderBlock);
  const trimmedForceReason = forceReason.trim();
  const forceReasonValid = trimmedForceReason.length >= 2;

  // Stay duration preview
  const stayPreview = useMemo(() => {
    const admitDt = encounterInfo?.admit_at ? parseLocalDatetime(encounterInfo.admit_at) : null;
    const planDt = dischargeAt ? parseLocalDatetime(dischargeAt) : null;
    if (!admitDt || !planDt) return null;
    const diffMs = planDt.getTime() - admitDt.getTime();
    if (diffMs < 0) {
      return { invalid: true, days: 0 };
    }
    const days = Math.max(1, Math.ceil(diffMs / 86400000));
    return { invalid: false, days };
  }, [encounterInfo?.admit_at, dischargeAt]);

  if (!open) return null;

  const setPresetNow = () => onDischargeAtChange(toDatetimeLocalValue(new Date()));
  const setPresetToday10 = () => {
    const d = new Date();
    d.setHours(10, 0, 0, 0);
    onDischargeAtChange(toDatetimeLocalValue(d));
  };
  const setPresetTomorrow10 = () => {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    d.setHours(10, 0, 0, 0);
    onDischargeAtChange(toDatetimeLocalValue(d));
  };

  const handleCopyDates = (key: string, dates: string[]) => {
    const text = dates.join("、");
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
      });
    }
  };

  const focusForceReason = () => {
    forceReasonRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => forceReasonRef.current?.focus(), 120);
  };

  const handleForceClick = () => {
    if (busy || !forceReasonValid) {
      if (!forceReasonValid) focusForceReason();
      return;
    }
    const baseNote = reason.trim();
    const combined = baseNote ? `${trimmedForceReason}（出院备注：${baseNote}）` : trimmedForceReason;
    onForceOverride?.(combined);
  };

  const visiblePreOrders = expandAllPreOrder ? preOrderItems : preOrderItems.slice(0, 4);
  const visibleSelfPays = expandAllSelfPay ? unsignedSelfPayItems : unsignedSelfPayItems.slice(0, 6);
  const statusBadge = encounterInfo?.status ? STATUS_LABEL_MAP[encounterInfo.status] || encounterInfo.status : null;

  return (
    <div className="modal-backdrop" style={{ zIndex: 120 }} onClick={onClose}>
      <div
        className="modal-box"
        onClick={(e) => e.stopPropagation()}
        style={{
          padding: 0,
          width: gateBlocked ? "min(720px, 94vw)" : "min(560px, 94vw)",
          maxHeight: "88vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          transition: "width 0.18s ease",
        }}
      >
        {/* Sticky Header */}
        <div
          style={{
            padding: "16px 20px 14px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            background: "#ffffff",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 11, minWidth: 0 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: "#EFF6FF",
                border: "1px solid #BFDBFE",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                marginTop: 1,
              }}
            >
              <CalendarClock size={18} color="#2563EB" />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <strong style={{ fontSize: 16, color: "var(--text-main)", letterSpacing: "-0.2px" }}>
                  办理患者预出院
                </strong>
                <span
                  style={{
                    fontSize: 11,
                    fontFamily: "ui-monospace, Consolas, monospace",
                    fontWeight: 600,
                    color: "#1D4ED8",
                    background: "#EFF6FF",
                    border: "1px solid #DBEAFE",
                    borderRadius: 5,
                    padding: "1px 6px",
                  }}
                >
                  PatOutTime
                </span>
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  flexWrap: "wrap",
                  marginTop: 4,
                  fontSize: 12.5,
                  color: "var(--text-muted)",
                }}
              >
                <span>对象：{targetLabel}</span>
                {encounterInfo?.dept_name && (
                  <span className="pill pill-gray" style={{ fontSize: 11, padding: "1px 7px" }}>
                    {encounterInfo.dept_name}
                  </span>
                )}
                {statusBadge && (
                  <span className="pill pill-blue" style={{ fontSize: 11, padding: "1px 7px" }}>
                    {statusBadge}
                  </span>
                )}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="关闭弹窗"
            style={{
              width: 30,
              height: 30,
              borderRadius: 8,
              border: "1px solid transparent",
              background: "transparent",
              color: "#64748B",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: busy ? "not-allowed" : "pointer",
              flexShrink: 0,
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Scrollable Body */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "16px 20px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
            background: "#FFFFFF",
          }}
        >
          {/* 1. 出院计划与住院周期卡片 */}
          <section
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              background: "#F8FAFC",
              border: "1px solid #E2E8F0",
              display: "flex",
              flexDirection: "column",
              gap: 10,
            }}
          >
            {encounterInfo?.admit_at && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                  paddingBottom: 8,
                  borderBottom: "1px dashed #CBD5E1",
                  fontSize: 12,
                  color: "#475569",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span className="tabular">
                    入院 <strong style={{ color: "#0F172A" }}>{formatLocalDateTime(encounterInfo.admit_at, { includeSeconds: false })}</strong>
                  </span>
                  <ArrowRight size={13} color="#94A3B8" />
                  <span className="tabular">
                    计划出院{" "}
                    <strong style={{ color: "#1D4ED8" }}>
                      {dischargeAt ? formatLocalDateTime(dischargeAt, { includeSeconds: false }) : "未选择"}
                    </strong>
                  </span>
                </div>
                {stayPreview && (
                  <span
                    className={`pill ${stayPreview.invalid ? "pill-red" : "pill-blue"} tabular`}
                    style={{ fontSize: 11, padding: "2px 8px" }}
                  >
                    {stayPreview.invalid ? "出院时间早于入院时间" : `预计住院 ${stayPreview.days} 天`}
                  </span>
                )}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <label style={{ fontSize: 12.5, fontWeight: 600, color: "#334155" }}>计划出院时间</label>
                <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  {[
                    { label: "此刻", onClick: setPresetNow },
                    { label: "今日 10:00", onClick: setPresetToday10 },
                    { label: "明日 10:00", onClick: setPresetTomorrow10 },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={p.onClick}
                      style={{
                        border: "1px solid #CBD5E1",
                        background: "#FFFFFF",
                        color: "#475569",
                        borderRadius: 6,
                        padding: "2px 8px",
                        fontSize: 11.5,
                        cursor: "pointer",
                      }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                className="input tabular"
                type="datetime-local"
                value={dischargeAt}
                onChange={(e) => onDischargeAtChange(e.target.value)}
                style={{ width: "100%", background: "#FFFFFF" }}
              />
            </div>

            {onRunPriceCheckChange && (
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                  padding: "8px 11px",
                  borderRadius: 8,
                  background: "#FFFFFF",
                  border: `1px solid ${runPriceCheck ? "#BFDBFE" : "#E2E8F0"}`,
                  cursor: "pointer",
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#0F172A", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={runPriceCheck}
                    onChange={(e) => onRunPriceCheckChange(e.target.checked)}
                    style={{ width: 14, height: 14, accentColor: "#2563EB", margin: 0 }}
                  />
                  办理前执行物价预检
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                  {PRICE_SCOPE_PILLS.map((sp) => (
                    <span
                      key={sp}
                      style={{
                        fontSize: 11,
                        padding: "1px 6px",
                        borderRadius: 5,
                        background: runPriceCheck ? "#EFF6FF" : "#F1F5F9",
                        color: runPriceCheck ? "#1D4ED8" : "#64748B",
                        fontWeight: 500,
                      }}
                    >
                      {sp}
                    </span>
                  ))}
                </span>
              </label>
            )}
          </section>

          {/* 2. 预出院合规预检结果面板 */}
          {gateBlocked && (
            <section style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {isDirtySinceCheck && (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 7,
                    padding: "7px 11px",
                    borderRadius: 8,
                    background: "#EFF6FF",
                    border: "1px solid #BFDBFE",
                    color: "#1E40AF",
                    fontSize: 12,
                  }}
                >
                  <Info size={14} style={{ flexShrink: 0 }} />
                  <span>出院时间或预检开关已调整，点击「重新预检」验证最新结果。</span>
                </div>
              )}

              {/* Summary Banner */}
              <div
                style={{
                  padding: "11px 13px",
                  borderRadius: 10,
                  background: "#FEF2F2",
                  border: "1px solid #FECACA",
                  display: "flex",
                  alignItems: "flex-start",
                  justifyContent: "space-between",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 7, color: "#B91C1C", fontWeight: 700, fontSize: 13.5 }}>
                    <ShieldAlert size={16} style={{ flexShrink: 0 }} />
                    <span>{gateBlocked.message || "预出院预检未通过，请处理以下阻断项"}</span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    {parsedGate.items.length > 0 && (
                      <span className="pill pill-red tabular" style={{ fontSize: 11, padding: "2px 8px" }}>
                        物价阻断 {parsedGate.items.length} 项
                      </span>
                    )}
                    {unsignedSelfPayItems.length > 0 && (
                      <span className="pill pill-amber tabular" style={{ fontSize: 11, padding: "2px 8px" }}>
                        待签自费 {unsignedSelfPayItems.length} 项
                      </span>
                    )}
                    {preOrderItems.length > 0 && (
                      <span className="pill pill-purple tabular" style={{ fontSize: 11, padding: "2px 8px" }}>
                        事前拦截 {preOrderItems.length} 条
                      </span>
                    )}
                    {parsedGate.passedItems.length > 0 && (
                      <span className="pill pill-green tabular" style={{ fontSize: 11, padding: "2px 8px" }}>
                        已通过 {parsedGate.passedItems.length} 项
                      </span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busy}
                  onClick={onConfirm}
                  style={{
                    background: "#FFFFFF",
                    borderColor: "#FCA5A5",
                    color: "#B91C1C",
                    fontWeight: 600,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    flexShrink: 0,
                  }}
                >
                  <RefreshCw size={12} />
                  重新预检
                </button>
              </div>

              {/* Card Group 1: 事前开单拦截未处理 */}
              {preOrderItems.length > 0 && (
                <div
                  style={{
                    borderRadius: 10,
                    border: "1px solid #DDD6FE",
                    overflow: "hidden",
                    background: "#FFFFFF",
                  }}
                >
                  <div
                    style={{
                      padding: "9px 12px",
                      background: "#F5F3FF",
                      borderBottom: "1px solid #DDD6FE",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <FileWarning size={14} color="#6D28D9" />
                      <strong style={{ fontSize: 12.5, color: "#5B21B6" }}>
                        事前开单拦截未处理（{preOrderItems.length} 条）
                      </strong>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 600,
                          color: "#6D28D9",
                          background: "#FFFFFF",
                          border: "1px solid #C4B5FD",
                          borderRadius: 999,
                          padding: "1px 7px",
                        }}
                      >
                        硬门禁 · 不可强制放行
                      </span>
                    </div>
                    {onJumpPreOrder && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: "#6D28D9", borderColor: "#6D28D9", color: "#FFFFFF", fontWeight: 600 }}
                        onClick={onJumpPreOrder}
                      >
                        前往事前开单拦截处理
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column" }}>
                    {visiblePreOrders.map((po, idx) => (
                      <div
                        key={po.finding_id || idx}
                        style={{
                          padding: "8px 12px",
                          borderTop: idx > 0 ? "1px solid #F1F5F9" : "none",
                          display: "flex",
                          flexDirection: "column",
                          gap: 2,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <strong style={{ color: "#0F172A" }}>{po.item_name || po.item_code || "事前拦截项"}</strong>
                          {po.item_code && (
                            <span
                              style={{
                                fontSize: 11,
                                fontFamily: "ui-monospace, Consolas, monospace",
                                color: "#64748B",
                                background: "#F1F5F9",
                                borderRadius: 4,
                                padding: "0 5px",
                              }}
                            >
                              {po.item_code}
                            </span>
                          )}
                        </div>
                        {po.rule_memo && (
                          <div style={{ color: "#475569", lineHeight: 1.45 }}>{po.rule_memo}</div>
                        )}
                      </div>
                    ))}
                    {preOrderItems.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setExpandAllPreOrder((v) => !v)}
                        style={{
                          border: 0,
                          borderTop: "1px solid #F1F5F9",
                          background: "#FAFAFF",
                          color: "#6D28D9",
                          fontSize: 12,
                          fontWeight: 600,
                          padding: "6px 12px",
                          cursor: "pointer",
                        }}
                      >
                        {expandAllPreOrder ? "收起明细" : `展开全部 ${preOrderItems.length} 条`}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Card Group 2: 物价与固定费用预检异常 */}
              {parsedGate.items.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "0 2px" }}>
                    <strong style={{ fontSize: 12.5, color: "#334155" }}>
                      物价与固定费用预检异常（{parsedGate.items.length} 类）
                    </strong>
                    {(parsedGate.totalUnderDays > 0 || parsedGate.totalOverDays > 0) && (
                      <span className="tabular" style={{ fontSize: 11.5, color: "#64748B" }}>
                        {parsedGate.totalUnderDays > 0 ? `累计少收 ${parsedGate.totalUnderDays} 日` : ""}
                        {parsedGate.totalUnderDays > 0 && parsedGate.totalOverDays > 0 ? " · " : ""}
                        {parsedGate.totalOverDays > 0 ? `累计多收 ${parsedGate.totalOverDays} 日` : ""}
                      </span>
                    )}
                  </div>

                  {parsedGate.items.map((item) => {
                    const isBlock = item.severity === "block";
                    const isTraceOpen = Boolean(expandedTraces[item.key]);
                    const hasUnder = item.ranges.some((r) => r.label.includes("少收费"));
                    const autoTip =
                      item.tipCallout ||
                      (hasUnder && item.ranges.some((r) => r.count >= 5)
                        ? `检测到连续多日未计收${item.name}，请核对计划出院时间是否准确或去 HIS 核查计费记录。`
                        : "");

                    return (
                      <div
                        key={item.key}
                        style={{
                          background: "#FFFFFF",
                          border: "1px solid #E2E8F0",
                          borderLeft: `3.5px solid ${isBlock ? "#DC2626" : "#D97706"}`,
                          borderRadius: 9,
                          padding: "10px 12px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        {/* Item Header Row */}
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", minWidth: 0 }}>
                            <span className={`pill ${isBlock ? "pill-red" : "pill-amber"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                              {isBlock ? "阻断" : "警示"}
                            </span>
                            <strong style={{ fontSize: 13.5, color: "#0F172A" }}>{item.name}</strong>
                            {item.badgeExtra && (
                              <span
                                className="tabular"
                                style={{
                                  fontSize: 11,
                                  fontWeight: 600,
                                  color: hasUnder ? "#B45309" : "#B91C1C",
                                  background: hasUnder ? "#FFFBEB" : "#FEF2F2",
                                  border: `1px solid ${hasUnder ? "#FDE68A" : "#FECACA"}`,
                                  borderRadius: 5,
                                  padding: "1px 6px",
                                }}
                              >
                                {item.badgeExtra}
                              </span>
                            )}
                          </div>
                          <span
                            style={{
                              fontSize: 11,
                              color: "#475569",
                              background: "#F1F5F9",
                              borderRadius: 999,
                              padding: "2px 8px",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.actionTip}
                          </span>
                        </div>

                        {/* Date Ranges Row */}
                        {item.ranges.length > 0 ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            {item.ranges.map((r, rIdx) => {
                              const dKey = `${item.key}-${rIdx}`;
                              const isDateOpen = Boolean(expandedDates[dKey]);
                              const isShowAll = Boolean(showAllDates[dKey]);
                              const isAmber = r.tone === "amber";
                              const visibleDates = isShowAll ? r.dates : r.dates.slice(0, 24);
                              const hiddenCount = Math.max(0, r.dates.length - visibleDates.length);

                              return (
                                <div key={dKey} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                    <span
                                      style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 6,
                                        padding: "3px 9px",
                                        borderRadius: 6,
                                        fontSize: 12,
                                        background: isAmber ? "#FFFBEB" : "#FEF2F2",
                                        border: `1px solid ${isAmber ? "#FDE68A" : "#FECACA"}`,
                                        color: isAmber ? "#92400E" : "#991B1B",
                                      }}
                                    >
                                      <strong>{r.label}</strong>
                                      <span className="tabular" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                                        {r.start === r.end ? r.start : `${r.start} ~ ${r.end}`}
                                      </span>
                                      <span className="tabular" style={{ fontWeight: 600 }}>
                                        · 共 {r.count} {r.unit}
                                      </span>
                                    </span>

                                    {r.dates.length > 1 && (
                                      <button
                                        type="button"
                                        onClick={() => setExpandedDates((prev) => ({ ...prev, [dKey]: !prev[dKey] }))}
                                        style={{
                                          border: 0,
                                          background: "transparent",
                                          padding: "2px 4px",
                                          color: "#2563EB",
                                          fontSize: 11.5,
                                          fontWeight: 600,
                                          cursor: "pointer",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: 2,
                                        }}
                                      >
                                        {isDateOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                                        {isDateOpen ? "收起逐日" : `展开逐日 (${r.dates.length})`}
                                      </button>
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => handleCopyDates(dKey, r.dates)}
                                      style={{
                                        border: 0,
                                        background: "transparent",
                                        padding: "2px 4px",
                                        color: copiedKey === dKey ? "#059669" : "#64748B",
                                        fontSize: 11.5,
                                        cursor: "pointer",
                                        display: "inline-flex",
                                        alignItems: "center",
                                        gap: 3,
                                      }}
                                    >
                                      {copiedKey === dKey ? <Check size={12} /> : <Copy size={12} />}
                                      {copiedKey === dKey ? "已复制" : "复制日期"}
                                    </button>
                                  </div>

                                  {isDateOpen && (
                                    <div
                                      style={{
                                        padding: "8px 10px",
                                        borderRadius: 7,
                                        background: "#F8FAFC",
                                        border: "1px solid #E2E8F0",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: 6,
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: "grid",
                                          gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))",
                                          gap: 5,
                                        }}
                                      >
                                        {visibleDates.map((d) => (
                                          <span
                                            key={d}
                                            className="tabular"
                                            style={{
                                              fontSize: 11,
                                              fontFamily: "ui-monospace, Consolas, monospace",
                                              textAlign: "center",
                                              padding: "2px 5px",
                                              borderRadius: 5,
                                              background: "#FFFFFF",
                                              border: `1px solid ${isAmber ? "#FDE68A" : "#FECACA"}`,
                                              color: isAmber ? "#92400E" : "#991B1B",
                                            }}
                                          >
                                            {d}
                                          </span>
                                        ))}
                                      </div>
                                      {hiddenCount > 0 && (
                                        <button
                                          type="button"
                                          onClick={() => setShowAllDates((prev) => ({ ...prev, [dKey]: true }))}
                                          style={{
                                            alignSelf: "flex-start",
                                            border: 0,
                                            background: "transparent",
                                            color: "#2563EB",
                                            fontSize: 11.5,
                                            fontWeight: 600,
                                            cursor: "pointer",
                                            padding: 0,
                                          }}
                                        >
                                          显示全部 {r.dates.length} 天（还有 {hiddenCount} 天）
                                        </button>
                                      )}
                                      {isShowAll && r.dates.length > 24 && (
                                        <button
                                          type="button"
                                          onClick={() => setShowAllDates((prev) => ({ ...prev, [dKey]: false }))}
                                          style={{
                                            alignSelf: "flex-start",
                                            border: 0,
                                            background: "transparent",
                                            color: "#64748B",
                                            fontSize: 11.5,
                                            cursor: "pointer",
                                            padding: 0,
                                          }}
                                        >
                                          收起至前 24 天
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <div style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.5 }}>{item.summary}</div>
                        )}

                        {/* Extra Notes */}
                        {item.extraNotes.length > 0 && (
                          <div style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "#475569", paddingLeft: 2 }}>
                            {item.extraNotes.map((note, nIdx) => (
                              <div key={nIdx} style={{ lineHeight: 1.45 }}>
                                • {note}
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Tip Callout */}
                        {autoTip && (
                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              gap: 6,
                              padding: "6px 9px",
                              borderRadius: 6,
                              background: "#FFFBEB",
                              border: "1px solid #FDE68A",
                              color: "#92400E",
                              fontSize: 11.5,
                              lineHeight: 1.45,
                            }}
                          >
                            <AlertTriangle size={13} color="#D97706" style={{ flexShrink: 0, marginTop: 1 }} />
                            <span>{autoTip}</span>
                          </div>
                        )}

                        {/* Collapsible Rule Trace */}
                        {(item.ruleCodes.length > 0 || item.insurMemo || item.rawDetail) && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setExpandedTraces((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                              style={{
                                border: 0,
                                background: "transparent",
                                padding: 0,
                                color: "#64748B",
                                fontSize: 11.5,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 3,
                              }}
                            >
                              {isTraceOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                              规则溯源
                              {item.ruleCodes.length > 0 && (
                                <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#475569" }}>
                                  （{item.ruleCodes.join(" / ")}）
                                </span>
                              )}
                            </button>
                            {isTraceOpen && (
                              <div
                                style={{
                                  marginTop: 5,
                                  padding: "7px 9px",
                                  borderRadius: 6,
                                  background: "#F8FAFC",
                                  border: "1px solid #E2E8F0",
                                  fontSize: 11.5,
                                  color: "#475569",
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: 4,
                                  lineHeight: 1.45,
                                  wordBreak: "break-word",
                                }}
                              >
                                {item.exemptionNote && <div>说明：{item.exemptionNote}</div>}
                                {item.ruleCodes.length > 0 && (
                                  <div>
                                    关联规则：
                                    <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#1E293B" }}>
                                      {item.ruleCodes.join("、")}
                                    </span>
                                  </div>
                                )}
                                {item.insurMemo && <div>政策依据：{item.insurMemo}</div>}
                                {item.rawDetail && (
                                  <div style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11, color: "#64748B", maxHeight: 120, overflowY: "auto" }}>
                                    原始实测：{item.rawDetail}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Passed items strip */}
                  {parsedGate.passedItems.length > 0 && (
                    <div
                      style={{
                        padding: "8px 11px",
                        borderRadius: 8,
                        background: "#ECFDF5",
                        border: "1px solid #A7F3D0",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        flexWrap: "wrap",
                        fontSize: 12,
                        color: "#065F46",
                      }}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
                        <ShieldCheck size={14} color="#059669" />
                        已通过预检（{parsedGate.passedItems.length} 项）：
                      </span>
                      {parsedGate.passedItems.map((p) => (
                        <span
                          key={p}
                          style={{
                            fontSize: 11,
                            padding: "1px 7px",
                            borderRadius: 999,
                            background: "#FFFFFF",
                            border: "1px solid #6EE7B7",
                            color: "#047857",
                          }}
                        >
                          {p}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Card Group 3: 待签《自费项目告知书》 */}
              {unsignedSelfPayItems.length > 0 && (
                <div
                  style={{
                    borderRadius: 10,
                    border: "1px solid #FDE68A",
                    overflow: "hidden",
                    background: "#FFFFFF",
                  }}
                >
                  <div
                    style={{
                      padding: "9px 12px",
                      background: "#FFFBEB",
                      borderBottom: "1px solid #FDE68A",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <AlertTriangle size={14} color="#D97706" />
                      <strong style={{ fontSize: 12.5, color: "#92400E" }}>
                        待签《自费项目告知书》（{unsignedSelfPayItems.length} 项）
                      </strong>
                    </div>
                    {onJumpSelfBill && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ background: "#D97706", borderColor: "#D97706", color: "#FFFFFF", fontWeight: 600 }}
                        onClick={onJumpSelfBill}
                      >
                        前往自费告知单
                      </button>
                    )}
                  </div>
                  <div style={{ padding: "9px 12px", display: "flex", flexWrap: "wrap", gap: 6 }}>
                    {visibleSelfPays.map((u, idx) => (
                      <span
                        key={`${u.item_code}-${idx}`}
                        style={{
                          fontSize: 11.5,
                          padding: "2px 8px",
                          borderRadius: 6,
                          background: "#FFFBEB",
                          border: "1px solid #FDE68A",
                          color: "#92400E",
                        }}
                      >
                        {u.item_name || u.item_code}
                        {u.item_code && u.item_name && (
                          <span style={{ fontFamily: "ui-monospace, Consolas, monospace", opacity: 0.72, marginLeft: 4 }}>
                            {u.item_code}
                          </span>
                        )}
                      </span>
                    ))}
                    {unsignedSelfPayItems.length > 6 && (
                      <button
                        type="button"
                        onClick={() => setExpandAllSelfPay((v) => !v)}
                        style={{
                          border: 0,
                          background: "transparent",
                          color: "#B45309",
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: "pointer",
                          padding: "2px 4px",
                        }}
                      >
                        {expandAllSelfPay ? "收起" : `显示全部 ${unsignedSelfPayItems.length} 项`}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {/* 3. 出院备注（可选） */}
          <section style={{ display: "flex", flexDirection: "column", gap: 7 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <label style={{ fontSize: 12.5, fontWeight: 600, color: "#334155" }}>预出院备注</label>
              <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>可选</span>
            </div>

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {STANDARD_CHIPS.map((chip) => {
                const active = reason.trim() === chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    className="btn btn-sm"
                    style={{
                      background: active ? "#EFF6FF" : "#FFFFFF",
                      borderColor: active ? "#2563EB" : "var(--border)",
                      color: active ? "#1D4ED8" : "var(--text-sub)",
                      fontSize: 12,
                    }}
                    onClick={() => onReasonChange(chip)}
                  >
                    {active && <Check size={11} />} {chip}
                  </button>
                );
              })}
            </div>

            <textarea
              className="textarea"
              rows={2}
              value={reason}
              onChange={(e) => onReasonChange(e.target.value)}
              placeholder="预出院备注（可选）..."
            />

            {hasPreOrderBlock && (
              <div style={{ fontSize: 11.5, color: "#6D28D9", display: "flex", alignItems: "center", gap: 5 }}>
                <Info size={13} />
                <span>存在未处理的事前开单拦截记录，不支持强制放行，请先前往处理后再办理。</span>
              </div>
            )}
          </section>

          {/* 4. 强制放行理由（独立必填卡片） */}
          {canForceOverride && (
            <section
              style={{
                padding: "11px 13px",
                borderRadius: 10,
                background: "#FFF5F5",
                border: `1px solid ${forceReasonValid ? "#FCA5A5" : "#FECACA"}`,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <AlertTriangle size={14} color="#DC2626" style={{ flexShrink: 0 }} />
                  <label style={{ fontSize: 12.5, fontWeight: 700, color: "#991B1B" }}>
                    <span style={{ color: "#DC2626", marginRight: 2 }}>*</span>
                    强制放行理由
                  </label>
                  <span
                    className="pill pill-red"
                    style={{ fontSize: 10.5, padding: "1px 7px" }}
                  >
                    必填 · 记入审核留痕
                  </span>
                </div>
                <span
                  className={`pill ${forceReasonValid ? "pill-green" : "pill-red"}`}
                  style={{ fontSize: 10.5, padding: "1px 7px" }}
                >
                  {forceReasonValid ? "已填写" : "未填写"}
                </span>
              </div>

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {OVERRIDE_CHIPS.map((chip) => {
                  const active = trimmedForceReason === chip;
                  return (
                    <button
                      key={chip}
                      type="button"
                      className="btn btn-sm"
                      style={{
                        background: active ? "#DC2626" : "#FFFFFF",
                        borderColor: active ? "#DC2626" : "#FCA5A5",
                        color: active ? "#FFFFFF" : "#B91C1C",
                        fontSize: 12,
                      }}
                      onClick={() => setForceReason(chip)}
                    >
                      {active && <Check size={11} />} {chip}
                    </button>
                  );
                })}
              </div>

              <textarea
                ref={forceReasonRef}
                required
                className="textarea"
                rows={2}
                value={forceReason}
                onChange={(e) => setForceReason(e.target.value)}
                placeholder="请填写强制跳过本次预检阻断的具体理由（必填，至少 2 个字，将完整记入审核操作留痕）..."
                style={{
                  background: "#FFFFFF",
                  borderColor: forceReasonValid ? "#10B981" : trimmedForceReason.length === 1 ? "#DC2626" : "#FCA5A5",
                }}
              />
              {trimmedForceReason.length === 1 && (
                <div style={{ fontSize: 11.5, color: "#DC2626", display: "flex", alignItems: "center", gap: 4 }}>
                  <AlertTriangle size={12} />
                  <span>请填写至少 2 个字的强制放行理由</span>
                </div>
              )}
            </section>
          )}
        </div>

        {/* Sticky Footer */}
        <div
          style={{
            borderTop: "1px solid var(--border)",
            padding: "12px 20px",
            background: "#F8FAFC",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            {canForceOverride && (
              <>
                <button
                  type="button"
                  className="btn"
                  disabled={busy || !forceReasonValid}
                  onClick={handleForceClick}
                  style={
                    forceReasonValid
                      ? { background: "#DC2626", borderColor: "#DC2626", color: "#FFFFFF", fontWeight: 600 }
                      : {
                          background: "#FFFFFF",
                          borderColor: "#FCA5A5",
                          color: "#DC2626",
                          fontWeight: 600,
                          opacity: 0.48,
                          cursor: "not-allowed",
                        }
                  }
                >
                  <CheckCircle2 size={14} />
                  强制放行办理
                </button>
                {!forceReasonValid && (
                  <button
                    type="button"
                    onClick={focusForceReason}
                    style={{
                      border: 0,
                      background: "transparent",
                      padding: 0,
                      color: "#DC2626",
                      fontSize: 11.5,
                      textDecoration: "underline",
                      cursor: "pointer",
                    }}
                  >
                    请先填写强制放行理由
                  </button>
                )}
              </>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
            <button type="button" className="btn" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={onConfirm}
              style={{
                background: "#2563EB",
                borderColor: "#2563EB",
                color: "#FFFFFF",
                fontWeight: 600,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                opacity: busy ? 0.65 : 1,
              }}
            >
              {gateBlocked && <RefreshCw size={14} />}
              {busy ? (gateBlocked ? "预检中..." : "提交中...") : gateBlocked ? "重新预检并办理" : "确认预出院"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
