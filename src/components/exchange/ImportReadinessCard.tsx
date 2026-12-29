import React from "react";
import { AlertTriangle, CheckCircle2, Info, Layers, ShieldAlert } from "lucide-react";
import {
  DeprecatedRulePreviewItem,
  ExchangeAttachOptions,
  OverrideConflictItem,
  PackPolicyMergeMode,
  ReadinessReport
} from "../../api/exchangeApi";

interface ImportReadinessCardProps {
  availableAttachments?: Record<string, number>;
  adoptAttachments: ExchangeAttachOptions;
  onAdoptChange: (next: ExchangeAttachOptions) => void;
  packPolicyMergeMode: PackPolicyMergeMode;
  onPackPolicyMergeModeChange: (mode: PackPolicyMergeMode) => void;
  readinessReport?: ReadinessReport;
  overrideConflicts?: OverrideConflictItem[];
  deprecatedRulesPreview?: DeprecatedRulePreviewItem[];
  applyDeprecations: boolean;
  onApplyDeprecationsChange: (val: boolean) => void;
  ignoredAttachments?: string[];
  sharedAssetsInPackage?: string[];
}

const PRUNE_ITEMS: Array<{ key: keyof ExchangeAttachOptions; countKey: string; label: string }> = [
  { key: "include_bindings", countKey: "bindings", label: "3D 规则绑定" },
  { key: "include_terms", countKey: "terms", label: "原子词条" },
  { key: "include_indicators", countKey: "indicators", label: "临床指标" },
  { key: "include_item_groups", countKey: "item_groups", label: "专项分组" },
  { key: "include_contract_datasets", countKey: "contract_datasets", label: "契约数据集" },
  { key: "include_pack_policies", countKey: "pack_policies", label: "省包参数" },
  { key: "include_local_dicts", countKey: "local_dicts", label: "本地字典" },
  { key: "include_esb_custom_field_specs", countKey: "esb_custom_field_specs", label: "ESB 字段规格" },
  { key: "include_catalog_refs", countKey: "catalog_refs", label: "标准三目" },
  { key: "include_drg_dip_pack", countKey: "drg_dip_pack", label: "DRG 字典" },
  { key: "include_approval_policies", countKey: "approval_policies", label: "审批策略" },
  { key: "include_wiki", countKey: "wiki", label: "溯源 Wiki" }
];

