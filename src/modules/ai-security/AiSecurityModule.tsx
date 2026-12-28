import React, { useCallback, useEffect, useState } from "react";
import { Check, Lock, RefreshCw, RotateCcw, ShieldCheck } from "lucide-react";
import { ApiError, apiFetch } from "../../lib/api";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { AiConfigCenter } from "../../views/ai-config/AiConfigCenter";
import { OcrServiceConfigCard } from "../../views/ai-config/OcrServiceConfigCard";
import { PiiGovernanceView } from "./PiiGovernanceView";

const SUBTAB_TO_AI: Record<string, "mode" | "llm" | "embed" | "rerank"> = {
  overview: "mode",
  routes: "llm",
  pii: "mode",
  vectors: "embed"
};

const PII_RULES = [
  { label: "身份证号", scope: "18位居民身份证号", token: "[PII_ID_1]" },
  { label: "手机号", scope: "11位中国大陆手机号", token: "[PII_PHONE_1]" },
  { label: "就诊 / 卡号", scope: "住院号/门诊号/医保卡号/就诊号", token: "[PII_VISIT_1]" },
  { label: "姓名字段", scope: "患者姓名 / 姓名标签值", token: "[PII_NAME_1]" }
] as const;

interface AiCfgResp {
  vector_deploy_mode: "disabled" | "local_intranet" | "online";
  llm_deploy_mode: "disabled" | "local_intranet" | "online";
  deid_enforced: boolean;
  vector_index_state: string;
  active_embed_model?: string | null;
  active_vector_dim?: number | null;
  ocr_service_url?: string | null;
}

interface RouteResp {
  scene_code: string;
  scene_label: string;
  primary_provider_id: number;
  fallback_provider_id: number | null;
  daily_token_budget: number;
  is_enabled: boolean;
}

interface ProviderBrief {
  id: number;
  display_name: string;
  model_name: string;
  last_test_latency_ms: number | null;
}

const MODE_CARDS: Array<{
  mode: "disabled" | "local_intranet" | "online";
  tier: string;
  title: string;
  desc: string;
}> = [
  {
    mode: "disabled",
    tier: "第一档",
    title: "无 AI 纯规则模式",
    desc: "零大模型、零向量库，仅依赖 PG + Redis；确定性 AST 与 13 类专项算子 100% 独立闭环。"
  },
  {
    mode: "local_intranet",
    tier: "第二档",
    title: "内网零出站增强",
    desc: "仅调用本地 TEI 向量与内网模型服务，100% 零公网流量出站，满足等保强隔离要求。"
  },
  {
    mode: "online",
    tier: "第三档",
    title: "公网全量增强模式",
    desc: "在线 Embedding 向量与 LLM 主备路由；系统强制锁定 PII 出站脱敏（403 不可关闭）。"
  }
];

const MILVUS_COLLECTIONS = [
  { name: "audit_rules", label: "规则语义集合" },
  { name: "policy_wiki", label: "政策知识集合" },
  { name: "catalog_items", label: "标准目录集合" },
  { name: "appeal_precedents", label: "审签判例集合" }
];

