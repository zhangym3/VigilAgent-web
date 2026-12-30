import { formatExemptionNoteCn, getNodeDisplayCn } from "../../lib/traceDisplay";

export interface His01EvalTraceNode {
  node_type?: string;
  result?: string;
  term_code?: string | null;
  term_name?: string | null;
  field?: string | null;
  detail?: string | null;
  display_cn?: string | null;
  exemption_note_cn?: string | null;
  children?: His01EvalTraceNode[];
}

export interface His01ResultItem {
  rule_id?: number | null;
  rule_code?: string | null;
  rule_name?: string | null;
  severity?: string | null;
  item_code?: string | null;
  item_name?: string | null;
  rule_memo?: string | null;
  insur_memo?: string | null;
  eval_trace?: {
    trace?: His01EvalTraceNode;
    failed_terms?: string[];
  } | null;
}

export interface HisPopupRuleRef {
  code: string;
  name: string;
}

export function parseRulePairs(
  ruleRaw?: string | null,
  ruleNameRaw?: string | null,
  resultList?: His01ResultItem[] | null,
  itemCode?: string | null
): HisPopupRuleRef[] {
  const splitVals = (raw?: string | null): string[] =>
    String(raw || "")
      .split(/[;；]/)
      .map((s) => s.trim())
      .filter(Boolean);

  const rawCodes = splitVals(ruleRaw);
  const rawNames = splitVals(ruleNameRaw);
  const codeSet = new Set(rawCodes);
  const itemCodeNorm = String(itemCode || "").trim();

  const out: HisPopupRuleRef[] = [];
  const seen = new Set<string>();
  const matchedCodes = new Set<string>();

  const pushPair = (code: string, name: string) => {
    const c = String(code || "").trim();
    const n = String(name || "").trim();
    if (!c && !n) return;
    const sig = `${c}|${n}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    if (c) matchedCodes.add(c);
    out.push({ code: c, name: n });
  };

  if (Array.isArray(resultList) && resultList.length > 0 && (itemCodeNorm || codeSet.size > 0)) {
    for (const it of resultList) {
      const itCode = String(it.item_code || "").trim();
      const itRuleCode = String(it.rule_code || "").trim();
      if (itemCodeNorm && itCode !== itemCodeNorm) continue;
      if (codeSet.size > 0 && !codeSet.has(itRuleCode)) continue;
      pushPair(itRuleCode, String(it.rule_name || "").trim());
    }
  }

  if (out.length === 0) {
    const maxLen = Math.max(rawCodes.length, rawNames.length);
    for (let i = 0; i < maxLen; i += 1) {
      pushPair(rawCodes[i] || "", rawNames[i] || "");
    }
  } else if (rawCodes.length > 0) {
    for (let i = 0; i < rawCodes.length; i += 1) {
      if (!matchedCodes.has(rawCodes[i])) {
        pushPair(rawCodes[i], rawNames[i] || "");
      }
    }
  }

  return out;
}

export interface His01OpenPreOrderItem {
  finding_id?: number;
  item_code?: string;
  item_name?: string;
  severity?: string;
  rule_id?: number | null;
  rule_code?: string;
  rule_name?: string;
  rule_memo?: string;
}

export interface His01SnapshotLike {
  Result?: number;
  Rule?: string;
  RuleName?: string;
  WordID?: string;
  Msg?: string;
  Message?: string;
  CanDischarge?: boolean | null;
  BlockingItems?: string[];
  AdmitTime?: string;
  OutTime?: string;
  StayDays?: number | null;
  MaxChargeDate?: string;
  OpenPreOrderCount?: number;
  OpenPreOrderItems?: His01OpenPreOrderItem[];
  ResultList?: His01ResultItem[];
}

export interface His01RowLike {
  _rowKey: string;
  Code?: string;
  ItemCode?: string;
  Name?: string;
  ItemName?: string;
  Result?: number;
  Rule?: string;
  RuleName?: string;
  WordID?: string;
  Message?: string;
  InsurMemo?: string;
  PayMoney?: string;
  Price?: string | number;
  Amount?: string | number;
  ViolationAmount?: string;
}

export interface His01DateRange {
  label: string;
  start: string;
  end: string;
  count: number;
  unit: string;
  tone: "red" | "amber";
  dates: string[];
}

export interface His01GateItem {
  id: string;
  severity: "block" | "warn";
  name: string;
  code?: string;
  badgeExtra?: string;
  summary: string;
  metaLine?: string;
  ranges: His01DateRange[];
  extraNotes?: string[];
  tipCallout?: string;
  exemptionNote?: string;
  policyMemo?: string;
  rawTrace?: string;
  actionTip?: string;
  priceCents?: number;
  qty?: number;
  unitPriceCents?: number;
  ruleCode?: string;
  ruleName?: string;
  rules?: HisPopupRuleRef[];
  groupId: string;
  groupTitle: string;
}

export interface His01GateGroup {
  id: string;
  title: string;
  ruleCode: string;
  ruleCodes?: string[];
  severity: "block" | "warn";
  actionLabel: string;
  actionKind: "workbench" | "his";
  desc: string;
  groupTip?: string;
  items: His01GateItem[];
}

export interface His01PassedItem {
  group: string;
  label: string;
}

export interface His01Period {
  admit: string;
  out: string;
  days: number | null;
  warnHint: string;
}

export interface His01ViewModel {
  statusKind: "block" | "warn" | "pass";
  statusLabel: string;
  period: His01Period | null;
  groups: His01GateGroup[];
  allItems: His01GateItem[];
  passedItems: His01PassedItem[];
  blockCount: number;
  warnCount: number;
  totalAmtCents: number;
}

const GROUP_ORDER: Array<{
  id: "flow" | "preorder" | "price" | "clinical" | "fee";
  title: string;
  actionLabel: string;
  actionKind: "workbench" | "his";
  desc: string;
}> = [
  {
    id: "flow",
    title: "审核流程门禁",
    actionLabel: "去智医审工作台办理",
    actionKind: "workbench",
    desc: "完成科室预出院前费用审核后，硬门禁状态将自动变为通过。"
  },
  {
    id: "preorder",
    title: "未清零事前开单拦截",
    actionLabel: "去工作台「事前开单拦截」核销",
    actionKind: "workbench",
    desc: "出院预审硬门禁要求先处理完毕所有待处理的事前开单拦截记录。"
  },
  {
    id: "price",
    title: "物价固定费用合规",
    actionLabel: "去 HIS 补退费 / 核对出院时间",
    actionKind: "his",
    desc: "按「计入不计出」逐日核验住院床位费、护理费、诊查费与血糖监测。"
  },
  {
    id: "clinical",
    title: "临床监控与知情同意",
    actionLabel: "补签告知书 / 补充临床记录",
    actionKind: "his",
    desc: "核查重点监控药品使用、大型检查/输血知情同意书及重复住院审批情况。"
  },
  {
    id: "fee",
    title: "违规费用明细项目",
    actionLabel: "去 HIS 退费或转自费",
    actionKind: "his",
    desc: "以下已计费项目不满足医保限定支付条件，须调整支付属性或退费。"
  }
];

function toNum(raw: string | number | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

function getRowAmountCents(r: His01RowLike): number {
  const explicit = toNum(r.PayMoney ?? r.ViolationAmount);
  if (explicit !== null) return Math.round(explicit * 100);
  const price = toNum(r.Price);
  const qty = toNum(r.Amount);
  if (price !== null && qty !== null) return Math.round(price * qty * 100);
  return 0;
}

function dayDiffBetweenDates(d1: string, d2: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d1) || !/^\d{4}-\d{2}-\d{2}$/.test(d2)) return null;
  const t1 = Date.parse(`${d1}T00:00:00Z`);
  const t2 = Date.parse(`${d2}T00:00:00Z`);
  if (!Number.isFinite(t1) || !Number.isFinite(t2)) return null;
  return Math.round((t2 - t1) / 86400000);
}

export interface ParsedFixedStayResult {
  ranges: His01DateRange[];
  extraNotes: string[];
  badgeExtra: string;
  tipCallout: string;
  summary: string;
}

function parseQty(raw: string): number {
  const n = Number(String(raw ?? "").trim());
  return Number.isFinite(n) && n > 0 ? n : 1;
}

function roundQty(n: number): number {
  return Math.round(n * 100) / 100;
}

export function parseFixedStayRanges(
  detail: string,
  termName: string,
  outTimeShort?: string
): ParsedFixedStayResult {
  const cleaned = String(detail || "")
    .trim()
    .replace(/^(?:床位|护理|诊查|诊察|医疗废物处置)费异常[：:]\s*/, "");

  const parts = cleaned
    .split("；")
    .map((s) => s.trim())
    .filter(Boolean);

  const buckets = new Map<
    string,
    {
      label: string;
      unit: string;
      tone: "red" | "amber";
      dateQty: Map<string, number>;
      extraCount: number;
      minDate: string;
      maxDate: string;
    }
  >();
  const extraNotes: string[] = [];

  const getBucket = (label: string, unit: string, tone: "red" | "amber") => {
    const key = `${label}|${unit}|${tone}`;
    let b = buckets.get(key);
    if (!b) {
      b = {
        label,
        unit,
        tone,
        dateQty: new Map<string, number>(),
        extraCount: 0,
        minDate: "",
        maxDate: ""
      };
      buckets.set(key, b);
    }
    return b;
  };

  const touchBounds = (b: { minDate: string; maxDate: string }, d: string) => {
    if (!b.minDate || d < b.minDate) b.minDate = d;
    if (!b.maxDate || d > b.maxDate) b.maxDate = d;
  };

  const addEntry = (label: string, date: string, unit: string, tone: "red" | "amber", qty: number) => {
    const b = getBucket(label, unit, tone);
    b.dateQty.set(date, roundQty((b.dateQty.get(date) ?? 0) + qty));
    touchBounds(b, date);
  };

  const addCompressedRange = (
    label: string,
    start: string,
    end: string,
    qty: number,
    unit: string,
    tone: "red" | "amber"
  ) => {
    const b = getBucket(label, unit, tone);
    touchBounds(b, start);
    touchBounds(b, end);
    const diff = dayDiffBetweenDates(start, end);
    if (diff !== null && diff >= 0 && diff <= 500 && diff + 1 === qty) {
      const baseMs = Date.parse(`${start}T00:00:00Z`);
      for (let i = 0; i <= diff; i += 1) {
        const iso = new Date(baseMs + i * 86400000).toISOString().slice(0, 10);
        b.dateQty.set(iso, roundQty((b.dateQty.get(iso) ?? 0) + 1));
      }
    } else {
      b.extraCount = roundQty(b.extraCount + qty);
    }
  };

  for (const part of parts) {
    let m = part.match(/^出院后\[(\d{4}-\d{2}-\d{2})\]多收费\[([^\]]+)\](日|小时)$/);
    if (m) {
      addEntry("出院后多收费", m[1], m[3], "red", parseQty(m[2]));
      continue;
    }
    m = part.match(/^入科前\[(\d{4}-\d{2}-\d{2})\]多收费\[([^\]]+)\](日|小时)$/);
    if (m) {
      addEntry("入科前多收费", m[1], m[3], "red", parseQty(m[2]));
      continue;
    }
    m = part.match(/^\[(\d{4}-\d{2}-\d{2})\]出院日多收费\[([^\]]+)\](日|小时)$/);
    if (m) {
      addEntry("出院日多收费", m[1], m[3], "red", parseQty(m[2]));
      continue;
    }
    m = part.match(/^\[(\d{4}-\d{2}-\d{2})\]多收费\[([^\]]+)\](日|小时)$/);
    if (m) {
      addEntry("住院期间多收费", m[1], m[3], "red", parseQty(m[2]));
      continue;
    }
    m = part.match(/^\[(\d{4}-\d{2}-\d{2})\]少收费\[([^\]]+)\](日|小时)$/);
    if (m) {
      addEntry("少收费", m[1], m[3], "amber", parseQty(m[2]));
      continue;
    }
    m = part.match(/^\[(\d{4}-\d{2}-\d{2})~(\d{4}-\d{2}-\d{2})\]连续(\d+(?:\.\d+)?)(日|小时)少收费$/);
    if (m) {
      addCompressedRange("少收费", m[1], m[2], parseQty(m[3]), m[4], "amber");
      continue;
    }
    extraNotes.push(part);
  }

  const ranges: His01DateRange[] = [];
  for (const b of buckets.values()) {
    const dates = Array.from(b.dateQty.keys()).sort();
    const totalCount = roundQty(
      Array.from(b.dateQty.values()).reduce((acc, v) => acc + v, 0) + b.extraCount
    );
    ranges.push({
      label: b.label,
      start: b.minDate || dates[0] || "",
      end: b.maxDate || dates[dates.length - 1] || "",
      count: totalCount,
      unit: b.unit,
      tone: b.tone,
      dates
    });
  }

  const feeLabel = termName.replace(/^物价-/, "").replace(/合规$/, "") || "固定费用";
  const postOver = ranges.find((r) => r.label === "出院后多收费");
  const primaryRange = postOver || ranges[0];

  let badgeExtra = "";
  if (ranges.length === 1 && primaryRange) {
    const shortLbl = primaryRange.label.replace(/收费$/, "收");
    badgeExtra = `${shortLbl} ${primaryRange.count} ${primaryRange.unit}`;
  } else if (ranges.length > 1) {
    badgeExtra = ranges
      .slice(0, 2)
      .map((r) => `${r.label.replace(/收费$/, "收")} ${r.count}${r.unit}`)
      .join(" · ");
  }

  let summary = cleaned || `${feeLabel}计费异常`;
  if (ranges.length > 0) {
    const descParts = ranges.map((r) =>
      r.start === r.end
        ? `${r.start} ${r.label} ${r.count} ${r.unit}`
        : `${r.label}累计 ${r.count} ${r.unit}`
    );
    if (extraNotes.length > 0) descParts.push(extraNotes.join("；"));
    summary = `${feeLabel}异常：${descParts.join("；")}`;
  } else if (extraNotes.length > 0) {
    summary = `${feeLabel}异常：${extraNotes.join("；")}`;
  }

  const tipCallout =
    postOver && postOver.count >= 3
      ? `检测到多日「出院后多收费」，请优先核对 HIS 预出院时间${outTimeShort ? `（当前传入 ${outTimeShort}）` : ""}是否正确`
      : "";

  return { ranges, extraNotes, badgeExtra, tipCallout, summary };
}

function classifyPassedGroup(field: string, termName: string): string {
  if (field === "CX01Amt" || termName.includes("核查")) return "重点监控药核查";
  if (field === "NoteCheckAmt" || termName.includes("告知书")) return "知情同意书检查";
  if (field === "OutAmount" || field === "A100_1" || termName.includes("物价-")) return "物价固定费用合规";
  if (field === "POutState" || field === "OutSettlement" || field === "OutDepartment") return "审核流程门禁";
  return "其他核验项";
}

function cleanPassedLabel(termName: string, field: string): string {
  const t = String(termName || field || "校验项").trim();
  if (t.startsWith("核查") && t.length > 2) return t.slice(2);
  return t;
}

function classifyLeafGroupId(
  field: string,
  termName: string,
  termCode: string
): "flow" | "price" | "clinical" {
  if (
    field === "POutState" ||
    field === "OutSettlement" ||
    field === "OutDepartment" ||
    termCode.startsWith("GATE_1010_POUT")
  ) {
    return "flow";
  }
  if (
    field === "OutAmount" ||
    field === "A100_1" ||
    termName.startsWith("物价-") ||
    termName.includes("血糖监测")
  ) {
    return "price";
  }
  if (
    field === "CX01Amt" ||
    field === "NoteCheckAmt" ||
    field.startsWith("InpRepeat") ||
    termName.includes("告知书") ||
    termName.includes("监控药") ||
    termName.includes("重复住院")
  ) {
    return "clinical";
  }
  return "flow";
}

function defaultActionTip(groupId: "flow" | "preorder" | "price" | "clinical" | "fee", ranges: His01DateRange[]): string {
  if (groupId === "flow") return "需在工作台办理";
  if (groupId === "preorder") return "重验或登记通过";
  if (groupId === "price") {
    if (ranges.some((r) => r.label === "少收费")) return "HIS 补费";
    return "HIS 核对/退费";
  }
  if (groupId === "clinical") return "HIS 补签/核对";
  return "退费或转自费";
}

export function buildHis01ViewModel(
  snapshot: His01SnapshotLike | null,
  abnormalRows: His01RowLike[],
  formatSingleClause: (rawClause: string, termName?: string, field?: string) => string
): His01ViewModel {
  const isHardBlocked =
    snapshot?.Result === 0 ||
    snapshot?.CanDischarge === false ||
    abnormalRows.some((r) => r.Result === 0);
  const isPass =
    !isHardBlocked && snapshot?.Result === 1 && abnormalRows.length === 0;

  const statusKind: "block" | "warn" | "pass" = isHardBlocked
    ? "block"
    : isPass
      ? "pass"
      : "warn";
  const statusLabel =
    statusKind === "block"
      ? "禁止办理出院"
      : statusKind === "pass"
        ? "通过预出院"
        : "警示提醒";

  // Period header
  const admit = String(snapshot?.AdmitTime || "").trim();
  const out = String(snapshot?.OutTime || "").trim();
  const maxChargeDate = String(snapshot?.MaxChargeDate || "").trim();
  let period: His01Period | null = null;
  if (admit || out) {
    let days: number | null =
      typeof snapshot?.StayDays === "number" && Number.isFinite(snapshot.StayDays)
        ? snapshot.StayDays
        : null;
    if (days === null && admit.length >= 10 && out.length >= 10) {
      const dd = dayDiffBetweenDates(admit.slice(0, 10), out.slice(0, 10));
      if (dd !== null && dd >= 0) days = Math.max(1, dd);
    }
    let warnHint = "";
    if (maxChargeDate && out.length >= 10) {
      const outDate = out.slice(0, 10);
      const delta = dayDiffBetweenDates(outDate, maxChargeDate);
      if (delta !== null && delta >= 3) {
        warnHint = `账单最晚计费至 ${maxChargeDate}，与预出院时间相差 ${delta} 天`;
      }
    }
    period = { admit, out, days, warnHint };
  }

  const bucketItems: Record<"flow" | "preorder" | "price" | "clinical" | "fee", His01GateItem[]> = {
    flow: [],
    preorder: [],
    price: [],
    clinical: [],
    fee: []
  };
  const bucketRuleCode: Record<string, string> = {};
  const passedItems: His01PassedItem[] = [];
  const seenItemSig = new Set<string>();
  const seenPassedSig = new Set<string>();

  const resultList = Array.isArray(snapshot?.ResultList) ? snapshot.ResultList : [];

  const pushPassed = (field: string, termName: string) => {
    const group = classifyPassedGroup(field, termName);
    const label = cleanPassedLabel(termName, field);
    const sig = `${group}|${label}`;
    if (!seenPassedSig.has(sig)) {
      seenPassedSig.add(sig);
      passedItems.push({ group, label });
    }
  };

  for (let rIdx = 0; rIdx < abnormalRows.length; rIdx += 1) {
    const r = abnormalRows[rIdx];
    const itemCode = String(r.ItemCode || r.Code || "").trim();
    const rowSev: "block" | "warn" = r.Result === 0 ? "block" : "warn";
    const rowRuleCode = String(r.Rule || "").trim();

    if (itemCode.startsWith("IFACE_") || itemCode === "ENCOUNTER") {
      const matchedRes = resultList.find(
        (it) =>
          (!rowRuleCode || String(it.rule_code || "").trim() === rowRuleCode) &&
          String(it.item_code || "").trim() === itemCode
      );
      const itemRules = parseRulePairs(
        rowRuleCode || matchedRes?.rule_code,
        r.RuleName || matchedRes?.rule_name,
        resultList,
        itemCode
      );
      const itemRuleCode = itemRules[0]?.code || rowRuleCode || String(matchedRes?.rule_code || "").trim();
      const itemRuleName = itemRules[0]?.name || String(matchedRes?.rule_name || r.RuleName || "").trim();
      const root = matchedRes?.eval_trace?.trace;

      if (root) {
        const beforeCount =
          bucketItems.flow.length + bucketItems.price.length + bucketItems.clinical.length;

        const walk = (node: His01EvalTraceNode | undefined, extraExemption?: string) => {
          if (!node) return;
          const children = Array.isArray(node.children) ? node.children : [];

          if (children.length === 0) {
            const resUpper = String(node.result || "").toUpperCase();
            const field = String(node.field || "").trim();
            const termCode = String(node.term_code || "").trim();
            const termName = String(node.term_name || field || termCode || "规则项").trim();
            const rawDetail = String(node.detail || "").trim();

            if (resUpper === "TRUE") {
              pushPassed(field, termName);
              return;
            }
            if (resUpper !== "FALSE") return;

            const sig = `${rowRuleCode}|${termCode}|${termName}|${field}`;
            if (seenItemSig.has(sig)) return;
            seenItemSig.add(sig);

            const groupId = classifyLeafGroupId(field, termName, termCode);
            const groupMeta = GROUP_ORDER.find((g) => g.id === groupId)!;
            if (!bucketRuleCode[groupId] && rowRuleCode) bucketRuleCode[groupId] = rowRuleCode;

            let summary =
              getNodeDisplayCn(node) || formatSingleClause(rawDetail, termName, field) || "未通过校验";
            let ranges: His01DateRange[] = [];
            let extraNotes: string[] = [];
            let badgeExtra = "";
            let tipCallout = "";
            if (field === "OutAmount" && /异常[：:]/.test(rawDetail)) {
              const parsed = parseFixedStayRanges(rawDetail, termName, out);
              ranges = parsed.ranges;
              extraNotes = parsed.extraNotes;
              badgeExtra = parsed.badgeExtra;
              tipCallout = parsed.tipCallout;
              summary = parsed.summary;
            }

            const policyMemo = String(r.InsurMemo || matchedRes?.insur_memo || "").trim();
            bucketItems[groupId].push({
              id: `iface-${rIdx}-${termCode || termName}-${bucketItems[groupId].length}`,
              severity: rowSev,
              name: termName,
              badgeExtra: badgeExtra || undefined,
              summary,
              ranges,
              extraNotes: extraNotes.length > 0 ? extraNotes : undefined,
              tipCallout: tipCallout || undefined,
              exemptionNote: extraExemption || node.exemption_note_cn || undefined,
              policyMemo: policyMemo || undefined,
              rawTrace: rawDetail
                ? `字段 ${field || "-"}${termCode ? ` (${termCode})` : ""}：${rawDetail.length > 260 ? `${rawDetail.slice(0, 260)}...` : rawDetail}`
                : undefined,
              actionTip: defaultActionTip(groupId, ranges),
              ruleCode: itemRuleCode || undefined,
              ruleName: itemRuleName || undefined,
              rules: itemRules.length > 0 ? itemRules : undefined,
              groupId,
              groupTitle: groupMeta.title
            });
            return;
          }

          // Special de-noising: Or branch combining PatDeptType exemption + OutAmount check
          if (node.node_type === "Or" && String(node.result || "").toUpperCase() !== "TRUE") {
            const hasPatDeptExemption = children.some(
              (c) => String(c.field || "").trim() === "PatDeptType" && String(c.result || "").toUpperCase() !== "TRUE"
            );
            const hasOutAmount = children.some((c) => String(c.field || "").trim() === "OutAmount");
            if (hasPatDeptExemption && hasOutAmount) {
              const deptNode = children.find((c) => String(c.field || "").trim() === "PatDeptType");
              const note = formatExemptionNoteCn(deptNode, { withFilterPrefix: true });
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

        walk(root);

        const afterCount =
          bucketItems.flow.length + bucketItems.price.length + bucketItems.clinical.length;
        if (afterCount > beforeCount) continue;
      }

      // Fallback for IFACE_* without eval_trace (e.g. HIS_FETCH_DEGRADED / EMPTY_ITEMS_GUARD)
      const fallbackGroup: "flow" | "price" =
        rowRuleCode === "HIS_FETCH_DEGRADED" || rowRuleCode === "EMPTY_ITEMS_GUARD"
          ? "flow"
          : "flow";
      const gMeta = GROUP_ORDER.find((g) => g.id === fallbackGroup)!;
      if (!bucketRuleCode[fallbackGroup] && rowRuleCode) {
        bucketRuleCode[fallbackGroup] = rowRuleCode;
      }
      bucketItems[fallbackGroup].push({
        id: `iface-fb-${rIdx}-${r._rowKey}`,
        severity: rowSev,
        name: String(r.RuleName || r.Name || r.ItemName || "出院审核门禁"),
        summary: formatSingleClause(String(r.Message || r.RuleName || "未通过出院硬门禁")),
        ranges: [],
        policyMemo: String(r.InsurMemo || matchedRes?.insur_memo || "").trim() || undefined,
        rawTrace: r.Message ? String(r.Message) : undefined,
        actionTip:
          rowRuleCode === "HIS_FETCH_DEGRADED" || rowRuleCode === "EMPTY_ITEMS_GUARD"
            ? "检查 HIS 连接后重试"
            : "请核查后重试",
        ruleCode: itemRuleCode || undefined,
        ruleName: itemRuleName || undefined,
        rules: itemRules.length > 0 ? itemRules : undefined,
        groupId: fallbackGroup,
        groupTitle: gMeta.title
      });
      continue;
    }

    // Non-IFACE concrete fee item
    const feeMeta = GROUP_ORDER.find((g) => g.id === "fee")!;
    if (!bucketRuleCode.fee && rowRuleCode) bucketRuleCode.fee = rowRuleCode;
    const matchedFeeRes = resultList.find(
      (it) =>
        (!rowRuleCode || String(it.rule_code || "").trim() === rowRuleCode) &&
        String(it.item_code || "").trim() === itemCode
    );
    const feeRules = parseRulePairs(
      rowRuleCode || matchedFeeRes?.rule_code,
      r.RuleName || matchedFeeRes?.rule_name,
      resultList,
      itemCode
    );
    const feeRuleCode = feeRules[0]?.code || rowRuleCode || String(matchedFeeRes?.rule_code || "").trim();
    const feeRuleName = feeRules[0]?.name || String(matchedFeeRes?.rule_name || r.RuleName || "").trim();
    const priceCents = getRowAmountCents(r);
    const qtyNum = toNum(r.Amount);
    const unitNum = toNum(r.Price);
    bucketItems.fee.push({
      id: `fee-${rIdx}-${r._rowKey}`,
      severity: rowSev,
      name: String(r.Name || r.ItemName || itemCode || "费用项目"),
      code: itemCode || undefined,
      summary: formatSingleClause(String(r.Message || r.RuleName || r.WordID || "违反医保合规规则")),
      ranges: [],
      policyMemo: String(r.InsurMemo || matchedFeeRes?.insur_memo || "").trim() || undefined,
      rawTrace: r.Message ? String(r.Message) : undefined,
      actionTip: "退费或转自费",
      priceCents: priceCents > 0 ? priceCents : undefined,
      qty: qtyNum !== null && qtyNum > 0 ? qtyNum : undefined,
      unitPriceCents: unitNum !== null && unitNum > 0 ? Math.round(unitNum * 100) : undefined,
      ruleCode: feeRuleCode || undefined,
      ruleName: feeRuleName || undefined,
      rules: feeRules.length > 0 ? feeRules : undefined,
      groupId: "fee",
      groupTitle: feeMeta.title
    });
  }

  // Open pre_order findings from snapshot enrichment
  const openPoItems = Array.isArray(snapshot?.OpenPreOrderItems)
    ? snapshot.OpenPreOrderItems
    : [];
  if (openPoItems.length > 0) {
    const poMeta = GROUP_ORDER.find((g) => g.id === "preorder")!;
    openPoItems.forEach((po, idx) => {
      const poSev: "block" | "warn" = po.severity === "block" || po.severity === "violation" ? "block" : "block";
      const poRuleCode = String(po.rule_code || "").trim() || "GATE_PRE_ORDER";
      const poRuleName = String(po.rule_name || "").trim() || "未清零事前开单拦截";
      if (!bucketRuleCode.preorder) bucketRuleCode.preorder = poRuleCode;
      bucketItems.preorder.push({
        id: `po-${po.finding_id ?? idx}`,
        severity: poSev,
        name: String(po.item_name || po.item_code || "事前开单拦截项"),
        code: po.item_code ? String(po.item_code) : undefined,
        summary: String(po.rule_memo || "尚有未处理的事前开单拦截记录"),
        ranges: [],
        actionTip: "重验或登记通过",
        ruleCode: poRuleCode,
        ruleName: poRuleName,
        rules: [{ code: poRuleCode, name: poRuleName }],
        groupId: "preorder",
        groupTitle: poMeta.title
      });
    });
  }

  const groups: His01GateGroup[] = [];
  for (const meta of GROUP_ORDER) {
    const items = bucketItems[meta.id];
    if (items.length === 0) continue;
    const grpSev: "block" | "warn" = items.some((x) => x.severity === "block") ? "block" : "warn";
    const groupTip = items.find((x) => x.tipCallout)?.tipCallout;
    const ruleCodeSet = new Set<string>();
    for (const it of items) {
      if (Array.isArray(it.rules) && it.rules.length > 0) {
        for (const rf of it.rules) {
          if (rf.code) ruleCodeSet.add(rf.code);
        }
      } else if (it.ruleCode) {
        ruleCodeSet.add(it.ruleCode);
      }
    }
    const ruleCodes =
      ruleCodeSet.size > 0 ? Array.from(ruleCodeSet) : [bucketRuleCode[meta.id] || "1010"];
    groups.push({
      id: meta.id,
      title: meta.title,
      ruleCode: ruleCodes[0] || bucketRuleCode[meta.id] || "1010",
      ruleCodes,
      severity: grpSev,
      actionLabel: meta.actionLabel,
      actionKind: meta.actionKind,
      desc: meta.desc,
      groupTip,
      items
    });
  }

  const allItems = groups.flatMap((g) => g.items);
  const blockCount = allItems.filter((x) => x.severity === "block").length;
  const warnCount = allItems.filter((x) => x.severity === "warn").length;
  const totalAmtCents = allItems.reduce((acc, x) => acc + (x.priceCents || 0), 0);

  return {
    statusKind,
    statusLabel,
    period,
    groups,
    allItems,
    passedItems,
    blockCount,
    warnCount,
    totalAmtCents
  };
}
