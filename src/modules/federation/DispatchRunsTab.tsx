import React, { useMemo, useState } from "react";
import { Download, RefreshCw, RotateCcw, Send, X } from "lucide-react";
import { DOMAIN_META } from "./DispatchComposerTab";
import { FedAssetDomain, FedNodeItem, FedRuleDispatchItem } from "./federationTypes";

const STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  pending_pull: { label: "待拉取 / 离线", bg: "#FEF3C7", color: "#B45309" },
  installed: { label: "已落地生效", bg: "#ECFDF5", color: "#047857" },
  partial_ready: { label: "部分就绪", bg: "#EFF6FF", color: "#1D4ED8" },
  failed: { label: "落地失败", bg: "#FEF2F2", color: "#B91C1C" },
  revoked: { label: "已撤回", bg: "#F1F5F9", color: "#64748B" }
};

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", { hour12: false });
}

function fmtBytes(n: number): string {
  if (!n || n <= 0) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function getRunDomains(d: FedRuleDispatchItem): FedAssetDomain[] {
  const raw = d.asset_manifest?.domains;
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.filter((x): x is FedAssetDomain => x in DOMAIN_META);
  }
  return ["rules"];
}

export const DispatchRunsTab: React.FC<{
  runs: FedRuleDispatchItem[];
  nodes: FedNodeItem[];
  loading: boolean;
  initialOpenCode?: string | null;
  onRefresh: () => Promise<void>;
  onRetryNode: (dispatchCode: string, nodeCode: string) => Promise<void>;
  onExpandRun: (dispatchCode: string, nodeCodes: string[]) => Promise<void>;
  onRevokeRun: (dispatchCode: string, nodeCodes?: string[], reason?: string) => Promise<void>;
  onDownloadOffline: (dispatchCode: string) => Promise<void>;
}> = ({
  runs,
  nodes,
  loading,
  initialOpenCode,
  onRefresh,
  onRetryNode,
  onExpandRun,
  onRevokeRun,
  onDownloadOffline
}) => {
  const [domainFilter, setDomainFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [openCode, setOpenCode] = useState<string | null>(initialOpenCode || null);

  React.useEffect(() => {
    if (initialOpenCode) setOpenCode(initialOpenCode);
  }, [initialOpenCode]);

  const stats = useMemo(() => {
    const allDel = runs.flatMap((r) => r.deliveries || []);
    const ok = allDel.filter((x) => x.status === "installed").length;
    const warn = allDel.filter((x) => x.status === "partial_ready" || x.status === "failed").length;
    const pending = allDel.filter((x) => x.status === "pending_pull").length;
    const pct = allDel.length ? Math.round((ok / allDel.length) * 100) : 0;
    return { total: runs.length, totalDel: allDel.length, ok, warn, pending, pct };
  }, [runs]);

  const filteredRuns = useMemo(() => {
    return runs.filter((r) => {
      const doms = getRunDomains(r);
      if (domainFilter !== "all" && !doms.includes(domainFilter as FedAssetDomain)) return false;
      const del = r.deliveries || [];
      if (statusFilter === "completed") return del.length > 0 && del.every((x) => x.status === "installed");
      if (statusFilter === "partial") return del.some((x) => x.status === "partial_ready" || x.status === "failed");
      if (statusFilter === "pending") return del.some((x) => x.status === "pending_pull");
      return true;
    });
  }, [runs, domainFilter, statusFilter]);

  const activeRun = useMemo(() => runs.find((r) => r.dispatch_code === openCode) || null, [runs, openCode]);
  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.node_code, n])), [nodes]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <div className="card" style={{ padding: "12px 16px" }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>总下发批次</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>{stats.total}</div>
        </div>
        <div className="card" style={{ padding: "12px 16px" }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>分院签收落地率</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#047857", marginTop: 2 }}>{stats.pct}%</div>
          <div style={{ fontSize: 11.5, color: "#64748B" }}>{stats.ok} / {stats.totalDel} 次交付生效</div>
        </div>
        <div className="card" style={{ padding: "12px 16px" }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>部分就绪 / 失败</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: stats.warn > 0 ? "#B45309" : "#0F172A", marginTop: 2 }}>{stats.warn}</div>
        </div>
        <div className="card" style={{ padding: "12px 16px" }}>
          <div style={{ fontSize: 12, color: "#64748B" }}>待拉取 / 离线队列</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#1D4ED8", marginTop: 2 }}>{stats.pending}</div>
        </div>
      </div>

      <div className="card" style={{ overflow: "hidden" }}>
        <div style={{ padding: "10px 14px", background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 13 }}>多域资产下发批次</strong>
            <select className="input" style={{ height: 28, fontSize: 12 }} value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)}>
              <option value="all">全部资产域</option>
              <option value="rules">含规则治理</option>
              <option value="data">含数据与HIS</option>
              <option value="knowledge">含知识与目录</option>
              <option value="policy">含控费与政策</option>
              <option value="governance">含治理策略</option>
            </select>
            <select className="input" style={{ height: 28, fontSize: 12 }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">全部状态</option>
              <option value="completed">全部落地</option>
              <option value="partial">部分就绪 / 失败</option>
              <option value="pending">待拉取 / 离线</option>
            </select>
          </div>
          <button type="button" className="btn btn-sm" onClick={() => void onRefresh()} disabled={loading}>
            <RefreshCw size={12} /> 刷新
          </button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 820 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "9px 14px" }}>批次号 / 协议</th>
                <th style={{ padding: "9px 10px" }}>涵盖资产域</th>
                <th style={{ padding: "9px 10px" }}>动作 / 交付</th>
                <th style={{ padding: "9px 10px" }}>签收进度</th>
                <th style={{ padding: "9px 10px" }}>备注 / 创建人</th>
                <th style={{ padding: "9px 10px" }}>下发时间</th>
                <th style={{ padding: "9px 14px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {filteredRuns.map((d) => {
                const doms = getRunDomains(d);
                const del = d.deliveries || [];
                const tot = del.length || 1;
                const nOk = del.filter((x) => x.status === "installed").length;
                const nPt = del.filter((x) => x.status === "partial_ready").length;
                const nPd = del.filter((x) => x.status === "pending_pull").length;
                const nFl = del.filter((x) => x.status === "failed").length;
                const expCnt = d.asset_manifest?.explicit_items?.length || d.rule_items.length;
                return (
                  <tr key={d.dispatch_code} style={{ borderBottom: "1px solid #F1F5F9", cursor: "pointer" }} onClick={() => setOpenCode(d.dispatch_code)}>
                    <td style={{ padding: "10px 14px" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A" }}>{d.dispatch_code}</span>
                        {d.asset_manifest?.is_canary && <span className="pill pill-purple" style={{ fontSize: 10, padding: "0 5px" }}>灰度</span>}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace", marginTop: 2 }}>
                        {d.payload_format || "fed_dispatch_v2"} · {fmtBytes(d.package_size_bytes)}
                      </div>
                    </td>
                    <td style={{ padding: "10px 10px" }}>
                      <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                        {doms.map((dk) => (
                          <span key={dk} className={`va-dwb-pill ${DOMAIN_META[dk].cls}`}>{DOMAIN_META[dk].short}</span>
                        ))}
                      </div>
                      <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>显式资产 {expCnt} 项</div>
                    </td>
                    <td style={{ padding: "10px 10px" }}>
                      <span
                        className="va-dwb-pill"
                        style={
                          d.action === "disable"
                            ? { background: "#FEF2F2", color: "#B91C1C" }
                            : d.action === "revoke"
                            ? { background: "#FDF2F8", color: "#BE185D" }
                            : { background: "#EFF6FF", color: "#1D4ED8" }
                        }
                      >
                        {d.action === "disable" ? "停用止损" : d.action === "revoke" ? "撤销移除" : "下发升级"}
                      </span>
                      <div style={{ fontSize: 11, color: "#64748B", marginTop: 3 }}>
                        {d.delivery_mode === "offline_vpkg" ? "离线 .vpkg.enc" : d.delivery_mode === "online_pull" ? "静默心跳拉取" : "在线唤醒"}
                      </div>
                    </td>
                    <td style={{ padding: "10px 10px" }}>
                      <div className="va-dwb-progress">
                        <div style={{ width: `${(nOk / tot) * 100}%`, background: "#059669" }} />
                        <div style={{ width: `${(nPt / tot) * 100}%`, background: "#2563EB" }} />
                        <div style={{ width: `${(nPd / tot) * 100}%`, background: "#D97706" }} />
                        <div style={{ width: `${(nFl / tot) * 100}%`, background: "#DC2626" }} />
                      </div>
                      <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>
                        <strong style={{ color: "#047857" }}>{nOk}</strong>/{del.length} 落地
                        {nFl > 0 ? ` · ${nFl} 失败` : ""}
                        {nPd > 0 ? ` · ${nPd} 待拉取` : ""}
                      </div>
                    </td>
                    <td style={{ padding: "10px 10px", color: "#475569" }}>
                      <div>{d.note || "—"}</div>
                      <div style={{ fontSize: 11, color: "#94A3B8" }}>{d.created_by || "system"}</div>
                    </td>
                    <td style={{ padding: "10px 10px", color: "#64748B", whiteSpace: "nowrap" }}>{fmtTime(d.dispatched_at)}</td>
                    <td style={{ padding: "10px 14px", textAlign: "right", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                      <button type="button" className="btn btn-sm" style={{ background: "#EFF6FF", borderColor: "#BFDBFE", color: "#1D4ED8" }} onClick={() => setOpenCode(d.dispatch_code)}>
                        签收矩阵
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredRuns.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: 30, textAlign: "center", color: "#94A3B8" }}>暂无符合条件的下发批次</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delivery Matrix Slide-over Drawer */}
      {activeRun && (
        <div className="va-dwb-backdrop" onClick={() => setOpenCode(null)}>
          <div className="va-dwb-drawer" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: "14px 18px", background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
              <div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 15, fontWeight: 800, color: "#0F172A", display: "flex", alignItems: "center", gap: 8 }}>
                  <span>{activeRun.dispatch_code}</span>
                  {activeRun.asset_manifest?.is_canary && <span className="pill pill-purple" style={{ fontSize: 11 }}>灰度试点</span>}
                </div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 3 }}>{activeRun.note || "无备注"}</div>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => setOpenCode(null)}><X size={14} /></button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, background: "#F8FAFC", border: "1px solid #E6EAF2", borderRadius: 10, padding: 11, fontSize: 12 }}>
                <div>
                  <div style={{ color: "#64748B" }}>协议 / 体积</div>
                  <div style={{ fontWeight: 700, fontFamily: "ui-monospace, monospace" }}>{activeRun.payload_format || "fed_dispatch_v2"} · {fmtBytes(activeRun.package_size_bytes)}</div>
                </div>
                <div>
                  <div style={{ color: "#64748B" }}>最低软件版本</div>
                  <div style={{ fontWeight: 700, fontFamily: "ui-monospace, monospace" }}>v{activeRun.min_app_version || "1.0.0"}</div>
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <div style={{ color: "#64748B" }}>SHA-256 指纹</div>
                  <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, wordBreak: "break-all" }}>{activeRun.package_sha256 || "—"}</div>
                </div>
              </div>

              <div style={{ fontSize: 13, fontWeight: 800, color: "#0F172A" }}>逐院签收明细（{activeRun.deliveries.length} 家）</div>
              <div style={{ border: "1px solid #E6EAF2", borderRadius: 10, overflow: "hidden" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left" }}>
                      <th style={{ padding: "8px 10px" }}>成员医院</th>
                      <th style={{ padding: "8px 10px" }}>状态</th>
                      <th style={{ padding: "8px 10px" }}>统计 / 异常说明</th>
                      <th style={{ padding: "8px 10px", textAlign: "right" }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activeRun.deliveries.map((dl) => {
                      const sm = STATUS_META[dl.status] || { label: dl.status, bg: "#F1F5F9", color: "#475569" };
                      const n = nodeMap.get(dl.node_code);
                      return (
                        <tr key={dl.node_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                          <td style={{ padding: "8px 10px" }}>
                            <div style={{ fontWeight: 700 }}>{n?.node_name || dl.node_code}</div>
                            <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{dl.node_code}</div>
                          </td>
                          <td style={{ padding: "8px 10px" }}>
                            <span className="va-dwb-pill" style={{ background: sm.bg, color: sm.color }}>{sm.label}</span>
                          </td>
                          <td style={{ padding: "8px 10px", color: "#475569" }}>
                            <div>生效 {dl.activated_count} · 跳过 {dl.skipped_count}</div>
                            {dl.error_message && <div style={{ color: "#DC2626", fontSize: 11 }}>{dl.error_message}</div>}
                          </td>
                          <td style={{ padding: "8px 10px", textAlign: "right", whiteSpace: "nowrap" }}>
                            {(dl.status === "failed" || dl.status === "pending_pull") && (
                              <button type="button" className="btn btn-sm" onClick={() => void onRetryNode(activeRun.dispatch_code, dl.node_code)}>
                                <Send size={11} /> 重试唤醒
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div style={{ padding: "12px 16px", background: "#F8FAFC", borderTop: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="btn btn-sm" onClick={() => void onDownloadOffline(activeRun.dispatch_code)}>
                  <Download size={12} /> 下载离线加密包
                </button>
                {activeRun.action === "upsert" && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ color: "#BE185D", borderColor: "#FBCFE8", background: "#FDF2F8" }}
                    onClick={() => void onRevokeRun(activeRun.dispatch_code, undefined, "从批次签收矩阵撤回")}
                  >
                    <RotateCcw size={12} /> 撤回本批次
                  </button>
                )}
              </div>
              {(() => {
                const missing = nodes.filter((n) => !activeRun.target_node_codes.includes(n.node_code) && n.status === "active");
                if (activeRun.action !== "upsert" || missing.length === 0) return null;
                return (
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    onClick={() => void onExpandRun(activeRun.dispatch_code, missing.map((m) => m.node_code))}
                  >
                    一键扩量至其余 {missing.length} 家在线医院
                  </button>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
