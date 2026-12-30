/**
 * Single authoritative frontend display layer for rule AST EvalTrace nodes & memos.
 *
 * Priority:
 * 1. Backend-computed `node.display_cn` / `node.exemption_note_cn` (single source of truth).
 * 2. Clean client-side fallback for legacy cached responses lacking `display_cn`.
 *
 * Raw technical strings (`actual=`, `matched=`, `Decimal(...)`) must NEVER leak into
 * clinician / auditor UI copy; keep raw `detail` strictly inside collapsible debug drawers.
 */

export interface TraceDisplayNodeLike {
  node_type?: string | null;
  result?: string | null;
  term_code?: string | null;
  term_name?: string | null;
  field?: string | null;
  detail?: string | null;
  display_cn?: string | null;
  exemption_note_cn?: string | null;
  evidence?: Record<string, unknown> | null;
}

const OP_CN_SYMBOLS: Record<string, string> = {
  "<=": "≤",
  "小于等于": "≤",
  ">=": "≥",
  "大于等于": "≥",
  "==": "=",
  "=": "=",
  "等于": "=",
  "!=": "≠",
  "<>": "≠",
  "不等于": "≠",
  "<": "<",
  "小于": "<",
  ">": ">",
  "大于": ">",
  "包含": "包含",
  "不包含": "不包含",
  "相对包含": "包含",
  "绝对包含": "属于",
  contains: "包含",
  exact_in: "属于",
  in_regex: "匹配",
};

const FIELD_CN_LABELS: Record<string, string> = {
  DisNote01: "HIS结构化诊断",
  FstDisB01: "入院诊断(病历)",
  ProNoteA02: "病程/入院病历",
  ProNodeA03: "会诊记录",
  ProNoteA05: "病程记录",
  ProNoteA07: "日常病程",
  ProNoteA09: "入院/转科记录",
  ProNoteA17: "入院/转科记录",
  ProNoteA10: "转科记录",
  ProNoteA11: "分娩/手术记录",
  ProNoteA12: "剖宫产/手术病历",
  ProNodeA08: "收费当日病历",
  CAmount: "当日用量",
  TAmount: "住院累计用量",
  Amount: "单次用量",
  MergeTotalAmt: "合并项累计用量",
  MTAmount: "合并项住院累计用量",
  MCAmount: "当日合并用量",
  MCAmount_1: "同日合并用量",
  AAmount: "病程累计用量",
  MAAmount: "病程合并累计用量",
  ADosedDay: "用药天数",
  MADosedDay: "合并用药天数",
  DosedDay: "开药天数",
  PatDay: "住院天数",
  HosDays: "住院天数",
  FeeAgeY: "患者年龄",
  PatAgeY: "患者年龄",
  FeeAgeM: "患者年龄(月)",
  PatAgeM: "患者年龄(月)",
  FeeAgeD: "患者年龄(天)",
  PatSex: "患者性别",
  Gender: "患者性别",
  Sex: "患者性别",
  CSType: "参保人群",
  PersonInsurType: "参保人群",
  CSPattern: "就诊方式",
  SelfPayFlag: "自费标志",
  "是否主收费项目": "主/加收标识",
  PatDeptType: "科室类别",
  POutState: "预出院前费用审核",
  OutSettlement: "出院结算审核",
  OutDepartment: "转科前费用审核",
  ItemPrice: "项目单价",
  Price: "项目单价",
  Money: "单笔金额",
  CMoney: "当日金额",
  TMoney: "累计金额",
  MTMoney: "合并项住院累计金额",
  MCMoney: "当日合并累计金额",
  AAMoney: "病程/疗程累计金额",
  MAAMoney: "病程/疗程合并累计金额",
  PayPriceLimit: "最高限价",
  TMoneyMax: "最高限价",
  ExclusiveItem: "重复收费核查",
  SplitItemFlag: "分解收费核查",
  PieceAmt: "中药饮片味数核查",
  ItemCheck09: "按日收费项目核查",
  ItemCheck17: "主从依赖核查",
  ItemCheck19: "主项目必配加收",
  ItemCheck23: "按日护理费核对",
  ItemCheck33: "同切口手术折价核查",
  ItemCheck35: "双器官手术折价核查",
  ItemCheck39: "麻醉时长/次数核查",
  ItemCheck49: "限量核查",
};

