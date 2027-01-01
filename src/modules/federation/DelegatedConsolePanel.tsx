import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Database,
  LogOut,
  Network,
  RefreshCw,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Tag
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { PatrolCenterTab } from "../../views/catalog-map/PatrolCenterTab";
import { PreDischargeDictTab } from "../../views/pull-config/PreDischargeDictTab";
import { ApprovalPolicyTab } from "../../views/audit-workbench/ApprovalPolicyTab";
import { PolicyConfigPanel } from "../../views/rule-studio/PolicyConfigPanel";
import { AiSecurityModule } from "../ai-security/AiSecurityModule";
import { ApiDocsTab } from "../api-center/ApiDocsTab";
import { ApiLogsTab } from "../api-center/ApiLogsTab";
import { ApiSystemsTab } from "../api-center/ApiSystemsTab";
import { ApiCategoryMeta } from "../api-center/apiCenterTypes";
import { CatalogMapModule } from "../catalog-map/CatalogMapModule";
import { DataHubModule } from "../data-hub/DataHubModule";
import { IamCenterModule } from "../iam-center/IamCenterModule";
import { InsurCenterModule } from "../insur-center/InsurCenterModule";
import { PolicyWikiModule } from "../policy-wiki/PolicyWikiModule";
import { RuleStudioModule } from "../rule-studio/RuleStudioModule";
import {
  FedNodeItem,
  SpokeFoundationReadiness,
  SpokeReadonlyHealth
} from "./federationTypes";

export type DelegatedGroupId = "sync" | "data_hub" | "catalog_wiki" | "rules" | "api_ai" | "ops_iam";

const GROUP_ITEMS: Array<{ id: DelegatedGroupId; label: string; icon: React.ReactNode }> = [
  { id: "sync", label: "1. 就绪与同步", icon: <Activity size={13} /> },
  { id: "data_hub", label: "2. 医院数据枢纽", icon: <Database size={13} /> },
  { id: "catalog_wiki", label: "3. 目录与 Wiki", icon: <Tag size={13} /> },
  { id: "rules", label: "4. 规则与字典", icon: <SlidersHorizontal size={13} /> },
  { id: "api_ai", label: "5. 接口与 AI 安全", icon: <Network size={13} /> },
  { id: "ops_iam", label: "6. 策略/模块/IAM", icon: <Settings2 size={13} /> }
];

const DEFAULT_DELEGATED_IDS = ["audit", "risk_dashboard", "rules", "iam"];
const L1_BIZ_IDS = new Set(["audit", "risk_dashboard", "iam", "drg", "insur"]);
const L2_KNOWLEDGE_IDS = new Set(["rules", "wiki"]);
const L3_INFRA_IDS = new Set(["data_hub", "catalog", "api_center", "ai_hub"]);
const DELEGATABLE_WRITE_SCOPE_IDS = new Set(["data_hub", "catalog", "api_center", "ai_hub", "wiki", "insur"]);
const ALL_DELEGATABLE_SCOPES = ["data_hub", "catalog", "api_center", "ai_hub", "wiki", "insur"];

