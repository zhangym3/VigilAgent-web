import React, { useMemo, useState } from "react";
import { RefreshCw, RotateCcw, Search } from "lucide-react";
import { DOMAIN_META } from "./DispatchComposerTab";
import { FedAssetDomain, FedFleetAssetItem, FedNodeItem } from "./federationTypes";

const STATE_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  synced: { label: "已对齐", bg: "#ECFDF5", color: "#047857" },
  drift: { label: "版本漂移", bg: "#FFFBEB", color: "#B45309" },
  pending_pull: { label: "待拉取", bg: "#FEF3C7", color: "#B45309" },
  pending_bind: { label: "待绑定就绪", bg: "#EFF6FF", color: "#1D4ED8" },
  disabled: { label: "已停用", bg: "#F1F5F9", color: "#64748B" },
  tamper: { label: "红线异常", bg: "#FEF2F2", color: "#B91C1C" }
};

export const DispatchFleetTab: React.FC<{
  items: FedFleetAssetItem[];
  nodes: FedNodeItem[];
  loading: boolean;
  onRefresh: () => Promise<void>;
  onSyncSelected: (entries: Array<{ node_code: string; asset_id: string }>) => Promise<void>;
  onRevokeOne: (dispatchCode: string, nodeCode: string, assetId: string) => Promise<void>;
}> = ({ items, nodes, loading, onRefresh, onSyncSelected, onRevokeOne }) => {
  const [nodeFilter, setNodeFilter] = useState("all");
  const [domainFilter, setDomainFilter] = useState("all");
  const [stateFilter, setStateFilter] = useState("all");
  const [kw, setKw] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const rowKey = (x: FedFleetAssetItem) => `${x.node_code}::${x.asset_id}`;

  const filtered = useMemo(() => {
    const q = kw.trim().toLowerCase();
    return items.filter((it) => {
      if (nodeFilter !== "all" && it.node_code !== nodeFilter) return false;
      if (domainFilter !== "all" && it.domain !== domainFilter) return false;
      if (stateFilter !== "all" && it.sync_state !== stateFilter) return false;
      if (q && !`${it.code} ${it.name} ${it.node_name}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [items, nodeFilter, domainFilter, stateFilter, kw]);

  const toggleAll = (checked: boolean) => {
    setSelected(checked ? new Set(filtered.map(rowKey)) : new Set());
  };

  const toggleOne = (k: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const handleBatchSync = async () => {
    const chosen = items
      .filter((it) => selected.has(rowKey(it)))
      .map((it) => ({ node_code: it.node_code, asset_id: it.asset_id }));
    if (chosen.length === 0) return;
    await onSyncSelected(chosen);
    setSelected(new Set());
  };

  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <div style={{ padding: "10px 14px", background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
          <select className="input" style={{ height: 29, fontSize: 12 }} value={nodeFilter} onChange={(e) => setNodeFilter(e.target.value)}>
            <option value="all">全部成员医院</option>
            {nodes.map((n) => (
              <option key={n.node_code} value={n.node_code}>{n.node_name}</option>
            ))}
          </select>
          <select className="input" style={{ height: 29, fontSize: 12 }} value={domainFilter} onChange={(e) => setDomainFilter(e.target.value)}>
            <option value="all">全部资产域</option>
            <option value="rules">规则治理</option>
            <option value="data">数据与HIS</option>
            <option value="knowledge">知识与目录</option>
            <option value="policy">控费与政策</option>
            <option value="governance">治理与基线</option>
          </select>
          <select className="input" style={{ height: 29, fontSize: 12 }} value={stateFilter} onChange={(e) => setStateFilter(e.target.value)}>
            <option value="all">全部状态</option>
            <option value="drift">仅看版本漂移</option>
            <option value="pending_bind">待绑定就绪</option>
            <option value="pending_pull">待拉取</option>
            <option value="tamper">红线异常</option>
            <option value="synced">已对齐</option>
          </select>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 29, padding: "0 8px", border: "1px solid #CBD5E1", borderRadius: 7, background: "#FFFFFF" }}>
            <Search size={12} color="#64748B" />
            <input type="text" value={kw} onChange={(e) => setKw(e.target.value)} placeholder="搜索资产..." style={{ border: 0, outline: "none", fontSize: 12, width: 140 }} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-sm" onClick={() => void onRefresh()} disabled={loading}>
            <RefreshCw size={12} /> 刷新
          </button>
          <button type="button" className="btn btn-sm btn-primary" disabled={selected.size === 0} onClick={() => void handleBatchSync()}>
            一键追平选中 ({selected.size})
          </button>
        </div>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5, minWidth: 820 }}>
          <thead>
            <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left", color: "#475569" }}>
              <th style={{ padding: "9px 12px", width: 36 }}>
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && filtered.every((x) => selected.has(rowKey(x)))}
                  onChange={(e) => toggleAll(e.target.checked)}
                />
              </th>
              <th style={{ padding: "9px 10px" }}>成员医院</th>
              <th style={{ padding: "9px 10px" }}>资产域</th>
              <th style={{ padding: "9px 10px" }}>资产编码与名称</th>
              <th style={{ padding: "9px 10px" }}>分院当前</th>
              <th style={{ padding: "9px 10px" }}>总院基线</th>
              <th style={{ padding: "9px 10px" }}>状态</th>
              <th style={{ padding: "9px 14px", textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((it) => {
              const rk = rowKey(it);
              const dm = DOMAIN_META[it.domain as FedAssetDomain] || DOMAIN_META.rules;
              const sb = STATE_BADGE[it.sync_state] || { label: it.sync_state, bg: "#F1F5F9", color: "#475569" };
              return (
                <tr key={rk} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "9px 12px" }}>
                    <input type="checkbox" checked={selected.has(rk)} onChange={() => toggleOne(rk)} />
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{it.node_name}</div>
                    <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{it.node_code}</div>
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <span className={`va-dwb-pill ${dm.cls}`}>{dm.label}</span>
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <div style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{it.code}</div>
                    <div style={{ fontSize: 11.5, color: "#475569" }}>{it.name}</div>
                  </td>
                  <td style={{ padding: "9px 10px", fontFamily: "ui-monospace, monospace", fontWeight: 700, color: it.sync_state === "drift" ? "#B45309" : "#0F172A" }}>
                    v{it.spoke_version}
                  </td>
                  <td style={{ padding: "9px 10px", fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#1D4ED8" }}>
                    v{it.hub_version}
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <span className="va-dwb-pill" style={{ background: sb.bg, color: sb.color }}>{sb.label}</span>
                    {it.state_note && <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{it.state_note}</div>}
                  </td>
                  <td style={{ padding: "9px 14px", textAlign: "right", whiteSpace: "nowrap" }}>
                    {it.sync_state !== "synced" ? (
                      <button type="button" className="btn btn-sm btn-primary" onClick={() => void onSyncSelected([{ node_code: it.node_code, asset_id: it.asset_id }])}>
                        一键追平
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ color: "#BE185D", borderColor: "#FBCFE8", background: "#FDF2F8" }}
                        onClick={() => void onRevokeOne(it.dispatch_code, it.node_code, it.asset_id)}
                      >
                        <RotateCcw size={11} /> 撤回
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: 30, textAlign: "center", color: "#94A3B8" }}>暂无已下发的跨院资产记录</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
