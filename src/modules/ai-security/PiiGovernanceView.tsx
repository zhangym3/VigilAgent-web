import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  Info,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X
} from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";

type DeployMode = "disabled" | "local_intranet" | "online";

interface AiCfgResp {
  vector_deploy_mode: DeployMode;
  llm_deploy_mode: DeployMode;
  deid_enforced: boolean;
  vector_index_state: string;
  active_embed_model?: string | null;
  active_vector_dim?: number | null;
  ocr_service_url?: string | null;
}

interface PiiDraftState {
  llm_deploy_mode: DeployMode;
  vector_deploy_mode: DeployMode;
  deid_enforced: boolean;
}

interface PiiAuditSummary {
  today_total: number;
  today_masked: number;
  today_direct: number;
  coverage_rate: number;
}

interface PiiAuditLogItem {
  id: number;
  created_at: string;
  scene_code: string;
  scene_label: string;
  provider_code: string;
  model_name: string;
  deid_applied: boolean;
  prompt_tokens: number;
  completion_tokens: number;
  latency_ms: number;
  status: string;
  request_masked_preview: string;
  error_message: string;
}

interface PiiAuditLogsResp {
  summary: PiiAuditSummary;
  total: number;
  items: PiiAuditLogItem[];
}

interface PiiPreviewResp {
  masked_text: string;
  mapping: Record<string, string>;
  hit_count: number;
  simulated_model_reply: string;
  restored_reply: string;
}

const DEFAULT_SAMPLE_TEXT =
  "患者姓名：张伟，身份证 11010119900101123X，联系电话 13800138000，住院号：ZY20260081。患者因肝硬化失代偿期使用人血白蛋白，经办人李明已复核血清白蛋白 28.5g/L。";

const MODE_OPTIONS: Array<{
  mode: DeployMode;
  tier: string;
  title: string;
  desc: string;
  lockPolicy: string;
  lockTone: "slate" | "emerald" | "amber";
}> = [
  {
    mode: "disabled",
    tier: "第一档 · 零外发",
    title: "无 AI 纯规则模式",
    desc: "仅运行确定性硬规则与 13 类算子，不调用任何大模型或向量库。",
    lockPolicy: "无 AI 外发（可自由配置）",
    lockTone: "slate"
  },
  {
    mode: "local_intranet",
    tier: "第二档 · 院内闭环",
    title: "内网私有部署",
    desc: "仅调用院内 TEI 向量与本地大模型，100% 零公网出站流量。",
    lockPolicy: "默认开启 · 允许手动关闭",
    lockTone: "emerald"
  },
  {
    mode: "online",
    tier: "第三档 · 云端增强",
    title: "公网在线增强",
    desc: "调用公网 Embedding / Rerank 与主备大语言模型能力。",
    lockPolicy: "强制锁定（403 不可关）",
    lockTone: "amber"
  }
];

const PII_RULE_CARDS = [
  {
    title: "1. 身份证号",
    token: "[PII_ID_1]",
    desc: "18 位中国大陆居民身份证号（含末位 X/x）",
    exampleFrom: "11010119900101123X",
    exampleTo: "[PII_ID_1]"
  },
  {
    title: "2. 手机号",
    token: "[PII_PHONE_1]",
    desc: "11 位中国大陆手机号（1[3-9] 开头）",
    exampleFrom: "13800138000",
    exampleTo: "[PII_PHONE_1]"
  },
  {
    title: "3. 就诊 / 医保卡号",
    token: "[PII_VISIT_1]",
    desc: "带前缀：住院号 / 门诊号 / 医保卡号 / 就诊号（6–20位）",
    exampleFrom: "住院号:ZY20260081",
    exampleTo: "住院号:[PII_VISIT_1]"
  },
  {
    title: "4. 带标签姓名",
    token: "[PII_NAME_1]",
    desc: "带前缀：患者姓名 / 姓名（2–4 位中文）",
    exampleFrom: "患者姓名：张伟",
    exampleTo: "患者姓名：[PII_NAME_1]"
  }
] as const;

const TOKEN_SPLIT_RE = /(\[PII_[A-Z]+_\d+\])/g;
const TOKEN_EXACT_RE = /^\[PII_[A-Z]+_\d+\]$/;

function runLocalDeidSession(text: string): {
  masked: string;
  mapping: Record<string, string>;
  simulatedReply: string;
  restoredParts: Array<{ text: string; isRestored: boolean }>;
} {
  const idRe = /(?<!\d)[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx](?![\dXx])/g;
  const phoneRe = /(?<!\d)1[3-9]\d{9}(?!\d)/g;
  const visitRe = /(?:住院号|门诊号|医保卡号|就诊号)[:：\s]*([A-Za-z0-9\-]{6,20})/g;
  const nameRe = /(?:患者姓名|姓名)[:：\s]*([\u4e00-\u9fa5]{2,4})/g;

  const mapping: Record<string, string> = {};
  const counters: Record<string, number> = {};

  const nextToken = (kind: string, original: string): string => {
    for (const [tok, val] of Object.entries(mapping)) {
      if (val === original) return tok;
    }
    counters[kind] = (counters[kind] || 0) + 1;
    const token = `[PII_${kind}_${counters[kind]}]`;
    mapping[token] = original;
    return token;
  };

  let masked = text.replace(idRe, (m) => nextToken("ID", m));
  masked = masked.replace(phoneRe, (m) => nextToken("PHONE", m));
  masked = masked.replace(visitRe, (full, val: string) => full.replace(val, nextToken("VISIT", val)));
  masked = masked.replace(nameRe, (full, val: string) => full.replace(val, nextToken("NAME", val)));

  const firstNameTok = Object.keys(mapping).find((k) => k.startsWith("[PII_NAME_"));
  const firstVisitTok = Object.keys(mapping).find((k) => k.startsWith("[PII_VISIT_"));
  const patientRef = firstNameTok || "该患者";
  const visitPart = firstVisitTok ? `（${firstVisitTok}）` : "";
  const simulatedReply = `经核验，${patientRef}${visitPart}临床指征与医保限定支付条款匹配，建议通过预审。`;

  const restoredParts = simulatedReply.split(TOKEN_SPLIT_RE).map((seg) => {
    if (TOKEN_EXACT_RE.test(seg) && mapping[seg]) {
      return { text: mapping[seg], isRestored: true };
    }
    return { text: seg, isRestored: false };
  });

  return { masked, mapping, simulatedReply, restoredParts };
}

