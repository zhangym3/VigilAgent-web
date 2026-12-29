import React, { useState } from "react";
import { ChevronDown, ChevronRight, ShieldAlert, Sparkles } from "lucide-react";
import {
  CatalogRefMode,
  DistributionMode,
  ExchangeAttachOptions,
  ExchangeEstimateRes,
  ExchangePreset,
  presetToExchangeAttachOptions
} from "../../api/exchangeApi";

interface AttachOptionsSelectorProps {
  preset: ExchangePreset;
  onPresetChange: (preset: ExchangePreset) => void;
  options: ExchangeAttachOptions;
  onChange: (next: ExchangeAttachOptions) => void;
  distributionMode: DistributionMode;
  onEstimate?: () => void;
  estimateLoading?: boolean;
  estimateResult?: ExchangeEstimateRes | null;
}

const PRESET_CARDS: Array<{ key: ExchangePreset; title: string; desc: string }> = [
  { key: "rule_only", title: "极简规则", desc: "仅规则本体" },
  { key: "standard_delivery", title: "标准交付（默认）", desc: "含 6 项核心依赖" },
  { key: "full_portable_pack", title: "跨院完整包", desc: "含净化字典/三目/DRG/Wiki" },
  { key: "same_org_migration", title: "同构迁移", desc: "含原生 SQL（仍不含对码）" }
];

// 6 core switches matching `standard_delivery` 1:1
const CORE_6_SWITCHES: Array<{ key: keyof ExchangeAttachOptions; label: string; hint: string }> = [
  { key: "include_bindings", label: "3D 规则绑定", hint: "item / category / interface" },
  { key: "include_terms", label: "原子词条", hint: "AST 引用的 rule_term" },
  { key: "include_indicators", label: "临床指标", hint: "含解析器与契约引用" },
  { key: "include_item_groups", label: "12 类专项分组", hint: "地区或引用分组" },
  { key: "include_contract_datasets", label: "契约逻辑数据集模板", hint: "剥离源院连接与 SQL，跨院安全" },
  { key: "include_pack_policies", label: "省包默认驱动参数", hint: "PACK:* 作用域，不盖 ALL" }
];

// 7 advanced switches collapsed by default
const ADVANCED_7_SWITCHES: Array<{
  key: keyof ExchangeAttachOptions;
  label: string;
  hint: string;
  sameOrgOnly?: boolean;
}> = [
  { key: "include_raw_his_datasets", label: "原生 SQL 数据集", hint: "仅限 same_org 同构迁移", sameOrgOnly: true },
  { key: "include_local_dicts", label: "本地迁移业务字典", hint: "跨院自动剥离 his_id 键，源库零改动" },
  { key: "include_esb_custom_field_specs", label: "ESB 自定义字段规格", hint: "仅逻辑字段名与类型，无物理映射" },
  { key: "include_catalog_refs", label: "国家/省标三目与除外耗材", hint: "仅标准三目，不含院内对码" },
  { key: "include_drg_dip_pack", label: "DRG/DIP 2.0 字典版本", hint: "不含患者入组/特病病例" },
  { key: "include_approval_policies", label: "审批流路由策略模板", hint: "跨院副本自动归一化 dept/org 为 *" },
  { key: "include_wiki", label: "关联政策 Wiki 与溯源", hint: "知识页、引文与关系边" }
];

