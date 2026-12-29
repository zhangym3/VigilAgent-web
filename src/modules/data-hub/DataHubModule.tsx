import React, { useCallback, useEffect, useState } from "react";
import { Activity, ArrowRight, RefreshCw } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import { NavTarget } from "../../shell/moduleRegistry";
import { EmrPipelineTab } from "../../views/catalog-map/EmrPipelineTab";
import { HisBridgePanel } from "../../views/catalog-map/HisBridgePanel";
import { DatasourceItem, DomainSchemaMeta, HubSchemaResponse } from "../../views/catalog-map/hisBridgeTypes";

interface DatasetFacets {
  all_total: number;
  enabled_count: number;
  disabled_count: number;
  domains: Record<string, number>;
  modes: Record<string, number>;
}

interface PullOverviewResp {
  datasources: DatasourceItem[];
  contracts: { total: number; enabled_count: number };
  patrol: {
    watermarks: {
      charge_ip?: { last_ts?: string } | null;
      encounter?: { last_ts?: string } | null;
      catalog_item?: { last_ts?: string } | null;
    };
  };
  emr_pipeline: { mode: string; cache_ttl_sec: number; progress_note_limit: number };
  runtime_guardrails: {
    his_realtime_timeout_sec: number;
    his_realtime_bundle_budget_sec: number;
    his_circuit_fail_threshold: number;
    his_circuit_open_sec: number;
  };
}

const EMR_MODE_LABEL: Record<string, string> = {
  legacy_compat: "直连病历库 (PG+Mongo)",
  modern_esb: "现代 ESB 实时推送",
  hybrid: "混合双通道自动补全"
};

