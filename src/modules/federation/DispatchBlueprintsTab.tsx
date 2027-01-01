import React from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import {
  FedDispatchBlueprintItem,
  FedNodeItem,
  FedReleaseItem
} from "./federationTypes";
import { VendorTemplateBatchPanel } from "./VendorTemplateBatchPanel";

export const DispatchBlueprintsTab: React.FC<{
  blueprints: FedDispatchBlueprintItem[];
  releases: FedReleaseItem[];
  nodes: FedNodeItem[];
  onLoadBlueprint: (bp: FedDispatchBlueprintItem) => void;
  onDeleteBlueprint: (code: string) => Promise<void>;
  onOpenSaveModal: () => void;
  onRefreshNodes: () => Promise<void>;
  onDownloadReleaseOffline: (tag: string) => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}> = ({
  blueprints,
  releases,
  nodes,
  onLoadBlueprint,
  onDeleteBlueprint,
  onOpenSaveModal,
  onRefreshNodes,
  onDownloadReleaseOffline,
  notify
}) => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Dispatch Blueprints */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>
            可复用组合下发方案模板（Dispatch Blueprints）
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={onOpenSaveModal}>
            <Plus size={12} /> 将当前编排存为模板
          </button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))", gap: 12 }}>
          {blueprints.map((bp) => (
            <div key={bp.blueprint_code} className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>{bp.title}</div>
                <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                  {bp.builtin ? "内置推荐" : "自定义"}
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#64748B", lineHeight: 1.45, flex: 1 }}>
                {bp.description || "组合资产下发方案模板"}
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px dashed #E6EAF2", paddingTop: 8 }}>
                <span style={{ fontSize: 11.5, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                  {bp.asset_ids.length > 0 ? `${bp.asset_ids.length} 项固定资产` : "按域动态装配"}
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  {!bp.builtin && (
                    <button type="button" className="btn btn-sm" style={{ color: "#B91C1C" }} onClick={() => void onDeleteBlueprint(bp.blueprint_code)}>
                      <Trash2 size={12} />
                    </button>
                  )}
                  <button type="button" className="btn btn-sm btn-primary" onClick={() => onLoadBlueprint(bp)}>
                    载入编排器
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* HIS Vendor Templates (consolidated into Workbench) */}
      <VendorTemplateBatchPanel
        nodes={nodes}
        selectedNodeCodes={nodes.filter((n) => n.management_mode === "delegated" && n.status === "active").map((n) => n.node_code)}
        onClearSelection={() => undefined}
        onRefreshNodes={onRefreshNodes}
        notify={notify}
      />

      {/* Baseline Releases */}
      <div className="card" style={{ overflow: "hidden" }}>
        <div style={{ padding: "11px 16px", borderBottom: "1px solid #E6EAF2", background: "#F8FAFC" }}>
          <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>全量基线快照与离线交付记录（原 FedRelease）</div>
          <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>适用于年度大版本发版及物理隔离医院的离线签名包下载。</div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 14px" }}>基线版本</th>
                <th style={{ padding: "8px 10px" }}>通道 / 状态</th>
                <th style={{ padding: "8px 10px" }}>发布说明</th>
                <th style={{ padding: "8px 14px", textAlign: "right" }}>离线交付</th>
              </tr>
            </thead>
            <tbody>
              {releases.map((r) => (
                <tr key={r.release_tag} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "9px 14px", fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>{r.release_tag}</td>
                  <td style={{ padding: "9px 10px" }}>
                    <span className={`pill ${r.status === "published" ? "pill-green" : "pill-gray"}`}>{r.channel} · {r.status}</span>
                  </td>
                  <td style={{ padding: "9px 10px", color: "#475569" }}>{r.release_notes || "—"}</td>
                  <td style={{ padding: "9px 14px", textAlign: "right" }}>
                    <button type="button" className="btn btn-sm" onClick={() => void onDownloadReleaseOffline(r.release_tag)}>
                      <Download size={12} /> 下载离线包
                    </button>
                  </td>
                </tr>
              ))}
              {releases.length === 0 && (
                <tr>
                  <td colSpan={4} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无全量基线发版记录</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
