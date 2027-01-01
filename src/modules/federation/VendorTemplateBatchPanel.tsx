import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Layers, Plus, RefreshCw, Send, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  FedBatchOpAction,
  FedBatchOpResponse,
  FedNodeItem,
  FedVendorTemplateItem
} from "./federationTypes";

const ACTION_LABELS: Record<FedBatchOpAction, string> = {
  recheck_readiness: "批量复检激活",
  sync_now: "批量触发拉取",
  apply_vendor_template: "批量套用契约模板"
};

export const VendorTemplateBatchPanel: React.FC<{
  nodes: FedNodeItem[];
  selectedNodeCodes: string[];
  onClearSelection: () => void;
  onRefreshNodes: () => Promise<void>;
  notify: (msg: string, isErr?: boolean) => void;
}> = ({ nodes, selectedNodeCodes, onClearSelection, onRefreshNodes, notify }) => {
  const [templates, setTemplates] = useState<FedVendorTemplateItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [selectedTplCode, setSelectedTplCode] = useState("");
  const [targetDsCode, setTargetDsCode] = useState("");
  const [autoRecheck, setAutoRecheck] = useState(true);
  const [batchResult, setBatchResult] = useState<FedBatchOpResponse | null>(null);

  // Capture modal state
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureForm, setCaptureForm] = useState({
    source_node_code: "__HUB__",
    template_code: "",
    template_name: "",
    vendor_name: "",
    db_type: "postgresql",
    description: "",
    include_datasets: true,
    include_contracts: true
  });

  const delegatedActiveNodes = useMemo(
    () => nodes.filter((n) => n.management_mode === "delegated" && n.status === "active"),
    [nodes]
  );

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ items: FedVendorTemplateItem[] }>(
        "/api/v1/federation/admin/vendor-templates"
      );
      const items = res.items || [];
      setTemplates(items);
      setSelectedTplCode((cur) => (cur && items.some((t) => t.template_code === cur) ? cur : items[0]?.template_code || ""));
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载 HIS 厂商契约模板失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const handleRunBatch = async (action: FedBatchOpAction) => {
    if (selectedNodeCodes.length === 0) {
      notify("请先在上方成员医院台账中勾选至少 1 家在线代管医院", true);
      return;
    }
    if (action === "apply_vendor_template" && !selectedTplCode) {
      notify("请先选择要套用的 HIS 厂商契约模板", true);
      return;
    }
    setRunning(true);
    setBatchResult(null);
    try {
      const res = await apiFetch<FedBatchOpResponse>("/api/v1/federation/admin/batch-ops", {
        method: "POST",
        body: JSON.stringify({
          action,
          node_codes: selectedNodeCodes,
          ...(action === "apply_vendor_template"
            ? {
                template_code: selectedTplCode,
                target_ds_code: targetDsCode.trim() || null,
                auto_recheck: autoRecheck
              }
            : {})
        })
      });
      setBatchResult(res);
      notify(
        `${ACTION_LABELS[action]}完成：成功 ${res.succeeded} · 失败 ${res.failed} · 跳过 ${res.skipped}`,
        res.failed > 0 && res.succeeded === 0
      );
      await onRefreshNodes();
    } catch (e) {
      notify(e instanceof Error ? e.message : "批量操作执行失败", true);
    } finally {
      setRunning(false);
    }
  };

  const handleCapture = async () => {
    if (!captureForm.template_code.trim() || !captureForm.template_name.trim()) {
      notify("请填写模板编码与模板名称", true);
      return;
    }
    if (!captureForm.include_datasets && !captureForm.include_contracts) {
      notify("请至少勾选「自定义 SQL 数据集」或「标准化 HIS 契约」之一", true);
      return;
    }
    setRunning(true);
    try {
      const res = await apiFetch<FedVendorTemplateItem>(
        "/api/v1/federation/admin/vendor-templates/capture",
        {
          method: "POST",
          body: JSON.stringify({
            source_node_code: captureForm.source_node_code,
            template_code: captureForm.template_code.trim(),
            template_name: captureForm.template_name.trim(),
            vendor_name: captureForm.vendor_name.trim(),
            db_type: captureForm.db_type,
            description: captureForm.description.trim(),
            include_datasets: captureForm.include_datasets,
            include_contracts: captureForm.include_contracts
          })
        }
      );
      notify(
        `已提取模板 [${res.template_code}]（数据集 ${res.dataset_count ?? 0} 项 · 可选契约 ${res.contract_count} 项，已剥离数据源密钥）`
      );
      setCaptureOpen(false);
      setCaptureForm({
        source_node_code: "__HUB__",
        template_code: "",
        template_name: "",
        vendor_name: "",
        db_type: "postgresql",
        description: "",
        include_datasets: true,
        include_contracts: true
      });
      await loadTemplates();
    } catch (e) {
      notify(e instanceof Error ? e.message : "提取契约模板失败", true);
    } finally {
      setRunning(false);
    }
  };

  const handleDeleteTemplate = async (tpl: FedVendorTemplateItem) => {
    if (!window.confirm(`确认删除 HIS 厂商契约模板「${tpl.template_name} (${tpl.template_code})」？`)) return;
    try {
      await apiFetch(
        `/api/v1/federation/admin/vendor-templates/${encodeURIComponent(tpl.template_code)}`,
        { method: "DELETE" }
      );
      notify(`已删除模板 [${tpl.template_code}]`);
      await loadTemplates();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除模板失败", true);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Multi-select batch ops bar */}
      <div
        className="card"
        style={{
          padding: 14,
          background: selectedNodeCodes.length > 0 ? "#EEF2FF" : "#F8FAFC",
          borderColor: selectedNodeCodes.length > 0 ? "#C7D2FE" : "#E2E8F0",
          display: "flex",
          flexDirection: "column",
          gap: 10
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <Layers size={15} color="#4338CA" />
            <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>
              多选代管医院批量运维
            </span>
            <span
              className="pill"
              style={{
                background: selectedNodeCodes.length > 0 ? "#4338CA" : "#E2E8F0",
                color: selectedNodeCodes.length > 0 ? "#FFFFFF" : "#475569",
                fontSize: 11
              }}
            >
              已勾选 {selectedNodeCodes.length} 家
            </span>
            {selectedNodeCodes.length > 0 && (
              <button
                type="button"
                className="btn btn-sm"
                style={{ padding: "2px 8px", fontSize: 11 }}
                onClick={onClearSelection}
              >
                清空勾选
              </button>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              disabled={running || selectedNodeCodes.length === 0}
              onClick={() => void handleRunBatch("recheck_readiness")}
            >
              <CheckCircle2 size={12} /> 批量复检激活
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={running || selectedNodeCodes.length === 0}
              onClick={() => void handleRunBatch("sync_now")}
            >
              <Send size={12} /> 批量触发拉取
            </button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", borderTop: "1px dashed #CBD5E1", paddingTop: 10 }}>
          <span style={{ fontSize: 12, fontWeight: 600, color: "#334155" }}>批量套用 HIS 模板：</span>
          <select
            className="input"
            style={{ width: 240, height: 30, fontSize: 12, background: "#FFFFFF" }}
            value={selectedTplCode}
            onChange={(e) => setSelectedTplCode(e.target.value)}
          >
            <option value="">请选择契约模板...</option>
            {templates.map((t) => (
              <option key={t.template_code} value={t.template_code}>
                {t.template_name}（{t.vendor_name || t.db_type} · SQL {t.dataset_count ?? 0} / 契约 {t.contract_count}）
              </option>
            ))}
          </select>
          <input
            type="text"
            className="input"
            style={{ width: 170, height: 30, fontSize: 12, background: "#FFFFFF" }}
            placeholder="指定数据源编码（留空自动匹配）"
            value={targetDsCode}
            onChange={(e) => setTargetDsCode(e.target.value)}
          />
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "#475569", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={autoRecheck}
              onChange={(e) => setAutoRecheck(e.target.checked)}
            />
            套用后自动复检激活
          </label>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={running || selectedNodeCodes.length === 0 || !selectedTplCode}
            onClick={() => void handleRunBatch("apply_vendor_template")}
          >
            {running ? "执行中..." : "一键批量套用"}
          </button>
        </div>

        {batchResult && (
          <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 8, overflow: "hidden" }}>
            <div style={{ padding: "7px 12px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", fontSize: 12, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
              <span>
                最近批量结果：{ACTION_LABELS[batchResult.action]} · 成功 {batchResult.succeeded} / 失败 {batchResult.failed} / 跳过 {batchResult.skipped}
              </span>
              <button
                type="button"
                style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748B", fontSize: 12 }}
                onClick={() => setBatchResult(null)}
              >
                收起
              </button>
            </div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <tbody>
                {batchResult.results.map((r) => (
                  <tr key={r.node_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "6px 12px", fontWeight: 600 }}>
                      {r.node_name || r.node_code} ({r.node_code})
                    </td>
                    <td style={{ padding: "6px 10px", width: 80 }}>
                      <span
                        className="pill"
                        style={{
                          fontSize: 10.5,
                          background: r.ok ? "#ECFDF5" : r.skipped ? "#F1F5F9" : "#FEF2F2",
                          color: r.ok ? "#047857" : r.skipped ? "#64748B" : "#B91C1C"
                        }}
                      >
                        {r.ok ? "成功" : r.skipped ? "已跳过" : "失败"}
                      </span>
                    </td>
                    <td style={{ padding: "6px 12px", color: "#475569" }}>
                      {r.ok && batchResult.action === "apply_vendor_template" && (
                        <span>
                          绑定数据源 <code>{r.bound_ds_code || "ESB"}</code> · 数据集 {r.applied_datasets?.length ?? 0} 项 · 契约 {r.applied_contracts?.length ?? 0} 项
                          {typeof r.recheck_activated_count === "number" ? ` · 自动激活规则 ${r.recheck_activated_count} 条` : ""}
                        </span>
                      )}
                      {r.ok && batchResult.action === "recheck_readiness" && (
                        <span>激活规则 {r.activated_count ?? 0} 条 · 待就绪 {r.remaining_pending_count ?? 0} 条</span>
                      )}
                      {r.ok && batchResult.action === "sync_now" && (
                        <span>{r.synced ? "已拉取并应用更新" : `无需更新 (${r.detail || "up_to_date"})`}</span>
                      )}
                      {!r.ok && <span>{r.error || r.code || "执行失败"}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Vendor template library card */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div
          style={{
            padding: "12px 16px",
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8
          }}
        >
          <div>
            <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>
              HIS 厂商适配模板库（{templates.length}）
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
              支持直接复用自定义 SQL 数据集，也支持可选标准化 HIS 契约映射；自动剥离样板院数据源编码与密码。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => void loadTemplates()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => setCaptureOpen(true)}>
              <Plus size={12} /> 从样板医院提取模板
            </button>
          </div>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left", color: "#475569" }}>
                <th style={{ padding: "8px 14px" }}>模板编码 / 名称</th>
                <th style={{ padding: "8px 10px" }}>HIS 厂商 / 库类型</th>
                <th style={{ padding: "8px 10px" }}>包含数据集 / 可选契约</th>
                <th style={{ padding: "8px 10px" }}>来源样板</th>
                <th style={{ padding: "8px 14px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {templates.map((t) => (
                <tr key={t.template_code} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "9px 14px" }}>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{t.template_name}</div>
                    <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>{t.template_code}</div>
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <span>{t.vendor_name || "通用厂商"}</span>
                    <span className="pill pill-gray" style={{ marginLeft: 6, fontSize: 10.5 }}>{t.db_type}</span>
                  </td>
                  <td style={{ padding: "9px 10px" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {(t.dataset_codes || []).map((dc) => (
                        <span
                          key={`ds-${dc}`}
                          style={{
                            fontSize: 11,
                            padding: "1px 6px",
                            borderRadius: 6,
                            background: "#EFF6FF",
                            color: "#1D4ED8",
                            fontFamily: "ui-monospace, monospace"
                          }}
                        >
                          SQL:{dc}
                        </span>
                      ))}
                      {t.contract_codes.map((cc) => (
                        <span
                          key={`ct-${cc}`}
                          style={{
                            fontSize: 11,
                            padding: "1px 6px",
                            borderRadius: 6,
                            background: "#F1F5F9",
                            color: "#334155",
                            fontFamily: "ui-monospace, monospace"
                          }}
                        >
                          契约:{cc}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td style={{ padding: "9px 10px", fontSize: 12, color: "#475569" }}>
                    {t.source_node_code === "__HUB__" ? "牵头总院" : t.source_node_code || "手工录入"}
                  </td>
                  <td style={{ padding: "9px 14px", textAlign: "right" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ color: "#B91C1C" }}
                      onClick={() => void handleDeleteTemplate(t)}
                    >
                      <Trash2 size={12} /> 删除
                    </button>
                  </td>
                </tr>
              ))}
              {templates.length === 0 && (
                <tr>
                  <td colSpan={5} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>
                    暂无 HIS 厂商契约模板，点击右上角「从样板医院提取模板」快速沉淀复用。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {captureOpen && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,.38)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 95 }}>
          <div className="card" style={{ width: 480, maxWidth: "94vw", padding: 20, display: "flex", flexDirection: "column", gap: 11 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 15.5, fontWeight: 800 }}>从样板医院提取 HIS 契约模板</div>
              <button type="button" style={{ border: 0, background: "transparent", cursor: "pointer" }} onClick={() => setCaptureOpen(false)}>
                <X size={16} />
              </button>
            </div>
            <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              样板医院来源
              <select
                className="input"
                value={captureForm.source_node_code}
                onChange={(e) => setCaptureForm({ ...captureForm, source_node_code: e.target.value })}
              >
                <option value="__HUB__">牵头总院本地契约配置 (__HUB__)</option>
                {delegatedActiveNodes.map((n) => (
                  <option key={n.node_code} value={n.node_code}>
                    代管医院：{n.node_name} ({n.node_code})
                  </option>
                ))}
              </select>
            </label>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                模板编码
                <input
                  className="input"
                  placeholder="如 WINNING_60_PG"
                  value={captureForm.template_code}
                  onChange={(e) => setCaptureForm({ ...captureForm, template_code: e.target.value })}
                />
              </label>
              <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
                数据库类型
                <select
                  className="input"
                  value={captureForm.db_type}
                  onChange={(e) => setCaptureForm({ ...captureForm, db_type: e.target.value })}
                >
                  <option value="postgresql">PostgreSQL</option>
                  <option value="oracle">Oracle</option>
                  <option value="sqlserver">SQL Server</option>
                  <option value="mysql">MySQL</option>
                  <option value="dameng">达梦 DM</option>
                </select>
              </label>
            </div>
            <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              模板名称
              <input
                className="input"
                placeholder="如 卫宁 6.0 基层卫生院标准契约"
                value={captureForm.template_name}
                onChange={(e) => setCaptureForm({ ...captureForm, template_name: e.target.value })}
              />
            </label>
            <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              HIS 厂商名称（可选）
              <input
                className="input"
                placeholder="如 卫宁健康 / 东软 / 创业慧康"
                value={captureForm.vendor_name}
                onChange={(e) => setCaptureForm({ ...captureForm, vendor_name: e.target.value })}
              />
            </label>
            <label style={{ fontSize: 12, display: "flex", flexDirection: "column", gap: 4 }}>
              说明备注（可选）
              <input
                className="input"
                placeholder="适用版本与表结构说明..."
                value={captureForm.description}
                onChange={(e) => setCaptureForm({ ...captureForm, description: e.target.value })}
              />
            </label>
            <div style={{ display: "flex", gap: 16, fontSize: 12.5, color: "#334155", paddingTop: 2 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={captureForm.include_datasets}
                  onChange={(e) => setCaptureForm({ ...captureForm, include_datasets: e.target.checked })}
                />
                提取自定义 SQL 数据集
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={captureForm.include_contracts}
                  onChange={(e) => setCaptureForm({ ...captureForm, include_contracts: e.target.checked })}
                />
                提取标准化 HIS 契约（可选）
              </label>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
              <button type="button" className="btn btn-sm" onClick={() => setCaptureOpen(false)}>取消</button>
              <button type="button" className="btn btn-sm btn-primary" disabled={running} onClick={() => void handleCapture()}>
                {running ? "提取中..." : "立即提取并保存模板"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
