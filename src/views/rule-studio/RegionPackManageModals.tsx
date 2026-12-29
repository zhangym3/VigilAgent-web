import React, { useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ShieldAlert, Trash2, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  RULE_TIER_META,
  RegionPackDeleteCounts,
  RegionPackDeletePreview,
  RegionPackItem,
  RegionPackTier
} from "./ruleTypes";

export interface RegionPackFormModalProps {
  open: boolean;
  editingPack: RegionPackItem | null;
  packs: RegionPackItem[];
  presetTier?: RegionPackTier;
  presetParentPackCode?: string;
  onClose: () => void;
  onSaved: (pack: RegionPackItem, isEdit: boolean) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const RegionPackFormModal: React.FC<RegionPackFormModalProps> = ({
  open,
  editingPack,
  packs,
  presetTier = "province",
  presetParentPackCode = "",
  onClose,
  onSaved,
  onNotify
}) => {
  const [pfCode, setPfCode] = useState("");
  const [pfName, setPfName] = useState("");
  const [pfTier, setPfTier] = useState<RegionPackTier>("province");
  const [pfAdmdvs, setPfAdmdvs] = useState("");
  const [pfParent, setPfParent] = useState("");
  const [pfDrg, setPfDrg] = useState("");
  const [pfSortOrder, setPfSortOrder] = useState("100");
  const [pfDesc, setPfDesc] = useState("");
  const [pfStatus, setPfStatus] = useState<"active" | "archived">("active");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingPack) {
      setPfCode(editingPack.pack_code);
      setPfName(editingPack.pack_name);
      setPfTier(editingPack.tier);
      setPfAdmdvs(editingPack.admdvs || "");
      setPfParent(editingPack.parent_pack_code || "");
      setPfDrg(editingPack.default_drg_version || "");
      setPfSortOrder(String(editingPack.sort_order ?? 100));
      setPfDesc(editingPack.description || "");
      setPfStatus(editingPack.status);
    } else {
      setPfCode("");
      setPfName("");
      setPfTier(presetTier);
      setPfAdmdvs("");
      setPfParent(presetTier === "city" ? presetParentPackCode : "");
      setPfDrg("");
      setPfSortOrder("100");
      setPfDesc("");
      setPfStatus("active");
    }
  }, [open, editingPack, presetTier, presetParentPackCode]);

  const provinceOptions = useMemo(
    () =>
      packs.filter(
        (p) => p.tier === "province" && p.pack_code !== editingPack?.pack_code
      ),
    [packs, editingPack]
  );

  const canChangeTier = useMemo(() => {
    if (!editingPack) return true;
    return (
      !editingPack.is_active &&
      (editingPack.rule_count ?? 0) === 0 &&
      (editingPack.group_count ?? 0) === 0 &&
      (editingPack.pack_policy_count ?? 0) === 0 &&
      (editingPack.child_pack_count ?? 0) === 0
    );
  }, [editingPack]);

  if (!open) return null;

  const handleSave = async () => {
    const cleanName = pfName.trim();
    const cleanCode = pfCode.trim().toUpperCase();
    if (!cleanName || (!editingPack && !cleanCode)) {
      onNotify("请填写地区包编码与名称", true);
      return;
    }
    const parsedSort = Number.parseInt(pfSortOrder, 10);
    const sortOrder = Number.isFinite(parsedSort)
      ? Math.min(99999, Math.max(0, parsedSort))
      : 100;

    setSaving(true);
    try {
      if (editingPack) {
        const res = await apiFetch<{ ok: boolean; pack: RegionPackItem }>(
          `/api/v1/rules/region-packs/${encodeURIComponent(editingPack.pack_code)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              pack_name: cleanName,
              ...(canChangeTier && pfTier !== editingPack.tier ? { tier: pfTier } : {}),
              admdvs: pfAdmdvs.trim(),
              parent_pack_code:
                pfTier === "city" ? pfParent.trim().toUpperCase() || null : null,
              default_drg_version: pfDrg.trim() || null,
              description: pfDesc.trim(),
              status: pfStatus,
              sort_order: sortOrder
            })
          }
        );
        onNotify(`已更新地区包「${cleanName}」`);
        onSaved(res.pack, true);
      } else {
        const res = await apiFetch<{ ok: boolean; pack: RegionPackItem }>(
          "/api/v1/rules/region-packs",
          {
            method: "POST",
            body: JSON.stringify({
              pack_code: cleanCode,
              pack_name: cleanName,
              tier: pfTier,
              admdvs: pfAdmdvs.trim(),
              parent_pack_code:
                pfTier === "city" ? pfParent.trim().toUpperCase() || null : null,
              default_drg_version: pfDrg.trim() || null,
              description: pfDesc.trim(),
              status: pfStatus,
              sort_order: sortOrder
            })
          }
        );
        onNotify(`已新增地区包「${cleanName}」`);
        onSaved(res.pack, false);
      }
      onClose();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存地区包失败", true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ width: "min(540px, 95vw)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12
          }}
        >
          <strong style={{ fontSize: 15 }}>
            {editingPack
              ? `编辑规则包：${editingPack.pack_code}`
              : "新增省/市地区规则包"}
          </strong>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>包编码 *</span>
            <input
              className="input"
              style={{ fontFamily: "ui-monospace, Consolas, monospace" }}
              disabled={Boolean(editingPack)}
              value={pfCode}
              onChange={(e) => setPfCode(e.target.value.toUpperCase())}
              placeholder="如 JL_JILIN_DRG"
            />
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>
              层级 *
              {editingPack && !canChangeTier && (
                <span style={{ fontWeight: 400, color: "#64748B", marginLeft: 4 }}>
                  （已关联资产，不可变更）
                </span>
              )}
            </span>
            <select
              className="select"
              disabled={Boolean(editingPack) && !canChangeTier}
              value={pfTier}
              onChange={(e) => {
                const nt = e.target.value as RegionPackTier;
                setPfTier(nt);
                if (nt === "province") setPfParent("");
              }}
            >
              <option value="province">省份层</option>
              <option value="city">地市/统筹区层</option>
            </select>
          </label>

          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              fontSize: 12,
              gridColumn: "1 / -1"
            }}
          >
            <span style={{ fontWeight: 600 }}>包名称 *</span>
            <input
              className="input"
              value={pfName}
              onChange={(e) => setPfName(e.target.value)}
              placeholder="如 吉林·吉林市"
            />
          </label>

          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              fontSize: 12,
              gridColumn: pfTier === "province" ? "1 / -1" : "auto"
            }}
          >
            <span style={{ fontWeight: 600 }}>医保行政区划码 admdvs</span>
            <input
              className="input"
              style={{ fontFamily: "ui-monospace, Consolas, monospace" }}
              value={pfAdmdvs}
              onChange={(e) => setPfAdmdvs(e.target.value)}
              placeholder="如 220200"
            />
          </label>

          {pfTier === "city" && (
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>所属省包（可选）</span>
              <select
                className="select"
                value={pfParent}
                onChange={(e) => setPfParent(e.target.value)}
              >
                <option value="">不挂靠省包</option>
                {provinceOptions.map((pr) => (
                  <option key={pr.pack_code} value={pr.pack_code}>
                    {pr.pack_name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>推荐配套 DRG/DIP 版本</span>
            <input
              className="input"
              value={pfDrg}
              onChange={(e) => setPfDrg(e.target.value)}
              placeholder="如 JL_CC_DRG_20"
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>排序权重（越小越靠前）</span>
            <input
              className="input"
              type="number"
              min={0}
              max={99999}
              value={pfSortOrder}
              onChange={(e) => setPfSortOrder(e.target.value)}
            />
          </label>

          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              fontSize: 12,
              gridColumn: "1 / -1"
            }}
          >
            <span style={{ fontWeight: 600 }}>
              包状态
              {editingPack?.is_active && (
                <span style={{ fontWeight: 400, color: "#B45309", marginLeft: 6 }}>
                  当前激活生效中，归档前须先在生效栈中停用
                </span>
              )}
            </span>
            <select
              className="select"
              value={pfStatus}
              onChange={(e) => setPfStatus(e.target.value as "active" | "archived")}
            >
              <option value="active">启用</option>
              <option value="archived" disabled={Boolean(editingPack?.is_active)}>
                归档（不可新激活）
              </option>
            </select>
          </label>

          <label
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
              fontSize: 12,
              gridColumn: "1 / -1"
            }}
          >
            <span style={{ fontWeight: 600 }}>说明</span>
            <textarea
              className="input"
              rows={2}
              value={pfDesc}
              onChange={(e) => setPfDesc(e.target.value)}
              placeholder="适用政策文号、口径说明..."
            />
          </label>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={saving}
            onClick={() => void handleSave()}
          >
            {saving ? "保存中..." : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
};

export interface RegionPackDeleteConfirmModalProps {
  pack: RegionPackItem | null;
  onClose: () => void;
  onDeleted: (res: {
    deleted: string;
    snapshot_version: number;
    deleted_counts: RegionPackDeleteCounts;
  }) => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const RegionPackDeleteConfirmModal: React.FC<RegionPackDeleteConfirmModalProps> = ({
  pack,
  onClose,
  onDeleted,
  onNotify
}) => {
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<RegionPackDeletePreview | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [confirmInput, setConfirmInput] = useState("");
  const [confirmReason, setConfirmReason] = useState("");
  const [cascadeAck, setCascadeAck] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!pack) {
      setPreview(null);
      setLoadErr("");
      setConfirmInput("");
      setConfirmReason("");
      setCascadeAck(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadErr("");
    setPreview(null);
    setConfirmInput("");
    setConfirmReason("");
    setCascadeAck(false);

    apiFetch<RegionPackDeletePreview>(
      `/api/v1/rules/region-packs/${encodeURIComponent(pack.pack_code)}/delete-preview`
    )
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((e) => {
        if (!cancelled) {
          setLoadErr(e instanceof Error ? e.message : "加载删除影响范围失败");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pack]);

  if (!pack) return null;

  const expectedCode = (preview?.required_confirm_code || pack.pack_code).trim().toUpperCase();
  const codeMatched = confirmInput.trim().toUpperCase() === expectedCode;
  const hasAssets = Boolean(preview?.has_assets);
  const reasonOk = !hasAssets || confirmReason.trim().length >= 2;
  const cascadeOk = !hasAssets || cascadeAck;
  const canSubmit =
    !loading &&
    !deleting &&
    !loadErr &&
    Boolean(preview?.can_delete) &&
    codeMatched &&
    cascadeOk &&
    reasonOk;

  const handleConfirmDelete = async () => {
    if (!canSubmit) return;
    setDeleting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        deleted: string;
        snapshot_version: number;
        deleted_counts: RegionPackDeleteCounts;
      }>(`/api/v1/rules/region-packs/${encodeURIComponent(pack.pack_code)}`, {
        method: "DELETE",
        body: JSON.stringify({
          confirm_pack_code: confirmInput.trim().toUpperCase(),
          confirm_reason: confirmReason.trim(),
          cascade_delete_assets: hasAssets ? cascadeAck : false
        })
      });
      onDeleted(res);
      onClose();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除规则包失败", true);
    } finally {
      setDeleting(false);
    }
  };

  const tierMeta = RULE_TIER_META[pack.tier] || RULE_TIER_META.province;

  return (
    <div className="modal-backdrop" onClick={() => !deleting && onClose()}>
      <div
        className="modal-box"
        style={{
          width: "min(600px, 96vw)",
          border: "1px solid #FECACA",
          boxShadow: "0 20px 48px rgba(153, 27, 27, 0.16)"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Red Danger Header */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            gap: 10,
            padding: "10px 12px",
            marginBottom: 12,
            borderRadius: 10,
            background: "#FEF2F2",
            border: "1px solid #FECACA"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 34,
                height: 34,
                borderRadius: 8,
                background: "#FEE2E2",
                color: "#DC2626",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              <AlertTriangle size={18} />
            </div>
            <div>
              <strong style={{ fontSize: 15, color: "#991B1B" }}>
                高危操作 · 删除地区规则包（需特殊确认）
              </strong>
              <div style={{ fontSize: 12, color: "#B91C1C", marginTop: 2 }}>
                此操作将永久移除规则包注册项{hasAssets ? "及其专属规则、分组与驱动参数" : ""}，且不可撤销。
              </div>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            disabled={deleting}
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        {/* Target Pack Identity */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 8,
            padding: "8px 12px",
            borderRadius: 8,
            background: "#F8FAFC",
            border: "1px solid #E2E8F0",
            marginBottom: 12,
            fontSize: 12.5
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span
              className="pill"
              style={{
                fontSize: 10.5,
                background: tierMeta.bg,
                color: tierMeta.color,
                border: `1px solid ${tierMeta.border}`
              }}
            >
              {tierMeta.shortLabel}
            </span>
            <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {pack.pack_name}
            </strong>
          </div>
          <code
            style={{
              fontFamily: "ui-monospace, Consolas, monospace",
              fontWeight: 700,
              color: "#DC2626",
              background: "#FEF2F2",
              padding: "2px 8px",
              borderRadius: 6,
              border: "1px solid #FECACA",
              fontSize: 12
            }}
          >
            {pack.pack_code}
          </code>
        </div>

        {loading && (
          <div style={{ padding: "24px 0", textAlign: "center", color: "#64748B", fontSize: 12.5 }}>
            正在评估删除影响范围...
          </div>
        )}

        {loadErr && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 8,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#DC2626",
              fontSize: 12.5,
              marginBottom: 12
            }}
          >
            {loadErr}
          </div>
        )}

        {preview && !loading && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Blast radius metrics */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>归属规则 / 绑定</div>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 800, color: preview.rule_count > 0 ? "#DC2626" : "#0F172A", marginTop: 2 }}>
                  {preview.rule_count}
                  <span style={{ fontSize: 11, fontWeight: 500, color: "#64748B", marginLeft: 4 }}>
                    ({preview.binding_count} 绑定)
                  </span>
                </div>
                {preview.verified_rule_count > 0 && (
                  <div style={{ fontSize: 10.5, color: "#B91C1C" }}>含已发布 {preview.verified_rule_count} 条</div>
                )}
              </div>

              <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>专项分组 / 明细</div>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 800, color: preview.group_member_count > 0 ? "#DC2626" : "#0F172A", marginTop: 2 }}>
                  {preview.group_count}
                  <span style={{ fontSize: 11, fontWeight: 500, color: "#64748B", marginLeft: 4 }}>
                    ({preview.group_member_count} 条)
                  </span>
                </div>
              </div>

              <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>包级驱动参数</div>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 800, color: preview.pack_policy_count > 0 ? "#DC2626" : "#0F172A", marginTop: 2 }}>
                  {preview.pack_policy_count}
                  <span style={{ fontSize: 11, fontWeight: 500, color: "#64748B", marginLeft: 4 }}>项</span>
                </div>
              </div>

              <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid #E2E8F0", background: "#FFFFFF" }}>
                <div style={{ fontSize: 11, color: "#64748B" }}>下属地市包</div>
                <div className="tabular" style={{ fontSize: 16, fontWeight: 800, color: preview.child_packs.length > 0 ? "#DC2626" : "#0F172A", marginTop: 2 }}>
                  {preview.child_packs.length}
                  <span style={{ fontSize: 11, fontWeight: 500, color: "#64748B", marginLeft: 4 }}>个</span>
                </div>
              </div>
            </div>

            {preview.pack_policy_keys.length > 0 && (
              <div style={{ fontSize: 11.5, color: "#475569", background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "6px 10px" }}>
                <strong>将移除的包级驱动参数（PACK:{pack.pack_code}）：</strong>
                <span style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                  {preview.pack_policy_keys.join("、")}
                </span>
              </div>
            )}

            {preview.sample_rules.length > 0 && (
              <div style={{ fontSize: 11.5, color: "#475569", background: "#FFFBEB", border: "1px solid #FDE68A", borderRadius: 8, padding: "8px 10px" }}>
                <strong style={{ color: "#92400E" }}>受影响规则示例（前 {preview.sample_rules.length} 条）：</strong>
                <div style={{ display: "flex", flexDirection: "column", gap: 3, marginTop: 4 }}>
                  {preview.sample_rules.map((sr) => (
                    <div key={sr.id} style={{ display: "flex", gap: 6, alignItems: "center" }}>
                      <code style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#92400E", fontSize: 11 }}>
                        {sr.rule_code}
                      </code>
                      <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {sr.rule_name}
                      </span>
                      <span className="pill pill-gray" style={{ fontSize: 10 }}>
                        {sr.status === "verified" ? "已发布" : sr.status === "draft" ? "草稿" : "已停用"}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Protection notice */}
            <div style={{ fontSize: 11.5, color: "#065F46", background: "#ECFDF5", border: "1px solid #A7F3D0", borderRadius: 8, padding: "7px 10px" }}>
              <strong>安全保护承诺：</strong>
              仅删除归属 <code>{pack.pack_code}</code> 的省/市级规则、分组与 <code>PACK:{pack.pack_code}</code> 驱动参数。
              <strong>国家层、本院层规则与分组，以及本院全局/科室策略（ALL / dept）绝不会被修改或删除。</strong>
            </div>

            {/* Hard blockers */}
            {preview.blockers.length > 0 && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#FEF2F2",
                  border: "1px solid #FCA5A5",
                  color: "#991B1B",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  fontSize: 12
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                  <ShieldAlert size={15} /> 当前存在 {preview.blockers.length} 项阻止删除的前置条件，请先处理：
                </div>
                {preview.blockers.map((b) => (
                  <div key={b.code} style={{ paddingLeft: 20 }}>
                    • {b.message}
                  </div>
                ))}
              </div>
            )}

            {/* Special confirmation controls */}
            {preview.can_delete && (
              <div
                style={{
                  padding: "12px",
                  borderRadius: 8,
                  background: "#FFF5F5",
                  border: "1px solid #FECACA",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10
                }}
              >
                {hasAssets && (
                  <label
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                      fontSize: 12,
                      color: "#991B1B",
                      fontWeight: 600,
                      cursor: "pointer"
                    }}
                  >
                    <input
                      type="checkbox"
                      style={{ marginTop: 2 }}
                      checked={cascadeAck}
                      onChange={(e) => setCascadeAck(e.target.checked)}
                    />
                    <span>
                      我已充分了解风险，确认一并级联永久删除该包下属的{" "}
                      <strong>{preview.rule_count}</strong> 条规则、
                      <strong>{preview.group_count}</strong> 组分组（
                      <strong>{preview.group_member_count}</strong> 条明细）及{" "}
                      <strong>{preview.pack_policy_count}</strong> 项包级驱动参数。
                    </span>
                  </label>
                )}

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600, color: "#7F1D1D" }}>
                    删除原因 {hasAssets ? "*（至少 2 个字，写入审计日志）" : "（可选，写入审计日志）"}
                  </span>
                  <input
                    className="input"
                    value={confirmReason}
                    onChange={(e) => setConfirmReason(e.target.value)}
                    placeholder="例如：旧版本废止 / 重复导入清理 / 切换统筹区..."
                  />
                </label>

                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600, color: "#7F1D1D", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span>
                      请输入规则包编码{" "}
                      <code
                        style={{
                          fontFamily: "ui-monospace, Consolas, monospace",
                          background: "#FEE2E2",
                          color: "#DC2626",
                          padding: "1px 6px",
                          borderRadius: 4
                        }}
                      >
                        {expectedCode}
                      </code>{" "}
                      完成特殊确认 *
                    </span>
                    {codeMatched && (
                      <span style={{ color: "#047857", display: "inline-flex", alignItems: "center", gap: 3, fontSize: 11.5 }}>
                        <CheckCircle2 size={13} /> 编码已匹配
                      </span>
                    )}
                  </span>
                  <input
                    className="input"
                    style={{
                      fontFamily: "ui-monospace, Consolas, monospace",
                      fontWeight: 600,
                      borderColor: confirmInput
                        ? codeMatched
                          ? "#10B981"
                          : "#F87171"
                        : "#FCA5A5"
                    }}
                    autoComplete="off"
                    value={confirmInput}
                    onChange={(e) => setConfirmInput(e.target.value)}
                    placeholder={`请输入 ${expectedCode}`}
                  />
                </label>
              </div>
            )}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <button
            type="button"
            className="btn btn-sm"
            disabled={deleting}
            onClick={onClose}
          >
            取消
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!canSubmit}
            onClick={() => void handleConfirmDelete()}
            style={{
              background: canSubmit ? "#DC2626" : "#FCA5A5",
              borderColor: canSubmit ? "#B91C1C" : "#FCA5A5",
              color: "#FFFFFF",
              fontWeight: 700,
              cursor: canSubmit ? "pointer" : "not-allowed"
            }}
          >
            <Trash2 size={13} />
            {deleting
              ? "正在删除..."
              : hasAssets
                ? "确认级联永久删除"
                : "确认永久删除"}
          </button>
        </div>
      </div>
    </div>
  );
};
