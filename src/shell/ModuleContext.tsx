import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ApiError,
  DelegatedTarget,
  apiFetch,
  getDelegatedTarget,
  onDelegatedAutoExit,
  onDelegatedChange,
  setDelegatedTarget
} from "../lib/api";
import {
  BUSINESS_MODULE_IDS,
  BusinessModuleId,
  GovernanceBanner,
  isModuleVisibleInDelegatedSpoke
} from "./moduleRegistry";

export interface ModuleKpiItem {
  key: string;
  label: string;
  value: string;
  raw: string;
}

export interface ModuleSummaryApi {
  module_id: BusinessModuleId;
  name: string;
  short_desc: string;
  domain: "biz" | "knowledge" | "infra";
  domain_label: string;
  accent: string;
  soft: string;
  rgb: string;
  hard_deps: BusinessModuleId[];
  badge: string;
  default_roles: string[];
  api_prefixes: string[];
  enabled: boolean;
  kpis: ModuleKpiItem[];
  active_slot_count: number;
  active_slots: string[];
}

export interface ModulePresetApi {
  preset_code: string;
  label: string;
  description: string;
  enabled: Record<BusinessModuleId, boolean>;
}

export interface ExtensionSlotDef {
  slot_id: string;
  host_module: BusinessModuleId;
  provider_module: BusinessModuleId;
  label: string;
}

export interface ModulesOverviewApi {
  tenant_org_id: string;
  enabled: Record<BusinessModuleId, boolean>;
  enabled_count: number;
  total_count: number;
  active_preset: string | null;
  effective_ai_mode: string;
  deid_enforced: boolean;
  modules: ModuleSummaryApi[];
  presets: ModulePresetApi[];
  dependencies: Array<{ from: string; to: string; kind: string }>;
  extension_slots: ExtensionSlotDef[];
}

export interface ModuleAlertItem {
  id: string;
  module_id: BusinessModuleId;
  severity: "danger" | "warn" | "info";
  title: string;
  subtitle: string;
  target_module: BusinessModuleId;
  target_subtab: string;
}

export interface ToggleResult {
  ok: boolean;
  conflict?: {
    message: string;
    missing_dependencies?: BusinessModuleId[];
    dependent_modules?: BusinessModuleId[];
  };
  error?: string;
}

const DEFAULT_ENABLED: Record<BusinessModuleId, boolean> = {
  risk_dashboard: true,
  audit: true,
  rules: true,
  wiki: true,
  catalog: true,
  data_hub: true,
  api_center: true,
  iam: true,
  ai_hub: true,
  drg: false,
  insur: false
};

const DEFAULT_GOV: GovernanceBanner = {
  vector_deploy_mode: "disabled",
  llm_deploy_mode: "disabled",
  vector_index_state: "NEEDS_REBUILD",
  deid_enforced: true,
  rerank_enabled: true
};

export type FederationRole = "standalone" | "hub" | "spoke";
export type FederationManagementMode = "self_managed" | "delegated";

export interface FederationStatus {
  role: FederationRole;
  hub_url_configured: boolean;
  default_install_policy: string;
  app_version: string;
  allow_delegated_manage?: boolean;
  force_self_managed?: boolean;
  capabilities?: string[];
  management_mode?: FederationManagementMode;
  effective_mode?: FederationManagementMode;
  delegated_refused?: boolean;
  visible_modules?: BusinessModuleId[] | null;
  delegated_write_scopes?: BusinessModuleId[];
}

const DEFAULT_FEDERATION_STATUS: FederationStatus = {
  role: "standalone",
  hub_url_configured: false,
  default_install_policy: "auto_ready_activate",
  app_version: "",
  management_mode: "self_managed",
  effective_mode: "self_managed",
  delegated_refused: false
};

