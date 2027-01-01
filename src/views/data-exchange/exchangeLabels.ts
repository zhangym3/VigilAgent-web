/* Plain-Chinese label mappings and formatting helpers for Data Asset Exchange Center. */

const MODULE_LABELS: Record<string, string> = {
  L2_rule_definition: "合规规则",
  L2_rule_binding: "规则绑定关系",
  L1_data_feature: "临床指标与词条",
  L1_rule_item_group: "控费专项分组",
  L1_policy_setting: "业务策略参数",
  L0_std_item: "国家/省标准目录",
  L0_std_category: "标准分类树",
  L0_item_mapping: "院内 HIS 对码",
  L0_exclude_material: "除外耗材关系",
  L0_drg_rate: "DRG 费率权重",
  L0_chronic_policy: "慢特病政策",
  L0_no_insur_item: "不上传编码清单",
  W1_wiki_page: "医保政策知识库",
  W1_wiki_citation: "政策引文溯源",
  W1_wiki_link: "知识关联关系",
  rule_definition: "合规规则",
  rule_binding: "规则绑定关系",
  rule_term: "原子词条",
  data_feature: "临床指标",
  rule_item_group: "控费专项分组",
  policy_setting: "业务策略参数",
  org_rule_override: "分院差异覆写",
  std_item: "国家/省标准目录",
  std_category: "标准分类树",
  item_mapping: "院内 HIS 对码",
  his_dataset: "数据集模板",
  wiki_page: "医保政策知识库",
  drg_rate: "DRG 费率权重",
  chronic_policy: "慢特病政策",
  no_insur_item: "不上传编码清单",
  exclude_material: "除外耗材关系"
};

export function labelModule(code: string): string {
  const key = (code || "").trim();
  if (MODULE_LABELS[key]) return MODULE_LABELS[key];
  const stripped = key.replace(/^[LW]\d+_/, "");
  if (MODULE_LABELS[stripped]) return MODULE_LABELS[stripped];
  return key || "未知模块";
}

export function labelDirection(dir: string): { label: string; badgeCls: string } {
  switch ((dir || "").toLowerCase()) {
    case "export":
      return { label: "打包导出", badgeCls: "va-dx-badge-cyan" };
    case "import":
      return { label: "安全导入", badgeCls: "va-dx-badge-blue" };
    case "rollback":
      return { label: "撤回还原", badgeCls: "va-dx-badge-amber" };
    default:
      return { label: dir || "其他", badgeCls: "va-dx-badge-slate" };
  }
}

export function labelBundleType(bt: string): string {
  switch ((bt || "").toLowerCase()) {
    case "full_suite":
      return "全套资产包";
    case "rule_bundle":
      return "规则专项包";
    case "catalog_bundle":
      return "基础目录包";
    case "single_rule":
      return "单条规则";
    case "wiki":
      return "政策知识库";
    case "rule_ledger":
      return "规则台账";
    default:
      return bt || "资产包";
  }
}

export function labelFormat(fmt: string): string {
  const f = (fmt || "").toLowerCase();
  if (f === "vpkg" || f === "vpkg_zip" || f === "zip") return "标准包 (.zip)";
  if (f === "vpkg_enc" || f === "enc") return "加密包 (.enc)";
  if (f === "xlsx") return "Excel (.xlsx)";
  if (f === "csv") return "CSV (.csv)";
  if (f === "vrule_json") return "规则文件 (.json)";
  return fmt || "—";
}

export function labelJobStatus(st: string): { label: string; badgeCls: string } {
  switch ((st || "").toLowerCase()) {
    case "succeeded":
      return { label: "已完成", badgeCls: "va-dx-badge-green" };
    case "rolled_back":
      return { label: "已撤回", badgeCls: "va-dx-badge-slate" };
    case "failed":
      return { label: "失败", badgeCls: "va-dx-badge-red" };
    case "dry_run":
    case "inspected":
      return { label: "仅预检", badgeCls: "va-dx-badge-blue" };
    case "running":
    case "pending":
      return { label: "处理中", badgeCls: "va-dx-badge-amber" };
    default:
      return { label: st || "未知", badgeCls: "va-dx-badge-slate" };
  }
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatTimeShort(iso?: string | null): string {
  if (!iso) return "—";
  return iso.slice(0, 19).replace("T", " ");
}

export function copyTextSafe(text: string): Promise<boolean> {
  if (!text) return Promise.resolve(false);
  if (typeof navigator !== "undefined" && navigator.clipboard && window.isSecureContext) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => fallbackCopy(text));
  }
  return Promise.resolve(fallbackCopy(text));
}

function fallbackCopy(text: string): boolean {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}
