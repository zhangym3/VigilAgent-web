import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Stethoscope
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { NavTarget } from "../../shell/moduleRegistry";

export type SelfCheckStatus = "usable" | "degraded" | "blocked";
export type SelfCheckCategory =
  | "datasource"
  | "dataset"
  | "contract"
  | "indicator"
  | "binding"
  | "item_mapping"
  | "item_group"
  | "ast"
  | "emr"
  | "lifecycle";

export interface RuleSelfCheckIssue {
  code: string;
  category: SelfCheckCategory;
  severity: "blocking" | "warning";
  title: string;
  detail: string;
  target_ref?: string;
  fix_hint?: string;
  fix_nav?: { tab: string; subTab?: string } | null;
}

export interface FoundationOverview {
  total_datasources: number;
  enabled_datasources: number;
  total_datasets: number;
  enabled_datasets: number;
  ready_datasets: number;
  contract_maps: number;
  emr_pipelines: number;
  item_mapping_total: number;
  item_group_members: number;
}

export interface RuleSelfCheckResult {
  rule_id: number;
  rule_code: string;
  rule_name: string;
  rule_status: string;
  rule_version: string;
  usability_status: SelfCheckStatus;
  usable: boolean;
  blocking_count: number;
  warning_count: number;
  issues: RuleSelfCheckIssue[];
  foundation_overview: FoundationOverview;
  checked_at: string;
}

export interface BatchRuleSelfCheckResponse {
  summary: {
    total: number;
    usable: number;
    degraded: number;
    blocked: number;
  };
  category_counts: Record<string, number>;
  foundation_overview: FoundationOverview;
  items: RuleSelfCheckResult[];
  checked_at: string;
}

export const CATEGORY_LABELS: Record<string, string> = {
  datasource: "缺数据源",
  dataset: "缺数据集",
  contract: "缺契约映射",
  indicator: "缺指标取数",
  binding: "缺触发绑定",
  item_mapping: "缺HIS对码",
  item_group: "缺专项分组",
  ast: "AST异常",
  emr: "缺EMR管线",
  lifecycle: "时效/待就绪"
};

interface RuleSelfCheckBannerProps {
  ruleId?: number;
  refreshKey?: number;
  isDelegatedSpoke?: boolean;
  onNavigate?: (target: NavTarget) => void;
  onOpenBatchCheck: () => void;
  onStatusLoaded?: (res: RuleSelfCheckResult | null) => void;
}

