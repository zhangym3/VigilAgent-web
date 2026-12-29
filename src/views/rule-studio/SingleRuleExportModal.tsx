import React, { useEffect, useState } from "react";
import { Download, Package, X } from "lucide-react";
import {
  DistributionMode,
  ExportFormat,
  SingleRuleAttachOptions,
  SingleRulePreset,
  exportSingleRule
} from "../../api/exchangeApi";

interface SingleRuleExportModalProps {
  open: boolean;
  ruleCode: string;
  ruleName: string;
  onClose: () => void;
  onExported: (msg: string) => void;
}

const PRESET_DEFS: Array<{
  key: SingleRulePreset;
  title: string;
  desc: string;
  options: SingleRuleAttachOptions;
}> = [
  {
    key: "rule_only",
    title: "极简档（仅规则本体）",
    desc: "仅导出规则 AST、动作与适用范围",
    options: {
      include_bindings: false,
      include_terms: false,
      include_indicators: false,
      include_item_groups: false,
      include_catalog_refs: false,
      include_policies: false,
      include_his_datasets: false,
      include_wiki: false,
      include_contract_datasets: false,
      include_local_dicts: false
    }
  },
  {
    key: "rule_with_deps",
    title: "标准档（默认推荐）",
    desc: "规则本体 + 3D 绑定 + 原子词条",
    options: {
      include_bindings: true,
      include_terms: true,
      include_indicators: false,
      include_item_groups: false,
      include_catalog_refs: false,
      include_policies: false,
      include_his_datasets: false,
      include_wiki: false,
      include_contract_datasets: false,
      include_local_dicts: false
    }
  },
  {
    key: "rule_full_closure",
    title: "全链路闭环档",
    desc: "含分组/三目/策略/Wiki（数据集默认关闭）",
    options: {
      include_bindings: true,
      include_terms: true,
      include_indicators: true,
      include_item_groups: true,
      include_catalog_refs: true,
      include_policies: true,
      include_his_datasets: false,
      include_wiki: true,
      include_contract_datasets: false,
      include_local_dicts: false
    }
  }
];

const OPTION_LABELS: Array<{ key: keyof SingleRuleAttachOptions; label: string; hint?: string }> = [
  { key: "include_bindings", label: "3D 规则绑定", hint: "item / category / interface 含排除绑定" },
  { key: "include_terms", label: "原子词条 (rule_term)", hint: "AST 引用的词条定义" },
  { key: "include_indicators", label: "临床指标定义", hint: "按三重索引提取的指标解析器" },
  { key: "include_item_groups", label: "12 类专项分组", hint: "自动消解编码映射并保持引用一致" },
  { key: "include_catalog_refs", label: "关联三目与除外耗材", hint: "std_item / 祖先分类 / exclude_material（不含对码）" },
  { key: "include_policies", label: "通用业务策略", hint: "自动过滤环境敏感项与黑名单" },
  { key: "include_contract_datasets", label: "契约逻辑数据集模板", hint: "剥离源院连接与 SQL，跨院安全可移植" },
  { key: "include_local_dicts", label: "本地迁移业务字典", hint: "跨院自动剥离 his_id 键，源库零改动" },
  { key: "include_his_datasets", label: "HIS 数据集 SQL 模板", hint: "仅 SQL 与字段映射，永不含 DSN 凭据" },
  { key: "include_wiki", label: "溯源政策 Wiki 页", hint: "关联知识页、引文与关系边" }
];

