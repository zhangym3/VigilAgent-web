import React, { useState } from "react";
import { Lock, Power } from "lucide-react";
import { getHostContext } from "../lib/api";
import { useModules } from "./ModuleContext";
import { BusinessModuleId, MODULE_DEFS, NavTarget } from "./moduleRegistry";

const ADMIN_ROLES = new Set(["sys_admin", "admin", "super_admin", "director", "operator"]);

export const ModuleDisabledGuard: React.FC<{
  moduleId: BusinessModuleId;
  onNavigate: (target: NavTarget) => void;
}> = ({ moduleId, onNavigate }) => {
  const { toggleModule } = useModules();
  const [busy, setBusy] = useState(false);
  const def = MODULE_DEFS[moduleId];
  const role = (getHostContext().actorRole || "").toLowerCase();
  const canEnable = ADMIN_ROLES.has(role);

  const handleEnable = async () => {
    setBusy(true);
    try {
      await toggleModule(moduleId, true, true);
    } finally {
      setBusy(false);
    }
  };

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
          【{def.name}】当前未启用
        </h2>
        <p style={{ margin: "0 0 22px", fontSize: 13.5, color: "var(--va-text-muted)", lineHeight: 1.6 }}>
          {def.shortDesc}。停用期间仅隐藏入口并暂停对应任务，所有历史业务数据均已安全保留，重新开启即可立即恢复。
        </p>
        <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
          <button
            type="button"
            className="btn"
            onClick={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
          >
            返回模块中心
          </button>
          {canEnable && (
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => void handleEnable()}
              style={{ background: def.accent, borderColor: def.accent }}
            >
              <Power size={14} /> {busy ? "开启中..." : "立即开启模块"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
