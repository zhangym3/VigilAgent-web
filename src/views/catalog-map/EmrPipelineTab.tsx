import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  FileText,
  Layers,
  RefreshCw,
  Save,
  Sparkles,
  Zap
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { formatLocalDateTime } from "../../lib/datetime";
import {
  DatasourceItem,
  EmrPipelineConfig,
  EmrPipelineProbeResp,
  EmrPipelineStatusResp
} from "./hisBridgeTypes";

interface EmrPipelineTabProps {
  datasources: DatasourceItem[];
  onFeedback: (msg: string, isError?: boolean) => void;
  onOpenDatasources: () => void;
}

const DOC_TYPE_LABELS: Record<string, string> = {
  admission_note: "入院记录",
  first_progress: "首次病程",
  progress_note: "日常病程",
  consult_note: "会诊记录",
  transfer_note: "转入记录",
  operation_note: "手术记录",
  nrs_scale: "营养筛查"
};

const MODE_OPTIONS: Array<{
  value: EmrPipelineConfig["mode"];
  title: string;
  tag: string;
  desc: string;
}> = [
  {
    value: "legacy_compat",
    title: "直连医院病历库",
    tag: "只读直连",
    desc: "直接从医院病历目录库和病历文件库读取正文并缓存到本地，尚未开通实时推送接口时即可正常审核。"
  },
  {
    value: "hybrid",
    title: "混合双通道自动补全",
    tag: "推荐",
    desc: "优先使用医院实时推送到本地的病历；缺失时自动从直连病历库补抓，保障全量不漏审。"
  },
  {
    value: "modern_esb",
    title: "仅接收医院实时推送",
    tag: "最终目标",
    desc: "只使用医院推送的病历和标准病历表，不再直接连接医院病历文件库。"
  }
];

const DEFAULT_CFG: EmrPipelineConfig = {
  mode: "hybrid",
  legacy_index_ds_code: "",
  legacy_mongo_ds_code: "",
  legacy_index_table: "emr_apply_file",
  legacy_mongo_database: "iho_emr",
  legacy_mongo_collection: "emr_app_element",
  legacy_join_field: "applyFileId",
  legacy_element_field: "elementName",
  legacy_content_field: "content",
  esb_contract_code: "emr_index",
  cache_ttl_sec: 1800,
  pre_order_cache_timeout_ms: 8,
  progress_note_limit: 100,
  enable_semantic_fallback: false
};

function matchBadge(result?: string): { cls: string; text: string } {
  if (result === "TRUE") return { cls: "pill-green", text: "命中指征 (TRUE)" };
  if (result === "FALSE") return { cls: "pill-red", text: "未命中 / 被否定窗拦截 (FALSE)" };
  return { cls: "pill-amber", text: "缺少依据 (UNKNOWN)" };
}

