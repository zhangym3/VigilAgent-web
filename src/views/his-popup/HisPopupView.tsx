import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";

export type HisPopupRouteName = "HIS01" | "HIS02" | "HIS03" | "HIS99";

export interface HisPopupRouteParams {
  route: HisPopupRouteName;
  fnCode: string;
  busiNo: string;
  ticket: string;
}

interface PopupDetailItem {
  ID?: string;
  No?: string | number;
  Code?: string;
  ItemCode?: string;
  FeeItemID?: string;
  Name?: string;
  ItemName?: string;
  PayType?: string;
  payType?: string;
  PayTypeFlag?: string;
  SelfPay?: string | number;
  SelfPayFlag?: string;
  SysSelfPay?: number;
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

interface EvalTraceNode {
  node_type?: string;
  result?: string;
  term_code?: string | null;
  term_name?: string | null;
  field?: string | null;
  detail?: string | null;
  children?: EvalTraceNode[];
}

interface PopupResultItem {
  rule_id?: number | null;
  rule_code?: string | null;
  rule_name?: string | null;
  severity?: string | null;
  item_code?: string | null;
  item_name?: string | null;
  rule_memo?: string | null;
  eval_trace?: {
    trace?: EvalTraceNode;
    failed_terms?: string[];
  } | null;
}

interface PopupSnapshot {
  Code?: number;
  Result?: number;
  Rule?: string;
  RuleName?: string;
  WordID?: string;
  Msg?: string;
  Message?: string;
  BusiNo?: string;
  FNCode?: string;
  InterName?: string;
  OrgCode?: string;
  VisitNo?: string;
  PatName?: string;
  PatDept?: string;
  PatSex?: string;
  PatAge?: string;
  OperID?: string;
  OperName?: string;
  OperDeptID?: string;
  OperDeptName?: string;
  Scene?: string;
  Decision?: string;
  CanDischarge?: boolean | null;
  BlockingItems?: string[];
  HitCount?: number;
  Detail?: PopupDetailItem[];
  ResultList?: PopupResultItem[];
}

interface EditableRow extends PopupDetailItem {
  _rowKey: string;
  _selfPay: boolean;
  _reason: string;
}

interface RuleGroup {
  key: string;
  result: number;
  ruleCode: string;
  ruleName: string;
  wordId: string;
  humanReason: string;
  rawMessage: string;
  policyMemo: string;
  items: EditableRow[];
  totalCents: number;
}

interface HostBridgeWindow extends Window {
  cSharpEvent?: {
    setCallMessage?: (payload: string) => void;
  };
}

const QUICK_REASONS = ["病情需要", "维持治疗", "急诊抢救", "患者知情要求"];
const GROUP_COLLAPSE_LIMIT = 4;

type SeverityKey = "all" | "block" | "selfPay" | "warn" | "info";

function getSeverityBucket(result: number | undefined): Exclude<SeverityKey, "all"> {
  if (result === 0) return "block";
  if (result === 3 || result === 8) return "selfPay";
  if (result === 4) return "info";
  return "warn";
}

function getResultBadge(result: number | undefined): {
  label: string;
  order: number;
  bg: string;
  color: string;
  border: string;
  accent: string;
  softBg: string;
} {
  if (result === 0) {
    return {
      label: "禁用",
      order: 0,
      bg: "#FEE2E2",
      color: "#B91C1C",
      border: "#FCA5A5",
      accent: "#DC2626",
      softBg: "#FFF5F5"
    };
  }
  if (result === 3 || result === 8) {
    return {
      label: "自费",
      order: 1,
      bg: "#EDE9FE",
      color: "#6D28D9",
      border: "#C4B5FD",
      accent: "#7C3AED",
      softBg: "#F5F3FF"
    };
  }
  if (result === 4) {
    return {
      label: "告知",
      order: 3,
      bg: "#DBEAFE",
      color: "#1D4ED8",
      border: "#93C5FD",
      accent: "#2563EB",
      softBg: "#EFF6FF"
    };
  }
  if (result === 1) {
    return {
      label: "通过",
      order: 4,
      bg: "#ECFDF5",
      color: "#047857",
      border: "#A7F3D0",
      accent: "#059669",
      softBg: "#F0FDF4"
    };
  }
  return {
    label: "警示",
    order: 2,
    bg: "#FEF3C7",
    color: "#B45309",
    border: "#FCD34D",
    accent: "#D97706",
    softBg: "#FFFBEB"
  };
}

function formatPayType(payType: string | undefined): string | null {
  const s = String(payType || "").trim();
  if (!s) return null;
  // Numeric codes from HIS `PayType` (e.g. "3" fallback when SelfPayFlag="1") are ambiguous and must NOT be mislabeled as "丙类"
  if (s.includes("甲") || s.includes("乙") || s.includes("丙")) return s;
  return null;
}

function initialSelfPay(it: PopupDetailItem): boolean {
  return it.Result === 3 || it.Result === 8 || it.SysSelfPay === 1;
}

function isHis03ExemptHerbBlock(route: HisPopupRouteName, r: EditableRow): boolean {
  if (route !== "HIS03") return false;
  const word = r.WordID || r.Rule || r.RuleName || r.Name || "";
  return word.includes("中药饮片单味不支付");
}

function toNum(raw: string | number | undefined): number | null {
  if (raw === undefined || raw === null || raw === "") return null;
  const n = Number(String(raw).trim());
  return Number.isFinite(n) ? n : null;
}

function formatTrimNum(n: number): string {
  if (Number.isInteger(n)) return String(n);
  return n.toFixed(4).replace(/\.?0+$/, "");
}

function getRowAmountCents(r: EditableRow): number {
  const explicit = toNum(r.PayMoney ?? r.ViolationAmount);
  if (explicit !== null) return Math.round(explicit * 100);
  const price = toNum(r.Price);
  const qty = toNum(r.Amount);
  if (price !== null && qty !== null) return Math.round(price * qty * 100);
  return 0;
}

function fmtYuan(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  return `${sign}¥${(abs / 100).toFixed(2)}`;
}

function fmtUnitPrice(raw: string | number | undefined): string | null {
  const n = toNum(raw);
  if (n === null || n <= 0) return null;
  const fixed4 = n.toFixed(4);
  if (fixed4.endsWith("00")) return `¥${n.toFixed(2)}`;
  return `¥${fixed4.replace(/0+$/, "")}`;
}

function formatSingleClause(rawClause: string, termName?: string, field?: string): string {
  let clause = String(rawClause || "").trim();
  if (!clause) return "";

  const effTerm = String(termName || "").trim();
  const effField = String(field || "").trim();

  // Strip leading "termName：" prefix only when it is not wrapped inside `（实测：...）`
  let body = clause;
  const colonIdx = clause.indexOf("：");
  const openParenIdx = clause.search(/[（(]/);
  let prefixTerm = effTerm;
  const hasTopLevelPrefix = colonIdx > 0 && colonIdx < 24 && (openParenIdx === -1 || colonIdx < openParenIdx);
  if (hasTopLevelPrefix) {
    const maybePrefix = clause.slice(0, colonIdx).trim();
    if (!prefixTerm) prefixTerm = maybePrefix;
    body = clause.slice(colonIdx + 1).trim();
  }

  // Friendly translations for pre-discharge / settlement / transfer state gates
  if (
    (effField === "POutState" || prefixTerm.includes("完成预出院前费用审核") || clause.includes("完成预出院前费用审核")) &&
    /actual\s*=\s*['"]?1['"]?\s*等于\s*['"]?2['"]?/i.test(body)
  ) {
    return "住院科室尚未完成预出院前费用审核";
  }
  if (
    (effField === "OutSettlement" || prefixTerm.includes("出院结算")) &&
    /actual\s*=\s*['"]?1['"]?/i.test(body)
  ) {
    return "尚未完成出院结算审核";
  }
  if (
    (effField === "OutDepartment" || prefixTerm.includes("转科前费用审核")) &&
    /actual\s*=\s*['"]?1['"]?/i.test(body)
  ) {
    return "尚未完成转科前费用审核";
  }

  // Strip redundant "物价-护理费合规：护理费异常：..." prefix
  if (/^物价-(?:护理|诊查|诊察|床位|医疗废物处置)费合规$/.test(prefixTerm) && /^(?:护理|诊查|诊察|床位|医疗废物处置)费异常/.test(body)) {
    return body;
  }

  // Pattern: actual=Decimal('4.0000') 小于等于 '1'
  const aggMatch = body.match(/actual\s*=\s*(?:Decimal\()?['"]?([\d.]+)['"]?\)?\s*(小于等于|小于|大于等于|大于|等于)\s*['"]?([\d.]+)['"]?/i);
  if (aggMatch) {
    const actualVal = Number(aggMatch[1]);
    const op = aggMatch[2];
    const limitVal = Number(aggMatch[3]);
    const actStr = Number.isFinite(actualVal) ? formatTrimNum(actualVal) : aggMatch[1];
    const limStr = Number.isFinite(limitVal) ? formatTrimNum(limitVal) : aggMatch[3];
    const formatted =
      op === "小于等于" || op === "小于"
        ? `实测 ${actStr}，超出规则上限 ${limStr}`
        : `实测 ${actStr}，不符合要求（需${op} ${limStr}）`;
    return prefixTerm && hasTopLevelPrefix ? `${prefixTerm}：${formatted}` : formatted;
  }

  // Pattern: matched=False pattern='高磷血症|高磷酸盐血症'
  const diagMatch = body.match(/matched\s*=\s*False\s+pattern\s*=\s*['"]([^'"]+)['"]/i);
  if (diagMatch) {
    const terms = diagMatch[1].split("|").map((s) => s.trim()).filter(Boolean).slice(0, 4);
    if (terms.length > 0) {
      return `当前诊断未命中限定指征：${terms.join(" / ")}`;
    }
  }

  return clause;
}

function formatCompoundMessage(raw: string): string {
  const txt = String(raw || "").trim();
  if (!txt) return "";
  const m = txt.match(/^(.*?)[（(]实测[：:]\s*(.*)[）)]$/s);
  if (m) {
    const head = m[1].trim();
    const inner = m[2].trim();
    const parts = inner
      .split("；")
      .map((p) => formatSingleClause(p))
      .filter(Boolean);
    if (parts.length > 0) {
      return head ? `${head}（${parts.join("；")}）` : parts.join("；");
    }
  }
  return formatSingleClause(txt);
}

function formatClinicalReason(r: PopupDetailItem): string {
  const raw = String(r.Message || r.RuleName || r.WordID || "").trim();
  if (!raw) return "触发医保合规规则校验";

  // Compound message with multiple `；`-separated clauses inside `（实测：...）`
  const compoundMatch = raw.match(/[（(]实测[：:]\s*(.*)[）)]$/s);
  if (compoundMatch && compoundMatch[1].includes("；")) {
    const parts = compoundMatch[1]
      .split("；")
      .map((p) => formatSingleClause(p))
      .filter(Boolean);
    if (parts.length > 0) {
      return parts.join("；");
    }
  }

  // Single-clause formatting
  const single = formatSingleClause(raw);
  if (single && single !== raw) return single;

  // Strip verbose parenthetical Decimal technical details if preceded by readable Chinese summary
  const cleaned = raw.replace(/[（(]实测[：:]\s*[^）)]*Decimal\([^)]*\)[^）)]*[）)]/g, "").trim();
  return cleaned || raw;
}

function extractFailedTraceLeaves(
  snapshot: PopupSnapshot | null,
  row: PopupDetailItem
): Array<{ termName: string; detail: string; field: string; termCode: string }> {
  const list = Array.isArray(snapshot?.ResultList) ? snapshot.ResultList : [];
  if (list.length === 0) return [];
  const rowRule = String(row.Rule || "").trim();
  const rowItem = String(row.ItemCode || row.Code || "").trim();
  const matched = list.find(
    (it) =>
      (!rowRule || String(it.rule_code || "").trim() === rowRule) &&
      (!rowItem || String(it.item_code || "").trim() === rowItem)
  );
  const root = matched?.eval_trace?.trace;
  if (!root) return [];

  const out: Array<{ termName: string; detail: string; field: string; termCode: string }> = [];
  const seen = new Set<string>();
  const walk = (node: EvalTraceNode | undefined) => {
    if (!node) return;
    const children = Array.isArray(node.children) ? node.children : [];
    if (children.length === 0) {
      if (String(node.result || "").toUpperCase() === "FALSE") {
        const termName = String(node.term_name || node.field || node.term_code || "规则项").trim();
        const field = String(node.field || "").trim();
        const termCode = String(node.term_code || "").trim();
        const rawDetail = String(node.detail || "").trim();
        const detail = formatSingleClause(rawDetail, termName, field) || "未通过校验";
        const sig = `${termCode}|${termName}|${detail}`;
        if (!seen.has(sig)) {
          seen.add(sig);
          out.push({ termName, detail, field, termCode });
        }
      }
      return;
    }
    for (const ch of children) {
      walk(ch);
    }
  };
  walk(root);
  return out;
}

function dispatchToHost(exchange: {
  FnCode: string;
  BusiNo: string;
  IsExec: number;
  Items: Array<{ ID: string; FeeItemID: string; PayType: string }>;
}): string {
  const win = window as HostBridgeWindow;
  if (win.cSharpEvent && typeof win.cSharpEvent.setCallMessage === "function") {
    win.cSharpEvent.setCallMessage(JSON.stringify(exchange));
    return "cSharpEvent";
  }
  let posted = false;
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(exchange, "*");
    posted = true;
  }
  if (window.top && window.top !== window && window.top !== window.parent) {
    window.top.postMessage(exchange, "*");
    posted = true;
  }
  return posted ? "postMessage" : "standalone";
}

function defaultTitleByRoute(route: HisPopupRouteName): string {
  if (route === "HIS01") return "预出院审核";
  if (route === "HIS03") return "特殊医嘱校验";
  if (route === "HIS99") return "系统校验异常";
  return "医嘱合规校验";
}

function sexLabel(raw: string | undefined): string {
  if (raw === "1") return "男";
  if (raw === "2") return "女";
  return raw || "";
}

export const HisPopupView: React.FC<HisPopupRouteParams> = ({ route, fnCode, busiNo, ticket }) => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [snapshot, setSnapshot] = useState<PopupSnapshot | null>(null);
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [viewMode, setViewMode] = useState<"grouped" | "flat">("grouped");
  const [sevFilter, setSevFilter] = useState<SeverityKey>("all");
  const [keyword, setKeyword] = useState("");
  const [globalReason, setGlobalReason] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({});
  const [showAllInGroup, setShowAllInGroup] = useState<Record<string, boolean>>({});
  const [expandedPolicy, setExpandedPolicy] = useState<Record<string, boolean>>({});
  const [highlightRowKey, setHighlightRowKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{
    kind: "warn" | "ok" | "err";
    text: string;
    showFixBlockBtn?: boolean;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [copiedBusiNo, setCopiedBusiNo] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      setNotice(null);
      setSevFilter("all");
      setKeyword("");
      setExpandedGroups({});
      setShowAllInGroup({});
      setExpandedPolicy({});
      setHighlightRowKey(null);
      if (!busiNo || !ticket) {
        setErrorMsg("缺少校验流水号或访问票据参数（BusiNo / t）");
        setLoading(false);
        return;
      }
      try {
        const qs = new URLSearchParams({ busiNo, t: ticket });
        const res = await fetch(`/api/v1/his-popup/result?${qs.toString()}`, {
          method: "GET",
          headers: { Accept: "application/json" }
        });
        const text = await res.text();
        let body: { code?: number; msg?: string; message?: string; data?: PopupSnapshot } = {};
        try {
          body = text ? (JSON.parse(text) as typeof body) : {};
        } catch {
          body = { message: text };
        }
        if (cancelled) return;
        if (!res.ok || (body.code !== undefined && body.code !== 200)) {
          setErrorMsg(String(body.msg || body.message || `读取校验结果失败 (HTTP ${res.status})`));
          setLoading(false);
          return;
        }
        const snap = body.data || {};
        setSnapshot(snap);
        const detailList = Array.isArray(snap.Detail) ? snap.Detail : [];
        setRows(
          detailList.map((it, idx) => ({
            ...it,
            _rowKey: `${it.ID || it.ItemCode || it.Code || "row"}-${idx}`,
            _selfPay: initialSelfPay(it),
            _reason: ""
          }))
        );
      } catch (e) {
        if (!cancelled) {
          setErrorMsg(e instanceof Error ? e.message : "网络请求失败");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [busiNo, ticket]);

  const abnormalRows = useMemo(
    () =>
      rows
        .filter((r) => r.Result !== 1)
        .sort((a, b) => getResultBadge(a.Result).order - getResultBadge(b.Result).order),
    [rows]
  );

  const summaryCounts = useMemo(() => {
    const out = { all: abnormalRows.length, block: 0, warn: 0, selfPay: 0, info: 0 };
    for (const r of abnormalRows) {
      out[getSeverityBucket(r.Result)] += 1;
    }
    return out;
  }, [abnormalRows]);

  const filteredRows = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return abnormalRows.filter((r) => {
      if (sevFilter !== "all" && getSeverityBucket(r.Result) !== sevFilter) return false;
      if (kw) {
        const hay = `${r.Name || ""} ${r.ItemName || ""} ${r.ItemCode || ""} ${r.Code || ""} ${r.Rule || ""} ${r.RuleName || ""} ${r.WordID || ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [abnormalRows, sevFilter, keyword]);

  const groups = useMemo<RuleGroup[]>(() => {
    const map = new Map<string, RuleGroup>();
    for (const r of filteredRows) {
      const ruleCode = String(r.Rule || "").trim();
      const ruleName = String(r.RuleName || r.WordID || r.Message || "合规规则提示").trim();
      const key = `${r.Result ?? 2}|${ruleCode || ruleName || r.WordID || r._rowKey}`;
      let g = map.get(key);
      if (!g) {
        g = {
          key,
          result: r.Result ?? 2,
          ruleCode,
          ruleName: ruleName || "合规规则提示",
          wordId: String(r.WordID || "").trim(),
          humanReason: formatClinicalReason(r),
          rawMessage: String(r.Message || "").trim(),
          policyMemo: String(r.InsurMemo || "").trim(),
          items: [],
          totalCents: 0
        };
        map.set(key, g);
      }
      g.items.push(r);
      g.totalCents += getRowAmountCents(r);
      if (!g.policyMemo && r.InsurMemo) g.policyMemo = String(r.InsurMemo).trim();
    }
    return Array.from(map.values()).sort(
      (a, b) => getResultBadge(a.result).order - getResultBadge(b.result).order
    );
  }, [filteredRows]);

  const targetActionRows = useMemo(
    () => (abnormalRows.length > 0 ? abnormalRows : rows),
    [abnormalRows, rows]
  );

  const billingSummary = useMemo(() => {
    let totalCents = 0;
    let selfPayCents = 0;
    let selfPayCount = 0;
    for (const r of targetActionRows) {
      const c = getRowAmountCents(r);
      totalCents += c;
      if (r._selfPay) {
        selfPayCents += c;
        selfPayCount += 1;
      }
    }
    return {
      totalCount: targetActionRows.length,
      selfPayCount,
      insurCount: targetActionRows.length - selfPayCount,
      selfPayCents,
      insurCents: totalCents - selfPayCents
    };
  }, [targetActionRows]);

  const allAbnormalSelfPay =
    abnormalRows.length > 0 && abnormalRows.every((r) => r._selfPay);

  const isHis01HardBlocked =
    route === "HIS01" && (snapshot?.Result === 0 || snapshot?.CanDischarge === false);

  const updateRow = useCallback((rowKey: string, patch: Partial<EditableRow>) => {
    setRows((prev) => prev.map((r) => (r._rowKey === rowKey ? { ...r, ...patch } : r)));
    if ("_selfPay" in patch) setHighlightRowKey(null);
  }, []);

  const toggleRowsSelfPay = useCallback((keys: Set<string>, checked: boolean) => {
    setRows((prev) => prev.map((r) => (keys.has(r._rowKey) ? { ...r, _selfPay: checked } : r)));
    setHighlightRowKey(null);
  }, []);

  const toggleAllSelfPay = useCallback(
    (checked: boolean) => {
      toggleRowsSelfPay(new Set(abnormalRows.map((r) => r._rowKey)), checked);
    },
    [abnormalRows, toggleRowsSelfPay]
  );

  const fixAllBlockedToSelfPay = useCallback(() => {
    const blockedKeys = new Set(
      abnormalRows
        .filter((r) => r.Result === 0 && !isHis03ExemptHerbBlock(route, r))
        .map((r) => r._rowKey)
    );
    if (blockedKeys.size === 0) return;
    toggleRowsSelfPay(blockedKeys, true);
    setNotice({
      kind: "ok",
      text: `已将全部 ${blockedKeys.size} 项「禁用」项目勾选为转自费，现在可点击底部按钮继续执行。`
    });
  }, [abnormalRows, route, toggleRowsSelfPay]);

  const handleAction = useCallback(
    async (isExec: 0 | 1) => {
      if (submitting) return;
      setNotice(null);

      const effFn = fnCode || snapshot?.FNCode || "1020";

      if (isExec === 1 && route === "HIS99") {
        setNotice({ kind: "err", text: "系统异常状态不允许强制执行，请返回修改。" });
        return;
      }

      if (isExec === 1 && isHis01HardBlocked) {
        setNotice({
          kind: "warn",
          text: `规则【${snapshot?.WordID || snapshot?.Rule || "预出院阻断"}】禁止办理出院，请返回修改或处理阻断项！`
        });
        return;
      }

      if (isExec === 1 && (route === "HIS02" || route === "HIS03")) {
        const unfixed = abnormalRows.filter(
          (r) => r.Result === 0 && !r._selfPay && !isHis03ExemptHerbBlock(route, r)
        );
        if (unfixed.length > 0) {
          const first = unfixed[0];
          const word = first.WordID || first.Rule || first.RuleName || first.Name || "禁用规则";
          const gKey = `${first.Result ?? 2}|${String(first.Rule || "").trim() || String(first.RuleName || first.WordID || first.Message || "合规规则提示").trim()}`;
          setSevFilter("all");
          setKeyword("");
          setExpandedGroups((prev) => ({ ...prev, [gKey]: true }));
          setShowAllInGroup((prev) => ({ ...prev, [gKey]: true }));
          setHighlightRowKey(first._rowKey);
          setNotice({
            kind: "err",
            text: `检测到 ${unfixed.length} 项未处理的禁用项（如规则【${word}】），请返回修改或勾选转自费后再执行！`,
            showFixBlockBtn: true
          });
          setTimeout(() => {
            const el = document.getElementById(`va-popup-row-${first._rowKey}`);
            if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
          }, 80);
          return;
        }
      }

      const detailPayload = rows.map((r) => ({
        No: r.No ?? "",
        ID: r.ID ?? "",
        ItemCode: r.ItemCode || r.Code || "",
        ItemName: r.ItemName || r.Name || "",
        FeeItemID: r.FeeItemID || "",
        Price: r.Price ?? "",
        Amount: r.Amount ?? "",
        Result: r.Result ?? 1,
        Confirm: isExec,
        SelfPay: r._selfPay ? 1 : 0,
        Reason: r._reason.trim() || globalReason.trim()
      }));

      setSubmitting(true);
      try {
        const confirmRes = await fetch("/api/v1/his-popup/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            busiNo,
            t: ticket,
            confirm: isExec,
            fnCode: effFn,
            reason: globalReason.trim(),
            detail: detailPayload
          })
        });
        const confirmText = await confirmRes.text();
        let confirmBody: { code?: number; msg?: string; message?: string; data?: { Message?: string } } = {};
        try {
          confirmBody = confirmText ? (JSON.parse(confirmText) as typeof confirmBody) : {};
        } catch {
          confirmBody = {};
        }
        if (!confirmRes.ok) {
          setNotice({
            kind: "err",
            text: String(confirmBody.msg || confirmBody.message || `确认回写失败 (HTTP ${confirmRes.status})`)
          });
          return;
        }

        const exchange = {
          FnCode: effFn,
          BusiNo: busiNo,
          IsExec: isExec,
          Items: targetActionRows.map((r) => ({
            ID: String(r.ID || ""),
            FeeItemID: String(r.FeeItemID || ""),
            PayType: r._selfPay ? "1" : "0"
          }))
        };
        const channel = dispatchToHost(exchange);
        const channelHint =
          channel === "cSharpEvent"
            ? "已通知桌面 HIS 客户端"
            : channel === "postMessage"
              ? "已通知父窗口"
              : "已记录确认结果（独立浏览器预览模式）";
        const actionLabel =
          isExec === 0
            ? "返回修改医嘱"
            : billingSummary.selfPayCount === billingSummary.totalCount && billingSummary.totalCount > 0
              ? `确认转自费并执行（${billingSummary.selfPayCount} 项）`
              : billingSummary.selfPayCount > 0
                ? `继续执行（${billingSummary.selfPayCount} 项转自费 / ${billingSummary.insurCount} 项待审）`
                : "坚持按医保强制执行";
        setNotice({ kind: "ok", text: `已完成「${actionLabel}」回写，${channelHint}。` });
      } catch (e) {
        setNotice({
          kind: "err",
          text: e instanceof Error ? e.message : "提交确认失败"
        });
      } finally {
        setSubmitting(false);
      }
    },
    [
      abnormalRows,
      billingSummary.insurCount,
      billingSummary.selfPayCount,
      billingSummary.totalCount,
      busiNo,
      fnCode,
      globalReason,
      isHis01HardBlocked,
      route,
      rows,
      snapshot?.FNCode,
      snapshot?.Rule,
      snapshot?.WordID,
      submitting,
      targetActionRows,
      ticket
    ]
  );

  // Esc key shortcut -> Return to edit (unless focused inside an input/textarea or submitting)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || submitting) return;
      const tag = (document.activeElement?.tagName || "").toLowerCase();
      if (tag === "input" || tag === "textarea") return;
      void handleAction(0);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleAction, submitting]);

  const handleCopyBusiNo = () => {
    if (!busiNo) return;
    void navigator.clipboard?.writeText(busiNo).then(() => {
      setCopiedBusiNo(true);
      setTimeout(() => setCopiedBusiNo(false), 1800);
    });
  };

  const titleSuffix = snapshot?.InterName || defaultTitleByRoute(route);
  const patInfoParts = [
    snapshot?.PatName ? `患者：${snapshot.PatName}` : "",
    snapshot?.PatSex ? sexLabel(snapshot.PatSex) : "",
    snapshot?.PatAge || "",
    snapshot?.PatDept || "",
    snapshot?.VisitNo ? `就诊号 ${snapshot.VisitNo}` : ""
  ].filter(Boolean);

  const filterPills: Array<{
    key: SeverityKey;
    label: string;
    activeBg: string;
    activeColor: string;
    idleBg: string;
    idleColor: string;
    idleBorder: string;
  }> = [
    {
      key: "all",
      label: `全部 ${summaryCounts.all}`,
      activeBg: "#0F172A",
      activeColor: "#FFFFFF",
      idleBg: "#F1F5F9",
      idleColor: "#334155",
      idleBorder: "#CBD5E1"
    }
  ];
  if (summaryCounts.block > 0) {
    filterPills.push({
      key: "block",
      label: `禁用 ${summaryCounts.block}`,
      activeBg: "#DC2626",
      activeColor: "#FFFFFF",
      idleBg: "#FEF2F2",
      idleColor: "#B91C1C",
      idleBorder: "#FECACA"
    });
  }
  if (summaryCounts.selfPay > 0) {
    filterPills.push({
      key: "selfPay",
      label: `自费 ${summaryCounts.selfPay}`,
      activeBg: "#7C3AED",
      activeColor: "#FFFFFF",
      idleBg: "#F5F3FF",
      idleColor: "#6D28D9",
      idleBorder: "#DDD6FE"
    });
  }
  if (summaryCounts.warn > 0) {
    filterPills.push({
      key: "warn",
      label: `警示 ${summaryCounts.warn}`,
      activeBg: "#D97706",
      activeColor: "#FFFFFF",
      idleBg: "#FFFBEB",
      idleColor: "#B45309",
      idleBorder: "#FDE68A"
    });
  }
  if (summaryCounts.info > 0) {
    filterPills.push({
      key: "info",
      label: `告知 ${summaryCounts.info}`,
      activeBg: "#2563EB",
      activeColor: "#FFFFFF",
      idleBg: "#EFF6FF",
      idleColor: "#1D4ED8",
      idleBorder: "#BFDBFE"
    });
  }

  const allGroupsExpanded =
    groups.length > 0 && groups.every((g) => expandedGroups[g.key] !== false);

  const toggleAllGroups = () => {
    const nextVal = !allGroupsExpanded;
    const nextMap: Record<string, boolean> = {};
    for (const g of groups) nextMap[g.key] = nextVal;
    setExpandedGroups(nextMap);
  };

  const renderExecButton = () => {
    if (route === "HIS99") {
      return (
        <button type="button" disabled style={disabledExecBtnStyle}>
          系统异常不可执行
        </button>
      );
    }
    if (isHis01HardBlocked) {
      return (
        <button type="button" disabled style={disabledExecBtnStyle}>
          禁止强制放行
        </button>
      );
    }
    const { selfPayCount, insurCount, totalCount } = billingSummary;
    const disabled = submitting || loading;
    if (totalCount > 0 && selfPayCount === totalCount) {
      return (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void handleAction(1)}
          style={{
            padding: "8px 16px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: disabled ? "not-allowed" : "pointer",
            border: "1px solid #6D28D9",
            background: "#7C3AED",
            color: "#FFFFFF",
            opacity: disabled ? 0.6 : 1
          }}
        >
          {submitting ? "提交中..." : `确认转自费并执行（${selfPayCount} 项）`}
        </button>
      );
    }
    if (selfPayCount > 0) {
      return (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void handleAction(1)}
          style={{
            padding: "8px 16px",
            borderRadius: 8,
            fontSize: 13,
            fontWeight: 600,
            cursor: disabled ? "not-allowed" : "pointer",
            border: "1px solid #B45309",
            background: "#D97706",
            color: "#FFFFFF",
            opacity: disabled ? 0.6 : 1
          }}
        >
          {submitting ? "提交中..." : `继续执行（${selfPayCount} 项转自费 / ${insurCount} 项待审）`}
        </button>
      );
    }
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => void handleAction(1)}
        title="将按原医保属性强制执行，进入医保审签待复核（出院预审前须处理）"
        style={{
          padding: "8px 16px",
          borderRadius: 8,
          fontSize: 13,
          fontWeight: 600,
          cursor: disabled ? "not-allowed" : "pointer",
          border: "1px solid #DC2626",
          background: "#FFFFFF",
          color: "#B91C1C",
          opacity: disabled ? 0.6 : 1
        }}
      >
        {submitting ? "提交中..." : "坚持按医保强制执行"}
      </button>
    );
  };

  return (
    <div
      style={{
        height: "100vh",
        overflow: "hidden",
        background: "#F4F6FA",
        color: "#0F172A",
        display: "flex",
        flexDirection: "column",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
      }}
    >
      <style>{`
        @keyframes vaPopupPulseRing {
          0%, 100% { box-shadow: inset 0 0 0 0 rgba(220,38,38,0); }
          50% { box-shadow: inset 0 0 0 3px rgba(220,38,38,0.45); }
        }
        .va-popup-hl {
          animation: vaPopupPulseRing 0.9s ease-in-out 2;
          background: #FEF2F2 !important;
        }
        .va-popup-row:hover {
          background: #F8FAFC;
        }
        .va-popup-tab {
          font-variant-numeric: tabular-nums;
        }
      `}</style>

      {/* 1. Fixed Top Header */}
      <header
        style={{
          flexShrink: 0,
          background: "#FFFFFF",
          borderBottom: "1px solid #E2E8F0",
          padding: "10px 16px",
          boxShadow: "0 1px 3px rgba(15,23,42,.04)"
        }}
      >
        <div
          style={{
            ...innerContainerStyle,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap"
          }}
        >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
          <span
            style={{
              width: 4,
              height: 28,
              borderRadius: 4,
              background: isHis01HardBlocked || route === "HIS99" ? "#DC2626" : "#4F46E5",
              flexShrink: 0
            }}
          />
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 15, color: "#0F172A", whiteSpace: "nowrap" }}>
                智医审 · {titleSuffix}
              </strong>
              <span
                style={{
                  fontSize: 11.5,
                  color: "#475569",
                  background: "#F1F5F9",
                  padding: "1px 7px",
                  borderRadius: 5,
                  fontFamily: "ui-monospace, Consolas, monospace"
                }}
              >
                {busiNo || "-"}
              </span>
              {!loading && !errorMsg && abnormalRows.length === 0 && route !== "HIS99" && (
                <span style={pillStyle("#ECFDF5", "#047857", "#A7F3D0")}>通过检查</span>
              )}
            </div>
            {patInfoParts.length > 0 && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  flexWrap: "wrap",
                  fontSize: 12,
                  color: "#64748B",
                  marginTop: 2
                }}
              >
                {patInfoParts.map((part, idx) => (
                  <span key={idx} style={{ whiteSpace: "nowrap" }}>
                    {part}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Clickable Severity Filter Pills */}
        {!loading && !errorMsg && abnormalRows.length > 0 && route !== "HIS99" && (
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {filterPills.map((pl) => {
              const active = sevFilter === pl.key;
              return (
                <button
                  key={pl.key}
                  type="button"
                  onClick={() => setSevFilter(pl.key)}
                  className="va-popup-tab"
                  style={{
                    padding: "4px 10px",
                    borderRadius: 999,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer",
                    border: `1px solid ${active ? pl.activeBg : pl.idleBorder}`,
                    background: active ? pl.activeBg : pl.idleBg,
                    color: active ? pl.activeColor : pl.idleColor,
                    whiteSpace: "nowrap"
                  }}
                >
                  {pl.label}
                </button>
              );
            })}
          </div>
        )}
        </div>
      </header>

      {/* Notice / Blocking Feedback Banner */}
      {notice && (
        <div style={{ flexShrink: 0, padding: "10px 16px 0" }}>
        <div
          style={{
            ...innerContainerStyle,
            padding: "9px 14px",
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 500,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
            border: `1px solid ${
              notice.kind === "ok" ? "#86EFAC" : notice.kind === "warn" ? "#FCD34D" : "#FCA5A5"
            }`,
            background:
              notice.kind === "ok" ? "#F0FDF4" : notice.kind === "warn" ? "#FFFBEB" : "#FEF2F2",
            color:
              notice.kind === "ok" ? "#166534" : notice.kind === "warn" ? "#92400E" : "#991B1B"
          }}
        >
          <span style={{ lineHeight: 1.5 }}>{notice.text}</span>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            {notice.showFixBlockBtn && (
              <button
                type="button"
                onClick={fixAllBlockedToSelfPay}
                style={{
                  border: 0,
                  borderRadius: 6,
                  background: "#7C3AED",
                  color: "#FFFFFF",
                  padding: "4px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer"
                }}
              >
                一键将禁用项转自费
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotice(null)}
              style={{
                border: 0,
                background: "transparent",
                color: "inherit",
                fontSize: 12,
                cursor: "pointer",
                padding: "2px 6px",
                opacity: 0.75
              }}
            >
              关闭
            </button>
          </div>
        </div>
        </div>
      )}

      {/* 2. Scrollable Middle Area */}
      <main
        style={{
          flex: 1,
          minHeight: 0,
          overflowY: "auto",
          padding: 16
        }}
      >
        <div
          style={{
            ...innerContainerStyle,
            display: "flex",
            flexDirection: "column",
            gap: 12
          }}
        >
        {loading && (
          <div style={cardStyle}>正在加载当次校验结果...</div>
        )}

        {!loading && errorMsg && (
          <div style={{ ...cardStyle, borderColor: "#FCA5A5", background: "#FEF2F2", color: "#991B1B" }}>
            <strong>无法加载校验明细：</strong>{errorMsg}
          </div>
        )}

        {!loading && !errorMsg && route === "HIS99" && (
          <div
            style={{
              ...cardStyle,
              borderColor: "#FCA5A5",
              background: "#FEF2F2",
              color: "#991B1B",
              display: "flex",
              flexDirection: "column",
              gap: 10
            }}
          >
            <div style={{ fontSize: 15, fontWeight: 700 }}>系统校验异常</div>
            <div style={{ fontSize: 13.5, lineHeight: 1.6 }}>
              {snapshot?.Message || snapshot?.Msg || "未知系统错误"}，请联系信息科/管理员排查。
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 12, color: "#7F1D1D", fontFamily: "ui-monospace, Consolas, monospace" }}>
                流水号：{busiNo || "-"}
              </span>
              {busiNo && (
                <button
                  type="button"
                  onClick={handleCopyBusiNo}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "4px 10px",
                    borderRadius: 6,
                    border: "1px solid #FCA5A5",
                    background: "#FFFFFF",
                    color: "#991B1B",
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: "pointer"
                  }}
                >
                  {copiedBusiNo ? <Check size={13} /> : <Copy size={13} />}
                  <span>{copiedBusiNo ? "已复制流水号" : "复制流水号"}</span>
                </button>
              )}
            </div>
          </div>
        )}

        {!loading && !errorMsg && route === "HIS01" && (
          <>
            <div
              style={{
                ...cardStyle,
                borderColor: isHis01HardBlocked ? "#FCA5A5" : snapshot?.Result === 1 ? "#86EFAC" : "#FCD34D",
                background: isHis01HardBlocked ? "#FEF2F2" : snapshot?.Result === 1 ? "#F0FDF4" : "#FFFBEB"
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={pillStyle(
                      isHis01HardBlocked ? "#DC2626" : snapshot?.Result === 1 ? "#059669" : "#D97706",
                      "#FFFFFF",
                      "transparent"
                    )}
                  >
                    {isHis01HardBlocked ? "禁止办理出院" : snapshot?.Result === 1 ? "通过预出院" : "警示提醒"}
                  </span>
                  <strong style={{ fontSize: 14, color: isHis01HardBlocked ? "#7F1D1D" : snapshot?.Result === 1 ? "#14532D" : "#78350F" }}>
                    {isHis01HardBlocked ? "预出院硬门禁未通过" : snapshot?.Result === 1 ? "当前病案符合出院审核条件" : "请核对以下预出院提示项"}
                  </strong>
                </div>
                {snapshot?.WordID && (
                  <span style={{ fontSize: 12, color: "#64748B" }}>违反规则：{snapshot.WordID}</span>
                )}
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.6, color: "#1E293B" }}>
                {formatCompoundMessage(snapshot?.Message || snapshot?.Msg || "-")}
              </div>
              {Array.isArray(snapshot?.BlockingItems) && snapshot.BlockingItems.length > 0 && (() => {
                const displayBlockItems = abnormalRows.length > 0
                  ? snapshot.BlockingItems.filter((bi) => !String(bi || "").startsWith("IFACE_"))
                  : snapshot.BlockingItems;
                if (displayBlockItems.length === 0) return null;
                return (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 10 }}>
                    {displayBlockItems.map((bi, idx) => (
                      <span key={`${bi}-${idx}`} style={pillStyle("#FFFFFF", "#B91C1C", "#FCA5A5")}>
                        {bi}
                      </span>
                    ))}
                  </div>
                );
              })()}
            </div>

            {abnormalRows.length > 0 && (
              <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
                <div
                  style={{
                    padding: "9px 14px",
                    background: "#F8FAFC",
                    borderBottom: "1px solid #E2E8F0",
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: "#334155"
                  }}
                >
                  待处理阻断与警示明细（共 {abnormalRows.length} 项）
                </div>
                {abnormalRows.map((r, rIdx) => {
                  const itemCodeStr = String(r.ItemCode || r.Code || "").trim();
                  const isIface = itemCodeStr.startsWith("IFACE_");
                  const failedLeaves = isIface ? extractFailedTraceLeaves(snapshot, r) : [];
                  if (isIface && failedLeaves.length > 0) {
                    const badge = getResultBadge(r.Result);
                    return (
                      <div
                        key={r._rowKey}
                        style={{
                          borderTop: rIdx > 0 ? "1px solid #F1F5F9" : undefined,
                          padding: "12px 14px",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                          <span style={{ ...pillStyle(badge.bg, badge.color, badge.border), flexShrink: 0 }}>
                            {badge.label}
                          </span>
                          {r.Rule && (
                            <span
                              style={{
                                fontFamily: "ui-monospace, Consolas, monospace",
                                fontSize: 12,
                                fontWeight: 700,
                                color: "#475569",
                                background: "#F1F5F9",
                                padding: "1px 6px",
                                borderRadius: 4
                              }}
                            >
                              {r.Rule}
                            </span>
                          )}
                          <span style={{ fontWeight: 600, fontSize: 13, color: "#0F172A" }}>
                            {r.RuleName || r.Name || r.ItemName || "-"}
                          </span>
                        </div>
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 6,
                            paddingLeft: 8,
                            borderLeft: "2px solid #FCA5A5"
                          }}
                        >
                          {failedLeaves.map((leaf, lIdx) => (
                            <div
                              key={`${leaf.termCode || leaf.termName}-${lIdx}`}
                              style={{
                                display: "flex",
                                alignItems: "baseline",
                                gap: 8,
                                flexWrap: "wrap",
                                fontSize: 12.5,
                                lineHeight: 1.5
                              }}
                            >
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "1px 7px",
                                  borderRadius: 4,
                                  background: "#FEF2F2",
                                  border: "1px solid #FECACA",
                                  color: "#B91C1C",
                                  fontSize: 11.5,
                                  fontWeight: 600,
                                  whiteSpace: "nowrap"
                                }}
                              >
                                {leaf.termName}
                              </span>
                              <span style={{ color: "#1E293B" }}>{leaf.detail}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }
                  return (
                    <PopupItemRow
                      key={r._rowKey}
                      index={rIdx + 1}
                      row={r}
                      showRuleInfo
                      readOnly
                      highlighted={false}
                      onToggleSelfPay={() => undefined}
                      onReasonChange={() => undefined}
                    />
                  );
                })}
              </div>
            )}
          </>
        )}

        {!loading && !errorMsg && (route === "HIS02" || route === "HIS03") && (
          <>
            {abnormalRows.length === 0 ? (
              <div style={{ ...cardStyle, borderColor: "#86EFAC", background: "#F0FDF4", color: "#166534" }}>
                <strong>通过限用检查：</strong>本次开单共 {rows.length} 项，未命中违规或警示规则。
              </div>
            ) : (
              <>
                {/* View mode & search toolbar */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "inline-flex", background: "#E2E8F0", padding: 2, borderRadius: 8 }}>
                    <button
                      type="button"
                      onClick={() => setViewMode("grouped")}
                      style={{
                        border: 0,
                        borderRadius: 6,
                        padding: "5px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                        background: viewMode === "grouped" ? "#FFFFFF" : "transparent",
                        color: viewMode === "grouped" ? "#4338CA" : "#475569",
                        boxShadow: viewMode === "grouped" ? "0 1px 2px rgba(15,23,42,.08)" : "none"
                      }}
                    >
                      按规则聚合（{groups.length} 组）
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("flat")}
                      style={{
                        border: 0,
                        borderRadius: 6,
                        padding: "5px 12px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                        background: viewMode === "flat" ? "#FFFFFF" : "transparent",
                        color: viewMode === "flat" ? "#4338CA" : "#475569",
                        boxShadow: viewMode === "flat" ? "0 1px 2px rgba(15,23,42,.08)" : "none"
                      }}
                    >
                      逐项明细（{filteredRows.length} 项）
                    </button>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="text"
                      value={keyword}
                      onChange={(e) => setKeyword(e.target.value)}
                      placeholder="搜索项目 / 编码 / 规则..."
                      style={{
                        height: 30,
                        width: 210,
                        border: "1px solid #CBD5E1",
                        borderRadius: 8,
                        padding: "0 10px",
                        fontSize: 12,
                        background: "#FFFFFF",
                        color: "#0F172A"
                      }}
                    />
                    {viewMode === "grouped" && groups.length > 1 && (
                      <button
                        type="button"
                        onClick={toggleAllGroups}
                        style={{
                          height: 30,
                          border: "1px solid #CBD5E1",
                          borderRadius: 8,
                          padding: "0 10px",
                          fontSize: 12,
                          background: "#FFFFFF",
                          color: "#475569",
                          cursor: "pointer"
                        }}
                      >
                        {allGroupsExpanded ? "全部收起" : "全部展开"}
                      </button>
                    )}
                  </div>
                </div>

                {filteredRows.length === 0 ? (
                  <div style={{ ...cardStyle, textAlign: "center", color: "#64748B", padding: 32 }}>
                    当前筛选条件下无匹配项目。
                  </div>
                ) : viewMode === "grouped" ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {groups.map((g) => {
                      const meta = getResultBadge(g.result);
                      const grpSpCount = g.items.filter((it) => it._selfPay).length;
                      const allGrpSp = grpSpCount === g.items.length;
                      const isExp = expandedGroups[g.key] !== false;
                      const showAll = Boolean(showAllInGroup[g.key]);
                      const collapseLimit = groups.length === 1 ? 15 : GROUP_COLLAPSE_LIMIT;
                      const visibleItems = showAll ? g.items : g.items.slice(0, collapseLimit);
                      const hiddenCount = Math.max(0, g.items.length - visibleItems.length);
                      const policyOpen = Boolean(expandedPolicy[g.key]);

                      return (
                        <section
                          key={g.key}
                          style={{
                            background: "#FFFFFF",
                            border: `1px solid ${allGrpSp ? "#C4B5FD" : meta.border}`,
                            borderLeft: `4px solid ${meta.accent}`,
                            borderRadius: 10,
                            overflow: "hidden"
                          }}
                        >
                          {/* Group Card Header */}
                          <div
                            style={{
                              padding: "11px 14px",
                              background: allGrpSp ? "#FAF5FF" : meta.softBg,
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              gap: 12,
                              flexWrap: "wrap"
                            }}
                          >
                            <div style={{ flex: 1, minWidth: 240, display: "flex", flexDirection: "column", gap: 4 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                                <span style={pillStyle(meta.bg, meta.color, meta.border)}>{meta.label}</span>
                                {g.ruleCode && (
                                  <span style={{ fontSize: 12, color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 600 }}>
                                    [{g.ruleCode}]
                                  </span>
                                )}
                                <strong style={{ fontSize: 13.5, color: "#0F172A" }}>{g.ruleName}</strong>
                                <span className="va-popup-tab" style={{ fontSize: 12, color: "#64748B" }}>
                                  {g.items.length} 项{g.totalCents > 0 ? ` · ${fmtYuan(g.totalCents)}` : ""}
                                </span>
                                {grpSpCount > 0 && (
                                  <span style={pillStyle("#EDE9FE", "#6D28D9", "#C4B5FD")}>
                                    已选转自费 {grpSpCount}/{g.items.length}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 12, color: "#334155", display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", lineHeight: 1.5 }}>
                                <span>{g.humanReason}</span>
                                {(g.policyMemo || g.rawMessage || g.wordId) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedPolicy((prev) => ({ ...prev, [g.key]: !prev[g.key] }))
                                    }
                                    style={{
                                      border: 0,
                                      background: "transparent",
                                      color: "#4F46E5",
                                      fontSize: 12,
                                      fontWeight: 600,
                                      cursor: "pointer",
                                      padding: 0
                                    }}
                                  >
                                    {policyOpen ? "收起政策依据 ▲" : "查看政策依据 ▾"}
                                  </button>
                                )}
                              </div>
                              {policyOpen && (
                                <div
                                  style={{
                                    marginTop: 4,
                                    padding: "8px 11px",
                                    borderRadius: 7,
                                    background: "rgba(255,255,255,0.92)",
                                    border: "1px solid #E2E8F0",
                                    fontSize: 12,
                                    color: "#475569",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: 4,
                                    lineHeight: 1.5
                                  }}
                                >
                                  {g.wordId && (
                                    <div>
                                      <strong style={{ color: "#1E293B" }}>违规类型：</strong>
                                      <span style={{ color: "#B91C1C", fontWeight: 600 }}>{g.wordId}</span>
                                    </div>
                                  )}
                                  {g.policyMemo && (
                                    <div>
                                      <strong style={{ color: "#1E293B" }}>政策依据：</strong>
                                      {g.policyMemo}
                                    </div>
                                  )}
                                  {g.rawMessage && (
                                    <div style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#64748B", wordBreak: "break-word" }}>
                                      <strong style={{ fontFamily: "inherit", color: "#334155" }}>原始实测：</strong>
                                      {g.rawMessage}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>

                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                              <label
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 6,
                                  padding: "5px 11px",
                                  borderRadius: 7,
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: "pointer",
                                  userSelect: "none",
                                  border: `1px solid ${allGrpSp ? "#6D28D9" : "#C4B5FD"}`,
                                  background: allGrpSp ? "#7C3AED" : "#FFFFFF",
                                  color: allGrpSp ? "#FFFFFF" : "#6D28D9"
                                }}
                              >
                                <input
                                  type="checkbox"
                                  checked={allGrpSp}
                                  onChange={(e) =>
                                    toggleRowsSelfPay(
                                      new Set(g.items.map((it) => it._rowKey)),
                                      e.target.checked
                                    )
                                  }
                                  style={{ accentColor: "#6D28D9", cursor: "pointer" }}
                                />
                                <span>{g.items.length > 1 ? "整组转自费" : "转自费"}</span>
                              </label>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedGroups((prev) => ({
                                    ...prev,
                                    [g.key]: prev[g.key] === false ? true : false
                                  }))
                                }
                                style={{
                                  padding: "5px 9px",
                                  borderRadius: 7,
                                  border: "1px solid #CBD5E1",
                                  background: "#FFFFFF",
                                  color: "#475569",
                                  fontSize: 12,
                                  cursor: "pointer"
                                }}
                              >
                                {isExp ? "收起 ▲" : "展开 ▾"}
                              </button>
                            </div>
                          </div>

                          {/* Group Items */}
                          {isExp && (
                            <div>
                              {visibleItems.map((it, itIdx) => (
                                <PopupItemRow
                                  key={it._rowKey}
                                  index={itIdx + 1}
                                  row={it}
                                  showRuleInfo={false}
                                  readOnly={false}
                                  highlighted={highlightRowKey === it._rowKey}
                                  onToggleSelfPay={(val) => updateRow(it._rowKey, { _selfPay: val })}
                                  onReasonChange={(val) => updateRow(it._rowKey, { _reason: val })}
                                />
                              ))}
                              {hiddenCount > 0 ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowAllInGroup((prev) => ({ ...prev, [g.key]: true }))
                                  }
                                  style={{
                                    width: "100%",
                                    padding: "8px 12px",
                                    border: 0,
                                    borderTop: "1px solid #F1F5F9",
                                    background: "#F8FAFC",
                                    color: "#4F46E5",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    cursor: "pointer"
                                  }}
                                >
                                  ▼ 展开其余 {hiddenCount} 项（共 {g.items.length} 项）
                                </button>
                              ) : (
                                g.items.length > collapseLimit && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShowAllInGroup((prev) => ({ ...prev, [g.key]: false }))
                                    }
                                    style={{
                                      width: "100%",
                                      padding: "7px 12px",
                                      border: 0,
                                      borderTop: "1px solid #F1F5F9",
                                      background: "#F8FAFC",
                                      color: "#64748B",
                                      fontSize: 12,
                                      cursor: "pointer"
                                    }}
                                  >
                                    ▲ 仅显示前 {collapseLimit} 项
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </section>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
                    {filteredRows.map((r, rIdx) => (
                      <PopupItemRow
                        key={r._rowKey}
                        index={rIdx + 1}
                        row={r}
                        showRuleInfo
                        readOnly={false}
                        highlighted={highlightRowKey === r._rowKey}
                        onToggleSelfPay={(val) => updateRow(r._rowKey, { _selfPay: val })}
                        onReasonChange={(val) => updateRow(r._rowKey, { _reason: val })}
                      />
                    ))}
                  </div>
                )}

                {/* Global Clinical Explanation Strip */}
                <div
                  style={{
                    ...cardStyle,
                    padding: "10px 14px",
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    flexWrap: "wrap"
                  }}
                >
                  <span style={{ fontSize: 12.5, fontWeight: 600, color: "#334155", whiteSpace: "nowrap" }}>
                    整单临床说明：
                  </span>
                  {QUICK_REASONS.map((qr) => {
                    const active = globalReason === qr;
                    return (
                      <button
                        key={qr}
                        type="button"
                        onClick={() => setGlobalReason(active ? "" : qr)}
                        style={{
                          border: `1px solid ${active ? "#6366F1" : "#CBD5E1"}`,
                          background: active ? "#EEF2FF" : "#FFFFFF",
                          color: active ? "#4338CA" : "#475569",
                          borderRadius: 999,
                          padding: "3px 10px",
                          fontSize: 12,
                          fontWeight: active ? 600 : 400,
                          cursor: "pointer"
                        }}
                      >
                        {qr}
                      </button>
                    );
                  })}
                  <input
                    value={globalReason}
                    onChange={(e) => setGlobalReason(e.target.value)}
                    placeholder="选填例外理由（随确认记录留痕）..."
                    style={{
                      flex: 1,
                      minWidth: 200,
                      height: 30,
                      border: "1px solid #CBD5E1",
                      borderRadius: 7,
                      padding: "0 10px",
                      fontSize: 12.5,
                      color: "#0F172A"
                    }}
                  />
                </div>
              </>
            )}
          </>
        )}
        </div>
      </main>

      {/* 3. Fixed Bottom Decision Footer */}
      <footer
        style={{
          flexShrink: 0,
          background: "#FFFFFF",
          borderTop: "1px solid #E2E8F0",
          padding: "10px 16px",
          boxShadow: "0 -2px 8px rgba(15,23,42,.04)"
        }}
      >
        <div
          style={{
            ...innerContainerStyle,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap"
          }}
        >
        {route === "HIS01" || route === "HIS99" ? (
          <div style={{ fontSize: 12, color: route === "HIS99" ? "#991B1B" : isHis01HardBlocked ? "#B91C1C" : "#475569", fontWeight: 500 }}>
            {route === "HIS99"
              ? "系统校验异常，请复制流水号联系管理员或返回修改医嘱。"
              : isHis01HardBlocked
                ? "请先在 HIS 中退费/修改阻断项，或在审签工作台清零事前拦截记录后再办理出院。"
                : "确认提示后可继续办理或返回修改。"}
          </div>
        ) : (
          <div className="va-popup-tab" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap", fontSize: 12.5 }}>
            {abnormalRows.length > 0 && (
              <>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 600, color: "#0F172A", cursor: "pointer", userSelect: "none" }}>
                  <input
                    type="checkbox"
                    checked={allAbnormalSelfPay}
                    onChange={(e) => toggleAllSelfPay(e.target.checked)}
                    style={{ accentColor: "#7C3AED", width: 15, height: 15, cursor: "pointer" }}
                  />
                  <span>全部转自费</span>
                </label>
                <span style={{ color: "#CBD5E1" }}>|</span>
                <span style={{ color: "#475569" }}>
                  医保待审：
                  <strong style={{ color: billingSummary.insurCents > 0 ? "#B45309" : "#94A3B8" }}>
                    {fmtYuan(billingSummary.insurCents)}
                  </strong>
                  （{billingSummary.insurCount} 项）
                </span>
                <span style={{ color: "#475569" }}>
                  转自费：
                  <strong style={{ color: billingSummary.selfPayCents > 0 ? "#6D28D9" : "#94A3B8" }}>
                    {fmtYuan(billingSummary.selfPayCents)}
                  </strong>
                  （{billingSummary.selfPayCount} 项{billingSummary.selfPayCount > 0 ? " · 自动生成告知书" : ""}）
                </span>
              </>
            )}
          </div>
        )}

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {renderExecButton()}
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAction(0)}
            style={{
              padding: "8px 18px",
              borderRadius: 8,
              fontSize: 13,
              fontWeight: 600,
              cursor: submitting ? "not-allowed" : "pointer",
              border: "1px solid #2563EB",
              background: "#2563EB",
              color: "#FFFFFF",
              boxShadow: "0 1px 2px rgba(37,99,235,.25)"
            }}
          >
            {route === "HIS01" || route === "HIS99" ? "返回处理 (Esc)" : "返回修改医嘱 (Esc)"}
          </button>
        </div>
        </div>
      </footer>
    </div>
  );
};

const PopupItemRow: React.FC<{
  index: number;
  row: EditableRow;
  showRuleInfo: boolean;
  readOnly: boolean;
  highlighted: boolean;
  onToggleSelfPay: (val: boolean) => void;
  onReasonChange: (val: string) => void;
}> = ({ index, row, showRuleInfo, readOnly, highlighted, onToggleSelfPay, onReasonChange }) => {
  const badge = getResultBadge(row.Result);
  const amtCents = getRowAmountCents(row);
  const unitPriceStr = fmtUnitPrice(row.Price);
  const qtyNum = toNum(row.Amount);
  const showQtyPrice = unitPriceStr !== null && qtyNum !== null && qtyNum > 0;
  const payTypeLabel = formatPayType(row.PayType ?? row.payType);

  return (
    <div
      id={`va-popup-row-${row._rowKey}`}
      className={`va-popup-row${highlighted ? " va-popup-hl" : ""}`}
      style={{
        borderTop: "1px solid #F1F5F9",
        background: row._selfPay && !readOnly ? "#FAF5FF" : undefined,
        padding: "9px 14px",
        display: "flex",
        flexDirection: "column",
        gap: 6
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap"
        }}
      >
        <div style={{ display: "flex", alignItems: "flex-start", gap: 9, flex: 1, minWidth: 220 }}>
          {!readOnly ? (
            <span
              className="va-popup-tab"
              style={{
                width: 22,
                textAlign: "center",
                fontSize: 12,
                color: "#94A3B8",
                fontWeight: 500,
                paddingTop: 2,
                flexShrink: 0
              }}
            >
              {index}
            </span>
          ) : (
            <span style={{ ...pillStyle(badge.bg, badge.color, badge.border), flexShrink: 0, marginTop: 1 }}>
              {badge.label}
            </span>
          )}
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {showRuleInfo && !readOnly && (
                <span style={pillStyle(badge.bg, badge.color, badge.border)}>{badge.label}</span>
              )}
              <span style={{ fontWeight: 600, fontSize: 13, color: "#0F172A" }}>
                {row.Name || row.ItemName || "-"}
              </span>
              {payTypeLabel && (
                <span
                  style={{
                    fontSize: 11.5,
                    color: "#475569",
                    background: "#F1F5F9",
                    padding: "0 6px",
                    borderRadius: 4
                  }}
                >
                  {payTypeLabel}
                </span>
              )}
              <span style={{ fontSize: 11.5, color: "#94A3B8", fontFamily: "ui-monospace, Consolas, monospace" }}>
                {row.ItemCode || row.Code || "-"}
              </span>
              {row._selfPay && !readOnly && (
                <span style={pillStyle("#EDE9FE", "#6D28D9", "#C4B5FD")}>将转自费</span>
              )}
            </div>
            {showRuleInfo && (
              <div style={{ fontSize: 12, color: "#475569", marginTop: 3, lineHeight: 1.45 }}>
                {row.Rule && (
                  <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#64748B", marginRight: 5 }}>
                    [{row.Rule}]
                  </span>
                )}
                {formatClinicalReason(row)}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0 }}>
          {!(readOnly && amtCents === 0 && String(row.ItemCode || row.Code || "").trim().startsWith("IFACE_")) && (
            <div className="va-popup-tab" style={{ textAlign: "right", minWidth: 74 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: row._selfPay && !readOnly ? "#6D28D9" : "#0F172A" }}>
                {fmtYuan(amtCents)}
              </div>
              {showQtyPrice && (
                <div style={{ fontSize: 11.5, color: "#64748B" }}>
                  {formatTrimNum(qtyNum)} × {unitPriceStr}
                </div>
              )}
            </div>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => onToggleSelfPay(!row._selfPay)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                padding: "5px 11px",
                minWidth: 86,
                justifyContent: "center",
                borderRadius: 6,
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                userSelect: "none",
                whiteSpace: "nowrap",
                border: `1px solid ${row._selfPay ? "#6D28D9" : "#CBD5E1"}`,
                background: row._selfPay ? "#7C3AED" : "#FFFFFF",
                color: row._selfPay ? "#FFFFFF" : "#334155"
              }}
            >
              <span>{row._selfPay ? "✓ 已转自费" : "☐ 转自费"}</span>
            </button>
          )}
        </div>
      </div>

      {!readOnly && showRuleInfo && (
        <div style={{ paddingLeft: 31, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <input
            value={row._reason}
            onChange={(e) => onReasonChange(e.target.value)}
            placeholder="单项例外备注（选填）"
            style={{
              height: 26,
              width: 240,
              maxWidth: "100%",
              border: "1px solid #E2E8F0",
              borderRadius: 5,
              padding: "0 8px",
              fontSize: 12,
              background: "#FFFFFF",
              color: "#334155"
            }}
          />
        </div>
      )}
    </div>
  );
};

const innerContainerStyle: React.CSSProperties = {
  width: "100%",
  maxWidth: 1200,
  margin: "0 auto"
};

const cardStyle: React.CSSProperties = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: 10,
  padding: 16,
  fontSize: 13
};

const disabledExecBtnStyle: React.CSSProperties = {
  padding: "8px 16px",
  borderRadius: 8,
  fontSize: 13,
  fontWeight: 600,
  cursor: "not-allowed",
  border: "1px solid #FECACA",
  background: "#FEF2F2",
  color: "#FCA5A5"
};

function pillStyle(bg: string, color: string, border = "transparent"): React.CSSProperties {
  return {
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: 999,
    fontSize: 11.5,
    fontWeight: 700,
    background: bg,
    color,
    border: `1px solid ${border}`,
    whiteSpace: "nowrap"
  };
}

export default HisPopupView;
