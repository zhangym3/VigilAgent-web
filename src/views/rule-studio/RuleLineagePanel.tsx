import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, Database, Layers, Plus, Search, X } from "lucide-react";
import { apiFetch } from "../../lib/api";

interface DataSourceRow {
  field_code: string;
  field_name: string;
  source_mode: string;
  source_label: string;
  status: "ready" | "warning" | "unconfigured";
  dataset_code?: string | null;
  dataset_name?: string | null;
  dataset_enabled?: boolean | null;
  dataset_has_sql?: boolean | null;
  contract_name?: string | null;
}

interface LineageGroupMember {
  id: number;
  item_code: string;
  item_name: string;
  member_role: string;
  is_bound_by_rule: boolean;
}

interface LineageItemGroup {
  group_type: string;
  group_key: string;
  group_name: string;
  member_total: number;
  members: LineageGroupMember[];
}

interface LineageSummary {
  rule_id: number;
  rule_code: string;
  data_sources: DataSourceRow[];
  item_groups: LineageItemGroup[];
  binding_overview: {
    counts_by_type: { item: number; category: number; interface: number };
    sampled_item_count: number;
    his_mapped_item_count: number;
  };
  wiki_page: { id: number; title: string; status: string; slug: string } | null;
  readiness_summary: {
    total_sources: number;
    ready_sources: number;
    unconfigured_sources: number;
    group_count: number;
    uses_group_operator: boolean;
    group_signal_fields?: string[];
  };
}

interface StdSearchHit {
  std_code: string;
  std_name?: string;
  item_name?: string;
  insur_code?: string;
  catalog_type?: string;
  canonical_catalog_type?: string;
}

