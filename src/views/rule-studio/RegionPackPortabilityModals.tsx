import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileArchive,
  Lock,
  PackageCheck,
  ShieldCheck,
  Upload,
  X
} from "lucide-react";
import {
  BundleConflictPolicy,
  DEFAULT_STANDARD_DELIVERY_OPTIONS,
  ExchangeAttachOptions,
  ExchangeEstimateRes,
  ExchangePreset,
  PackPolicyMergeMode,
  PublishPolicy,
  RegionPackInstallCommitRes,
  RegionPackInstallPreviewRes,
  commitRegionPackInstall,
  estimateExchangeExport,
  exportRegionPacks,
  previewRegionPackInstall
} from "../../api/exchangeApi";
import { AttachOptionsSelector } from "../../components/exchange/AttachOptionsSelector";
import { ImportReadinessCard } from "../../components/exchange/ImportReadinessCard";
import { RULE_TIER_META, RegionPackItem } from "./ruleTypes";

// ---------------------------------------------------------------------------
// 1. Region Pack Export Modal
// ---------------------------------------------------------------------------
interface RegionPackExportModalProps {
  open: boolean;
  packs: RegionPackItem[];
  initialPackCodes?: string[];
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
}

export const RegionPackExportModal: React.FC<RegionPackExportModalProps> = ({
  open,
  packs,
  initialPackCodes,
  onClose,
  onNotify
}) => {
  const [selectedCodes, setSelectedCodes] = useState<string[]>([]);
  const [includeChildren, setIncludeChildren] = useState(true);
  const [includeGroups, setIncludeGroups] = useState(true);
  const [includeFeatures, setIncludeFeatures] = useState(true);
  const [onlyVerified, setOnlyVerified] = useState(false);
  const [preset, setPreset] = useState<ExchangePreset>("standard_delivery");
  const [attachOptions, setAttachOptions] = useState<ExchangeAttachOptions>({ ...DEFAULT_STANDARD_DELIVERY_OPTIONS });
  const [estimateRes, setEstimateRes] = useState<ExchangeEstimateRes | null>(null);
  const [estLoading, setEstLoading] = useState(false);
  const [format, setFormat] = useState<"vpkg" | "vpkg_enc">("vpkg");
  const [passphrase, setPassphrase] = useState("");
  const [releaseTag, setReleaseTag] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setSelectedCodes(initialPackCodes && initialPackCodes.length > 0 ? [...initialPackCodes] : []);
    setIncludeChildren(true);
    setIncludeGroups(true);
    setIncludeFeatures(true);
    setOnlyVerified(false);
    setPreset("standard_delivery");
    setAttachOptions({ ...DEFAULT_STANDARD_DELIVERY_OPTIONS });
    setEstimateRes(null);
    setFormat("vpkg");
    setPassphrase("");
    setReleaseTag("");
    setErr("");
  }, [open, initialPackCodes]);

  const provinces = useMemo(() => packs.filter((p) => p.tier === "province"), [packs]);
  const cities = useMemo(() => packs.filter((p) => p.tier === "city"), [packs]);

  const autoIncludedCities = useMemo(() => {
    if (!includeChildren) return [];
    const selProvs = new Set(
      selectedCodes.filter((c) => packs.find((p) => p.pack_code === c)?.tier === "province")
    );
    return cities.filter(
      (c) => c.parent_pack_code && selProvs.has(c.parent_pack_code) && !selectedCodes.includes(c.pack_code)
    );
  }, [includeChildren, selectedCodes, packs, cities]);

  const finalPackSet = useMemo(() => {
    const s = new Set(selectedCodes);
    for (const c of autoIncludedCities) s.add(c.pack_code);
    return s;
  }, [selectedCodes, autoIncludedCities]);

  const estimatedRules = useMemo(
    () =>
      packs
        .filter((p) => finalPackSet.has(p.pack_code))
        .reduce((acc, p) => acc + (onlyVerified ? p.verified_rule_count ?? 0 : p.rule_count ?? 0), 0),
    [packs, finalPackSet, onlyVerified]
  );

  const toggleCode = (code: string) => {
    setSelectedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  if (!open) return null;

  const handleEstimate = async () => {
    if (selectedCodes.length === 0) {
      setErr("请先选择至少一个地区包再预估体量");
      return;
    }
    setEstLoading(true);
    setErr("");
    try {
      const res = await estimateExchangeExport({
        channel: "region_pack",
        distribution_mode: "cross_org",
        pack_codes: selectedCodes,
        include_child_packs: includeChildren,
        only_verified: onlyVerified,
        preset,
        attach_options: attachOptions
      });
      setEstimateRes(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "预估失败");
    } finally {
      setEstLoading(false);
    }
  };

  const handleExport = async () => {
    if (selectedCodes.length === 0) {
      setErr("请至少选择一个要导出的地区包");
      return;
    }
    if (format === "vpkg_enc" && !passphrase.trim()) {
      setErr("加密导出 (.vpkg.enc) 必须设置保护口令");
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const res = await exportRegionPacks({
        pack_codes: selectedCodes,
        include_child_packs: includeChildren,
        include_item_groups: attachOptions.include_item_groups,
        include_data_features: attachOptions.include_terms || attachOptions.include_indicators,
        only_verified: onlyVerified,
        distribution_mode: "cross_org",
        format,
        encrypt_passphrase: format === "vpkg_enc" ? passphrase.trim() : null,
        release_tag: releaseTag.trim() || null,
        preset,
        attach_options: attachOptions
      });
      onNotify(
        `已导出地区包「${res.filename}」（共 ${finalPackSet.size} 个地区包，SHA256: ${res.sha256.slice(0, 12)}…）`
      );
      if (res.warningMessages.length > 0) {
        onNotify(res.warningMessages.join("；"), true);
      }
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "导出地区包失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ width: "min(620px, 95vw)", maxHeight: "90vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Download size={17} color="#4F46E5" />
            <strong style={{ fontSize: 15 }}>导出地区规则包</strong>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        <div style={{ fontSize: 12, color: "#64748B", marginBottom: 12 }}>
          仅打包所选省/市地区包的定义、规则、3D 绑定及关联分组/词条，<strong>自动排除本院独有规则与其他地区包</strong>。
        </div>

        {err && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#B91C1C",
              fontSize: 12,
              marginBottom: 12
            }}
          >
            {err}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {/* Pack selector */}
          <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                选择要导出的地区包（已选 {selectedCodes.length} 个）
              </span>
              <span style={{ fontSize: 11.5, color: "#64748B" }}>
                预计打包 <strong>{finalPackSet.size}</strong> 个包 · 约 <strong>{estimatedRules}</strong> 条规则
              </span>
            </div>

            {provinces.length > 0 && (
              <div style={{ marginBottom: 8 }}>
                <div style={{ fontSize: 11, color: "#64748B", marginBottom: 5, fontWeight: 600 }}>省级包</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {provinces.map((p) => {
                    const checked = selectedCodes.includes(p.pack_code);
                    return (
                      <label
                        key={p.pack_code}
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
                        <input type="checkbox" checked={checked} onChange={() => toggleCode(p.pack_code)} />
                        <span>{p.pack_name}</span>
                        <span style={{ fontSize: 10.5, opacity: 0.75 }}>{p.rule_count ?? 0}条</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {cities.length > 0 && (
              <div>
                <div style={{ fontSize: 11, color: "#64748B", marginBottom: 5, fontWeight: 600 }}>地市 / 统筹区包</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {cities.map((c) => {
                    const checked = selectedCodes.includes(c.pack_code);
                    const autoInc = autoIncludedCities.some((x) => x.pack_code === c.pack_code);
                    return (
                      <label
                        key={c.pack_code}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 5,
                          padding: "4px 10px",
                          borderRadius: 999,
                          fontSize: 12,
                          cursor: "pointer",
                          border: `1px solid ${checked || autoInc ? RULE_TIER_META.city.color : "#CBD5E1"}`,
                          background: checked ? RULE_TIER_META.city.bg : autoInc ? "#EFF6FF" : "#FFFFFF",
                          color: checked || autoInc ? RULE_TIER_META.city.color : "#334155",
                          fontWeight: checked ? 600 : 400
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked || autoInc}
                          disabled={autoInc && !checked}
                          onChange={() => toggleCode(c.pack_code)}
                        />
                        <span>{c.pack_name}</span>
                        <span style={{ fontSize: 10.5, opacity: 0.75 }}>
                          {autoInc && !checked ? "随省包" : `${c.rule_count ?? 0}条`}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Options */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12 }}>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={includeChildren} onChange={(e) => setIncludeChildren(e.target.checked)} />
              <span>选中省包时同时打包下属地市包{autoIncludedCities.length > 0 ? `（+${autoIncludedCities.length}）` : ""}</span>
            </label>
            <label style={{ display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input type="checkbox" checked={onlyVerified} onChange={(e) => setOnlyVerified(e.target.checked)} />
              <span>仅导出已发布（verified）规则</span>
            </label>
          </div>

          <AttachOptionsSelector
            preset={preset}
            onPresetChange={setPreset}
            options={attachOptions}
            onChange={(next) => {
              setAttachOptions(next);
              setIncludeGroups(next.include_item_groups);
              setIncludeFeatures(next.include_terms || next.include_indicators);
            }}
            distributionMode="cross_org"
            onEstimate={() => void handleEstimate()}
            estimateLoading={estLoading}
            estimateResult={estimateRes}
          />
          <span style={{ display: "none" }}>{String(includeGroups)}{String(includeFeatures)}</span>

          {/* Release tag & Format */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>版本标签（可选）</span>
              <input
                className="input"
                value={releaseTag}
                onChange={(e) => setReleaseTag(e.target.value)}
                placeholder="例如：2026.12-jl-r1"
              />
            </label>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>导出格式</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${format === "vpkg" ? "btn-primary" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setFormat("vpkg")}
                >
                  标准包 .vpkg.zip
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${format === "vpkg_enc" ? "btn-primary" : ""}`}
                  style={{ flex: 1 }}
                  onClick={() => setFormat("vpkg_enc")}
                >
                  <Lock size={11} /> 加密 .vpkg.enc
                </button>
              </div>
            </div>
          </div>

          {format === "vpkg_enc" && (
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 600 }}>AES-256 加密口令（目标院安装时需输入）</span>
              <input
                className="input"
                type="password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder="请输入加密口令..."
              />
            </label>
          )}
        </div>

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy || selectedCodes.length === 0}
            onClick={() => void handleExport()}
          >
            <Download size={13} /> {busy ? "打包导出中..." : "立即导出下载"}
          </button>
        </div>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// 2. Region Pack Guided Install Modal (2-Step Preview -> Commit)
// ---------------------------------------------------------------------------
interface RegionPackInstallModalProps {
  open: boolean;
  onClose: () => void;
  onInstalled: (res: RegionPackInstallCommitRes) => void;
  onJumpToPack?: (packCode: string, tier: "province" | "city") => void;
}

export const RegionPackInstallModal: React.FC<RegionPackInstallModalProps> = ({
  open,
  onClose,
  onInstalled,
  onJumpToPack
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [decryptionKey, setDecryptionKey] = useState("");
  const [conflictPolicy, setConflictPolicy] = useState<BundleConflictPolicy>("upsert_merge");
  const [publishPolicy, setPublishPolicy] = useState<PublishPolicy>("force_draft");
  const [activateAfter, setActivateAfter] = useState(false);
  const [preview, setPreview] = useState<RegionPackInstallPreviewRes | null>(null);
  const [selectedPackCodes, setSelectedPackCodes] = useState<string[]>([]);
  const [adoptAttachments, setAdoptAttachments] = useState<ExchangeAttachOptions>({
    ...DEFAULT_STANDARD_DELIVERY_OPTIONS,
    include_local_dicts: true,
    include_esb_custom_field_specs: true,
    include_catalog_refs: true,
    include_drg_dip_pack: true,
    include_approval_policies: true,
    include_wiki: true
  });
  const [packPolicyMergeMode, setPackPolicyMergeMode] = useState<PackPolicyMergeMode>("merge_into_pack_layer");
  const [applyDeprecations, setApplyDeprecations] = useState(false);
  const [result, setResult] = useState<RegionPackInstallCommitRes | null>(null);
  const [busy, setBusy] = useState<"" | "preview" | "commit">("");
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setDecryptionKey("");
    setConflictPolicy("upsert_merge");
    setPublishPolicy("force_draft");
    setActivateAfter(false);
    setPreview(null);
    setSelectedPackCodes([]);
    setPackPolicyMergeMode("merge_into_pack_layer");
    setApplyDeprecations(false);
    setResult(null);
    setBusy("");
    setErr("");
  }, [open]);

  const isEncryptedFile = Boolean(file && file.name.toLowerCase().endsWith(".enc"));

  const runPreview = async (targetFile: File, keyOverride?: string, nextConflict?: BundleConflictPolicy) => {
    setBusy("preview");
    setErr("");
    try {
      const res = await previewRegionPackInstall(targetFile, {
        decryptionKey: (keyOverride ?? decryptionKey).trim() || undefined,
        conflictPolicy: nextConflict ?? conflictPolicy,
        publishPolicy
      });
      setPreview(res);
      setSelectedPackCodes(res.packs.map((p) => p.pack_code));
      if (!res.can_keep_status) {
        setPublishPolicy("force_draft");
      }
      // Safe default: auto-suggest activate only if admin & no admdvs mismatch
      setActivateAfter(Boolean(res.can_activate && res.region_admdvs_mismatches.length === 0));
    } catch (e) {
      setPreview(null);
      setErr(e instanceof Error ? e.message : "解析地区包失败");
    } finally {
      setBusy("");
    }
  };

  const handleFileSelected = (picked: File | null) => {
    if (!picked) return;
    setFile(picked);
    setPreview(null);
    setResult(null);
    setErr("");
    if (!picked.name.toLowerCase().endsWith(".enc")) {
      void runPreview(picked, "");
    }
  };

  const handleCommit = async () => {
    if (!preview || selectedPackCodes.length === 0) return;
    setBusy("commit");
    setErr("");
    try {
      const res = await commitRegionPackInstall({
        job_code: preview.job_code,
        conflict_policy: conflictPolicy,
        publish_policy: preview.can_keep_status ? publishPolicy : "force_draft",
        decryption_key: preview.was_encrypted ? decryptionKey.trim() : null,
        activate_after_install: preview.can_activate ? activateAfter : false,
        selected_pack_codes: selectedPackCodes,
        adopt_attachments: adoptAttachments,
        pack_policy_merge_mode: packPolicyMergeMode,
        apply_deprecations: applyDeprecations
      });
      setResult(res);
      onInstalled(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "安装地区包失败");
    } finally {
      setBusy("");
    }
  };

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-box"
        style={{ width: "min(680px, 95vw)", maxHeight: "90vh", overflowY: "auto" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Upload size={17} color="#4F46E5" />
            <strong style={{ fontSize: 15 }}>安装地区规则包</strong>
            <span className="pill pill-gray" style={{ fontSize: 11 }}>
              {result ? "已完成" : preview ? "第 2 步：核验并安装" : "第 1 步：上传地区包"}
            </span>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            <X size={14} />
          </button>
        </div>

        {err && (
          <div
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: "#FEF2F2",
              border: "1px solid #FECACA",
              color: "#B91C1C",
              fontSize: 12,
              marginBottom: 12
            }}
          >
            {err}
          </div>
        )}

        {/* Result View */}
        {result ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: "#ECFDF5",
                border: "1px solid #A7F3D0",
                display: "flex",
                alignItems: "flex-start",
                gap: 12
              }}
            >
              <CheckCircle2 size={24} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
              <div style={{ fontSize: 13, color: "#065F46", lineHeight: 1.6 }}>
                <div style={{ fontWeight: 800, fontSize: 14.5 }}>
                  地区包安装成功（快照已热更新至 v{result.snapshot_version}）
                </div>
                <div>
                  已安装地区包：<strong>{result.installed_packs.join("、")}</strong>
                  {result.activated_packs.length > 0
                    ? ` · 已自动激活：${result.activated_packs.join("、")}`
                    : " · 未自动激活（可在四级生效栈中按需开启）"}
                </div>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, fontSize: 12 }}>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>新增 / 更新规则</div>
                <div className="tabular" style={{ fontWeight: 800, fontSize: 16, marginTop: 2 }}>
                  {result.counts.L2_rule_definition ?? 0}
                </div>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>同步 3D 绑定</div>
                <div className="tabular" style={{ fontWeight: 800, fontSize: 16, marginTop: 2 }}>
                  {result.counts.L2_rule_binding ?? 0}
                </div>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>专项分组</div>
                <div className="tabular" style={{ fontWeight: 800, fontSize: 16, marginTop: 2 }}>
                  {result.counts.L1_rule_item_group ?? 0}
                </div>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 10 }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>保护跳过本院规则</div>
                <div className="tabular" style={{ fontWeight: 800, fontSize: 16, marginTop: 2, color: result.hospital_protected_skipped > 0 ? "#B45309" : "#0F172A" }}>
                  {result.hospital_protected_skipped}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              {onJumpToPack && result.installed_packs[0] && preview && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const first = preview.packs.find((p) => p.pack_code === result.installed_packs[0]);
                    onJumpToPack(result.installed_packs[0], first?.tier || "province");
                    onClose();
                  }}
                >
                  查看已安装规则 →
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
                完成
              </button>
            </div>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {/* Step 1: Dropzone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const dropped = e.dataTransfer.files?.[0] || null;
                handleFileSelected(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${isDragging ? "#4F46E5" : "#CBD5E1"}`,
                background: isDragging ? "#EEF2FF" : "#F8FAFC",
                borderRadius: 12,
                padding: "18px 16px",
                textAlign: "center",
                cursor: "pointer"
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.enc,.vpkg"
                style={{ display: "none" }}
                onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
              />
              <FileArchive size={26} color={file ? "#4F46E5" : "#64748B"} style={{ margin: "0 auto 6px" }} />
              {file ? (
                <div style={{ fontSize: 12.5, color: "#0F172A" }}>
                  <strong>{file.name}</strong>
                  <span style={{ color: "#64748B", marginLeft: 8 }}>
                    {(file.size / 1024).toFixed(1)} KB（点击可重新选择）
                  </span>
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: "#475569" }}>
                  点击或拖拽地区包文件到此处（支持 <strong>.vpkg.zip</strong> / 加密 <strong>.vpkg.enc</strong>）
                </div>
              )}
            </div>

            {/* Password input for encrypted packages */}
            {file && isEncryptedFile && (
              <div style={{ display: "flex", gap: 8, alignItems: "flex-end" }}>
                <label style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600 }}>检测到加密包，请输入解密口令</span>
                  <input
                    className="input"
                    type="password"
                    value={decryptionKey}
                    onChange={(e) => setDecryptionKey(e.target.value)}
                    placeholder="输入导出时设置的口令..."
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  style={{ height: 34 }}
                  disabled={busy === "preview" || !decryptionKey.trim()}
                  onClick={() => void runPreview(file, decryptionKey)}
                >
                  {busy === "preview" ? "解密预检中..." : "解密并预检"}
                </button>
              </div>
            )}

            {busy === "preview" && !isEncryptedFile && (
              <div style={{ fontSize: 12, color: "#4F46E5", padding: "6px 2px" }}>正在解析地区包并比对本院现有数据…</div>
            )}

            {/* Step 2: Preview Details */}
            {preview && (
              <>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8, fontSize: 12 }}>
                  <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 9 }}>
                    <div style={{ color: "#64748B", fontSize: 11 }}>地区包数</div>
                    <div className="tabular" style={{ fontWeight: 800, fontSize: 15, marginTop: 2 }}>
                      {preview.summary.packs_total}（新{preview.summary.packs_new} / 更{preview.summary.packs_update}）
                    </div>
                  </div>
                  <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 9 }}>
                    <div style={{ color: "#64748B", fontSize: 11 }}>规则变动</div>
                    <div className="tabular" style={{ fontWeight: 800, fontSize: 15, marginTop: 2 }}>
                      新{preview.summary.rules_insert} / 更{preview.summary.rules_update}
                    </div>
                  </div>
                  <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 9 }}>
                    <div style={{ color: "#64748B", fontSize: 11 }}>3D 绑定</div>
                    <div className="tabular" style={{ fontWeight: 800, fontSize: 15, marginTop: 2 }}>
                      {preview.summary.bindings_total}
                    </div>
                  </div>
                  <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: 9 }}>
                    <div style={{ color: "#64748B", fontSize: 11 }}>分组 / 词条</div>
                    <div className="tabular" style={{ fontWeight: 800, fontSize: 15, marginTop: 2 }}>
                      {preview.summary.groups_total} / {preview.summary.features_total}
                    </div>
                  </div>
                </div>

                {preview.warnings.length > 0 && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {preview.warnings.map((w) => (
                      <div
                        key={w.code}
                        style={{
                          padding: "8px 11px",
                          borderRadius: 8,
                          background: "#FFFBEB",
                          border: "1px solid #FCD34D",
                          color: "#92400E",
                          fontSize: 12,
                          display: "flex",
                          alignItems: "flex-start",
                          gap: 6
                        }}
                      >
                        <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                        <span>{w.message}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Packs Checklist */}
                <div style={{ border: "1px solid #E2E8F0", borderRadius: 10, padding: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "#0F172A" }}>
                    包内地区包清单（可勾选部分安装，已选 {selectedPackCodes.length}/{preview.packs.length}）
                  </div>
                  {preview.packs.map((p) => {
                    const checked = selectedPackCodes.includes(p.pack_code);
                    return (
                      <label
                        key={p.pack_code}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          padding: "7px 10px",
                          borderRadius: 8,
                          border: `1px solid ${checked ? "#C7D2FE" : "#E2E8F0"}`,
                          background: checked ? "#EEF2FF" : "#FFFFFF",
                          cursor: "pointer",
                          fontSize: 12
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedPackCodes((prev) =>
                                prev.includes(p.pack_code)
                                  ? prev.filter((x) => x !== p.pack_code)
                                  : [...prev, p.pack_code]
                              )
                            }
                          />
                          <span
                            className="pill"
                            style={{
                              fontSize: 10.5,
                              background: RULE_TIER_META[p.tier].bg,
                              color: RULE_TIER_META[p.tier].color,
                              border: `1px solid ${RULE_TIER_META[p.tier].border}`
                            }}
                          >
                            {RULE_TIER_META[p.tier].shortLabel}
                          </span>
                          <strong style={{ color: "#0F172A" }}>{p.pack_name}</strong>
                          <span style={{ color: "#64748B", fontFamily: "ui-monospace, monospace", fontSize: 11 }}>
                            {p.pack_code}{p.admdvs ? ` · ${p.admdvs}` : ""}
                          </span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                          <span style={{ fontSize: 11, color: "#475569" }}>
                            {p.rule_count_in_pkg}条 / {p.group_count_in_pkg}组
                          </span>
                          <span className={`pill ${p.install_action === "register_new" ? "pill-green" : "pill-blue"}`} style={{ fontSize: 10.5 }}>
                            {p.install_action === "register_new" ? "新增注册" : "更新元信息"}
                          </span>
                          {p.already_active && (
                            <span className="pill pill-gray" style={{ fontSize: 10.5 }}>已激活</span>
                          )}
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Install Options */}
                <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 10, padding: 12, display: "flex", flexDirection: "column", gap: 10, fontSize: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontWeight: 600 }}>冲突策略</span>
                      <select
                        className="input"
                        value={conflictPolicy}
                        onChange={(e) => {
                          const next = e.target.value as BundleConflictPolicy;
                          setConflictPolicy(next);
                          if (file) void runPreview(file, decryptionKey, next);
                        }}
                      >
                        <option value="upsert_merge">合并更新已有规则（保护本院层）</option>
                        <option value="skip_existing">仅导入新增，跳过已有规则</option>
                      </select>
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontWeight: 600 }}>规则发布状态</span>
                      <select
                        className="input"
                        value={preview.can_keep_status ? publishPolicy : "force_draft"}
                        disabled={!preview.can_keep_status}
                        onChange={(e) => setPublishPolicy(e.target.value as PublishPolicy)}
                      >
                        <option value="force_draft">全部设为草稿（安全审查后发布）</option>
                        {preview.can_keep_status && (
                          <>
                            <option value="ready_only_keep_status">就绪规则保持原态，未就绪自动降草稿（推荐）</option>
                            <option value="ready_shadow_rollout">升级推荐：就绪新增/变更规则先 shadow 试跑</option>
                            <option value="keep_status">保留包内原状态（含已发布规则）</option>
                          </>
                        )}
                      </select>
                    </label>
                  </div>

                  <ImportReadinessCard
                    availableAttachments={preview.available_attachments}
                    adoptAttachments={adoptAttachments}
                    onAdoptChange={setAdoptAttachments}
                    packPolicyMergeMode={packPolicyMergeMode}
                    onPackPolicyMergeModeChange={setPackPolicyMergeMode}
                    readinessReport={preview.readiness_report}
                    overrideConflicts={preview.override_conflicts}
                    deprecatedRulesPreview={preview.deprecated_rules_preview}
                    applyDeprecations={applyDeprecations}
                    onApplyDeprecationsChange={setApplyDeprecations}
                    ignoredAttachments={preview.ignored_attachments}
                    sharedAssetsInPackage={preview.shared_assets_in_package}
                  />

                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      cursor: preview.can_activate ? "pointer" : "not-allowed",
                      opacity: preview.can_activate ? 1 : 0.65
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={preview.can_activate ? activateAfter : false}
                      disabled={!preview.can_activate}
                      onChange={(e) => setActivateAfter(e.target.checked)}
                    />
                    <ShieldCheck size={14} color="#059669" />
                    <span>
                      <strong>安装后立即加入生效栈并热重载</strong>
                      {!preview.can_activate && "（仅限 admin / insur_admin 角色自动激活）"}
                    </span>
                  </label>
                </div>
              </>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-sm" onClick={onClose}>
                取消
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={!preview || busy === "commit" || busy === "preview" || selectedPackCodes.length === 0}
                onClick={() => void handleCommit()}
              >
                <PackageCheck size={13} /> {busy === "commit" ? "安装中..." : "确认安装"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
