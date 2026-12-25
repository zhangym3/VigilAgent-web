import React, { useCallback, useEffect, useState } from "react";
import { Bug, RefreshCw, Search, X } from "lucide-react";
import { PaginationBar } from "../../components/PaginationBar";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import { ApiCategoryMeta, ApiLogDetail, ApiLogRow, methodBadgeStyle } from "./apiCenterTypes";

type LogSource = "http" | "audit_run" | "insur_txn" | "llm" | "patrol";

const PATROL_EVENT_LABEL: Record<string, { label: string; pillCls: string }> = {
  "patrol.incremental_done": { label: "增量巡检", pillCls: "va-pill-blue" },
  "patrol.full_done": { label: "全院兜底", pillCls: "va-pill-blue" },
  "patrol.single_done": { label: "单患者巡检", pillCls: "va-pill-blue" },
  "patrol.retry_done": { label: "失败队列重试", pillCls: "va-pill-amber" },
  "patrol.compensate_2302_done": { label: "2302撤销补偿", pillCls: "va-pill-amber" },
  "patrol.retry_writebacks_done": { label: "HIS回写补偿", pillCls: "va-pill-amber" },
  "patrol.health_alert": { label: "巡检健康告警", pillCls: "va-pill-amber" },
  "catalog.sync_done": { label: "目录增量同步", pillCls: "va-pill-emerald" }
};

