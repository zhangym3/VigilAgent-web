import React, { useEffect, useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  HardDriveDownload,
  Lock,
  ShieldCheck,
  SlidersHorizontal
} from "lucide-react";
import {
  BundleType,
  DEFAULT_STANDARD_DELIVERY_OPTIONS,
  DistributionMode,
  ExchangeAttachOptions,
  ExchangeModuleInfo,
  ExchangePreset,
  exportBundle,
  fetchExchangeModules
} from "../../api/exchangeApi";
import { AttachOptionsSelector } from "../../components/exchange/AttachOptionsSelector";
import { labelModule } from "./exchangeLabels";

type SceneId = "share_hospital" | "backup_migrate" | "rules_only" | "catalog_only";

interface SceneCardDef {
  id: SceneId;
  title: string;
  badge?: string;
  desc: string;
  bundleType: BundleType;
  distMode: DistributionMode;
  includeHospital: boolean;
  icon: React.ReactNode;
}

const SCENE_CARDS: SceneCardDef[] = [
  {
    id: "share_hospital",
    title: "发给其他医院 / 成员分院",
    badge: "推荐",
    desc: "打包全套标准目录、指标与规则，自动剔除本院私有规则和院内 HIS 对码。",
    bundleType: "full_suite",
    distMode: "cross_org",
    includeHospital: false,
    icon: <Building2 size={16} />
  },
  {
    id: "backup_migrate",
    title: "本院完整备份 / 测试迁生产",
    desc: "保留本院自定义规则与差异设置；展开高级选项后可连同院内 HIS 对码一并备份。",
    bundleType: "full_suite",
    distMode: "same_org",
    includeHospital: true,
    icon: <HardDriveDownload size={16} />
  },
  {
    id: "rules_only",
    title: "只打包规则与专项分组",
    desc: "不包含几十万条国家目录，体积小巧，适合快速同步或更新控费规则。",
    bundleType: "rule_bundle",
    distMode: "cross_org",
    includeHospital: false,
    icon: <ShieldCheck size={16} />
  },
  {
    id: "catalog_only",
    title: "只打包基础目录与政策",
    desc: "仅包含国家/省标准目录、分类树、DRG 权重及脱敏后的慢特病政策。",
    bundleType: "catalog_bundle",
    distMode: "cross_org",
    includeHospital: false,
    icon: <Database size={16} />
  }
];

function toIsoFromLocalInput(val: string): string | null {
  if (!val.trim()) return null;
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString();
}

