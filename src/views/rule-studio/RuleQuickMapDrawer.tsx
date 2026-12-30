import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  GitBranch,
  Link2,
  Plus,
  Search,
  Sparkles,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  CatalogMappingItem,
  ConfirmedMappingDetailRes,
  RuleUnmappedHisCandidate,
  RuleUnmappedSmartMapRes
} from "../catalog-map/catalogTypes";
import { RuleBindingRow } from "./ruleTypes";

interface RuleQuickMapDrawerProps {
  open: boolean;
  queue: RuleBindingRow[];
  activeIndex: number;
  queueMode: boolean;
  mappedPeers: RuleBindingRow[];
  onChangeIndex: (nextIdx: number) => void;
  onClose: () => void;
  onNotify: (msg: string, isErr?: boolean) => void;
  onMappedSuccess: (mappedItemCode: string) => void | Promise<void>;
}

type DrawerTab = "smart" | "manual" | "create";

const CATALOG_LABEL: Record<string, string> = {
  drug: "药品",
  drug_yb: "药品",
  herb_yb: "中药饮片",
  material: "耗材",
  charge: "诊疗",
  disease: "疾病",
  operation: "手术"
};

function normalizeCanonicalCatalogType(raw?: string | null): string {
  const c = String(raw || "").trim().toLowerCase();
  if (!c) return "charge";
  if (c === "drug_yb" || c === "herb_yb" || c === "drug") return "drug";
  if (c === "material" || c === "charge" || c === "disease" || c === "operation") return c;
  return "charge";
}

function formatCatalogLabel(raw?: string | null): string {
  const c = String(raw || "").trim().toLowerCase();
  return CATALOG_LABEL[c] || "标准项";
}

