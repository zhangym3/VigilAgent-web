import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Edit3, Lock, Plus, Search, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CatalogTargetTypeItem,
  PILL_COLOR_OPTIONS
} from "./catalogTypes";

interface CatalogTypeManagerProps {
  refreshTick: number;
  onChanged: () => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
}

export const CatalogTypeManager: React.FC<CatalogTypeManagerProps> = ({
  refreshTick,
  onChanged,
  onMessage,
  onError
}) => {
  const [items, setItems] = useState<CatalogTargetTypeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [kw, setKw] = useState("");
  const [showInactive, setShowInactive] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogTargetTypeItem | null>(null);
  const [fCode, setFCode] = useState("");
  const [fLabel, setFLabel] = useState("");
  const [fShort, setFShort] = useState("");
  const [fPill, setFPill] = useState("pill-blue");
  const [fSort, setFSort] = useState("100");
  const [fDesc, setFDesc] = useState("");
  const [fActive, setFActive] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ total: number; items: CatalogTargetTypeItem[] }>(
        `/api/v1/catalog/catalog-types?include_inactive=${showInactive ? "true" : "false"}`
      );
      setItems(Array.isArray(res.items) ? res.items : []);
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载目录大类失败");
    } finally {
      setLoading(false);
    }
  }, [showInactive, onError]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  const filtered = useMemo(() => {
    const k = kw.trim().toLowerCase();
    if (!k) return items;
    return items.filter((it) =>
      `${it.code} ${it.label} ${it.short_label} ${it.description}`.toLowerCase().includes(k)
    );
  }, [items, kw]);

  const openCreate = () => {
    setEditing(null);
    setFCode("");
    setFLabel("");
    setFShort("");
    setFPill("pill-blue");
    setFSort("100");
    setFDesc("");
    setFActive(true);
    setModalOpen(true);
  };

  const openEdit = (it: CatalogTargetTypeItem) => {
    setEditing(it);
    setFCode(it.code);
    setFLabel(it.label);
    setFShort(it.short_label);
    setFPill(it.pill_cls || "pill-blue");
    setFSort(String(it.sort_order ?? 100));
    setFDesc(it.description || "");
    setFActive(it.is_active);
    setModalOpen(true);
  };

  const handleSave = async () => {
    const code = fCode.trim().toLowerCase();
    const label = fLabel.trim();
    if (!editing && !code) {
      onError("请填写大类编码（小写字母开头，如 blood / tcm_prep）");
      return;
    }
    if (!label) {
      onError("请填写显示名称");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await apiFetch(`/api/v1/catalog/catalog-types/${encodeURIComponent(editing.code)}`, {
          method: "PUT",
          body: JSON.stringify({
            label,
            short_label: fShort.trim() || label.slice(0, 8),
            pill_cls: fPill,
            sort_order: Number(fSort) || 100,
            description: fDesc.trim(),
            is_active: editing.is_builtin ? true : fActive
          })
        });
        onMessage(`已更新目录大类「${label}」`);
      } else {
        await apiFetch("/api/v1/catalog/catalog-types", {
          method: "POST",
          body: JSON.stringify({
            code,
            label,
            short_label: fShort.trim() || label.slice(0, 8),
            pill_cls: fPill,
            sort_order: Number(fSort) || 100,
            description: fDesc.trim(),
            is_active: fActive
          })
        });
        onMessage(`已新增目录大类「${label} (${code})」`);
      }
      setModalOpen(false);
      await loadList();
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存目录大类失败");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (it: CatalogTargetTypeItem) => {
    if (it.is_builtin) {
      onError(`内置国标大类「${it.code}」受保护，禁止停用`);
      return;
    }
    try {
      await apiFetch(`/api/v1/catalog/catalog-types/${encodeURIComponent(it.code)}`, {
        method: "PUT",
        body: JSON.stringify({ is_active: !it.is_active })
      });
      onMessage(`${!it.is_active ? "已启用" : "已停用"}目录大类「${it.label}」`);
      await loadList();
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "切换状态失败");
    }
  };

  const handleDelete = async (it: CatalogTargetTypeItem) => {
    if (it.is_builtin) {
      onError(`内置国标大类「${it.code}」禁止删除`);
      return;
    }
    if (!window.confirm(`确认删除自定义目录大类「${it.label} (${it.code})」？`)) return;
    try {
      await apiFetch(`/api/v1/catalog/catalog-types/${encodeURIComponent(it.code)}`, {
        method: "DELETE"
      });
      onMessage(`已删除目录大类「${it.label}」`);
      await loadList();
      onChanged();
    } catch (e) {
      onError(e instanceof Error ? e.message : "删除失败（若已有引用数据请改为停用）");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Banner */}
      <div className="card tricode-banner">
        <div>
          <strong style={{ fontSize: 14.5 }}>目录大类（目标大类）维护</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            统一维护贯标与目录中心的顶层大类。内置 5 项国标大类可改名称/色系/排序（不可删停）；新增自定义大类将自动同步至智能对码、标准库、院内目录与统一导入。
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ position: "relative" }}>
            <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "#94A3B8" }} />
            <input
              className="input"
              style={{ paddingLeft: 28, height: 31, width: 190, fontSize: 12 }}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              placeholder="搜编码 / 名称 / 说明..."
            />
          </div>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
            />
            显示已停用
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={13} /> 新增目录大类
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="va-table">
          <thead>
            <tr>
              <th style={{ width: 64 }}>排序</th>
              <th style={{ width: 130 }}>大类编码</th>
              <th>显示名称与说明</th>
              <th style={{ width: 96 }}>徽章预览</th>
              <th style={{ width: 96 }}>来源</th>
              <th style={{ width: 200 }}>关联数据（标准/映射/分类）</th>
              <th style={{ width: 80, textAlign: "center" }}>状态</th>
              <th style={{ width: 130, textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((it) => {
              const refTotal = (it.std_item_count || 0) + (it.mapping_count || 0) + (it.category_count || 0);
              return (
                <tr key={it.code} style={{ opacity: it.is_active ? 1 : 0.6 }}>
                  <td className="tabular" style={{ fontWeight: 600 }}>{it.sort_order}</td>
                  <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, color: "#0F172A" }}>
                    {it.code}
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{it.label}</div>
                    <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 2 }}>{it.description || "—"}</div>
                  </td>
                  <td>
                    <span className={`pill ${it.pill_cls || "pill-gray"}`}>{it.short_label || it.label}</span>
                  </td>
                  <td>
                    {it.is_builtin ? (
                      <span className="pill pill-gray" style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11 }}>
                        <Lock size={10} /> 内置国标
                      </span>
                    ) : (
                      <span className="pill pill-blue" style={{ fontSize: 11 }}>自定义</span>
                    )}
                  </td>
                  <td className="tabular" style={{ fontSize: 12, color: "#475569" }}>
                    {(it.std_item_count || 0).toLocaleString()} / {(it.mapping_count || 0).toLocaleString()} / {(it.category_count || 0).toLocaleString()}
                  </td>
                  <td style={{ textAlign: "center" }}>
                    <button
                      type="button"
                      className={`va-toggle ${it.is_active ? "on" : ""}`}
                      style={{ "--t-color": "#0891B2", transform: "scale(0.84)" } as React.CSSProperties}
                      disabled={it.is_builtin}
                      onClick={() => void handleToggle(it)}
                      title={it.is_builtin ? "内置国标大类不可停用" : it.is_active ? "点击停用" : "点击启用"}
                    />
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div style={{ display: "inline-flex", gap: 6 }}>
                      <button type="button" className="btn btn-sm" style={{ padding: "2px 8px", fontSize: 11.5 }} onClick={() => openEdit(it)}>
                        <Edit3 size={11} /> 编辑
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        style={{
                          padding: "2px 8px",
                          fontSize: 11.5,
                          color: it.is_builtin || refTotal > 0 ? "#94A3B8" : "#DC2626",
                          borderColor: it.is_builtin || refTotal > 0 ? "#E2E8F0" : "#FECACA"
                        }}
                        disabled={it.is_builtin}
                        title={
                          it.is_builtin
                            ? "内置国标大类禁止删除"
                            : refTotal > 0
                            ? "已有引用数据，删除将被拦截，建议改为停用"
                            : "删除该自定义大类"
                        }
                        onClick={() => void handleDelete(it)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!loading && filtered.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: 32, textAlign: "center", color: "#64748B" }}>
                  未找到匹配的目录大类
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-box" style={{ width: "min(520px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <strong style={{ fontSize: 15 }}>
                {editing ? `编辑目录大类「${editing.code}」` : "新增自定义目录大类"}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>大类编码 (code) *</span>
                <input
                  className="input"
                  style={{ fontFamily: "ui-monospace, monospace" }}
                  disabled={Boolean(editing)}
                  value={fCode}
                  onChange={(e) => setFCode(e.target.value)}
                  placeholder="如 blood / tcm_prep / lab"
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>排序号</span>
                <input
                  className="input"
                  type="number"
                  min={0}
                  max={9999}
                  value={fSort}
                  onChange={(e) => setFSort(e.target.value)}
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>显示名称 *</span>
                <input
                  className="input"
                  value={fLabel}
                  onChange={(e) => setFLabel(e.target.value)}
                  placeholder="如 血液制品 (blood)"
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>徽章简称</span>
                <input
                  className="input"
                  value={fShort}
                  onChange={(e) => setFShort(e.target.value)}
                  placeholder="如 血制品"
                />
              </label>

              <div style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>徽章色系</span>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {PILL_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setFPill(c.value)}
                      style={{
                        border: fPill === c.value ? "2px solid #0F172A" : "1px solid #E2E8F0",
                        borderRadius: 999,
                        padding: "3px 6px",
                        background: "#FFFFFF",
                        cursor: "pointer"
                      }}
                    >
                      <span className={`pill ${c.value}`}>{c.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <label style={{ gridColumn: "1 / -1", display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>说明备注</span>
                <input
                  className="input"
                  value={fDesc}
                  onChange={(e) => setFDesc(e.target.value)}
                  placeholder="简要说明适用目录范围..."
                />
              </label>

              {!editing?.is_builtin && (
                <label style={{ gridColumn: "1 / -1", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
                  <input type="checkbox" checked={fActive} onChange={(e) => setFActive(e.target.checked)} />
                  立即启用该目录大类
                </label>
              )}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>取消</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleSave()}>
                {saving ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
