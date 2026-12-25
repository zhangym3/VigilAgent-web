import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Edit3, ExternalLink, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { BuiltinOption, CanonicalField, IndicatorItem, RuleTermItem, severityMeta } from "./ruleTypes";

interface RuleTermLibraryProps {
  canonicalFields: CanonicalField[];
  indicators?: IndicatorItem[];
  builtins: BuiltinOption[];
  onJumpToRule: (ruleId: number) => void;
  onOpenIndicators?: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

interface RefRuleRow {
  id: number;
  rule_code: string;
  rule_name: string;
  status: string;
  severity: string;
}

const TERM_OP_CHIPS = [
  { k: "", label: "全部算子" },
  { k: "正则", label: "病历正则" },
  { k: "诊断", label: "诊断匹配" },
  { k: "等于", label: "等于" },
  { k: "小于", label: "小于" },
  { k: "大于", label: "大于" },
  { k: "区间", label: "区间" },
  { k: "自定义", label: "原生公式" }
];

const TERM_OPS = ["正则", "诊断", "等于", "不等于", "大于", "大于等于", "小于", "小于等于", "区间", "非空", "相对包含", "绝对包含", "自定义", "全量指征", "评估指征"];

const EMPTY_TERM: Partial<RuleTermItem> = {
  term_code: "",
  feature_name: "",
  operator_type: "正则",
  std_item: "ProNoteA02",
  pattern_expr: "",
  builtin_name: null,
  limit_mode: "2",
  is_agg: false,
  is_merge: false,
  include_start: true,
  include_end: true,
  negated: false,
  ok_msg: "",
  fail_msg: "",
  is_active: true
};

export const RuleTermLibrary: React.FC<RuleTermLibraryProps> = ({
  canonicalFields,
  indicators = [],
  builtins,
  onJumpToRule,
  onOpenIndicators,
  onNotify
}) => {
  const [items, setItems] = useState<RuleTermItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [keyword, setKeyword] = useState("");
  const [opFilter, setOpFilter] = useState("");
  const [loading, setLoading] = useState(false);

  const [editModal, setEditModal] = useState<Partial<RuleTermItem> | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncPromptTerm, setSyncPromptTerm] = useState<{ id: number; name: string; count: number } | null>(null);
  const [refsModal, setRefsModal] = useState<{ term: RuleTermItem; rules: RefRuleRow[] } | null>(null);

  const fieldLabelMap = useMemo(() => {
    const m: Record<string, string> = {};
    for (const f of canonicalFields) m[f.code] = f.name;
    for (const it of indicators) m[it.code] = it.name;
    m.ProNoteA02 ||= "病程记录";
    m.DisNote01 ||= "患者诊断";
    m.FstDisB01 ||= "初步诊断";
    m.ProNodeA03 ||= "会诊记录";
    return m;
  }, [canonicalFields, indicators]);

