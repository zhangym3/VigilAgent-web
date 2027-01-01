import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Ban, CheckCircle2, RefreshCw, RotateCcw, Search, Send, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  FedActiveDispatchedRuleItem,
  FedDatasetScope,
  FedDatasetSqlMode,
  FedNodeItem,
  FedRuleDispatchCompanionOptions,
  FedRuleDispatchItem,
  FedRuleDispatchPreviewResponse,
  NODE_STATUS_META
} from "./federationTypes";

interface VerifiedRuleRow {
  id: number;
  rule_code: string;
  rule_name: string;
  rule_version?: string;
  severity: string;
  rule_track: string;
  rule_kind: string;
  status: string;
  binding_count?: number;
}

const DELIVERY_STATUS_META: Record<string, { label: string; bg: string; color: string }> = {
  pending_pull: { label: "待分院拉取", bg: "#FEF3C7", color: "#B45309" },
  installed: { label: "已落地生效", bg: "#ECFDF5", color: "#047857" },
  partial_ready: { label: "部分就绪", bg: "#EFF6FF", color: "#1D4ED8" },
  failed: { label: "落地失败", bg: "#FEF2F2", color: "#B91C1C" },
  revoked: { label: "拉取前已撤销", bg: "#F1F5F9", color: "#64748B" }
};

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("zh-CN", { hour12: false });
}