const SpokeModulesPanel: React.FC<{
  node: FedNodeItem;
  onNodeUpdated?: () => Promise<void> | void;
  notify: (msg: string, isErr?: boolean) => void;
}> = ({ node, onNodeUpdated, notify }) => {
  const [modules, setModules] = useState<Array<{ module_id: string; name: string; enabled: boolean; domain_label?: string }>>([]);
  const [customVisible, setCustomVisible] = useState<string[] | null>(
    Array.isArray(node.visible_modules) ? node.visible_modules : null
  );
  const [effectiveVisible, setEffectiveVisible] = useState<string[]>(
    Array.isArray(node.effective_visible_modules)
      ? node.effective_visible_modules
      : Array.isArray(node.visible_modules)
      ? node.visible_modules
      : node.management_mode === "delegated"
      ? DEFAULT_DELEGATED_IDS
      : []
  );
  const [writeScopes, setWriteScopes] = useState<string[]>(
    Array.isArray(node.delegated_write_scopes) ? node.delegated_write_scopes : []
  );
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState<string>("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [modRes, nodeRes] = await Promise.all([
        apiFetch<{ modules?: Array<{ module_id: string; name: string; enabled: boolean; domain_label?: string }> }>("/api/v1/modules"),
        apiFetch<{ items?: FedNodeItem[] }>("/api/v1/federation/admin/nodes").catch(() => null)
      ]);
      const mods = modRes.modules || [];
      setModules(mods);
      const latest = nodeRes?.items?.find((x) => x.node_code === node.node_code) || node;
      const cv = Array.isArray(latest.visible_modules) ? latest.visible_modules : null;
      setCustomVisible(cv);
      if (Array.isArray(latest.effective_visible_modules)) {
        setEffectiveVisible(latest.effective_visible_modules);
      } else if (cv !== null) {
        setEffectiveVisible(cv);
      } else if ((latest.management_mode || "self_managed") === "delegated") {
        setEffectiveVisible([...DEFAULT_DELEGATED_IDS]);
      } else {
        setEffectiveVisible(mods.map((m) => m.module_id));
      }
      setWriteScopes(Array.isArray(latest.delegated_write_scopes) ? latest.delegated_write_scopes : []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载分院模块开关失败", true);
    } finally {
      setLoading(false);
    }
  }, [node, notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const pushPolicy = async (
    nextVisible: string[] | null,
    nextScopes: string[],
    successMsg: string
  ) => {
    const res = await apiFetch<{
      wake_result?: { triggered?: boolean; error?: string | null };
    }>(`/api/v1/federation/admin/nodes/${encodeURIComponent(node.node_code)}`, {
      method: "PUT",
      body: JSON.stringify({
        visible_modules: nextVisible,
        delegated_write_scopes: nextScopes
      })
    });
    if (res.wake_result?.triggered) {
      notify(`${successMsg}，已立即唤醒分院同步`);
    } else if (res.wake_result && res.wake_result.triggered === false) {
      notify(
        `${successMsg}（分院当前离线或暂不可达，将于下次心跳自动生效）`
      );
    } else {
      notify(successMsg);
    }
    await load();
    await onNodeUpdated?.();
  };

  const toggleVisible = async (moduleId: string, nextVal: boolean) => {
    const mod = modules.find((m) => m.module_id === moduleId);
    const label = mod?.name || moduleId;
    const baseVisible = Array.isArray(customVisible)
      ? [...customVisible]
      : [...effectiveVisible];
    setSavingId(moduleId);
    try {
      if (nextVal) {
        if (mod && !mod.enabled) {
          await apiFetch(`/api/v1/modules/${moduleId}`, {
            method: "PUT",
            body: JSON.stringify({ enabled: true, cascade: true })
          });
        }
        const nextVisible = Array.from(new Set([...baseVisible, moduleId]));
        // Semi-delegated Plan B: enabling an L3 infra module grants write scope by default (toggleable to read-only)
        const nextScopes = L3_INFRA_IDS.has(moduleId)
          ? Array.from(new Set([...writeScopes, moduleId]))
          : [...writeScopes];
        await pushPolicy(
          nextVisible,
          nextScopes,
          L3_INFRA_IDS.has(moduleId)
            ? `已开放分院「${label}」并下放维护权`
            : `已开放分院可见模块「${label}」`
        );
      } else {
        const nextVisible = baseVisible.filter((id) => id !== moduleId);
        const nextScopes = writeScopes.filter((id) => id !== moduleId);
        await pushPolicy(nextVisible, nextScopes, `已隐藏分院模块「${label}」（总院代管仍可用）`);
        if ((moduleId === "drg" || moduleId === "insur") && mod?.enabled) {
          try {
            await apiFetch(`/api/v1/modules/${moduleId}`, {
              method: "PUT",
              body: JSON.stringify({ enabled: false })
            });
            await load();
          } catch {
            // Optional best-effort disable for non-core modules
          }
        }
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "更新分院可见模块失败", true);
    } finally {
      setSavingId("");
    }
  };

  const toggleWriteScope = async (moduleId: string, grantWrite: boolean) => {
    const mod = modules.find((m) => m.module_id === moduleId);
    const label = mod?.name || moduleId;
    const baseVisible = Array.isArray(customVisible)
      ? [...customVisible]
      : [...effectiveVisible];
    const nextScopes = grantWrite
      ? Array.from(new Set([...writeScopes, moduleId]))
      : writeScopes.filter((id) => id !== moduleId);
    setSavingId(`ws:${moduleId}`);
    try {
      await pushPolicy(
        baseVisible,
        nextScopes,
        grantWrite ? `已向分院下放「${label}」维护权` : `已收回分院「${label}」写权限（保持只读）`
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "切换维护权失败", true);
    } finally {
      setSavingId("");
    }
  };

  const resetDefault = async () => {
    setSavingId("__reset__");
    try {
      await pushPolicy(null, [], "已恢复托管模式默认可见模块（4 项，无额外写权限下放）");
    } catch (e) {
      notify(e instanceof Error ? e.message : "恢复默认失败", true);
    } finally {
      setSavingId("");
    }
  };

  const enableAll = async () => {
    if (modules.length === 0) return;
    setSavingId("__all__");
    try {
      for (const m of modules) {
        if (!m.enabled) {
          await apiFetch(`/api/v1/modules/${m.module_id}`, {
            method: "PUT",
            body: JSON.stringify({ enabled: true, cascade: true })
          });
        }
      }
      await pushPolicy(
        modules.map((m) => m.module_id),
        ALL_DELEGATABLE_SCOPES,
        `已向分院全选开放全部 ${modules.length} 项模块并下放维护权`
      );
    } catch (e) {
      notify(e instanceof Error ? e.message : "全选开放失败", true);
    } finally {
      setSavingId("");
    }
  };

  const visibleCount = modules.filter((m) => effectiveVisible.includes(m.module_id) && m.enabled).length;
  const isDelegated = (node.management_mode || "self_managed") === "delegated";

  const renderCard = (m: { module_id: string; name: string; enabled: boolean; domain_label?: string }) => {
    const isVisible = effectiveVisible.includes(m.module_id) && m.enabled;
    const isL3 = L3_INFRA_IDS.has(m.module_id);
    const canToggleWrite = isDelegated && DELEGATABLE_WRITE_SCOPE_IDS.has(m.module_id);
    const hasWrite = writeScopes.includes(m.module_id);
    const isBusy =
      savingId === m.module_id ||
      savingId === `ws:${m.module_id}` ||
      savingId === "__all__" ||
      savingId === "__reset__";

    let badgeText = "分院隐藏（总院代管）";
    let badgeBg = "#F1F5F9";
    let badgeColor = "#64748B";
    if (isVisible) {
      if (m.module_id === "rules" && isDelegated) {
        badgeText = "只读";
        badgeBg = "#E0E7FF";
        badgeColor = "#3730A3";
      } else if (m.module_id === "wiki" && isDelegated) {
        badgeText = hasWrite ? "可编辑" : "只读+AI问答";
        badgeBg = hasWrite ? "#FEF3C7" : "#E0E7FF";
        badgeColor = hasWrite ? "#B45309" : "#3730A3";
      } else if (m.module_id === "insur" && isDelegated) {
        badgeText = hasWrite ? "含预算/白名单" : "业务可用·配置只读";
        badgeBg = hasWrite ? "#FEF3C7" : "#ECFDF5";
        badgeColor = hasWrite ? "#B45309" : "#047857";
      } else if (isL3 && isDelegated) {
        badgeText = hasWrite ? "已下放维护权" : "仅只读";
        badgeBg = hasWrite ? "#FEF3C7" : "#E0E7FF";
        badgeColor = hasWrite ? "#B45309" : "#3730A3";
      } else {
        badgeText = "可读写";
        badgeBg = "#ECFDF5";
        badgeColor = "#047857";
      }
    }

    const writeToggleLabel =
      m.module_id === "insur"
        ? "下放预算/白名单维护权"
        : m.module_id === "wiki"
        ? "下放编辑权"
        : "允许分院写入维护";

    return (
      <div
        key={m.module_id}
        style={{
          border: `1px solid ${isVisible ? (hasWrite && isL3 ? "#FCD34D" : "#C7D2FE") : "#E2E8F0"}`,
          borderRadius: 9,
          padding: "10px 12px",
          display: "flex",
          flexDirection: "column",
          gap: 7,
          background: isVisible ? (hasWrite && isL3 ? "#FFFBEB" : "#EEF2FF") : "#FFFFFF"
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{m.name}</span>
              <span
                style={{
                  fontSize: 10.5,
                  padding: "1px 6px",
                  borderRadius: 5,
                  background: badgeBg,
                  color: badgeColor,
                  fontWeight: 600,
                  whiteSpace: "nowrap"
                }}
              >
                {badgeText}
              </span>
            </div>
          </div>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              fontSize: 12,
              fontWeight: 600,
              color: isVisible ? "#3730A3" : "#475569",
              cursor: isBusy ? "wait" : "pointer",
              flexShrink: 0
            }}
          >
            <input
              type="checkbox"
              checked={isVisible}
              disabled={isBusy}
              onChange={(e) => void toggleVisible(m.module_id, e.target.checked)}
            />
            {savingId === m.module_id ? "保存中..." : isVisible ? "可见" : "隐藏"}
          </label>
        </div>
        {isVisible && canToggleWrite && (
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11.5,
              color: hasWrite ? "#92400E" : "#475569",
              cursor: isBusy ? "wait" : "pointer",
              paddingTop: 5,
              borderTop: "1px dashed #CBD5E1"
            }}
          >
            <input
              type="checkbox"
              checked={hasWrite}
              disabled={isBusy}
              onChange={(e) => void toggleWriteScope(m.module_id, e.target.checked)}
            />
            <span>{savingId === `ws:${m.module_id}` ? "同步中..." : writeToggleLabel}</span>
          </label>
        )}
      </div>
    );
  };

  const l1Mods = modules.filter((m) => L1_BIZ_IDS.has(m.module_id));
  const l2Mods = modules.filter((m) => L2_KNOWLEDGE_IDS.has(m.module_id));
  const l3Mods = modules.filter((m) => L3_INFRA_IDS.has(m.module_id));

  return (
    <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>
            分院可见模块与半托管维护权（方案 B · 实时同步）
          </div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            可按模块控制分院可见性并下放维护写权限；修改后立即同步至总院策略并自动唤醒分院中间件生效。
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void resetDefault()}
            disabled={loading || Boolean(savingId)}
          >
            恢复托管默认 4 项
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void enableAll()}
            disabled={loading || Boolean(savingId) || modules.length === 0}
          >
            全选开放
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void load()}
            disabled={loading || Boolean(savingId)}
          >
            <RefreshCw size={12} /> 刷新
          </button>
        </div>
      </div>

      <div
        style={{
          padding: "7px 10px",
          borderRadius: 8,
          background: "#F8FAFC",
          border: "1px solid #E2E8F0",
          fontSize: 12,
          color: "#334155",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8
        }}
      >
        <span>
          当前策略：
          <strong style={{ color: customVisible === null ? "#4338CA" : "#0F172A", marginLeft: 4 }}>
            {customVisible === null
              ? isDelegated
                ? "跟随托管模式默认（4 项）"
                : "跟随自管模式默认（全部已开通模块）"
              : `总院自定义可见模块（${visibleCount} / ${modules.length} 项）`}
          </strong>
        </span>
        <span style={{ color: "#64748B", fontSize: 11.5 }}>
          分院当前可见：{visibleCount} 项 · 下放维护权：{writeScopes.length} 项
        </span>
      </div>

      {modules.length === 0 ? (
        <div style={{ padding: 16, color: "#94A3B8", fontSize: 12.5 }}>暂无模块数据</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#047857", marginBottom: 6 }}>
              L1 业务执行域（默认可读写）
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
              {l1Mods.map(renderCard)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#3730A3", marginBottom: 6 }}>
              L2 知识查阅域（默认分院只读）
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
              {l2Mods.map(renderCard)}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "#B45309", marginBottom: 6 }}>
              L3 基础设施代管域（半托管按模块下放维护权，勾选可见默认下放可写）
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 8 }}>
              {l3Mods.map(renderCard)}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

