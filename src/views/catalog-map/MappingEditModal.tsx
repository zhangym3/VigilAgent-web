import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CanonicalCatalogType,
  CatalogMappingItem,
  CatalogTargetTypeItem,
  FORM_CATALOG_OPTIONS,
  getAlignedTargetCodes,
  INSUR_CLASS_OPTIONS,
  normalizeCanonicalCat,
  PresetStdTarget,
  StdCatalogItem,
  StdCodeBridgeLookupHit,
  StdCodeBridgeLookupRes
} from "./catalogTypes";

interface MappingEditModalProps {
  open: boolean;
  editingItem: CatalogMappingItem | null;
  presetStdTarget?: PresetStdTarget | null;
  datasources: Array<{ ds_code: string; ds_name: string }>;
  catalogTypes?: CatalogTargetTypeItem[];
  defaultDsCode?: string;
  defaultCatalogType?: string;
  onClose: () => void;
  onSaved: (item: CatalogMappingItem) => void;
  onError: (msg: string) => void;
}

export const MappingEditModal: React.FC<MappingEditModalProps> = ({
  open,
  editingItem,
  presetStdTarget,
  datasources,
  catalogTypes,
  defaultDsCode = "DEFAULT",
  defaultCatalogType = "charge",
  onClose,
  onSaved,
  onError
}) => {
  const activeTypeOptions =
    catalogTypes && catalogTypes.length > 0
      ? catalogTypes.filter((t) => t.is_active).map((t) => ({ value: t.code, label: t.label }))
      : FORM_CATALOG_OPTIONS;
  const [sourceDs, setSourceDs] = useState("DEFAULT");
  const [catalogType, setCatalogType] = useState<CanonicalCatalogType>("charge");
  const [hisCode, setHisCode] = useState("");
  const [hisName, setHisName] = useState("");
  const [hisSpec, setHisSpec] = useState("");
  const [hisCategoryCode, setHisCategoryCode] = useState("");
  const [hisItemId, setHisItemId] = useState("");
  const [insurClass, setInsurClass] = useState("");

  const [stdCode, setStdCode] = useState("");
  const [insurCode, setInsurCode] = useState("");
  const [stdName, setStdName] = useState("");
  const [stdCategoryCode, setStdCategoryCode] = useState("");

  const [sysSearch, setSysSearch] = useState("");
  const [sysHits, setSysHits] = useState<StdCatalogItem[]>([]);
  const [altStdCodes, setAltStdCodes] = useState<string[]>([]);
  const [altSearch, setAltSearch] = useState("");
  const [altHits, setAltHits] = useState<StdCatalogItem[]>([]);
  const [globalBridgeHits, setGlobalBridgeHits] = useState<StdCodeBridgeLookupHit[]>([]);
  const [busy, setBusy] = useState(false);
  const submitLockRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setSysSearch("");
    setSysHits([]);
    setAltSearch("");
    setAltHits([]);
    setGlobalBridgeHits([]);
    if (editingItem) {
      setSourceDs(editingItem.source_ds_code || defaultDsCode || "DEFAULT");
      setCatalogType(normalizeCanonicalCat(editingItem.canonical_catalog_type || editingItem.catalog_type));
      setHisCode(editingItem.his_item_code || "");
      setHisName(editingItem.his_item_name || "");
      setHisSpec(editingItem.his_spec || "");
      setHisCategoryCode(editingItem.his_category_code || "");
      setHisItemId(
        String(
          editingItem.category_attrs?.his_item_id ||
            editingItem.category_attrs?.fee_item_id ||
            editingItem.category_attrs?.bby01 ||
            ""
        )
      );
      setInsurClass(String(editingItem.category_attrs?.insur_class || ""));
      setStdCode(editingItem.std_code || "");
      setInsurCode(editingItem.insur_code || "");
      setStdName(editingItem.std_name || "");
      setStdCategoryCode(editingItem.std_category_code || "");
      const rawAlt = editingItem.category_attrs?.alt_std_codes;
      setAltStdCodes(Array.isArray(rawAlt) ? rawAlt.map((x) => String(x).trim()).filter(Boolean) : []);
    } else {
      setSourceDs(defaultDsCode || "DEFAULT");
      setCatalogType(normalizeCanonicalCat(presetStdTarget?.catalog_type || defaultCatalogType || "charge"));
      setHisCode("");
      setHisName("");
      setHisSpec("");
      setHisCategoryCode("");
      setHisItemId("");
      setInsurClass("");
      setStdCode(presetStdTarget?.std_code || "");
      setInsurCode(presetStdTarget?.insur_code || "");
      setStdName(presetStdTarget?.std_name || "");
      setStdCategoryCode(presetStdTarget?.std_category_code || "");
      setAltStdCodes([]);
    }
  }, [open, editingItem, presetStdTarget, defaultDsCode, defaultCatalogType]);

  useEffect(() => {
    if (!open || !stdCode.trim()) {
      setGlobalBridgeHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      void apiFetch<StdCodeBridgeLookupRes>(
        `/api/v1/catalog/std-code-bridges/lookup?code=${encodeURIComponent(stdCode.trim())}`
      )
        .then((res) => setGlobalBridgeHits(res.items || []))
        .catch(() => setGlobalBridgeHits([]));
    }, 150);
    return () => window.clearTimeout(timer);
  }, [open, stdCode]);

  useEffect(() => {
    if (!open || !altSearch.trim()) {
      setAltHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        catalog_type: catalogType,
        keyword: altSearch.trim(),
        limit: "6"
      });
      void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
        .then((res) => setAltHits(res.items || []))
        .catch(() => setAltHits([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, catalogType, altSearch]);

  useEffect(() => {
    if (!open || !sysSearch.trim()) {
      setSysHits([]);
      return;
    }
    const timer = window.setTimeout(() => {
      const qs = new URLSearchParams({
        catalog_type: catalogType,
        keyword: sysSearch.trim(),
        limit: "8"
      });
      void apiFetch<{ items: StdCatalogItem[] }>(`/api/v1/catalog/std-items?${qs.toString()}`)
        .then((res) => setSysHits(res.items || []))
        .catch(() => setSysHits([]));
    }, 180);
    return () => window.clearTimeout(timer);
  }, [open, catalogType, sysSearch]);

  if (!open) return null;

  const pickStdItem = (it: StdCatalogItem) => {
    const aligned = getAlignedTargetCodes(it);
    setStdCode(aligned.std_code);
    setInsurCode(aligned.insur_code);
    setStdName(it.item_name);
    if (it.category_code) setStdCategoryCode(it.category_code);
    setSysSearch("");
    setSysHits([]);
  };

  const handleSubmit = async () => {
    if (submitLockRef.current) return;
    if (!hisCode.trim() || !hisName.trim()) {
      onError("请填写对接系统编码和院内名称");
      return;
    }
    submitLockRef.current = true;
    setBusy(true);
    try {
      const hasSys = !!stdCode.trim();
      const nextAttrs: Record<string, unknown> = { ...(editingItem?.category_attrs || {}) };
      if (insurClass) {
        nextAttrs.insur_class = insurClass;
      } else {
        delete nextAttrs.insur_class;
      }
      const trimmedFeeId = hisItemId.trim();
      if (trimmedFeeId) {
        nextAttrs.his_item_id = trimmedFeeId;
      } else {
        delete nextAttrs.his_item_id;
      }
      const cleanAlt = altStdCodes
        .map((c) => c.trim())
        .filter((c) => c && c !== stdCode.trim());
      if (cleanAlt.length > 0) {
        nextAttrs.alt_std_codes = Array.from(new Set(cleanAlt));
      } else {
        delete nextAttrs.alt_std_codes;
      }
      const payload = {
        source_ds_code: sourceDs.trim() || "DEFAULT",
        catalog_type: catalogType,
        his_item_code: hisCode.trim(),
        his_item_name: hisName.trim(),
        his_spec: hisSpec.trim() || null,
        his_category_code: hisCategoryCode.trim() || null,
        std_code: stdCode.trim() || null,
        insur_code: insurCode.trim() || null,
        std_name: stdName.trim() || null,
        std_category_code: stdCategoryCode.trim() || null,
        category_attrs: nextAttrs,
        status: hasSys ? "confirmed" : "unmapped",
        match_source: hasSys ? "manual" : "unmapped",
        confidence: hasSys ? "1.0000" : "0.0000"
      };
      const isUpdate = editingItem && editingItem.id !== null;
      const saved = await apiFetch<CatalogMappingItem>(
        isUpdate ? `/api/v1/catalog/mappings/${editingItem.id}` : "/api/v1/catalog/mappings",
        {
          method: isUpdate ? "PUT" : "POST",
          body: JSON.stringify(payload)
        }
      );
      onSaved(saved);
      onClose();
    } catch (e) {
      onError(e instanceof Error ? e.message : "保存对接系统编码失败");
    } finally {
      submitLockRef.current = false;
      setBusy(false);
    }
  };

  const dsOptions = new Map<string, string>();
  dsOptions.set("DEFAULT", "系统默认 (DEFAULT)");
  for (const d of datasources) {
    dsOptions.set(d.ds_code, `${d.ds_name} (${d.ds_code})`);
  }
  if (sourceDs && !dsOptions.has(sourceDs)) {
    dsOptions.set(sourceDs, sourceDs);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ width: "min(620px, 95vw)" }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>
              {editingItem?.id ? `编辑对接系统编码 #${editingItem.id}` : "新增对接系统编码"}
            </strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              选定「① 系统编码」后将自动带出内置「③ 国家编码」；留空则进入待对码队列
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div className="tricode-form-grid">
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>所属对接系统 *</span>
            <select className="select" value={sourceDs} onChange={(e) => setSourceDs(e.target.value)}>
              {Array.from(dsOptions.entries()).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>目录大类 *</span>
            <select
              className="select"
              value={catalogType}
              onChange={(e) => setCatalogType(e.target.value as CanonicalCatalogType)}
            >
              {activeTypeOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>② 对接系统编码（院内码）*</span>
            <input
              className="input"
              style={{ fontFamily: "monospace" }}
              value={hisCode}
              onChange={(e) => setHisCode(e.target.value)}
              placeholder="如 ZL_D001"
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>院内规格</span>
            <input
              className="input"
              value={hisSpec}
              onChange={(e) => setHisSpec(e.target.value)}
              placeholder="如 0.25g*24粒"
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
            <span style={{ fontWeight: 600 }}>院内项目名称 *</span>
            <input
              className="input"
              value={hisName}
              onChange={(e) => setHisName(e.target.value)}
              placeholder="如 阿莫西林胶囊（院内）"
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>院内收费分类码（选填）</span>
            <input
              className="input"
              value={hisCategoryCode}
              onChange={(e) => setHisCategoryCode(e.target.value)}
              placeholder="如 F01"
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
            <span style={{ fontWeight: 600 }}>医保甲乙丙（选填）</span>
            <select className="select" value={insurClass} onChange={(e) => setInsurClass(e.target.value)}>
              <option value="">不指定</option>
              {INSUR_CLASS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, gridColumn: "1 / -1" }}>
            <span style={{ fontWeight: 600 }}>HIS 计费内码（bby01 / FeeItemID，选填）</span>
            <input
              className="input"
              style={{ fontFamily: "monospace" }}
              value={hisItemId}
              onChange={(e) => setHisItemId(e.target.value)}
              placeholder="如 25549，用于事前开单历史费用融合"
            />
          </label>

          <div
            style={{
              gridColumn: "1 / -1",
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-soft)",
              borderRadius: 10,
              padding: 10,
              display: "flex",
              flexDirection: "column",
              gap: 8
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 12 }}>绑定 ① 系统编码（自动带出 ③ 国家编码）</strong>
              {stdCode && (
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ fontSize: 11, padding: "2px 8px" }}
                  onClick={() => {
                    setStdCode("");
                    setInsurCode("");
                    setStdName("");
                    setStdCategoryCode("");
                  }}
                >
                  清空绑定
                </button>
              )}
            </div>
            <input
              className="input"
              style={{ fontSize: 12 }}
              value={sysSearch}
              onChange={(e) => setSysSearch(e.target.value)}
              placeholder="搜索系统编码 / 标准名称 / 国家编码快速选定..."
            />
            {sysHits.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 160, overflowY: "auto" }}>
                {sysHits.map((it) => {
                  const aligned = getAlignedTargetCodes(it);
                  return (
                    <button
                      key={it.id}
                      type="button"
                      className="btn btn-sm"
                      style={{ justifyContent: "space-between", textAlign: "left" }}
                      onClick={() => pickStdItem(it)}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <code style={{ marginRight: 6 }}>{aligned.std_code}</code>
                        {it.item_name} {it.spec ? `(${it.spec})` : ""}
                      </span>
                      <span style={{ fontFamily: "monospace", fontSize: 11, color: "var(--success)", flexShrink: 0 }}>
                        {aligned.insur_code || "无国码"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="tricode-form-grid">
              <div style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-muted)", fontSize: 11 }}>已选 ① 系统编码</div>
                <input
                  className="input"
                  style={{ width: "100%", fontFamily: "monospace", marginTop: 2 }}
                  value={stdCode}
                  onChange={(e) => setStdCode(e.target.value)}
                  placeholder="留空则进入待对码"
                />
              </div>
              <div style={{ fontSize: 12 }}>
                <div style={{ color: "var(--text-muted)", fontSize: 11 }}>自动带出 ③ 国家编码</div>
                <input
                  className="input"
                  style={{ width: "100%", fontFamily: "monospace", marginTop: 2 }}
                  value={insurCode}
                  onChange={(e) => setInsurCode(e.target.value)}
                  placeholder="选定系统码后自动带出"
                />
              </div>
            </div>
            {stdName && (
              <div style={{ fontSize: 11.5, color: "var(--text-sub)" }}>
                标准名称：<strong>{stdName}</strong>
                {stdCategoryCode ? ` · 控费分类 ${stdCategoryCode}` : ""}
              </div>
            )}
          </div>

          <div
            style={{
              gridColumn: "1 / -1",
              background: "var(--bg-subtle)",
              border: "1px solid var(--border-soft)",
              borderRadius: 10,
              padding: 10,
              display: "flex",
              flexDirection: "column",
              gap: 6
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <strong style={{ fontSize: 12 }}>双轨附加等价标准码（选填）</strong>
              <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                不改主编码，仅追加立项指南新码/特例标准码以同步命中规则与项目组
              </span>
            </div>

            {globalBridgeHits.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span style={{ fontSize: 11, color: "var(--success)", fontWeight: 600 }}>全局双轨桥已自动关联：</span>
                {globalBridgeHits.map((bh) => (
                  <span
                    key={bh.scope_code}
                    className="pill pill-green"
                    style={{ fontSize: 11, fontFamily: "monospace" }}
                    title={`${bh.peer_name || bh.peer_code}（关联 ${bh.peer_rule_count} 条规则）`}
                  >
                    {bh.peer_code}
                    {bh.peer_name ? ` ${bh.peer_name}` : ""}
                  </span>
                ))}
              </div>
            )}

            {altStdCodes.length > 0 && (
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {altStdCodes.map((ac) => (
                  <span
                    key={ac}
                    className="pill pill-blue"
                    style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11, fontFamily: "monospace" }}
                  >
                    {ac}
                    <button
                      type="button"
                      style={{ border: "none", background: "transparent", cursor: "pointer", padding: 0, lineHeight: 1 }}
                      aria-label={`移除 ${ac}`}
                      onClick={() => setAltStdCodes((prev) => prev.filter((x) => x !== ac))}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
              </div>
            )}

            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="input"
                style={{ fontSize: 12, flex: 1 }}
                value={altSearch}
                onChange={(e) => setAltSearch(e.target.value)}
                placeholder="搜索标准目录添加附加等价码，或直接回车添加输入编码（如 013301000010000）..."
                onKeyDown={(e) => {
                  if (e.key === "Enter" && altSearch.trim()) {
                    e.preventDefault();
                    const codeVal = altSearch.trim();
                    if (codeVal !== stdCode.trim()) {
                      setAltStdCodes((prev) => (prev.includes(codeVal) ? prev : [...prev, codeVal]));
                    }
                    setAltSearch("");
                    setAltHits([]);
                  }
                }}
              />
            </div>
            {altHits.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 130, overflowY: "auto" }}>
                {altHits.map((it) => {
                  const aligned = getAlignedTargetCodes(it);
                  const codeVal = aligned.std_code;
                  return (
                    <button
                      key={`alt-${it.id}`}
                      type="button"
                      className="btn btn-sm"
                      style={{ justifyContent: "space-between", textAlign: "left" }}
                      onClick={() => {
                        if (codeVal && codeVal !== stdCode.trim()) {
                          setAltStdCodes((prev) => (prev.includes(codeVal) ? prev : [...prev, codeVal]));
                        }
                        setAltSearch("");
                        setAltHits([]);
                      }}
                    >
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        <code style={{ marginRight: 6 }}>{codeVal}</code>
                        {it.item_name}
                      </span>
                      <span style={{ fontSize: 11, color: "var(--primary)", flexShrink: 0 }}>+ 添加</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void handleSubmit()}>
            {busy ? "保存中..." : "保存对接编码"}
          </button>
        </div>
      </div>
    </div>
  );
};