export const EmrPipelineTab: React.FC<EmrPipelineTabProps> = ({
  datasources,
  onFeedback,
  onOpenDatasources
}) => {
  const [cfg, setCfg] = useState<EmrPipelineConfig>(DEFAULT_CFG);
  const [status, setStatus] = useState<EmrPipelineStatusResp["status"] | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Live probe state
  const [visitNo, setVisitNo] = useState("");
  const [probeMode, setProbeMode] = useState<string>("");
  const [fieldCode, setFieldCode] = useState("ProNoteA02");
  const [testPattern, setTestPattern] = useState("提升耐力|活动受限");
  const [probing, setProbing] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [probeRes, setProbeRes] = useState<EmrPipelineProbeResp | null>(null);

  // Diagnosis probe state
  const [diagVisitNo, setDiagVisitNo] = useState("");
  const [diagVisitType, setDiagVisitType] = useState("20");
  const [diagScope, setDiagScope] = useState<"all" | "primary">("all");
  const [diagPattern, setDiagPattern] = useState("B18.2|丙型肝炎");
  const [diagExclude, setDiagExclude] = useState("急性");
  const [diagProbing, setDiagProbing] = useState(false);
  const [diagRes, setDiagRes] = useState<{
    source_used: string;
    primary_diag_code: string | null;
    primary_diag_name: string | null;
    diag_entries: Array<{ diag_code: string; diag_name: string; is_main: boolean; diag_time: string | null }>;
    matched_summary: { result: string; detail: string; pattern: string; exclude_pattern: string; diag_scope: string } | null;
    warnings: string[];
  } | null>(null);

  const loadConfig = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<EmrPipelineStatusResp>("/api/v1/his-bridge/emr-pipeline/config");
      if (res?.config) setCfg(res.config);
      if (res?.status) setStatus(res.status);
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "加载电子病历获取设置失败", true);
    } finally {
      setLoading(false);
    }
  }, [onFeedback]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<EmrPipelineStatusResp>("/api/v1/his-bridge/emr-pipeline/config", {
        method: "PUT",
        body: JSON.stringify(cfg)
      });
      if (res?.config) setCfg(res.config);
      if (res?.status) setStatus(res.status);
      onFeedback("电子病历获取方式已保存并生效");
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "保存电子病历获取设置失败", true);
    } finally {
      setSaving(false);
    }
  };

  const handleProbe = async (persist = false) => {
    if (!visitNo.trim()) {
      onFeedback("请输入要试抓验证的就诊号 / 住院号", true);
      return;
    }
    setProbing(true);
    try {
      const res = await apiFetch<EmrPipelineProbeResp>("/api/v1/his-bridge/emr-pipeline/probe", {
        method: "POST",
        body: JSON.stringify({
          visit_no: visitNo.trim(),
          mode_override: probeMode || null,
          field_code: fieldCode,
          test_pattern: testPattern,
          persist
        })
      });
      setProbeRes(res);
      onFeedback(
        res.documents.length > 0
          ? `试抓完成（${res.channel_used}）：获取 ${res.documents.length} 篇文书`
          : `试抓完成（${res.channel_used}）：未获取到正文，请查看下方告警提示`,
        res.documents.length === 0
      );
      if (persist) await loadConfig();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "病历试抓验证失败", true);
    } finally {
      setProbing(false);
    }
  };

  const handleSync = async () => {
    if (!visitNo.trim()) {
      onFeedback("请输入要同步落库的就诊号 / 住院号", true);
      return;
    }
    setSyncing(true);
    try {
      const res = await apiFetch<{
        documents_synced: number;
        facts_extracted: number;
        channel_used: string;
        warnings?: string[];
      }>("/api/v1/his-bridge/emr-pipeline/sync", {
        method: "POST",
        body: JSON.stringify({
          visit_no: visitNo.trim(),
          force_refresh: true,
          mode_override: probeMode || null
        })
      });
      onFeedback(
        `同步完成（${res.channel_used}）：新增文书 ${res.documents_synced} 篇，抽取事实 ${res.facts_extracted} 条`,
        res.documents_synced === 0 && (res.warnings?.length || 0) > 0
      );
      await loadConfig();
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "病历同步落库失败", true);
    } finally {
      setSyncing(false);
    }
  };

  const handleDiagProbe = async () => {
    if (!diagVisitNo.trim()) {
      onFeedback("请输入要试查诊断的就诊号 / 住院号", true);
      return;
    }
    setDiagProbing(true);
    try {
      const res = await apiFetch<NonNullable<typeof diagRes>>("/api/v1/his-bridge/diagnosis/probe", {
        method: "POST",
        body: JSON.stringify({
          visit_no: diagVisitNo.trim(),
          visit_type: diagVisitType,
          diag_scope: diagScope,
          pattern: diagPattern,
          exclude_pattern: diagExclude
        })
      });
      setDiagRes(res);
      onFeedback(
        res.diag_entries.length > 0
          ? `诊断试查完成（${res.source_used}）：获取 ${res.diag_entries.length} 条诊断`
          : "未查到结构化诊断记录",
        res.diag_entries.length === 0
      );
    } catch (e) {
      onFeedback(e instanceof Error ? e.message : "诊断试查失败", true);
    } finally {
      setDiagProbing(false);
    }
  };

  const pgSources = datasources.filter((d) => ["postgresql", "postgres", "pg", "oracle", "sqlserver", "mysql"].includes(d.db_type.toLowerCase()));
  const mongoSources = datasources.filter((d) => ["mongodb", "mongo"].includes(d.db_type.toLowerCase()));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Status Summary & Mode Switcher */}
      <div className="card" style={{ padding: "14px 16px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>电子病历获取方式设置</strong>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
              支持「直连医院病历库」与「接收医院实时推送」两种方式并存，统一保存到本地用于审核（不会进入 AI 知识向量库）。
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn btn-sm" onClick={() => void loadConfig()} disabled={loading}>
              <RefreshCw size={13} /> 刷新状态
            </button>
            <button className="btn btn-primary btn-sm" onClick={() => void handleSave()} disabled={saving}>
              <Save size={13} /> {saving ? "保存中..." : "保存策略"}
            </button>
          </div>
        </div>

        {/* Readiness Pills */}
        {status && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
            <span className="pill pill-blue">本地病历 {status.local_emr_docs} 篇</span>
            <span className="pill pill-blue">临床事实 {status.local_emr_facts} 条</span>
            <span className={`pill ${status.pymongo_installed ? "pill-green" : "pill-amber"}`}>
              pymongo 驱动：{status.pymongo_installed ? "已就绪" : "未安装（仅影响直连 Mongo）"}
            </span>
            <span className={`pill ${status.legacy_index_ds_ready ? "pill-green" : "pill-red"}`}>
              PG 目录库：{status.legacy_index_ds_ready ? "已就绪" : "未配置/停用"}
            </span>
            <span
              className={`pill ${status.legacy_mongo_ds_ready ? "pill-green" : "pill-amber"}`}
              style={{ cursor: "pointer" }}
              onClick={onOpenDatasources}
              title="点击前往数据源连接池配置 MongoDB 病程文件库"
            >
              Mongo 文档库：
              {status.legacy_mongo_ds_ready
                ? "已就绪"
                : status.legacy_mongo_ds_db_type
                ? `当前类型 ${status.legacy_mongo_ds_db_type}（需改 mongodb）`
                : "未配置"}
            </span>
            <span className={`pill ${status.esb_contract_ready ? "pill-green" : "pill-amber"}`}>
              医院推送接口：{status.esb_contract_ready ? "已配置" : "待配置"}
            </span>
          </div>
        )}

        {/* 3 Mode Cards */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
          {MODE_OPTIONS.map((opt) => {
            const active = cfg.mode === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setCfg((prev) => ({ ...prev, mode: opt.value }))}
                style={{
                  textAlign: "left",
                  padding: "12px 14px",
                  borderRadius: 10,
                  border: active ? "2px solid var(--primary)" : "1px solid var(--border-soft)",
                  background: active ? "#eff6ff" : "#fff",
                  cursor: "pointer",
                  transition: "all 0.15s ease"
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <strong style={{ fontSize: 13.5, color: active ? "#1d4ed8" : "var(--text-main)" }}>{opt.title}</strong>
                  <span className={`pill ${active ? "pill-blue" : "pill-gray"}`} style={{ fontSize: 10.5 }}>
                    {opt.tag}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--text-sub)", lineHeight: 1.5 }}>{opt.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Dual Track Config Columns */}
      <div className="grid-2" style={{ gap: 14 }}>
        {/* Track A: Legacy Two-Hop */}
        <div className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
              <Database size={15} color="#16a34a" />
              <strong style={{ fontSize: 14 }}>方式 A · 直连医院病历库抓取（只读）</strong>
            </div>
            <button className="btn btn-sm" onClick={onOpenDatasources}>
              管理数据源
            </button>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            先从病历目录库查文书编号，再从病历文件库批量读取正文（仅只读查询，不修改医院数据）。
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>第一步 · 病历目录库 (SQL)</div>
              <select
                className="select"
                value={cfg.legacy_index_ds_code}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_index_ds_code: e.target.value }))}
              >
                <option value="">请选择 SQL 数据源</option>
                {pgSources.map((d) => (
                  <option key={d.ds_code} value={d.ds_code}>
                    {d.ds_name} ({d.db_type})
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>第二步 · 病历文件库 (MongoDB)</div>
              <select
                className="select"
                value={cfg.legacy_mongo_ds_code}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_mongo_ds_code: e.target.value }))}
              >
                <option value="">请选择 MongoDB 数据源</option>
                {datasources.map((d) => (
                  <option key={d.ds_code} value={d.ds_code}>
                    {d.ds_name} ({d.db_type})
                  </option>
                ))}
              </select>
              {mongoSources.length === 0 && (
                <div style={{ fontSize: 11, color: "#d97706", marginTop: 2 }}>
                  提示：当前暂无 db_type=mongodb 的数据源，请在数据源连接池中修改「病程文件库」类型
                </div>
              )}
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>索引表名</div>
              <input
                className="input"
                value={cfg.legacy_index_table}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_index_table: e.target.value }))}
                placeholder="emr_apply_file"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>Mongo 库名</div>
              <input
                className="input"
                value={cfg.legacy_mongo_database}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_mongo_database: e.target.value }))}
                placeholder="iho_emr"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>Mongo 集合名</div>
              <input
                className="input"
                value={cfg.legacy_mongo_collection}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_mongo_collection: e.target.value }))}
                placeholder="emr_app_element"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>关联字段 (Join)</div>
              <input
                className="input"
                value={cfg.legacy_join_field}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_join_field: e.target.value }))}
                placeholder="applyFileId"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>元素名称字段</div>
              <input
                className="input"
                value={cfg.legacy_element_field}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_element_field: e.target.value }))}
                placeholder="elementName"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>正文内容字段</div>
              <input
                className="input"
                value={cfg.legacy_content_field}
                onChange={(e) => setCfg((p) => ({ ...p, legacy_content_field: e.target.value }))}
                placeholder="content"
              />
            </label>
          </div>
        </div>

        {/* Track B: Modern Native ESB & Runtime */}
        <div className="card" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
            <Zap size={15} color="#2563eb" />
            <strong style={{ fontSize: 14 }}>方式 B · 医院实时推送与读取限速保护</strong>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
            接收医院平台实时推送的病历；入院记录、首程、会诊、手术、转入等关键文书始终完整保留。
          </div>

          <div style={{ background: "var(--bg-subtle)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: "9px 11px", fontSize: 12 }}>
            <div style={{ color: "var(--text-muted)", marginBottom: 3 }}>医院平台病历推送接收地址</div>
            <code style={{ fontSize: 11.5, wordBreak: "break-all" }}>
              POST /api/v1/his-bridge/esb/ingest/{cfg.esb_contract_code || "emr_index"}
            </code>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>医院推送接口编号</div>
              <input
                className="input"
                value={cfg.esb_contract_code}
                onChange={(e) => setCfg((p) => ({ ...p, esb_contract_code: e.target.value }))}
                placeholder="emr_index"
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>本地病历缓存保留时长（秒）</div>
              <input
                className="input"
                type="number"
                min={30}
                max={86400}
                value={cfg.cache_ttl_sec}
                onChange={(e) => setCfg((p) => ({ ...p, cache_ttl_sec: Number(e.target.value) || 1800 }))}
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>医生开单读病历最长等待（毫秒）</div>
              <input
                className="input"
                type="number"
                min={1}
                max={100}
                value={cfg.pre_order_cache_timeout_ms}
                onChange={(e) =>
                  setCfg((p) => ({ ...p, pre_order_cache_timeout_ms: Number(e.target.value) || 8 }))
                }
              />
            </label>
            <label style={{ fontSize: 12 }}>
              <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>单次最多读取日常病程（篇）</div>
              <input
                className="input"
                type="number"
                min={10}
                max={500}
                value={cfg.progress_note_limit}
                onChange={(e) => setCfg((p) => ({ ...p, progress_note_limit: Number(e.target.value) || 100 }))}
              />
            </label>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, marginTop: 2, cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={cfg.enable_semantic_fallback}
              onChange={(e) => setCfg((p) => ({ ...p, enable_semantic_fallback: e.target.checked }))}
            />
            <Sparkles size={13} color="#7c3aed" />
            <span>允许正则未命中时触发异步 LLM 语义兜底（需开启 Tier 3 在线 AI，强制引文校验）</span>
          </label>

          {status && Object.keys(status.doc_type_distribution || {}).length > 0 && (
            <div style={{ marginTop: 4 }}>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>本地已同步病历分类统计：</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {Object.entries(status.doc_type_distribution).map(([k, v]) => (
                  <span key={k} className="pill pill-gray" style={{ fontSize: 11 }}>
                    {DOC_TYPE_LABELS[k] || k}：{v}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live Two-Hop / Dual-Track Probe Panel */}
      <div className="card" style={{ padding: "14px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
          <Layers size={15} color="#7c3aed" />
          <strong style={{ fontSize: 14 }}>电子病历抓取与关键词试测（自动排除“无/否认”等否定句）</strong>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.1fr 0.9fr 0.9fr 1.4fr auto", gap: 8, alignItems: "end" }}>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>就诊号 / 住院号 *</div>
            <input
              className="input"
              value={visitNo}
              onChange={(e) => setVisitNo(e.target.value)}
              placeholder="例如 ZY20260001"
            />
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>测试来源</div>
            <select className="select" value={probeMode} onChange={(e) => setProbeMode(e.target.value)}>
              <option value="">跟随当前设置 ({MODE_OPTIONS.find((m) => m.value === cfg.mode)?.title || cfg.mode})</option>
              <option value="legacy_compat">强制直连医院病历库</option>
              <option value="hybrid">混合双通道自动补全</option>
              <option value="modern_esb">仅读医院推送病历</option>
            </select>
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>检查文书范围</div>
            <select className="select" value={fieldCode} onChange={(e) => setFieldCode(e.target.value)}>
              <option value="ProNoteA02">ProNoteA02（全部记录）</option>
              <option value="ProNodeA03">ProNodeA03（仅会诊记录）</option>
              <option value="ProNoteA05">ProNoteA05（首程+日常）</option>
              <option value="ProNoteA07">ProNoteA07（仅日常病程）</option>
              <option value="ProNoteA09">ProNoteA09（入院/转入）</option>
              <option value="ProNoteA10">ProNoteA10（仅转入记录）</option>
            </select>
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>测试关键词（竖线 | 分隔）</div>
            <input
              className="input"
              value={testPattern}
              onChange={(e) => setTestPattern(e.target.value)}
              placeholder="提升耐力|活动受限"
            />
          </label>
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-primary btn-sm" onClick={() => void handleProbe(false)} disabled={probing}>
              <Activity size={13} /> {probing ? "试抓中..." : "试抓验证"}
            </button>
            <button className="btn btn-sm" onClick={() => void handleSync()} disabled={syncing}>
              <CheckCircle2 size={13} /> {syncing ? "同步中..." : "同步落库"}
            </button>
          </div>
        </div>

        {probeRes && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
              <span className="pill pill-blue">命中通道：{probeRes.channel_used}</span>
              <span className="pill pill-gray">查到目录数：{probeRes.hop1_count}</span>
              <span className="pill pill-gray">查到正文段落：{probeRes.hop2_elements}</span>
              {Object.entries(probeRes.doc_type_counts || {}).map(([dt, cnt]) => (
                <span key={dt} className="pill pill-purple">
                  {DOC_TYPE_LABELS[dt] || dt}：{cnt}
                </span>
              ))}
              {probeRes.matched_summary && (
                <span className={`pill ${matchBadge(probeRes.matched_summary.result).cls}`}>
                  {matchBadge(probeRes.matched_summary.result).text}
                </span>
              )}
            </div>

            {probeRes.matched_summary && (
              <div style={{ fontSize: 12, color: "var(--text-sub)", background: "var(--bg-subtle)", padding: "7px 10px", borderRadius: 6 }}>
                试匹配详情（<code>{probeRes.matched_summary.field_code}</code> / <code>{probeRes.matched_summary.pattern}</code>）：
                {probeRes.matched_summary.detail}
              </div>
            )}

            {probeRes.warnings.length > 0 && (
              <div
                style={{
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  color: "#92400e",
                  borderRadius: 8,
                  padding: "8px 12px",
                  fontSize: 12,
                  display: "flex",
                  gap: 7,
                  alignItems: "flex-start"
                }}
              >
                <AlertTriangle size={14} style={{ marginTop: 2, flexShrink: 0 }} />
                <div>{probeRes.warnings.join("；")}</div>
              </div>
            )}

            {probeRes.documents.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 320, overflowY: "auto" }}>
                {probeRes.documents.map((doc, i) => (
                  <div
                    key={`${doc.doc_type}-${i}`}
                    style={{
                      border: "1px solid var(--border-soft)",
                      borderRadius: 8,
                      padding: "9px 12px",
                      background: "#fff"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, gap: 8 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <FileText size={13} color="#2563eb" />
                        <strong style={{ fontSize: 12.5 }}>{doc.doc_title}</strong>
                        <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                          {DOC_TYPE_LABELS[doc.doc_type] || doc.doc_type}
                        </span>
                      </div>
                      <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {doc.char_len} 字{doc.write_time ? ` · ${formatLocalDateTime(doc.write_time)}` : ""}
                      </span>
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-sub)", lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                      {doc.preview}
                      {doc.char_len > doc.preview.length ? "…" : ""}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Structured Diagnosis Probe Panel */}
      <div className="card" style={{ padding: "14px 16px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
          <CheckCircle2 size={15} color="#0891b2" />
          <strong style={{ fontSize: 14 }}>患者诊断读取与排除词试测</strong>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 0.7fr 0.7fr 1.1fr 0.9fr auto", gap: 8, alignItems: "end" }}>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>就诊号 / 住院号 *</div>
            <input
              className="input"
              value={diagVisitNo}
              onChange={(e) => setDiagVisitNo(e.target.value)}
              placeholder="例如 ZY20260001"
            />
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>类型</div>
            <select className="select" value={diagVisitType} onChange={(e) => setDiagVisitType(e.target.value)}>
              <option value="20">住院</option>
              <option value="10">门诊</option>
            </select>
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>范围</div>
            <select className="select" value={diagScope} onChange={(e) => setDiagScope(e.target.value === "primary" ? "primary" : "all")}>
              <option value="all">全部诊断</option>
              <option value="primary">仅主诊断</option>
            </select>
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>白名单 (ICD / 中文)</div>
            <input className="input" value={diagPattern} onChange={(e) => setDiagPattern(e.target.value)} />
          </label>
          <label style={{ fontSize: 12 }}>
            <div style={{ color: "var(--text-sub)", marginBottom: 3 }}>单条排除词</div>
            <input className="input" value={diagExclude} onChange={(e) => setDiagExclude(e.target.value)} placeholder="如 急性|疫苗" />
          </label>
          <button className="btn btn-primary btn-sm" onClick={() => void handleDiagProbe()} disabled={diagProbing}>
            <Activity size={13} /> {diagProbing ? "试查中..." : "试查诊断"}
          </button>
        </div>

        {diagRes && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
              <span className="pill pill-blue">数据来源：{diagRes.source_used}</span>
              <span className="pill pill-gray">共 {diagRes.diag_entries.length} 条诊断</span>
              {diagRes.matched_summary && (
                <span className={`pill ${matchBadge(diagRes.matched_summary.result).cls}`}>
                  {diagRes.matched_summary.result} · {diagRes.matched_summary.detail}
                </span>
              )}
            </div>
            {diagRes.warnings.length > 0 && (
              <div style={{ fontSize: 12, color: "#92400e", background: "#fffbeb", border: "1px solid #fde68a", padding: "7px 10px", borderRadius: 6 }}>
                {diagRes.warnings.join("；")}
              </div>
            )}
            {diagRes.diag_entries.length > 0 && (
              <div style={{ overflowX: "auto" }}>
                <table className="table" style={{ fontSize: 12 }}>
                  <thead>
                    <tr>
                      <th>主/次</th>
                      <th>ICD 编码</th>
                      <th>诊断中文名</th>
                      <th>诊断时间</th>
                    </tr>
                  </thead>
                  <tbody>
                    {diagRes.diag_entries.map((d, i) => (
                      <tr key={`${d.diag_code}-${i}`}>
                        <td>
                          <span className={`pill ${d.is_main ? "pill-purple" : "pill-gray"}`} style={{ fontSize: 10.5 }}>
                            {d.is_main ? "主诊断" : "次诊断"}
                          </span>
                        </td>
                        <td><code>{d.diag_code || "-"}</code></td>
                        <td>{d.diag_name || "-"}</td>
                        <td>{formatLocalDateTime(d.diag_time, { empty: "-" })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