const SpokeSyncDiagPanel: React.FC<{ notify: (msg: string, isErr?: boolean) => void }> = ({ notify }) => {
  const [health, setHealth] = useState<SpokeReadonlyHealth | null>(null);
  const [readiness, setReadiness] = useState<SpokeFoundationReadiness | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const [h, r] = await Promise.all([
        apiFetch<SpokeReadonlyHealth>("/api/v1/federation/spoke/health-readonly"),
        apiFetch<SpokeFoundationReadiness>("/api/v1/federation/spoke/foundation-readiness").catch(() => null)
      ]);
      setHealth(h);
      setReadiness(r);
    } catch (e) {
      notify(e instanceof Error ? e.message : "读取分院就绪状态失败", true);
    } finally {
      setBusy(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleRecheck = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/v1/federation/spoke/recheck-readiness", { method: "POST" });
      notify("已触发分院基础就绪复检并自动激活就绪规则");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "复检失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setBusy(true);
    try {
      await apiFetch("/api/v1/federation/spoke/sync-now", { method: "POST" });
      notify("已触发分院立即向总院拉取待生效规则");
      await load();
    } catch (e) {
      notify(e instanceof Error ? e.message : "触发拉取失败", true);
    } finally {
      setBusy(false);
    }
  };

  const rs = health?.readiness_summary;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="card" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>分院就绪诊断与同步操作</div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            当前版本：{health?.app_version || "—"} · 红线状态：{rs?.hard_lock_ok ? "正常" : "需关注"} · 能力：{(health?.capabilities || []).join(", ") || "—"}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={busy}>
            <RefreshCw size={12} /> 刷新诊断
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleRecheck()} disabled={busy}>
            一键复检激活
          </button>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSyncNow()} disabled={busy}>
            立即拉取下发
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
        {[
          { label: "启用数据源", value: `${rs?.enabled_datasource_count ?? 0}/${rs?.datasource_count ?? 0}` },
          { label: "声明式数据集", value: rs?.dataset_count ?? 0 },
          { label: "本地已锁数据集", value: rs?.local_bound_dataset_count ?? 0 },
          { label: "待复核指标", value: rs?.pending_review_indicators ?? 0, warn: (rs?.pending_review_indicators ?? 0) > 0 },
          { label: "生效规则数", value: rs?.verified_rule_count ?? 0 },
          { label: "总院止损停用", value: rs?.disabled_by_hub_count ?? 0 }
        ].map((k) => (
          <div
            key={k.label}
            className="card"
            style={{
              padding: "12px 14px",
              borderColor: k.warn ? "#FCD34D" : undefined,
              background: k.warn ? "#FFFBEB" : undefined
            }}
          >
            <div style={{ fontSize: 12, color: "#64748B" }}>{k.label}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: k.warn ? "#B45309" : "#0F172A", marginTop: 4 }}>{k.value}</div>
          </div>
        ))}
      </div>

      {readiness && readiness.missing_contracts?.length > 0 && (
        <div className="card" style={{ padding: 12, background: "#FFFBEB", border: "1px solid #FDE68A", fontSize: 12.5, color: "#92400E" }}>
          缺失契约映射：{readiness.missing_contracts.join("、")}
        </div>
      )}
    </div>
  );
};

