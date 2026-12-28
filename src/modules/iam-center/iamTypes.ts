export interface DeptNode {
  id: number;
  parent_id: number | null;
  ancestors: string;
  dept_code: string;
  dept_name: string;
  dept_type: "hospital" | "campus" | "admin" | "clinical" | "nursing";
  his_dept_code: string;
  leader_user_id: number | null;
  sort_order: number;
  status: "active" | "disabled";
  user_count: number;
  children?: DeptNode[];
}

export interface PostItem {
  id: number;
  post_code: string;
  post_name: string;
  post_category: "mgmt" | "audit" | "clinical" | "it" | "sec";
  default_role_codes: string[];
  sort_order: number;
  status: "active" | "disabled";
  remark: string;
  user_count: number;
}

export interface UserRoleRef {
  id: number;
  role_code: string;
  role_name: string;
}

export interface UserPostRef {
  id: number;
  post_code: string;
  post_name: string;
  is_primary: boolean;
}

export interface UserItem {
  id: number;
  username: string;
  real_name: string;
  phone_masked: string;
  email: string;
  dept_id: number | null;
  dept_name: string;
  dept_code: string;
  his_doctor_code: string;
  status: "active" | "disabled" | "locked";
  failed_login_count: number;
  must_change_pwd: boolean;
  is_builtin: boolean;
  last_login_at: string | null;
  roles: UserRoleRef[];
  posts: UserPostRef[];
}

export interface OrgItem {
  id: number;
  org_code: string;
  org_name: string;
  short_name: string;
  consortium_code: string;
  org_role: "primary" | "member";
  org_role_label: string;
  parent_org_code: string | null;
  org_level: string;
  org_level_label: string;
  org_category: string;
  org_category_label: string;
  fixmedins_code: string;
  his_org_codes: string[];
  region_tag: string;
  budget_share_ratio: string;
  status: "active" | "disabled" | "onboarding";
  module_summary?: {
    enabled_count: number;
    total_count: number;
    active_preset: string | null;
    active_preset_label: string | null;
  };
  created_at?: string | null;
  updated_at?: string | null;
}

export interface RoleItem {
  id: number;
  role_code: string;
  role_name: string;
  data_scope: number;
  is_builtin: boolean;
  sort_order: number;
  status: "active" | "disabled";
  remark: string;
  user_count: number;
  menu_count: number;
  dept_ids: number[];
  org_codes?: string[];
}

export interface MenuNode {
  id: number;
  parent_id: number | null;
  menu_type: "M" | "C" | "T" | "F";
  menu_code: string;
  menu_name: string;
  module_id: string | null;
  sub_tab: string | null;
  perm_code: string | null;
  icon: string | null;
  sort_order: number;
  visible: boolean;
  status: "active" | "disabled";
  is_builtin?: boolean;
  children?: MenuNode[];
}

export const DATA_SCOPE_LABELS: Record<number, { label: string; desc: string; pill: string }> = {
  0: { label: "全医共体", desc: "可跨院查阅牵头总院及全部成员分院（聚合态只读）", pill: "pill-blue" },
  6: { label: "指定成员医院", desc: "仅可访问勾选授权的片区成员医院", pill: "pill-purple" },
  1: { label: "全院数据", desc: "可访问当前医院全部科室与病案", pill: "pill-green" },
  2: { label: "自定义科室", desc: "仅可访问勾选指定的科室集合", pill: "pill-blue" },
  3: { label: "本科及下级", desc: "本部门及其所有下级子科室/病区", pill: "pill-purple" },
  4: { label: "仅本科室", desc: "严格限定为所属主部门", pill: "pill-amber" },
  5: { label: "仅本人数据", desc: "仅可访问本人经治（HIS工号）病案", pill: "pill-gray" }
};

export const ORG_LEVEL_LABELS: Record<string, string> = {
  grade_3a: "三级甲等",
  grade_3b: "三级乙等",
  grade_2a: "二级甲等",
  grade_2b: "二级乙等",
  grade_1: "一级医院",
  township: "乡镇卫生院",
  community: "社区卫生服务中心"
};

export const ORG_CATEGORY_LABELS: Record<string, string> = {
  general: "综合医院",
  tcm: "中医医院",
  mch: "妇幼保健院",
  township_clinic: "基层卫生院"
};

export const ORG_STATUS_LABELS: Record<string, { label: string; pill: string }> = {
  active: { label: "运行中", pill: "va-pill-emerald" },
  onboarding: { label: "接入初始化", pill: "va-pill-amber" },
  disabled: { label: "已停用", pill: "va-pill-slate" }
};

export const DEPT_TYPE_LABELS: Record<string, string> = {
  hospital: "总院",
  campus: "院区",
  admin: "职能",
  clinical: "临床",
  nursing: "护理"
};

export const POST_CAT_LABELS: Record<string, string> = {
  mgmt: "院务管理",
  audit: "医保审核",
  clinical: "临床医疗",
  it: "信息运维",
  sec: "安全合规"
};

export const MENU_TYPE_LABELS: Record<string, { label: string; pill: string }> = {
  M: { label: "域目录", pill: "pill-gray" },
  C: { label: "模块", pill: "pill-blue" },
  T: { label: "页签", pill: "pill-green" },
  F: { label: "按钮权限", pill: "pill-amber" }
};