interface RuleLineagePanelProps {
  ruleId?: number | null;
  refreshKey?: number;
  defaultExpanded?: boolean;
  embedded?: boolean;
  onOpenIndicatorManager?: () => void;
  onOpenWikiDrawer?: (pageId: number) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

const GROUP_TYPE_LABEL: Record<string, string> = {
  item_exclusive: "项目排斥",
  duplicate_drug: "重复用药",
  item_merge: "项目合并",
  item_depend: "主从依赖",
  item_union: "联合项目",
  item_split: "分解项目",
  same_incision: "同切口手术",
  diag_exclusive: "诊断排斥",
  limit_price: "项目限价",
  limit_qty: "数量上限",
  pay_limit: "封顶支付",
  single_herb_nopay: "单味饮片不付"
};

export const RuleLineagePanel: React.FC<RuleLineagePanelProps> = ({
  ruleId,
  refreshKey = 0,
  defaultExpanded = false,
  embedded = false,
  onOpenIndicatorManager,
  onOpenWikiDrawer,
  onNotify
}) => {
  const [data, setData] = useState<LineageSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [addingGroupSig, setAddingGroupSig] = useState<string | null>(null);
  const [searchKw, setSearchKw] = useState("");
  const [hits, setHits] = useState<StdSearchHit[]>([]);
  const [busy, setBusy] = useState(false);

  const loadLineage = useCallback(async () => {
    if (!ruleId) {
      setData(null);
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<LineageSummary>(`/api/v1/rules/${ruleId}/lineage-summary`);
      setData(res);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载规则血缘与数据来源失败", true);
    } finally {
      setLoading(false);
    }
  }, [ruleId, onNotify]);

  useEffect(() => {
    void loadLineage();
  }, [loadLineage, refreshKey]);

  useEffect(() => {
    if (!addingGroupSig || !searchKw.trim()) {
      setHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      void apiFetch<{ items: StdSearchHit[] }>(
        `/api/v1/catalog/std-items?limit=10&keyword=${encodeURIComponent(searchKw.trim())}`
      )
        .then((res) => setHits(res.items || []))
        .catch(() => setHits([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [addingGroupSig, searchKw]);

  const handleAddMember = async (g: LineageItemGroup, hit: StdSearchHit) => {
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/catalog/item-groups/${encodeURIComponent(g.group_type)}/${encodeURIComponent(g.group_key)}/members`,
        {
          method: "POST",
          body: JSON.stringify({
            members: [
              {
                item_code: hit.std_code,
                item_name: hit.std_name || hit.item_name || hit.std_code,
                item_category: hit.canonical_catalog_type || hit.catalog_type || null,
                member_role: "member"
              }
            ]
          })
        }
      );
      onNotify(`已将「${hit.std_name || hit.item_name || hit.std_code}」加入${GROUP_TYPE_LABEL[g.group_type] || g.group_type}组`);
      setSearchKw("");
      setHits([]);
      setAddingGroupSig(null);
      await loadLineage();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "添加分组成员失败", true);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveMember = async (g: LineageItemGroup, member: LineageGroupMember) => {
    setBusy(true);
    try {
      await apiFetch(`/api/v1/catalog/item-groups/members/${member.id}`, { method: "DELETE" });
      onNotify(`已从「${g.group_name}」移除 ${member.item_name}`);
      await loadLineage();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "移除分组成员失败", true);
    } finally {
      setBusy(false);
    }
  };

  if (!ruleId) {
    return (
      <div
        className="card"
        style={{
          marginTop: 12,
          padding: "10px 14px",
          fontSize: 12,
          color: "var(--text-muted)",
          background: "#f8fafc",
          borderStyle: "dashed"
        }}
      >
        保存规则草稿后，将自动展示该规则关联的数据集与排斥/合并分组。
      </div>
    );
  }

  const rs = data?.readiness_summary;
  const bo = data?.binding_overview;
  const allReady = (rs?.unconfigured_sources ?? 0) === 0;

  return (
    <div
      className={embedded ? undefined : "card"}
      style={
        embedded
          ? { display: "flex", flexDirection: "column", gap: 12 }
          : {
              marginTop: 12,
              padding: 0,
              overflow: "hidden",
              borderColor: allReady ? "var(--border)" : "#fcd34d"
            }
      }
    >
      {/* Compact Header Strip */}
      <div
        style={{
          padding: embedded ? "8px 12px" : "9px 14px",
          borderRadius: embedded ? 9 : 0,
          border: embedded ? `1px solid ${allReady ? "var(--border)" : "#fcd34d"}` : undefined,
          background: allReady ? "#f8fafc" : "#fffbeb",
          borderBottom: !embedded && expanded ? "1px solid var(--border)" : embedded ? `1px solid ${allReady ? "var(--border)" : "#fcd34d"}` : "none",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          cursor: embedded ? "default" : "pointer"
        }}
        onClick={embedded ? undefined : () => setExpanded((v) => !v)}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
          {!embedded && (expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />)}
          <strong style={{ color: "var(--text-main)" }}>规则数据来源与关联分组一览</strong>
          {loading && !data ? (
            <span style={{ color: "var(--text-muted)" }}>加载中...</span>
          ) : data && rs && bo ? (
            <>
              <span className={`pill ${allReady ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                数据来源 {rs.ready_sources}/{rs.total_sources} 就绪
              </span>
              <span className="pill pill-blue" style={{ fontSize: 11 }}>
                关联分组 {rs.group_count} 组
              </span>
              <span className="pill pill-gray" style={{ fontSize: 11 }}>
                院内对码覆盖 {bo.his_mapped_item_count}/{bo.sampled_item_count} 项
              </span>
              {data.wiki_page && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{
                    padding: "1px 8px",
                    fontSize: 11,
                    color: "#1d4ed8",
                    borderColor: "#bfdbfe",
                    background: "#eff6ff"
                  }}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenWikiDrawer?.(data.wiki_page!.id);
                  }}
                >
                  <BookOpen size={11} /> {data.wiki_page.title}
                </button>
              )}
            </>
          ) : null}
        </div>
        {!embedded && (
          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {expanded ? "收起" : "展开查看数据集与排斥/合并成员"}
          </span>
        )}
      </div>

      {(embedded || expanded) && data && (
        <div style={{ padding: embedded ? 0 : 12, display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Block 1: Data Sources */}
          <div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: "var(--text-sub)" }}>
                <Database size={13} /> 数据来源体检（HIS 数据集 / 原生 / 病历诊断）
              </div>
              {(rs?.unconfigured_sources ?? 0) > 0 && onOpenIndicatorManager && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: 11, padding: "2px 8px", color: "#b45309", borderColor: "#fcd34d", background: "#fffbeb" }}
                  onClick={onOpenIndicatorManager}
                >
                  去配置取数器
                </button>
              )}
            </div>
            {data.data_sources.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>当前规则未引用外部指标或病历/诊断节点。</div>
            ) : (
              <div style={{ overflowX: "auto" }}>
                <table className="table" style={{ width: "100%", fontSize: 12, margin: 0 }}>
                  <thead>
                    <tr>
                      <th style={{ width: 150 }}>字段 / 指标</th>
                      <th style={{ width: 140 }}>来源模式</th>
                      <th>关联数据集 / 契约</th>
                      <th style={{ width: 90 }}>状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.data_sources.map((src, idx) => (
                      <tr key={`${src.field_code}-${idx}`}>
                        <td>
                          <strong style={{ fontSize: 12 }}>{src.field_name}</strong>
                          <span style={{ display: "block", fontSize: 10.5, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>
                            {src.field_code}
                          </span>
                        </td>
                        <td>{src.source_label}</td>
                        <td style={{ fontSize: 11.5, color: "var(--text-sub)" }}>
                          {src.dataset_code ? (
                            <>
                              <span style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{src.dataset_code}</span>
                              {src.dataset_name ? ` · ${src.dataset_name}` : ""}
                              {src.dataset_enabled === false && <span className="pill pill-amber" style={{ marginLeft: 6, fontSize: 10 }}>已停用</span>}
                              {src.dataset_has_sql === false && <span className="pill pill-amber" style={{ marginLeft: 6, fontSize: 10 }}>无SQL</span>}
                            </>
                          ) : src.contract_name ? (
                            <span style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>契约: {src.contract_name}</span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>—</span>
                          )}
                        </td>
                        <td>
                          {src.status === "ready" ? (
                            <span className="pill pill-green" style={{ fontSize: 10.5 }}>就绪</span>
                          ) : src.status === "warning" ? (
                            <span className="pill pill-amber" style={{ fontSize: 10.5 }}>待检查</span>
                          ) : (
                            <span className="pill pill-red" style={{ fontSize: 10.5 }}>未配置</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Block 2: Linked RuleItemGroups with inline add/remove */}
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: "var(--text-sub)", marginBottom: 6 }}>
              <Layers size={13} /> 关联排斥 / 合并 / 依赖分组
              {rs?.uses_group_operator && (
                <span className="pill pill-purple" style={{ fontSize: 10 }}>
                  规则含分组算子：{rs.group_signal_fields?.join(" / ")}
                </span>
              )}
            </div>
            {data.item_groups.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                当前规则绑定项目暂未命中活跃的排斥/合并/依赖分组。
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {data.item_groups.map((g) => {
                  const sig = `${g.group_type}:${g.group_key}`;
                  const isAdding = addingGroupSig === sig;
                  return (
                    <div
                      key={sig}
                      style={{
                        border: "1px solid var(--border)",
                        borderRadius: 8,
                        padding: "8px 10px",
                        background: "#fbfdff",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                          <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                            {GROUP_TYPE_LABEL[g.group_type] || g.group_type}
                          </span>
                          <strong>{g.group_name}</strong>
                          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            共 {g.member_total} 项
                          </span>
                        </div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "2px 8px", fontSize: 11 }}
                          onClick={() => {
                            setAddingGroupSig(isAdding ? null : sig);
                            setSearchKw("");
                            setHits([]);
                          }}
                        >
                          <Plus size={11} /> 添加成员
                        </button>
                      </div>

                      {isAdding && (
                        <div style={{ position: "relative", maxWidth: 420 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <Search size={12} style={{ color: "var(--text-muted)" }} />
                            <input
                              className="input"
                              value={searchKw}
                              onChange={(e) => setSearchKw(e.target.value)}
                              placeholder="搜索标准目录项目名称或编码添加进该组..."
                              style={{ fontSize: 12, padding: "4px 8px" }}
                            />
                          </div>
                          {hits.length > 0 && (
                            <div
                              style={{
                                marginTop: 4,
                                border: "1px solid var(--border)",
                                borderRadius: 6,
                                background: "#fff",
                                maxHeight: 180,
                                overflowY: "auto",
                                boxShadow: "0 4px 12px rgba(15,23,42,0.08)"
                              }}
                            >
                              {hits.map((h) => (
                                <button
                                  key={h.std_code}
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleAddMember(g, h)}
                                  style={{
                                    width: "100%",
                                    textAlign: "left",
                                    border: 0,
                                    borderBottom: "1px solid #f1f5f9",
                                    background: "#fff",
                                    padding: "6px 10px",
                                    fontSize: 12,
                                    cursor: "pointer",
                                    display: "flex",
                                    justifyContent: "space-between",
                                    gap: 8
                                  }}
                                >
                                  <span>{h.std_name || h.item_name || h.std_code}</span>
                                  <span style={{ color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11 }}>
                                    {h.std_code}
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="rs-chip-row" style={{ gap: 5 }}>
                        {g.members.map((m) => (
                          <span
                            key={m.id}
                            className={`pill ${m.is_bound_by_rule ? "pill-purple" : "pill-gray"}`}
                            style={{ fontSize: 11, padding: "2px 7px", display: "inline-flex", alignItems: "center", gap: 4 }}
                            title={`${m.item_code}${m.is_bound_by_rule ? "（本规则已绑定）" : ""}`}
                          >
                            {m.item_name}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRemoveMember(g, m)}
                              style={{
                                border: 0,
                                background: "transparent",
                                cursor: "pointer",
                                padding: 0,
                                color: "inherit",
                                display: "inline-flex"
                              }}
                              title="从该组移除"
                            >
                              <X size={10} />
                            </button>
                          </span>
                        ))}
                        {g.member_total > g.members.length && (
                          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                            … 等其余 {g.member_total - g.members.length} 项
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
