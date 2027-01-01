import React from "react";
import { Lock, Settings2 } from "lucide-react";
import { useAuth } from "./AuthContext";
import { BusinessModuleId, MODULE_DEFS, NavTarget } from "./moduleRegistry";

export const ModuleDisabledGuard: React.FC<{
  moduleId: BusinessModuleId;
  onNavigate: (target: NavTarget) => void;
}> = ({ moduleId, onNavigate }) => {
  const { homeOrgId, accessibleOrgs, hasPerm } = useAuth();
  const def = MODULE_DEFS[moduleId];
  const homeObj = accessibleOrgs.find((o) => o.org_code === homeOrgId);
  const isPrimaryUser = homeObj ? homeObj.org_role === "primary" : homeOrgId === "DEFAULT";
  const canManageOrgs = isPrimaryUser && hasPerm("iam:org:edit");

  return (
    <div style={{ maxWidth: 560, margin: "64px auto", textAlign: "center" }}>
      <div
        style={{
          background: "#FFFFFF",
          border: "1px solid var(--va-border)",
          borderTop: `3px solid ${def.accent}`,
          borderRadius: 16,
          padding: "36px 28px",
          boxShadow: "var(--va-shadow-card)"
        }}
      >
        <div
          style={{
            width: 52,
            height: 52,
            borderRadius: 14,
            background: def.soft,
            color: def.accent,
            margin: "0 auto 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center"
          }}
        >
          <Lock size={24} />
        </div>
        <h2 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 800 }}>
          【{def.name}】当前医院未开通
        </h2>
        <p style={{ margin: "0 0 22px", fontSize: 13.5, color: "var(--va-text-muted)", lineHeight: 1.6 }}>
          {def.shortDesc}。该功能在当前医院未开通，历史业务数据均已安全保留；如需开启，请联系管理员在「模块管理中心 → 配置本院功能」中开启。
        </p>
        <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
          >
            返回模块中心
          </button>
          {canManageOrgs && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
              style={{ background: def.accent, borderColor: def.accent }}
            >
              <Settings2 size={14} /> 前往配置本院功能
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
