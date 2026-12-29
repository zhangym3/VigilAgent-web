import React, { useCallback, useEffect, useState } from "react";
import { Edit3, Plus, Search, Trash2, Upload, X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { PaginationBar } from "../../components/PaginationBar";
import {
  getAlignedTargetCodes,
  ItemGroupHeader,
  ItemGroupMember,
  ItemGroupSummary,
  StdCatalogItem
} from "./catalogTypes";

interface ItemGroupManagerProps {
  refreshTick: number;
  onOpenImport: () => void;
  onMessage: (msg: string) => void;
  onError: (msg: string) => void;
  onChanged: () => void;
}

export const ItemGroupManager: React.FC<ItemGroupManagerProps> = ({
  refreshTick,
  onOpenImport,
  onMessage,
  onError,
  onChanged
}) => {
  const [summaries, setSummaries] = useState<ItemGroupSummary[]>([]);
  const [activeType, setActiveType] = useState("duplicate_drug");
  const [kw, setKw] = useState("");
  const [appliedKw, setAppliedKw] = useState("");
  const [tierFilter, setTierFilter] = useState("");
  const [packFilter, setPackFilter] = useState("");
  const [onlyActiveTier, setOnlyActiveTier] = useState(true);
  const [fTier, setFTier] = useState<"national" | "province" | "city" | "hospital">("national");
  const [fPack, setFPack] = useState("");
  const [fOverrideKey, setFOverrideKey] = useState("");

  const [groups, setGroups] = useState<ItemGroupHeader[]>([]);
  const [groupTotal, setGroupTotal] = useState(0);
  const [groupPage, setGroupPage] = useState(1);
  const [selectedGroup, setSelectedGroup] = useState<ItemGroupHeader | null>(null);

  const [members, setMembers] = useState<ItemGroupMember[]>([]);
  const [memberTotal, setMemberTotal] = useState(0);
  const [memberPage, setMemberPage] = useState(1);
  const [memberKw, setMemberKw] = useState("");

  // Quick search ① system codes to add into selected group
  const [addSearch, setAddSearch] = useState("");
  const [addHits, setAddHits] = useState<StdCatalogItem[]>([]);
  const [addRole, setAddRole] = useState("member");
  const [addLimitPrice, setAddLimitPrice] = useState("");
  const [addMaxQty, setAddMaxQty] = useState("");
  const [addGroupNo, setAddGroupNo] = useState("");

  // Create/Edit Group Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ItemGroupHeader | null>(null);
  const [fName, setFName] = useState("");
  const [fKey, setFKey] = useState("");
  const [fEffFrom, setFEffFrom] = useState("2020-01-01");
  const [fEffTo, setFEffTo] = useState("2099-12-31");
  const [fFirstCode, setFFirstCode] = useState("");
  const [fFirstName, setFFirstName] = useState("");
  const [saving, setSaving] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (onlyActiveTier) qs.set("only_active_tier", "true");
      if (tierFilter) qs.set("rule_tier", tierFilter);
      if (packFilter.trim()) qs.set("region_pack", packFilter.trim().toUpperCase());
      const qstr = qs.toString();
      const res = await apiFetch<{ items: ItemGroupSummary[] }>(
        qstr ? `/api/v1/catalog/item-groups/summary?${qstr}` : "/api/v1/catalog/item-groups/summary"
      );
      setSummaries(res.items || []);
    } catch {
      setSummaries([]);
    }
  }, [onlyActiveTier, tierFilter, packFilter]);

  const loadGroups = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        group_type: activeType,
        limit: "10",
        offset: String((groupPage - 1) * 10)
      });
      if (appliedKw.trim()) qs.set("keyword", appliedKw.trim());
      if (onlyActiveTier) qs.set("only_active_tier", "true");
      if (tierFilter) qs.set("rule_tier", tierFilter);
      if (packFilter.trim()) qs.set("region_pack", packFilter.trim().toUpperCase());
      const res = await apiFetch<{ total: number; items: ItemGroupHeader[] }>(
        `/api/v1/catalog/item-groups?${qs.toString()}`
      );
      const list = res.items || [];
      setGroups(list);
      setGroupTotal(res.total || 0);
      setSelectedGroup((prev) => {
        if (prev && list.some((g) => g.group_type === prev.group_type && g.group_key === prev.group_key)) {
          return list.find((g) => g.group_type === prev.group_type && g.group_key === prev.group_key) || list[0];
        }
        return list[0] || null;
      });
    } catch (e) {
      onError(e instanceof Error ? e.message : "加载控费分组列表失败");
    }
  }, [activeType, groupPage, appliedKw, onlyActiveTier, tierFilter, packFilter, onError]);

  const loadMembers = useCallback(async () => {
    if (!selectedGroup) {
      setMembers([]);
      setMemberTotal(0);
      return;
    }
    try {
      const qs = new URLSearchParams({
        limit: "10",
        offset: String((memberPage - 1) * 10)
      });
      if (memberKw.trim()) qs.set("keyword", memberKw.trim());
      const res = await apiFetch<{ total: number; items: ItemGroupMember[] }>(
        `/api/v1/catalog/item-groups/${encodeURIComponent(selectedGroup.group_type)}/${encodeURIComponent(selectedGroup.group_key)}/members?${qs.toString()}`
      );
      setMembers(res.items || []);
      setMemberTotal(res.total || 0);
    } catch {
      setMembers([]);
      setMemberTotal(0);
    }
  }, [selectedGroup, memberPage, memberKw]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary, refreshTick]);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups, refreshTick]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers, refreshTick]);

  useEffect(() => {
    if (!addSearch.trim()) {
      setAddHits([]);
      return;
    }
    const t = window.setTimeout(() => {
      void apiFetch<{ items: StdCatalogItem[] }>(
        `/api/v1/catalog/std-items?keyword=${encodeURIComponent(addSearch.trim())}&limit=6`
      )
        .then((res) => setAddHits(res.items || []))
        .catch(() => setAddHits([]));
    }, 180);
    return () => window.clearTimeout(t);
  }, [addSearch]);

  const handleAddMember = async (it: StdCatalogItem) => {
    if (!selectedGroup) return;
    const aligned = getAlignedTargetCodes(it);
    try {
      await apiFetch(
        `/api/v1/catalog/item-groups/${encodeURIComponent(selectedGroup.group_type)}/${encodeURIComponent(selectedGroup.group_key)}/members`,
        {
          method: "POST",
          body: JSON.stringify({
            members: [
              {
                item_code: aligned.std_code || it.std_code,
                item_name: it.item_name,
                item_category: it.canonical_catalog_type,
                member_role: addRole || "member",
                group_no: addGroupNo.trim() || null,
                limit_price: addLimitPrice.trim() || null,
                max_qty: addMaxQty.trim() || null
              }
            ]
          })
        }
      );
      setAddSearch("");
      setAddHits([]);
      onMessage(`已将系统编码 ${aligned.std_code || it.std_code} 加入分组「${selectedGroup.group_name}」`);
      onChanged();
      await Promise.all([loadSummary(), loadGroups(), loadMembers()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "添加成员失败");
    }
  };

  const handleRemoveMember = async (memberId: number) => {
    try {
      await apiFetch(`/api/v1/catalog/item-groups/members/${memberId}`, { method: "DELETE" });
      onMessage("已移出分组成员");
      onChanged();
      await Promise.all([loadSummary(), loadGroups(), loadMembers()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "移出成员失败");
    }
  };

  const handleDeactivateGroup = async (g: ItemGroupHeader) => {
    try {
      await apiFetch(
        `/api/v1/catalog/item-groups/${encodeURIComponent(g.group_type)}/${encodeURIComponent(g.group_key)}`,
        { method: "DELETE" }
      );
      onMessage(`已停用分组「${g.group_name}」`);
      onChanged();
      await Promise.all([loadSummary(), loadGroups()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "停用分组失败");
    }
  };

  const handleSaveModal = async () => {
    if (!fName.trim()) {
      onError("请填写分组名称");
      return;
    }
    setSaving(true);
    try {
      if (editingGroup) {
        await apiFetch(
          `/api/v1/catalog/item-groups/${encodeURIComponent(editingGroup.group_type)}/${encodeURIComponent(editingGroup.group_key)}`,
          {
            method: "PUT",
            body: JSON.stringify({
              group_name: fName.trim(),
              effective_from: fEffFrom,
              effective_to: fEffTo,
              rule_tier: fTier,
              region_pack: fTier === "province" || fTier === "city" ? fPack.trim().toUpperCase() || null : null,
              overrides_group_key: fOverrideKey.trim()
            })
          }
        );
        onMessage(`已更新分组「${fName.trim()}」`);
      } else {
        if (!fFirstCode.trim()) {
          onError("新建分组请至少填入 1 个初始 ① 系统编码");
          return;
        }
        await apiFetch("/api/v1/catalog/item-groups", {
          method: "POST",
          body: JSON.stringify({
            group_type: activeType,
            group_key: fKey.trim() || null,
            group_name: fName.trim(),
            effective_from: fEffFrom,
            effective_to: fEffTo,
            rule_tier: fTier,
            region_pack: fTier === "province" || fTier === "city" ? fPack.trim().toUpperCase() || null : null,
            overrides_group_key: fOverrideKey.trim() || null,
            members: [
              {
                item_code: fFirstCode.trim(),
                item_name: fFirstName.trim() || fFirstCode.trim(),
                member_role: activeType === "item_depend" ? "main" : "member"
              }
            ]
          })
        });
        onMessage(`已新建分组「${fName.trim()}」`);
      }
      setModalOpen(false);
      onChanged();
      await Promise.all([loadSummary(), loadGroups()]);
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存分组失败");
    } finally {
      setSaving(false);
    }
  };

  const activeMeta = summaries.find((s) => s.code === activeType);

  return (
    <div style={{ display: "grid", gridTemplateColumns: "220px 330px minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
      {/* LEFT: 12 Group Types */}
      <div className="card" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 4 }}>
        <strong style={{ fontSize: 13, padding: "2px 4px" }}>12 类控费业务分组</strong>
        {summaries.map((s) => {
          const active = s.code === activeType;
          return (
            <button
              key={s.code}
              type="button"
              onClick={() => {
                setActiveType(s.code);
                setGroupPage(1);
                setMemberPage(1);
              }}
              style={{
                border: active ? "1px solid var(--primary)" : "1px solid transparent",
                background: active ? "var(--primary-soft)" : "transparent",
                color: active ? "var(--primary)" : "var(--text-main)",
                borderRadius: 8,
                padding: "7px 9px",
                cursor: "pointer",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 12.5,
                textAlign: "left"
              }}
            >
              <span>{s.label}</span>
              <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                {s.active_group_count}组
              </span>
            </button>
          );
        })}
      </div>

      {/* MIDDLE: Group List */}
      <div className="card" style={{ padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <div>
            <strong style={{ fontSize: 13 }}>{activeMeta?.label || activeType}</strong>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{activeMeta?.desc || ""}</div>
          </div>
          <div style={{ display: "flex", gap: 4 }}>
            <button type="button" className="btn btn-sm" title="批量导入控费分组" onClick={onOpenImport}>
              <Upload size={12} />
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                setEditingGroup(null);
                setFName("");
                setFKey("");
                setFEffFrom("2020-01-01");
                setFEffTo("2099-12-31");
                setFFirstCode("");
                setFFirstName("");
                setFTier("national");
                setFPack("");
                setFOverrideKey("");
                setModalOpen(true);
              }}
            >
              <Plus size={12} /> 新建
            </button>
          </div>
        </div>

        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
          {[
            ["", "全部"],
            ["national", "国家"],
            ["province", "省份"],
            ["city", "地市"],
            ["hospital", "本院"]
          ].map(([tk, tl]) => (
            <button
              key={tk || "all"}
              type="button"
              className={`btn btn-sm ${tierFilter === tk ? "btn-primary" : ""}`}
              style={{ height: 22, padding: "0 7px", fontSize: 11 }}
              onClick={() => {
                setTierFilter(tk);
                if (tk !== "province" && tk !== "city") setPackFilter("");
                setGroupPage(1);
              }}
            >
              {tl}
            </button>
          ))}
          {(tierFilter === "province" || tierFilter === "city") && (
            <input
              className="input"
              style={{ height: 22, fontSize: 11, width: 120 }}
              placeholder="地区包编码筛选"
              value={packFilter}
              onChange={(e) => {
                setPackFilter(e.target.value);
                setGroupPage(1);
              }}
            />
          )}
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 3,
              fontSize: 11,
              color: "var(--text-sub)",
              marginLeft: "auto",
              cursor: "pointer",
              whiteSpace: "nowrap"
            }}
            title="开启后左侧12类计数与中间列表均仅展示当前生效地区包的分组"
          >
            <input
              type="checkbox"
              checked={onlyActiveTier}
              onChange={(e) => {
                setOnlyActiveTier(e.target.checked);
                setGroupPage(1);
              }}
            />
            仅生效包
          </label>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Search size={12} style={{ position: "absolute", left: 8, top: 9, color: "var(--text-muted)" }} />
            <input
              className="input"
              style={{ width: "100%", paddingLeft: 26, fontSize: 12 }}
              value={kw}
              onChange={(e) => setKw(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  setGroupPage(1);
                  setAppliedKw(kw);
                }
              }}
              placeholder="搜组名或成员系统码..."
            />
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setGroupPage(1);
              setAppliedKw(kw);
            }}
          >
            查
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 5, maxHeight: 500, overflowY: "auto" }}>
          {groups.length === 0 ? (
            <div style={{ padding: 26, textAlign: "center", fontSize: 12, color: "var(--text-muted)" }}>
              当前类型暂无分组，可点击「+ 新建」或 Excel 批量导入
            </div>
          ) : (
            groups.map((g) => {
              const active = selectedGroup?.group_key === g.group_key && selectedGroup?.group_type === g.group_type;
              return (
                <div
                  key={`${g.group_type}-${g.group_key}`}
                  onClick={() => {
                    setSelectedGroup(g);
                    setMemberPage(1);
                  }}
                  style={{
                    padding: "8px 10px",
                    borderRadius: 9,
                    border: active ? "1.5px solid var(--primary)" : "1px solid var(--border-soft)",
                    background: active ? "var(--primary-soft)" : "var(--bg-card)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    gap: 3
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong style={{ fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {g.group_name}
                    </strong>
                    <span className="pill pill-blue" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                      {g.member_count}成员
                    </span>
                  </div>
                  <div style={{ fontSize: 11, fontFamily: "monospace", color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    <span>{g.group_key}</span>
                    {g.rule_tier && (
                      <span
                        className="pill"
                        style={{
                          fontSize: 10,
                          padding: "0 5px",
                          background:
                            g.rule_tier === "national"
                              ? "#EEF2FF"
                              : g.rule_tier === "province"
                                ? "#ECFEFF"
                                : g.rule_tier === "city"
                                  ? "#FFFBEB"
                                  : "#ECFDF5",
                          color:
                            g.rule_tier === "national"
                              ? "#4338CA"
                              : g.rule_tier === "province"
                                ? "#0E7490"
                                : g.rule_tier === "city"
                                  ? "#B45309"
                                  : "#047857"
                        }}
                      >
                        {g.rule_tier_label || g.rule_tier}
                        {g.region_pack ? `·${g.region_pack}` : ""}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <PaginationBar compact total={groupTotal} page={groupPage} pageSize={10} onPageChange={setGroupPage} />
      </div>

      {/* RIGHT: Group Members Canvas */}
      <div className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>
        {!selectedGroup ? (
          <div style={{ padding: 48, textAlign: "center", color: "var(--text-muted)" }}>
            从左侧选择分组查看与维护 ① 系统编码成员
          </div>
        ) : (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: 15 }}>{selectedGroup.group_name}</strong>
                  {selectedGroup.rule_tier && (
                    <span
                      className="pill"
                      style={{
                        fontSize: 10.5,
                        padding: "1px 7px",
                        background:
                          selectedGroup.rule_tier === "national"
                            ? "#EEF2FF"
                            : selectedGroup.rule_tier === "province"
                              ? "#ECFEFF"
                              : selectedGroup.rule_tier === "city"
                                ? "#FFFBEB"
                                : "#ECFDF5",
                        color:
                          selectedGroup.rule_tier === "national"
                            ? "#4338CA"
                            : selectedGroup.rule_tier === "province"
                              ? "#0E7490"
                              : selectedGroup.rule_tier === "city"
                                ? "#B45309"
                                : "#047857"
                      }}
                    >
                      {selectedGroup.rule_tier_label || selectedGroup.rule_tier}
                      {selectedGroup.region_pack ? ` · ${selectedGroup.region_pack}` : ""}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-muted)", fontFamily: "monospace" }}>
                  {selectedGroup.group_type_label} · {selectedGroup.group_key} · 有效期 {selectedGroup.effective_from} ~ {selectedGroup.effective_to}
                  {selectedGroup.overrides_group_key ? ` · 覆盖 ${selectedGroup.overrides_group_key}` : ""}
                </div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    setEditingGroup(selectedGroup);
                    setFName(selectedGroup.group_name);
                    setFKey(selectedGroup.group_key);
                    setFEffFrom(selectedGroup.effective_from);
                    setFEffTo(selectedGroup.effective_to);
                    const rt = selectedGroup.rule_tier;
                    setFTier(
                      rt === "province" || rt === "city" || rt === "hospital" ? rt : "national"
                    );
                    setFPack(selectedGroup.region_pack || "");
                    setFOverrideKey(selectedGroup.overrides_group_key || "");
                    setModalOpen(true);
                  }}
                >
                  <Edit3 size={12} /> 编辑分组
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ color: "var(--danger)" }}
                  onClick={() => void handleDeactivateGroup(selectedGroup)}
                >
                  <Trash2 size={12} /> 停用整组
                </button>
              </div>
            </div>

            {/* Add System Code Member Box */}
            <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 9, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  className="input"
                  style={{ flex: 1, minWidth: 200, fontSize: 12 }}
                  value={addSearch}
                  onChange={(e) => setAddSearch(e.target.value)}
                  placeholder="搜索 ① 系统编码或标准名称加入本组..."
                />
                {activeType === "item_depend" && (
                  <select className="select" style={{ width: 100, fontSize: 12 }} value={addRole} onChange={(e) => setAddRole(e.target.value)}>
                    <option value="main">主项目</option>
                    <option value="sub">从项目</option>
                  </select>
                )}
                {(activeType === "item_exclusive" || activeType === "duplicate_drug") && (
                  <input className="input" style={{ width: 95, fontSize: 12 }} placeholder="子分组号" value={addGroupNo} onChange={(e) => setAddGroupNo(e.target.value)} />
                )}
                {activeType === "limit_price" && (
                  <input className="input" style={{ width: 100, fontSize: 12 }} placeholder="限价(元)" value={addLimitPrice} onChange={(e) => setAddLimitPrice(e.target.value)} />
                )}
                {activeType === "limit_qty" && (
                  <input className="input" style={{ width: 100, fontSize: 12 }} placeholder="限量数" value={addMaxQty} onChange={(e) => setAddMaxQty(e.target.value)} />
                )}
              </div>
              {addHits.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {addHits.map((it) => {
                    const aligned = getAlignedTargetCodes(it);
                    return (
                      <button key={it.id} type="button" className="btn btn-sm" onClick={() => void handleAddMember(it)}>
                        + {aligned.std_code || it.std_code} {it.item_name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Member Search & Table */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <input
                className="input"
                style={{ width: 220, fontSize: 12 }}
                value={memberKw}
                onChange={(e) => {
                  setMemberKw(e.target.value);
                  setMemberPage(1);
                }}
                placeholder="筛选组内成员..."
              />
              <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                共 {memberTotal} 条成员
              </span>
            </div>

            <div style={{ overflowX: "auto", maxHeight: 380 }}>
              <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12 }}>
                <thead>
                  <tr>
                    <th>① 系统编码</th>
                    <th>成员名称</th>
                    <th>角色 / 参数</th>
                    <th style={{ textAlign: "right" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => {
                    const meta = m.hierarchy_meta || {};
                    const extraTags: string[] = [];
                    if (meta.group_no) extraTags.push(`组号:${meta.group_no}`);
                    if (meta.exclude_group_no) extraTags.push(`排斥:${meta.exclude_group_no}`);
                    if (meta.limit_price) extraTags.push(`限价¥${meta.limit_price}`);
                    if (meta.max_qty) extraTags.push(`限量:${meta.max_qty}`);
                    if (meta.legacy_item_id) extraTags.push("已转码");
                    return (
                      <tr key={m.id}>
                        <td style={{ fontFamily: "monospace", color: "var(--primary)", fontWeight: 600 }}>{m.item_code}</td>
                        <td>{m.item_name}</td>
                        <td>
                          <span className="pill pill-gray" style={{ fontSize: 10.5 }}>{m.member_role}</span>
                          {extraTags.map((t) => (
                            <span key={t} className="pill pill-blue" style={{ fontSize: 10.5, marginLeft: 4 }}>
                              {t}
                            </span>
                          ))}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ color: "var(--danger)", fontSize: 11 }}
                            onClick={() => void handleRemoveMember(m.id)}
                          >
                            移出
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <PaginationBar compact total={memberTotal} page={memberPage} pageSize={10} onPageChange={setMemberPage} />
          </>
        )}
      </div>

      {/* Create / Edit Group Modal */}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-box" style={{ width: "min(500px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>
                {editingGroup ? `编辑分组：${editingGroup.group_name}` : `新建「${activeMeta?.label || activeType}」分组`}
              </strong>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="tricode-form-grid">
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                <span style={{ fontWeight: 600 }}>分组名称 *</span>
                <input className="input" value={fName} onChange={(e) => setFName(e.target.value)} placeholder="如 采血项目排斥组" />
              </label>
              {!editingGroup && (
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
                  <span style={{ fontWeight: 600 }}>分组编码（留空自动生成）</span>
                  <input className="input" style={{ fontFamily: "monospace" }} value={fKey} onChange={(e) => setFKey(e.target.value)} />
                </label>
              )}
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>生效日期</span>
                <input type="date" className="input" value={fEffFrom} onChange={(e) => setFEffFrom(e.target.value)} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>停用日期</span>
                <input type="date" className="input" value={fEffTo} onChange={(e) => setFEffTo(e.target.value)} />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600 }}>规则层级</span>
                <select
                  className="select"
                  value={fTier}
                  onChange={(e) => {
                    const nextTier = e.target.value as "national" | "province" | "city" | "hospital";
                    setFTier(nextTier);
                    if (nextTier !== "province" && nextTier !== "city") setFPack("");
                  }}
                >
                  <option value="national">国家级通用</option>
                  <option value="province">省级规则包</option>
                  <option value="city">地市级规则包</option>
                  <option value="hospital">本院定制</option>
                </select>
              </label>
              {(fTier === "province" || fTier === "city") && (
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600 }}>所属地区包编码 *</span>
                  <input
                    className="input"
                    style={{ fontFamily: "monospace" }}
                    value={fPack}
                    onChange={(e) => setFPack(e.target.value.toUpperCase())}
                    placeholder={fTier === "province" ? "如 JL_PROVINCE_2026" : "如 JL_CHANGCHUN_DRG"}
                  />
                </label>
              )}
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: fTier === "province" || fTier === "city" ? "1 / -1" : "auto" }}>
                <span style={{ fontWeight: 600 }}>覆盖上级分组编码（可选）</span>
                <input
                  className="input"
                  style={{ fontFamily: "monospace" }}
                  value={fOverrideKey}
                  onChange={(e) => setFOverrideKey(e.target.value)}
                  placeholder="留空则按并集共存"
                />
              </label>
              {!editingGroup && (
                <>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <span style={{ fontWeight: 600 }}>首个成员 ① 系统编码 *</span>
                    <input className="input" style={{ fontFamily: "monospace" }} value={fFirstCode} onChange={(e) => setFFirstCode(e.target.value)} placeholder="如 120400006" />
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <span style={{ fontWeight: 600 }}>首个成员名称</span>
                    <input className="input" value={fFirstName} onChange={(e) => setFFirstName(e.target.value)} placeholder="如 静脉采血" />
                  </label>
                </>
              )}
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn btn-sm" onClick={() => setModalOpen(false)}>取消</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void handleSaveModal()}>
                {saving ? "保存中..." : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
