import React from "react";
import { Activity, AlertTriangle, Clock, Network, RefreshCw, ShieldCheck } from "lucide-react";
import { ApiOverviewResp, EXPOSURE_LABEL } from "./apiCenterTypes";

export const ApiOverviewTab: React.FC<{
  data: ApiOverviewResp | null;
  hours: number;
  loading: boolean;
  onChangeHours: (h: number) => void;
  onRefresh: () => void;
  onSelectCategory: (catCode: string) => void;
  onInspectEndpointLogs: (endpointKey: string, onlyFailed?: boolean) => void;
}> = ({ data, hours, loading, onChangeHours, onRefresh, onSelectCategory, onInspectEndpointLogs }) => {
  const maxTrend = Math.max(1, ...(data?.hourly_trend || []).map((t) => t.total));

  return (
    <div className="va-page-fill" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Header Toolbar */}
      <div className="va-card va-card-pad" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>统一接口中心 · 全站运行总览</div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            自动发现 FastAPI 全部对外端点 · 零阻塞异步采集 · 请求/响应正文强制 PII 与密钥脱敏
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <div className="va-seg">
            {[
              { h: 1, label: "近 1h" },
              { h: 24, label: "近 24h" },
              { h: 168, label: "近 7d" }
            ].map((opt) => (
              <button
                key={opt.h}
                type="button"
                className={`va-seg-btn ${hours === opt.h ? "active" : ""}`}
                onClick={() => onChangeHours(opt.h)}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <button type="button" className="va-btn va-btn-sm" onClick={onRefresh} disabled={loading}>
            <RefreshCw size={13} /> {loading ? "刷新中..." : "刷新"}
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 12 }}>
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#64748B", fontSize: 12 }}>
            <span>纳管接口总数</span>
            <Network size={15} color="#0F766E" />
          </div>
          <div className="tabular" style={{ fontSize: 26, fontWeight: 800, color: "#0F172A" }}>
            {data?.total_endpoints ?? "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>
            外部 {data?.external_endpoints ?? 0} · 业务 {data?.business_endpoints ?? 0} · 运维 {data?.ops_endpoints ?? 0}
          </div>
        </div>

        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#64748B", fontSize: 12 }}>
            <span>窗口期总调用量</span>
            <Activity size={15} color="#2563EB" />
          </div>
          <div className="tabular" style={{ fontSize: 26, fontWeight: 800, color: "#0F172A" }}>
            {data ? data.total_calls.toLocaleString("zh-CN") : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>
            停用维护 {data?.disabled_endpoints ?? 0} 个 · 失败 {data?.error_calls ?? 0} 次
          </div>
        </div>

        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#64748B", fontSize: 12 }}>
            <span>整体调用成功率</span>
            <ShieldCheck size={15} color="#059669" />
          </div>
          <div className="tabular" style={{ fontSize: 26, fontWeight: 800, color: Number(data?.success_rate ?? 100) >= 99 ? "#059669" : "#D97706" }}>
            {data ? `${data.success_rate}%` : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>
            成功 {data?.success_calls ?? 0} / 总计 {data?.total_calls ?? 0}
          </div>
        </div>

        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#64748B", fontSize: 12 }}>
            <span>响应延迟 (P95)</span>
            <Clock size={15} color="#D97706" />
          </div>
          <div className="tabular" style={{ fontSize: 26, fontWeight: 800, color: "#0F172A" }}>
            {data ? `${data.p95_ms} ms` : "—"}
          </div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>
            P50 {data?.p50_ms ?? 0}ms · P99 {data?.p99_ms ?? 0}ms · 慢请求 {data?.slow_calls ?? 0}
          </div>
        </div>
      </div>

      {/* 12 Category Matrix */}
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>12 大业务域接口分类矩阵</span>
          <span style={{ fontSize: 11.5, color: "#64748B" }}>点击任意分类卡片下钻至接口目录</span>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(235px, 1fr))", gap: 10 }}>
          {(data?.categories || []).map((cat) => (
            <button
              key={cat.code}
              type="button"
              onClick={() => onSelectCategory(cat.code)}
              style={{
                textAlign: "left",
                background: "#F8FAFC",
                border: "1px solid #E2E8F0",
                borderRadius: 11,
                padding: "11px 13px",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 5
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>{cat.label}</span>
                <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 7px" }}>
                  {cat.endpoint_count ?? 0}
                </span>
              </div>
              <div style={{ fontSize: 11, color: "#64748B", lineHeight: 1.4, minHeight: 30 }}>{cat.description}</div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#475569", marginTop: 2 }}>
                <span>对外 {cat.external_count ?? 0} · 调用 {cat.calls_window ?? 0}</span>
                {(cat.errors_window ?? 0) > 0 ? (
                  <span style={{ color: "#DC2626", fontWeight: 700 }}>报错 {cat.errors_window}</span>
                ) : (cat.disabled_count ?? 0) > 0 ? (
                  <span style={{ color: "#D97706", fontWeight: 600 }}>停用 {cat.disabled_count}</span>
                ) : (
                  <span style={{ color: "#059669", fontWeight: 600 }}>正常</span>
                )}
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Row: Trend + Top Slow / Top Errors */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
        <div className="va-card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #EEF2F6", fontSize: 13.5, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <Clock size={14} color="#D97706" /> Top 10 慢接口（按 P95 耗时）
          </div>
          <table className="va-table">
            <thead>
              <tr>
                <th>接口</th>
                <th style={{ textAlign: "right" }}>调用</th>
                <th style={{ textAlign: "right" }}>P95</th>
                <th style={{ textAlign: "right" }}>峰值</th>
              </tr>
            </thead>
            <tbody>
              {(data?.top_slow || []).map((row) => (
                <tr key={row.endpoint_key} style={{ cursor: "pointer" }} onClick={() => onInspectEndpointLogs(row.endpoint_key)}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{row.display_name}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{row.endpoint_key}</div>
                  </td>
                  <td className="tabular" style={{ textAlign: "right" }}>{row.calls}</td>
                  <td className="tabular" style={{ textAlign: "right", fontWeight: 700, color: row.p95_ms > 300 ? "#D97706" : "#0F172A" }}>{row.p95_ms} ms</td>
                  <td className="tabular" style={{ textAlign: "right", color: "#64748B" }}>{row.max_ms} ms</td>
                </tr>
              ))}
              {(!data || data.top_slow.length === 0) && (
                <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#64748B" }}>窗口期内暂无调用记录</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="va-card" style={{ padding: 0, overflow: "hidden" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #EEF2F6", fontSize: 13.5, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <AlertTriangle size={14} color="#DC2626" /> Top 10 异常报错接口
          </div>
          <table className="va-table">
            <thead>
              <tr>
                <th>接口</th>
                <th style={{ textAlign: "right" }}>层级</th>
                <th style={{ textAlign: "right" }}>报错数</th>
                <th style={{ textAlign: "right" }}>错误率</th>
              </tr>
            </thead>
            <tbody>
              {(data?.top_errors || []).map((row) => (
                <tr key={row.endpoint_key} style={{ cursor: "pointer" }} onClick={() => onInspectEndpointLogs(row.endpoint_key, true)}>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>{row.display_name}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{row.endpoint_key}</div>
                  </td>
                  <td style={{ textAlign: "right", fontSize: 11, color: "#64748B" }}>{EXPOSURE_LABEL[row.exposure_level] || row.exposure_level}</td>
                  <td className="tabular" style={{ textAlign: "right", color: "#DC2626", fontWeight: 700 }}>{row.errors}</td>
                  <td className="tabular" style={{ textAlign: "right", color: "#DC2626" }}>{row.error_rate}%</td>
                </tr>
              ))}
              {(!data || data.top_errors.length === 0) && (
                <tr><td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#059669" }}>当前窗口零异常报错</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Hourly Trend Mini Chart */}
      {(data?.hourly_trend || []).length > 0 && (
        <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>分时调用量与异常分布</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 8, height: 96, paddingTop: 10 }}>
            {(data?.hourly_trend || []).slice(-24).map((pt) => {
              const hPct = Math.max(8, Math.round((pt.total / maxTrend) * 100));
              const ePct = pt.total > 0 ? Math.round((pt.errors / pt.total) * 100) : 0;
              return (
                <div key={pt.bucket} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 4, minWidth: 16 }}>
                  <div
                    title={`${pt.bucket} · 总计 ${pt.total} · 报错 ${pt.errors} · 慢 ${pt.slow}`}
                    style={{
                      width: "100%",
                      maxWidth: 28,
                      height: `${hPct}%`,
                      background: pt.errors > 0 ? "linear-gradient(to top, #DC2626 " + ePct + "%, #0F766E " + ePct + "%)" : "#0F766E",
                      borderRadius: "4px 4px 0 0"
                    }}
                  />
                  <span style={{ fontSize: 9.5, color: "#94A3B8", whiteSpace: "nowrap" }}>{pt.bucket.slice(6, 11)}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