const NUMERIC_UNITS: Record<string, string> = {
  CAmount: "次",
  TAmount: "次",
  Amount: "次",
  MergeTotalAmt: "次",
  MTAmount: "次",
  MCAmount: "次",
  MCAmount_1: "次",
  AAmount: "次",
  MAAmount: "次",
  ADosedDay: "天",
  MADosedDay: "天",
  DosedDay: "天",
  PatDay: "天",
  HosDays: "天",
  FeeAgeD: "天",
  FeeAgeM: "月",
  PatAgeM: "月",
  FeeAgeY: "岁",
  PatAgeY: "岁",
  ItemPrice: "元",
  Price: "元",
  Money: "元",
  CMoney: "元",
  TMoney: "元",
  MTMoney: "元",
  MCMoney: "元",
  AAMoney: "元",
  MAAMoney: "元",
  PayPriceLimit: "元",
  TMoneyMax: "元",
};

const GENDER_MAP: Record<string, string> = {
  "1": "男",
  "2": "女",
  "0": "未知性别",
  "9": "未说明性别",
  m: "男",
  f: "女",
  male: "男",
  female: "女",
};

const VISIT_TYPE_MAP: Record<string, string> = {
  "10": "普通门诊",
  "11": "普通门诊",
  "12": "急诊",
  "13": "门诊慢特病",
  "14": "门诊慢特病",
  "20": "住院",
  "21": "普通住院",
  "99": "其他就诊",
};

const PATIENT_TYPE_MAP: Record<string, string> = {
  "31": "职工医保",
  "310": "职工医保",
  "51": "居民医保",
  "390": "居民医保",
  "41": "离休/特殊",
  "61": "生育保险",
  "10": "其他/自费",
  "0": "自费",
};

const ENUM_VALUE_MAPS: Record<string, Record<string, string>> = {
  PatSex: GENDER_MAP,
  Gender: GENDER_MAP,
  Sex: GENDER_MAP,
  CSPattern: VISIT_TYPE_MAP,
  CSType: PATIENT_TYPE_MAP,
  PersonInsurType: PATIENT_TYPE_MAP,
  SelfPayFlag: { "0": "医保项目", "1": "自费项目" },
  "是否主收费项目": { "1": "主项目", "0": "加收项目" },
  PatDeptType: { "0": "普通住院科室", "98": "日间病房" },
  POutState: { "1": "未完成", "2": "已完成" },
};