export const RuleQuickMapDrawer: React.FC<RuleQuickMapDrawerProps> = ({
  open,
  queue,
  activeIndex,
  queueMode,
  mappedPeers,
  onChangeIndex,
  onClose,
  onNotify,
  onMappedSuccess
}) => {
  const target = open && queue.length > 0 ? queue[Math.min(activeIndex, queue.length - 1)] : null;
  const targetCode = target?.item_code || "";
  const targetName = (target?.item_name || "").trim() || targetCode;
  const canonicalType = normalizeCanonicalCatalogType(target?.std_catalog_type);

  const [tab, setTab] = useState<DrawerTab>("smart");
  const [busyKey, setBusyKey] = useState("");
  const [overwriteConfirmKey, setOverwriteConfirmKey] = useState("");
  const actionLockRef = useRef(false);

  // Smart recommendation state
  const [smartCandidates, setSmartCandidates] = useState<RuleUnmappedHisCandidate[]>([]);
  const [smartLoading, setSmartLoading] = useState(false);
  const [smartAiUsed, setSmartAiUsed] = useState(false);
  const [smartError, setSmartError] = useState("");
  const smartSeqRef = useRef(0);

  // Manual HIS search state (Enter / button triggered + paginated)
  const manualPageSize = 8;
  const [manualInput, setManualInput] = useState("");
  const [manualQuery, setManualQuery] = useState("");
  const [manualSearched, setManualSearched] = useState(false);
  const [manualLoading, setManualLoading] = useState(false);
  const [manualHits, setManualHits] = useState<CatalogMappingItem[]>([]);
  const [manualTotal, setManualTotal] = useState(0);
  const [manualPage, setManualPage] = useState(1);
  const manualSeqRef = useRef(0);

  // Quick create form state
  const [createCode, setCreateCode] = useState("");
  const [createName, setCreateName] = useState("");
  const [createSpec, setCreateSpec] = useState("");
  const [createCatalogType, setCreateCatalogType] = useState("charge");
  const [createDs, setCreateDs] = useState("DEFAULT");

  // Capture-phase Escape isolation: close only this drawer without closing parent RuleStudio drawer
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  // Reset per-item state and trigger reverse smart-map when target changes
  useEffect(() => {
    if (!open || !target) return;
    setTab("smart");
    setOverwriteConfirmKey("");
    setManualInput("");
    setManualQuery("");
    setManualSearched(false);
    setManualHits([]);
    setManualTotal(0);
    setManualPage(1);
    setCreateCode("");
    setCreateName((target.item_name || "").trim());
    setCreateSpec(target.std_spec || "");
    setCreateCatalogType(normalizeCanonicalCatalogType(target.std_catalog_type));
    setCreateDs("DEFAULT");

    const seq = ++smartSeqRef.current;
    setSmartLoading(true);
    setSmartError("");
    setSmartCandidates([]);
    setSmartAiUsed(false);

    void apiFetch<RuleUnmappedSmartMapRes>("/api/v1/catalog/rule-unmapped-smart-map", {
      method: "POST",
      body: JSON.stringify({
        item_code: target.item_code,
        item_name: (target.item_name || "").trim() || target.item_code,
        spec: target.std_spec || null,
        insur_code: target.std_insur_code || null,
        catalog_type: target.std_catalog_type ? normalizeCanonicalCatalogType(target.std_catalog_type) : null,
        top_k: 8
      })
    })
      .then((res) => {
        if (seq !== smartSeqRef.current) return;
        setSmartCandidates(res.candidates || []);
        setSmartAiUsed(Boolean(res.ai_rerank_used));
      })
      .catch((e) => {
        if (seq !== smartSeqRef.current) return;
        setSmartCandidates([]);
        setSmartAiUsed(false);
        setSmartError(e instanceof Error ? e.message : "智能推荐召回失败");
      })
      .finally(() => {
        if (seq === smartSeqRef.current) {
          setSmartLoading(false);
        }
      });

    return () => {
      smartSeqRef.current += 1;
    };
  }, [open, targetCode]); // eslint-disable-line react-hooks/exhaustive-deps

  const sameRulePeer = useMemo(() => {
    if (!target) return null;
    const nm = (target.item_name || "").trim();
    if (!nm) return null;
    for (const p of mappedPeers) {
      if (p.item_code === target.item_code) continue;
      if ((p.item_name || "").trim() !== nm) continue;
      const hit = (p.his_items || []).find((h) => h.code);
      if (hit) return { peer: p, his: hit };
    }
    return null;
  }, [target, mappedPeers]);

  const runManualSearch = useCallback(
    async (kwRaw: string, pageNum = 1) => {
      const cleanKw = kwRaw.trim();
      const safePage = Math.max(1, pageNum);
      const offset = (safePage - 1) * manualPageSize;
      const seq = ++manualSeqRef.current;

      setManualLoading(true);
      setManualSearched(true);
      setManualQuery(cleanKw);
      setManualPage(safePage);

      const qs = new URLSearchParams({
        status: "all",
        limit: String(manualPageSize),
        offset: String(offset)
      });
      if (cleanKw) qs.set("keyword", cleanKw);

      try {
        const res = await apiFetch<{ total?: number; items: CatalogMappingItem[] }>(
          `/api/v1/catalog/mappings?${qs.toString()}`
        );
        if (seq !== manualSeqRef.current) return;
        const list = res.items || [];
        setManualHits(list);
        setManualTotal(typeof res.total === "number" ? res.total : list.length);
      } catch (e) {
        if (seq !== manualSeqRef.current) return;
        setManualHits([]);
        setManualTotal(0);
        onNotify(e instanceof Error ? e.message : "检索本院 HIS 项目失败", true);
      } finally {
        if (seq === manualSeqRef.current) {
          setManualLoading(false);
        }
      }
    },
    [onNotify]
  );

  const handleConfirmBind = async (params: {
    key: string;
    source_ds_code?: string | null;
    catalog_type?: string | null;
    his_item_code: string;
    his_item_name: string;
    his_spec?: string | null;
    isOverwrite?: boolean;
  }) => {
    if (!target || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyKey(params.key);
    try {
      await apiFetch("/api/v1/catalog/mappings/confirm", {
        method: "POST",
        body: JSON.stringify({
          source_ds_code: params.source_ds_code || "DEFAULT",
          catalog_type: normalizeCanonicalCatalogType(params.catalog_type || target.std_catalog_type),
          his_item_code: params.his_item_code,
          his_item_name: params.his_item_name,
          his_spec: params.his_spec ?? null,
          std_code: target.item_code,
          insur_code: target.std_insur_code || null,
          std_name: targetName,
          std_category_code: target.std_category_code || null,
          match_source: "manual",
          confidence: "1.0000"
        })
      });
      setOverwriteConfirmKey("");
      onNotify(
        params.isOverwrite
          ? `已覆盖院内「${params.his_item_name} (${params.his_item_code})」主对码至 ${target.item_code}`
          : `已确认对码：「${params.his_item_name} (${params.his_item_code})」→ ${targetName}`
      );
      await onMappedSuccess(target.item_code);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "确认对码失败", true);
    } finally {
      actionLockRef.current = false;
      setBusyKey("");
    }
  };

  const handleBridge = async (params: {
    key: string;
    oldStdCode: string;
    oldStdName?: string | null;
    hisLabel?: string;
  }) => {
    if (!target || actionLockRef.current) return;
    const oldCode = params.oldStdCode.trim();
    if (!oldCode || oldCode === target.item_code) {
      onNotify("原标准码与目标标准码相同，无需桥接", true);
      return;
    }
    actionLockRef.current = true;
    setBusyKey(params.key);
    try {
      await apiFetch("/api/v1/catalog/std-code-bridges", {
        method: "POST",
        body: JSON.stringify({
          source_code: oldCode,
          target_code: target.item_code,
          source_name: params.oldStdName || null,
          target_name: targetName,
          catalog_type: canonicalType,
          direction: "bidirectional",
          source_label: "rule_binding_quick_map",
          policy_ref: "规则绑定便捷对码双轨桥接",
          is_active: true
        })
      });
      setOverwriteConfirmKey("");
      onNotify(
        `已建立双轨桥接：${oldCode} ↔ ${target.item_code}${params.hisLabel ? `（${params.hisLabel}）` : ""}，保留原对码`
      );
      await onMappedSuccess(target.item_code);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "建立双轨桥接失败", true);
    } finally {
      actionLockRef.current = false;
      setBusyKey("");
    }
  };

  const handleAppendAlt = async (params: {
    key: string;
    mappingId: number;
    existingAltCodes?: string[] | null;
    hisLabel: string;
  }) => {
    if (!target || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusyKey(params.key);
    try {
      let baseAlts: string[] = [];
      if (Array.isArray(params.existingAltCodes)) {
        baseAlts = params.existingAltCodes.filter((c): c is string => typeof c === "string" && Boolean(c.trim()));
      } else {
        const detail = await apiFetch<ConfirmedMappingDetailRes>(
          `/api/v1/catalog/mappings/${params.mappingId}/detail`
        );
        const rawAlts = detail?.mapping?.category_attrs?.alt_std_codes;
        if (Array.isArray(rawAlts)) {
          baseAlts = rawAlts.filter((c): c is string => typeof c === "string" && Boolean(c.trim()));
        }
      }
      const mergedAlt = Array.from(new Set([...baseAlts, target.item_code]));
      await apiFetch(`/api/v1/catalog/mappings/${params.mappingId}`, {
        method: "PUT",
        body: JSON.stringify({
          category_attrs: { alt_std_codes: mergedAlt }
        })
      });
      setOverwriteConfirmKey("");
      onNotify(`已为院内「${params.hisLabel}」追加附加标准码 ${target.item_code}`);
      await onMappedSuccess(target.item_code);
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "追加附加标准码失败", true);
    } finally {
      actionLockRef.current = false;
      setBusyKey("");
    }
  };

  const handleQuickCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target) return;
    const code = createCode.trim();
    const name = createName.trim();
    if (!code || !name) {
      onNotify("请填写本院编码和本院名称", true);
      return;
    }
    await handleConfirmBind({
      key: `create:${code}`,
      source_ds_code: createDs.trim() || "DEFAULT",
      catalog_type: createCatalogType,
      his_item_code: code,
      his_item_name: name,
      his_spec: createSpec.trim() || null
    });
  };

  if (!open || !target) return null;

  const manualTotalPages = Math.max(1, Math.ceil(manualTotal / manualPageSize));

  const renderCandidateCard = (opts: {
    cardKey: string;
    source_ds_code: string;
    catalog_type: string;
    his_item_code: string;
    his_item_name: string;
    his_spec?: string | null;
    status: string;
    mapping_id?: number | null;
    current_std_code?: string | null;
    current_std_name?: string | null;
    existing_alt_codes?: string[] | null;
    scoreBadge?: string;
    aiBadge?: boolean;
    reasons?: string[];
  }) => {
    const isConfirmedConflict = opts.status === "confirmed" && Boolean(opts.current_std_code);
    const showOverwriteConfirm = overwriteConfirmKey === opts.cardKey;
    const isBusy = busyKey !== "";
    const hisLabel = `${opts.his_item_name} (${opts.his_item_code})`;

    return (
      <div
        key={opts.cardKey}
        style={{
          border: "1px solid var(--border)",
          borderRadius: 9,
          background: "#f8fafc",
          padding: "10px 11px",
          display: "flex",
          flexDirection: "column",
          gap: 7
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
              <strong style={{ fontSize: 12.5, color: "#0f172a" }}>{opts.his_item_name}</strong>
              {opts.scoreBadge && (
                <span className="pill pill-blue tabular" style={{ fontSize: 10.5, padding: "0 6px" }}>
                  {opts.scoreBadge}
                </span>
              )}
              {opts.aiBadge && (
                <span className="pill pill-purple" style={{ fontSize: 10.5, padding: "0 6px", display: "inline-flex", alignItems: "center", gap: 3 }}>
                  <Sparkles size={10} /> AI 推荐
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: 11,
                color: "var(--text-muted)",
                fontFamily: "ui-monospace, Consolas, monospace",
                marginTop: 2,
                wordBreak: "break-all"
              }}
            >
              院内码：{opts.his_item_code} · 规格：{opts.his_spec || "-"} · {opts.source_ds_code}
            </div>
            {opts.reasons && opts.reasons.length > 0 && (
              <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
                {opts.reasons.slice(0, 3).map((r, i) => (
                  <span
                    key={`${opts.cardKey}-r-${i}`}
                    style={{
                      fontSize: 10.5,
                      color: "#475569",
                      background: "#eef2ff",
                      borderRadius: 4,
                      padding: "1px 5px"
                    }}
                  >
                    {r}
                  </span>
                ))}
              </div>
            )}
          </div>
          <span
            className={`pill ${
              isConfirmedConflict
                ? "pill-green"
                : opts.status === "pending" || opts.status === "candidate"
                  ? "pill-amber"
                  : "pill-gray"
            }`}
            style={{ fontSize: 10.5, flexShrink: 0 }}
          >
            {isConfirmedConflict ? "已对码" : opts.status === "unmapped" ? "未对码" : "待确认"}
          </span>
        </div>

        {isConfirmedConflict && opts.current_std_code ? (
          <>
            <div
              style={{
                fontSize: 11,
                color: "#475569",
                background: "#fff",
                border: "1px solid var(--border)",
                borderRadius: 6,
                padding: "4px 8px",
                wordBreak: "break-all"
              }}
            >
              当前主对码：
              <span style={{ fontFamily: "ui-monospace, Consolas, monospace", color: "#0f172a", fontWeight: 600 }}>
                {opts.current_std_code}
              </span>
              {opts.current_std_name ? `（${opts.current_std_name}）` : ""}
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                disabled={isBusy}
                style={{ fontSize: 11.5, height: 26, display: "inline-flex", alignItems: "center", gap: 4 }}
                onClick={() =>
                  void handleBridge({
                    key: `br:${opts.cardKey}`,
                    oldStdCode: opts.current_std_code!,
                    oldStdName: opts.current_std_name,
                    hisLabel
                  })
                }
              >
                <GitBranch size={11} />
                {busyKey === `br:${opts.cardKey}` ? "桥接中..." : "双轨桥接（推荐）"}
              </button>
              {opts.mapping_id && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isBusy}
                  style={{ fontSize: 11.5, height: 26 }}
                  onClick={() =>
                    void handleAppendAlt({
                      key: `alt:${opts.cardKey}`,
                      mappingId: opts.mapping_id!,
                      existingAltCodes: opts.existing_alt_codes ?? null,
                      hisLabel
                    })
                  }
                >
                  {busyKey === `alt:${opts.cardKey}` ? "追加中..." : "追加附加码"}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                disabled={isBusy}
                style={{
                  fontSize: 11.5,
                  height: 26,
                  color: "#dc2626",
                  borderColor: "#fecaca",
                  background: "#fef2f2"
                }}
                onClick={() => setOverwriteConfirmKey(opts.cardKey)}
              >
                覆盖主对码
              </button>
            </div>
            {showOverwriteConfirm && (
              <div
                style={{
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 6,
                  padding: "7px 9px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  fontSize: 11.5,
                  color: "#991b1b"
                }}
              >
                <span>
                  确认覆盖院内「{hisLabel}」的现有主对码？覆盖后原标准码将不再直接命中该院内项。
                </span>
                <div style={{ display: "flex", gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={isBusy}
                    style={{
                      height: 24,
                      fontSize: 11,
                      background: "#dc2626",
                      color: "#fff",
                      borderColor: "#dc2626"
                    }}
                    onClick={() =>
                      void handleConfirmBind({
                        key: `ov:${opts.cardKey}`,
                        source_ds_code: opts.source_ds_code,
                        catalog_type: opts.catalog_type,
                        his_item_code: opts.his_item_code,
                        his_item_name: opts.his_item_name,
                        his_spec: opts.his_spec,
                        isOverwrite: true
                      })
                    }
                  >
                    {busyKey === `ov:${opts.cardKey}` ? "覆盖中..." : "确认覆盖"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    style={{ height: 24, fontSize: 11 }}
                    onClick={() => setOverwriteConfirmKey("")}
                  >
                    取消
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              disabled={isBusy}
              style={{ fontSize: 11.5, height: 26, display: "inline-flex", alignItems: "center", gap: 4 }}
              onClick={() =>
                void handleConfirmBind({
                  key: `ok:${opts.cardKey}`,
                  source_ds_code: opts.source_ds_code,
                  catalog_type: opts.catalog_type,
                  his_item_code: opts.his_item_code,
                  his_item_name: opts.his_item_name,
                  his_spec: opts.his_spec
                })
              }
            >
              <Link2 size={11} />
              {busyKey === `ok:${opts.cardKey}` ? "绑定中..." : "一键确认对码"}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div
        onClick={(e) => {
          e.stopPropagation();
          onClose();
        }}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(15, 23, 42, 0.28)",
          zIndex: 1140
        }}
      />
      <aside
        role="dialog"
        aria-label="规则绑定便捷对码抽屉"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: "min(540px, 92vw)",
          background: "#ffffff",
          borderLeft: "1px solid var(--border)",
          boxShadow: "-12px 0 36px rgba(15, 23, 42, 0.16)",
          zIndex: 1150,
          display: "flex",
          flexDirection: "column"
        }}
      >
        {/* Drawer Header */}
        <div
          style={{
            padding: "11px 16px",
            borderBottom: "1px solid var(--border)",
            background: "#f8fafc",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap"
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Link2 size={15} style={{ color: "#4f46e5" }} />
            <strong style={{ fontSize: 14, color: "#0f172a" }}>便捷对码</strong>
            <span
              className={`pill tabular ${queueMode ? "pill-amber" : "pill-blue"}`}
              style={{ fontSize: 11 }}
            >
              {queueMode ? `队列 ${Math.min(activeIndex + 1, queue.length)} / ${queue.length}` : "单条模式"}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            {queue.length > 1 && (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 26, fontSize: 11.5, padding: "0 7px" }}
                  disabled={activeIndex <= 0}
                  onClick={() => onChangeIndex(Math.max(0, activeIndex - 1))}
                >
                  <ChevronLeft size={12} /> 上一项
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 26, fontSize: 11.5, padding: "0 7px", color: "#64748b" }}
                  onClick={() => onChangeIndex((activeIndex + 1) % queue.length)}
                >
                  跳过
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 26, fontSize: 11.5, padding: "0 7px" }}
                  disabled={activeIndex >= queue.length - 1}
                  onClick={() => onChangeIndex(Math.min(queue.length - 1, activeIndex + 1))}
                >
                  下一项 <ChevronRight size={12} />
                </button>
              </>
            )}
            <button
              type="button"
              className="btn btn-sm"
              aria-label="关闭便捷对码抽屉"
              style={{ height: 26, padding: "0 7px", marginLeft: 4 }}
              onClick={onClose}
            >
              <X size={14} />
            </button>
          </div>
        </div>

        {/* Drawer Body */}
        <div
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            padding: 14,
            display: "flex",
            flexDirection: "column",
            gap: 12
          }}
        >
          {/* Target Standard Item Summary Card */}
          <div
            style={{
              background: "#f8fafc",
              border: "1px solid var(--border)",
              borderRadius: 10,
              padding: "10px 12px",
              display: "flex",
              flexDirection: "column",
              gap: 4
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                <span className="pill pill-blue" style={{ fontSize: 10.5, flexShrink: 0 }}>
                  {formatCatalogLabel(target.std_catalog_type)}
                </span>
                <strong style={{ fontSize: 13.5, color: "#0f172a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {targetName}
                </strong>
              </div>
              <span style={{ fontSize: 11, color: "var(--text-muted)", flexShrink: 0 }}>
                规格：{target.std_spec || "-"}
              </span>
            </div>
            <div style={{ fontSize: 11, color: "#475569", fontFamily: "ui-monospace, Consolas, monospace", wordBreak: "break-all" }}>
              目标编码：{target.item_code}
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)", fontFamily: "ui-monospace, Consolas, monospace" }}>
              国码：{target.std_insur_code || "-"}
            </div>
          </div>

          {/* Same-Rule Peer Reference Box */}
          {sameRulePeer && (
            <div
              style={{
                background: "#eef2ff",
                border: "1px solid #c7d2fe",
                borderRadius: 10,
                padding: "10px 12px",
                display: "flex",
                flexDirection: "column",
                gap: 7
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#3730a3", display: "flex", alignItems: "center", gap: 5 }}>
                <GitBranch size={13} /> 同规则参考 · 发现同名已对码项
              </div>
              <div style={{ fontSize: 11.5, color: "#312e81", lineHeight: 1.5, wordBreak: "break-all" }}>
                本院{" "}
                <strong style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                  {sameRulePeer.his.code}
                </strong>
                {sameRulePeer.his.name ? `（${sameRulePeer.his.name}）` : ""} 已对码至同规则另一标准码{" "}
                <span style={{ fontFamily: "ui-monospace, Consolas, monospace" }}>
                  {sameRulePeer.his.std_code || sameRulePeer.peer.item_code}
                </span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={busyKey !== ""}
                  style={{ height: 26, fontSize: 11.5 }}
                  onClick={() =>
                    void handleBridge({
                      key: "peer:bridge",
                      oldStdCode: sameRulePeer.his.std_code || sameRulePeer.peer.item_code,
                      oldStdName: sameRulePeer.peer.item_name,
                      hisLabel: `${sameRulePeer.his.name || ""} (${sameRulePeer.his.code})`.trim()
                    })
                  }
                >
                  {busyKey === "peer:bridge" ? "桥接中..." : "一键双轨桥接"}
                </button>
                {sameRulePeer.his.mapping_id && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busyKey !== ""}
                    style={{ height: 26, fontSize: 11.5, background: "#fff" }}
                    onClick={() =>
                      void handleAppendAlt({
                        key: "peer:alt",
                        mappingId: sameRulePeer.his.mapping_id!,
                        existingAltCodes: null,
                        hisLabel: `${sameRulePeer.his.name || sameRulePeer.his.code} (${sameRulePeer.his.code})`
                      })
                    }
                  >
                    {busyKey === "peer:alt" ? "追加中..." : "追加附加码"}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="va-seg" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)" }}>
            {(
              [
                ["smart", "智能推荐"],
                ["manual", "手动检索"],
                ["create", "快速新建"]
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                className={`va-seg-btn ${tab === k ? "active" : ""}`}
                onClick={() => {
                  setTab(k);
                  setOverwriteConfirmKey("");
                }}
              >
                {lbl}
              </button>
            ))}
          </div>

          {/* Tab 1: Smart Recommendations */}
          {tab === "smart" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "var(--text-muted)" }}>
                <span>
                  反向智能推荐（Top {smartCandidates.length} 本院候选）
                </span>
                {smartAiUsed && (
                  <span style={{ color: "#6d28d9", fontWeight: 600 }}>已启用 AI 重排</span>
                )}
              </div>
              {smartLoading && (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)", border: "1px dashed var(--border)", borderRadius: 8 }}>
                  正在召回本院候选项目...
                </div>
              )}
              {!smartLoading && smartError && (
                <div style={{ padding: 14, textAlign: "center", fontSize: 12, color: "#dc2626", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8 }}>
                  {smartError}
                </div>
              )}
              {!smartLoading && !smartError && smartCandidates.length === 0 && (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)", border: "1px dashed var(--border)", borderRadius: 8 }}>
                  暂无自动推荐候选，请切换到「手动检索」或「快速新建」。
                </div>
              )}
              {!smartLoading &&
                !smartError &&
                smartCandidates.map((c, idx) =>
                  renderCandidateCard({
                    cardKey: `smart:${c.origin}:${c.source_ds_code}:${c.his_item_code}:${idx}`,
                    source_ds_code: c.source_ds_code || "DEFAULT",
                    catalog_type: c.canonical_catalog_type || c.catalog_type,
                    his_item_code: c.his_item_code,
                    his_item_name: c.his_item_name,
                    his_spec: c.his_spec,
                    status: c.status,
                    mapping_id: c.mapping_id,
                    current_std_code: c.current_std_code,
                    current_std_name: c.current_std_name,
                    existing_alt_codes: c.current_alt_std_codes || [],
                    scoreBadge: c.score ? `${Math.round(Math.min(1, Number(c.score) > 1 ? Number(c.score) / 100 : Number(c.score)) * 100)}%` : undefined,
                    aiBadge: c.source === "ai" || c.source === "llm",
                    reasons: c.match_reasons
                  })
                )}
            </div>
          )}

          {/* Tab 2: Manual HIS Search (Enter / Button + Pagination) */}
          {tab === "manual" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input
                  className="input"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void runManualSearch(manualInput, 1);
                    }
                  }}
                  placeholder="输入本院编码或名称，回车或点检索..."
                  style={{ flex: 1, minWidth: 0, fontSize: 12 }}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  disabled={manualLoading}
                  onClick={() => void runManualSearch(manualInput, 1)}
                >
                  <Search size={12} /> {manualLoading ? "检索中..." : "检索"}
                </button>
              </div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                仅按下 Enter 或点击「检索」触发（留空可分页浏览全部本院项目）。
              </div>

              {!manualSearched && (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)", border: "1px dashed var(--border)", borderRadius: 8 }}>
                  请输入关键词后按 Enter 或点击「检索」。
                </div>
              )}
              {manualSearched && manualLoading && manualHits.length === 0 && (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)", border: "1px dashed var(--border)", borderRadius: 8 }}>
                  检索中...
                </div>
              )}
              {manualSearched && !manualLoading && manualHits.length === 0 && (
                <div style={{ padding: 20, textAlign: "center", fontSize: 12, color: "var(--text-muted)", border: "1px dashed var(--border)", borderRadius: 8 }}>
                  未检索到匹配的本院 HIS 项目。
                </div>
              )}
              {manualHits.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8, opacity: manualLoading ? 0.55 : 1 }}>
                  {manualHits.map((m) =>
                    renderCandidateCard({
                      cardKey: `manual:${m.id ?? m.his_item_code}:${m.source_ds_code || "DEFAULT"}`,
                      source_ds_code: m.source_ds_code || "DEFAULT",
                      catalog_type: m.canonical_catalog_type || m.catalog_type,
                      his_item_code: m.his_item_code,
                      his_item_name: m.his_item_name,
                      his_spec: m.his_spec,
                      status: m.status,
                      mapping_id: m.id,
                      current_std_code: m.std_code,
                      current_std_name: m.std_name,
                      existing_alt_codes: Array.isArray(m.category_attrs?.alt_std_codes)
                        ? (m.category_attrs!.alt_std_codes as string[])
                        : null
                    })
                  )}
                </div>
              )}
              {manualSearched && manualTotal > manualPageSize && (
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    paddingTop: 6,
                    borderTop: "1px solid var(--border)",
                    fontSize: 11,
                    color: "var(--text-sub)"
                  }}
                >
                  <span className="tabular">
                    共 {manualTotal} 项 · 第 {manualPage} / {manualTotalPages} 页
                  </span>
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 24, fontSize: 11, padding: "0 7px" }}
                      disabled={manualLoading || manualPage <= 1}
                      onClick={() => void runManualSearch(manualQuery, manualPage - 1)}
                    >
                      <ChevronLeft size={11} /> 上一页
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ height: 24, fontSize: 11, padding: "0 7px" }}
                      disabled={manualLoading || manualPage >= manualTotalPages}
                      onClick={() => void runManualSearch(manualQuery, manualPage + 1)}
                    >
                      下一页 <ChevronRight size={11} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Quick Create */}
          {tab === "create" && (
            <form onSubmit={(e) => void handleQuickCreateSubmit(e)} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                当 HIS 同步库尚无该项目时，可直接填写院内编码与名称建档并确认主对码。
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: "#0f172a" }}>本院编码 *</span>
                <input
                  className="input"
                  value={createCode}
                  onChange={(e) => setCreateCode(e.target.value)}
                  placeholder="如：340200029"
                  style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12 }}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: "#0f172a" }}>本院名称 *</span>
                <input
                  className="input"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="院内项目名称"
                  style={{ fontSize: 12 }}
                />
              </label>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600, color: "#0f172a" }}>目录大类</span>
                  <select
                    className="select"
                    value={createCatalogType}
                    onChange={(e) => setCreateCatalogType(e.target.value)}
                    style={{ fontSize: 12 }}
                  >
                    <option value="charge">诊疗</option>
                    <option value="drug">药品</option>
                    <option value="material">耗材</option>
                    <option value="disease">疾病</option>
                    <option value="operation">手术</option>
                  </select>
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                  <span style={{ fontWeight: 600, color: "#0f172a" }}>数据源</span>
                  <input
                    className="input"
                    value={createDs}
                    onChange={(e) => setCreateDs(e.target.value)}
                    placeholder="DEFAULT"
                    style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: 12 }}
                  />
                </label>
              </div>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span style={{ fontWeight: 600, color: "#0f172a" }}>规格（可选）</span>
                <input
                  className="input"
                  value={createSpec}
                  onChange={(e) => setCreateSpec(e.target.value)}
                  placeholder="如：次 / 例 / 瓶"
                  style={{ fontSize: 12 }}
                />
              </label>
              <button
                type="submit"
                className="btn btn-sm btn-primary"
                disabled={busyKey !== ""}
                style={{ height: 34, fontSize: 12.5, fontWeight: 600, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 5, marginTop: 4 }}
              >
                <Plus size={14} /> {busyKey.startsWith("create:") ? "提交中..." : "新建并确认对码"}
              </button>
            </form>
          )}
        </div>
      </aside>
    </>
  );
};
