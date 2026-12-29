import React, { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, Edit3, Plus, Save, Trash2 } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  RegionPackDeleteConfirmModal,
  RegionPackFormModal
} from "./RegionPackManageModals";
import {
  ActiveRegionPackEntry,
  ActiveRegionPacksSummary,
  RULE_TIER_META,
  RegionPackItem,
  RegionPackTier
} from "./ruleTypes";

interface RegionPacksPanelProps {
  onNotify: (msg: string, isErr?: boolean) => void;
  onSnapshotVersion?: (v: number) => void;
}

export const RegionPacksPanel: React.FC<RegionPacksPanelProps> = ({
  onNotify,
  onSnapshotVersion
}) => {
  const [packs, setPacks] = useState<RegionPackItem[]>([]);
  const [tierSummary, setTierSummary] = useState<
    Record<string, { total: number; verified: number; group_count: number }>
  >({});
  const [provStack, setProvStack] = useState<ActiveRegionPackEntry[]>([]);
  const [cityStack, setCityStack] = useState<ActiveRegionPackEntry[]>([]);
  const [legacyPolicy, setLegacyPolicy] = useState("treat_as_national");
  const [inheritPrimary, setInheritPrimary] = useState(true);
  const [inheritSource, setInheritSource] = useState("self");
  const [hospitalAdmdvs, setHospitalAdmdvs] = useState("");
  const [updatedReason, setUpdatedReason] = useState("");
  const [overriddenCount, setOverriddenCount] = useState(0);
  const [drgHints, setDrgHints] = useState<
    Array<{ pack_code: string; pack_name: string; default_drg_version: string }>
  >([]);
  const [cityProvFilter, setCityProvFilter] = useState<string>("__selected__");
  const [busy, setBusy] = useState("");

  // Pack CRUD inline form
  const [crudOpen, setCrudOpen] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newTier, setNewTier] = useState<RegionPackTier>("city");
  const [newAdmdvs, setNewAdmdvs] = useState("");
  const [newParent, setNewParent] = useState("");
  const [newDrg, setNewDrg] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [editingPack, setEditingPack] = useState<RegionPackItem | null>(null);
  const [deletingPack, setDeletingPack] = useState<RegionPackItem | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, aRes] = await Promise.all([
        apiFetch<{
          packs: RegionPackItem[];
          tier_summary: Record<string, { total: number; verified: number; group_count: number }>;
        }>("/api/v1/rules/region-packs"),
        apiFetch<ActiveRegionPacksSummary>("/api/v1/rules/region-packs/active")
      ]);
      setPacks(pRes.packs || []);
      setTierSummary(pRes.tier_summary || {});
      setProvStack(aRes.province_packs || []);
      setCityStack(aRes.city_packs || []);
      setLegacyPolicy(aRes.legacy_untagged_policy || "treat_as_national");
      setInheritPrimary(aRes.inherit_from_primary ?? true);
      setInheritSource(aRes.inheritance_source || "self");
      setHospitalAdmdvs(aRes.hospital_admdvs || "");
      setOverriddenCount(Object.keys(aRes.overridden_rule_codes || {}).length);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "加载地区规则包失败", true);
    }
  }, [onNotify]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const moveItem = (
    list: ActiveRegionPackEntry[],
    idx: number,
    dir: -1 | 1,
    setter: (next: ActiveRegionPackEntry[]) => void
  ) => {
    const target = idx + dir;
    if (target < 0 || target >= list.length) return;
    const copy = [...list];
    const tmp = copy[idx];
    copy[idx] = copy[target];
    copy[target] = tmp;
    setter(copy);
  };

  const toggleStackPack = (tier: RegionPackTier, pack: RegionPackItem) => {
    const cur = tier === "province" ? provStack : cityStack;
    const setter = tier === "province" ? setProvStack : setCityStack;
    if (cur.some((x) => x.pack_code === pack.pack_code)) {
      setter(cur.filter((x) => x.pack_code !== pack.pack_code));
    } else {
      setter([
        ...cur,
        {
          pack_code: pack.pack_code,
          pack_name: pack.pack_name,
          tier,
          admdvs: pack.admdvs || "",
          mode: "enforce"
        }
      ]);
    }
  };

  const saveActiveStack = async () => {
    setBusy("save_active");
    try {
      const res = await apiFetch<{
        snapshot_version: number;
        active_rule_count: number;
        overridden_rule_count: number;
        active_group_count: number;
        drg_version_hints: Array<{ pack_code: string; pack_name: string; default_drg_version: string }>;
      }>("/api/v1/rules/region-packs/active", {
        method: "PUT",
        body: JSON.stringify({
          province_packs: provStack.map((x) => ({ pack_code: x.pack_code, mode: "enforce" })),
          city_packs: cityStack.map((x) => ({ pack_code: x.pack_code, mode: "enforce" })),
          legacy_untagged_policy: legacyPolicy,
          inherit_from_primary: inheritPrimary,
          updated_reason: updatedReason.trim()
        })
      });
      setDrgHints(res.drg_version_hints || []);
      setOverriddenCount(res.overridden_rule_count || 0);
      onSnapshotVersion?.(res.snapshot_version);
      onNotify(
        `已切换四级生效栈 → 快照 v${res.snapshot_version}（生效规则 ${res.active_rule_count} 条，覆写抑制 ${res.overridden_rule_count} 条，生效分组 ${res.active_group_count} 组）`
      );
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "保存生效地区包失败", true);
    } finally {
      setBusy("");
    }
  };

  const createPack = async () => {
    if (!newCode.trim() || !newName.trim()) {
      onNotify("请填写地区包编码与名称", true);
      return;
    }
    setBusy("create_pack");
    try {
      await apiFetch("/api/v1/rules/region-packs", {
        method: "POST",
        body: JSON.stringify({
          pack_code: newCode.trim().toUpperCase(),
          pack_name: newName.trim(),
          tier: newTier,
          admdvs: newAdmdvs.trim(),
          parent_pack_code: newParent.trim().toUpperCase() || null,
          default_drg_version: newDrg.trim() || null,
          description: newDesc.trim()
        })
      });
      setNewCode("");
      setNewName("");
      setNewAdmdvs("");
      setNewParent("");
      setNewDrg("");
      setNewDesc("");
      setCrudOpen(false);
      onNotify("已新增地区规则包");
      await loadAll();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "新增地区包失败", true);
    } finally {
      setBusy("");
    }
  };

  const activeProvPacks = packs.filter((p) => p.tier === "province" && p.status === "active");
  const activeCityPacks = packs.filter((p) => p.tier === "city" && p.status === "active");
  const selectedProvCodes = new Set(provStack.map((x) => x.pack_code));
  const visibleCityPacks =
    selectedProvCodes.size > 0
      ? cityProvFilter === "__selected__"
        ? activeCityPacks.filter((c) => c.parent_pack_code && selectedProvCodes.has(c.parent_pack_code))
        : cityProvFilter && selectedProvCodes.has(cityProvFilter)
          ? activeCityPacks.filter((c) => c.parent_pack_code === cityProvFilter)
          : activeCityPacks
      : cityProvFilter && cityProvFilter !== "__selected__"
        ? activeCityPacks.filter((c) => c.parent_pack_code === cityProvFilter)
        : activeCityPacks;

  const renderStackRows = (
    tier: RegionPackTier,
    list: ActiveRegionPackEntry[],
    setter: (next: ActiveRegionPackEntry[]) => void
  ) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {list.length === 0 && (
        <div style={{ fontSize: 11.5, color: "var(--text-muted)", padding: "4px 2px" }}>
          未启用任何{tier === "province" ? "省级" : "地市/统筹区"}规则包
        </div>
      )}
      {list.map((item, idx) => {
        const meta = packs.find((p) => p.pack_code === item.pack_code);
        const totalCnt = meta?.rule_count ?? 0;
        const verifiedCnt = meta?.verified_rule_count ?? 0;
        const grpCnt = meta?.group_count ?? 0;
        return (
          <div
            key={item.pack_code}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "6px 10px",
              borderRadius: 8,
              border: `1px solid ${RULE_TIER_META[tier].border}`,
              background: RULE_TIER_META[tier].bg,
              fontSize: 12
            }}
          >
            <span className="tabular" style={{ fontWeight: 700, color: RULE_TIER_META[tier].color, width: 24 }}>
              #{idx + 1}
            </span>
            <span style={{ fontWeight: 700, flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {item.pack_name || item.pack_code}
              <span style={{ fontWeight: 400, color: "#64748B", marginLeft: 6, fontSize: 11 }}>
                {item.pack_code}
                {item.admdvs ? ` · ${item.admdvs}` : ""}
              </span>
            </span>
            <span
              className="tabular"
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: RULE_TIER_META[tier].color,
                background: "rgba(255,255,255,0.75)",
                border: `1px solid ${RULE_TIER_META[tier].border}`,
                borderRadius: 999,
                padding: "1px 8px",
                whiteSpace: "nowrap",
                flexShrink: 0
              }}
            >
              {totalCnt} 条（生效 {verifiedCnt}）{grpCnt > 0 ? ` · ${grpCnt} 组` : ""}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "0 5px", height: 24 }}
              disabled={idx === 0}
              onClick={() => moveItem(list, idx, -1, setter)}
              title="上移（降低覆盖优先级）"
            >
              <ArrowUp size={12} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "0 5px", height: 24 }}
              disabled={idx === list.length - 1}
              onClick={() => moveItem(list, idx, 1, setter)}
              title="下移（提高覆盖优先级）"
            >
              <ArrowDown size={12} />
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ padding: "0 5px", height: 24, color: "#DC2626" }}
              onClick={() => setter(list.filter((_, i) => i !== idx))}
              title="移出激活栈"
            >
              <Trash2 size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, gridColumn: "1 / -1" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <strong style={{ fontSize: 14.5 }}>规则四级分层与生效地区配置（国家 → 省份 → 地市 → 本院）</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            同层多包越靠下优先级越高；「本院层」永不被外部政策包升级覆盖。
            {hospitalAdmdvs && (
              <span style={{ marginLeft: 8, color: "#4338CA", fontWeight: 600 }}>
                本院统筹区：{hospitalAdmdvs}
              </span>
            )}
            {inheritSource === "primary" && (
              <span className="pill pill-indigo" style={{ marginLeft: 6, fontSize: 10 }}>继承总院</span>
            )}
          </div>
        </div>
        <button type="button" className="btn btn-sm" onClick={() => setCrudOpen((v) => !v)}>
          <Plus size={12} /> {crudOpen ? "收起包管理" : "管理/新增地区包"}
        </button>
      </div>

      {/* 4-tier ordered stack */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        {/* Tier 1: National */}
        <div style={{ padding: 10, borderRadius: 10, border: `1px solid ${RULE_TIER_META.national.border}`, background: RULE_TIER_META.national.bg }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: RULE_TIER_META.national.color }}>
            [1] 国家层 · 默认始终生效
          </div>
          <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>
            规则 {tierSummary.national?.total ?? 0} 条（生效 {tierSummary.national?.verified ?? 0}）· 分组 {tierSummary.national?.group_count ?? 0} 组
          </div>
        </div>

        {/* Tier 4: Hospital */}
        <div style={{ padding: 10, borderRadius: 10, border: `1px solid ${RULE_TIER_META.hospital.border}`, background: RULE_TIER_META.hospital.bg }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: RULE_TIER_META.hospital.color }}>
            [4] 本院层 · 本院独有始终生效
          </div>
          <div style={{ fontSize: 11.5, color: "#475569", marginTop: 3 }}>
            规则 {tierSummary.hospital?.total ?? 0} 条（生效 {tierSummary.hospital?.verified ?? 0}）· 分组 {tierSummary.hospital?.group_count ?? 0} 组 · 导出默认剥离
          </div>
        </div>
      </div>

      {/* Tier 2: Province */}
      <div style={{ padding: 10, borderRadius: 10, border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 12.5, color: RULE_TIER_META.province.color }}>
            [2] 省份层（可多选叠加，靠后优先 · 共 {tierSummary.province?.total ?? 0} 条）
          </strong>
          <span style={{ fontSize: 11, color: "#64748B" }}>已选 {provStack.length} 个</span>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {activeProvPacks.map((p) => {
            const checked = provStack.some((x) => x.pack_code === p.pack_code);
            return (
              <label
                key={p.pack_code}
                title={`共 ${p.rule_count ?? 0} 条规则（已发布 ${p.verified_rule_count ?? 0} 条）`}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 5,
                  padding: "4px 10px",
                  borderRadius: 999,
                  fontSize: 12,
                  cursor: "pointer",
                  border: `1px solid ${checked ? RULE_TIER_META.province.color : "#CBD5E1"}`,
                  background: checked ? RULE_TIER_META.province.bg : "#FFFFFF",
                  color: checked ? RULE_TIER_META.province.color : "#334155",
                  fontWeight: checked ? 600 : 400
                }}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleStackPack("province", p)}
                />
                <span>{p.pack_name}</span>
                <span
                  className="tabular"
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    padding: "0 6px",
                    borderRadius: 999,
                    background: checked ? "rgba(255,255,255,0.85)" : "#F1F5F9",
                    color: checked ? RULE_TIER_META.province.color : "#64748B"
                  }}
                >
                  {p.rule_count ?? 0} 条
                </span>
              </label>
            );
          })}
        </div>
        {renderStackRows("province", provStack, setProvStack)}
      </div>

      {/* Tier 3: City */}
      <div style={{ padding: 10, borderRadius: 10, border: "1px solid #E2E8F0", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 12.5, color: RULE_TIER_META.city.color }}>
            [3] 地市 / 统筹区层（可多选叠加，靠后优先 · 共 {tierSummary.city?.total ?? 0} 条）
          </strong>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <select
              className="input"
              style={{ height: 28, padding: "0 8px", lineHeight: "normal", fontSize: 11.5, width: 155 }}
              value={
                provStack.length > 0
                  ? cityProvFilter === "" || cityProvFilter === "__selected__" || provStack.some((x) => x.pack_code === cityProvFilter)
                    ? cityProvFilter
                    : "__selected__"
                  : cityProvFilter === "__selected__"
                    ? ""
                    : cityProvFilter
              }
              onChange={(e) => setCityProvFilter(e.target.value)}
            >
              {provStack.length > 0 ? (
                <>
                  <option value="__selected__">已选省包下</option>
                  {provStack.map((pr) => (
                    <option key={pr.pack_code} value={pr.pack_code}>
                      仅 {pr.pack_name || pr.pack_code}
                    </option>
                  ))}
                  <option value="">全部地市包</option>
                </>
              ) : (
                <>
                  <option value="">全部地市包</option>
                  {activeProvPacks.map((pr) => (
                    <option key={pr.pack_code} value={pr.pack_code}>
                      {pr.pack_name}
                    </option>
                  ))}
                </>
              )}
            </select>
            <span style={{ fontSize: 11, color: "#64748B", whiteSpace: "nowrap" }}>已选 {cityStack.length} 个</span>
          </div>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {visibleCityPacks.length === 0 ? (
            <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>当前筛选省包下暂无地市/统筹区包</span>
          ) : (
            visibleCityPacks.map((p) => {
              const checked = cityStack.some((x) => x.pack_code === p.pack_code);
              return (
                <label
                  key={p.pack_code}
                  title={`共 ${p.rule_count ?? 0} 条规则（已发布 ${p.verified_rule_count ?? 0} 条）`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    padding: "4px 10px",
                    borderRadius: 999,
                    fontSize: 12,
                    cursor: "pointer",
                    border: `1px solid ${checked ? RULE_TIER_META.city.color : "#CBD5E1"}`,
                    background: checked ? RULE_TIER_META.city.bg : "#FFFFFF",
                    color: checked ? RULE_TIER_META.city.color : "#334155",
                    fontWeight: checked ? 600 : 400
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleStackPack("city", p)}
                  />
                  <span>{p.pack_name}</span>
                  <span
                    className="tabular"
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      padding: "0 6px",
                      borderRadius: 999,
                      background: checked ? "rgba(255,255,255,0.85)" : "#F1F5F9",
                      color: checked ? RULE_TIER_META.city.color : "#64748B"
                    }}
                  >
                    {p.rule_count ?? 0} 条
                  </span>
                </label>
              );
            })
          )}
        </div>
        {renderStackRows("city", cityStack, setCityStack)}
      </div>

      {/* Legacy & save controls */}
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
          <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>未分类规则：</span>
          <select className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12, width: 175 }} value={legacyPolicy} onChange={(e) => setLegacyPolicy(e.target.value)}>
            <option value="treat_as_national">默认归为国家层</option>
            <option value="treat_as_hospital">默认归为本院层</option>
            <option value="inactive">暂不激活</option>
            {packs.map((p) => (
              <option key={p.pack_code} value={`pack:${p.pack_code}`}>
                视同 {p.pack_name}
              </option>
            ))}
          </select>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, cursor: "pointer" }}>
          <input type="checkbox" checked={inheritPrimary} onChange={(e) => setInheritPrimary(e.target.checked)} />
          <span>医共体分院默认继承总院激活栈</span>
        </label>
        <input
          className="input"
          style={{ height: 30, padding: "0 10px", lineHeight: "normal", fontSize: 12, flex: 1, minWidth: 160 }}
          value={updatedReason}
          onChange={(e) => setUpdatedReason(e.target.value)}
          placeholder="变更原因（写入审计日志）..."
        />
        <button type="button" className="btn btn-sm btn-primary" disabled={busy === "save_active"} onClick={() => void saveActiveStack()}>
          <Save size={12} /> {busy === "save_active" ? "保存并热刷新..." : "保存生效栈并热重载"}
        </button>
      </div>

      {overriddenCount > 0 && (
        <div style={{ fontSize: 11.5, color: "#047857" }}>
          当前快照中共有 <strong>{overriddenCount}</strong> 条低层级规则被更高层级正式规则覆盖抑制。
        </div>
      )}

      {drgHints.length > 0 && (
        <div style={{ fontSize: 12, padding: "8px 10px", borderRadius: 8, background: "#EFF6FF", border: "1px solid #BFDBFE", color: "#1E40AF" }}>
          提示（不会自动修改默认 DRG 版本）：所激活地区包推荐配套 DRG/DIP 版本为{" "}
          {drgHints.map((h) => `${h.pack_name}→${h.default_drg_version}`).join("；")}，请按需人工核对。
        </div>
      )}

      {/* Pack Registry CRUD */}
      {crudOpen && (
        <div style={{ borderTop: "1px solid #E2E8F0", paddingTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 6 }}>
            <input className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} placeholder="包编码 如 JL_JILIN_CITY" value={newCode} onChange={(e) => setNewCode(e.target.value)} />
            <input className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} placeholder="包名称 如 吉林·吉林市" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <select className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} value={newTier} onChange={(e) => setNewTier(e.target.value as RegionPackTier)}>
              <option value="province">省份层</option>
              <option value="city">地市/统筹区层</option>
            </select>
            <input className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} placeholder="医保区划码 如 220200" value={newAdmdvs} onChange={(e) => setNewAdmdvs(e.target.value)} />
            <input className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} placeholder="父包编码（可选）" value={newParent} onChange={(e) => setNewParent(e.target.value)} />
            <input className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} placeholder="推荐DRG版本（可选）" value={newDrg} onChange={(e) => setNewDrg(e.target.value)} />
            <input className="input" style={{ height: 30, padding: "0 8px", lineHeight: "normal", fontSize: 12 }} placeholder="说明（可选）" value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
            <button type="button" className="btn btn-sm btn-primary" disabled={busy === "create_pack"} onClick={() => void createPack()}>
              新增地区包
            </button>
          </div>
          <table className="table" style={{ width: "100%", fontSize: 11.5 }}>
            <thead>
              <tr>
                <th>编码</th>
                <th>名称</th>
                <th>层级</th>
                <th>区划码</th>
                <th>规则 / 分组</th>
                <th>状态</th>
                <th style={{ width: 120, textAlign: "right" }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {packs.map((p) => (
                <tr key={p.pack_code}>
                  <td style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>{p.pack_code}</td>
                  <td>{p.pack_name}</td>
                  <td>
                    <span style={{ color: RULE_TIER_META[p.tier].color, fontWeight: 600 }}>
                      {RULE_TIER_META[p.tier].shortLabel}
                    </span>
                  </td>
                  <td>{p.admdvs || "-"}</td>
                  <td className="tabular">
                    {p.rule_count ?? 0} / {p.group_count ?? 0}
                    {(p.pack_policy_count ?? 0) > 0 ? ` (参${p.pack_policy_count})` : ""}
                  </td>
                  <td>{p.status === "archived" ? "已归档" : p.is_active ? "生效中" : "未激活"}</td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 22, padding: "0 6px", marginRight: 4 }}
                      onClick={() => setEditingPack(p)}
                      title="编辑地区包"
                    >
                      <Edit3 size={11} /> 编辑
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 22, padding: "0 6px", color: "#DC2626" }}
                      onClick={() => setDeletingPack(p)}
                      title="删除地区包（需特殊确认）"
                    >
                      <Trash2 size={11} /> 删除
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <RegionPackFormModal
        open={Boolean(editingPack)}
        editingPack={editingPack}
        packs={packs}
        onClose={() => setEditingPack(null)}
        onSaved={() => {
          void loadAll();
        }}
        onNotify={onNotify}
      />

      <RegionPackDeleteConfirmModal
        pack={deletingPack}
        onClose={() => setDeletingPack(null)}
        onDeleted={(res) => {
          onSnapshotVersion?.(res.snapshot_version);
          const c = res.deleted_counts;
          onNotify(
            `已永久删除地区包 ${res.deleted}（清理规则 ${c.rules} 条、分组 ${c.groups} 组、驱动参数 ${c.pack_policies} 项）`
          );
          void loadAll();
        }}
        onNotify={onNotify}
      />
    </div>
  );
};