export const DataHubModule: React.FC<{
  subTab: string;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const [overview, setOverview] = useState<PullOverviewResp | null>(null);
  const [facets, setFacets] = useState<DatasetFacets | null>(null);
  const [domainSchemas, setDomainSchemas] = useState<DomainSchemaMeta[]>([]);
  const [latencyMap, setLatencyMap] = useState<Record<string, { ok: boolean; latency_ms: number }>>({});
  const [probeVisitNo, setProbeVisitNo] = useState("");
  const [probeResult, setProbeResult] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const [ov, dsRes, schemaRes] = await Promise.all([
        apiFetch<PullOverviewResp>("/api/v1/his-bridge/pull-overview"),
        apiFetch<{ facets?: DatasetFacets }>("/api/v1/his-bridge/datasets?limit=1").catch(() => ({ facets: undefined })),
        apiFetch<HubSchemaResponse>("/api/v1/his-bridge/hub/schema").catch(() => null)
      ]);
      setOverview(ov);
      if (dsRes?.facets) setFacets(dsRes.facets);
      if (schemaRes?.domains) setDomainSchemas(schemaRes.domains);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "加载接入健康雷达失败");
    }
  }, []);

  useEffect(() => {
    if (subTab === "radar" || subTab === "emr") void loadOverview();
  }, [subTab, loadOverview]);

  const testAllDatasources = async () => {
    const enabled = (overview?.datasources || []).filter((d) => d.is_enabled);
    if (enabled.length === 0) {
      setMsg("暂无已启用的数据源可供测速");
      return;
    }
    setBusy("probe_all");
    try {
      const results = await Promise.allSettled(
        enabled.map(async (d) => {
          const res = await apiFetch<{ ok: boolean; latency_ms: number; error?: string }>(
            `/api/v1/his-bridge/datasources/${encodeURIComponent(d.ds_code)}/test`,
            { method: "POST" }
          );
          return { ds_code: d.ds_code, ok: res.ok, latency_ms: res.latency_ms };
        })
      );
      const next: Record<string, { ok: boolean; latency_ms: number }> = {};
      let okCnt = 0;
      for (const r of results) {
        if (r.status === "fulfilled") {
          next[r.value.ds_code] = { ok: r.value.ok, latency_ms: r.value.latency_ms };
          if (r.value.ok) okCnt++;
        }
      }
      setLatencyMap((prev) => ({ ...prev, ...next }));
      setMsg(`全链路测速完成：${okCnt}/${enabled.length} 个数据源连通正常`);
    } finally {
      setBusy("");
    }
  };

  const runEmrProbe = async () => {
    if (!probeVisitNo.trim()) {
      setProbeResult("请输入住院号后再执行测试");
      return;
    }
    setBusy("emr_probe");
    setProbeResult("");
    try {
      const res = await apiFetch<Record<string, unknown>>("/api/v1/his-bridge/emr/probe", {
        method: "POST",
        body: JSON.stringify({ visit_no: probeVisitNo.trim() })
      });
      setProbeResult(`测试完成：${JSON.stringify(res).slice(0, 120)}`);
    } catch (e) {
      setProbeResult(e instanceof Error ? e.message : "病历读取失败");
    } finally {
      setBusy("");
    }
  };

  const triggerManualSync = async () => {
    setBusy("sync");
    try {
      await apiFetch("/api/v1/patrol/trigger", { method: "POST", body: JSON.stringify({ mode: "incremental", dry_run: false }) });
      setMsg("已触发最新数据同步");
      await loadOverview();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "数据同步失败");
    } finally {
      setBusy("");
    }
  };

  if (subTab === "emr") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {msg && <div className="va-card" style={{ padding: "9px 14px", fontSize: 13 }}>{msg}</div>}
        <EmrPipelineTab
          datasources={overview?.datasources || []}
          onFeedback={(m) => setMsg(m)}
          onOpenDatasources={() => onNavigate({ tab: "data_hub", subTab: "datasources" })}
        />
      </div>
    );
  }

  if (subTab === "radar") {
    const dsList = overview?.datasources || [];
    const openCircuits = dsList.filter((d) => d.circuit?.open).length;
    const enabledCount = dsList.filter((d) => d.is_enabled).length;
    const visibleNodes = dsList.length === 0 ? [undefined, undefined, undefined] : dsList;
    const sourceCols = visibleNodes.length >= 7 ? 3 : visibleNodes.length >= 4 ? 2 : 1;
    const rowCount = Math.max(1, Math.ceil(visibleNodes.length / sourceCols));
    const svgHeight = Math.max(176, rowCount * 58 - 6);
    const midY = Math.round(svgHeight / 2);
    const timeoutMs = Math.round((overview?.runtime_guardrails.his_realtime_timeout_sec ?? 0.4) * 1000);
    const budgetMs = Math.round((overview?.runtime_guardrails.his_realtime_bundle_budget_sec ?? 0.6) * 1000);
    const emrLabel = EMR_MODE_LABEL[overview?.emr_pipeline.mode || "hybrid"] || "混合双通道自动补全";

    const allTotal = facets?.all_total ?? 0;
    const enabledDsCount = facets?.enabled_count ?? 0;
    const disabledDsCount = facets?.disabled_count ?? 0;
    const contractCount = (facets?.modes?.table_mapping ?? 0) + (facets?.modes?.contract ?? 0);
    const sqlCount = Math.max(0, allTotal - contractCount);
    const contractRate = allTotal > 0 ? Math.round((contractCount / allTotal) * 100) : 0;

    const schemaByCode = new Map(domainSchemas.map((d) => [d.code, d]));
    const domainCounts = facets?.domains || {};
    const domainRows = Object.entries(domainCounts)
      .filter(([, count]) => count > 0)
      .map(([code, count]) => {
        const meta = schemaByCode.get(code);
        return {
          code,
          name: meta?.name || code,
          desc: meta?.description || "业务取数通道",
          color: meta?.color || "#475569",
          count,
          pct: allTotal > 0 ? Math.round((count / allTotal) * 100) : 0
        };
      })
      .sort((a, b) => b.count - a.count);

    return (
      <div className="va-page-fill">
        {/* Top Card: v5 Live Horizontal SVG Data Pipeline Topology */}
        <div className="va-card va-card-pad">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
              <Activity size={17} style={{ color: "#475569" }} />
              实时异构数据接入拓扑
              <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 8px" }}>IT 运维专属</span>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="va-btn va-btn-sm" disabled={busy === "probe_all"} onClick={() => void testAllDatasources()}>
                <RefreshCw size={12} /> {busy === "probe_all" ? "测速中..." : "全链路测速"}
              </button>
              <button type="button" className="va-btn va-btn-sm" onClick={() => void loadOverview()}>
                刷新状态
              </button>
            </div>
          </div>

          {msg && (
            <div style={{ marginBottom: 10, padding: "8px 12px", borderRadius: 8, background: "#F1F5F9", fontSize: 12.5, color: "#334155", display: "flex", justifyContent: "space-between" }}>
              <span>{msg}</span>
              <button type="button" onClick={() => setMsg("")} style={{ border: 0, background: "transparent", cursor: "pointer" }}>✕</button>
            </div>
          )}

          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                sourceCols === 3
                  ? "minmax(500px, 1.9fr) 64px minmax(250px, 0.95fr) 78px minmax(245px, 0.9fr)"
                  : sourceCols === 2
                    ? "minmax(360px, 1.45fr) 68px minmax(260px, 1fr) 84px minmax(250px, 0.95fr)"
                    : "minmax(260px, 1.05fr) 76px minmax(280px, 1.05fr) 92px minmax(260px, 1fr)",
              alignItems: "center",
              gap: 0,
              overflowX: "auto",
              paddingBottom: 2
            }}
          >
            {/* Col 1: All Source Node Cards (auto 1/2/3-column grid) */}
            <div style={{ display: "grid", gridTemplateColumns: `repeat(${sourceCols}, minmax(0, 1fr))`, gap: 8, minWidth: 0 }}>
              {visibleNodes.map((node, i) => {
                const isOpen = Boolean(node?.circuit?.open);
                const lat = node ? latencyMap[node.ds_code] : undefined;
                const barColor = !node ? "#94A3B8" : isOpen ? "#DC2626" : node.is_enabled ? "#10B981" : "#94A3B8";
                const pillBg = !node ? "#F1F5F9" : isOpen ? "#FEF2F2" : node.is_enabled ? "#ECFDF5" : "#F1F5F9";
                const pillBorder = !node ? "#CBD5E1" : isOpen ? "#FECACA" : node.is_enabled ? "#A7F3D0" : "#CBD5E1";
                const pillColor = !node ? "#64748B" : isOpen ? "#B91C1C" : node.is_enabled ? "#047857" : "#64748B";
                const pillText = node
                  ? isOpen
                    ? "熔断"
                    : lat
                      ? `● ${lat.latency_ms} ms`
                      : node.is_enabled
                        ? "● 正常"
                        : "停用"
                  : "待接入";
                const title = node
                  ? node.ds_name || node.ds_code
                  : i === 0
                    ? "HIS 主库槽位"
                    : i === 1
                      ? "LIS 检验槽位"
                      : "EMR 病历槽位";
                const subtitle = node
                  ? `${node.db_type}${node.conn_meta?.database ? ` · ${node.conn_meta.database}` : ""} · ${node.is_enabled ? "启用" : "停用"}`
                  : "可在「异构数据源」配置接入";
                return (
                  <div
                    key={node?.ds_code || `slot-${i}`}
                    style={{
                      position: "relative",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "8px 10px 8px 12px",
                      borderRadius: 10,
                      background: "#F8FAFC",
                      border: "1px solid #CBD5E1",
                      overflow: "hidden",
                      minWidth: 0
                    }}
                  >
                    <span
                      style={{
                        position: "absolute",
                        left: 0,
                        top: 0,
                        bottom: 0,
                        width: 4,
                        background: barColor
                      }}
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        title={node ? `${node.ds_name || node.ds_code} (${node.ds_code})` : title}
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: "#0F172A",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {title}
                      </div>
                      <div
                        title={subtitle}
                        style={{
                          fontSize: 11,
                          color: "#64748B",
                          marginTop: 2,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap"
                        }}
                      >
                        {subtitle}
                      </div>
                    </div>
                    <span
                      style={{
                        flexShrink: 0,
                        whiteSpace: "nowrap",
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: "3px 9px",
                        borderRadius: 999,
                        background: pillBg,
                        border: `1px solid ${pillBorder}`,
                        color: pillColor
                      }}
                    >
                      {pillText}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Col 2: Dynamic Converging Green Connector Lines (single merged arrowhead) */}
            <svg
              width={sourceCols === 3 ? 64 : sourceCols === 2 ? 68 : 76}
              height={svgHeight}
              viewBox={`0 0 76 ${svgHeight}`}
              style={{ display: "block", width: "100%", height: svgHeight }}
            >
              <defs>
                <marker id="vaArrGreen" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#10B981" />
                </marker>
              </defs>
              {Array.from({ length: rowCount }).map((_, idx) => {
                const y = Math.round(((idx + 0.5) * svgHeight) / rowCount);
                return (
                  <path
                    key={idx}
                    d={y === midY ? `M 0 ${y} L 46 ${midY}` : `M 0 ${y} C 26 ${y}, 26 ${midY}, 46 ${midY}`}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth="2.2"
                  />
                );
              })}
              <path d={`M 46 ${midY} L 70 ${midY}`} fill="none" stroke="#10B981" strokeWidth="2.4" markerEnd="url(#vaArrGreen)" />
            </svg>

            {/* Col 3: Contract & Dual-Track EMR Hub Card */}
            <div
              style={{
                borderRadius: 12,
                border: "1.5px solid #475569",
                background: "#FFFFFF",
                overflow: "hidden",
                minWidth: 0
              }}
            >
              <div
                style={{
                  background: "#0F172A",
                  color: "#FFFFFF",
                  padding: "9px 14px",
                  fontSize: 13,
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis"
                }}
              >
                契约与双轨 EMR 汇聚层
              </div>
              <div style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                  标准契约就绪：
                  <span style={{ color: "#059669", fontFamily: "ui-monospace, monospace" }}>
                    {overview?.contracts.enabled_count ?? 0} / {overview?.contracts.total ?? 0}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "#475569" }}>
                  EMR 模式：<strong style={{ color: "#1D4ED8" }}>{emrLabel}</strong>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 2 }}>
                  <button
                    type="button"
                    onClick={() => onNavigate({ tab: "data_hub", subTab: "datasources" })}
                    title={dsList.length > 3 ? `共 ${dsList.length} 个数据源，点击查看全部` : "点击管理异构数据源"}
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "3px 8px",
                      borderRadius: 6,
                      background: "#EFF6FF",
                      border: "1px solid #BFDBFE",
                      color: "#1D4ED8",
                      cursor: "pointer",
                      whiteSpace: "nowrap"
                    }}
                  >
                    启用源 {enabledCount}/{dsList.length}
                  </button>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "3px 8px",
                      borderRadius: 6,
                      background: "#ECFDF5",
                      border: "1px solid #A7F3D0",
                      color: "#047857",
                      whiteSpace: "nowrap"
                    }}
                  >
                    ESB 实时推
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "3px 8px",
                      borderRadius: 6,
                      background: "#F1F5F9",
                      border: "1px solid #CBD5E1",
                      color: "#334155",
                      whiteSpace: "nowrap"
                    }}
                  >
                    契约/SQL双模
                  </span>
                </div>
              </div>
            </div>

            {/* Col 4: Blue Horizontal Connector */}
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: "#2563EB", marginBottom: 4, whiteSpace: "nowrap" }}>
                零浮点归约
              </span>
              <svg width="92" height="16" viewBox="0 0 92 16" style={{ display: "block", width: "100%", height: 16 }}>
                <defs>
                  <marker id="vaArrBlue" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                    <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563EB" />
                  </marker>
                </defs>
                <line x1="2" y1="8" x2="86" y2="8" stroke="#2563EB" strokeWidth="2.4" markerEnd="url(#vaArrBlue)" />
              </svg>
            </div>

            {/* Col 5: Guardrails & Circuit Breaker Card */}
            <div
              style={{
                borderRadius: 12,
                border: "1.5px solid #0F172A",
                background: "#F8FAFC",
                padding: "13px 15px",
                display: "flex",
                flexDirection: "column",
                gap: 9,
                minWidth: 0
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  实时取数护栏与熔断器
                </span>
                <span
                  style={{
                    flexShrink: 0,
                    whiteSpace: "nowrap",
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "2px 9px",
                    borderRadius: 999,
                    background: openCircuits > 0 ? "#FEF2F2" : "#ECFDF5",
                    border: `1px solid ${openCircuits > 0 ? "#FECACA" : "#6EE7B7"}`,
                    color: openCircuits > 0 ? "#B91C1C" : "#047857"
                  }}
                >
                  {openCircuits > 0 ? `${openCircuits} 熔断` : "● 0 熔断"}
                </span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#475569", gap: 8 }}>
                <span>单表实时超时</span>
                <strong style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0F172A", whiteSpace: "nowrap" }}>
                  {timeoutMs} ms
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#475569", gap: 8 }}>
                <span>聚合预算上限</span>
                <strong style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0F172A", whiteSpace: "nowrap" }}>
                  {budgetMs} ms
                </strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#475569", gap: 8 }}>
                <span>失败熔断阈值</span>
                <strong style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0F172A", whiteSpace: "nowrap" }}>
                  {overview?.runtime_guardrails.his_circuit_fail_threshold ?? 3} 次 / {overview?.runtime_guardrails.his_circuit_open_sec ?? 30}s
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom 2-Column: Dataset Channel Overview | Sync Progress & EMR Probe */}
        <div style={{ display: "grid", gridTemplateColumns: "1.55fr 0.9fr", gap: 14, alignItems: "stretch", flex: 1, minHeight: 0 }}>
          <div className="va-card" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column", height: "100%" }}>
            <div style={{ padding: "12px 16px", borderBottom: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>数据接入通道概览</span>
                <span className="va-pill va-pill-slate" style={{ fontSize: 11, padding: "2px 8px" }}>
                  共 {allTotal} 个数据集
                </span>
              </div>
              <div style={{ display: "flex", gap: 7 }}>
                <button type="button" className="va-btn va-btn-sm" onClick={() => onNavigate({ tab: "data_hub", subTab: "contracts" })}>
                  配置标准契约
                </button>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ background: "#334155", borderColor: "#334155", color: "#FFFFFF" }}
                  onClick={() => onNavigate({ tab: "data_hub", subTab: "datasets" })}
                >
                  管理全部数据集 <ArrowRight size={12} />
                </button>
              </div>
            </div>

            <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14, flex: 1, minHeight: 0, overflow: "auto" }}>
              {/* 4 Core KPI Strip */}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
                {[
                  {
                    label: "已启用通道",
                    value: String(enabledDsCount),
                    sub: disabledDsCount > 0 ? `停用 ${disabledDsCount} 个` : "全部处于启用状态",
                    color: "#0F172A"
                  },
                  {
                    label: "契约化率",
                    value: `${contractRate}%`,
                    sub: `标准契约 ${contractCount} 个`,
                    color: "#0284C7"
                  },
                  {
                    label: "SQL 兼容通道",
                    value: String(sqlCount),
                    sub: "自定义 SQL 查询通道",
                    color: "#475569"
                  },
                  {
                    label: "标准契约就绪",
                    value: `${overview?.contracts.enabled_count ?? 0} / ${overview?.contracts.total ?? 0}`,
                    sub: "医院库契约映射进度",
                    color: "#059669"
                  }
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    style={{
                      padding: "11px 13px",
                      borderRadius: 10,
                      background: "#F8FAFC",
                      border: "1px solid #EEF2F6",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4
                    }}
                  >
                    <span style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>{kpi.label}</span>
                    <strong className="tabular" style={{ fontSize: 20, fontWeight: 800, color: kpi.color, lineHeight: 1.2 }}>
                      {kpi.value}
                    </strong>
                    <span style={{ fontSize: 11, color: "#94A3B8" }}>{kpi.sub}</span>
                  </div>
                ))}
              </div>

              {/* Contract vs SQL Progress Bar */}
              <div
                style={{
                  padding: "11px 14px",
                  borderRadius: 10,
                  background: "#FFFFFF",
                  border: "1px solid #E2E8F0",
                  display: "flex",
                  flexDirection: "column",
                  gap: 8
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
                  <span style={{ fontWeight: 700, color: "#0F172A" }}>接入模式分布（契约化覆盖进度）</span>
                  <div style={{ display: "flex", gap: 14, color: "#475569", fontSize: 11.5 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: "#0284C7" }} />
                      契约模式 {contractCount} 个（{contractRate}%）
                    </span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                      <span style={{ width: 8, height: 8, borderRadius: 99, background: "#CBD5E1" }} />
                      SQL 兼容 {sqlCount} 个（{allTotal > 0 ? 100 - contractRate : 0}%）
                    </span>
                  </div>
                </div>
                <div style={{ height: 8, borderRadius: 999, background: "#E2E8F0", overflow: "hidden", display: "flex" }}>
                  <div
                    style={{
                      width: `${contractRate}%`,
                      height: "100%",
                      background: "linear-gradient(90deg, #0284C7 0%, #0EA5E9 100%)",
                      transition: "width 0.3s ease"
                    }}
                  />
                </div>
              </div>

              {/* Domain Distribution Cards */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, flex: 1, minHeight: 0 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>按业务域分布</span>
                  <span style={{ fontSize: 11, color: "#94A3B8" }}>点击卡片进入「声明式数据集」全量管理</span>
                </div>
                {domainRows.length > 0 ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 9 }}>
                    {domainRows.map((dom) => (
                      <button
                        key={dom.code}
                        type="button"
                        onClick={() => onNavigate({ tab: "data_hub", subTab: "datasets" })}
                        style={{
                          textAlign: "left",
                          padding: "10px 12px",
                          borderRadius: 10,
                          background: "#F8FAFC",
                          border: "1px solid #E2E8F0",
                          cursor: "pointer",
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          minWidth: 0
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                            <span style={{ width: 8, height: 8, borderRadius: 99, background: dom.color, flexShrink: 0 }} />
                            <strong
                              style={{
                                fontSize: 12.5,
                                color: "#0F172A",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                whiteSpace: "nowrap"
                              }}
                            >
                              {dom.name}
                            </strong>
                          </span>
                          <span className="tabular" style={{ fontSize: 12, fontWeight: 700, color: "#334155", whiteSpace: "nowrap", flexShrink: 0 }}>
                            {dom.count} 个 <span style={{ color: "#94A3B8", fontWeight: 500 }}>({dom.pct}%)</span>
                          </span>
                        </div>
                        <div
                          title={dom.desc}
                          style={{
                            fontSize: 11,
                            color: "#64748B",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap"
                          }}
                        >
                          {dom.desc}
                        </div>
                        <div style={{ height: 4, borderRadius: 999, background: "#E2E8F0", overflow: "hidden" }}>
                          <div style={{ width: `${dom.pct}%`, height: "100%", background: dom.color, borderRadius: 999 }} />
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: 24,
                      borderRadius: 10,
                      border: "1px dashed #CBD5E1",
                      background: "#F8FAFC",
                      textAlign: "center",
                      fontSize: 12.5,
                      color: "#64748B"
                    }}
                  >
                    {overview ? "暂无业务域分布统计" : "连接后端后加载业务域统计概览"}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 14, minHeight: 0 }}>
            <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 9 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div className="va-card-title">院内数据同步进度</div>
                <span style={{ fontSize: 11, color: "#94A3B8", whiteSpace: "nowrap" }}>最近更新至</span>
              </div>
              {[
                { label: "住院费用明细", desc: "院内最新计费与医嘱明细", code: "charge_ip", ts: overview?.patrol.watermarks.charge_ip?.last_ts },
                { label: "患者就诊与住院病例", desc: "在院及出院患者就诊记录", code: "encounter", ts: overview?.patrol.watermarks.encounter?.last_ts },
                { label: "药品与诊疗项目目录", desc: "院内三大目录及收费项目", code: "catalog_item", ts: overview?.patrol.watermarks.catalog_item?.last_ts }
              ].map((w) => (
                <div
                  key={w.code}
                  title={w.code}
                  style={{
                    padding: "9px 12px",
                    background: "#F8FAFC",
                    border: "1px solid #EEF2F6",
                    borderRadius: 9,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>{w.label}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8" }}>{w.desc}</div>
                  </div>
                  <span
                    className="tabular"
                    style={{
                      fontFamily: w.ts ? "ui-monospace, monospace" : "inherit",
                      fontSize: 11.5,
                      fontWeight: w.ts ? 700 : 500,
                      color: w.ts ? "#334155" : "#94A3B8",
                      whiteSpace: "nowrap"
                    }}
                  >
                    {formatLocalDateTime(w.ts, { empty: "暂未同步" })}
                  </span>
                </div>
              ))}
            </div>

            <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10, flex: 1, minHeight: 0 }}>
              <div className="va-card-title" style={{ fontSize: 13.5 }}>单患者病历读取测试</div>
              <input
                className="input"
                style={{ fontSize: 12.5, height: 34, borderRadius: 8 }}
                value={probeVisitNo}
                onChange={(e) => setProbeVisitNo(e.target.value)}
                placeholder="输入住院号，测试能否正常读取病历..."
              />
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ background: "#334155", borderColor: "#334155", color: "#FFFFFF", height: 32, whiteSpace: "nowrap" }}
                  disabled={busy === "emr_probe"}
                  onClick={() => void runEmrProbe()}
                >
                  {busy === "emr_probe" ? "测试中..." : "测试读取病历"}
                </button>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  style={{ height: 32, whiteSpace: "nowrap" }}
                  disabled={busy === "sync"}
                  onClick={() => void triggerManualSync()}
                >
                  {busy === "sync" ? "同步中..." : "立即同步最新数据"}
                </button>
              </div>
              <div
                style={{
                  flex: 1,
                  minHeight: 56,
                  fontSize: 11.5,
                  color: probeResult ? "#334155" : "#64748B",
                  background: "#F8FAFC",
                  border: probeResult ? "1px solid #E2E8F0" : "1px dashed #CBD5E1",
                  borderRadius: 8,
                  padding: "10px 12px",
                  lineHeight: 1.55,
                  wordBreak: "break-all",
                  display: "flex",
                  alignItems: probeResult ? "flex-start" : "center"
                }}
              >
                {probeResult || "输入住院号点击「测试读取病历」，实时检查该患者的病程记录与诊断信息能否正常获取。"}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const mappedSubTab: "datasets" | "contracts" | "datasources" | "macros" =
    subTab === "datasources" || subTab === "contracts" || subTab === "datasets" ? subTab : "datasets";

  return (
    <HisBridgePanel
      externalSubTab={mappedSubTab}
      onOpenSettings={(sm) => {
        if (sm === "patrol") onNavigate({ tab: "audit", subTab: "patrol" });
        else if (sm === "emr") onNavigate({ tab: "data_hub", subTab: "emr" });
        else onNavigate({ tab: "data_hub", subTab: "radar" });
      }}
    />
  );
};

export default DataHubModule;