const BOOLEAN_CHECK_MESSAGES: Record<string, { pass: string; fail: string; unknown: string }> = {
  POutState: {
    pass: "已完成预出院前费用审核",
    fail: "尚未完成预出院前费用审核",
    unknown: "缺少预出院前费用审核状态",
  },
  OutSettlement: {
    pass: "已完成出院结算审核",
    fail: "尚未完成出院结算审核",
    unknown: "缺少出院结算审核状态",
  },
  OutDepartment: {
    pass: "已完成转科前费用审核",
    fail: "尚未完成转科前费用审核",
    unknown: "缺少转科前费用审核状态",
  },
  ItemCheck09: {
    pass: "按日收费项目核查合规",
    fail: "存在按日收费项目超次或重复收费",
    unknown: "缺少按日收费项目核查依据",
  },
  ExclusiveItem: {
    pass: "未检出重复收费",
    fail: "存在重复收费（未满足不重复限制）",
    unknown: "缺少重复收费核查依据",
  },
  ItemCheck17: {
    pass: "主从项目依赖合规",
    fail: "未满足主从项目依赖要求",
    unknown: "缺少主从项目依赖依据",
  },
  ItemCheck19: {
    pass: "主项目加收配置合规",
    fail: "缺少主项目必配加收项",
    unknown: "缺少主项目加收核查依据",
  },
  ItemCheck23: {
    pass: "按日护理费核对合规",
    fail: "按日护理费存在超收或漏收",
    unknown: "缺少按日护理费核对依据",
  },
  ItemCheck33: {
    pass: "同切口手术折价合规",
    fail: "同切口手术未按规定折价",
    unknown: "缺少同切口手术折价依据",
  },
  ItemCheck35: {
    pass: "双器官手术折价合规",
    fail: "双器官手术未按规定折价",
    unknown: "缺少双器官手术折价依据",
  },
  ItemCheck39: {
    pass: "麻醉计费核查合规",
    fail: "麻醉计费超出规定时长或次数",
    unknown: "缺少麻醉计费核查依据",
  },
  ItemCheck49: {
    pass: "项目数量未超限",
    fail: "项目数量超出规定上限",
    unknown: "缺少项目限量核查依据",
  },
  SplitItemFlag: {
    pass: "未检出分解收费",
    fail: "存在疑似分解收费",
    unknown: "缺少分解收费核查依据",
  },
  PieceAmt: {
    pass: "中药饮片味数合规",
    fail: "中药饮片味数不符合规定",
    unknown: "缺少中药饮片味数依据",
  },
};

export function cleanScalarRepr(raw: string): string {
  let txt = String(raw || "").trim();
  if (!txt || txt === "None" || txt === "null") return "空";
  const mDec = txt.match(/^Decimal\(\s*['"]([^'"]+)['"]\s*\)$/);
  if (mDec) {
    txt = mDec[1].trim();
  } else if (txt.length >= 2 && ((txt[0] === "'" && txt[txt.length - 1] === "'") || (txt[0] === '"' && txt[txt.length - 1] === '"'))) {
    txt = txt.slice(1, -1).trim();
  }
  if (!txt) return "空";
  if (/^-?\d+\.\d+$/.test(txt)) {
    return txt.replace(/(\.\d*?[1-9])0+$/, "$1").replace(/\.0+$/, "");
  }
  return txt;
}

function formatEnumPlain(field: string, rawVal: string): string {
  const cleaned = cleanScalarRepr(rawVal);
  if (cleaned === "空") return cleaned;
  const vmap = ENUM_VALUE_MAPS[field];
  if (!vmap) return cleaned;
  if (/[|｜,，;；、]+/.test(cleaned)) {
    return cleaned
      .split(/[|｜,，;；、]+/)
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => vmap[p] || vmap[p.toLowerCase()] || p)
      .join("、");
  }
  return vmap[cleaned] || vmap[cleaned.toLowerCase()] || cleaned;
}