interface ModuleContextValue {
  overview: ModulesOverviewApi | null;
  enabled: Record<BusinessModuleId, boolean>;
  alerts: ModuleAlertItem[];
  gov: GovernanceBanner;
  federation: FederationStatus;
  isDelegatedSpoke: boolean;
  delegatedTarget: DelegatedTarget | null;
  enterDelegatedMode: (target: DelegatedTarget) => void;
  exitDelegatedMode: (msg?: string) => void;
  pushToast: (msg: string) => void;
  loading: boolean;
  toast: string;
  clearToast: () => void;
  refreshAll: () => Promise<void>;
  refreshGov: () => Promise<void>;
  toggleModule: (moduleId: BusinessModuleId, targetEnabled: boolean, cascade?: boolean) => Promise<ToggleResult>;
  applyPreset: (presetCode: string) => Promise<boolean>;
  isEnabled: (moduleId: BusinessModuleId) => boolean;
  isModuleAllowedByHub: (moduleId: BusinessModuleId) => boolean;
  hasDelegatedWriteScope: (moduleId: BusinessModuleId) => boolean;
}

const ModuleContext = createContext<ModuleContextValue | null>(null);

export const ModuleProvider: React.FC<{ ctxEpoch: number; children: React.ReactNode }> = ({
  ctxEpoch,
  children
}) => {
  const [overview, setOverview] = useState<ModulesOverviewApi | null>(null);
  const [enabled, setEnabled] = useState<Record<BusinessModuleId, boolean>>(DEFAULT_ENABLED);
  const [alerts, setAlerts] = useState<ModuleAlertItem[]>([]);
  const [gov, setGov] = useState<GovernanceBanner>(DEFAULT_GOV);
  const [federation, setFederation] = useState<FederationStatus>(DEFAULT_FEDERATION_STATUS);
  const [delegatedTarget, setDelegatedTargetState] = useState<DelegatedTarget | null>(() =>
    getDelegatedTarget()
  );
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState("");

  const pushToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? "" : cur)), 3200);
  }, []);

  useEffect(() => {
    const offChange = onDelegatedChange((next) => setDelegatedTargetState(next));
    const offExit = onDelegatedAutoExit((msg) => {
      pushToast(`已自动退出远程代管视角：${msg}`);
    });
    return () => {
      offChange();
      offExit();
    };
  }, [pushToast]);

  const enterDelegatedMode = useCallback((target: DelegatedTarget) => {
    setDelegatedTarget(target);
    setDelegatedTargetState(target);
  }, []);

  const exitDelegatedMode = useCallback(
    (msg?: string) => {
      setDelegatedTarget(null);
      setDelegatedTargetState(null);
      if (msg) pushToast(msg);
    },
    [pushToast]
  );

  const isDelegatedSpoke =
    federation.role === "spoke" && federation.effective_mode === "delegated";

  const refreshGov = useCallback(async () => {
    try {
      const c = await apiFetch<GovernanceBanner>("/api/v1/model-admin/config");
      setGov({
        vector_deploy_mode: c.vector_deploy_mode,
        llm_deploy_mode: c.llm_deploy_mode,
        vector_index_state: c.vector_index_state,
        active_vector_dim: c.active_vector_dim,
        deid_enforced: c.deid_enforced,
        rerank_enabled: c.rerank_enabled,
        ocr_service_url: c.ocr_service_url ?? null
      });
    } catch {
      setGov(DEFAULT_GOV);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    try {
      const [ov, al, fed] = await Promise.all([
        apiFetch<ModulesOverviewApi>("/api/v1/modules").catch(() => null),
        apiFetch<ModuleAlertItem[]>("/api/v1/modules/alerts").catch(() => []),
        apiFetch<FederationStatus>("/api/v1/federation/status").catch(() => DEFAULT_FEDERATION_STATUS)
      ]);
      if (fed && (fed.role === "standalone" || fed.role === "hub" || fed.role === "spoke")) {
        setFederation(fed);
      } else {
        setFederation(DEFAULT_FEDERATION_STATUS);
      }
      if (ov) {
        setOverview(ov);
        const next: Record<BusinessModuleId, boolean> = { ...DEFAULT_ENABLED };
        for (const id of BUSINESS_MODULE_IDS) {
          if (typeof ov.enabled?.[id] === "boolean") next[id] = ov.enabled[id];
        }
        setEnabled(next);
      }
      setAlerts(Array.isArray(al) ? al : []);
    } finally {
      setLoading(false);
    }
    void refreshGov();
  }, [refreshGov]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll, ctxEpoch]);

  const toggleModule = useCallback(
    async (moduleId: BusinessModuleId, targetEnabled: boolean, cascade = false): Promise<ToggleResult> => {
      try {
        await apiFetch(`/api/v1/modules/${moduleId}`, {
          method: "PUT",
          body: JSON.stringify({ enabled: targetEnabled, cascade })
        });
        await refreshAll();
        pushToast(`${targetEnabled ? "已开启" : "已停用"}模块（相关插槽与入口已即时同步）`);
        return { ok: true };
      } catch (e) {
        if (e instanceof ApiError && e.status === 409 && e.code === "MODULE_DEPENDENCY_CONFLICT") {
          const det = (e.detail || {}) as {
            missing_dependencies?: BusinessModuleId[];
            dependent_modules?: BusinessModuleId[];
          };
          return {
            ok: false,
            conflict: {
              message: e.message,
              missing_dependencies: det.missing_dependencies,
              dependent_modules: det.dependent_modules
            }
          };
        }
        const msg = e instanceof Error ? e.message : "切换模块状态失败";
        pushToast(msg);
        return { ok: false, error: msg };
      }
    },
    [refreshAll, pushToast]
  );

  const applyPreset = useCallback(
    async (presetCode: string): Promise<boolean> => {
      try {
        await apiFetch("/api/v1/modules/preset", {
          method: "PUT",
          body: JSON.stringify({ preset_code: presetCode })
        });
        await refreshAll();
        pushToast("已应用医院交付预设，全站模块与插槽已更新");
        return true;
      } catch (e) {
        pushToast(e instanceof Error ? e.message : "应用预设失败");
        return false;
      }
    },
    [refreshAll, pushToast]
  );

  const isEnabled = useCallback((moduleId: BusinessModuleId) => Boolean(enabled[moduleId]), [enabled]);

  const isModuleAllowedByHub = useCallback(
    (moduleId: BusinessModuleId) => {
      if (federation.role !== "spoke") return true;
      if (Array.isArray(federation.visible_modules)) {
        return federation.visible_modules.includes(moduleId);
      }
      if (isDelegatedSpoke) {
        return isModuleVisibleInDelegatedSpoke(moduleId);
      }
      return true;
    },
    [federation.role, federation.visible_modules, isDelegatedSpoke]
  );

  const hasDelegatedWriteScope = useCallback(
    (moduleId: BusinessModuleId) => {
      if (!isDelegatedSpoke) return true;
      return Boolean(federation.delegated_write_scopes?.includes(moduleId));
    },
    [isDelegatedSpoke, federation.delegated_write_scopes]
  );

  return (
    <ModuleContext.Provider
      value={{
        overview,
        enabled,
        alerts,
        gov,
        federation,
        isDelegatedSpoke,
        delegatedTarget,
        enterDelegatedMode,
        exitDelegatedMode,
        pushToast,
        loading,
        toast,
        clearToast: () => setToast(""),
        refreshAll,
        refreshGov,
        toggleModule,
        applyPreset,
        isEnabled,
        isModuleAllowedByHub,
        hasDelegatedWriteScope
      }}
    >
      {children}
    </ModuleContext.Provider>
  );
};

export function useModules(): ModuleContextValue {
  const ctx = useContext(ModuleContext);
  if (!ctx) throw new Error("useModules must be used inside ModuleProvider");
  return ctx;
}
