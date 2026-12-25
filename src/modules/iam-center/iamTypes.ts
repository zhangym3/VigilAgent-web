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
  1: { label: "全院数据", desc: "可访问当前租户全部科室与病案", pill: "pill-green" },
  2: { label: "自定义科室", desc: "仅可访问勾选指定的科室集合", pill: "pill-blue" },
  3: { label: "本科及下级", desc: "本部门及其所有下级子科室/病区", pill: "pill-purple" },
  4: { label: "仅本科室", desc: "严格限定为所属主部门", pill: "pill-amber" },
  5: { label: "仅本人数据", desc: "仅可访问本人经治（HIS工号）病案", pill: "pill-gray" }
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