export const SingleRuleExportModal: React.FC<SingleRuleExportModalProps> = ({
  open,
  ruleCode,
  ruleName,
  onClose,
  onExported
}) => {
  const [preset, setPreset] = useState<SingleRulePreset>("rule_with_deps");
  const [opts, setOpts] = useState<SingleRuleAttachOptions>(PRESET_DEFS[1].options);
  const [distMode, setDistMode] = useState<DistributionMode>("cross_org");
  const [format, setFormat] = useState<ExportFormat>("auto");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (open) {
      setErr("");
      setPreset("rule_with_deps");
      setOpts(PRESET_DEFS[1].options);
      setDistMode("cross_org");
      setFormat("auto");
    }
  }, [open, ruleCode]);

  if (!open) return null;

  const applyPreset = (key: SingleRulePreset) => {
    setPreset(key);
    const found = PRESET_DEFS.find((p) => p.key === key);
    if (found) setOpts({ ...found.options });
  };

  const handleExport = async () => {
    setBusy(true);
    setErr("");
    try {
      const res = await exportSingleRule(ruleCode, {
        preset,
        attach_options: opts,
        distribution_mode: distMode,
        format
      });
      onExported(
        `已导出 ${res.filename}（任务 ${res.jobCode || "已完成"}）${res.warningMessages.length > 0 ? `；预警：${res.warningMessages.join("；")}` : ""}`
      );
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "导出失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 660 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Package size={18} color="#4F46E5" />
            <strong style={{ fontSize: 15.5 }}>导出单条规则</strong>
            <span className="va-pill va-pill-indigo" style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
              {ruleCode}
            </span>
          </div>
          <button type="button" onClick={onClose} style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748B" }}>
            <X size={16} />
          </button>
        </div>
        <div style={{ fontSize: 12.5, color: "#475569", marginBottom: 12 }}>
          目标规则：<strong>{ruleName || ruleCode}</strong>
        </div>

        {/* 3 Presets */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, marginBottom: 14 }}>
          {PRESET_DEFS.map((p) => {
            const active = preset === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => applyPreset(p.key)}
                style={{
                  textAlign: "left",
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: active ? "1.5px solid #4F46E5" : "1px solid #E2E8F0",
                  background: active ? "#EEF2FF" : "#FFFFFF",
                  cursor: "pointer"
                }}
              >
                <div style={{ fontSize: 12.5, fontWeight: 700, color: active ? "#3730A3" : "#0F172A" }}>{p.title}</div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 3 }}>{p.desc}</div>
              </button>
            );
          })}
        </div>

        {/* 8 toggles */}
        <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 8 }}>
            可选附带相关数据配置（可自由微调）
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px 14px" }}>
            {OPTION_LABELS.map((item) => (
              <label key={item.key} style={{ display: "flex", alignItems: "flex-start", gap: 6, fontSize: 12, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={Boolean(opts[item.key])}
                  onChange={(e) => setOpts((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                  style={{ marginTop: 2 }}
                />
                <span>
                  <strong style={{ color: "#0F172A" }}>{item.label}</strong>
                  {item.hint && <span style={{ display: "block", fontSize: 11, color: "#64748B" }}>{item.hint}</span>}
                </span>
              </label>
            ))}
          </div>
        </div>

        {/* Mode & Format */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
          <div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>分发模式</div>
            <select className="select" value={distMode} onChange={(e) => setDistMode(e.target.value as DistributionMode)} style={{ width: "100%", fontSize: 12.5 }}>
              <option value="cross_org">跨院分发（自动剔除环境敏感策略）</option>
              <option value="same_org">同构备份 / 迁移（保留完整参数）</option>
            </select>
          </div>
          <div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>导出格式</div>
            <select className="select" value={format} onChange={(e) => setFormat(e.target.value as ExportFormat)} style={{ width: "100%", fontSize: 12.5 }}>
              <option value="auto">自动（≤2000 行输出 .vrule.json）</option>
              <option value="vrule_json">轻量可读 JSON（.vrule.json）</option>
              <option value="vpkg">标准压缩包（.vpkg.zip）</option>
            </select>
          </div>
        </div>

        {err && (
          <div style={{ padding: "8px 10px", borderRadius: 8, background: "#FEF2F2", color: "#DC2626", fontSize: 12, marginBottom: 10 }}>
            {err}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button type="button" className="va-btn va-btn-sm" onClick={onClose}>取消</button>
          <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void handleExport()} disabled={busy}>
            <Download size={13} /> {busy ? "正在打包..." : "打包并下载"}
          </button>
        </div>
      </div>
    </div>
  );
};