export const RuleDispatchPanel: React.FC<{
  nodes: FedNodeItem[];
  notify: (msg: string, isErr?: boolean) => void;
}> = ({ nodes, notify }) => {
  const [rules, setRules] = useState<VerifiedRuleRow[]>([]);
  const [dispatches, setDispatches] = useState<FedRuleDispatchItem[]>([]);
  const [activeRules, setActiveRules] = useState<FedActiveDispatchedRuleItem[]>([]);
  const [lowerTab, setLowerTab] = useState<"active" | "logs">("active");
  const [activeNodeFilter, setActiveNodeFilter] = useState<string>("all");
  const [activeKeyword, setActiveKeyword] = useState<string>("");
  const [selectedActiveKeys, setSelectedActiveKeys] = useState<Set<string>>(new Set());
  const [batchRevoking, setBatchRevoking] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dispatching, setDispatching] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [selectedRuleCodes, setSelectedRuleCodes] = useState<Set<string>>(new Set());
  const [selectedNodeCodes, setSelectedNodeCodes] = useState<Set<string>>(new Set());
  const [action, setAction] = useState<"upsert" | "disable" | "revoke">("upsert");
  const [note, setNote] = useState("");
  const [wakeNodes, setWakeNodes] = useState(true);
  const [blockRawSql, setBlockRawSql] = useState(false);
  const [rawSqlBlockMsg, setRawSqlBlockMsg] = useState("");
  const [dispatchWarnings, setDispatchWarnings] = useState<string[]>([]);

  // Per-batch revoke modal state
  const [revokeTarget, setRevokeTarget] = useState<FedRuleDispatchItem | null>(null);
  const [revokeNodeSel, setRevokeNodeSel] = useState<Set<string>>(new Set());
  const [revokeRuleSel, setRevokeRuleSel] = useState<Set<string>>(new Set());
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeWake, setRevokeWake] = useState(true);
  const [revoking, setRevoking] = useState(false);

  // Companion payload options & live dependency preview
  const [preview, setPreview] = useState<FedRuleDispatchPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [includeDatasets, setIncludeDatasets] = useState(true);
  const [datasetScope, setDatasetScope] = useState<FedDatasetScope>("referenced");
  const [extraDatasetCodes, setExtraDatasetCodes] = useState<Set<string>>(new Set());
  const [dsSearchKw, setDsSearchKw] = useState("");
  const [datasetSqlMode, setDatasetSqlMode] = useState<FedDatasetSqlMode>("skeleton");
  const [includeFeatures, setIncludeFeatures] = useState(true);
  const [includeItemGroups, setIncludeItemGroups] = useState(true);
  const [includeContractsAndMacros, setIncludeContractsAndMacros] = useState(false);
  const [includeContractMaps, setIncludeContractMaps] = useState(false);
  const [includeEmrPipelines, setIncludeEmrPipelines] = useState(false);
  const [includeChronicAndExclude, setIncludeChronicAndExclude] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [rRes, dRes, aRes] = await Promise.all([
        apiFetch<{ items: VerifiedRuleRow[] }>("/api/v1/rules?status=verified&limit=200"),
        apiFetch<{ items: FedRuleDispatchItem[] }>("/api/v1/federation/admin/dispatches?limit=50"),
        apiFetch<{ items: FedActiveDispatchedRuleItem[] }>("/api/v1/federation/admin/dispatches/active-rules")
      ]);
      setRules(rRes.items || []);
      setDispatches(dRes.items || []);
      setActiveRules(aRes.items || []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载规则与下发日志失败", true);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Debounced dependency preview for selected rules
  useEffect(() => {
    if (action !== "upsert" || selectedRuleCodes.size === 0) {
      setPreview(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      void apiFetch<FedRuleDispatchPreviewResponse>("/api/v1/federation/admin/dispatches/preview", {
        method: "POST",
        body: JSON.stringify({ rule_codes: Array.from(selectedRuleCodes) })
      })
        .then((res) => setPreview(res))
        .catch(() => setPreview(null))
        .finally(() => setPreviewLoading(false));
    }, 220);
    return () => window.clearTimeout(timer);
  }, [action, selectedRuleCodes]);

  const hasDelegatedTarget = useMemo(
    () => nodes.some((n) => selectedNodeCodes.has(n.node_code) && n.management_mode === "delegated"),
    [nodes, selectedNodeCodes]
  );

  const filteredAvailableDatasets = useMemo(() => {
    const list = preview?.available_datasets || [];
    const kw = dsSearchKw.trim().toLowerCase();
    if (!kw) return list;
    return list.filter(
      (d) =>
        d.dataset_code.toLowerCase().includes(kw) ||
        d.dataset_name.toLowerCase().includes(kw)
    );
  }, [preview, dsSearchKw]);

  const toggleExtraDataset = (code: string) => {
    setExtraDatasetCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const filteredRules = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return rules;
    return rules.filter(
      (r) =>
        r.rule_code.toLowerCase().includes(kw) ||
        r.rule_name.toLowerCase().includes(kw) ||
        (r.rule_version || "").toLowerCase().includes(kw)
    );
  }, [rules, keyword]);

  const toggleRule = (code: string) => {
    setSelectedRuleCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const toggleNode = (code: string) => {
    setSelectedNodeCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  };

  const selectAllFilteredRules = () => {
    setSelectedRuleCodes((prev) => {
      const next = new Set(prev);
      const allPicked = filteredRules.length > 0 && filteredRules.every((r) => next.has(r.rule_code));
      if (allPicked) {
        filteredRules.forEach((r) => next.delete(r.rule_code));
      } else {
        filteredRules.forEach((r) => next.add(r.rule_code));
      }
      return next;
    });
  };

  const selectAllActiveNodes = () => {
    const activeNodes = nodes.filter((n) => n.status === "active");
    setSelectedNodeCodes((prev) => {
      const allPicked = activeNodes.length > 0 && activeNodes.every((n) => prev.has(n.node_code));
      if (allPicked) return new Set();
      return new Set(activeNodes.map((n) => n.node_code));
    });
  };

  const handleDispatch = async () => {
    setRawSqlBlockMsg("");
    setDispatchWarnings([]);
    const ruleCodes = Array.from(selectedRuleCodes);
    const nodeCodes = Array.from(selectedNodeCodes);
    if (ruleCodes.length === 0) {
      notify("请至少勾选 1 条已发布规则", true);
      return;
    }
    if (nodeCodes.length === 0) {
      notify("请至少勾选 1 家目标成员医院", true);
      return;
    }
    setDispatching(true);
    try {
      const companionOptions: FedRuleDispatchCompanionOptions | undefined =
        action === "upsert"
          ? {
              include_bindings: true,
              include_features: includeFeatures,
              include_item_groups: includeItemGroups,
              include_datasets: includeDatasets,
              dataset_scope: datasetScope,
              extra_dataset_codes:
                datasetScope === "referenced_plus_extra" ? Array.from(extraDatasetCodes) : [],
              dataset_sql_mode: datasetSqlMode,
              include_contracts_and_macros: includeContractsAndMacros,
              include_contract_maps: includeContractMaps,
              include_emr_pipelines: includeEmrPipelines,
              include_rule_policies: true,
              include_chronic_and_exclude: includeChronicAndExclude
            }
          : undefined;
      const res = await apiFetch<FedRuleDispatchItem>("/api/v1/federation/admin/dispatches", {
        method: "POST",
        body: JSON.stringify({
          rule_codes: ruleCodes,
          target_node_codes: nodeCodes,
          action,
          note: note.trim(),
          wake_nodes: wakeNodes,
          block_raw_sql: blockRawSql,
          companion_options: companionOptions
        })
      });
      if (Array.isArray(res.warnings) && res.warnings.length > 0) {
        setDispatchWarnings(res.warnings);
      }
      notify(
        action === "disable"
          ? `已创建单条停用止损批次 ${res.dispatch_code}（${ruleCodes.length} 条 → ${nodeCodes.length} 家医院）`
          : action === "revoke"
          ? `已创建规则撤销移除批次 ${res.dispatch_code}（${ruleCodes.length} 条 → ${nodeCodes.length} 家医院）`
          : `已下发规则批次 ${res.dispatch_code}（${ruleCodes.length} 条 → ${nodeCodes.length} 家医院）`
      );
      setSelectedRuleCodes(new Set());
      setNote("");
      await loadData();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "规则下发失败";
      if (msg.includes("裸 SQL") || msg.includes("FED_DISPATCH_RAW_SQL_BLOCKED")) {
        setRawSqlBlockMsg(msg);
      }
      notify(msg, true);
    } finally {
      setDispatching(false);
    }
  };

  const filteredActiveRules = useMemo(() => {
    const kw = activeKeyword.trim().toLowerCase();
    return activeRules.filter((item) => {
      if (activeNodeFilter !== "all" && item.node_code !== activeNodeFilter) return false;
      if (!kw) return true;
      return (
        item.rule_code.toLowerCase().includes(kw) ||
        item.rule_name.toLowerCase().includes(kw) ||
        item.dispatch_code.toLowerCase().includes(kw) ||
        item.node_name.toLowerCase().includes(kw) ||
        item.node_code.toLowerCase().includes(kw)
      );
    });
  }, [activeRules, activeNodeFilter, activeKeyword]);

  const activeRowKey = (item: FedActiveDispatchedRuleItem) =>
    `${item.dispatch_code}::${item.node_code}::${item.rule_code}`;

  const toggleActiveRow = (item: FedActiveDispatchedRuleItem) => {
    const k = activeRowKey(item);
    setSelectedActiveKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const toggleAllFilteredActiveRows = () => {
    setSelectedActiveKeys((prev) => {
      const revocable = filteredActiveRules.filter((r) => r.effective_state !== "revoking_pending");
      const allPicked = revocable.length > 0 && revocable.every((r) => prev.has(activeRowKey(r)));
      const next = new Set(prev);
      if (allPicked) {
        revocable.forEach((r) => next.delete(activeRowKey(r)));
      } else {
        revocable.forEach((r) => next.add(activeRowKey(r)));
      }
      return next;
    });
  };

  const openSingleRuleRevokeModal = (item: FedActiveDispatchedRuleItem) => {
    const matchedBatch = dispatches.find((d) => d.dispatch_code === item.dispatch_code);
    const target: FedRuleDispatchItem = matchedBatch || {
      id: 0,
      dispatch_code: item.dispatch_code,
      action: "upsert",
      rule_items: [
        {
          rule_code: item.rule_code,
          rule_name: item.rule_name,
          rule_version: item.rule_version,
          action: "upsert"
        }
      ],
      target_node_codes: [item.node_code],
      note: "",
      package_size_bytes: 0,
      deliveries: []
    };
    setRevokeTarget(target);
    setRevokeNodeSel(new Set([item.node_code]));
    setRevokeRuleSel(new Set([item.rule_code]));
    setRevokeReason("");
    setRevokeWake(true);
  };

  const handleBatchRevokeSelectedActive = async () => {
    const chosen = activeRules.filter(
      (r) => selectedActiveKeys.has(activeRowKey(r)) && r.effective_state !== "revoking_pending"
    );
    if (chosen.length === 0) {
      notify("请先勾选需要撤销的已下发规则", true);
      return;
    }
    if (
      !window.confirm(
        `确认撤销选中的 ${chosen.length} 条已下发规则记录？\n未拉取分院将直接取消，已落地分院将收到签名撤销指令并移除规则定义及绑定（保留历史审单记录）。`
      )
    ) {
      return;
    }
    const grouped = new Map<string, { dispatch_code: string; node_code: string; rule_codes: string[] }>();
    for (const item of chosen) {
      const gk = `${item.dispatch_code}::${item.node_code}`;
      const cur = grouped.get(gk) || {
        dispatch_code: item.dispatch_code,
        node_code: item.node_code,
        rule_codes: []
      };
      if (!cur.rule_codes.includes(item.rule_code)) {
        cur.rule_codes.push(item.rule_code);
      }
      grouped.set(gk, cur);
    }
    setBatchRevoking(true);
    let okGroups = 0;
    let failGroups = 0;
    let revokedTotal = 0;
    try {
      for (const grp of grouped.values()) {
        try {
          await apiFetch(
            `/api/v1/federation/admin/dispatches/${encodeURIComponent(grp.dispatch_code)}/revoke`,
            {
              method: "POST",
              body: JSON.stringify({
                target_node_codes: [grp.node_code],
                rule_codes: grp.rule_codes,
                reason: "从已下发规则清单批量撤销",
                wake_nodes: true
              })
            }
          );
          okGroups += 1;
          revokedTotal += grp.rule_codes.length;
        } catch {
          failGroups += 1;
        }
      }
      if (failGroups > 0) {
        notify(`批量撤销完成：成功 ${okGroups} 组（${revokedTotal} 条），失败 ${failGroups} 组`, true);
      } else {
        notify(`批量撤销成功：共撤销 ${revokedTotal} 条规则（${okGroups} 组）`);
      }
      setSelectedActiveKeys(new Set());
      await loadData();
    } finally {
      setBatchRevoking(false);
    }
  };

  const openRevokeModal = (d: FedRuleDispatchItem) => {
    const revokedSet = new Set(d.revoked_nodes || []);
    const activeTargets = d.target_node_codes.filter((nc) => !revokedSet.has(nc));
    const pickedNodes = activeTargets.length > 0 ? activeTargets : d.target_node_codes;
    const revByNode = d.revoked_rule_codes_by_node || {};
    const remainingRules = d.rule_items
      .map((ri) => ri.rule_code)
      .filter((rc) => pickedNodes.some((nc) => !(revByNode[nc] || []).includes(rc)));
    setRevokeTarget(d);
    setRevokeNodeSel(new Set(pickedNodes));
    setRevokeRuleSel(
      new Set(remainingRules.length > 0 ? remainingRules : d.rule_items.map((ri) => ri.rule_code))
    );
    setRevokeReason("");
    setRevokeWake(true);
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    if (revokeNodeSel.size === 0) {
      notify("请至少选择 1 家需要撤销的成员医院", true);
      return;
    }
    if (revokeRuleSel.size === 0) {
      notify("请至少选择 1 条需要撤销的规则", true);
      return;
    }
    setRevoking(true);
    try {
      const res = await apiFetch<{
        cancelled_pending_nodes: string[];
        remote_revoke_nodes: string[];
        revoke_dispatch?: { dispatch_code: string } | null;
      }>(`/api/v1/federation/admin/dispatches/${encodeURIComponent(revokeTarget.dispatch_code)}/revoke`, {
        method: "POST",
        body: JSON.stringify({
          target_node_codes: Array.from(revokeNodeSel),
          rule_codes: Array.from(revokeRuleSel),
          reason: revokeReason.trim(),
          wake_nodes: revokeWake
        })
      });
      const parts: string[] = [];
      if (res.cancelled_pending_nodes?.length > 0) {
        parts.push(`拉取前直接取消 ${res.cancelled_pending_nodes.length} 家`);
      }
      if (res.revoke_dispatch?.dispatch_code) {
        parts.push(`已发送撤销批次 ${res.revoke_dispatch.dispatch_code}`);
      }
      notify(`撤销成功：${parts.join(" · ") || revokeTarget.dispatch_code}`);
      setRevokeTarget(null);
      setSelectedActiveKeys(new Set());
      await loadData();
    } catch (e) {
      notify(e instanceof Error ? e.message : "撤销规则下发失败", true);
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Dispatch composer */}
      <div className="card" style={{ padding: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
              规则下发、停用止损与撤销管理
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              勾选指定版本的已发布规则，自动打包依赖闭包（绑定/指标/词条/专项分组/契约骨架/ESB字段），不触碰分院其他自有规则。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={
                action === "upsert"
                  ? { background: "#EFF6FF", borderColor: "#93C5FD", color: "#1D4ED8", fontWeight: 700 }
                  : undefined
              }
              onClick={() => setAction("upsert")}
            >
              <Send size={12} /> 规则下发 / 升级
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={
                action === "disable"
                  ? { background: "#FEF2F2", borderColor: "#FCA5A5", color: "#B91C1C", fontWeight: 700 }
                  : undefined
              }
              onClick={() => setAction("disable")}
            >
              <Ban size={12} /> 单条停用止损
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={
                action === "revoke"
                  ? { background: "#FDF2F8", borderColor: "#F9A8D4", color: "#BE185D", fontWeight: 700 }
                  : undefined
              }
              onClick={() => setAction("revoke")}
            >
              <RotateCcw size={12} /> 撤销移除规则
            </button>
            <button type="button" className="btn btn-sm" onClick={() => void loadData()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
          </div>
        </div>

        {action === "revoke" && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 8,
              background: "#FDF2F8",
              border: "1px solid #FBCFE8",
              color: "#9D174D",
              fontSize: 12.5,
              marginBottom: 12
            }}
          >
            <RotateCcw size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>规则撤销移除说明：</strong>
              将向所选分院发送经签名校验的撤销包，移除对应规则定义、绑定与院级覆写（保留历史审单记录）。也可在下方「已下发规则清单」中按单条或批量直接撤销。
            </div>
          </div>
        )}

        {rawSqlBlockMsg && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 8,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#991B1B",
              fontSize: 12.5,
              marginBottom: 12
            }}
          >
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div>
              <strong>严格模式已拦截私有 SQL 规则下发：</strong>
              {rawSqlBlockMsg}
            </div>
          </div>
        )}

        {dispatchWarnings.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 8,
              padding: "10px 12px",
              borderRadius: 8,
              background: "#FFFBEB",
              border: "1px solid #FCD34D",
              color: "#92400E",
              fontSize: 12,
              marginBottom: 12
            }}
          >
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <strong>已按骨架模式安全下发（标准化 HIS 契约非必选）：</strong>
              {dispatchWarnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1.45fr 1fr", gap: 14 }}>
          {/* Left: Verified rule picker */}
          <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
            <div
              style={{
                padding: "8px 10px",
                background: "#F8FAFC",
                borderBottom: "1px solid #E2E8F0",
                display: "flex",
                alignItems: "center",
                gap: 8
              }}
            >
              <Search size={13} color="#64748B" />
              <input
                type="text"
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="筛选规则编码 / 名称 / 版本号..."
                style={{
                  border: "none",
                  outline: "none",
                  background: "transparent",
                  fontSize: 12.5,
                  flex: 1
                }}
              />
              <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11.5 }} onClick={selectAllFilteredRules}>
                全选 / 取消
              </button>
              <span className="pill pill-blue">已选 {selectedRuleCodes.size} 条</span>
            </div>
            <div style={{ maxHeight: 280, overflowY: "auto" }}>
              {filteredRules.map((r) => {
                const checked = selectedRuleCodes.has(r.rule_code);
                return (
                  <label
                    key={r.rule_code}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 10,
                      padding: "8px 12px",
                      borderBottom: "1px solid #F1F5F9",
                      cursor: "pointer",
                      background: checked ? "#EFF6FF" : "#FFFFFF",
                      fontSize: 12.5
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRule(r.rule_code)}
                    />
                    <span
                      style={{
                        fontFamily: "ui-monospace, monospace",
                        fontWeight: 700,
                        color: "#334155",
                        minWidth: 110
                      }}
                    >
                      {r.rule_code}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "1px 6px",
                        borderRadius: 6,
                        background: "#EEF2FF",
                        color: "#4338CA",
                        fontFamily: "ui-monospace, monospace"
                      }}
                    >
                      v{r.rule_version || "1.0"}
                    </span>
                    <span style={{ flex: 1, color: "#0F172A", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {r.rule_name}
                    </span>
                    <span style={{ fontSize: 11, color: "#64748B" }}>绑定 {r.binding_count ?? 0}</span>
                  </label>
                );
              })}
              {filteredRules.length === 0 && (
                <div style={{ padding: 28, textAlign: "center", color: "#94A3B8", fontSize: 12.5 }}>
                  暂无已发布规则
                </div>
              )}
            </div>
          </div>

          {/* Right: Target hospitals + options */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden", flex: 1 }}>
              <div
                style={{
                  padding: "8px 10px",
                  background: "#F8FAFC",
                  borderBottom: "1px solid #E2E8F0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center"
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>目标成员医院</span>
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11.5 }} onClick={selectAllActiveNodes}>
                    全选在线
                  </button>
                  <span className="pill pill-green">已选 {selectedNodeCodes.size} 家</span>
                </div>
              </div>
              <div style={{ maxHeight: 165, overflowY: "auto" }}>
                {nodes.map((n) => {
                  const checked = selectedNodeCodes.has(n.node_code);
                  const modeLabel = n.management_mode === "delegated" ? "代管" : "自管";
                  const stMeta = NODE_STATUS_META[n.status] || { label: n.status, bg: "#F1F5F9", color: "#475569" };
                  return (
                    <label
                      key={n.node_code}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "7px 10px",
                        borderBottom: "1px solid #F1F5F9",
                        cursor: "pointer",
                        background: checked ? "#F0FDF4" : "#FFFFFF",
                        fontSize: 12.5
                      }}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleNode(n.node_code)} />
                      <span style={{ fontWeight: 600, color: "#0F172A", flex: 1 }}>{n.node_name}</span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "1px 6px",
                          borderRadius: 6,
                          background: n.management_mode === "delegated" ? "#EEF2FF" : "#F1F5F9",
                          color: n.management_mode === "delegated" ? "#4338CA" : "#475569",
                          fontWeight: 600
                        }}
                      >
                        {modeLabel}
                      </span>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "1px 6px",
                          borderRadius: 6,
                          background: stMeta.bg,
                          color: stMeta.color
                        }}
                      >
                        {stMeta.label}
                      </span>
                    </label>
                  );
                })}
                {nodes.length === 0 && (
                  <div style={{ padding: 20, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>
                    请先在「成员医院台账」登记分院
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  action === "disable"
                    ? "止损原因备注（可选）..."
                    : action === "revoke"
                    ? "撤销原因备注（可选）..."
                    : "本次下发说明（可选）..."
                }
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 8,
                  border: "1px solid #CBD5E1",
                  fontSize: 12.5
                }}
              />
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {action === "upsert" && (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "#64748B", cursor: "pointer" }}>
                    <input type="checkbox" checked={blockRawSql} onChange={(e) => setBlockRawSql(e.target.checked)} />
                    严格拦截非契约 SQL（默认关闭：自动剥离总院 SQL 下发骨架，分院可直绑自定义 SQL 或可选契约）
                  </label>
                )}
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569", cursor: "pointer" }}>
                    <input type="checkbox" checked={wakeNodes} onChange={(e) => setWakeNodes(e.target.checked)} />
                    下发后立即唤醒在线分院拉取
                  </label>
                <button
                  type="button"
                  className={action === "disable" || action === "revoke" ? "btn" : "btn btn-primary"}
                  style={
                    action === "disable"
                      ? { background: "#DC2626", borderColor: "#DC2626", color: "#FFFFFF", fontWeight: 700 }
                      : action === "revoke"
                      ? { background: "#BE185D", borderColor: "#BE185D", color: "#FFFFFF", fontWeight: 700 }
                      : undefined
                  }
                  disabled={dispatching || selectedRuleCodes.size === 0 || selectedNodeCodes.size === 0}
                  onClick={() => void handleDispatch()}
                >
                  {action === "disable" ? <Ban size={13} /> : action === "revoke" ? <RotateCcw size={13} /> : <Send size={13} />}
                  {dispatching
                    ? "执行中..."
                    : action === "disable"
                    ? `确认停用 (${selectedRuleCodes.size}条)`
                    : action === "revoke"
                    ? `确认撤销 (${selectedRuleCodes.size}条)`
                    : `确认下发 (${selectedRuleCodes.size}条)`}
                </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Selectable Companion Data & Dependency Preview (upsert only) */}
        {action === "upsert" && (
          <div
            style={{
              marginTop: 12,
              border: "1px solid #E2E8F0",
              borderRadius: 10,
              padding: "11px 14px",
              background: "#F8FAFC",
              display: "flex",
              flexDirection: "column",
              gap: 10
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#0F172A" }}>
                随行一起下发的数据与配套配置
                <span style={{ fontSize: 11.5, fontWeight: 500, color: "#64748B", marginLeft: 8 }}>
                  （数据源凭据永不下发）
                </span>
              </div>
              <div style={{ fontSize: 12, color: "#475569" }}>
                {selectedRuleCodes.size === 0 ? (
                  "勾选左侧规则后自动识别依赖闭包"
                ) : previewLoading ? (
                  "正在分析规则依赖..."
                ) : preview ? (
                  <>
                    自动识别依赖：数据集 <strong style={{ color: "#1D4ED8" }}>{preview.auto_datasets.length}</strong> 个 · 指标/词条{" "}
                    <strong>{preview.auto_features.length}</strong> 个 · 专项分组{" "}
                    <strong>{preview.auto_item_groups.length}</strong> 个 · 关联契约{" "}
                    <strong>{preview.auto_contract_codes.length}</strong> 个
                  </>
                ) : (
                  "依赖预览就绪"
                )}
              </div>
            </div>

            {hasDelegatedTarget && !includeDatasets && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 7,
                  padding: "7px 10px",
                  borderRadius: 8,
                  background: "#FFFBEB",
                  border: "1px solid #FCD34D",
                  color: "#92400E",
                  fontSize: 12
                }}
              >
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>
                  所选目标包含<strong>托管模式分院</strong>（初始规则与数据集为空）。若不勾选「一起下发数据集」，缺失依赖数据集的规则将被安全置为草稿等待补充。
                </span>
              </div>
            )}

            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 18px", fontSize: 12.5, color: "#334155" }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer", fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={includeDatasets}
                  onChange={(e) => setIncludeDatasets(e.target.checked)}
                />
                一起下发数据集
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={includeFeatures} onChange={(e) => setIncludeFeatures(e.target.checked)} />
                关联指标与词条{preview ? ` (${preview.auto_features.length})` : ""}
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={includeItemGroups} onChange={(e) => setIncludeItemGroups(e.target.checked)} />
                专项分组{preview ? ` (${preview.auto_item_groups.length})` : ""}
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeContractsAndMacros}
                  onChange={(e) => setIncludeContractsAndMacros(e.target.checked)}
                />
                HIS 契约定义与 SQL 宏{preview ? ` (${(preview.counts.contract_specs || 0) + (preview.counts.macros || 0)})` : ""}
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={includeContractMaps} onChange={(e) => setIncludeContractMaps(e.target.checked)} />
                契约映射{preview ? ` (${preview.counts.contract_maps || 0})` : ""}
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={includeEmrPipelines} onChange={(e) => setIncludeEmrPipelines(e.target.checked)} />
                双轨 EMR 同步配置{preview ? ` (${preview.counts.emr_pipelines || 0})` : ""}
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeChronicAndExclude}
                  onChange={(e) => setIncludeChronicAndExclude(e.target.checked)}
                />
                慢病政策与除外耗材
              </label>
            </div>

            {includeDatasets && (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                  paddingTop: 8,
                  borderTop: "1px dashed #CBD5E1"
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", fontSize: 12 }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span style={{ color: "#64748B", fontWeight: 600 }}>数据集范围：</span>
                    {([
                      { key: "referenced" as FedDatasetScope, label: `仅规则依赖${preview ? ` (${preview.auto_datasets.length})` : ""}` },
                      { key: "referenced_plus_extra" as FedDatasetScope, label: `依赖 + 手工追加 (${extraDatasetCodes.size})` },
                      { key: "all" as FedDatasetScope, label: `全部已启用数据集${preview ? ` (${preview.available_datasets.length})` : ""}` }
                    ]).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        className="btn btn-sm"
                        style={
                          datasetScope === opt.key
                            ? { background: "#EFF6FF", borderColor: "#93C5FD", color: "#1D4ED8", fontWeight: 700, padding: "2px 8px", fontSize: 11.5 }
                            : { padding: "2px 8px", fontSize: 11.5 }
                        }
                        onClick={() => setDatasetScope(opt.key)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <span style={{ color: "#64748B", fontWeight: 600 }}>SQL 处理：</span>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={
                        datasetSqlMode === "skeleton"
                          ? { background: "#ECFDF5", borderColor: "#6EE7B7", color: "#047857", fontWeight: 700, padding: "2px 8px", fontSize: 11.5 }
                          : { padding: "2px 8px", fontSize: 11.5 }
                      }
                      onClick={() => setDatasetSqlMode("skeleton")}
                    >
                      仅下发骨架（异构 HIS 安全）
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={
                        datasetSqlMode === "with_sql_template"
                          ? { background: "#FEF3C7", borderColor: "#FCD34D", color: "#92400E", fontWeight: 700, padding: "2px 8px", fontSize: 11.5 }
                          : { padding: "2px 8px", fontSize: 11.5 }
                      }
                      onClick={() => setDatasetSqlMode("with_sql_template")}
                    >
                      连同 SQL 模板（同构 HIS 快捷）
                    </button>
                  </div>
                </div>

                {datasetScope === "referenced_plus_extra" && (
                  <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, background: "#FFFFFF", overflow: "hidden" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px", background: "#F8FAFC", borderBottom: "1px solid #E2E8F0" }}>
                      <Search size={12} color="#64748B" />
                      <input
                        type="text"
                        value={dsSearchKw}
                        onChange={(e) => setDsSearchKw(e.target.value)}
                        placeholder="搜索追加数据集编码或名称..."
                        style={{ border: "none", outline: "none", background: "transparent", fontSize: 12, flex: 1 }}
                      />
                      <span className="pill pill-blue" style={{ fontSize: 10.5 }}>已追加 {extraDatasetCodes.size}</span>
                    </div>
                    <div style={{ maxHeight: 120, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 2, padding: 6 }}>
                      {filteredAvailableDatasets.map((ds) => {
                        const checked = extraDatasetCodes.has(ds.dataset_code);
                        return (
                          <label
                            key={ds.dataset_code}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "4px 6px",
                              borderRadius: 6,
                              fontSize: 11.5,
                              cursor: "pointer",
                              background: checked ? "#EFF6FF" : "transparent"
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleExtraDataset(ds.dataset_code)}
                            />
                            <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600, color: "#334155" }}>
                              {ds.dataset_code}
                            </span>
                            <span style={{ color: "#64748B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {ds.dataset_name}
                            </span>
                          </label>
                        );
                      })}
                      {filteredAvailableDatasets.length === 0 && (
                        <div style={{ padding: 10, color: "#94A3B8", fontSize: 11.5 }}>
                          {preview ? "无匹配数据集" : "请先勾选左侧规则以加载总院数据集清单"}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lower panel: Active dispatched rules & dispatch log history */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div
          style={{
            padding: "10px 16px",
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            background: "#F8FAFC"
          }}
        >
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              style={
                lowerTab === "active"
                  ? { background: "#FDF2F8", borderColor: "#F9A8D4", color: "#BE185D", fontWeight: 700 }
                  : undefined
              }
              onClick={() => setLowerTab("active")}
            >
              已下发规则清单（{activeRules.length}）
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={
                lowerTab === "logs"
                  ? { background: "#EFF6FF", borderColor: "#93C5FD", color: "#1D4ED8", fontWeight: 700 }
                  : undefined
              }
              onClick={() => setLowerTab("logs")}
            >
              规则下发批次日志（{dispatches.length}）
            </button>
          </div>
          <span style={{ fontSize: 12, color: "#64748B" }}>
            {lowerTab === "active"
              ? "按分院汇总当前生效或待拉取规则，支持单条或批量直接撤销"
              : "按时间正序保障分院断点续拉 · 版本单调防倒退"}
          </span>
        </div>

        {lowerTab === "active" ? (
          <div>
            <div
              style={{
                padding: "10px 16px",
                borderBottom: "1px solid #E2E8F0",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap"
              }}
            >
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", flex: 1 }}>
                <select
                  value={activeNodeFilter}
                  onChange={(e) => setActiveNodeFilter(e.target.value)}
                  style={{
                    height: 32,
                    padding: "0 10px",
                    borderRadius: 7,
                    border: "1px solid #CBD5E1",
                    fontSize: 12.5,
                    background: "#FFFFFF",
                    color: "#0F172A"
                  }}
                >
                  <option value="all">全部成员医院</option>
                  {nodes.map((n) => (
                    <option key={n.node_code} value={n.node_code}>
                      {n.node_name}（{n.node_code}）
                    </option>
                  ))}
                </select>
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    height: 32,
                    padding: "0 10px",
                    borderRadius: 7,
                    border: "1px solid #CBD5E1",
                    background: "#FFFFFF",
                    minWidth: 220,
                    flex: "0 1 300px"
                  }}
                >
                  <Search size={13} color="#64748B" />
                  <input
                    type="text"
                    value={activeKeyword}
                    onChange={(e) => setActiveKeyword(e.target.value)}
                    placeholder="搜索规则编码 / 名称 / 批次号..."
                    style={{ border: "none", outline: "none", fontSize: 12.5, flex: 1, background: "transparent" }}
                  />
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                style={{
                  background: selectedActiveKeys.size > 0 ? "#BE185D" : "#FDF2F8",
                  borderColor: selectedActiveKeys.size > 0 ? "#BE185D" : "#FBCFE8",
                  color: selectedActiveKeys.size > 0 ? "#FFFFFF" : "#BE185D",
                  fontWeight: 700
                }}
                disabled={batchRevoking || selectedActiveKeys.size === 0}
                onClick={() => void handleBatchRevokeSelectedActive()}
              >
                <RotateCcw size={12} />
                {batchRevoking ? "撤销中..." : `批量撤销选中 (${selectedActiveKeys.size})`}
              </button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                    <th style={{ padding: "9px 12px", width: 38 }}>
                      <input
                        type="checkbox"
                        checked={
                          filteredActiveRules.filter((r) => r.effective_state !== "revoking_pending").length > 0 &&
                          filteredActiveRules
                            .filter((r) => r.effective_state !== "revoking_pending")
                            .every((r) => selectedActiveKeys.has(activeRowKey(r)))
                        }
                        onChange={toggleAllFilteredActiveRows}
                      />
                    </th>
                    <th style={{ padding: "9px 10px" }}>目标分院</th>
                    <th style={{ padding: "9px 10px" }}>规则编码 / 名称 / 版本</th>
                    <th style={{ padding: "9px 10px" }}>来源批次</th>
                    <th style={{ padding: "9px 10px" }}>状态</th>
                    <th style={{ padding: "9px 10px" }}>下发时间</th>
                    <th style={{ padding: "9px 14px", textAlign: "right" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredActiveRules.map((item) => {
                    const rk = activeRowKey(item);
                    const isRevokingPending = item.effective_state === "revoking_pending";
                    const checked = selectedActiveKeys.has(rk);
                    const stBadge = isRevokingPending
                      ? { label: "待执行撤销", bg: "#FDF2F8", color: "#BE185D" }
                      : item.effective_state === "disabled"
                      ? { label: "已停用", bg: "#FEF2F2", color: "#B91C1C" }
                      : item.delivery_status === "pending_pull"
                      ? { label: "待分院拉取", bg: "#FEF3C7", color: "#B45309" }
                      : item.delivery_status === "partial_ready"
                      ? { label: "部分就绪", bg: "#EFF6FF", color: "#1D4ED8" }
                      : { label: "已落地生效", bg: "#ECFDF5", color: "#047857" };
                    return (
                      <tr
                        key={rk}
                        style={{
                          borderBottom: "1px solid #F1F5F9",
                          background: checked ? "#FDF2F8" : "#FFFFFF"
                        }}
                      >
                        <td style={{ padding: "9px 12px" }}>
                          <input
                            type="checkbox"
                            disabled={isRevokingPending}
                            checked={checked}
                            onChange={() => toggleActiveRow(item)}
                          />
                        </td>
                        <td style={{ padding: "9px 10px" }}>
                          <div style={{ fontWeight: 700, color: "#0F172A" }}>{item.node_name}</div>
                          <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                            {item.node_code}
                          </div>
                        </td>
                        <td style={{ padding: "9px 10px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A" }}>
                              {item.rule_code}
                            </span>
                            <span style={{ fontSize: 11, padding: "1px 6px", borderRadius: 5, background: "#F1F5F9", color: "#475569" }}>
                              v{item.rule_version || "1.0"}
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "#475569", marginTop: 2 }}>{item.rule_name}</div>
                        </td>
                        <td style={{ padding: "9px 10px", fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#475569" }}>
                          <div>{item.dispatch_code}</div>
                          {item.pending_revoke_dispatch && (
                            <div style={{ fontSize: 10.5, color: "#BE185D", marginTop: 2 }}>
                              撤销中：{item.pending_revoke_dispatch}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "9px 10px" }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 7px",
                              borderRadius: 6,
                              background: stBadge.bg,
                              color: stBadge.color,
                              whiteSpace: "nowrap"
                            }}
                          >
                            {stBadge.label}
                          </span>
                        </td>
                        <td style={{ padding: "9px 10px", color: "#64748B", whiteSpace: "nowrap" }}>
                          {fmtTime(item.dispatched_at)}
                        </td>
                        <td style={{ padding: "9px 14px", textAlign: "right", whiteSpace: "nowrap" }}>
                          {isRevokingPending ? (
                            <span style={{ fontSize: 11, color: "#BE185D" }}>等待分院执行</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-sm"
                              style={{ color: "#BE185D", borderColor: "#FBCFE8", background: "#FDF2F8" }}
                              onClick={() => openSingleRuleRevokeModal(item)}
                            >
                              <RotateCcw size={12} /> 撤销
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredActiveRules.length === 0 && (
                    <tr>
                      <td colSpan={7} style={{ padding: 32, textAlign: "center", color: "#94A3B8" }}>
                        当前筛选条件下暂无已下发规则
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                <th style={{ padding: "9px 14px" }}>批次号</th>
                <th style={{ padding: "9px 10px" }}>动作</th>
                <th style={{ padding: "9px 10px" }}>规则与版本</th>
                <th style={{ padding: "9px 10px" }}>逐院签收状态</th>
                <th style={{ padding: "9px 10px" }}>备注 / 操作人</th>
                <th style={{ padding: "9px 10px" }}>下发时间</th>
                <th style={{ padding: "9px 14px", textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {dispatches.map((d) => {
                const revokedSet = new Set(d.revoked_nodes || []);
                const allRevoked =
                  d.action === "upsert" &&
                  d.target_node_codes.length > 0 &&
                  d.target_node_codes.every((nc) => revokedSet.has(nc));
                return (
                <tr key={d.dispatch_code} style={{ borderBottom: "1px solid #F1F5F9", verticalAlign: "top" }}>
                  <td style={{ padding: "10px 14px", fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A" }}>
                    <div>{d.dispatch_code}</div>
                    {d.source_dispatch_code && (
                      <div style={{ fontSize: 10.5, color: "#64748B", fontWeight: 500, marginTop: 2 }}>
                        源：{d.source_dispatch_code}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: "10px 10px" }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "2px 7px",
                        borderRadius: 6,
                        background:
                          d.action === "disable"
                            ? "#FEF2F2"
                            : d.action === "revoke"
                            ? "#FDF2F8"
                            : "#EFF6FF",
                        color:
                          d.action === "disable"
                            ? "#B91C1C"
                            : d.action === "revoke"
                            ? "#BE185D"
                            : "#1D4ED8"
                      }}
                    >
                      {d.action === "disable" ? "停用止损" : d.action === "revoke" ? "撤销移除" : "下发升级"}
                    </span>
                  </td>
                  <td style={{ padding: "10px 10px" }}>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {d.rule_items.map((ri) => (
                        <span
                          key={`${d.dispatch_code}-${ri.rule_code}`}
                          style={{
                            fontSize: 11.5,
                            padding: "1px 6px",
                            borderRadius: 6,
                            background: "#F1F5F9",
                            color: "#334155",
                            fontFamily: "ui-monospace, monospace"
                          }}
                          title={ri.rule_name}
                        >
                          {ri.rule_code}@v{ri.rule_version || "1.0"}
                        </span>
                      ))}
                    </div>
                    {d.companion_counts && (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                        {(d.companion_counts.datasets || 0) > 0 && (
                          <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "0 6px" }}>
                            数据集 {d.companion_counts.datasets}
                            {d.dataset_sql_mode === "with_sql_template" ? "(含SQL)" : "(骨架)"}
                          </span>
                        )}
                        {(d.companion_counts.features || 0) > 0 && (
                          <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "0 6px" }}>
                            指标 {d.companion_counts.features}
                          </span>
                        )}
                        {(d.companion_counts.item_groups || 0) > 0 && (
                          <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "0 6px" }}>
                            分组 {d.companion_counts.item_groups}
                          </span>
                        )}
                        {((d.companion_counts.esb_contract_specs || 0) + (d.companion_counts.his_macros || 0)) > 0 && (
                          <span className="pill pill-purple" style={{ fontSize: 10.5, padding: "0 6px" }}>
                            契约/宏 {(d.companion_counts.esb_contract_specs || 0) + (d.companion_counts.his_macros || 0)}
                          </span>
                        )}
                        {(d.companion_counts.emr_pipelines || 0) > 0 && (
                          <span className="pill pill-green" style={{ fontSize: 10.5, padding: "0 6px" }}>
                            EMR {d.companion_counts.emr_pipelines}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: "10px 10px" }}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      {(d.deliveries || []).map((dl) => {
                        const isRevokeDone = d.action === "revoke" && dl.status === "installed";
                        const meta = isRevokeDone
                          ? { label: "已执行撤销", bg: "#FDF2F8", color: "#BE185D" }
                          : DELIVERY_STATUS_META[dl.status] || {
                              label: dl.status,
                              bg: "#F1F5F9",
                              color: "#475569"
                            };
                        const olderCount = dl.gap_summary?.skipped_older_version?.length || 0;
                        const disCount = dl.gap_summary?.disabled_count || 0;
                        const revCount = dl.gap_summary?.revoked_count || 0;
                        const revCodes = d.revoked_rule_codes_by_node?.[dl.node_code] || [];
                        const revBy = dl.gap_summary?.revoked_by_dispatch;
                        const isPartialRev =
                          d.action === "upsert" &&
                          revCodes.length > 0 &&
                          revCodes.length < d.rule_items.length;
                        const isFullRev =
                          d.action === "upsert" &&
                          ((revCodes.length >= d.rule_items.length && d.rule_items.length > 0) ||
                            (revCodes.length === 0 && Boolean(revBy)));
                        return (
                          <div key={`${d.dispatch_code}-${dl.node_code}`} style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span style={{ fontWeight: 600, color: "#0F172A" }}>{dl.node_code}</span>
                            <span style={{ fontSize: 11, padding: "1px 6px", borderRadius: 6, background: meta.bg, color: meta.color }}>
                              {dl.status === "installed" && <CheckCircle2 size={10} style={{ verticalAlign: -1, marginRight: 3 }} />}
                              {meta.label}
                            </span>
                            {olderCount > 0 && (
                              <span style={{ fontSize: 11, color: "#B45309" }}>防倒退跳过 {olderCount}</span>
                            )}
                            {disCount > 0 && (
                              <span style={{ fontSize: 11, color: "#B91C1C" }}>停用 {disCount}</span>
                            )}
                            {revCount > 0 && (
                              <span style={{ fontSize: 11, color: "#BE185D", fontWeight: 600 }}>已移除 {revCount} 条</span>
                            )}
                            {isPartialRev && (
                              <span
                                style={{ fontSize: 10.5, padding: "0 5px", borderRadius: 5, background: "#FFFBEB", color: "#B45309", border: "1px solid #FDE68A" }}
                                title={`已撤回规则：${revCodes.join("、")}`}
                              >
                                部分已撤回 ({revCodes.length}/{d.rule_items.length})
                              </span>
                            )}
                            {isFullRev && (
                              <span
                                style={{ fontSize: 10.5, padding: "0 5px", borderRadius: 5, background: "#FDF2F8", color: "#BE185D", border: "1px solid #FBCFE8" }}
                                title={`撤销批次：${revBy || "拉取前取消"}`}
                              >
                                已撤回
                              </span>
                            )}
                            {dl.error_message && (
                              <span style={{ fontSize: 11, color: "#DC2626" }} title={dl.error_message}>
                                {dl.error_message.slice(0, 32)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </td>
                  <td style={{ padding: "10px 10px", color: "#475569" }}>
                    <div>{d.note || "—"}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2 }}>{d.created_by || "system"}</div>
                  </td>
                  <td style={{ padding: "10px 10px", color: "#64748B", whiteSpace: "nowrap" }}>
                    {fmtTime(d.dispatched_at)}
                  </td>
                  <td style={{ padding: "10px 14px", textAlign: "right", whiteSpace: "nowrap" }}>
                    {d.action === "upsert" ? (
                      allRevoked ? (
                        <span style={{ fontSize: 11, color: "#64748B" }}>已全部撤销</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ color: "#BE185D", borderColor: "#FBCFE8", background: "#FDF2F8" }}
                          onClick={() => openRevokeModal(d)}
                        >
                          <RotateCcw size={12} /> 撤销
                        </button>
                      )
                    ) : (
                      <span style={{ fontSize: 11, color: "#94A3B8" }}>—</span>
                    )}
                  </td>
                </tr>
                );
              })}
              {dispatches.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: 32, textAlign: "center", color: "#94A3B8" }}>
                    暂无规则下发批次记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        )}
      </div>

      {/* Per-batch revoke confirmation modal */}
      {revokeTarget && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(15,23,42,0.42)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 1000,
            padding: 16
          }}
          onClick={() => !revoking && setRevokeTarget(null)}
        >
          <div
            className="card"
            style={{ width: 520, maxWidth: "95vw", padding: 18, display: "flex", flexDirection: "column", gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
                  撤销已下发规则 · {revokeTarget.dispatch_code}
                </div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>
                  未拉取的分院将直接取消；已落地的分院将下发撤销指令并移除规则定义及绑定（保留历史审单记录）。
                </div>
              </div>
              <button type="button" className="btn btn-sm" style={{ padding: "0 8px" }} onClick={() => setRevokeTarget(null)}>
                <X size={14} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>选择撤销目标医院</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {revokeTarget.target_node_codes.map((nc) => {
                  const checked = revokeNodeSel.has(nc);
                  return (
                    <label
                      key={nc}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "4px 9px",
                        borderRadius: 7,
                        border: `1px solid ${checked ? "#F472B6" : "#E2E8F0"}`,
                        background: checked ? "#FDF2F8" : "#FFFFFF",
                        fontSize: 12,
                        cursor: "pointer"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setRevokeNodeSel((prev) => {
                            const next = new Set(prev);
                            if (next.has(nc)) next.delete(nc);
                            else next.add(nc);
                            return next;
                          })
                        }
                      />
                      <span>{nc}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>选择撤销规则</div>
              <div style={{ maxHeight: 160, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 8 }}>
                {revokeTarget.rule_items.map((ri) => {
                  const checked = revokeRuleSel.has(ri.rule_code);
                  const revByNode = revokeTarget.revoked_rule_codes_by_node || {};
                  const pickedNodes = Array.from(revokeNodeSel);
                  const alreadyRevokedForAllSelected =
                    pickedNodes.length > 0 &&
                    pickedNodes.every((nc) => (revByNode[nc] || []).includes(ri.rule_code));
                  return (
                    <label
                      key={ri.rule_code}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "6px 10px",
                        borderBottom: "1px solid #F1F5F9",
                        fontSize: 12,
                        cursor: "pointer",
                        background: checked ? "#FDF2F8" : "#FFFFFF"
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setRevokeRuleSel((prev) => {
                            const next = new Set(prev);
                            if (next.has(ri.rule_code)) next.delete(ri.rule_code);
                            else next.add(ri.rule_code);
                            return next;
                          })
                        }
                      />
                      <span style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700 }}>
                        {ri.rule_code}@v{ri.rule_version || "1.0"}
                      </span>
                      <span style={{ color: "#475569", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1 }}>
                        {ri.rule_name}
                      </span>
                      {alreadyRevokedForAllSelected && (
                        <span
                          style={{
                            fontSize: 10.5,
                            padding: "0 5px",
                            borderRadius: 5,
                            background: "#FDF2F8",
                            color: "#BE185D",
                            border: "1px solid #FBCFE8",
                            flexShrink: 0
                          }}
                        >
                          已撤回
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>

            <input
              className="input"
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="撤销原因备注（可选）..."
            />

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569", cursor: "pointer" }}>
                <input type="checkbox" checked={revokeWake} onChange={(e) => setRevokeWake(e.target.checked)} />
                立即唤醒在线分院执行撤销
              </label>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setRevokeTarget(null)} disabled={revoking}>
                  取消
                </button>
                <button
                  type="button"
                  className="btn"
                  style={{ background: "#BE185D", borderColor: "#BE185D", color: "#FFFFFF", fontWeight: 700 }}
                  disabled={revoking || revokeNodeSel.size === 0 || revokeRuleSel.size === 0}
                  onClick={() => void handleConfirmRevoke()}
                >
                  <RotateCcw size={13} />
                  {revoking ? "撤销中..." : `确认撤销 (${revokeRuleSel.size}条)`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
