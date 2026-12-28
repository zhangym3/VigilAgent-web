import { formatLocalDateTime } from "../../lib/datetime";
import {
  buildHis01ViewModel,
  type His01PassedItem,
  type His01ViewModel,
} from "../his-popup/his01Model";
import {
  type WorkbenchData,
  type WorkbenchFinding,
  isBlockingSeverity,
} from "./auditTypes";

export const IFACE_TITLE_MAP: Record<string, string> = {
  IFACE_1010: "预出院审核门禁",
  IFACE_1011: "出院医嘱门禁（15天重复住院）",
  IFACE_1012: "出院结算门禁",
  IFACE_1013: "预出院物价与血糖门禁",
  IFACE_1800: "转科审核门禁",
  IFACE_2012: "物价预出院自查门禁",
  ENCOUNTER: "整案出院门禁",
};

export function isIfaceGateFinding(f: WorkbenchFinding | null | undefined): boolean {
  if (!f || f.scene === "pre_order") return false;
  const code = String(f.item_code || "").trim();
  return code.startsWith("IFACE_") || code === "ENCOUNTER";
}

export function getIfaceGateTitle(f: WorkbenchFinding): string {
  const code = String(f.item_code || "").trim();
  return IFACE_TITLE_MAP[code] || f.item_name || f.rule_name || "审核门禁";
}

export function formatIfaceSingleClause(
  rawClause: string,
  termName?: string,
  field?: string
): string {
  const clause = String(rawClause || "").trim();
  if (!clause) return "";
  const effTerm = String(termName || "").trim();
  const effField = String(field || "").trim();
  let body = clause;
  const colonIdx = clause.indexOf("：");
  const openParenIdx = clause.search(/[（(]/);
  let prefixTerm = effTerm;
  const hasTopLevelPrefix =
    colonIdx > 0 && colonIdx < 24 && (openParenIdx === -1 || colonIdx < openParenIdx);
  if (hasTopLevelPrefix) {
    const maybePrefix = clause.slice(0, colonIdx).trim();
    if (!prefixTerm) prefixTerm = maybePrefix;
    body = clause.slice(colonIdx + 1).trim();
  }
  if (
    (effField === "POutState" ||
      prefixTerm.includes("完成预出院前费用审核") ||
      clause.includes("完成预出院前费用审核")) &&
    /actual\s*=\s*['"]?1['"]?\s*等于\s*['"]?2['"]?/i.test(body)
  ) {
    return "住院科室尚未完成预出院前费用审核";
  }
  if (
    effField === "OutSettlement" ||
    prefixTerm.includes("医保结算前费用预审") ||
    prefixTerm.includes("出院结算")
  ) {
    if (/actual\s*=\s*['"]?1['"]?\s*等于\s*['"]?3['"]?/i.test(body)) {
      return "医保科室尚未完成医保结算前费用预审";
    }
    if (/actual\s*=\s*['"]?2['"]?\s*等于\s*['"]?3['"]?/i.test(body)) {
      return "已完成预出院，待医保科室完成结算前费用预审";
    }
    if (/actual\s*=\s*['"]?1['"]?/i.test(body)) {
      return "尚未完成出院结算审核";
    }
  }
  if (
    (effField === "OutDepartment" || prefixTerm.includes("转科前费用审核")) &&
    /actual\s*=\s*['"]?1['"]?/i.test(body)
  ) {
    return "尚未完成转科前费用审核";
  }
  if (
    effField === "InpRepeat01" ||
    prefixTerm.includes("15天重复住院") ||
    clause.includes("15天重复住院")
  ) {
    if (/actual\s*=\s*['"]?1['"]?/i.test(body)) {
      return "检出15天内重复住院且未提交二次住院指征报告";
    }
  }
  if (
    /^物价-(?:护理|诊查|诊察|床位|医疗废物处置)费合规$/.test(prefixTerm) &&
    /^(?:护理|诊查|诊察|床位|医疗废物处置)费异常/.test(body)
  ) {
    return body;
  }
  return clause;
}

export function buildWorkbenchIfaceModel(
  f: WorkbenchFinding,
  encounter?: WorkbenchData["encounter"] | null
): His01ViewModel | null {
  if (!isIfaceGateFinding(f)) return null;
  const isBlk = isBlockingSeverity(f.severity);
  const evalTrace =
    f.eval_trace && typeof f.eval_trace === "object"
      ? (f.eval_trace as { trace?: Record<string, unknown>; failed_terms?: string[] })
      : null;

  const admitTime = encounter?.admit_at
    ? formatLocalDateTime(encounter.admit_at, { empty: "" })
    : "";
  const outTime = encounter?.discharge_at
    ? formatLocalDateTime(encounter.discharge_at, { empty: "" })
    : "";

  return buildHis01ViewModel(
    {
      Result: f.is_written_off ? 1 : isBlk ? 0 : 2,
      CanDischarge: f.is_written_off ? true : isBlk ? false : null,
      AdmitTime: admitTime || undefined,
      OutTime: outTime || undefined,
      StayDays: encounter?.stay_days ?? null,
      ResultList: [
        {
          rule_code: f.rule_code,
          rule_name: f.rule_name,
          item_code: f.item_code,
          item_name: f.item_name,
          rule_memo: f.rule_memo,
          insur_memo: f.insur_memo,
          eval_trace: evalTrace,
        },
      ],
    },
    [
      {
        _rowKey: String(f.id),
        ItemCode: f.item_code || undefined,
        ItemName: f.item_name || undefined,
        Result: isBlk ? 0 : 2,
        Rule: f.rule_code || undefined,
        RuleName: f.rule_name || undefined,
        Message: f.rule_memo || undefined,
        InsurMemo: f.insur_memo || undefined,
      },
    ],
    formatIfaceSingleClause
  );
}

export function groupPassedItems(
  passedItems: His01PassedItem[]
): Array<[string, His01PassedItem[]]> {
  const map = new Map<string, His01PassedItem[]>();
  for (const item of passedItems) {
    const key = item.group || "其他校验";
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return Array.from(map.entries());
}