  const loadTerms = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({
        limit: String(pageSize),
        offset: String((page - 1) * pageSize)
      });
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      if (opFilter) qs.set("operator_type", opFilter);
      const res = await apiFetch<{ total: number; items: RuleTermItem[] }>(`/api/v1/rules/terms?${qs.toString()}`);
      setItems(res.items || []);
      setTotal(res.total || 0);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载复用词条库失败", true);
    } finally {
      setLoading(false);
    }
  }, [page, keyword, opFilter, onNotify]);

  useEffect(() => {
    void loadTerms();
  }, [loadTerms]);

  const handleSaveTerm = async () => {
    if (!editModal?.feature_name?.trim()) {
      onNotify("请输入词条名称", true);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        feature_code: editModal.feature_code || undefined,
        term_code: editModal.term_code || undefined,
        feature_name: editModal.feature_name.trim(),
        operator_type: editModal.operator_type || "等于",
        pattern_expr: editModal.pattern_expr || "",
        builtin_name: editModal.operator_type === "自定义" ? editModal.builtin_name || "RatioLimitOperator" : null,
        std_item: editModal.std_item || "",
        limit_mode: editModal.limit_mode || "2",
        is_agg: Boolean(editModal.is_agg),
        is_merge: Boolean(editModal.is_merge),
        include_start: editModal.include_start !== false,
        include_end: editModal.include_end !== false,
        negated: Boolean(editModal.negated),
        ok_msg: editModal.ok_msg || "",
        fail_msg: editModal.fail_msg || "",
        is_active: editModal.is_active !== false
      };
      let saved: RuleTermItem;
      if (editModal.id) {
        saved = await apiFetch<RuleTermItem>(`/api/v1/rules/terms/${editModal.id}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        const refs = await apiFetch<{ total: number }>(`/api/v1/rules/terms/${editModal.id}/references`);
        if (refs.total > 0) {
          setSyncPromptTerm({ id: saved.id, name: saved.feature_name, count: refs.total });
        }
        onNotify(`词条「${saved.feature_name}」已保存`);
      } else {
        saved = await apiFetch<RuleTermItem>("/api/v1/rules/terms", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        onNotify(`已新建词条「${saved.feature_name}」`);
      }
      setEditModal(null);
      await loadTerms();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存词条失败", true);
    } finally {
      setSaving(false);
    }
  };

  const handleSyncTerm = async (termId: number, name: string) => {
    try {
      const res = await apiFetch<{ updated_rules: number; snapshot_version: number }>(
        `/api/v1/rules/terms/${termId}/sync`,
        { method: "POST" }
      );
      onNotify(`已将词条「${name}」同步更新至 ${res.updated_rules} 条规则并热刷新引擎 (v${res.snapshot_version})`);
      setSyncPromptTerm(null);
      await loadTerms();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "同步词条失败", true);
    }
  };

  const openRefs = async (term: RuleTermItem) => {
    try {
      const res = await apiFetch<{ items: RefRuleRow[] }>(`/api/v1/rules/terms/${term.id}/references`);
      setRefsModal({ term, rules: res.items || [] });
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "查询引用规则失败", true);
    }
  };

  const handleDelete = async (term: RuleTermItem) => {
    try {
      const res = await apiFetch<{ deleted: boolean; disabled: boolean; reason?: string }>(
        `/api/v1/rules/terms/${term.id}`,
        { method: "DELETE" }
      );
      onNotify(res.disabled ? res.reason || "词条已自动停用" : `已删除词条「${term.feature_name}」`);
      await loadTerms();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除词条失败", true);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {syncPromptTerm && (
        <div
          className="card"
          style={{
            padding: "10px 14px",
            background: "#fffbeb",
            borderColor: "#fcd34d",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10
          }}
        >
          <span style={{ fontSize: 13, color: "#92400e" }}>
            词条「<strong>{syncPromptTerm.name}</strong>」当前被 <strong>{syncPromptTerm.count}</strong> 条规则引用，是否立即同步更新全部规则并刷新引擎？
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSyncTerm(syncPromptTerm.id, syncPromptTerm.name)}>
              <RefreshCw size={12} /> 一键同步全部规则
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setSyncPromptTerm(null)}>稍后处理</button>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ position: "relative" }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "#94a3b8" }} />
              <input
                className="input"
                value={keyword}
                onChange={(e) => {
                  setKeyword(e.target.value);
                  setPage(1);
                }}
                placeholder="搜索词条名称、编码或正则..."
                style={{ width: 250, paddingLeft: 28 }}
              />
            </div>
            <div className="rs-chip-row">
              {TERM_OP_CHIPS.map((c) => (
                <button
                  key={c.k || "all"}
                  type="button"
                  className={`rs-chip ${opFilter === c.k ? "active" : ""}`}
                  onClick={() => {
                    setOpFilter(c.k);
                    setPage(1);
                  }}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setEditModal({ ...EMPTY_TERM })}>
            <Plus size={13} /> 新增词条
          </button>
        </div>

        <div style={{ border: "1px solid var(--border)", borderRadius: 10, overflow: "hidden" }}>
          <table className="table" style={{ width: "100%", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th style={{ width: 120 }}>词条编码</th>
                <th style={{ width: 210 }}>词条名称</th>
                <th style={{ width: 85 }}>算子</th>
                <th style={{ width: 115 }}>校验数据项</th>
                <th>表达式 / 目标值</th>
                <th style={{ width: 95 }}>引用规则</th>
                <th style={{ width: 65 }}>状态</th>
                <th style={{ width: 110 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={8} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>加载中...</td></tr>
              )}
              {!loading &&
                items.map((t) => (
                  <tr key={t.id}>
                    <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11.5 }}>{t.term_code}</td>
                    <td><strong>{t.feature_name}</strong></td>
                    <td>
                      <span className={`pill ${t.operator_type === "正则" || t.operator_type === "诊断" ? "pill-purple" : "pill-blue"}`} style={{ fontSize: 10.5 }}>
                        {t.operator_type}
                      </span>
                    </td>
                    <td>{fieldLabelMap[t.std_item] || t.std_item || "-"}</td>
                    <td
                      style={{ maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontFamily: "ui-monospace, Consolas, monospace", fontSize: 11.5 }}
                      title={t.pattern_expr}
                    >
                      {t.pattern_expr || "-"}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{ padding: "2px 8px", fontSize: 11, background: "#eff6ff", borderColor: "#bfdbfe", color: "#1d4ed8" }}
                        onClick={() => void openRefs(t)}
                      >
                        {t.ref_rule_count} 条 ▸
                      </button>
                    </td>
                    <td>
                      <span className={`pill ${t.is_active ? "pill-green" : "pill-gray"}`} style={{ fontSize: 10 }}>
                        {t.is_active ? "启用" : "停用"}
                      </span>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 4 }}>
                        <button type="button" className="btn btn-sm" style={{ padding: "2px 6px" }} onClick={() => setEditModal({ ...t })} title="编辑">
                          <Edit3 size={12} />
                        </button>
                        <button type="button" className="btn btn-sm" style={{ padding: "2px 6px" }} onClick={() => void handleSyncTerm(t.id, t.feature_name)} title="同步到引用规则">
                          <RefreshCw size={12} />
                        </button>
                        <button type="button" className="btn btn-sm" style={{ padding: "2px 6px", color: "#dc2626" }} onClick={() => void handleDelete(t)} title="删除/停用">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              {!loading && items.length === 0 && (
                <tr><td colSpan={8} style={{ textAlign: "center", padding: 20, color: "var(--text-muted)" }}>无匹配词条</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12 }}>
          <span style={{ color: "var(--text-muted)" }}>第 {page} / {totalPages} 页（共 {total} 条可复用词条）</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft size={13} /> 上页
            </button>
            <button type="button" className="btn btn-sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              下页 <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      {editModal && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={() => setEditModal(null)}
        >
          <div
            className="card"
            style={{ width: 620, maxWidth: "92vw", padding: 18, display: "flex", flexDirection: "column", gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <strong style={{ fontSize: 15 }}>{editModal.id ? "编辑复用词条" : "新建复用词条"}</strong>
            <div style={{ display: "grid", gridTemplateColumns: "160px 1fr", gap: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>词条编码</div>
                <input
                  className="input"
                  value={editModal.term_code || ""}
                  disabled={Boolean(editModal.id)}
                  onChange={(e) => setEditModal({ ...editModal, term_code: e.target.value })}
                  placeholder="留空自动生成"
                />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>词条名称 *</div>
                <input
                  className="input"
                  value={editModal.feature_name || ""}
                  onChange={(e) => setEditModal({ ...editModal, feature_name: e.target.value })}
                />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>算子类型</div>
                <select
                  className="select"
                  value={editModal.operator_type || "正则"}
                  onChange={(e) => setEditModal({ ...editModal, operator_type: e.target.value })}
                >
                  {TERM_OPS.map((op) => (
                    <option key={op} value={op}>{op}</option>
                  ))}
                </select>
              </div>
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "var(--text-muted)" }}>
                  <span>绑定数据项（{indicators.length > 0 ? `${indicators.length} 项可选` : "标准字段"}）</span>
                  {onOpenIndicators && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditModal(null);
                        onOpenIndicators();
                      }}
                      style={{ border: 0, background: "transparent", color: "#2563eb", fontSize: 11, cursor: "pointer", padding: 0 }}
                    >
                      管理指标字典 →
                    </button>
                  )}
                </div>
                <input
                  className="input"
                  list="vigil-std-fields-v3"
                  value={editModal.std_item || ""}
                  onChange={(e) => setEditModal({ ...editModal, std_item: e.target.value })}
                  placeholder="搜索中文名或变量码，如 ADosedDay / ProNoteA02"
                />
                <datalist id="vigil-std-fields-v3">
                  {indicators.length > 0
                    ? indicators.map((it) => {
                        const cs = it.connection_status === "native" ? "原生" : it.connection_status === "configured" ? "已配通" : "待配置";
                        return (
                          <option key={it.code} value={it.code}>
                            {it.name} · {it.category} ({cs})
                          </option>
                        );
                      })
                    : canonicalFields.map((f) => (
                        <option key={f.code} value={f.code}>{f.name}</option>
                      ))}
                </datalist>
              </div>
            </div>

            {editModal.operator_type === "自定义" && (
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>原生公式家族</div>
                <select
                  className="select"
                  value={editModal.builtin_name || "RatioLimitOperator"}
                  onChange={(e) => setEditModal({ ...editModal, builtin_name: e.target.value })}
                >
                  {Array.from(new Set(builtins.map((b) => b.family))).map((fam) => (
                    <option key={fam} value={fam}>{fam}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>表达式 / 正则 / 目标值</div>
              <textarea
                className="textarea"
                rows={3}
                value={editModal.pattern_expr || ""}
                onChange={(e) => setEditModal({ ...editModal, pattern_expr: e.target.value })}
                style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12 }}
              />
            </div>

            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12 }}>
              <label><input type="checkbox" checked={Boolean(editModal.negated)} onChange={(e) => setEditModal({ ...editModal, negated: e.target.checked })} /> 取反</label>
              <label><input type="checkbox" checked={Boolean(editModal.is_agg)} onChange={(e) => setEditModal({ ...editModal, is_agg: e.target.checked })} /> 累计计算</label>
              <label><input type="checkbox" checked={Boolean(editModal.is_merge)} onChange={(e) => setEditModal({ ...editModal, is_merge: e.target.checked })} /> 合并计算</label>
              <label><input type="checkbox" checked={editModal.include_start !== false} onChange={(e) => setEditModal({ ...editModal, include_start: e.target.checked })} /> 含下界</label>
              <label><input type="checkbox" checked={editModal.include_end !== false} onChange={(e) => setEditModal({ ...editModal, include_end: e.target.checked })} /> 含上界</label>
              <label><input type="checkbox" checked={editModal.is_active !== false} onChange={(e) => setEditModal({ ...editModal, is_active: e.target.checked })} /> 启用</label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>合规通过提示</div>
                <input className="input" value={editModal.ok_msg || ""} onChange={(e) => setEditModal({ ...editModal, ok_msg: e.target.value })} />
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>违规失败提示</div>
                <input className="input" value={editModal.fail_msg || ""} onChange={(e) => setEditModal({ ...editModal, fail_msg: e.target.value })} />
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-sm" onClick={() => setEditModal(null)}>取消</button>
              <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSaveTerm()} disabled={saving}>
                {saving ? "保存中..." : "保存词条"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* References Modal */}
      {refsModal && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.42)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000 }}
          onClick={() => setRefsModal(null)}
        >
          <div
            className="card"
            style={{ width: 620, maxWidth: "92vw", maxHeight: "75vh", padding: 16, display: "flex", flexDirection: "column", gap: 10 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <strong>引用「{refsModal.term.feature_name}」的规则 ({refsModal.rules.length})</strong>
              <button type="button" onClick={() => setRefsModal(null)} style={{ border: 0, background: "transparent", cursor: "pointer", fontSize: 16 }}>✕</button>
            </div>
            <div style={{ overflowY: "auto", display: "flex", flexDirection: "column", gap: 6 }}>
              {refsModal.rules.map((r) => (
                <div
                  key={r.id}
                  onClick={() => {
                    setRefsModal(null);
                    onJumpToRule(r.id);
                  }}
                  style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "9px 11px", cursor: "pointer", display: "flex", justifyContent: "space-between", alignItems: "center" }}
                >
                  <div>
                    <strong style={{ fontSize: 12.5 }}>{r.rule_name}</strong>
                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                      {r.rule_code} · <span className={`pill ${severityMeta(r.severity).pill}`} style={{ fontSize: 9.5, padding: "0 5px" }}>{severityMeta(r.severity).label}</span>
                    </div>
                  </div>
                  <span style={{ color: "var(--primary)", fontWeight: 600, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
                    打开规则 <ExternalLink size={12} />
                  </span>
                </div>
              ))}
              {refsModal.rules.length === 0 && (
                <div style={{ textAlign: "center", padding: 18, color: "var(--text-muted)" }}>暂无规则引用此词条</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
