import React from "react";
import { Plug } from "lucide-react";
import { useModules } from "./ModuleContext";
import { BusinessModuleId, MODULE_DEFS } from "./moduleRegistry";

interface ExtensionSlotProps {
  provider: BusinessModuleId;
  badgeText?: string;
  hostLabel?: string;
  title?: string;
  className?: string;
  onGoModuleHub?: () => void;
  children: React.ReactNode;
  disabledFallback?: React.ReactNode;
}

/** Explicit dashed extension slot that cleanly unmounts when its provider module is disabled. */
export const ExtensionSlot: React.FC<ExtensionSlotProps> = ({
  provider,
  badgeText,
  title,
  className,
  children,
  disabledFallback = null
}) => {
  const { isEnabled } = useModules();
  if (!isEnabled(provider)) {
    return <>{disabledFallback}</>;
  }
  const def = MODULE_DEFS[provider];
  return (
    <div
      className={className ? `va-slot-box ${className}` : "va-slot-box"}
      style={
        {
          "--va-slot-color": def.accent,
          "--va-slot-bg": def.soft
        } as React.CSSProperties
      }
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span className="va-slot-tag">
          <Plug size={11} />
          {badgeText || `插槽 · 来自 ${title || def.name}`}
        </span>
      </div>
      {children}
    </div>
  );
};