export const ImportReadinessCard: React.FC<ImportReadinessCardProps> = ({
  availableAttachments,
  adoptAttachments,
  onAdoptChange,
  packPolicyMergeMode,
  onPackPolicyMergeModeChange,
  readinessReport,
  overrideConflicts,
  deprecatedRulesPreview,
  applyDeprecations,
  onApplyDeprecationsChange,
  ignoredAttachments,
  sharedAssetsInPackage
}) => {
  const counts = availableAttachments || {};
  const disableableDeps = (deprecatedRulesPreview || []).filter((d) => d.will_disable_if_applied);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
      {/* Ignored legacy item_mapping notice */}
      {ignoredAttachments && ignoredAttachments.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 6,
            padding: "7px 10px",
            borderRadius: 8,
            background: "#FFFBEB",
            border: "1px solid #FCD34D",
            color: "#92400E",
            fontSize: 11.5
          }}
        >
          <ShieldAlert size={14} style={{ flexShrink: 0 }} />
          <span>已自动忽略并保护目标院数据：<strong>{ignoredAttachments.join("、")}</strong>（零写入）</span>
        </div>
      )}

      {/* 1. Readiness report */}
      {readinessReport && (
        <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 10, background: "#F8FAFC", fontSize: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
            <span style={{ fontWeight: 700, color: "#0F172A", display: "inline-flex", alignItems: "center", gap: 5 }}>
              <CheckCircle2 size={14} color={readinessReport.data_pending_rules_count === 0 ? "#059669" : "#D97706"} />
              目标院底层数据就绪度体检
            </span>
            <span style={{ fontSize: 11.5 }}>
              就绪 <strong style={{ color: "#059669" }}>{readinessReport.ready_rules_count}</strong> 条 · 待接数据{" "}
              <strong style={{ color: readinessReport.data_pending_rules_count > 0 ? "#D97706" : "#64748B" }}>
                {readinessReport.data_pending_rules_count}
              </strong>{" "}
              条
            </span>
          </div>
          {(readinessReport.missing_contracts.length > 0 ||
            readinessReport.missing_emr_buckets.length > 0 ||
            readinessReport.missing_dept_attrs.length > 0 ||
            readinessReport.policy_shadowed_keys.length > 0) && (
            <div style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 11.5, color: "#475569" }}>
              {readinessReport.missing_contracts.length > 0 && (
                <div>缺失契约映射：<code style={{ color: "#B45309" }}>{readinessReport.missing_contracts.join("、")}</code></div>
              )}
              {readinessReport.missing_emr_buckets.length > 0 && (
                <div>缺失 EMR 文书管道：<code style={{ color: "#B45309" }}>{readinessReport.missing_emr_buckets.join("、")}</code></div>
              )}
              {readinessReport.missing_dept_attrs.length > 0 && (
                <div>待标定科室属性：<code style={{ color: "#B45309" }}>{readinessReport.missing_dept_attrs.join("、")}</code></div>
              )}
              {readinessReport.policy_shadowed_keys.length > 0 && (
                <div>被本院 ALL 层遮盖参数：<code style={{ color: "#6D28D9" }}>{readinessReport.policy_shadowed_keys.join("、")}</code></div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 2. Override conflicts & deprecated rules */}
      {((overrideConflicts && overrideConflicts.length > 0) ||
        (deprecatedRulesPreview && deprecatedRulesPreview.length > 0)) && (
        <div style={{ border: "1px solid #FCD34D", borderRadius: 10, padding: 10, background: "#FFFBEB", fontSize: 11.5, display: "flex", flexDirection: "column", gap: 6 }}>
          {overrideConflicts && overrideConflicts.length > 0 && (
            <div style={{ display: "flex", alignItems: "flex-start", gap: 6, color: "#92400E" }}>
              <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>
                检测到 <strong>{overrideConflicts.length}</strong> 条医共体分院/本院覆写关联本次升级规则
                {overrideConflicts.some((c) => c.lock_changed) && "（含 lock_against_override 变更）"}。
              </span>
            </div>
          )}
          {deprecatedRulesPreview && deprecatedRulesPreview.length > 0 && (
            <label style={{ display: "flex", alignItems: "flex-start", gap: 6, color: "#78350F", cursor: disableableDeps.length > 0 ? "pointer" : "not-allowed" }}>
              <input
                type="checkbox"
                checked={applyDeprecations}
                disabled={disableableDeps.length === 0}
                onChange={(e) => onApplyDeprecationsChange(e.target.checked)}
                style={{ marginTop: 2 }}
              />
              <span>
                <strong>启用退役规则软停用</strong>（默认关闭，保护既有脚本；勾选后将本包内 {disableableDeps.length} 条退役规则置为 <code>disabled</code>，可随核心 5 表快照回滚恢复）。
              </span>
            </label>
          )}
        </div>
      )}

      {/* 3. Secondary pruning & policy merge mode */}
      <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 10, fontSize: 12 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 7, flexWrap: "wrap", gap: 6 }}>
          <span style={{ fontWeight: 700, color: "#334155", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <Layers size={13} color="#4F46E5" /> 导入端二次裁剪
          </span>
          <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5 }}>
            <span>省包参数策略：</span>
            <select
              className="input"
              value={packPolicyMergeMode}
              onChange={(e) => onPackPolicyMergeModeChange(e.target.value as PackPolicyMergeMode)}
              style={{ fontSize: 11.5, padding: "2px 6px" }}
            >
              <option value="merge_into_pack_layer">写入 PACK 层（默认安全）</option>
              <option value="skip_existing">跳过已有参数</option>
              <option value="overwrite">覆盖 PACK 层</option>
            </select>
          </label>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "5px 10px" }}>
          {PRUNE_ITEMS.map((it) => {
            const cnt = counts[it.countKey] ?? 0;
            return (
              <label key={it.key} style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11.5, color: cnt > 0 ? "#0F172A" : "#94A3B8" }}>
                <input
                  type="checkbox"
                  disabled={cnt === 0}
                  checked={cnt > 0 && Boolean(adoptAttachments[it.key])}
                  onChange={(e) => onAdoptChange({ ...adoptAttachments, [it.key]: e.target.checked })}
                />
                {it.label}（{cnt}）
              </label>
            );
          })}
        </div>
      </div>

      {/* Shared assets non-deletion rollback notice */}
      {sharedAssetsInPackage && sharedAssetsInPackage.length > 0 && (
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: 6,
            padding: "7px 10px",
            borderRadius: 8,
            background: "#F0F9FF",
            border: "1px solid #BAE6FD",
            color: "#0C4A6E",
            fontSize: 11.5
          }}
        >
          <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>
            共享基础目录回滚提示：包内含 <strong>{sharedAssetsInPackage.join("、")}</strong>。一键回滚仅还原核心 5 表与契约数据集，上述共享目录默认保留不物理删除，避免误伤其他在用规则。
          </span>
        </div>
      )}
    </div>
  );
};