export const RuleSelfCheckBanner: React.FC<RuleSelfCheckBannerProps> = ({
  ruleId,
  refreshKey = 0,
  isDelegatedSpoke = false,
  onNavigate,
  onOpenBatchCheck,
  onStatusLoaded
}) => {
  const [data, setData] = useState<RuleSelfCheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(true);

  const loadCheck = useCallback(async () => {
    if (!ruleId) {
      setData(null);
      onStatusLoaded?.(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<RuleSelfCheckResult>(`/api/v1/rules/${ruleId}/self-check`);
      setData(res);
      setExpanded(res.usability_status === "blocked" || (res.usability_status === "degraded" && res.issues.length <= 2));
      onStatusLoaded?.(res);
    } catch {
      setData(null);
      onStatusLoaded?.(null);
    } finally {
      setLoading(false);
    }
  }, [ruleId, onStatusLoaded]);

  useEffect(() => {
    void loadCheck();
  }, [loadCheck, refreshKey]);

  if (!ruleId) return null;
  if (!data && loading) {
    return (
      <div
        style={{
          padding: "5px 12px",
          borderRadius: 8,
          background: "#F8FAFC",
          border: "1px solid #E2E8F0",
          fontSize: 12,
          color: "#64748B",
          display: "flex",
          alignItems: "center",
          gap: 6,
          flexShrink: 0
        }}
      >
        <RefreshCw size={12} /> 正在自检规则基础数据可用性...
      </div>
    );
  }
  if (!data) return null;

  const isBlocked = data.usability_status === "blocked";
  const isDegraded = data.usability_status === "degraded";
  const theme = isBlocked
    ? { bg: "#FEF2F2", border: "#FECACA", color: "#991B1B", pillBg: "#FEE2E2", pillColor: "#B91C1C" }
    : isDegraded
    ? { bg: "#FFFBEB", border: "#FCD34D", color: "#92400E", pillBg: "#FEF3C7", pillColor: "#B45309" }
    : { bg: "#ECFDF5", border: "#A7F3D0", color: "#065F46", pillBg: "#D1FAE5", pillColor: "#047857" };

  return (
    <div
      style={{
        background: theme.bg,
        border: `1px solid ${theme.border}`,
        borderRadius: 9,
        padding: "6px 12px",
        color: theme.color,
        fontSize: 12,
        flexShrink: 0,
        display: "flex",
        flexDirection: "column",
        gap: 6
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
          {isBlocked ? (
            <ShieldAlert size={14} style={{ flexShrink: 0 }} />
          ) : isDegraded ? (
            <AlertTriangle size={14} style={{ flexShrink: 0 }} />
          ) : (
            <CheckCircle2 size={14} style={{ flexShrink: 0 }} />
          )}
          <strong style={{ fontSize: 12.2 }}>
            {isBlocked
              ? `规则当前不可用 · 存在 ${data.blocking_count} 项阻断缺失`
              : isDegraded
              ? `规则可降级运行 · 存在 ${data.warning_count} 项基础信息预警`
              : "自检通过 · 规则与本院基础数据就绪可用"}
          </strong>
          {isBlocked && data.warning_count > 0 && (
            <span className="pill" style={{ background: "#FEF3C7", color: "#B45309", fontSize: 10.5, padding: "0 6px" }}>
              另含 {data.warning_count} 项预警
            </span>
          )}
          {!isBlocked && !isDegraded && (
            <span style={{ fontSize: 11.5, opacity: 0.85 }}>
              已启用数据源 {data.foundation_overview.enabled_datasources} · 数据集 {data.foundation_overview.ready_datasets} · HIS对码 {data.foundation_overview.item_mapping_total}
            </span>
          )}
        </div>

        <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          {data.issues.length > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "2px 7px", fontSize: 11, background: "#FFFFFF", borderColor: theme.border, color: theme.color }}
              onClick={() => setExpanded((v) => !v)}
            >
              {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              {expanded ? "收起明细" : `查看明细 (${data.issues.length})`}
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 7px", fontSize: 11, background: "#FFFFFF", borderColor: theme.border, color: theme.color }}
            onClick={() => void loadCheck()}
            disabled={loading}
          >
            <RefreshCw size={11} /> 重新自检
          </button>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 8px", fontSize: 11, background: "#FFFFFF", borderColor: "#CBD5E1", color: "#0F172A", fontWeight: 600 }}
            onClick={onOpenBatchCheck}
          >
            <Stethoscope size={11} /> 全院规则自检
          </button>
        </div>
      </div>

      {expanded && data.issues.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, paddingTop: 2 }}>
          {data.issues.slice(0, 6).map((iss, idx) => (
            <div
              key={`${iss.code}-${iss.target_ref || idx}`}
              style={{
                display: "flex",
                alignItems: "flex-start",
                justifyContent: "space-between",
                gap: 10,
                background: "rgba(255,255,255,0.78)",
                border: `1px solid ${iss.severity === "blocking" ? "#FECACA" : "#FDE68A"}`,
                borderRadius: 7,
                padding: "5px 9px"
              }}
            >
              <div style={{ display: "flex", alignItems: "flex-start", gap: 7, minWidth: 0, flex: 1 }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 700,
                    padding: "1px 6px",
                    borderRadius: 5,
                    background: iss.severity === "blocking" ? "#FEE2E2" : "#FEF3C7",
                    color: iss.severity === "blocking" ? "#B91C1C" : "#B45309",
                    whiteSpace: "nowrap",
                    flexShrink: 0
                  }}
                >
                  {CATEGORY_LABELS[iss.category] || iss.category}
                </span>
                <div style={{ minWidth: 0, lineHeight: 1.4 }}>
                  <div style={{ fontWeight: 700, fontSize: 12, color: "#0F172A" }}>{iss.title}</div>
                  <div style={{ fontSize: 11.5, color: "#475569" }}>{iss.detail}</div>
                </div>
              </div>
              {isDelegatedSpoke ? (
                <span style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap", flexShrink: 0 }}>
                  请联系总院在远程代管台补齐
                </span>
              ) : (
                iss.fix_nav &&
                onNavigate && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{
                      padding: "2px 8px",
                      fontSize: 11,
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                      color: "#1D4ED8",
                      borderColor: "#BFDBFE",
                      background: "#EFF6FF"
                    }}
                    onClick={() =>
                      onNavigate({
                        tab: iss.fix_nav!.tab as NavTarget["tab"],
                        subTab: iss.fix_nav!.subTab
                      })
                    }
                  >
                    去补齐 <ArrowRight size={11} />
                  </button>
                )
              )}
            </div>
          ))}
          {data.issues.length > 6 && (
            <div style={{ fontSize: 11, opacity: 0.85, paddingLeft: 4 }}>
              还有 {data.issues.length - 6} 项问题未展开，可点击「全院规则自检」查看全部。
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export { ShieldCheck };
