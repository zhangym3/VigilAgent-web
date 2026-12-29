import React, { useEffect, useState } from "react";
import { AlertTriangle, Download, FileSpreadsheet, Lock, Upload } from "lucide-react";
import {
  BundleType,
  DEFAULT_STANDARD_DELIVERY_OPTIONS,
  DistributionMode,
  ExchangeAttachOptions,
  ExchangeModuleInfo,
  ExchangePreset,
  TabularRuleImportRes,
  downloadTabularExport,
  exportBundle,
  fetchExchangeModules,
  importRuleLedgerTabular
} from "../../api/exchangeApi";
import { AttachOptionsSelector } from "../../components/exchange/AttachOptionsSelector";

const TABULAR_TARGETS: Array<{ code: string; label: string }> = [
  { code: "rule_ledger", label: "规则台账（3 Sheet：台账/绑定/词条）" },
  { code: "std_drug", label: "国家药品目录 (std_drug)" },
  { code: "std_herb", label: "中药饮片目录 (std_herb)" },
  { code: "std_material", label: "医用耗材目录 (std_material)" },
  { code: "std_charge", label: "诊疗服务项目 (std_charge)" },
  { code: "std_disease", label: "ICD-10 疾病诊断" },
  { code: "std_operation", label: "ICD-9 手术操作" },
  { code: "std_category", label: "标准分类树" },
  { code: "his", label: "HIS 院内对码台账" },
  { code: "rule_group", label: "12 类控费专项分组" },
  { code: "drg_rate", label: "DRG 费率权重" },
  { code: "no_insur_item", label: "不上传编码清单" },
  { code: "chronic_policy", label: "慢特病政策（脱敏不含患者）" }
];