export function formatExemptionNoteCn(
  deptNode?: TraceDisplayNodeLike | null,
  options?: { withFilterPrefix?: boolean; fallbackNote?: string }
): string {
  const prefix = options?.withFilterPrefix ? "已自动过滤豁免分支：" : "";
  if (deptNode?.exemption_note_cn) {
    const t = deptNode.exemption_note_cn.trim();
    const withDot = t.endsWith("。") ? t : `${t}。`;
    return `${prefix}${withDot}`;
  }
  if (deptNode?.display_cn) {
    const d = deptNode.display_cn.trim();
    if (d && !/actual=|matched=|Decimal\(/i.test(d)) {
      const withDot = d.endsWith("。") ? d : `${d}。`;
      return `${prefix}${withDot}`;
    }
  }
  const resU = String(deptNode?.result || "").toUpperCase();
  const rawDet = String(deptNode?.detail || "").trim();
  if (resU === "UNKNOWN" || /actual\s*=\s*None/i.test(rawDet)) {
    return `${prefix}科室类别未标定（按非日间病房处理），须核验床位费。`;
  }
  if (options?.fallbackNote) {
    return options.fallbackNote;
  }
  return `${prefix}当前为普通住院科室（非日间病房），须核验床位费。`;
}

export function humanizeRawDetailCn(
  detail: string | null | undefined,
  field?: string | null,
  options?: {
    result?: string | null;
    nodeType?: string | null;
    fieldLabelMap?: Record<string, string>;
  }
): string {
  const cleaned = String(detail || "")
    .replace(/\|semantic_fallback_eligible/g, "")
    .trim();
  if (!cleaned) return "";
  if (cleaned.startsWith("fallback_fst_diag|")) {
    return `入院诊断兜底：${humanizeRawDetailCn(cleaned.slice("fallback_fst_diag|".length), "FstDisB01", options)}`;
  }

  const effField = String(field || "").trim();
  const resU = String(options?.result || "").toUpperCase();
  const fLabel =
    (effField && options?.fieldLabelMap?.[effField]) ||
    (effField && FIELD_CN_LABELS[effField]) ||
    "";

  // Check regex EMR miss BEFORE generic diagnosis matched=False (fixes HisPopupView mis-translation bug)
  let m = cleaned.match(/regex\s+matched=False(?:\s+pattern='([^']*)')?\s+across\s+(\d+)\s+EMR\s+texts/i);
  if (m) {
    return m[1]
      ? `病历文书未检出【${m[1].split("|").slice(0, 4).join(" / ")}】（共核验 ${m[2]} 份文书）`
      : `病历文书未检出所需临床描述（共核验 ${m[2]} 份文书）`;
  }
  if (/^regex\s+matched=False\b/i.test(cleaned)) {
    const pm = cleaned.match(/pattern='([^']*)/i);
    const rawPat = pm ? pm[1].replace(/[.…]+$/, "").trim() : "";
    const truncated = /(?:\.{2,}|…)$/.test(cleaned.trim());
    const pat = rawPat ? `${rawPat.split("|").slice(0, 4).join(" / ")}${truncated ? "..." : ""}` : "";
    return pat ? `病历文书未检出【${pat}】` : "病历文书未检出所需临床描述";
  }
  m = cleaned.match(/negated_in_emr_text(?:\s+pattern='([^']*)')?(?:\s+across\s+(\d+)\s+EMR\s+texts)?/i);
  if (m) {
    const cnt = m[2] ? `，共核验 ${m[2]} 份文书` : "";
    return m[1]
      ? `病历中对【${m[1]}】为否定描述（排除阳性指征${cnt}）`
      : `病历中为否定描述（排除阳性指征${cnt}）`;
  }
  m = cleaned.match(/matched=False(?:\s+pattern='([^']*)')?\s+across\s+(\d+)\s+diagnosis\s+entries/i);
  if (m) {
    const pat = m[1] ? `【${m[1].split("|").map((s) => s.trim()).filter(Boolean).slice(0, 4).join(" / ")}】` : "所需诊断";
    return `HIS结构化诊断未命中${pat}（共核验 ${m[2]} 条诊断）`;
  }
  if (/^matched=False\b/i.test(cleaned)) {
    const pm = cleaned.match(/pattern='([^']*)/i);
    const rawPat = pm ? pm[1].replace(/[.…]+$/, "").trim() : "";
    const truncated = /(?:\.{2,}|…)$/.test(cleaned.trim());
    const pat = rawPat ? `${rawPat.split("|").map((s) => s.trim()).filter(Boolean).slice(0, 4).join(" / ")}${truncated ? "..." : ""}` : "";
    return pat ? `未命中所需诊断【${pat}】` : "未命中所需诊断";
  }
  m = cleaned.match(/excluded_by='([^']*)'\s+unit='([^']*)'\s+across\s+(\d+)\s+diagnosis\s+entries/i);
  if (m) {
    return `诊断【${m[2]}】命中排除词【${m[1]}】（共核验 ${m[3]} 条诊断）`;
  }
  m = cleaned.match(/no_docs_for_bucket=([^\s|]+)/);
  if (m) return `缺少对应病历文书（${m[1]}）`;
  m = cleaned.match(/no_docs_for_date=([^\s|]+)/);
  if (m) return `收费当日（${m[1]}）缺少病历记录`;
  m = cleaned.match(/^unsupported_operator:(.+)$/);
  if (m) return `暂不支持的核查算子（${m[1]}）`;
  m = cleaned.match(/^op=([^\s]+)\s+hits=(\d+)$/);
  if (m) return `命中内置算子规则，检出 ${m[2]} 处冲突`;

  if (cleaned === "unresolved term") return "存在未解析的规则词条，请先替换或删除";
  if (cleaned === "unsupported node_type") return `暂不支持的条件节点（${options?.nodeType || ""}）`;
  if (cleaned === "invalid root payload") return "规则条件配置无效";
  if (cleaned.includes("no emr_facts or emr_texts available")) return "病历文书尚未同步或无可用文本";
  if (cleaned.includes("no diagnosis info in context")) return "上下文缺少诊断信息";
  if (cleaned === "empty emr pattern" || cleaned === "empty diagnosis pattern") return "规则匹配关键词为空";
  if (cleaned.startsWith("approved appeal_id=")) return "已获特批豁免放行";

  // Range: actual=... range=...
  m = cleaned.match(/^actual=(.+?)\s+range=(.+)$/);
  if (m) {
    const actS = cleanScalarRepr(m[1]);
    const rngS = cleanScalarRepr(m[2]);
    const unit = effField ? NUMERIC_UNITS[effField] || "" : "";
    if (actS === "空") return `缺少「${fLabel || "核查指标"}」依据，暂无法判定`;
    return `${fLabel ? `${fLabel} ` : ""}${actS}${unit}，不在允许区间 ${rngS} 内`;
  }

  // Non-empty
  m = cleaned.match(/^actual=(.+?)\s+(非空|not_empty|is_not_empty)\s*(?:None|''|"")?$/);
  if (m) {
    const actS = cleanScalarRepr(m[1]);
    return actS === "空" ? `${fLabel}实测为空，要求非空` : `${fLabel}为 ${actS}（要求非空）`;
  }

  // General comparison (including Decimal('...'), enums, boolean checks, 相对包含/绝对包含/contains/in_regex/exact_in)
  m = cleaned.match(
    /^actual=(.+?)\s+(<=|>=|!=|<>|==|=|<|>|小于等于|大于等于|不等于|等于|小于|大于|区间|range|between|包含|不包含|相对包含|绝对包含|contains|in_regex|exact_in|非空|not_empty|is_not_empty)\s+(.+)$/
  );
  if (m) {
    const actS = cleanScalarRepr(m[1]);
    const opRaw = m[2].trim();
    const opLow = opRaw.toLowerCase();
    const tgtRaw = m[3];
    const tgtS = cleanScalarRepr(tgtRaw);

    if (effField === "PatDeptType") {
      if (actS === "空" || resU === "UNKNOWN") {
        return "科室类别未标定（按非日间病房处理），须核验床位费";
      }
      return resU === "TRUE"
        ? "日间病房患者，免检床位费"
        : "当前为普通住院科室（非日间病房），须核验床位费";
    }
    const boolSpec = BOOLEAN_CHECK_MESSAGES[effField];
    if (boolSpec) {
      if (actS === "空" || resU === "UNKNOWN") return boolSpec.unknown;
      return resU === "TRUE" ? boolSpec.pass : boolSpec.fail;
    }
    if (actS === "空" && opLow !== "非空" && opLow !== "not_empty" && opLow !== "is_not_empty") {
      return `缺少「${fLabel || "核查指标"}」依据，暂无法判定`;
    }
    if (opLow === "区间" || opLow === "range" || opLow === "between") {
      const unit = effField ? NUMERIC_UNITS[effField] || "" : "";
      return `${fLabel ? `${fLabel} ` : ""}${actS}${unit}，不在允许区间 ${tgtS} 内`;
    }
    if (effField && ENUM_VALUE_MAPS[effField]) {
      const actLbl = formatEnumPlain(effField, actS);
      const tgtLbl = formatEnumPlain(effField, tgtS);
      if ((opRaw === "等于" || opRaw === "=" || opRaw === "==") && resU === "FALSE") {
        return `${fLabel}为${actLbl}，不满足要求（限${tgtLbl}）`;
      }
      const opSym = OP_CN_SYMBOLS[opRaw] || opRaw;
      return `${fLabel}为${actLbl}，需满足 ${opSym} ${tgtLbl}`;
    }
    const unit = effField ? NUMERIC_UNITS[effField] || "" : "";
    if ((opRaw === "小于等于" || opRaw === "<=") && resU !== "TRUE") {
      return `${fLabel ? `${fLabel} ` : "实测 "}${actS}${unit}，超出上限 ${tgtS}${unit}`;
    }
    const opSym = OP_CN_SYMBOLS[opRaw] || opRaw;
    return `${fLabel ? `${fLabel} ` : "实测 "}${actS}${unit}，需满足 ${opSym} ${tgtS}${unit}`;
  }

  return cleaned;
}