function renderHighlightedText(text: string): React.ReactNode {
  if (!text) return null;
  return text.split(TOKEN_SPLIT_RE).map((part, idx) =>
    TOKEN_EXACT_RE.test(part) ? (
      <span
        key={`${part}-${idx}`}
        style={{
          display: "inline-flex",
          alignItems: "center",
          padding: "1px 6px",
          margin: "0 1px",
          borderRadius: 5,
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
          fontSize: 11.5,
          fontWeight: 700,
          background: "#FEF3C7",
          border: "1px solid #FCD34D",
          color: "#78350F",
          whiteSpace: "nowrap"
        }}
      >
        {part}
      </span>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

function formatLogTime(iso: string): string {
  if (!iso) return "—";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  const now = new Date();
  const sameDay =
    dt.getFullYear() === now.getFullYear() &&
    dt.getMonth() === now.getMonth() &&
    dt.getDate() === now.getDate();
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  const ss = String(dt.getSeconds()).padStart(2, "0");
  if (sameDay) return `${hh}:${mm}:${ss}`;
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${m}-${d} ${hh}:${mm}`;
}

export const PiiGovernanceView: React.FC<{
  onGovChange?: () => void;
}> = ({ onGovChange }) => {
  const { hasPerm } = useAuth();
  const canEdit = hasPerm("ai_hub:config:edit");

  const [savedCfg, setSavedCfg] = useState<AiCfgResp | null>(null);
  const [draft, setDraft] = useState<PiiDraftState>({
    llm_deploy_mode: "online",
    vector_deploy_mode: "online",
    deid_enforced: true
  });
  const [loadingCfg, setLoadingCfg] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [busySave, setBusySave] = useState(false);
  const [need409Confirm, setNeed409Confirm] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "warn" | "error"; text: string } | null>(null);

  // Sandbox state
  const [sandboxText, setSandboxText] = useState<string>(DEFAULT_SAMPLE_TEXT);
  const [backendVerifyBusy, setBackendVerifyBusy] = useState(false);
  const [backendVerifyResult, setBackendVerifyResult] = useState<PiiPreviewResp | null>(null);
  const [backendVerifyErr, setBackendVerifyErr] = useState("");

  // Audit logs state
  const [deidFilter, setDeidFilter] = useState<"all" | "masked" | "direct">("all");
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [logsLoading, setLogsLoading] = useState(false);
  const [logsErr, setLogsErr] = useState("");
  const [auditData, setAuditData] = useState<PiiAuditLogsResp>({
    summary: { today_total: 0, today_masked: 0, today_direct: 0, coverage_rate: 100 },
    total: 0,
    items: []
  });
  const [selectedLog, setSelectedLog] = useState<PiiAuditLogItem | null>(null);

  const loadConfig = useCallback(async () => {
    setLoadingCfg(true);
    try {
      const cfg = await apiFetch<AiCfgResp>("/api/v1/model-admin/config");
      setSavedCfg(cfg);
      setDraft({
        llm_deploy_mode: cfg.llm_deploy_mode,
        vector_deploy_mode: cfg.vector_deploy_mode,
        deid_enforced: cfg.deid_enforced
      });
    } catch (e) {
      setBanner({
        kind: "error",
        text: e instanceof Error ? `读取 AI 脱敏配置失败：${e.message}` : "读取 AI 脱敏配置失败"
      });
    } finally {
      setLoadingCfg(false);
    }
  }, []);

  const loadAuditLogs = useCallback(async () => {
    setLogsLoading(true);
    setLogsErr("");
    try {
      const params = new URLSearchParams();
      params.set("deid_filter", deidFilter);
      params.set("limit", "50");
      if (debouncedQuery) params.set("q", debouncedQuery);
      const data = await apiFetch<PiiAuditLogsResp>(`/api/v1/model-admin/pii-audit-logs?${params.toString()}`);
      setAuditData(data);
    } catch (e) {
      setLogsErr(e instanceof Error ? e.message : "加载出站脱敏审计流水失败");
    } finally {
      setLogsLoading(false);
    }
  }, [deidFilter, debouncedQuery]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 260);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  // Derived states
  const isOnlineLocked = draft.llm_deploy_mode === "online" || draft.vector_deploy_mode === "online";
  const unifiedMode: DeployMode = isOnlineLocked
    ? "online"
    : draft.llm_deploy_mode === "local_intranet" || draft.vector_deploy_mode === "local_intranet"
      ? "local_intranet"
      : "disabled";
  const effectiveActive = isOnlineLocked || draft.deid_enforced;
  const isDirty = Boolean(
    savedCfg &&
      (draft.llm_deploy_mode !== savedCfg.llm_deploy_mode ||
        draft.vector_deploy_mode !== savedCfg.vector_deploy_mode ||
        draft.deid_enforced !== savedCfg.deid_enforced)
  );

  const localPreview = useMemo(() => runLocalDeidSession(sandboxText), [sandboxText]);
  const mappingEntries = Object.entries(localPreview.mapping);
  const showUnlabeledHint = useMemo(
    () => sandboxText.includes("李明") && !/(?:患者姓名|姓名)[:：\s]*李明/.test(sandboxText),
    [sandboxText]
  );

  const applyUnifiedMode = (mode: DeployMode) => {
    if (!canEdit) return;
    setNeed409Confirm(false);
    setDraft((prev) => ({
      llm_deploy_mode: mode,
      vector_deploy_mode: mode,
      deid_enforced: mode === "online" ? true : prev.deid_enforced
    }));
  };

  const handleToggleClick = () => {
    if (!canEdit) {
      setBanner({ kind: "warn", text: "当前账号仅具备查看权限（ai_hub:pii:view），修改脱敏锁需要 ai_hub:config:edit 权限。" });
      return;
    }
    if (isOnlineLocked) {
      setBanner({
        kind: "warn",
        text: "公网在线模式下已强制锁定 PII 脱敏（后端 403 DEID_LOCKED_ONLINE 拦截）。如需关闭，请先切换至「内网私有部署」。"
      });
      return;
    }
    setDraft((prev) => ({ ...prev, deid_enforced: !prev.deid_enforced }));
  };

  const saveConfig = async (confirmVectorRebuild = false) => {
    if (!canEdit) return;
    setBusySave(true);
    setBanner(null);
    try {
      const updated = await apiFetch<AiCfgResp>("/api/v1/model-admin/config", {
        method: "PUT",
        body: JSON.stringify({
          llm_deploy_mode: draft.llm_deploy_mode,
          vector_deploy_mode: draft.vector_deploy_mode,
          deid_enforced: draft.deid_enforced,
          confirm_vector_rebuild: confirmVectorRebuild
        })
      });
      setSavedCfg(updated);
      setDraft({
        llm_deploy_mode: updated.llm_deploy_mode,
        vector_deploy_mode: updated.vector_deploy_mode,
        deid_enforced: updated.deid_enforced
      });
      setNeed409Confirm(false);
      setBanner({
        kind: "ok",
        text: `配置已保存并热生效（LLM：${updated.llm_deploy_mode} / 向量：${updated.vector_deploy_mode}，PII 脱敏锁：${updated.deid_enforced ? "已开启" : "已关闭"}）。`
      });
      onGovChange?.();
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setNeed409Confirm(true);
        setBanner({
          kind: "warn",
          text: `需要确认向量索引重建：${e.message}`
        });
      } else if (e instanceof ApiError && e.status === 403) {
        setBanner({
          kind: "error",
          text: `[403 PII 强制脱敏锁] ${e.message}`
        });
      } else {
        setBanner({
          kind: "error",
          text: e instanceof Error ? `保存配置失败：${e.message}` : "保存配置失败"
        });
      }
    } finally {
      setBusySave(false);
    }
  };

  const verifyWithBackend = async () => {
    setBackendVerifyBusy(true);
    setBackendVerifyErr("");
    try {
      const res = await apiFetch<PiiPreviewResp>("/api/v1/model-admin/pii-preview", {
        method: "POST",
        body: JSON.stringify({ text: sandboxText })
      });
      setBackendVerifyResult(res);
    } catch (e) {
      setBackendVerifyResult(null);
      setBackendVerifyErr(e instanceof Error ? e.message : "后端实测校验失败");
    } finally {
      setBackendVerifyBusy(false);
    }
  };

  // Hero visual state
  const heroStyle =
    unifiedMode === "disabled"
      ? {
          bg: "#F8FAFC",
          iconBg: "#FFFFFF",
          iconBorder: "#E2E8F0",
          iconColor: "#64748B",
          title: "无 AI 纯规则模式（零模型外发）",
          pillCls: "va-pill va-pill-emerald",
          pillText: "纯本地规则闭环",
          desc: "当前已关闭所有 LLM 与向量外发调用，仅运行确定性硬规则；日志单向脱敏依然保持开启。"
        }
      : isOnlineLocked
        ? {
            bg: "#FFFBEB",
            iconBg: "#FEF3C7",
            iconBorder: "#FCD34D",
            iconColor: "#B45309",
            title: "PII 出站脱敏已强制锁定（公网防泄露）",
            pillCls: "va-pill va-pill-amber",
            pillText: "403 硬锁生效中",
            desc: "当前存在公网在线模型调用（LLM 或向量）：所有出站请求强制经过 4 规则可逆脱敏网关，后端与运行期双重锁定，禁止关闭。"
          }
        : draft.deid_enforced
          ? {
              bg: "#ECFDF5",
              iconBg: "#D1FAE5",
              iconBorder: "#6EE7B7",
              iconColor: "#047857",
              title: "内网私有模式 · PII 可逆脱敏已开启",
              pillCls: "va-pill va-pill-emerald",
              pillText: "内网已保护 · 可手动切换",
              desc: "当前全部 AI 流量均在院内局域网闭环运行，同时开启可逆脱敏提供双层隐私保护；如需内网联调可手动关闭。"
            }
          : {
              bg: "#FFF7ED",
              iconBg: "#FFEDD5",
              iconBorder: "#FDBA74",
              iconColor: "#C2410C",
              title: "内网私有模式 · PII 脱敏未开启（内网直连）",
              pillCls: "va-pill va-pill-amber",
              pillText: "仅限院内明文直连",
              desc: "LLM 与 EMR 检索当前以明文在院内局域网直连运行；审计日志与向量库入库仍固定执行单向脱敏。"
            };

  const renderCoverageBadge = (mode: DeployMode) => {
    if (mode === "disabled") {
      return (
        <span className="va-pill va-pill-slate" style={{ fontSize: 11.5 }}>
          未启用 AI
        </span>
      );
    }
    if (mode === "online") {
      return (
        <span className="va-pill va-pill-emerald" style={{ fontSize: 11.5 }}>
          强制脱敏
        </span>
      );
    }
    if (draft.deid_enforced) {
      return (
        <span className="va-pill va-pill-emerald" style={{ fontSize: 11.5 }}>
          已开启脱敏
        </span>
      );
    }
    return (
      <span className="va-pill va-pill-amber" style={{ fontSize: 11.5 }}>
        内网明文直连
      </span>
    );
  };

  return (
    <div className="va-page-fill" style={{ gap: 16 }}>
      {/* Read-only notice when user lacks ai_hub:config:edit */}
      {!canEdit && (
        <div
          className="va-card"
          style={{
            padding: "9px 14px",
            background: "#F8FAFC",
            borderColor: "#CBD5E1",
            color: "#334155",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            gap: 8
          }}
        >
          <Info size={14} style={{ flexShrink: 0, color: "#64748B" }} />
          <span>仅安全保密员或管理员（`ai_hub:config:edit`）可修改脱敏锁配置；当前账号可查看规则、进行演练校验并审计流水。</span>
        </div>
      )}

      {/* Feedback Banner */}
      {banner && (
        <div
          className="va-card"
          style={{
            padding: "10px 14px",
            fontSize: 12.5,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            background: banner.kind === "error" ? "#FEF2F2" : banner.kind === "warn" ? "#FFFBEB" : "#ECFDF5",
            borderColor: banner.kind === "error" ? "#FECACA" : banner.kind === "warn" ? "#FCD34D" : "#A7F3D0",
            color: banner.kind === "error" ? "#B91C1C" : banner.kind === "warn" ? "#92400E" : "#047857"
          }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontWeight: 500 }}>
            {banner.kind === "error" ? (
              <ShieldAlert size={15} />
            ) : banner.kind === "warn" ? (
              <Lock size={15} />
            ) : (
              <CheckCircle2 size={15} />
            )}
            {banner.text}
          </span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit", padding: 2 }}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* SECTION 1: Hero Control Console (2-Step Guided Setup) */}
      <section className="va-card" style={{ padding: 0, overflow: "hidden" }}>
        {/* Status Header Strip */}
        <div
          style={{
            padding: "16px 20px",
            background: heroStyle.bg,
            borderBottom: "1px solid #E2E8F0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 14
          }}
        >
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14, minWidth: 0, flex: "1 1 360px" }}>
            <div
              style={{
                width: 44,
                height: 44,
                borderRadius: 12,
                background: heroStyle.iconBg,
                border: `1px solid ${heroStyle.iconBorder}`,
                color: heroStyle.iconColor,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0
              }}
            >
              {isOnlineLocked ? (
                <Lock size={20} />
              ) : effectiveActive ? (
                <ShieldCheck size={20} />
              ) : (
                <AlertTriangle size={20} />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>{heroStyle.title}</span>
                <span className={heroStyle.pillCls} style={{ fontSize: 11.5 }}>
                  {heroStyle.pillText}
                </span>
              </div>
              <div style={{ fontSize: 12.5, color: "#475569", marginTop: 4, lineHeight: 1.5 }}>{heroStyle.desc}</div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flexShrink: 0 }}>
            {isDirty && (
              <span className="va-pill va-pill-amber" style={{ fontSize: 11.5 }}>
                ● 有未保存更改
              </span>
            )}
            {need409Confirm && canEdit && (
              <button
                type="button"
                className="va-btn va-btn-sm"
                style={{ background: "#F59E0B", borderColor: "#D97706", color: "#FFFFFF", fontWeight: 700 }}
                disabled={busySave}
                onClick={() => void saveConfig(true)}
              >
                确认切换并重建向量索引 (409)
              </button>
            )}
            <button
              type="button"
              className="va-btn va-btn-accent"
              disabled={!canEdit || !isDirty || busySave || loadingCfg}
              onClick={() => void saveConfig(false)}
            >
              {busySave ? "保存中..." : "保存并热生效 (<200ms)"}
            </button>
          </div>
        </div>

        {/* 2-Step Guided Body */}
        <div style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 18 }}>
          {/* Step 1: Deployment Mode */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                <span
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: "50%",
                    background: "#D97706",
                    color: "#FFFFFF",
                    fontSize: 12,
                    fontWeight: 800,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center"
                  }}
                >
                  1
                </span>
                <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>
                  选择 AI 部署模式（决定脱敏锁是否强制）
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                style={{
                  border: 0,
                  background: "transparent",
                  color: "#2563EB",
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4
                }}
              >
                {showAdvanced ? "收起高级：分别设置 LLM 与向量模式" : "展开高级：分别设置 LLM 与向量模式"}
                {showAdvanced ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              {MODE_OPTIONS.map((opt) => {
                const active = unifiedMode === opt.mode;
                const policyColor =
                  opt.lockTone === "amber" ? "#B45309" : opt.lockTone === "emerald" ? "#047857" : "#475569";
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    disabled={!canEdit || loadingCfg}
                    className={`va-mode-card ${active ? "active" : ""}`}
                    style={{ opacity: !canEdit ? 0.72 : 1 }}
                    onClick={() => applyUnifiedMode(opt.mode)}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                      <span className={`va-pill ${active ? "va-pill-amber" : "va-pill-slate"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
                        {active ? `${opt.tier} · 当前选择` : opt.tier}
                      </span>
                      <span
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: "50%",
                          background: active ? "#D97706" : "transparent",
                          border: active ? 0 : "1.5px solid #CBD5E1",
                          color: "#FFFFFF",
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center"
                        }}
                      >
                        {active && <Check size={12} strokeWidth={3} />}
                      </span>
                    </div>
                    <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>{opt.title}</div>
                    <div style={{ fontSize: 12, color: "#64748B", lineHeight: 1.5 }}>{opt.desc}</div>
                    <div
                      style={{
                        width: "100%",
                        paddingTop: 8,
                        marginTop: "auto",
                        borderTop: "1px solid #E2E8F0",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        fontSize: 11.5
                      }}
                    >
                      <span style={{ color: "#64748B" }}>脱敏锁策略</span>
                      <span style={{ fontWeight: 700, color: policyColor, display: "inline-flex", alignItems: "center", gap: 4 }}>
                        {opt.mode === "online" && <Lock size={11} />}
                        {opt.lockPolicy}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {showAdvanced && (
              <div
                style={{
                  background: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  borderRadius: 12,
                  padding: "12px 14px",
                  display: "flex",
                  flexDirection: "column",
                  gap: 10
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 6, fontSize: 12 }}>
                  <span style={{ fontWeight: 700, color: "#0F172A" }}>细粒度部署模式（LLM 与向量分网部署时使用）</span>
                  <span style={{ color: "#64748B" }}>规则：任意一项设为「公网在线」，PII 脱敏锁自动强制锁定</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12 }}>
                    <span style={{ color: "#475569", fontWeight: 600 }}>大语言模型模式 (`llm_deploy_mode`)</span>
                    <select
                      disabled={!canEdit || loadingCfg}
                      value={draft.llm_deploy_mode}
                      onChange={(e) => {
                        const next = e.target.value as DeployMode;
                        setNeed409Confirm(false);
                        setDraft((prev) => ({
                          ...prev,
                          llm_deploy_mode: next,
                          deid_enforced: next === "online" || prev.vector_deploy_mode === "online" ? true : prev.deid_enforced
                        }));
                      }}
                      style={{
                        height: 34,
                        borderRadius: 8,
                        border: "1px solid #CBD5E1",
                        background: "#FFFFFF",
                        padding: "0 10px",
                        fontSize: 12.5,
                        color: "#0F172A"
                      }}
                    >
                      <option value="disabled">无 AI (disabled)</option>
                      <option value="local_intranet">内网私有 (local_intranet)</option>
                      <option value="online">公网在线 (online)</option>
                    </select>
                  </label>
                  <label style={{ display: "flex", flexDirection: "column", gap: 5, fontSize: 12 }}>
                    <span style={{ color: "#475569", fontWeight: 600 }}>向量检索模式 (`vector_deploy_mode`)</span>
                    <select
                      disabled={!canEdit || loadingCfg}
                      value={draft.vector_deploy_mode}
                      onChange={(e) => {
                        const next = e.target.value as DeployMode;
                        setNeed409Confirm(false);
                        setDraft((prev) => ({
                          ...prev,
                          vector_deploy_mode: next,
                          deid_enforced: prev.llm_deploy_mode === "online" || next === "online" ? true : prev.deid_enforced
                        }));
                      }}
                      style={{
                        height: 34,
                        borderRadius: 8,
                        border: "1px solid #CBD5E1",
                        background: "#FFFFFF",
                        padding: "0 10px",
                        fontSize: 12.5,
                        color: "#0F172A"
                      }}
                    >
                      <option value="disabled">无 AI (disabled)</option>
                      <option value="local_intranet">内网私有 (local_intranet)</option>
                      <option value="online">公网在线 (online)</option>
                    </select>
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* Step 2: Big Intuitive Toggle Switch */}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 22,
                  height: 22,
                  borderRadius: "50%",
                  background: "#D97706",
                  color: "#FFFFFF",
                  fontSize: 12,
                  fontWeight: 800,
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                2
              </span>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>
                配置 PII 脱敏锁开关（`deid_enforced`）
              </span>
            </div>

            <div
              style={{
                background: "#F8FAFC",
                border: `1px solid ${isOnlineLocked ? "#FCD34D" : "#E2E8F0"}`,
                borderRadius: 12,
                padding: "14px 16px",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 14
              }}
            >
              <div style={{ minWidth: 0, flex: "1 1 320px", display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: "#0F172A" }}>出站请求强制 PII 脱敏与自动还原</span>
                  <span
                    className={`va-pill ${isOnlineLocked ? "va-pill-amber" : draft.deid_enforced ? "va-pill-emerald" : "va-pill-amber"}`}
                    style={{ fontSize: 11 }}
                  >
                    {isOnlineLocked ? "公网锁定 · 不可关闭" : draft.deid_enforced ? "可自由切换" : "内网明文直连"}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "#64748B", lineHeight: 1.5 }}>
                  {isOnlineLocked
                    ? "公网模式下关闭将触发后端 403 DEID_LOCKED_ONLINE 拦截，界面已提前锁定防止误操作。"
                    : draft.deid_enforced
                      ? "当前无公网 AI 出站，脱敏锁处于解锁状态；建议生产环境保持开启以降低内网泄露风险。"
                      : "已关闭出站可逆脱敏；一旦切回「公网在线增强」模式，系统将自动重新开启并锁定。"}
                </div>
                {isOnlineLocked && canEdit && (
                  <div style={{ marginTop: 2, fontSize: 12, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ color: "#64748B" }}>如需关闭脱敏进行内网联调：</span>
                    <button
                      type="button"
                      onClick={() => {
                        applyUnifiedMode("local_intranet");
                        setBanner({
                          kind: "ok",
                          text: "已将草稿切换为「内网私有部署」，现在可以切换脱敏开关；确认后请点击右上角「保存并热生效」。"
                        });
                      }}
                      style={{
                        border: 0,
                        background: "transparent",
                        color: "#2563EB",
                        fontWeight: 700,
                        fontSize: 12,
                        cursor: "pointer",
                        padding: 0
                      }}
                    >
                      一键切换为「内网私有部署」以解锁 →
                    </button>
                  </div>
                )}
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>
                  {isOnlineLocked ? "强制锁定开启" : draft.deid_enforced ? "已开启" : "已关闭"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={effectiveActive}
                  aria-label="PII 脱敏锁开关"
                  onClick={handleToggleClick}
                  style={{
                    width: 54,
                    height: 30,
                    borderRadius: 999,
                    border: `1px solid ${isOnlineLocked ? "#D97706" : draft.deid_enforced ? "#059669" : "#CBD5E1"}`,
                    background: isOnlineLocked ? "#F59E0B" : draft.deid_enforced ? "#10B981" : "#E2E8F0",
                    padding: 2,
                    cursor: canEdit ? "pointer" : "not-allowed",
                    opacity: !canEdit ? 0.7 : 1,
                    display: "inline-flex",
                    alignItems: "center",
                    position: "relative",
                    transition: "background 0.18s ease, border-color 0.18s ease"
                  }}
                >
                  <span
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: "#FFFFFF",
                      boxShadow: "0 1px 3px rgba(15, 23, 42, 0.2)",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: isOnlineLocked ? "#B45309" : draft.deid_enforced ? "#047857" : "#94A3B8",
                      transform: effectiveActive ? "translateX(24px)" : "translateX(0px)",
                      transition: "transform 0.18s ease"
                    }}
                  >
                    {isOnlineLocked ? <Lock size={12} /> : draft.deid_enforced ? <Check size={13} strokeWidth={3} /> : null}
                  </span>
                </button>
              </div>
            </div>

            {!isOnlineLocked && !draft.deid_enforced && unifiedMode !== "disabled" && (
              <div
                style={{
                  background: "#FFFBEB",
                  border: "1px solid #FCD34D",
                  borderRadius: 10,
                  padding: "10px 12px",
                  fontSize: 12,
                  color: "#78350F",
                  lineHeight: 1.55,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8
                }}
              >
                <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2, color: "#D97706" }} />
                <span>
                  <strong>注意：</strong>关闭后，发往<strong>院内 LLM 与 EMR 同义词检索</strong>的请求将不再替换为占位符（内网明文直连）；但
                  <strong>API 日志、向量库入库（Wiki / 申诉判例）与后台进程日志</strong>仍始终保留单向脱敏，不受此开关影响。
                </span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* SECTION 2: Left (Rules + Coverage & Boundaries) | Right (Interactive Sandbox) */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 16, alignItems: "start" }}>
        {/* LEFT COLUMN */}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, minWidth: 0 }}>
          {/* 4 Active Rules */}
          <section className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
              <div>
                <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>生效脱敏规则（4 类精准识别 · 同会话可逆映射）</div>
                <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                  按「长串精准 → 标签字段」顺序匹配；同一次请求相同原值复用同一编号，响应返回后自动还原。
                </div>
              </div>
              <span className="va-pill va-pill-slate" style={{ fontSize: 11, fontFamily: "ui-monospace, monospace" }}>
                pii_guard.py
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {PII_RULE_CARDS.map((rule) => (
                <div
                  key={rule.token}
                  style={{
                    background: "#F8FAFC",
                    border: "1px solid #E2E8F0",
                    borderRadius: 10,
                    padding: "10px 12px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 6
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <span style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>{rule.title}</span>
                    <span
                      style={{
                        fontFamily: "ui-monospace, monospace",
                        background: "#0F172A",
                        color: "#FCD34D",
                        fontSize: 10.5,
                        fontWeight: 700,
                        borderRadius: 5,
                        padding: "2px 6px",
                        whiteSpace: "nowrap"
                      }}
                    >
                      {rule.token}
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>{rule.desc}</div>
                  <div
                    style={{
                      fontSize: 11.5,
                      fontFamily: "ui-monospace, monospace",
                      background: "#FFFFFF",
                      border: "1px solid #E2E8F0",
                      borderRadius: 6,
                      padding: "4px 8px",
                      color: "#334155",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap"
                    }}
                  >
                    {rule.exampleFrom} → <strong style={{ color: "#92400E" }}>{rule.exampleTo}</strong>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Coverage & Transparent Boundaries */}
          <section className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>全链路生效范围与安全边界</span>
              <span style={{ fontSize: 11.5, color: "#64748B" }}>区分「受开关控制」与「永久单向脱敏」</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap"
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>LLM 7 大场景对话（审核辅助 / 规则生成 / 问答）</div>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>出站可逆脱敏，返回自动还原；日志仅落单向占位符</div>
                </div>
                {renderCoverageBadge(draft.llm_deploy_mode)}
              </div>

              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap"
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>EMR 病历片段临时同义词检索</div>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>仅即时向量比对，绝不落盘 Milvus 向量库</div>
                </div>
                {renderCoverageBadge(draft.vector_deploy_mode)}
              </div>

              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 10,
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap"
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: "#0F172A" }}>向量库入库（Wiki / 判例）· API 日志 · Worker 日志</div>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>写入前固定执行单向脱敏（不保留映射，无法还原）</div>
                </div>
                <span className="va-pill va-pill-emerald" style={{ fontSize: 11.5 }}>
                  始终生效
                </span>
              </div>
            </div>

            <div
              style={{
                borderRadius: 10,
                border: "1px solid #CBD5E1",
                background: "#FFFFFF",
                padding: "10px 12px",
                fontSize: 12,
                color: "#475569",
                lineHeight: 1.6
              }}
            >
              <div style={{ fontWeight: 700, color: "#0F172A", marginBottom: 4, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Info size={13} style={{ color: "#2563EB" }} /> 安全边界提示（等保评审与运维须知）
              </div>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
                <li>
                  <strong>裸姓名 / 住址不匹配：</strong>病历正文未带「姓名:」标签的人名、家庭住址或银行卡号不会被 4 条正则自动替换。
                </li>
                <li>
                  <strong>OCR 附件原图直传：</strong>图片/PDF 发往 `ocr_service_url` 时不做像素脱敏，请确保 OCR 服务部署于院内局域网。
                </li>
                <li>
                  <strong>相似申诉查询（Scene 4）：</strong>若 `query_text` 含自由文本患者标识，请避免直接拼入明文姓名或证件号。
                </li>
              </ul>
            </div>
          </section>
        </div>

        {/* RIGHT COLUMN: Interactive Sandbox */}
        <section className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>即时脱敏演练沙箱（所见即所得）</div>
              <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
                输入业务文本，实时预演脱敏与还原；也可一键调用后端真实 `DeidSession` 核验。
              </div>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <button
                type="button"
                className="va-btn va-btn-sm"
                onClick={() => {
                  setSandboxText(DEFAULT_SAMPLE_TEXT);
                  setBackendVerifyResult(null);
                  setBackendVerifyErr("");
                }}
              >
                填入医保样本
              </button>
              <button
                type="button"
                className="va-btn va-btn-sm va-btn-accent"
                disabled={backendVerifyBusy || !sandboxText.trim()}
                onClick={() => void verifyWithBackend()}
              >
                <Sparkles size={12} /> {backendVerifyBusy ? "校验中..." : "后端实测校验"}
              </button>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
              <label htmlFor="va-pii-sandbox-input" style={{ fontWeight: 700, color: "#0F172A" }}>
                ① 原始业务输入（院内明文）
              </label>
              <span style={{ fontFamily: "ui-monospace, monospace", color: "#64748B" }}>
                命中 {mappingEntries.length} 项 PII
              </span>
            </div>
            <textarea
              id="va-pii-sandbox-input"
              rows={4}
              value={sandboxText}
              onChange={(e) => {
                setSandboxText(e.target.value);
                setBackendVerifyResult(null);
              }}
              style={{
                width: "100%",
                boxSizing: "border-box",
                borderRadius: 10,
                border: "1px solid #CBD5E1",
                background: "#FFFFFF",
                padding: "9px 11px",
                fontSize: 12.5,
                lineHeight: 1.55,
                color: "#0F172A",
                resize: "vertical"
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 700, color: "#0F172A" }}>② 实际发往模型的出站文本</span>
              <span style={{ color: "#64748B" }}>
                {unifiedMode === "disabled"
                  ? "纯规则模式（当前无外发）"
                  : !effectiveActive
                    ? "内网明文直连（未脱敏）"
                    : isOnlineLocked
                      ? "公网强制脱敏后出站"
                      : "内网可逆脱敏后出站"}
              </span>
            </div>
            <div
              style={{
                borderRadius: 10,
                border: "1px solid #E2E8F0",
                background: "#F8FAFC",
                padding: "10px 12px",
                fontSize: 12.5,
                lineHeight: 1.65,
                color: "#0F172A",
                wordBreak: "break-word"
              }}
            >
              {unifiedMode === "disabled" ? (
                <>
                  <div style={{ fontSize: 11.5, color: "#64748B", marginBottom: 4 }}>
                    当前处于纯规则模式，无模型外发；以下为启用脱敏时的预览：
                  </div>
                  {renderHighlightedText(localPreview.masked)}
                </>
              ) : !effectiveActive ? (
                sandboxText || <span style={{ color: "#94A3B8" }}>（空）</span>
              ) : (
                renderHighlightedText(localPreview.masked)
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
              <span style={{ fontWeight: 700, color: "#0F172A" }}>③ 内存临时映射表（响应后立即销毁）</span>
              <span style={{ color: "#64748B" }}>不写入数据库</span>
            </div>
            <div
              style={{
                borderRadius: 10,
                border: "1px solid #E2E8F0",
                background: "#F8FAFC",
                padding: "8px 10px",
                display: "flex",
                flexWrap: "wrap",
                gap: 6,
                minHeight: 36,
                alignItems: "center",
                fontSize: 12
              }}
            >
              {!effectiveActive && unifiedMode !== "disabled" ? (
                <span style={{ color: "#64748B" }}>脱敏开关已关闭，本次不生成占位符映射。</span>
              ) : mappingEntries.length === 0 ? (
                <span style={{ color: "#64748B" }}>未检测到 4 类规则范围内的敏感信息。</span>
              ) : (
                mappingEntries.map(([tok, val]) => (
                  <span
                    key={tok}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      padding: "2px 8px",
                      borderRadius: 7,
                      background: "#FFFFFF",
                      border: "1px solid #E2E8F0"
                    }}
                  >
                    {renderHighlightedText(tok)}
                    <span style={{ color: "#94A3B8" }}>↔</span>
                    <strong style={{ color: "#0F172A" }}>{val}</strong>
                  </span>
                ))
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
              <span style={{ fontWeight: 700, color: "#0F172A" }}>④ 模型响应自动还原给审核员</span>
              <span style={{ fontFamily: "ui-monospace, monospace", color: "#64748B", fontSize: 11.5 }}>restore_text()</span>
            </div>
            <div
              style={{
                borderRadius: 10,
                border: "1px solid #E2E8F0",
                background: "#F8FAFC",
                padding: "10px 12px",
                fontSize: 12.5,
                lineHeight: 1.6
              }}
            >
              {effectiveActive && (
                <div style={{ color: "#64748B", marginBottom: 4 }}>
                  模型原始回复：{renderHighlightedText(localPreview.simulatedReply)}
                </div>
              )}
              <div style={{ color: "#0F172A" }}>
                {effectiveActive ? "系统自动还原：" : "模型直接返回（内网直连）："}
                {localPreview.restoredParts.map((p, idx) =>
                  p.isRestored ? (
                    <strong key={idx} style={{ color: "#047857" }}>
                      {p.text}
                    </strong>
                  ) : (
                    <React.Fragment key={idx}>{p.text}</React.Fragment>
                  )
                )}
              </div>
            </div>
          </div>

          {backendVerifyResult && (
            <div
              style={{
                borderRadius: 10,
                border: "1px solid #A7F3D0",
                background: "#ECFDF5",
                padding: "9px 12px",
                fontSize: 12,
                color: "#047857",
                display: "flex",
                flexDirection: "column",
                gap: 4
              }}
            >
              <div style={{ fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={14} /> 后端真实 `DeidSession` 校验通过（命中 {backendVerifyResult.hit_count} 项）
                {backendVerifyResult.masked_text === localPreview.masked ? " · 与本地预览 100% 一致" : " · 已返回后端结果"}
              </div>
              <div style={{ color: "#065F46", wordBreak: "break-word" }}>
                还原结果：{backendVerifyResult.restored_reply}
              </div>
            </div>
          )}

          {backendVerifyErr && (
            <div
              style={{
                borderRadius: 10,
                border: "1px solid #FECACA",
                background: "#FEF2F2",
                padding: "8px 12px",
                fontSize: 12,
                color: "#B91C1C"
              }}
            >
              后端校验失败：{backendVerifyErr}
            </div>
          )}

          {showUnlabeledHint && (
            <div
              style={{
                borderRadius: 9,
                border: "1px solid #FDE68A",
                background: "#FFFBEB",
                padding: "7px 11px",
                fontSize: 11.5,
                color: "#92400E"
              }}
            >
              提示：文本中「李明」未带 `姓名:` 标签，按当前 4 条正则不会被脱敏。
            </div>
          )}
        </section>
      </div>

      {/* SECTION 3: Outbound PII Audit Ledger (LlmInvocationLog) */}
      <section className="va-card" style={{ padding: 0, overflow: "hidden" }}>
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid #EEF2F6",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>出站脱敏审计流水（LlmInvocationLog）</span>
              <span className="va-pill va-pill-slate" style={{ fontSize: 11 }}>
                权限 `ai_hub:pii:view`
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              每条 LLM 出站调用均留存脱敏标记与前 500 字单向脱敏预览（查询时二次防御性脱敏）。
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
            <span className="va-pill va-pill-slate tabular">
              今日出站 <strong style={{ color: "#0F172A", marginLeft: 4 }}>{auditData.summary.today_total}</strong>
            </span>
            <span className="va-pill va-pill-emerald tabular">
              脱敏覆盖率 <strong style={{ marginLeft: 4 }}>{auditData.summary.coverage_rate.toFixed(1)}%</strong>
            </span>
            <span className="va-pill va-pill-slate tabular">
              已脱敏 {auditData.summary.today_masked} · 直连 {auditData.summary.today_direct}
            </span>
            <button type="button" className="va-btn va-btn-sm" disabled={logsLoading} onClick={() => void loadAuditLogs()}>
              <RefreshCw size={12} /> {logsLoading ? "刷新中..." : "刷新"}
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div
          style={{
            padding: "10px 18px",
            background: "#F8FAFC",
            borderBottom: "1px solid #EEF2F6",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {(
              [
                { id: "all", label: "全部记录" },
                { id: "masked", label: "已脱敏" },
                { id: "direct", label: "内网直连" }
              ] as const
            ).map((f) => {
              const active = deidFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setDeidFilter(f.id)}
                  className={active ? "va-btn va-btn-sm va-btn-accent" : "va-btn va-btn-sm"}
                >
                  {f.label}
                </button>
              );
            })}
            <span style={{ fontSize: 12, color: "#64748B", marginLeft: 6 }}>匹配 {auditData.total} 条</span>
          </div>

          <div style={{ position: "relative", width: 260, maxWidth: "100%" }}>
            <Search
              size={13}
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }}
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="搜索场景 / 模型 / 预览关键字..."
              style={{
                width: "100%",
                boxSizing: "border-box",
                height: 32,
                borderRadius: 8,
                border: "1px solid #CBD5E1",
                background: "#FFFFFF",
                padding: "0 10px 0 30px",
                fontSize: 12,
                color: "#0F172A"
              }}
            />
          </div>
        </div>

        {logsErr && (
          <div style={{ padding: "12px 18px", background: "#FEF2F2", color: "#B91C1C", fontSize: 12.5 }}>{logsErr}</div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table className="va-table">
            <thead>
              <tr>
                <th>时间</th>
                <th>业务场景</th>
                <th>调用模型</th>
                <th>脱敏状态</th>
                <th>耗时 / Tokens</th>
                <th>单向脱敏请求预览（点击查看）</th>
                <th style={{ textAlign: "right" }}>详情</th>
              </tr>
            </thead>
            <tbody>
              {auditData.items.map((row) => (
                <tr key={row.id} style={{ cursor: "pointer" }} onClick={() => setSelectedLog(row)}>
                  <td className="tabular" style={{ whiteSpace: "nowrap", color: "#64748B", fontFamily: "ui-monospace, monospace" }}>
                    {formatLogTime(row.created_at)}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <div style={{ fontWeight: 700, color: "#0F172A" }}>{row.scene_label}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{row.scene_code}</div>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <div style={{ fontFamily: "ui-monospace, monospace", color: "#0F172A", fontWeight: 600 }}>{row.model_name}</div>
                    <div style={{ fontSize: 11, color: "#94A3B8" }}>{row.provider_code}</div>
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {row.deid_applied ? (
                      <span className="va-pill va-pill-emerald" style={{ fontSize: 11 }}>
                        <Lock size={10} /> 已脱敏
                      </span>
                    ) : (
                      <span className="va-pill va-pill-amber" style={{ fontSize: 11 }}>
                        内网直连
                      </span>
                    )}
                  </td>
                  <td className="tabular" style={{ whiteSpace: "nowrap", fontSize: 12, color: "#475569", fontFamily: "ui-monospace, monospace" }}>
                    <div>{row.latency_ms} ms</div>
                    <div style={{ color: "#94A3B8" }}>
                      {row.prompt_tokens} / {row.completion_tokens}
                    </div>
                  </td>
                  <td style={{ maxWidth: 380 }}>
                    <div
                      style={{
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                        color: "#334155",
                        fontSize: 12
                      }}
                    >
                      {row.request_masked_preview ? renderHighlightedText(row.request_masked_preview) : <span style={{ color: "#94A3B8" }}>（无预览）</span>}
                    </div>
                  </td>
                  <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedLog(row);
                      }}
                    >
                      <Eye size={12} /> 查看
                    </button>
                  </td>
                </tr>
              ))}
              {auditData.items.length === 0 && !logsLoading && (
                <tr>
                  <td colSpan={7} style={{ padding: 36, textAlign: "center", color: "#64748B" }}>
                    暂无匹配的出站脱敏审计记录
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Detail Modal */}
      {selectedLog && (
        <div
          onClick={() => setSelectedLog(null)}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 80,
            background: "rgba(15, 23, 42, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 16
          }}
        >
          <div
            className="va-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              width: "100%",
              maxWidth: 680,
              padding: 20,
              display: "flex",
              flexDirection: "column",
              gap: 14,
              boxShadow: "0 20px 50px rgba(15, 23, 42, 0.25)"
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, paddingBottom: 10, borderBottom: "1px solid #E2E8F0" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
                  #{selectedLog.id} · {selectedLog.scene_label}
                </span>
                <span className={`va-pill ${selectedLog.deid_applied ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 11 }}>
                  {selectedLog.deid_applied ? "已脱敏" : "内网直连"}
                </span>
                <span className={`va-pill ${selectedLog.status === "ok" ? "va-pill-slate" : "va-pill-amber"}`} style={{ fontSize: 11 }}>
                  {selectedLog.status}
                </span>
              </div>
              <button type="button" className="va-btn va-btn-sm" onClick={() => setSelectedLog(null)}>
                <X size={13} /> 关闭
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 8, fontSize: 12 }}>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>调用时间</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, marginTop: 2 }}>{formatLogTime(selectedLog.created_at)}</div>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>供应商 / 模型</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, marginTop: 2, wordBreak: "break-all" }}>
                  {selectedLog.model_name}
                </div>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>耗时</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, marginTop: 2 }}>{selectedLog.latency_ms} ms</div>
              </div>
              <div style={{ background: "#F8FAFC", border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px" }}>
                <div style={{ color: "#64748B", fontSize: 11 }}>Tokens (P / C)</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, marginTop: 2 }}>
                  {selectedLog.prompt_tokens} / {selectedLog.completion_tokens}
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
                request_masked_preview（单向脱敏落库，不可逆）
              </div>
              <div
                style={{
                  borderRadius: 10,
                  border: "1px solid #E2E8F0",
                  background: "#F8FAFC",
                  padding: "12px 14px",
                  fontSize: 12.5,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                  lineHeight: 1.65,
                  color: "#0F172A",
                  wordBreak: "break-word",
                  maxHeight: 280,
                  overflowY: "auto"
                }}
              >
                {selectedLog.request_masked_preview
                  ? renderHighlightedText(selectedLog.request_masked_preview)
                  : "（无请求预览）"}
              </div>
            </div>

            {selectedLog.error_message && (
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#B91C1C" }}>错误信息（已脱敏）</div>
                <div
                  style={{
                    borderRadius: 8,
                    border: "1px solid #FECACA",
                    background: "#FEF2F2",
                    padding: "8px 12px",
                    fontSize: 12,
                    color: "#991B1B",
                    wordBreak: "break-word"
                  }}
                >
                  {renderHighlightedText(selectedLog.error_message)}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default PiiGovernanceView;
