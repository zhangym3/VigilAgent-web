import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Building2, Check, RefreshCw, ShieldAlert, X } from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { useModules } from "../../shell/ModuleContext";
import { BusinessModuleId } from "../../shell/moduleRegistry";
import { OrgItem } from "./iamTypes";
import "./iamCenter.css";

interface OrgModuleItem {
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
  enabled: boolean;
}

interface OrgModulePreset {
  preset_code: string;
  label: string;
  description: string;
  enabled: Record<BusinessModuleId, boolean>;
}

interface OrgModulesConfigResp {
  org_code: string;
  org_name?: string;
  short_name?: string;
  org_role?: string;
  org_level_label?: string;
  enabled: Record<BusinessModuleId, boolean>;
  enabled_count: number;
  total_count: number;
  active_preset: string | null;
  active_preset_label: string | null;
  modules: OrgModuleItem[];
  presets: OrgModulePreset[];
}

const DOMAIN_META: Array<{ key: "biz" | "knowledge" | "infra"; title: string; color: string }> = [
  { key: "biz", title: "业务运营域", color: "#2563EB" },
  { key: "knowledge", title: "规则与知识域", color: "#4F46E5" },
  { key: "infra", title: "IT 与智算底座域", color: "#475569" }
];

export const OrgModulesDrawer: React.FC<{
  org: OrgItem;
  onClose: () => void;
  onChanged: () => void;
}> = ({ org, onClose, onChanged }) => {
  const { activeOrgId, refreshMe } = useAuth();
  const { refreshAll } = useModules();
  const [config, setConfig] = useState<OrgModulesConfigResp | null>(null);
  const [loading, setLoading] = useState(false);
  const [busyKey, setBusyKey] = useState("");
  const [msg, setMsg] = useState<{ text: string; isErr?: boolean } | null>(null);
  const [pendingPreset, setPendingPreset] = useState<OrgModulePreset | null>(null);
  const [conflict, setConflict] = useState<{
    moduleId: BusinessModuleId;
    moduleName: string;
    targetEnabled: boolean;
    message: string;
  } | null>(null);

  const flash = useCallback((text: string, isErr?: boolean) => {
    setMsg({ text, isErr });
    window.setTimeout(() => setMsg((cur) => (cur?.text === text ? null : cur)), 3800);
  }, []);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<OrgModulesConfigResp>(
        `/api/v1/orgs/${encodeURIComponent(org.org_code)}/modules`
      );
      setConfig(res);
    } catch (e) {
      flash(e instanceof Error ? e.message : "加载医院功能配置失败", true);
    } finally {
      setLoading(false);
    }
  }, [org.org_code, flash]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const syncAfterMutation = useCallback(async () => {
    onChanged();
    if (org.org_code === activeOrgId) {
      await Promise.all([refreshAll(), refreshMe()]);
    }
  }, [org.org_code, activeOrgId, onChanged, refreshAll, refreshMe]);

  const nameById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const m of config?.modules || []) map[m.module_id] = m.name;
    return map;
  }, [config]);

  const presetDiff = useMemo(() => {
    if (!config || !pendingPreset) return null;
    const toEnable: string[] = [];
    const toDisable: string[] = [];
    for (const m of config.modules) {
      const cur = Boolean(config.enabled[m.module_id]);
      const next = Boolean(pendingPreset.enabled[m.module_id]);
      if (!cur && next) toEnable.push(m.name);
      if (cur && !next) toDisable.push(m.name);
    }
    return { toEnable, toDisable };
  }, [config, pendingPreset]);

  const toggleModule = async (m: OrgModuleItem, targetEnabled: boolean, cascade = false) => {
    setBusyKey(m.module_id);
    try {
      const res = await apiFetch<OrgModulesConfigResp>(
        `/api/v1/orgs/${encodeURIComponent(org.org_code)}/modules/${encodeURIComponent(m.module_id)}`,
        {
          method: "PUT",
          body: JSON.stringify({ enabled: targetEnabled, cascade })
        }
      );
      setConfig((prev) => ({
        ...(prev || {}),
        ...res,
        org_name: prev?.org_name ?? org.org_name,
        short_name: prev?.short_name ?? org.short_name,
        org_role: prev?.org_role ?? org.org_role,
        org_level_label: prev?.org_level_label ?? org.org_level_label
      }));
      setConflict(null);
      setPendingPreset(null);
      flash(`已${targetEnabled ? "开启" : "停用"}【${m.name}】${cascade ? "（含关联强依赖）" : ""}`);
      await syncAfterMutation();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === "MODULE_DEPENDENCY_CONFLICT") {
        setConflict({
          moduleId: m.module_id,
          moduleName: m.name,
          targetEnabled,
          message: e.message
        });
      } else {
        flash(e instanceof Error ? e.message : "切换模块状态失败", true);
      }
    } finally {
      setBusyKey("");
    }
  };

  const confirmPreset = async () => {
    if (!pendingPreset) return;
    setBusyKey(`preset:${pendingPreset.preset_code}`);
    try {
      const res = await apiFetch<OrgModulesConfigResp>(
        `/api/v1/orgs/${encodeURIComponent(org.org_code)}/modules/preset`,
        {
          method: "PUT",
          body: JSON.stringify({ preset_code: pendingPreset.preset_code })
        }
      );
      setConfig((prev) => ({
        ...(prev || {}),
        ...res,
        org_name: prev?.org_name ?? org.org_name,
        short_name: prev?.short_name ?? org.short_name,
        org_role: prev?.org_role ?? org.org_role,
        org_level_label: prev?.org_level_label ?? org.org_level_label
      }));
      flash(`已为【${org.short_name || org.org_name}】套用「${pendingPreset.label}」模板`);
      setPendingPreset(null);
      await syncAfterMutation();
    } catch (e) {
      flash(e instanceof Error ? e.message : "套用模板失败", true);
    } finally {
      setBusyKey("");
    }
  };

  const isPrimaryOrg = org.org_role === "primary";

  return (
    <div className="iam-drawer-backdrop" onClick={onClose}>
      <div className="iam-drawer" style={{ width: 620 }} onClick={(e) => e.stopPropagation()}>
        <div className="iam-drawer-head">
          <div style={{ display: "flex", gap: 11, alignItems: "flex-start", minWidth: 0 }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: isPrimaryOrg ? "#4338CA" : "#0284C7",
                color: "#FFFFFF",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              <Building2 size={18} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
                  功能模块配置 · {org.short_name || org.org_name}
                </span>
                <span className={`va-pill ${isPrimaryOrg ? "va-pill-indigo" : "va-pill-blue"}`}>
                  {isPrimaryOrg ? "牵头总院" : "成员医院"}
                </span>
                <span className="va-pill va-pill-slate iam-mono">{org.org_code}</span>
              </div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 3 }}>
                {org.org_name} · {org.org_level_label}
                {config ? ` · 当前已开启 ${config.enabled_count} / ${config.total_count} 项` : ""}
                {org.org_code === activeOrgId ? "（保存后将立即刷新当前视角菜单）" : ""}
              </div>
            </div>
          </div>
          <button type="button" className="va-icon-btn" onClick={onClose} aria-label="关闭">
            <X size={16} />
          </button>
        </div>

        <div className="iam-drawer-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {msg && (
            <div
              className="card"
              style={{
                padding: "8px 12px",
                fontSize: 12.5,
                background: msg.isErr ? "#FEF2F2" : "#F0FDF4",
                borderColor: msg.isErr ? "#FECACA" : "#BBF7D0",
                color: msg.isErr ? "#991B1B" : "#166534"
              }}
            >
              {msg.text}
            </div>
          )}

          {loading && !config ? (
            <div style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
              正在加载【{org.short_name || org.org_name}】的功能开关配置...
            </div>
          ) : config ? (
            <>
              {/* Template / Preset quick apply with diff confirmation */}
              <div
                style={{
                  border: "1px solid #E2E8F0",
                  borderRadius: 10,
                  padding: 12,
                  background: "#F8FAFC",
                  display: "flex",
                  flexDirection: "column",
                  gap: 9
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                    快速套用医院交付模板
                  </div>
                  <span className="va-pill va-pill-slate" style={{ fontSize: 11 }}>
                    {config.active_preset_label ? `当前匹配：${config.active_preset_label}` : "当前：自定义组合"}
                  </span>
                </div>
                <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                  {config.presets.map((p) => {
                    const isAct = config.active_preset === p.preset_code;
                    const isSel = pendingPreset?.preset_code === p.preset_code;
                    return (
                      <button
                        key={p.preset_code}
                        type="button"
                        className={`va-btn va-btn-sm ${isAct || isSel ? "va-btn-accent" : ""}`}
                        disabled={Boolean(busyKey)}
                        title={p.description}
                        onClick={() => setPendingPreset(isSel ? null : p)}
                      >
                        {isAct && <Check size={12} />}
                        {p.label}
                      </button>
                    );
                  })}
                </div>
                {pendingPreset && presetDiff && (
                  <div
                    style={{
                      border: "1px solid #FCD34D",
                      background: "#FFFBEB",
                      borderRadius: 8,
                      padding: "10px 12px",
                      fontSize: 12,
                      color: "#78350F",
                      display: "flex",
                      flexDirection: "column",
                      gap: 7
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                      <AlertTriangle size={14} />
                      确认将「{org.short_name || org.org_name}」切换为「{pendingPreset.label}」？
                    </div>
                    <div style={{ color: "#92400E" }}>{pendingPreset.description}</div>
                    {presetDiff.toEnable.length === 0 && presetDiff.toDisable.length === 0 ? (
                      <div>当前已完全符合该模板配置，无需变更。</div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                        {presetDiff.toEnable.length > 0 && (
                          <div>
                            <strong>将新开启：</strong>
                            {presetDiff.toEnable.join("、")}
                          </div>
                        )}
                        {presetDiff.toDisable.length > 0 && (
                          <div style={{ color: "#B91C1C" }}>
                            <strong>将停用（保留历史数据）：</strong>
                            {presetDiff.toDisable.join("、")}
                          </div>
                        )}
                      </div>
                    )}
                    <div style={{ display: "flex", justifyContent: "flex-end", gap: 7, marginTop: 2 }}>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        onClick={() => setPendingPreset(null)}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        className="va-btn va-btn-sm va-btn-accent"
                        disabled={
                          Boolean(busyKey) ||
                          (presetDiff.toEnable.length === 0 && presetDiff.toDisable.length === 0)
                        }
                        onClick={() => void confirmPreset()}
                      >
                        {busyKey === `preset:${pendingPreset.preset_code}` ? "套用中..." : "确认套用模板"}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Per-domain module toggles */}
              {DOMAIN_META.map((dom) => {
                const items = config.modules.filter((m) => m.domain === dom.key);
                if (items.length === 0) return null;
                return (
                  <div key={dom.key} style={{ display: "flex", flexDirection: "column", gap: 7 }}>
                    <div
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: dom.color,
                        display: "flex",
                        alignItems: "center",
                        gap: 6
                      }}
                    >
                      <span
                        style={{
                          width: 3,
                          height: 12,
                          borderRadius: 2,
                          background: dom.color,
                          display: "inline-block"
                        }}
                      />
                      <span>{dom.title}</span>
                      <span style={{ fontWeight: 500, color: "#94A3B8" }}>
                        （已开 {items.filter((x) => x.enabled).length} / {items.length}）
                      </span>
                    </div>
                    <div
                      style={{
                        border: "1px solid #E2E8F0",
                        borderRadius: 10,
                        overflow: "hidden",
                        background: "#FFFFFF"
                      }}
                    >
                      {items.map((m, idx) => {
                        const lockedPrimaryIam = isPrimaryOrg && m.module_id === "iam";
                        const depLabels = (m.hard_deps || []).map((d) => nameById[d] || d);
                        return (
                          <div
                            key={m.module_id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 12,
                              padding: "10px 13px",
                              borderTop: idx === 0 ? "none" : "1px solid #F1F5F9",
                              background: m.enabled ? "#FFFFFF" : "#F8FAFC"
                            }}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                                <span
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: 99,
                                    background: m.enabled ? m.accent : "#CBD5E1",
                                    display: "inline-block"
                                  }}
                                />
                                <span
                                  style={{
                                    fontSize: 13.5,
                                    fontWeight: 700,
                                    color: m.enabled ? "#0F172A" : "#64748B"
                                  }}
                                >
                                  {m.name}
                                </span>
                                {lockedPrimaryIam && (
                                  <span
                                    className="va-pill va-pill-indigo"
                                    style={{ fontSize: 10.5, padding: "1px 6px" }}
                                  >
                                    总院必开
                                  </span>
                                )}
                                {depLabels.length > 0 && (
                                  <span
                                    className="va-pill va-pill-slate"
                                    style={{ fontSize: 10.5, padding: "1px 6px" }}
                                  >
                                    强依赖 {depLabels.join("、")}
                                  </span>
                                )}
                              </div>
                              <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                                {m.short_desc}
                              </div>
                            </div>
                            <button
                              type="button"
                              className={`va-toggle ${m.enabled ? "on" : ""}`}
                              style={{ "--t-color": m.accent, flexShrink: 0 } as React.CSSProperties}
                              disabled={lockedPrimaryIam || Boolean(busyKey)}
                              onClick={() => void toggleModule(m, !m.enabled, false)}
                              aria-label={`切换${org.short_name || org.org_name}的${m.name}`}
                              title={
                                lockedPrimaryIam
                                  ? "牵头总院必须保持权限与组织中心开启"
                                  : m.enabled
                                  ? "点击停用此模块（历史数据保留）"
                                  : "点击开启此模块"
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}

              <div
                style={{
                  fontSize: 11.5,
                  color: "#64748B",
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  borderRadius: 8,
                  padding: "8px 11px",
                  display: "flex",
                  alignItems: "center",
                  gap: 6
                }}
              >
                <ShieldAlert size={13} style={{ flexShrink: 0 }} />
                <span>
                  停用某功能仅对该医院隐藏入口并拦截任务，所有历史业务数据均安全保留，随时可重新开启。
                </span>
              </div>
            </>
          ) : null}
        </div>

        <div className="iam-drawer-foot">
          <button
            type="button"
            className="va-btn va-btn-sm"
            onClick={() => void loadConfig()}
            disabled={loading}
          >
            <RefreshCw size={12} /> 刷新
          </button>
          <button type="button" className="va-btn" onClick={onClose}>
            完成
          </button>
        </div>

        {conflict && (
          <div className="modal-backdrop" onClick={() => setConflict(null)}>
            <div className="modal-box" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <h3 style={{ margin: "0 0 8px", fontSize: 16 }}>存在强依赖模块</h3>
              <p style={{ margin: "0 0 18px", fontSize: 13, color: "#475569", lineHeight: 1.6 }}>
                {conflict.message}
              </p>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="btn" onClick={() => setConflict(null)}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={Boolean(busyKey)}
                  onClick={() => {
                    const m = config?.modules.find((x) => x.module_id === conflict.moduleId);
                    if (m) void toggleModule(m, conflict.targetEnabled, true);
                  }}
                >
                  确认级联执行
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
