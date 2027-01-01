import React, { useCallback, useEffect, useState } from "react";
import { Briefcase, Building2, ListTree, ShieldCheck, Users } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { DeptManagerTab } from "./DeptManagerTab";
import { MenuManagerTab } from "./MenuManagerTab";
import { PostManagerTab } from "./PostManagerTab";
import { RoleManagerTab } from "./RoleManagerTab";
import { UserManagerTab } from "./UserManagerTab";
import "./iamCenter.css";

interface IamStats {
  users: number | null;
  depts: number | null;
  posts: number | null;
  roles: number | null;
  menus: number | null;
}

const VALID_TABS = new Set(["users", "depts", "posts", "roles", "menus"]);

export const IamCenterModule: React.FC<{
  subTab: string;
  onNavigate?: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const { hasPerm } = useAuth();
  const { isDelegatedSpoke } = useModules();
  const activeTab = VALID_TABS.has(subTab) ? subTab : "users";
  const [stats, setStats] = useState<IamStats>({
    users: null,
    depts: null,
    posts: null,
    roles: null,
    menus: null
  });

  const loadStats = useCallback(async () => {
    const [u, d, p, r, m] = await Promise.all([
      hasPerm("iam:user:view")
        ? apiFetch<{ total: number }>("/api/v1/iam/users?page=1&page_size=1").catch(() => null)
        : Promise.resolve(null),
      hasPerm("iam:dept:view")
        ? apiFetch<{ total: number }>("/api/v1/iam/depts/tree").catch(() => null)
        : Promise.resolve(null),
      hasPerm("iam:post:view")
        ? apiFetch<{ total: number }>("/api/v1/iam/posts").catch(() => null)
        : Promise.resolve(null),
      hasPerm("iam:role:view")
        ? apiFetch<{ total: number }>("/api/v1/iam/roles").catch(() => null)
        : Promise.resolve(null),
      hasPerm("iam:menu:view")
        ? apiFetch<{ total: number }>("/api/v1/iam/menus/tree").catch(() => null)
        : Promise.resolve(null)
    ]);
    setStats({
      users: u?.total ?? null,
      depts: d?.total ?? null,
      posts: p?.total ?? null,
      roles: r?.total ?? null,
      menus: m?.total ?? null
    });
  }, [hasPerm]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const kpiItems: Array<{
    id: string;
    label: string;
    value: number | null;
    icon: React.ReactNode;
    perm: string;
  }> = [
    { id: "users", label: "系统账号", value: stats.users, icon: <Users size={14} />, perm: "iam:user:view" },
    { id: "depts", label: "部门科室", value: stats.depts, icon: <Building2 size={14} />, perm: "iam:dept:view" },
    { id: "posts", label: "岗位模板", value: stats.posts, icon: <Briefcase size={14} />, perm: "iam:post:view" },
    { id: "roles", label: "角色授权", value: stats.roles, icon: <ShieldCheck size={14} />, perm: "iam:role:view" },
    { id: "menus", label: "菜单权限", value: stats.menus, icon: <ListTree size={14} />, perm: "iam:menu:view" }
  ];

  const switchTab = (tabId: string) => {
    onNavigate?.({ tab: "iam", subTab: tabId });
  };

  return (
    <div className="va-page-fill iam-page">
      {/* Full-width Header KPI Strip */}
      <div className="iam-header-strip">
        <div className="iam-header-brand">
          <div className="iam-header-icon">
            <ShieldCheck size={20} />
          </div>
          <div>
            <div className="iam-header-title">
              <span>权限与组织中心</span>
              <span className="va-pill va-pill-indigo">RBAC3 · 三员分立</span>
              <span className="va-pill va-pill-emerald">7 级数据权限</span>
            </div>
            <div className="iam-header-sub">
              统一治理全院用户账号、组织科室架构、岗位默认角色模板、功能菜单与病案数据访问边界
            </div>
          </div>
        </div>

        <div className="iam-kpi-strip">
          {kpiItems
            .filter((it) => hasPerm(it.perm))
            .map((it) => (
              <button
                key={it.id}
                type="button"
                className={`iam-kpi-pill ${activeTab === it.id ? "active" : ""}`}
                onClick={() => switchTab(it.id)}
              >
                {it.icon}
                <span className="iam-kpi-num">{it.value ?? "—"}</span>
                <span className="iam-kpi-label">{it.label}</span>
              </button>
            ))}
        </div>
      </div>

      {isDelegatedSpoke && (
        <div
          style={{
            padding: "8px 14px",
            borderRadius: 8,
            background: "#EEF2FF",
            border: "1px solid #C7D2FE",
            color: "#3730A3",
            fontSize: 12.5,
            fontWeight: 600
          }}
        >
          提示：当前院区处于总院代管模式，规则与基础配置由牵头总院维护；本院账号、部门科室、岗位与角色授权仍由本院自主维护。
        </div>
      )}

      {activeTab === "depts" && <DeptManagerTab onStatsDirty={() => void loadStats()} />}
      {activeTab === "posts" && <PostManagerTab onStatsDirty={() => void loadStats()} />}
      {activeTab === "roles" && <RoleManagerTab onStatsDirty={() => void loadStats()} />}
      {activeTab === "menus" && <MenuManagerTab onStatsDirty={() => void loadStats()} />}
      {activeTab === "users" && <UserManagerTab onStatsDirty={() => void loadStats()} />}
    </div>
  );
};

export default IamCenterModule;