interface SpokeAuditEventRow {
  id: number;
  encounter_id?: number | null;
  finding_id?: number | null;
  event_type: string;
  event_detail?: Record<string, unknown> | null;
  actor_id?: string | null;
  actor_name_snapshot?: string | null;
  created_at?: string | null;
}

const AUDIT_EVENT_CATEGORIES: Array<{ id: "all" | "rule" | "delegated" | "patrol" | "api"; label: string }> = [
  { id: "all", label: "全部" },
  { id: "rule", label: "规则与策略" },
  { id: "delegated", label: "代管操作" },
  { id: "patrol", label: "巡检与销帐" },
  { id: "api", label: "接口调用" }
];

const SpokeAuditEventsPanel: React.FC<{ notify: (msg: string, isErr?: boolean) => void }> = ({ notify }) => {
  const [events, setEvents] = useState<SpokeAuditEventRow[]>([]);
  const [hardLock, setHardLock] = useState<Record<string, unknown> | null>(null);
  const [catFilter, setCatFilter] = useState<"all" | "rule" | "delegated" | "patrol" | "api">("all");
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [evRes, hlRes] = await Promise.all([
        apiFetch<SpokeAuditEventRow[]>("/api/v1/audit/events?limit=100"),
        apiFetch<Record<string, unknown>>("/api/v1/federation/spoke/hard-lock-audit").catch(() => null)
      ]);
      const list = Array.isArray(evRes) ? evRes : [];
      setEvents(list.filter((e) => e.event_type !== "his.popup_snapshot"));
      setHardLock(hlRes);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载系统审计事件日志失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    return events.filter((ev) => {
      const et = String(ev.event_type || "").toLowerCase();
      if (catFilter === "rule" && !et.startsWith("rule") && !et.startsWith("policy") && !et.startsWith("region_pack")) return false;
      if (catFilter === "delegated" && !et.includes("delegated") && !et.startsWith("federation")) return false;
      if (catFilter === "patrol" && !et.startsWith("patrol") && !et.startsWith("writeoff") && !et.startsWith("insur.2302") && !et.startsWith("catalog.sync")) return false;
      if (catFilter === "api" && et !== "api_call") return false;
      if (!kw) return true;
      const hay = `${ev.event_type} ${ev.actor_id || ""} ${ev.actor_name_snapshot || ""} ${JSON.stringify(ev.event_detail || {})}`.toLowerCase();
      return hay.includes(kw);
    });
  }, [events, catFilter, keyword]);

  const hardLockOk = hardLock
    ? Boolean(
        hardLock.compliant ??
          hardLock.ok ??
          hardLock.hard_lock_ok ??
          (typeof hardLock.tampered_count === "number" ? hardLock.tampered_count === 0 : true)
      )
    : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div className="card" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>系统审计事件日志（已脱敏）</div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            展示最近 100 条规则变更、代管操作、巡检销帐与接口事件（已过滤弹窗快照，敏感字段双层脱敏）
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {hardLock && (
            <span className={`va-pill ${hardLockOk ? "va-pill-emerald" : "va-pill-red"}`} style={{ fontSize: 11.5 }}>
              红线锁合规：{hardLockOk ? "正常" : "需关注"}
              {typeof hardLock.checked_count === "number" ? ` (${hardLock.checked_count})` : ""}
            </span>
          )}
          <button type="button" className="btn btn-sm" onClick={() => void load()} disabled={loading}>
            <RefreshCw size={12} /> 刷新
          </button>
        </div>
      </div>

      <div className="card" style={{ padding: "10px 14px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {AUDIT_EVENT_CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`btn btn-sm ${catFilter === c.id ? "btn-primary" : ""}`}
              onClick={() => setCatFilter(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <input
          className="input"
          style={{ width: 260, height: 30, fontSize: 12 }}
          placeholder="搜索事件类型、操作人或详情..."
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 12px", width: 155 }}>时间</th>
                <th style={{ padding: "8px 12px", width: 210 }}>事件类型</th>
                <th style={{ padding: "8px 12px", width: 140 }}>操作人</th>
                <th style={{ padding: "8px 12px" }}>详情摘要（点击展开 JSON）</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>加载中...</td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无匹配审计事件</td>
                </tr>
              )}
              {!loading && filtered.map((ev) => {
                const isOpen = expandedId === ev.id;
                const detailStr = JSON.stringify(ev.event_detail || {}, null, isOpen ? 2 : 0);
                const et = String(ev.event_type || "");
                const pillCls = et.includes("delegated") || et.startsWith("federation")
                  ? "va-pill-indigo"
                  : et.startsWith("rule") || et.startsWith("policy")
                  ? "va-pill-blue"
                  : et.startsWith("patrol") || et.startsWith("writeoff")
                  ? "va-pill-amber"
                  : "va-pill-slate";
                return (
                  <React.Fragment key={ev.id}>
                    <tr
                      style={{ borderTop: "1px solid #F1F5F9", cursor: "pointer" }}
                      onClick={() => setExpandedId(isOpen ? null : ev.id)}
                    >
                      <td className="tabular" style={{ padding: "8px 12px", color: "#64748B", whiteSpace: "nowrap" }}>
                        {formatLocalDateTime(ev.created_at)}
                      </td>
                      <td style={{ padding: "8px 12px" }}>
                        <span className={`va-pill ${pillCls}`} style={{ fontSize: 11 }}>{ev.event_type}</span>
                      </td>
                      <td style={{ padding: "8px 12px", color: "#334155" }}>
                        {ev.actor_name_snapshot || ev.actor_id || "—"}
                      </td>
                      <td style={{ padding: "8px 12px", color: "#475569", fontFamily: "ui-monospace, monospace", fontSize: 11.5, maxWidth: 520, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {detailStr}
                      </td>
                    </tr>
                    {isOpen && (
                      <tr style={{ background: "#F8FAFC" }}>
                        <td colSpan={4} style={{ padding: "8px 14px" }}>
                          <pre style={{ margin: 0, background: "#0F172A", color: "#E2E8F0", padding: 10, borderRadius: 8, fontSize: 11.5, maxHeight: 280, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                            {detailStr}
                          </pre>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const DelegatedConsolePanel: React.FC<{
  nodes: FedNodeItem[];
  initialNodeCode?: string;
  initialGroup?: DelegatedGroupId;
  initialSubTab?: string;
  onNodesUpdated?: () => Promise<void> | void;
  notify: (msg: string, isErr?: boolean) => void;
}> = ({ nodes, initialNodeCode, initialGroup, initialSubTab, onNodesUpdated, notify }) => {
  const { delegatedTarget, enterDelegatedMode, exitDelegatedMode } = useModules();
  const delegatedNodes = useMemo(
    () => nodes.filter((n) => n.management_mode === "delegated" && n.status === "active"),
    [nodes]
  );

  const [selectedCode, setSelectedCode] = useState<string>(() => {
    if (initialNodeCode && delegatedNodes.some((n) => n.node_code === initialNodeCode)) {
      return initialNodeCode;
    }
    return delegatedTarget?.nodeCode || delegatedNodes[0]?.node_code || "";
  });
  const [group, setGroup] = useState<DelegatedGroupId>(initialGroup || "sync");
  const [dataHubTab, setDataHubTab] = useState(initialSubTab || "radar");
  const [catalogWikiTab, setCatalogWikiTab] = useState("map");
  const [rulesTab, setRulesTab] = useState(initialSubTab || "editor");
  const [apiAiTab, setApiAiTab] = useState<"logs" | "systems" | "docs" | "ai_overview" | "ai_routes" | "ai_vectors" | "ai_pii">("logs");
  const [opsTab, setOpsTab] = useState<"modules" | "policy" | "approval" | "patrol" | "audit_events" | "dict" | "insur" | "iam">("modules");
  const [insurSubTab, setInsurSubTab] = useState<"budgets" | "tx2301" | "chronic">("budgets");
  const [apiCategories, setApiCategories] = useState<ApiCategoryMeta[]>([]);
  const [spokeInsurEnabled, setSpokeInsurEnabled] = useState(false);
  const [innerNav, setInnerNav] = useState<NavTarget>({ tab: "rules", subTab: "editor" });

  useEffect(() => {
    if (initialNodeCode && delegatedNodes.some((n) => n.node_code === initialNodeCode)) {
      setSelectedCode(initialNodeCode);
    } else if (!selectedCode && delegatedNodes.length > 0) {
      setSelectedCode(delegatedNodes[0].node_code);
    }
  }, [initialNodeCode, delegatedNodes, selectedCode]);

  useEffect(() => {
    if (initialGroup) setGroup(initialGroup);
    if (initialGroup === "rules" && initialSubTab) setRulesTab(initialSubTab);
    if (initialGroup === "data_hub" && initialSubTab) setDataHubTab(initialSubTab);
  }, [initialGroup, initialSubTab]);

  const selectedNode = useMemo(
    () => delegatedNodes.find((n) => n.node_code === selectedCode) || null,
    [delegatedNodes, selectedCode]
  );

  // Enter delegated proxy mode synchronously when selected node changes; clean up on unmount
  useEffect(() => {
    if (selectedNode) {
      enterDelegatedMode({
        nodeCode: selectedNode.node_code,
        nodeName: selectedNode.node_name
      });
    } else {
      exitDelegatedMode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode?.node_code, selectedNode?.node_name]);

  useEffect(() => {
    return () => {
      exitDelegatedMode();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const proxyReady = Boolean(selectedNode && delegatedTarget?.nodeCode === selectedNode.node_code);

  // Fetch API categories & insur toggle via proxy once delegated session is active
  useEffect(() => {
    if (!proxyReady) return;
    void apiFetch<{ categories?: ApiCategoryMeta[] }>("/api/v1/api-center/categories")
      .then((res) => setApiCategories(res.categories || []))
      .catch(() => setApiCategories([]));
    void apiFetch<{ enabled?: Record<string, boolean> }>("/api/v1/modules")
      .then((res) => setSpokeInsurEnabled(Boolean(res.enabled?.insur)))
      .catch(() => setSpokeInsurEnabled(false));
  }, [proxyReady, selectedNode?.node_code]);

  // Controlled navigation keeping cross-module links inside delegated console
  const handleDelegatedNavigate = useCallback((target: NavTarget) => {
    setInnerNav(target);
    if (target.tab === "data_hub" || target.tab === "datasets" || target.tab === "pull_config") {
      setGroup("data_hub");
      setDataHubTab(target.subTab || "radar");
      return;
    }
    if (target.tab === "catalog") {
      setGroup("catalog_wiki");
      setCatalogWikiTab(target.subTab || "map");
      return;
    }
    if (target.tab === "wiki") {
      setGroup("catalog_wiki");
      setCatalogWikiTab(`wiki_${target.subTab || "pages"}`);
      return;
    }
    if (target.tab === "rules") {
      setGroup("rules");
      setRulesTab(target.subTab || "editor");
      return;
    }
    if (target.tab === "api_center") {
      setGroup("api_ai");
      setApiAiTab(target.subTab === "logs" ? "logs" : target.subTab === "docs" ? "docs" : "systems");
      return;
    }
    if (target.tab === "ai_hub" || target.tab === "ai_config") {
      setGroup("api_ai");
      setApiAiTab(
        target.subTab === "pii"
          ? "ai_pii"
          : target.subTab === "routes"
          ? "ai_routes"
          : target.subTab === "vectors"
          ? "ai_vectors"
          : "ai_overview"
      );
      return;
    }
    if (target.tab === "iam") {
      setGroup("ops_iam");
      setOpsTab("iam");
      return;
    }
    if (target.tab === "insur") {
      setGroup("ops_iam");
      setOpsTab("insur");
      return;
    }
    if (target.tab === "audit" && target.subTab === "patrol") {
      setGroup("ops_iam");
      setOpsTab("patrol");
      return;
    }
    if (target.tab === "audit" && target.subTab === "ledgers") {
      setGroup("ops_iam");
      setOpsTab("audit_events");
    }
  }, []);

  if (delegatedNodes.length === 0) {
    return (
      <div className="card" style={{ padding: 40, textAlign: "center" }}>
        <ShieldCheck size={28} color="#94A3B8" style={{ marginBottom: 10 }} />
        <div style={{ fontSize: 15, fontWeight: 700, color: "#0F172A", marginBottom: 6 }}>
          暂无在线的代管模式成员医院
        </div>
        <div style={{ fontSize: 12.5, color: "#64748B" }}>
          请先在「成员医院台账」中将支持 <code>delegated_proxy_v1</code> 且探活通过的分院切换为「代管模式（delegated）」。
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Target selector bar */}
      <div
        className="card"
        style={{
          padding: "10px 14px",
          background: "#EEF2FF",
          border: "1px solid #C7D2FE",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ fontSize: 12.5, fontWeight: 800, color: "#3730A3" }}>当前代管目标分院：</span>
          <select
            className="input"
            style={{ width: 260, height: 32, fontSize: 12.5, fontWeight: 700, background: "#FFFFFF" }}
            value={selectedCode}
            onChange={(e) => setSelectedCode(e.target.value)}
          >
            {delegatedNodes.map((n) => (
              <option key={n.node_code} value={n.node_code}>
                {n.node_name}（{n.node_code}）
              </option>
            ))}
          </select>
          <span style={{ fontSize: 11.5, color: "#4338CA" }}>
            HMAC 签名隧道 · 试跑与日志双层脱敏 · 禁查患者原始病案
          </span>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            setSelectedCode("");
            exitDelegatedMode("已退出远程代管工作台");
          }}
        >
          <LogOut size={12} /> 退出代管视角
        </button>
      </div>

      {/* 6 capability group tabs */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {GROUP_ITEMS.map((it) => {
          const active = group === it.id;
          return (
            <button
              key={it.id}
              type="button"
              className="btn btn-sm"
              style={
                active
                  ? { background: "#1D4ED8", borderColor: "#1D4ED8", color: "#FFFFFF", fontWeight: 700 }
                  : { background: "#FFFFFF" }
              }
              onClick={() => setGroup(it.id)}
            >
              {it.icon}
              <span>{it.label}</span>
            </button>
          );
        })}
      </div>

      {/* Keyed subtree prevents stale async state across hospitals (G7) */}
      {selectedNode && proxyReady && (
        <div key={selectedNode.node_code} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {group === "sync" && <SpokeSyncDiagPanel notify={notify} />}

          {group === "data_hub" && (
            <>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  ["radar", "健康雷达"],
                  ["datasources", "异构数据源"],
                  ["datasets", "声明式数据集"],
                  ["contracts", "HIS 契约与 ESB"],
                  ["emr", "双轨 EMR 同步"]
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${dataHubTab === id ? "btn-primary" : ""}`}
                    onClick={() => setDataHubTab(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <DataHubModule subTab={dataHubTab} onNavigate={handleDelegatedNavigate} />
            </>
          )}

          {group === "catalog_wiki" && (
            <>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  ["map", "HIS 编码与对码"],
                  ["std", "国家编码库"],
                  ["exchange", "数据交换中心"],
                  ["wiki_pages", "医保政策 Wiki"]
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${catalogWikiTab === id ? "btn-primary" : ""}`}
                    onClick={() => setCatalogWikiTab(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {catalogWikiTab.startsWith("wiki_") ? (
                <PolicyWikiModule
                  subTab={catalogWikiTab.replace("wiki_", "")}
                  nav={innerNav}
                  onNavigate={handleDelegatedNavigate}
                />
              ) : (
                <CatalogMapModule subTab={catalogWikiTab} nav={innerNav} onNavigate={handleDelegatedNavigate} />
              )}
            </>
          )}

          {group === "rules" && (
            <>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "8px 12px",
                  borderRadius: 8,
                  background: "#FFFBEB",
                  border: "1px solid #FDE68A",
                  color: "#92400E",
                  fontSize: 12
                }}
              >
                <AlertTriangle size={14} />
                共性规则请优先在「统一资产下发工作台」统一分发；此处仅建议维护该分院个性化词条、指标解析器（推荐勾选锁定保护）与地区例外。
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  ["editor", "规则工作室"],
                  ["region_packs", "地区规则包"],
                  ["terms", "规则词条库"],
                  ["groups", "专项分组"],
                  ["indicators", "指标字典"]
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${rulesTab === id ? "btn-primary" : ""}`}
                    onClick={() => setRulesTab(id)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <RuleStudioModule subTab={rulesTab} nav={innerNav} onNavigate={handleDelegatedNavigate} />
            </>
          )}

          {group === "api_ai" && (
            <>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  ["logs", "调用与多源日志"],
                  ["systems", "对接系统与 AppKey"],
                  ["docs", "对接文档导出"],
                  ["ai_overview", "AI 运行模式"],
                  ["ai_routes", "模型与路由"],
                  ["ai_vectors", "向量蓝绿治理"],
                  ["ai_pii", "PII 脱敏审计日志"]
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${apiAiTab === id ? "btn-primary" : ""}`}
                    onClick={() => setApiAiTab(id as typeof apiAiTab)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {apiAiTab === "logs" && (
                <ApiLogsTab
                  categories={apiCategories}
                  initialEndpointKey=""
                  initialOnlyFailed={false}
                />
              )}
              {apiAiTab === "systems" && <ApiSystemsTab />}
              {apiAiTab === "docs" && <ApiDocsTab categories={apiCategories} />}
              {apiAiTab === "ai_overview" && (
                <AiSecurityModule subTab="overview" onNavigate={handleDelegatedNavigate} />
              )}
              {apiAiTab === "ai_routes" && (
                <AiSecurityModule subTab="routes" onNavigate={handleDelegatedNavigate} />
              )}
              {apiAiTab === "ai_vectors" && (
                <AiSecurityModule subTab="vectors" onNavigate={handleDelegatedNavigate} />
              )}
              {apiAiTab === "ai_pii" && (
                <AiSecurityModule subTab="pii" onNavigate={handleDelegatedNavigate} />
              )}
            </>
          )}

          {group === "ops_iam" && (
            <>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {[
                  ["modules", "模块开关"],
                  ["policy", "审签策略"],
                  ["approval", "审批流配置"],
                  ["patrol", "巡检与 Worker/DLQ"],
                  ["audit_events", "系统审计事件日志"],
                  ["dict", "预出院字典"],
                  ...(spokeInsurEnabled ? [["insur", "医保预算与白名单"]] : []),
                  ["iam", "账号与组织协助"]
                ].map(([id, lbl]) => (
                  <button
                    key={id}
                    type="button"
                    className={`btn btn-sm ${opsTab === id ? "btn-primary" : ""}`}
                    onClick={() => setOpsTab(id as typeof opsTab)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {opsTab === "modules" && (
                <SpokeModulesPanel
                  node={selectedNode}
                  onNodeUpdated={onNodesUpdated}
                  notify={notify}
                />
              )}
              {opsTab === "policy" && (
                <PolicyConfigPanel
                  onNotify={notify}
                  onSwitchSettingsTab={(t) => {
                    if (t === "patrol") setOpsTab("patrol");
                    else if (t === "emr") {
                      setGroup("data_hub");
                      setDataHubTab("emr");
                    } else setOpsTab("dict");
                  }}
                />
              )}
              {opsTab === "approval" && <ApprovalPolicyTab onNotify={notify} />}
              {opsTab === "patrol" && <PatrolCenterTab />}
              {opsTab === "audit_events" && <SpokeAuditEventsPanel notify={notify} />}
              {opsTab === "dict" && <PreDischargeDictTab onNotify={notify} />}
              {opsTab === "insur" && spokeInsurEnabled && (
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {[
                      ["budgets", "年度预算额度"],
                      ["tx2301", "2301 交易日志与白名单"],
                      ["chronic", "门诊慢特病"]
                    ].map(([id, lbl]) => (
                      <button
                        key={id}
                        type="button"
                        className={`btn btn-sm ${insurSubTab === id ? "btn-primary" : ""}`}
                        onClick={() => setInsurSubTab(id as typeof insurSubTab)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <InsurCenterModule subTab={insurSubTab} />
                </div>
              )}
              {opsTab === "iam" && <IamCenterModule subTab="users" onNavigate={handleDelegatedNavigate} />}
            </>
          )}
        </div>
      )}
    </div>
  );
};