export const AiSecurityModule: React.FC<{
  subTab: string;
  onNavigate?: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const { gov, refreshGov, refreshAll } = useModules();
  const [cfg, setCfg] = useState<AiCfgResp | null>(null);
  const [routes, setRoutes] = useState<RouteResp[]>([]);
  const [providers, setProviders] = useState<ProviderBrief[]>([]);
  const [need409Mode, setNeed409Mode] = useState<"disabled" | "local_intranet" | "online" | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const loadOverview = useCallback(async () => {
    try {
      const [c, r, p] = await Promise.all([
        apiFetch<AiCfgResp>("/api/v1/model-admin/config"),
        apiFetch<RouteResp[]>("/api/v1/model-admin/routes").catch(() => [] as RouteResp[]),
        apiFetch<ProviderBrief[]>("/api/v1/model-admin/providers").catch(() => [] as ProviderBrief[])
      ]);
      setCfg(c);
      setRoutes(Array.isArray(r) ? r : []);
      setProviders(Array.isArray(p) ? p : []);
    } catch {
      // keep gov fallback silently when backend is offline
    }
  }, []);

  useEffect(() => {
    if (subTab === "overview") void loadOverview();
  }, [subTab, loadOverview]);

  const switchMode = async (nextMode: "disabled" | "local_intranet" | "online", confirmRebuild = false) => {
    setBusy("mode");
    setErr("");
    setMsg("");
    try {
      const body = {
        vector_deploy_mode: nextMode,
        llm_deploy_mode: nextMode,
        deid_enforced: nextMode === "online" ? true : (cfg?.deid_enforced ?? true),
        confirm_vector_rebuild: confirmRebuild
      };
      const updated = await apiFetch<AiCfgResp>("/api/v1/model-admin/config", {
        method: "PUT",
        body: JSON.stringify(body)
      });
      setCfg(updated);
      setNeed409Mode(null);
      setMsg(`已切换运行模式为「${MODE_CARDS.find((m) => m.mode === nextMode)?.title}」`);
      await Promise.all([refreshGov(), refreshAll()]);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setNeed409Mode(nextMode);
        setErr(`需要确认向量索引重建：${e.message}`);
      } else {
        setErr(e instanceof Error ? e.message : "切换部署模式失败");
      }
    } finally {
      setBusy("");
    }
  };

  const triggerRebuild = async () => {
    setBusy("rebuild");
    setErr("");
    setMsg("");
    try {
      await apiFetch("/api/v1/model-admin/rebuild-vectors", { method: "POST", body: JSON.stringify({}) });
      setMsg("已触发 Milvus 蓝绿全量重建任务");
      await loadOverview();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "触发向量重建失败");
    } finally {
      setBusy("");
    }
  };

  const triggerRollback = async () => {
    setBusy("rollback");
    setErr("");
    setMsg("");
    try {
      await apiFetch("/api/v1/model-admin/alias/rollback", { method: "POST", body: JSON.stringify({}) });
      setMsg("已回滚至上一版本 Alias 快照");
      await loadOverview();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "回滚 Alias 失败");
    } finally {
      setBusy("");
    }
  };

  const effVectorMode = cfg?.vector_deploy_mode || (gov.vector_deploy_mode as AiCfgResp["vector_deploy_mode"]);
  const effLlmMode = cfg?.llm_deploy_mode || (gov.llm_deploy_mode as AiCfgResp["llm_deploy_mode"]);
  const effDeid = cfg?.deid_enforced ?? gov.deid_enforced;
  const effState = cfg?.vector_index_state || gov.vector_index_state;
  const effDim = cfg?.active_vector_dim ?? gov.active_vector_dim;
  const isReady = effState === "READY";
  const ringColor = isReady ? "#10B981" : "#D97706";
  const isOnlineLocked = effVectorMode === "online" || effLlmMode === "online";
  const isActive = isOnlineLocked || effDeid;
  const currentMode: "disabled" | "local_intranet" | "online" =
    effVectorMode === "online" || effLlmMode === "online"
      ? "online"
      : effVectorMode === "local_intranet" || effLlmMode === "local_intranet"
        ? "local_intranet"
        : "disabled";

  const providerMap = new Map(providers.map((p) => [p.id, p]));

  const piiBannerCard = (
    <div
      style={{
        background: "#FFFBEB",
        border: "1px solid #FCD34D",
        borderRadius: 14,
        padding: "12px 16px",
        display: "flex",
        flexDirection: "column",
        gap: 9
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#92400E", fontWeight: 800, fontSize: 13 }}>
          <Lock size={14} /> PII 出站脱敏网关 · {isOnlineLocked ? "已强制锁定（公网模式 403 不可关闭）" : effDeid ? "已开启（内网可逆脱敏）" : "未开启（内网模式）"}
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span className={isActive ? "va-pill va-pill-emerald" : "va-pill va-pill-slate"} style={{ fontSize: 11 }}>
            {isActive ? "零明文出站 · 自动还原" : "内网直连"}
          </span>
          {onNavigate && (
            <button
              type="button"
              className="va-btn va-btn-sm"
              onClick={() => onNavigate({ tab: "ai_hub", subTab: "pii" })}
            >
              设置与审计 →
            </button>
          )}
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 8 }}>
        {PII_RULES.map((rule) => (
          <div
            key={rule.token}
            style={{
              background: "#FFFFFF",
              border: "1px solid #FDE68A",
              borderRadius: 8,
              padding: "6px 10px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#78350F" }}>{rule.label}</div>
              <div style={{ fontSize: 10.5, color: "#64748B", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{rule.scope}</div>
            </div>
            <span
              style={{
                fontFamily: "ui-monospace, monospace",
                background: "#0F172A",
                color: "#FCD34D",
                fontSize: 10.5,
                fontWeight: 700,
                borderRadius: 5,
                padding: "2px 6px",
                whiteSpace: "nowrap",
                flexShrink: 0
              }}
            >
              {rule.token}
            </span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 11, color: "#92400E" }}>
        <ShieldCheck size={12} style={{ flexShrink: 0 }} />
        <span>单次出站请求独立生成可逆映射，模型响应返回后自动还原；审计日志仅保留单向脱敏占位符。</span>
      </div>
    </div>
  );

  if (subTab === "overview") {
    return (
      <div className="va-page-fill">
        {/* Row 1: 3-Tier Deployment Mode Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 14 }}>
          {MODE_CARDS.map((card) => {
            const active = currentMode === card.mode;
            return (
              <button
                key={card.mode}
                type="button"
                className={`va-mode-card ${active ? "active" : ""}`}
                disabled={busy === "mode"}
                onClick={() => !active && void switchMode(card.mode)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                  <span className={`va-pill ${active ? "va-pill-amber" : "va-pill-slate"}`} style={{ fontSize: 11, padding: "2px 8px" }}>
                    {active ? `${card.tier} · 当前生效` : card.tier}
                  </span>
                  <span
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: "50%",
                      background: active ? "#D97706" : "transparent",
                      border: active ? "0" : "1.5px solid #CBD5E1",
                      color: "#FFFFFF",
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center"
                    }}
                  >
                    {active && <Check size={12} strokeWidth={3} />}
                  </span>
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>{card.title}</div>
                <div style={{ fontSize: 12, color: "#64748B", lineHeight: 1.5 }}>{card.desc}</div>
              </button>
            );
          })}
        </div>

        {(msg || err) && (
          <div
            className="va-card"
            style={{
              padding: "9px 14px",
              fontSize: 12.5,
              background: err ? "#FEF2F2" : "#ECFDF5",
              borderColor: err ? "#FECACA" : "#A7F3D0",
              color: err ? "#B91C1C" : "#047857",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 10
            }}
          >
            <span>{err || msg}</span>
            <div style={{ display: "flex", gap: 8 }}>
              {need409Mode && (
                <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => void switchMode(need409Mode, true)}>
                  409 确认切换并重建
                </button>
              )}
              <button type="button" onClick={() => { setErr(""); setMsg(""); }} style={{ border: 0, background: "transparent", cursor: "pointer", color: "inherit" }}>✕</button>
            </div>
          </div>
        )}

        {/* Row 2: Real 4-Rule PII Outbound De-identification Gateway */}
        {piiBannerCard}

        {/* Row 2.5: Remote OCR Service URL Configuration (Independent of AI Mode) */}
        <OcrServiceConfigCard
          compact
          ocrServiceUrl={cfg?.ocr_service_url ?? gov.ocr_service_url ?? null}
          onSaved={() => {
            void loadOverview();
            void refreshGov();
          }}
        />

        {/* Row 3: 7-Scene Routing Table | Milvus 3.0.5 Blue-Green Ring */}
        <div style={{ display: "grid", gridTemplateColumns: "1.45fr 1fr", gap: 14, alignItems: "stretch", flex: 1, minHeight: 0 }}>
          <div className="va-card" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
            <div style={{ padding: "13px 16px", borderBottom: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>7 大业务场景模型路由与日预算</span>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ fontSize: 11.5, color: "#64748B" }}>API Key Fernet 加密存储 · 掩码回显</span>
                {onNavigate && (
                  <button type="button" className="va-btn va-btn-sm" onClick={() => onNavigate({ tab: "ai_hub", subTab: "routes" })}>
                    配置供应商与路由 →
                  </button>
                )}
              </div>
            </div>
            <table className="va-table">
              <thead>
                <tr>
                  <th>业务场景</th>
                  <th>主用 / 备用模型</th>
                  <th>日 Token 预算上限</th>
                  <th style={{ textAlign: "right" }}>测速</th>
                </tr>
              </thead>
              <tbody>
                {routes.map((rt) => {
                  const primary = providerMap.get(rt.primary_provider_id);
                  const fallback = rt.fallback_provider_id ? providerMap.get(rt.fallback_provider_id) : undefined;
                  return (
                    <tr key={rt.scene_code}>
                      <td style={{ fontWeight: 600 }}>
                        {rt.scene_label}
                        <span style={{ display: "block", fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>{rt.scene_code}</span>
                      </td>
                      <td>
                        <span className="va-pill va-pill-slate" style={{ fontSize: 11, fontFamily: "ui-monospace, monospace" }}>
                          {primary?.model_name || `Provider #${rt.primary_provider_id}`}
                          {fallback ? ` / ${fallback.display_name}` : ""}
                        </span>
                      </td>
                      <td className="tabular" style={{ fontWeight: 600, color: "#475569" }}>
                        {rt.daily_token_budget < 0 ? (
                          <span className="va-pill va-pill-emerald" style={{ fontSize: 11, padding: "1px 8px" }}>
                            不限制 (-1)
                          </span>
                        ) : (
                          rt.daily_token_budget.toLocaleString("zh-CN")
                        )}
                      </td>
                      <td className="tabular" style={{ textAlign: "right", color: primary?.last_test_latency_ms ? "#059669" : "#94A3B8", fontWeight: 700 }}>
                        {primary?.last_test_latency_ms ? `${primary.last_test_latency_ms} ms` : "—"}
                      </td>
                    </tr>
                  );
                })}
                {routes.length === 0 && (
                  <tr>
                    <td colSpan={4} style={{ padding: 36, textAlign: "center", color: "#64748B" }}>
                      {cfg ? "暂未配置场景路由，请点击右上角「配置供应商与路由」初始化" : "连接后端后加载 7 大业务场景真实模型路由"}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>Milvus 向量索引蓝绿治理</span>
              <span className={`va-pill ${isReady ? "va-pill-emerald" : "va-pill-amber"}`} style={{ fontSize: 11 }}>
                {isReady ? "READY" : effState || "LOCK"}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <svg width="96" height="96" viewBox="0 0 100 100" style={{ flexShrink: 0 }}>
                <circle cx="50" cy="50" r="40" fill="none" stroke={isReady ? "#DCFCE7" : "#FEF3C7"} strokeWidth="10" />
                <circle cx="50" cy="50" r="40" fill="none" stroke={ringColor} strokeWidth="10" strokeDasharray="251 251" strokeLinecap="round" transform="rotate(-90 50 50)" />
                <text x="50" y="49" textAnchor="middle" fontSize="14" fontWeight="800" fill={isReady ? "#047857" : "#B45309"}>
                  {isReady ? "READY" : "LOCK"}
                </text>
                <text x="50" y="65" textAnchor="middle" fontSize="10" fill="#64748B">
                  Alias
                </text>
              </svg>
              <div>
                <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0F172A" }}>
                  {cfg?.active_embed_model || "BAAI/bge-m3"}
                  {effDim ? ` · ${effDim} 维` : ""}
                </div>
                <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 4, lineHeight: 1.5 }}>
                  FLOAT16_VECTOR + 中文 BM25 + RRF 混合检索
                </div>
                <div style={{ fontSize: 11.5, color: "#059669", fontWeight: 600, marginTop: 2 }}>
                  变更维度时强制重构 · 第一档硬规则零中断
                </div>
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {MILVUS_COLLECTIONS.map((col) => (
                <div
                  key={col.name}
                  style={{
                    padding: "8px 12px",
                    background: "#F8FAFC",
                    border: "1px solid #EEF2F6",
                    borderRadius: 9,
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    fontSize: 12.5
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <i style={{ width: 7, height: 7, borderRadius: "50%", background: isReady ? "#10B981" : "#D97706", display: "inline-block" }} />
                    <strong style={{ fontFamily: "ui-monospace, monospace", color: "#0F172A", fontSize: 12 }}>{col.name}</strong>
                    <span style={{ color: "#64748B", fontSize: 11.5 }}>{col.label}</span>
                  </span>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: isReady ? "#047857" : "#B45309" }}>
                    {isReady ? "就绪" : "待建"}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 9 }}>
              <button type="button" className="va-btn va-btn-accent" disabled={busy === "rebuild"} onClick={() => void triggerRebuild()}>
                <RefreshCw size={13} /> {busy === "rebuild" ? "重建中..." : "触发蓝绿全量重建"}
              </button>
              <button type="button" className="va-btn" disabled={busy === "rollback"} onClick={() => void triggerRollback()}>
                <RotateCcw size={13} /> 回滚上一版本 Alias
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (subTab === "pii") {
    return (
      <PiiGovernanceView
        onGovChange={() => {
          void refreshGov();
          void refreshAll();
          void loadOverview();
        }}
      />
    );
  }

  return (
    <div className={subTab === "routes" ? "va-page-fill va-page-fill-locked" : "va-page-fill"}>
      <AiConfigCenter
        hideChrome
        externalTab={SUBTAB_TO_AI[subTab] || "mode"}
        onGovChange={() => {
          void refreshGov();
          void refreshAll();
          void loadOverview();
        }}
      />
    </div>
  );
};

export default AiSecurityModule;
