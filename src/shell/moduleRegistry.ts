export type BusinessModuleId =
  | "risk_dashboard"
  | "audit"
  | "rules"
  | "wiki"
  | "catalog"
  | "data_hub"
  | "api_center"
  | "iam"
  | "ai_hub"
  | "drg"
  | "insur";

export type ModuleId = "module_hub" | "federation" | BusinessModuleId;

/** Legacy tab IDs retained strictly for backward-compatible NavTarget calls inside existing child views. */
export type WorkbenchId =
  | ModuleId
  | "dashboard"
  | "datasets"
  | "pull_config"
  | "ai_config"
  | "drg"
  | "insur";

export interface NavTarget {
  tab: WorkbenchId;
  subTab?: string;
  entityId?: number;
  keyword?: string;
  wikiPageId?: number;
  subMode?: string;
  deptCode?: string;
  queueFilter?: "all" | "blocking" | "high_risk" | "pre_discharge" | "appealing" | "readmission" | "pre_order";
  scene?: string;
}

export interface GovernanceBanner {
  vector_deploy_mode: string;
  llm_deploy_mode: string;
  vector_index_state: string;
  active_vector_dim?: number | null;
  deid_enforced: boolean;
  rerank_enabled: boolean;
  ocr_service_url?: string | null;
}

export interface ModuleTabDef {
  id: string;
  label: string;
  slotProvider?: BusinessModuleId;
  permCode?: string;
}

export interface ModuleDef {
  id: ModuleId;
  name: string;
  shortDesc: string;
  domain: "hub" | "biz" | "knowledge" | "infra";
  accent: string;
  soft: string;
  rgb: string;
  defaultSubTab: string;
  hasSettings?: boolean;
  settingsSubTab?: string;
  permCode?: string;
  tabs: ModuleTabDef[];
}