export const ExportBuilderTab: React.FC<{ onToast: (msg: string, isErr?: boolean) => void }> = ({ onToast }) => {
  const [modules, setModules] = useState<ExchangeModuleInfo[]>([]);
  const [bundleType, setBundleType] = useState<BundleType>("full_suite");
  const [distMode, setDistMode] = useState<DistributionMode>("cross_org");
  const [exportMode, setExportMode] = useState<"full" | "incremental">("full");
  const [sinceIso, setSinceIso] = useState("");
  const [incMapping, setIncMapping] = useState(false);
  const [showDrAdv, setShowDrAdv] = useState(false);
  const [showAttachExt, setShowAttachExt] = useState(false);
  const [extPreset, setExtPreset] = useState<ExchangePreset>("standard_delivery");
  const [extAttach, setExtAttach] = useState<ExchangeAttachOptions>({ ...DEFAULT_STANDARD_DELIVERY_OPTIONS });
  const [incOverride, setIncOverride] = useState(false);
  const [selectedTiers, setSelectedTiers] = useState<string[]>(["national", "province", "city"]);
  const [includeHospitalTier, setIncludeHospitalTier] = useState(false);
  const [exportRegionPacks, setExportRegionPacks] = useState("");
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [releaseTag, setReleaseTag] = useState("");

  // Tabular export & whitelist rule ledger import
  const [tabTarget, setTabTarget] = useState("rule_ledger");
  const [tabFmt, setTabFmt] = useState<"xlsx" | "csv">("xlsx");
  const [tabKw, setTabKw] = useState("");
  const [ledgerFile, setLedgerFile] = useState<File | null>(null);
  const [ledgerRes, setLedgerRes] = useState<TabularRuleImportRes | null>(null);
  const [busy, setBusy] = useState("");

  useEffect(() => {
    void fetchExchangeModules()
      .then((res) => setModules(res.modules))
      .catch(() => setModules([]));
  }, []);

  const handleBundleExport = async () => {
    if (encrypt && !passphrase.trim()) {
      onToast("加密导出 (.vpkg.enc) 必须填写口令", true);
      return;
    }
    setBusy("bundle");
    try {
      const res = await exportBundle({
        bundle_type: bundleType,
        export_mode: exportMode,
        since: exportMode === "incremental" && sinceIso ? sinceIso : null,
        distribution_mode: distMode,
        format: encrypt ? "vpkg_enc" : "vpkg",
        encrypt_passphrase: encrypt ? passphrase.trim() : null,
        release_tag: releaseTag.trim() || null,
        include_item_mapping: distMode === "same_org" ? incMapping : false,
        include_org_overrides: incOverride,
        rule_tiers: selectedTiers.length > 0 ? selectedTiers : null,
        region_packs: exportRegionPacks.trim()
          ? exportRegionPacks.split(/[,，\s]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)
          : null,
        include_hospital_tier: includeHospitalTier,
        exchange_preset: showAttachExt ? extPreset : null,
        attach_options: showAttachExt ? extAttach : null
      });
      onToast(`已导出 ${res.filename}（任务 ${res.jobCode}）`);
      if (res.warningMessages.length > 0) {
        onToast(res.warningMessages.join("；"), true);
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : "导出失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleTabularExport = async () => {
    setBusy("tabular");
    try {
      await downloadTabularExport(tabTarget, tabFmt, tabKw);
      onToast(`已导出 ${tabTarget}.${tabFmt}`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "表格导出失败", true);
    } finally {
      setBusy("");
    }
  };

  const handleLedgerImport = async (dryRun: boolean) => {
    if (!ledgerFile) return;
    setBusy(dryRun ? "ledger-dry" : "ledger-commit");
    try {
      const res = await importRuleLedgerTabular(ledgerFile, dryRun);
      setLedgerRes(res);
      onToast(dryRun ? `规则台账预检完成：拟更新 ${res.updated_count} 条` : `规则台账回导完成：已更新 ${res.updated_count} 条`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : "回导失败", true);
    } finally {
      setBusy("");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Module stats strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 10 }}>
        {modules.map((m) => (
          <div key={m.code} className="va-card" style={{ padding: "10px 12px" }}>
            <div style={{ fontSize: 11, color: "#64748B", fontWeight: 600 }}>{m.layer} · {m.label}</div>
            <div className="tabular" style={{ fontSize: 19, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>{m.count.toLocaleString()}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 14, alignItems: "start" }}>
        {/* Left: .vpkg / .vpkg.enc builder */}
        <div className="va-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 11 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Download size={16} color="#0891B2" />
            <strong style={{ fontSize: 14.5 }}>标准化资产包导出（.vpkg.zip / .vpkg.enc）</strong>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>包范围 preset</div>
              <select className="select" value={bundleType} onChange={(e) => setBundleType(e.target.value as BundleType)} style={{ width: "100%", fontSize: 12.5 }}>
                <option value="full_suite">全量套件（L0 基础 + L1 构件 + L2 规则）</option>
                <option value="rule_bundle">规则资产包（词条/分组/策略/规则/绑定）</option>
                <option value="catalog_bundle">基础数据包（分类/三目/除外/DRG/慢病政策）</option>
              </select>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>分发模式</div>
              <select className="select" value={distMode} onChange={(e) => setDistMode(e.target.value as DistributionMode)} style={{ width: "100%", fontSize: 12.5 }}>
                <option value="cross_org">跨院分发（自动剔除敏感配置）</option>
                <option value="same_org">同构备份 / 灾备迁移</option>
              </select>
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <div>
              <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>导出方式</div>
              <select className="select" value={exportMode} onChange={(e) => setExportMode(e.target.value as "full" | "incremental")} style={{ width: "100%", fontSize: 12.5 }}>
                <option value="full">全量导出</option>
                <option value="incremental">增量导出（按 updated_at）</option>
              </select>
            </div>
            <input
              className="input"
              value={releaseTag}
              onChange={(e) => setReleaseTag(e.target.value)}
              placeholder="版本标签（如 2026.12-r1）"
              style={{ alignSelf: "end", fontSize: 12.5 }}
            />
          </div>

          {exportMode === "incremental" && (
            <input
              className="input"
              value={sinceIso}
              onChange={(e) => setSinceIso(e.target.value)}
              placeholder="起始时间 ISO（如 2026-12-01T00:00:00Z）"
              style={{ fontSize: 12 }}
            />
          )}

          <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 600, color: "#334155" }}>导出规则层级：</span>
              {([
                ["national", "国家"],
                ["province", "省份"],
                ["city", "地市"]
              ] as const).map(([tk, tl]) => (
                <label key={tk} style={{ display: "flex", alignItems: "center", gap: 4 }}>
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
              <label style={{ display: "flex", alignItems: "center", gap: 4, color: "#6D28D9", fontWeight: 600 }}>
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
                含本院层（默认剥离）
              </label>
            </div>
            <input
              className="input"
              value={exportRegionPacks}
              onChange={(e) => setExportRegionPacks(e.target.value)}
              placeholder="限定地区包编码（逗号分隔，留空导出全部已选层级，如 JL_PROVINCE_2026）"
              style={{ fontSize: 11.5 }}
            />
            {distMode === "cross_org" ? (
              <div style={{ fontSize: 11.5, color: "#991B1B", background: "#FEF2F2", border: "1px solid #FECACA", borderRadius: 6, padding: "5px 8px" }}>
                跨院分发自动跳过院内对码（<code>item_mapping</code>），对码请前往「贯标与目录中心」独立维护。
              </div>
            ) : (
              <div>
                <button
                  type="button"
                  onClick={() => setShowDrAdv((v) => !v)}
                  style={{ border: 0, background: "transparent", padding: 0, fontSize: 11.5, fontWeight: 600, color: "#B45309", cursor: "pointer" }}
                >
                  {showDrAdv ? "▾" : "▸"} 同构灾备高级选项（含院内对码备份）
                </button>
                {showDrAdv && (
                  <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5 }}>
                    <input type="checkbox" checked={incMapping} onChange={(e) => setIncMapping(e.target.checked)} />
                    包含院内 HIS 对码台账（item_mapping，仅限同构灾备恢复）
                  </label>
                )}
              </div>
            )}
            <div>
              <button
                type="button"
                onClick={() => setShowAttachExt((v) => !v)}
                style={{ border: 0, background: "transparent", padding: 0, fontSize: 11.5, fontWeight: 600, color: "#4338CA", cursor: "pointer" }}
              >
                {showAttachExt ? "▾" : "▸"} 可插拔底层支撑附加选项（13 项 · 6+7 渐进配置）
              </button>
              {showAttachExt && (
                <div style={{ marginTop: 6 }}>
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
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={incOverride} onChange={(e) => setIncOverride(e.target.checked)} />
              包含分院差异覆写（org_rule_override）
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <input type="checkbox" checked={encrypt} onChange={(e) => setEncrypt(e.target.checked)} />
              <Lock size={12} color="#D97706" /> 启用 AES-256-GCM 加密封装（输出 .vpkg.enc）
            </label>
            {encrypt && (
              <input
                type="password"
                className="input"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="输入加密口令（导入时需输入同一口令解密）"
                style={{ fontSize: 12 }}
              />
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button type="button" className="va-btn va-btn-accent" onClick={() => void handleBundleExport()} disabled={busy === "bundle"}>
              <Download size={14} /> {busy === "bundle" ? "正在打包..." : encrypt ? "加密导出 .vpkg.enc" : "打包下载 .vpkg.zip"}
            </button>
          </div>
        </div>

        {/* Right: Tabular export & whitelist rule ledger import */}
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div className="va-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <FileSpreadsheet size={16} color="#059669" />
              <strong style={{ fontSize: 14.5 }}>业务表格对称导出（防公式注入 & 文本防丢零）</strong>
            </div>
            <select className="select" value={tabTarget} onChange={(e) => setTabTarget(e.target.value)} style={{ width: "100%", fontSize: 12.5 }}>
              {TABULAR_TARGETS.map((t) => (
                <option key={t.code} value={t.code}>{t.label}</option>
              ))}
            </select>
            <div style={{ display: "flex", gap: 8 }}>
              <select className="select" value={tabFmt} onChange={(e) => setTabFmt(e.target.value as "xlsx" | "csv")} style={{ width: 110, fontSize: 12.5 }}>
                <option value="xlsx">.xlsx</option>
                <option value="csv">.csv (UTF-8)</option>
              </select>
              <input className="input" value={tabKw} onChange={(e) => setTabKw(e.target.value)} placeholder="关键词筛选（可选）" style={{ flex: 1, fontSize: 12.5 }} />
              <button type="button" className="va-btn va-btn-soft" onClick={() => void handleTabularExport()} disabled={busy === "tabular"}>
                <Download size={13} /> 导出
              </button>
            </div>
          </div>

          <div className="va-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Upload size={16} color="#4F46E5" />
              <strong style={{ fontSize: 14 }}>规则台账 Excel 白名单回导</strong>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B" }}>
              仅允许批量修改严重度、状态、生效期、适用范围等运维列，自动忽略 `ast_payload` 防止破坏逻辑。
            </div>
            <input type="file" accept=".xlsx,.csv" onChange={(e) => { setLedgerFile(e.target.files?.[0] || null); setLedgerRes(null); }} />
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" className="va-btn va-btn-sm" disabled={!ledgerFile || busy === "ledger-dry"} onClick={() => void handleLedgerImport(true)}>
                预检预览
              </button>
              <button type="button" className="va-btn va-btn-sm va-btn-accent" disabled={!ledgerFile || busy === "ledger-commit"} onClick={() => void handleLedgerImport(false)}>
                确认批量更新
              </button>
            </div>
            {ledgerRes && (
              <div style={{ fontSize: 12, padding: 8, borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0" }}>
                拟/已更新 <strong>{ledgerRes.updated_count}</strong> 条，未找到 {ledgerRes.not_found.length} 条。
                {ledgerRes.warnings.map((w, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", gap: 4, color: "#B45309", marginTop: 4 }}>
                    <AlertTriangle size={12} /> {w}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
