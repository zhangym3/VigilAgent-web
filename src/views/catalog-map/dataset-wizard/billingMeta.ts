export interface BillingOption {
  value: string;
  label: string;
  hint?: string;
}

export interface BillingScopeGroup {
  label: string;
  options: BillingOption[];
}

export const BILLING_TIME_WINDOWS: BillingOption[] = [
  { value: "before_bill_time", label: "当前计费时刻之前", hint: "包含当前计费时刻及更早记录" },
  { value: "before_bill_time_strict", label: "严格早于计费时刻", hint: "不包含当前计费时刻本身" },
  { value: "day_only", label: "仅当日", hint: "按计费自然日当天汇总" },
  { value: "before_day", label: "当日前累计", hint: "截至前一日结束的历史累计" },
  { value: "before_24h", label: "截至当日 24 点", hint: "自入院起至当日 24:00" },
  { value: "up_to_day_end", label: "至当日结束", hint: "包含当日完整自然日" },
  { value: "all", label: "全住院/全部时间", hint: "不限时间范围，汇总整次就诊" },
  { value: "month", label: "当月范围", hint: "仅统计当个自然月" },
  { value: "year", label: "当年范围", hint: "仅统计当个自然年" },
  { value: "disease_course", label: "发病/病程起始至今", hint: "按疾病过程起算窗口" },
  { value: "retro_billing", label: "追溯/补记账范围", hint: "涵盖补记账与冲正追溯记录" }
];

export const BILLING_ITEM_SCOPE_GROUPS: BillingScopeGroup[] = [
  {
    label: "基础范围",
    options: [
      { value: "all", label: "全部计费项目" },
      { value: "single", label: "仅当前单个项目" }
    ]
  },
  {
    label: "合并与重复组",
    options: [
      { value: "merge_group", label: "合并计算项目组" },
      { value: "same_insur_code", label: "相同医保码项目" },
      { value: "merge_same_insur", label: "合并组且同医保码" },
      { value: "duplicate_drug", label: "重复开药项目组" },
      { value: "union_group", label: "联合用药/项目组" }
    ]
  },
  {
    label: "排斥与分解组",
    options: [
      { value: "exclude_group", label: "排斥项目组" },
      { value: "split_group", label: "分解项目组" },
      { value: "no_copay_group", label: "不同时支付项目组" }
    ]
  },
  {
    label: "依赖与加收组",
    options: [
      { value: "pre_post_dep", label: "前后依从项目" },
      { value: "dependency_group", label: "依赖项目组" },
      { value: "main_addon", label: "主项目关联加收" },
      { value: "addon_main", label: "加收项目关联主项" }
    ]
  },
  {
    label: "手术与目录范围",
    options: [
      { value: "stent", label: "支架类项目" },
      { value: "same_incision", label: "同切口组手术" },
      { value: "category_prefix", label: "项目分类目录前缀" },
      { value: "local_cache", label: "本地缓存项目集" }
    ]
  }
];

export const BILLING_TOGGLE_OPTIONS: Array<{
  key:
    | "insur_only"
    | "require_insur_network"
    | "surgery_only"
    | "compound_anesthesia_only"
    | "include_current_items"
    | "dedup_by_data_id";
  label: string;
  desc: string;
}> = [
  { key: "insur_only", label: "仅医保可报项目", desc: "过滤全自费明细" },
  { key: "require_insur_network", label: "仅统计有效医保在院登记", desc: "跳过非在院医保登记记录" },
  { key: "surgery_only", label: "仅限手术费用范围", desc: "只参与手术相关计费汇总" },
  { key: "compound_anesthesia_only", label: "仅限复合麻醉项目", desc: "限定麻醉协同计费场景" },
  { key: "include_current_items", label: "合并本次待审明细", desc: "将实时提交审核的项目一并计入" },
  { key: "dedup_by_data_id", label: "按明细唯一号去重", desc: "避免当前提交与历史已记账重复计算" }
];