export function getNodeDisplayCn(
  node: TraceDisplayNodeLike | null | undefined,
  fieldLabelMap?: Record<string, string>
): string {
  if (!node) return "";
  const pre = String(node.display_cn || "").trim();
  if (pre && !/actual=|matched=|Decimal\(/i.test(pre)) {
    return pre;
  }
  return humanizeRawDetailCn(node.detail, node.field, {
    result: node.result,
    nodeType: node.node_type,
    fieldLabelMap,
  });
}

function inferFieldFromTermName(termName: string): string | undefined {
  if (termName.includes("预出院前费用审核")) return "POutState";
  if (termName.includes("出院结算")) return "OutSettlement";
  if (termName.includes("转科前费用审核")) return "OutDepartment";
  if (termName.includes("按日收费项目核查")) return "ItemCheck09";
  if (termName.includes("重复收费")) return "ExclusiveItem";
  if (termName.includes("日间病房")) return "PatDeptType";
  if (termName.includes("儿童")) return "FeeAgeY";
  if (termName.includes("每日不超过") || termName.includes("一天")) return "CAmount";
  if (termName.includes("一次住院")) return "TAmount";
  if (termName.includes("病程")) return "ProNoteA02";
  if (termName.includes("诊断")) return "DisNote01";
  return undefined;
}

export function humanizeRuleMemoCn(raw: string | null | undefined): string {
  const txt = String(raw || "").trim();
  if (!txt) return "";
  return txt.replace(/[（(]实测[：:]\s*([\s\S]*)$/, (_all, tail: string) => {
    const inner = tail.trim().replace(/[）)]$/, "").trim();
    const parts = inner
      .split("；")
      .map((clause) => {
        const c = clause.trim();
        if (!c) return "";
        const sepIdx = c.indexOf("：");
        if (sepIdx > 0 && sepIdx < c.length - 1) {
          const term = c.slice(0, sepIdx).trim();
          const body = c.slice(sepIdx + 1).trim();
          const inferred = inferFieldFromTermName(term);
          const translated = humanizeRawDetailCn(body, inferred, {
            result: /actual\s*=\s*None/i.test(body) ? "UNKNOWN" : "FALSE",
          });
          if (!translated || translated === body) return c;
          return translated.includes(term) || (inferred && BOOLEAN_CHECK_MESSAGES[inferred])
            ? translated
            : `${term}：${translated}`;
        }
        return humanizeRawDetailCn(c, undefined, {
          result: /actual\s*=\s*None/i.test(c) ? "UNKNOWN" : "FALSE",
        });
      })
      .filter(Boolean);
    return parts.length > 0 ? `（${parts.join("；")}）` : "";
  });
}