export const ApiLogsTab: React.FC<{
  categories: ApiCategoryMeta[];
  initialEndpointKey: string;
  initialOnlyFailed: boolean;
  onReplayToDebugger: (log: ApiLogDetail) => void;
}> = ({ categories, initialEndpointKey, initialOnlyFailed, onReplayToDebugger }) => {
  const [source, setSource] = useState<LogSource>("http");
  const [hours, setHours] = useState(24);
  const [categoryCode, setCategoryCode] = useState("");
  const [endpointKey, setEndpointKey] = useState(initialEndpointKey);
  const [statusGroup, setStatusGroup] = useState("");
  const [onlyFailed, setOnlyFailed] = useState(initialOnlyFailed);
  const [onlySlow, setOnlySlow] = useState(false);
  const [visitNo, setVisitNo] = useState("");
  const [fnCode, setFnCode] = useState("");
  const [traceId, setTraceId] = useState("");
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;

  const [httpRows, setHttpRows] = useState<ApiLogRow[]>([]);
  const [multiRows, setMultiRows] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [detail, setDetail] = useState<ApiLogDetail | null>(null);

  useEffect(() => {
    setSource("http");
    setEndpointKey(initialEndpointKey);
    setOnlyFailed(initialOnlyFailed);
    setPage(1);
  }, [initialEndpointKey, initialOnlyFailed]);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      if (source === "http") {
        const qs = new URLSearchParams();
        qs.set("hours", String(hours));
        qs.set("page", String(page));
        qs.set("page_size", String(pageSize));
        if (categoryCode) qs.set("category_code", categoryCode);
        if (endpointKey.trim()) qs.set("endpoint_key", endpointKey.trim());
        if (statusGroup) qs.set("status_group", statusGroup);
        if (onlyFailed) qs.set("only_failed", "true");
        if (onlySlow) qs.set("only_slow", "true");
        if (visitNo.trim()) qs.set("visit_no", visitNo.trim());
        if (fnCode.trim()) qs.set("fn_code", fnCode.trim());
        if (traceId.trim()) qs.set("trace_id", traceId.trim());
        if (keyword.trim()) qs.set("keyword", keyword.trim());
        const res = await apiFetch<{ total: number; items: ApiLogRow[] }>(`/api/v1/api-center/logs?${qs.toString()}`);
        setHttpRows(Array.isArray(res.items) ? res.items : []);
        setTotal(Number(res.total || 0));
      } else {
        const qs = new URLSearchParams();
        qs.set("page", String(page));
        qs.set("page_size", String(pageSize));
        if (keyword.trim()) qs.set("keyword", keyword.trim());
        const res = await apiFetch<{ total: number; items: Array<Record<string, unknown>> }>(
          `/api/v1/api-center/logs/multi-source/${source}?${qs.toString()}`
        );
        setMultiRows(Array.isArray(res.items) ? res.items : []);
        setTotal(Number(res.total || 0));
      }
    } catch {
      setHttpRows([]);
      setMultiRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [source, hours, page, categoryCode, endpointKey, statusGroup, onlyFailed, onlySlow, visitNo, fnCode, traceId, keyword]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const openLogDetail = async (id: number) => {
    try {
      const det = await apiFetch<ApiLogDetail>(`/api/v1/api-center/logs/${id}`);
      setDetail(det);
    } catch {
      // ignore
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Multi-Source Switch Strip */}
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div className="va-seg">
            {[
              { id: "http" as LogSource, label: "HTTP 全量调用日志" },
              { id: "audit_run" as LogSource, label: "事前/审核运行流水" },
              { id: "insur_txn" as LogSource, label: "国家医保交易日志" },
              { id: "llm" as LogSource, label: "AI 模型出站日志" },
              { id: "patrol" as LogSource, label: "巡检与调度任务" }
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                className={`va-seg-btn ${source === s.id ? "active" : ""}`}
                onClick={() => { setSource(s.id); setPage(1); }}
              >
                {s.label}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span style={{ fontSize: 12, color: "#64748B" }}>共 {total} 条</span>
            <button type="button" className="va-btn va-btn-sm" onClick={() => void loadLogs()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
          </div>
        </div>

        {/* Filters */}
        {source === "http" ? (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <select className="input" style={{ height: 31, width: 92, fontSize: 12 }} value={hours} onChange={(e) => { setHours(Number(e.target.value)); setPage(1); }}>
              <option value={1}>近 1h</option>
              <option value={24}>近 24h</option>
              <option value={168}>近 7d</option>
              <option value={720}>近 30d</option>
            </select>
            <select className="input" style={{ height: 31, width: 150, fontSize: 12 }} value={categoryCode} onChange={(e) => { setCategoryCode(e.target.value); setPage(1); }}>
              <option value="">全部分类</option>
              {categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
            </select>
            <select className="input" style={{ height: 31, width: 100, fontSize: 12 }} value={statusGroup} onChange={(e) => { setStatusGroup(e.target.value); setPage(1); }}>
              <option value="">全部状态</option>
              <option value="2xx">2xx 成功</option>
              <option value="4xx">4xx 拦截</option>
              <option value="5xx">5xx 异常</option>
            </select>
            <input className="input" style={{ height: 31, width: 125, fontSize: 12 }} placeholder="就诊号 visit_no" value={visitNo} onChange={(e) => { setVisitNo(e.target.value); setPage(1); }} />
            <input className="input" style={{ height: 31, width: 98, fontSize: 12 }} placeholder="FNCode" value={fnCode} onChange={(e) => { setFnCode(e.target.value); setPage(1); }} />
            <input className="input" style={{ height: 31, width: 145, fontSize: 12 }} placeholder="TraceID" value={traceId} onChange={(e) => { setTraceId(e.target.value); setPage(1); }} />
            <input className="input" style={{ height: 31, width: 170, fontSize: 12 }} placeholder="搜路径/错误码..." value={keyword} onChange={(e) => { setKeyword(e.target.value); setPage(1); }} />
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#475569" }}>
              <input type="checkbox" checked={onlyFailed} onChange={(e) => { setOnlyFailed(e.target.checked); setPage(1); }} /> 仅看失败
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "#475569" }}>
              <input type="checkbox" checked={onlySlow} onChange={(e) => { setOnlySlow(e.target.checked); setPage(1); }} /> 仅看慢请求
            </label>
            {endpointKey && (
              <span className="va-pill va-pill-slate" style={{ fontSize: 11, gap: 5 }}>
                {endpointKey}
                <button type="button" onClick={() => setEndpointKey("")} style={{ border: 0, background: "transparent", cursor: "pointer", padding: 0 }}>×</button>
              </span>
            )}
          </div>
        ) : (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <div style={{ position: "relative" }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "#94A3B8" }} />
              <input
                className="input"
                style={{ height: 31, width: 260, paddingLeft: 28, fontSize: 12 }}
                placeholder="输入关键词筛选..."
                value={keyword}
                onChange={(e) => { setKeyword(e.target.value); setPage(1); }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="va-card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ overflowX: "auto" }}>
          {source === "http" ? (
            <table className="va-table">
              <thead>
                <tr>
                  <th>时间</th>
                  <th style={{ width: 65 }}>方法</th>
                  <th>接口路径</th>
                  <th>业务锚点</th>
                  <th>状态 / 错误码</th>
                  <th style={{ textAlign: "right" }}>耗时</th>
                  <th>调用人 / IP</th>
                </tr>
              </thead>
              <tbody>
                {httpRows.map((row) => {
                  const ms = methodBadgeStyle(row.method);
                  return (
                    <tr key={row.id} style={{ cursor: "pointer" }} onClick={() => void openLogDetail(row.id)}>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>
                        {formatLocalDateTime(row.created_at, { includeYear: false })}
                      </td>
                      <td>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, fontWeight: 800, padding: "2px 6px", borderRadius: 5, background: ms.bg, color: ms.color }}>
                          {row.method}
                        </span>
                      </td>
                      <td>
                        <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 12, color: "#0F172A" }}>{row.raw_path}</div>
                        <div style={{ fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>trace: {row.trace_id}</div>
                      </td>
                      <td style={{ fontSize: 11.5 }}>
                        {row.visit_no ? <span className="va-pill va-pill-blue" style={{ fontSize: 10.5, padding: "1px 6px", marginRight: 4 }}>{row.visit_no}</span> : null}
                        {row.fn_code ? <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 6px" }}>FN{row.fn_code}</span> : null}
                        {!row.visit_no && !row.fn_code && <span style={{ color: "#94A3B8" }}>—</span>}
                      </td>
                      <td>
                        <span className={`va-pill ${row.is_success ? "va-pill-emerald" : "va-pill-slate"}`} style={{ fontSize: 11, padding: "1px 7px", background: row.is_success ? undefined : "#FEE2E2", color: row.is_success ? undefined : "#B91C1C" }}>
                          {row.http_status}
                        </span>
                        <span style={{ fontSize: 11, color: "#64748B", marginLeft: 5, fontFamily: "ui-monospace, monospace" }}>{row.biz_code}</span>
                      </td>
                      <td className="tabular" style={{ textAlign: "right", fontWeight: 700, color: row.is_slow ? "#D97706" : "#0F172A" }}>
                        {row.latency_ms} ms
                      </td>
                      <td style={{ fontSize: 11.5, color: "#475569" }}>
                        <div>{row.actor_id || "—"}</div>
                        <div style={{ fontSize: 10.5, color: "#94A3B8" }}>{row.client_ip || "—"}</div>
                      </td>
                    </tr>
                  );
                })}
                {!loading && httpRows.length === 0 && (
                  <tr><td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#64748B" }}>暂无匹配的 HTTP 调用日志</td></tr>
                )}
              </tbody>
            </table>
          ) : source === "audit_run" ? (
            <table className="va-table">
              <thead><tr><th>ID</th><th>时间</th><th>就诊ID</th><th>审核场景</th><th>判定结论</th><th style={{ textAlign: "right" }}>命中规则</th><th style={{ textAlign: "right" }}>耗时</th></tr></thead>
              <tbody>
                {multiRows.map((r) => (
                  <tr key={String(r.id)}>
                    <td>#{String(r.id)}</td>
                    <td style={{ fontSize: 11.5, color: "#64748B" }}>{formatLocalDateTime(r.created_at as string | null | undefined)}</td>
                    <td>{String(r.encounter_id ?? "—")}</td>
                    <td style={{ fontFamily: "ui-monospace, monospace" }}>{String(r.scene || "")}</td>
                    <td><span className="va-pill va-pill-slate" style={{ fontSize: 11 }}>{String(r.decision || "")}</span></td>
                    <td className="tabular" style={{ textAlign: "right" }}>{String(r.rule_hit_count ?? 0)}</td>
                    <td className="tabular" style={{ textAlign: "right" }}>{String(r.latency_ms ?? 0)} ms</td>
                  </tr>
                ))}
                {!loading && multiRows.length === 0 && <tr><td colSpan={7} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>暂无审核运行流水</td></tr>}
              </tbody>
            </table>
          ) : source === "insur_txn" ? (
            <table className="va-table">
              <thead><tr><th>ID</th><th>时间</th><th>交易码</th><th>状态</th><th style={{ textAlign: "right" }}>金额</th><th>脱敏请求摘要</th></tr></thead>
              <tbody>
                {multiRows.map((r) => (
                  <tr key={String(r.id)}>
                    <td>#{String(r.id)}</td>
                    <td style={{ fontSize: 11.5, color: "#64748B" }}>{formatLocalDateTime(r.created_at as string | null | undefined)}</td>
                    <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{String(r.txn_code || "")}</td>
                    <td><span className="va-pill va-pill-slate" style={{ fontSize: 11 }}>{String(r.status || "")}</span></td>
                    <td className="tabular" style={{ textAlign: "right" }}>¥{String(r.total_amount ?? "0.00")}</td>
                    <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#475569", maxWidth: 340, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{String(r.request_preview || "—")}</td>
                  </tr>
                ))}
                {!loading && multiRows.length === 0 && <tr><td colSpan={6} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>暂无国家医保交易日志</td></tr>}
              </tbody>
            </table>
          ) : source === "patrol" ? (
            <table className="va-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>时间</th>
                  <th>任务类型</th>
                  <th>模式</th>
                  <th>扫描 / 实审 / 命中 / 销账 / 失败</th>
                  <th>执行者</th>
                  <th style={{ textAlign: "right" }}>耗时</th>
                </tr>
              </thead>
              <tbody>
                {multiRows.map((r) => {
                  const evType = String(r.event_type || "");
                  const meta = PATROL_EVENT_LABEL[evType] || { label: evType || "巡检任务", pillCls: "va-pill-slate" };
                  const visitNo = String(r.visit_no || "");
                  const skipped = String(r.skipped_reason || "");
                  const errMsg = String(r.error_message || "");
                  return (
                    <tr key={String(r.id)}>
                      <td>#{String(r.id)}</td>
                      <td className="tabular" style={{ fontSize: 11.5, color: "#64748B", whiteSpace: "nowrap" }}>
                        {formatLocalDateTime(r.created_at as string | null | undefined)}
                      </td>
                      <td>
                        <span className={`va-pill ${meta.pillCls}`} style={{ fontSize: 11 }}>{meta.label}</span>
                        {visitNo ? (
                          <div style={{ fontSize: 11, color: "#475569", marginTop: 2, fontFamily: "ui-monospace, monospace" }}>住院号: {visitNo}</div>
                        ) : null}
                        {skipped ? (
                          <div style={{ fontSize: 11, color: "#D97706", marginTop: 2 }}>跳过: {skipped}</div>
                        ) : null}
                        {errMsg ? (
                          <div style={{ fontSize: 11, color: "#DC2626", marginTop: 2, maxWidth: 260, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={errMsg}>
                            异常: {errMsg}
                          </div>
                        ) : null}
                      </td>
                      <td style={{ fontSize: 12 }}>
                        <span className={`va-pill ${r.dry_run ? "va-pill-slate" : "va-pill-emerald"}`} style={{ fontSize: 10.5 }}>
                          {r.dry_run ? "演练" : "实跑"}
                        </span>
                      </td>
                      <td className="tabular" style={{ fontSize: 12, color: "#334155" }}>
                        {String(r.scanned ?? 0)} / {String(r.checked_encounters ?? 0)} / {String(r.total_findings ?? 0)} / {String(r.written_off_count ?? 0)} /{" "}
                        <span style={{ color: Number(r.failed || 0) > 0 ? "#DC2626" : undefined, fontWeight: Number(r.failed || 0) > 0 ? 700 : undefined }}>
                          {String(r.failed ?? 0)}
                        </span>
                      </td>
                      <td style={{ fontSize: 11.5, color: "#475569" }}>
                        <div>{String(r.actor_name || r.actor_id || "—")}</div>
                        <div style={{ fontSize: 10.5, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{evType}</div>
                      </td>
                      <td className="tabular" style={{ textAlign: "right" }}>{String(r.duration_ms ?? 0)} ms</td>
                    </tr>
                  );
                })}
                {!loading && multiRows.length === 0 && (
                  <tr><td colSpan={7} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>暂无巡检与调度任务日志</td></tr>
                )}
              </tbody>
            </table>
          ) : (
            <table className="va-table">
              <thead><tr><th>ID</th><th>时间</th><th>场景</th><th>模型</th><th>脱敏</th><th style={{ textAlign: "right" }}>Tokens</th><th style={{ textAlign: "right" }}>耗时</th></tr></thead>
              <tbody>
                {multiRows.map((r) => (
                  <tr key={String(r.id)}>
                    <td>#{String(r.id)}</td>
                    <td style={{ fontSize: 11.5, color: "#64748B" }}>{formatLocalDateTime(r.created_at as string | null | undefined)}</td>
                    <td style={{ fontFamily: "ui-monospace, monospace" }}>{String(r.scene_code || "")}</td>
                    <td style={{ fontSize: 12 }}>{String(r.model_name || "")}</td>
                    <td><span className={`va-pill ${r.deid_applied ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 10.5 }}>{r.deid_applied ? "已脱敏" : "直连"}</span></td>
                    <td className="tabular" style={{ textAlign: "right" }}>{Number(r.prompt_tokens || 0) + Number(r.completion_tokens || 0)}</td>
                    <td className="tabular" style={{ textAlign: "right" }}>{String(r.latency_ms ?? 0)} ms</td>
                  </tr>
                ))}
                {!loading && multiRows.length === 0 && <tr><td colSpan={7} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>暂无 AI 模型出站日志</td></tr>}
              </tbody>
            </table>
          )}
        </div>
        <div style={{ padding: "10px 14px", borderTop: "1px solid #EEF2F6" }}>
          <PaginationBar total={total} page={page} pageSize={pageSize} onPageChange={setPage} />
        </div>
      </div>

      {/* Log Detail Drawer */}
      {detail && (
        <div className="modal-backdrop" style={{ justifyContent: "flex-end", padding: 0 }} onClick={() => setDetail(null)}>
          <div
            style={{ width: 620, maxWidth: "96vw", height: "100%", background: "#FFFFFF", boxShadow: "-8px 0 32px rgba(15,23,42,.12)", display: "flex", flexDirection: "column" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "14px 18px", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800 }}>调用日志详情 #{detail.id}</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#64748B" }}>TraceID: {detail.trace_id}</div>
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => { onReplayToDebugger(detail); setDetail(null); }}>
                  <Bug size={12} /> 载入联调台
                </button>
                <button type="button" className="va-icon-btn" onClick={() => setDetail(null)}><X size={16} /></button>
              </div>
            </div>
            <div style={{ flex: 1, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, fontSize: 12 }}>
                <div className="va-card" style={{ padding: 10, background: "#F8FAFC" }}><div style={{ color: "#64748B", fontSize: 11 }}>HTTP 状态 / 业务码</div><div style={{ fontWeight: 700, marginTop: 2 }}>{detail.http_status} · {detail.biz_code}</div></div>
                <div className="va-card" style={{ padding: 10, background: "#F8FAFC" }}><div style={{ color: "#64748B", fontSize: 11 }}>响应耗时</div><div style={{ fontWeight: 700, marginTop: 2 }}>{detail.latency_ms} ms {detail.is_slow ? "(慢)" : ""}</div></div>
                <div className="va-card" style={{ padding: 10, background: "#F8FAFC" }}><div style={{ color: "#64748B", fontSize: 11 }}>就诊号 / FNCode</div><div style={{ fontWeight: 700, marginTop: 2 }}>{detail.visit_no || "—"} / {detail.fn_code || "—"}</div></div>
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>脱敏请求摘要（Request）</div>
                <pre style={{ margin: 0, padding: 12, background: "#0F172A", color: "#E2E8F0", borderRadius: 9, fontSize: 11.5, maxHeight: 210, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                  {detail.request_summary || "（未采集或为空）"}
                </pre>
              </div>

              <div>
                <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>脱敏响应摘要（Response）</div>
                <pre style={{ margin: 0, padding: 12, background: "#0F172A", color: "#A7F3D0", borderRadius: 9, fontSize: 11.5, maxHeight: 210, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-all" }}>
                  {detail.response_summary || "（未采集或为空）"}
                </pre>
              </div>

              {detail.linked && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>跨表关联下游流水</div>
                  <div style={{ fontSize: 12, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                    审核运行：{detail.linked.audit_runs.length} 条 · 医保交易：{detail.linked.insur_txns.length} 条 · AI 出站（±10s）：{detail.linked.llm_calls.length} 条 · 业务事件：{detail.linked.biz_events.length} 条
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