export const MODULE_DEFS: Record<ModuleId, ModuleDef> = {
  module_hub: {
    id: "module_hub",
    name: "守鉴 VigilAgent",
    shortDesc: "应用总览 · 扩展插槽 · 角色预览",
    domain: "hub",
    accent: "#0F172A",
    soft: "#F1F5F9",
    rgb: "15,23,42",
    defaultSubTab: "overview",
    tabs: [
      { id: "overview", label: "应用总览" },
      { id: "topology", label: "依赖拓扑" },
      { id: "roles", label: "角色预览" }
    ]
  },
  risk_dashboard: {
    id: "risk_dashboard",
    name: "风控态势与飞检",
    shortDesc: "宏观驾驶舱 · 专项飞检自查 · 效果回归评测",
    domain: "biz",
    accent: "#0284C7",
    soft: "#F0F9FF",
    rgb: "2,132,199",
    defaultSubTab: "cockpit",
    tabs: [
      { id: "cockpit", label: "风控驾驶舱" },
      { id: "self_check", label: "专项飞检自查" },
      { id: "eval", label: "效果回归评测", slotProvider: "ai_hub" }
    ]
  },
  audit: {
    id: "audit",
    name: "临床合规智审",
    shortDesc: "事前/事中/预出院审签 · 医保上传前校验 · 巡检与审核策略",
    domain: "biz",
    accent: "#2563EB",
    soft: "#EFF6FF",
    rgb: "37,99,235",
    defaultSubTab: "workbench",
    hasSettings: true,
    settingsSubTab: "settings",
    tabs: [
      { id: "workbench", label: "审签工作台" },
      { id: "pre_order_monitor", label: "事前拦截监控" },
      { id: "pre_upload", label: "上传前校验" },
      { id: "ledgers", label: "闭环台账" },
      { id: "patrol", label: "自动巡检" }
    ]
  },
  rules: {
    id: "rules",
    name: "合规规则引擎",
    shortDesc: "可视化 AST · 专项分组 · 指标字典 · 沙箱",
    domain: "knowledge",
    accent: "#4F46E5",
    soft: "#EEF2FF",
    rgb: "79,70,229",
    defaultSubTab: "editor",
    tabs: [
      { id: "editor", label: "规则工作室" },
      { id: "region_packs", label: "地区规则包" },
      { id: "terms", label: "规则词条库" },
      { id: "groups", label: "专项分组" },
      { id: "indicators", label: "指标字典" },
      { id: "ai_authoring", label: "AI起草", slotProvider: "ai_hub" }
    ]
  },
  wiki: {
    id: "wiki",
    name: "医保政策 Wiki",
    shortDesc: "L1–L4 百科 · 政策体检 · 7层知识图谱 · Copilot",
    domain: "knowledge",
    accent: "#059669",
    soft: "#ECFDF5",
    rgb: "5,150,105",
    defaultSubTab: "pages",
    tabs: [
      { id: "pages", label: "结构化政策百科" },
      { id: "files", label: "原始政策文件库" },
      { id: "lint", label: "政策体检" },
      { id: "graph", label: "7层知识图谱" }
    ]
  },
  catalog: {
    id: "catalog",
    name: "贯标与目录中心",
    shortDesc: "HIS 编码与智能对码 · 国家编码库 · 数据交换",
    domain: "knowledge",
    accent: "#0891B2",
    soft: "#ECFEFF",
    rgb: "8,145,178",
    defaultSubTab: "map",
    tabs: [
      { id: "map", label: "HIS 编码与对码" },
      { id: "std", label: "国家编码库" },
      { id: "exchange", label: "数据交换中心", permCode: "exchange:read" }
    ]
  },
  data_hub: {
    id: "data_hub",
    name: "医院数据枢纽",
    shortDesc: "异构数据源 · 声明式数据集 · HIS契约 · 双轨EMR同步",
    domain: "infra",
    accent: "#475569",
    soft: "#F1F5F9",
    rgb: "71,85,105",
    defaultSubTab: "radar",
    tabs: [
      { id: "radar", label: "接入健康雷达" },
      { id: "datasources", label: "异构数据源" },
      { id: "datasets", label: "声明式数据集" },
      { id: "contracts", label: "HIS契约与ESB" },
      { id: "emr", label: "双轨EMR同步" }
    ]
  },
  api_center: {
    id: "api_center",
    name: "统一接口中心",
    shortDesc: "全量接口目录 · 对接系统与授权 · 联调日志 · 文档导出",
    domain: "infra",
    accent: "#0F766E",
    soft: "#F0FDFA",
    rgb: "15,118,110",
    defaultSubTab: "overview",
    tabs: [
      { id: "overview", label: "运行总览", permCode: "api_center:overview:view" },
      { id: "catalog", label: "接口目录", permCode: "api_center:catalog:view" },
      { id: "systems", label: "对接系统", permCode: "api_center:catalog:view" },
      { id: "logs", label: "调用日志", permCode: "api_center:logs:view" },
      { id: "debugger", label: "在线联调", permCode: "api_center:catalog:view" },
      { id: "docs", label: "对接文档", permCode: "api_center:catalog:view" }
    ]
  },
  iam: {
    id: "iam",
    name: "权限与组织中心",
    shortDesc: "用户账号 · 部门科室 · 岗位模板 · 角色授权 · 菜单权限",
    domain: "infra",
    accent: "#4338CA",
    soft: "#EEF2FF",
    rgb: "67,56,202",
    defaultSubTab: "users",
    permCode: "iam:user:view",
    tabs: [
      { id: "users", label: "用户管理", permCode: "iam:user:view" },
      { id: "depts", label: "部门科室", permCode: "iam:dept:view" },
      { id: "posts", label: "岗位管理", permCode: "iam:post:view" },
      { id: "roles", label: "角色授权", permCode: "iam:role:view" },
      { id: "menus", label: "菜单权限", permCode: "iam:menu:view" }
    ]
  },
  ai_hub: {
    id: "ai_hub",
    name: "AI 智算与安全",
    shortDesc: "三档模式 · 7场景路由 · 强制 PII 脱敏 · Milvus 蓝绿治理",
    domain: "infra",
    accent: "#D97706",
    soft: "#FFFBEB",
    rgb: "217,119,6",
    defaultSubTab: "overview",
    tabs: [
      { id: "overview", label: "运行模式总控" },
      { id: "routes", label: "模型与场景路由" },
      { id: "pii", label: "PII脱敏审计", permCode: "ai_hub:pii:view" },
      { id: "vectors", label: "向量蓝绿治理" }
    ]
  },
  drg: {
    id: "drg",
    name: "DRG / DIP 2.0 控费",
    shortDesc: "多版本入组测算 · DIP 2.0 分值 · 漏编模拟与特例单议",
    domain: "biz",
    accent: "#7C3AED",
    soft: "#F5F3FF",
    rgb: "124,58,237",
    defaultSubTab: "overview",
    tabs: [
      { id: "overview", label: "分组看板与病例" },
      { id: "simulator", label: "DRG/DIP 与 What-If 试算" },
      { id: "special", label: "超支说明与特例单议" }
    ]
  },
  insur: {
    id: "insur",
    name: "慢特病·额度与2301",
    shortDesc: "门诊慢特病管控 · 院科年度预算 · 医保2301交易与白名单",
    domain: "biz",
    accent: "#0D9488",
    soft: "#F0FDFA",
    rgb: "13,148,136",
    defaultSubTab: "chronic",
    tabs: [
      { id: "chronic", label: "门诊慢特病" },
      { id: "budgets", label: "年度预算额度" },
      { id: "tx2301", label: "2301交易与白名单" }
    ]
  },
  federation: {
    id: "federation",
    name: "医共体治理中心",
    shortDesc: "自管/代管双模式 · 统一资产下发工作台 · 远程代管 · 脱敏监管",
    domain: "infra",
    accent: "#1D4ED8",
    soft: "#EFF6FF",
    rgb: "29,78,216",
    defaultSubTab: "cockpit",
    tabs: [
      { id: "cockpit", label: "全局指挥舱" },
      { id: "nodes", label: "成员医院台账" },
      { id: "dispatches", label: "统一资产下发工作台" },
      { id: "delegated", label: "远程代管工作台" },
      { id: "monitor", label: "脱敏监控与审计" },
      { id: "topology", label: "双模式架构" }
    ]
  }
};