export const AttachOptionsSelector: React.FC<AttachOptionsSelectorProps> = ({
  preset,
  onPresetChange,
  options,
  onChange,
  distributionMode,
  onEstimate,
  estimateLoading,
  estimateResult
}) => {
  const [advOpen, setAdvOpen] = useState(false);

  const handleSelectPreset = (nextPreset: ExchangePreset) => {
    onPresetChange(nextPreset);
    const resolved = presetToExchangeAttachOptions(nextPreset);
    if (distributionMode === "cross_org") {
      resolved.include_raw_his_datasets = false;
    }
    onChange(resolved);
    if (nextPreset === "full_portable_pack" || nextPreset === "same_org_migration") {
      setAdvOpen(true);
    }
  };

  const activeAdvancedCount = ADVANCED_7_SWITCHES.filter((s) => Boolean(options[s.key])).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {/* Zero-mapping red line banner */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 7,
          padding: "7px 10px",
          borderRadius: 8,
          background: "#FEF2F2",
          border: "1px solid #FECACA",
          color: "#991B1B",
          fontSize: 11.5
        }}
      >
        <ShieldAlert size={14} style={{ flexShrink: 0 }} />
        <span>
          <strong>零对码红线</strong>：规则包与跨院分发不含院内对码（<code>item_mapping</code>），对码请前往「贯标与目录中心」独立维护。
        </span>
      </div>

      {/* 4 Presets */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6 }}>
        {PRESET_CARDS.map((card) => {
          const active = preset === card.key;
          const disabled = card.key === "same_org_migration" && distributionMode === "cross_org";
          return (
            <button
              key={card.key}
              type="button"
              disabled={disabled}
              onClick={() => handleSelectPreset(card.key)}
              style={{
                textAlign: "left",
                padding: "8px 9px",
                borderRadius: 8,
                border: active ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                background: disabled ? "#F8FAFC" : active ? "#EEF2FF" : "#FFFFFF",
                opacity: disabled ? 0.55 : 1,
                cursor: disabled ? "not-allowed" : "pointer"
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: active ? "#3730A3" : "#0F172A" }}>{card.title}</div>
              <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 2 }}>{card.desc}</div>
            </button>
          );
        })}
      </div>

      {/* 6 Core switches (1:1 aligned with standard_delivery) */}
      <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 7 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>核心附加数据（标准交付默认 6 项）</span>
          {onEstimate && (
            <button type="button" className="btn btn-sm" onClick={onEstimate} disabled={Boolean(estimateLoading)}>
              <Sparkles size={12} /> {estimateLoading ? "预估中..." : "预估导出体量"}
            </button>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "6px 12px" }}>
          {CORE_6_SWITCHES.map((item) => (
            <label key={item.key} style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 12, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={Boolean(options[item.key])}
                onChange={(e) => onChange({ ...options, [item.key]: e.target.checked })}
                style={{ marginTop: 2 }}
              />
              <span>
                <strong style={{ color: "#0F172A" }}>{item.label}</strong>
                <span style={{ display: "block", fontSize: 10.5, color: "#64748B" }}>{item.hint}</span>
              </span>
            </label>
          ))}
        </div>

        {/* Collapsible 7 Advanced switches */}
        <div style={{ marginTop: 9, paddingTop: 8, borderTop: "1px solid #E2E8F0" }}>
          <button
            type="button"
            onClick={() => setAdvOpen((v) => !v)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              border: 0,
              background: "transparent",
              padding: 0,
              fontSize: 11.5,
              fontWeight: 700,
              color: "#4338CA",
              cursor: "pointer"
            }}
          >
            {advOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            高级附加数据（其余 7 项{activeAdvancedCount > 0 ? ` · 已选 ${activeAdvancedCount} 项` : ""}）
          </button>

          {advOpen && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "7px 12px", marginTop: 8 }}>
              {ADVANCED_7_SWITCHES.map((item) => {
                const blocked = Boolean(item.sameOrgOnly && distributionMode === "cross_org");
                return (
                  <div key={item.key}>
                    <label
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 6,
                        fontSize: 12,
                        cursor: blocked ? "not-allowed" : "pointer",
                        opacity: blocked ? 0.55 : 1
                      }}
                    >
                      <input
                        type="checkbox"
                        disabled={blocked}
                        checked={blocked ? false : Boolean(options[item.key])}
                        onChange={(e) => onChange({ ...options, [item.key]: e.target.checked })}
                        style={{ marginTop: 2 }}
                      />
                      <span>
                        <strong style={{ color: "#0F172A" }}>{item.label}</strong>
                        <span style={{ display: "block", fontSize: 10.5, color: "#64748B" }}>{item.hint}</span>
                      </span>
                    </label>
                    {item.key === "include_catalog_refs" && options.include_catalog_refs && (
                      <div style={{ marginLeft: 20, marginTop: 4, display: "flex", gap: 8, fontSize: 11 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          <input
                            type="radio"
                            name="catalog_ref_mode"
                            checked={(options.catalog_ref_mode || "referenced_only") === "referenced_only"}
                            onChange={() => onChange({ ...options, catalog_ref_mode: "referenced_only" as CatalogRefMode })}
                          />
                          仅引用子集
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 3 }}>
                          <input
                            type="radio"
                            name="catalog_ref_mode"
                            checked={options.catalog_ref_mode === "full"}
                            onChange={() => onChange({ ...options, catalog_ref_mode: "full" as CatalogRefMode })}
                          />
                          全量标准三目
                        </label>
                      </div>
                    )}
                    {item.key === "include_wiki" && options.include_wiki && (
                      <label style={{ marginLeft: 20, marginTop: 4, display: "flex", alignItems: "center", gap: 4, fontSize: 11 }}>
                        <input
                          type="checkbox"
                          checked={Boolean(options.include_wiki_raw_blobs)}
                          onChange={(e) => onChange({ ...options, include_wiki_raw_blobs: e.target.checked })}
                        />
                        附带政策原文存储键
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Optional live estimate badge strip */}
      {estimateResult && (
        <div
          style={{
            padding: "7px 10px",
            borderRadius: 8,
            background: "#EEF2FF",
            border: "1px solid #C7D2FE",
            fontSize: 11.5,
            color: "#312E81"
          }}
        >
          预计导出总行数：<strong>{estimateResult.total_rows}</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 4 }}>
            {Object.entries(estimateResult.counts)
              .filter(([, v]) => v > 0)
              .map(([k, v]) => (
                <span key={k} className="pill pill-gray" style={{ fontSize: 10.5 }}>
                  {k}: {v}
                </span>
              ))}
          </div>
          {estimateResult.warning_codes.length > 0 && (
            <div style={{ color: "#B45309", marginTop: 4 }}>
              预警：{estimateResult.warning_codes.join("、")}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