export const ExportBuilderTab: React.FC<{ onToast: (msg: string, isErr?: boolean) => void }> = ({ onToast }) => {
  const [modules, setModules] = useState<ExchangeModuleInfo[]>([]);
  const [sceneId, setSceneId] = useState<SceneId>("share_hospital");
  const [bundleType, setBundleType] = useState<BundleType>("full_suite");
  const [distMode, setDistMode] = useState<DistributionMode>("cross_org");
  const [exportMode, setExportMode] = useState<"full" | "incremental">("full");
  const [sinceLocal, setSinceLocal] = useState("");
  const [releaseTag, setReleaseTag] = useState("");
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState("");

  // Advanced options (collapsed by default)
  const [advOpen, setAdvOpen] = useState(false);
  const [incMapping, setIncMapping] = useState(false);
  const [incOverride, setIncOverride] = useState(false);
  const [selectedTiers, setSelectedTiers] = useState<string[]>(["national", "province", "city"]);
  const [includeHospitalTier, setIncludeHospitalTier] = useState(false);
  const [exportRegionPacks, setExportRegionPacks] = useState("");
  const [showAttachExt, setShowAttachExt] = useState(false);
  const [extPreset, setExtPreset] = useState<ExchangePreset>("standard_delivery");
  const [extAttach, setExtAttach] = useState<ExchangeAttachOptions>({ ...DEFAULT_STANDARD_DELIVERY_OPTIONS });

  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchExchangeModules()
      .then((res) => setModules(res.modules))
      .catch(() => setModules([]));
  }, []);

  const applyScene = (scene: SceneCardDef) => {
    setSceneId(scene.id);
    setBundleType(scene.bundleType);
    setDistMode(scene.distMode);
    setIncludeHospitalTier(scene.includeHospital);
    setSelectedTiers(
      scene.includeHospital
        ? ["national", "province", "city", "hospital"]
        : ["national", "province", "city"]
    );
    if (scene.distMode === "cross_org") {
      setIncMapping(false);
    }
  };

  const handleBundleExport = async () => {
    if (encrypt && !passphrase.trim()) {
      onToast("已开启密码保护，请先填写加密口令", true);
      return;
    }
    if (exportMode === "incremental" && !toIsoFromLocalInput(sinceLocal)) {
      onToast("请选择「仅导出某时间后的改动」的起始时间", true);
      return;
    }
    setBusy(true);
    try {
      const res = await exportBundle({
        bundle_type: bundleType,
        export_mode: exportMode,
        since: exportMode === "incremental" ? toIsoFromLocalInput(sinceLocal) : null,
        distribution_mode: distMode,
        format: encrypt ? "vpkg_enc" : "vpkg",
        encrypt_passphrase: encrypt ? passphrase.trim() : null,
        release_tag: releaseTag.trim() || null,
        include_item_mapping: distMode === "same_org" ? incMapping : false,
        include_org_overrides: incOverride,
        rule_tiers: selectedTiers.length > 0 ? selectedTiers : null,
        region_packs: exportRegionPacks.trim()
          ? exportRegionPacks
              .split(/[,，\s]+/)
              .map((s) => s.trim().toUpperCase())
              .filter(Boolean)
          : null,
        include_hospital_tier: includeHospitalTier,
        exchange_preset: showAttachExt ? extPreset : null,
        attach_options: showAttachExt ? extAttach : null
      });
      onToast(`打包成功：已下载 ${res.filename}（任务号 ${res.jobCode}）`);
      if (res.warningMessages.length > 0) {
        onToast(res.warningMessages.join("；"), true);
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : "打包导出失败", true);
    } finally {
      setBusy(false);
    }
  };

  const activeScene = SCENE_CARDS.find((s) => s.id === sceneId) || SCENE_CARDS[0];
  const tierSummary = selectedTiers
    .map((t) => ({ national: "国家", province: "省份", city: "地市", hospital: "本院" }[t] || t))
    .join(" / ");

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Current data overview KPI strip */}
      {modules.length > 0 && (
        <div className="va-dx-kpi-strip" aria-label="当前本院资产概览">
          {modules.map((m) => (
            <div key={m.code} className="va-dx-kpi-tile" title={m.code}>
              <span className="va-dx-kpi-label">{labelModule(m.code)}</span>
              <span className="va-dx-kpi-value">{m.count.toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}

      {/* Step 1: Choose Scenario */}
      <div className="va-dx-card">
        <div>
          <div className="va-dx-step-title">
            <span className="va-dx-step-num">1</span>
            <span>选择导出用途</span>
          </div>
          <div className="va-dx-subtext" style={{ marginTop: 3 }}>
            不用记复杂参数，点选下方最符合你需求的场景，系统会自动帮你配好默认选项。
          </div>
        </div>

        <div className="va-dx-scene-grid">
          {SCENE_CARDS.map((card) => {
            const active = sceneId === card.id;
            return (
              <button
                key={card.id}
                type="button"
                className={`va-dx-scene-card ${active ? "active" : ""}`}
                onClick={() => applyScene(card)}
              >
                <div className="va-dx-scene-top">
                  <span className="va-dx-scene-icon">{card.icon}</span>
                  {card.badge && <span className="va-dx-badge va-dx-badge-cyan">{card.badge}</span>}
                </div>
                <div className="va-dx-scene-title">{card.title}</div>
                <div className="va-dx-scene-desc">{card.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Step 2: Common Settings */}
      <div className="va-dx-card">
        <div className="va-dx-step-title">
          <span className="va-dx-step-num">2</span>
          <span>常用设置</span>
        </div>

        <div className="va-dx-two-col">
          <label className="va-dx-field">
            <span className="va-dx-field-label">版本备注名称（方便日后识别）</span>
            <input
              className="va-dx-input"
              value={releaseTag}
              onChange={(e) => setReleaseTag(e.target.value)}
              placeholder="例如：2027年1月标准规则包"
            />
          </label>

          <div className="va-dx-field">
            <span className="va-dx-field-label">导出数据范围</span>
            <div className="va-dx-seg" role="group" aria-label="导出数据范围">
              <button
                type="button"
                className={`va-dx-seg-btn ${exportMode === "full" ? "active" : ""}`}
                onClick={() => setExportMode("full")}
              >
                全部打包
              </button>
              <button
                type="button"
                className={`va-dx-seg-btn ${exportMode === "incremental" ? "active" : ""}`}
                onClick={() => setExportMode("incremental")}
              >
                仅导出某时间后的改动
              </button>
            </div>
          </div>
        </div>

        {exportMode === "incremental" && (
          <label className="va-dx-field" style={{ maxWidth: 320 }}>
            <span className="va-dx-field-label">起始时间（仅导出此时间之后新增或修改的记录）</span>
            <input
              type="datetime-local"
              className="va-dx-input"
              value={sinceLocal}
              onChange={(e) => setSinceLocal(e.target.value)}
            />
          </label>
        )}

        <label className={`va-dx-toggle-card ${encrypt ? "active" : ""}`}>
          <input
            type="checkbox"
            checked={encrypt}
            onChange={(e) => setEncrypt(e.target.checked)}
          />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "#0f172a" }}>
              <Lock size={14} color={encrypt ? "#b45309" : "#64748b"} />
              给安装包设置打开密码（推荐用于外发文件）
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 2 }}>
              开启后生成加密文件 <code>.vpkg.enc</code>，接收方导入时需输入同一密码才能解包。
            </div>
            {encrypt && (
              <input
                type="password"
                className="va-dx-input"
                style={{ marginTop: 8, maxWidth: 340 }}
                value={passphrase}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="请输入加密口令（请妥善保管）"
              />
            )}
          </div>
        </label>

        {distMode === "cross_org" ? (
          <div className="va-dx-callout info">
            <ShieldCheck size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>已自动安全脱敏：</strong>发给其他医院时，系统会自动剔除本院 HIS 对码与敏感连接信息，接收方导入不会污染对方院内数据。
            </span>
          </div>
        ) : (
          <div className="va-dx-callout warn">
            <HardDriveDownload size={15} style={{ flexShrink: 0, marginTop: 1 }} />
            <span>
              <strong>同院备份模式：</strong>仅建议用于本院灾备恢复或测试环境迁移至生产环境，请勿直接发给外部医院。
            </span>
          </div>
        )}
      </div>

      {/* Step 3: Collapsible Advanced Options */}
      <div className="va-dx-adv-box">
        <button
          type="button"
          className="va-dx-adv-toggle"
          onClick={() => setAdvOpen((v) => !v)}
          aria-expanded={advOpen}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            <SlidersHorizontal size={15} color="#0891b2" />
            <span>高级选项（默认已配好，实施/运维按需展开）</span>
          </span>
          {advOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </button>

        {advOpen && (
          <div className="va-dx-adv-body">
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", fontSize: 12.5 }}>
              <span style={{ fontWeight: 600, color: "#334155" }}>包含的规则层级：</span>
              {(
                [
                  ["national", "国家级"],
                  ["province", "省级"],
                  ["city", "地市级"]
                ] as const
              ).map(([tk, tl]) => (
                <label key={tk} style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={selectedTiers.includes(tk)}
                    onChange={(e) =>
                      setSelectedTiers((prev) =>
                        e.target.checked ? [...new Set([...prev, tk])] : prev.filter((x) => x !== tk)
                      )
                    }
                  />
                  {tl}
                </label>
              ))}
              <label style={{ display: "inline-flex", alignItems: "center", gap: 5, color: "#6d28d9", fontWeight: 600, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={includeHospitalTier}
                  onChange={(e) => {
                    const ck = e.target.checked;
                    setIncludeHospitalTier(ck);
                    setSelectedTiers((prev) =>
                      ck ? [...new Set([...prev, "hospital"])] : prev.filter((x) => x !== "hospital")
                    );
                  }}
                />
                含本院自定义层
              </label>
            </div>

            <label className="va-dx-field">
              <span className="va-dx-field-label">限定地区规则包编码（可选，多个用逗号隔开）</span>
              <input
                className="va-dx-input"
                value={exportRegionPacks}
                onChange={(e) => setExportRegionPacks(e.target.value)}
                placeholder="留空则导出全部已选层级；示例：JL_PROVINCE_2026"
              />
            </label>

            {distMode === "same_org" && (
              <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={incMapping}
                  onChange={(e) => setIncMapping(e.target.checked)}
                />
                同时备份本院 HIS 对码台账（<code>item_mapping</code>，仅限同院灾备恢复）
              </label>
            )}

            <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={incOverride}
                onChange={(e) => setIncOverride(e.target.checked)}
              />
              包含分院差异覆写记录（<code>org_rule_override</code>）
            </label>

            <div>
              <button
                type="button"
                className="va-dx-btn va-dx-btn-sm"
                onClick={() => setShowAttachExt((v) => !v)}
              >
                {showAttachExt ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                精细勾选附属支撑项（13 项，默认按标准交付包）
              </button>
              {showAttachExt && (
                <div style={{ marginTop: 10 }}>
                  <AttachOptionsSelector
                    preset={extPreset}
                    onPresetChange={setExtPreset}
                    options={extAttach}
                    onChange={setExtAttach}
                    distributionMode={distMode}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Action Bar */}
      <div className="va-dx-action-bar">
        <div className="va-dx-summary-line">
          即将打包：<strong>{activeScene.title}</strong> ·{" "}
          {exportMode === "full" ? "全量" : "增量"} · 规则层级（{tierSummary || "未选"}）·{" "}
          {encrypt ? "加密文件 (.vpkg.enc)" : "标准文件 (.vpkg.zip)"}
          {releaseTag.trim() ? ` · 标签「${releaseTag.trim()}」` : ""}
        </div>
        <button
          type="button"
          className="va-dx-btn va-dx-btn-primary"
          disabled={busy}
          onClick={() => void handleBundleExport()}
        >
          <Download size={15} />
          {busy ? "正在打包生成文件..." : encrypt ? "加密打包下载" : "立即打包下载"}
        </button>
      </div>
    </div>
  );
};