export interface NormalizedNav {
  moduleId: ModuleId;
  subTab: string;
  raw: NavTarget;
}

/** Map legacy WorkbenchId / subMode targets cleanly to v5 moduleId + subTab. */
export function normalizeNavTarget(target: NavTarget): NormalizedNav {
  const rawTab = target.tab;
  if (rawTab === "dashboard") {
    return { moduleId: "risk_dashboard", subTab: target.subTab || "cockpit", raw: target };
  }
  if (rawTab === "datasets") {
    return { moduleId: "data_hub", subTab: target.subTab || "datasets", raw: target };
  }
  if (rawTab === "ai_config") {
    return { moduleId: "ai_hub", subTab: target.subTab || "overview", raw: target };
  }
  if (rawTab === "pull_config") {
    const sm = (target.subMode || "").toLowerCase();
    if (sm === "ai") return { moduleId: "ai_hub", subTab: "overview", raw: target };
    if (sm === "emr") return { moduleId: "data_hub", subTab: "emr", raw: target };
    if (sm === "overview") return { moduleId: "data_hub", subTab: "radar", raw: target };
    if (sm === "patrol") return { moduleId: "audit", subTab: "patrol", raw: target };
    return { moduleId: "audit", subTab: "settings", raw: target };
  }
  if (rawTab === "audit" && target.subTab === "gateway") {
    return { moduleId: "api_center", subTab: "debugger", raw: target };
  }
  const modId: ModuleId = rawTab in MODULE_DEFS ? (rawTab as ModuleId) : "module_hub";
  const def = MODULE_DEFS[modId];
  let subTab = target.subTab || "";
  let raw = target;
  if (modId === "catalog") {
    if (subTab === "his") {
      subTab = "map";
      raw = { ...target, subTab: "map", subMode: "his" };
    } else if (subTab === "import") {
      subTab = "map";
      raw = { ...target, subTab: "map", subMode: "import" };
    } else if (subTab === "types") {
      subTab = "std";
      raw = { ...target, subTab: "std", subMode: "types" };
    }
  }
  if (!subTab) {
    if (modId === "rules" && target.subMode === "ai_authoring") subTab = "ai_authoring";
    else subTab = def.defaultSubTab;
  }
  return { moduleId: modId, subTab, raw };
}

export const BUSINESS_MODULE_IDS: BusinessModuleId[] = [
  "risk_dashboard",
  "audit",
  "rules",
  "wiki",
  "catalog",
  "data_hub",
  "api_center",
  "iam",
  "ai_hub",
  "drg",
  "insur"
];

/** Single source of truth: modules visible on a delegated (managed) Spoke hospital. */
export const DELEGATED_SPOKE_VISIBLE_MODULES: ReadonlySet<BusinessModuleId> = new Set<BusinessModuleId>([
  "audit",
  "risk_dashboard",
  "rules",
  "iam"
]);

export function isModuleVisibleInDelegatedSpoke(id: BusinessModuleId): boolean {
  return DELEGATED_SPOKE_VISIBLE_MODULES.has(id);
}
