import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Bug, Copy, Download, FileText, RefreshCw, Search, Shield, X } from "lucide-react";
import { PaginationBar } from "../../components/PaginationBar";
import { WikiMarkdown } from "../../components/WikiMarkdown";
import { apiFetch } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import {
  ApiCatalogFacets,
  ApiCategoryMeta,
  ApiClientSystemItem,
  ApiClientSystemsResp,
  ApiEndpointDocBundle,
  ApiEndpointItem,
  EXPOSURE_LABEL,
  LOG_LEVEL_LABEL,
  exportAndDownloadApiDocs,
  methodBadgeStyle
} from "./apiCenterTypes";

const PUBLIC_OPS_PATHS = new Set(["/health", "/metrics", "/docs", "/redoc", "/openapi.json"]);
const COMMON_AUTH_CONTEXT_HEADERS = new Set([
  "authorization",
  "x-app-id",
  "x-app-key",
  "x-api-key",
  "x-tenant-org",
  "x-actor-id",
  "x-actor-role",
  "x-actor-name",
  "x-dept-code",
  "x-request-id"
]);

function buildFallbackDoc(ep: ApiEndpointItem): ApiEndpointDocBundle {
  const authMode: "external" | "jwt" | "public" =
    ep.exposure_level === "external"
      ? "external"
      : ep.exposure_level === "ops" && PUBLIC_OPS_PATHS.has(ep.path_template)
      ? "public"
      : "jwt";
  const authSummary =
    authMode === "external"
      ? "对接系统凭证白名单（X-App-Id + X-App-Key / X-API-Key / Authorization: ApiKey）或 Bearer JWT"
      : authMode === "public"
      ? "免鉴权探针"
      : "Bearer JWT（禁止静态 AppKey 访问）";
  const authHeaders =
    authMode === "external"
      ? [
          { name: "X-App-Id", required: "条件必填", description: "对接系统标识（双头鉴权时必填；需先在「对接系统」创建并授权给本接口）" },
          { name: "X-App-Key", required: "条件必填", description: "对接系统密钥（双头鉴权时必填，与 X-App-Id 成对使用）" },
          { name: "X-API-Key", required: "条件必填", description: "单头凭证，格式 `<AppId>:<AppKey>`（兼容裸 `<AppKey>`；与双头 / `Authorization` 任选其一）" },
          { name: "Authorization", required: "条件必填", description: "`ApiKey <AppId>:<AppKey>`（外部系统）或 `Bearer <access_token>`（平台登录态）" },
          { name: "X-Tenant-Org", required: "否", description: "医院/院区租户编码，默认 `DEFAULT`" },
          { name: "X-Request-Id", required: "否", description: "全链路追踪 ID（未传时网关自动生成并回写响应头）" },
          { name: "X-Actor-Id", required: "否", description: "可选调用人标识（未传时网关自动映射为 `app:<AppId>`）" }
        ]
      : authMode === "public"
      ? [
          { name: "X-Request-Id", required: "否", description: "全链路追踪 ID（未传时网关自动生成并回写响应头）" }
        ]
      : [
          { name: "Authorization", required: "是", description: "`Bearer <access_token>`（通过 `/api/v1/auth/login` 获取；令牌声明优先级高于 `X-*` 头；静态 AppKey 禁止访问）" },
          { name: "X-Tenant-Org", required: "否", description: "医院/院区租户编码，默认 `DEFAULT`（Bearer JWT 模式下以令牌租户为准）" },
          { name: "X-Request-Id", required: "否", description: "全链路追踪 ID（未传时网关自动生成并回写响应头）" },
          { name: "X-Actor-Id / X-Actor-Role", required: "否", description: "仅 `AUTH_MODE=hybrid` 开发联调无令牌回退时使用，生产环境以 Bearer JWT 为准" }
        ];

  const params = (ep.schema?.parameters || [])
    .filter((p) => !(p.in === "header" && COMMON_AUTH_CONTEXT_HEADERS.has((p.name || "").toLowerCase())))
    .map((p) => {
      const schemaObj = (p.schema && typeof p.schema === "object" ? p.schema : {}) as Record<string, unknown>;
      return {
        name: p.name,
        in: p.in,
        required: Boolean(p.required),
        type: String(schemaObj.type || "any"),
        description: p.description || ""
      };
    });
  const sampleText =
    ep.sample_request !== undefined && ep.sample_request !== null
      ? typeof ep.sample_request === "string"
        ? ep.sample_request
        : JSON.stringify(ep.sample_request, null, 2)
      : "";
  const lines = [
    `# ${ep.display_name}`,
    "",
    `> \`${ep.method} ${ep.path_template}\``,
    "",
    "| 属性 | 值 |",
    "| :--- | :--- |",
    `| **接口标识** | \`${ep.endpoint_key}\` |`,
    `| **所属分类** | ${ep.category_label} (\`${ep.category_code}\`) |`,
    `| **暴露层级** | \`${ep.exposure_level}\` |`,
    `| **鉴权方式** | ${authSummary} |`,
    `| **协议格式** | \`${ep.protocol}\` |`,
    `| **SLA 阈值** | ${ep.sla_ms} ms |`,
    `| **日志级别** | \`${ep.log_level}\` |`,
    ""
  ];
  if (ep.schema?.description) {
    lines.push(ep.schema.description, "");
  }
  lines.push("## 鉴权与请求头", "");
  if (authMode === "external") {
    lines.push(
      "本接口采用**默认拒绝白名单策略**：调用方须先在「统一接口中心 → 对接系统」登记并获取 `AppId` / `AppKey`，且必须加入本接口的「授权系统」白名单，否则网关直接返回 `401` / `403`。也支持平台已登录用户使用 `Authorization: Bearer <access_token>`。",
      "",
      "- 静态凭证支持 3 种传参方式（任选其一）：双头 `X-App-Id` + `X-App-Key`（推荐）、组合单头 `X-API-Key: <AppId>:<AppKey>`（兼容裸 `<AppKey>`）、`Authorization: ApiKey <AppId>:<AppKey>`（兼容 `Authorization: ApiKey <AppKey>`）。",
      "- 原 `X-HIS-App-Id` / `X-HIS-App-Key` 请求头已废弃，不再受理。",
      "- 网关鉴权错误码：`401 API_SYSTEM_UNAUTHORIZED`、`401 INVALID_HIS_APP_KEY`、`403 API_SYSTEM_FORBIDDEN`。",
      ""
    );
  } else if (authMode === "public") {
    lines.push("本接口为公开探针/文档接口，**免鉴权**访问。", "");
  } else {
    lines.push(
      "本接口须携带 `Authorization: Bearer <access_token>` 访问（JWT 声明优先级严格高于未签名 `X-*` 头）。静态 `X-App-Id` / `X-App-Key` / `X-API-Key` **禁止访问**本接口（返回 `403 API_SYSTEM_FORBIDDEN` 或 `401`）。",
      ""
    );
  }
  lines.push("| Header | 必填 | 说明 |", "| :--- | :---: | :--- |");
  for (const ah of authHeaders) {
    lines.push(`| \`${ah.name}\` | ${ah.required} | ${ah.description} |`);
  }
  lines.push("");
  if (params.length > 0) {
    lines.push("## 路径与查询参数", "", "| 参数名 | 位置 | 类型 | 必填 | 说明 |", "| :--- | :---: | :---: | :---: | :--- |");
    for (const p of params) {
      lines.push(`| \`${p.name}\` | \`${p.in}\` | \`${p.type}\` | ${p.required ? "是" : "否"} | ${p.description || "—"} |`);
    }
    lines.push("");
  }
  if (sampleText) {
    const lang = sampleText.trim().startsWith("<") ? "xml" : "json";
    lines.push("## 请求示例", "", `\`\`\`${lang}`, sampleText, "```", "");
  }
  const responses = Object.entries(ep.schema?.responses || {}).map(([status, r]) => ({
    status,
    description: r?.description || ""
  }));
  if (responses.length > 0) {
    lines.push("## 响应状态说明", "", "| HTTP 状态 | 说明 |", "| :---: | :--- |");
    for (const r of responses) {
      lines.push(`| \`${r.status}\` | ${r.description || "—"} |`);
    }
    lines.push("");
  }
  const curlLines =
    authMode === "external"
      ? [
          `curl -X ${ep.method} "http://<host>:8090${ep.path_template}" \\`,
          `  -H "X-App-Id: <AppId>" \\`,
          `  -H "X-App-Key: <AppKey>" \\`,
          `  -H "X-Tenant-Org: DEFAULT"`
        ]
      : authMode === "public"
      ? [`curl -X ${ep.method} "http://<host>:8090${ep.path_template}"`]
      : [
          `curl -X ${ep.method} "http://<host>:8090${ep.path_template}" \\`,
          `  -H "Authorization: Bearer <access_token>" \\`,
          `  -H "X-Tenant-Org: DEFAULT"`
        ];
  if (sampleText && (ep.method === "POST" || ep.method === "PUT" || ep.method === "PATCH")) {
    const ct = sampleText.trim().startsWith("<") ? "application/xml" : "application/json";
    curlLines[curlLines.length - 1] += " \\";
    curlLines.push(`  -H "Content-Type: ${ct}" \\`);
    curlLines.push(`  -d '${sampleText.replace(/'/g, "'\"'\"'")}'`);
  }
  const curl_example = curlLines.join("\n");
  lines.push("## cURL 调用示例", "", "```bash", curl_example, "```", "");
  return {
    summary: ep.schema?.summary || ep.display_name,
    description: ep.schema?.description || "",
    auth_mode: authMode,
    auth_summary: authSummary,
    auth_headers: authHeaders,
    parameters: params,
    request_content_type: ep.protocol === "xml_json" ? "application/xml" : "application/json",
    request_fields: [],
    sample_request: ep.sample_request,
    responses,
    curl_example,
    doc_markdown: lines.join("\n")
  };
}

export const ApiCatalogTab: React.FC<{
  categories: ApiCategoryMeta[];
  initialCategory: string;
  onJumpToLogs: (endpointKey: string) => void;
  onJumpToDebug: (endpoint: ApiEndpointItem) => void;
  onJumpToSystems?: () => void;
  onChanged: () => void;
}> = ({ categories, initialCategory, onJumpToLogs, onJumpToDebug, onJumpToSystems, onChanged }) => {
  const [exposureFilter, setExposureFilter] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>(initialCategory);
  const [methodFilter, setMethodFilter] = useState<string>("");
  const [keyword, setKeyword] = useState<string>("");
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [items, setItems] = useState<ApiEndpointItem[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<ApiCatalogFacets | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [exportFmt, setExportFmt] = useState<"markdown" | "openapi_json">("markdown");
  const [exportBusy, setExportBusy] = useState("");
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);

  const [detail, setDetail] = useState<ApiEndpointItem | null>(null);
  const [drawerTab, setDrawerTab] = useState<"doc" | "config">("doc");
  const [docViewMode, setDocViewMode] = useState<"rendered" | "structured">("rendered");
  const [docLoading, setDocLoading] = useState(false);
  const [docError, setDocError] = useState("");
  const [docStaleWarn, setDocStaleWarn] = useState(false);
  const [editName, setEditName] = useState("");
  const [editLogLevel, setEditLogLevel] = useState<ApiEndpointItem["log_level"]>("meta_only");
  const [editSla, setEditSla] = useState("500");
  const [editQps, setEditQps] = useState("0");
  const [editEnabled, setEditEnabled] = useState(true);
  const [editAuthAppIds, setEditAuthAppIds] = useState<string[]>([]);
  const [clientSystems, setClientSystems] = useState<ApiClientSystemItem[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setCategoryFilter(initialCategory);
    setPage(1);
  }, [initialCategory]);

  const notify = (text: string, err?: boolean) => {
    setToast({ text, err });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3200);
  };

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (exposureFilter) qs.set("exposure_level", exposureFilter);
      if (categoryFilter) qs.set("category_code", categoryFilter);
      if (methodFilter) qs.set("method", methodFilter);
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      qs.set("page", String(page));
      qs.set("page_size", String(pageSize));
      const [res, sysRes] = await Promise.all([
        apiFetch<{ total: number; items: ApiEndpointItem[]; facets?: ApiCatalogFacets }>(
          `/api/v1/api-center/endpoints?${qs.toString()}`
        ),
        apiFetch<ApiClientSystemsResp>("/api/v1/api-center/systems").catch(() => null)
      ]);
      setItems(Array.isArray(res.items) ? res.items : []);
      setTotal(Number(res.total || 0));
      setFacets(res.facets || null);
      if (sysRes && Array.isArray(sysRes.items)) {
        setClientSystems(sysRes.items);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载接口目录失败", true);
    } finally {
      setLoading(false);
    }
  }, [exposureFilter, categoryFilter, methodFilter, keyword, page]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);
  const allPageSelected = items.length > 0 && items.every((ep) => selectedSet.has(ep.endpoint_key));

  const toggleSelectOne = (epKey: string, e: React.MouseEvent | React.ChangeEvent) => {
    e.stopPropagation();
    setSelectedKeys((prev) =>
      prev.includes(epKey) ? prev.filter((k) => k !== epKey) : [...prev, epKey]
    );
  };

  const toggleSelectPage = () => {
    if (allPageSelected) {
      const pageSet = new Set(items.map((x) => x.endpoint_key));
      setSelectedKeys((prev) => prev.filter((k) => !pageSet.has(k)));
    } else {
      setSelectedKeys((prev) => Array.from(new Set([...prev, ...items.map((x) => x.endpoint_key)])));
    }
  };

  const handleSingleExport = async (
    epKey: string,
    fmt: "markdown" | "openapi_json" = exportFmt,
    e?: React.MouseEvent
  ) => {
    if (e) e.stopPropagation();
    setExportBusy(`single:${epKey}`);
    try {
      const res = await exportAndDownloadApiDocs(
        { export_scope: "selected", endpoint_keys: [epKey], format: fmt, include_details: true },
        true
      );
      notify(`已导出单个接口文档：${res.filename}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "导出失败", true);
    } finally {
      setExportBusy("");
    }
  };

  const handleBatchExport = async () => {
    if (selectedKeys.length === 0) {
      notify("请先在表格左侧勾选需要导出的接口", true);
      return;
    }
    setExportBusy("batch");
    try {
      const res = await exportAndDownloadApiDocs(
        { export_scope: "selected", endpoint_keys: selectedKeys, format: exportFmt, include_details: true },
        true
      );
      notify(`已批量导出 ${res.endpoint_count} 个接口文档：${res.filename}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "批量导出失败", true);
    } finally {
      setExportBusy("");
    }
  };

  const handleAllExport = async () => {
    setExportBusy("all");
    try {
      const res = await exportAndDownloadApiDocs(
        { export_scope: "all", format: exportFmt, include_details: true },
        true
      );
      notify(`已全部导出 ${res.endpoint_count} 个接口文档：${res.filename}`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "全部导出失败", true);
    } finally {
      setExportBusy("");
    }
  };

  const openDetail = async (ep: ApiEndpointItem, initialTab: "doc" | "config" = "doc") => {
    setDetail(ep);
    setDrawerTab(initialTab);
    setDocLoading(true);
    setDocError("");
    setDocStaleWarn(false);
    setEditName(ep.display_name);
    setEditLogLevel(ep.log_level);
    setEditSla(String(ep.sla_ms));
    setEditQps(String(ep.rate_limit_qps));
    setEditEnabled(ep.is_enabled);
    setEditAuthAppIds(Array.isArray(ep.authorized_app_ids) ? [...ep.authorized_app_ids] : []);
    try {
      const full = await apiFetch<ApiEndpointItem>(
        `/api/v1/api-center/endpoints/detail?endpoint_key=${encodeURIComponent(ep.endpoint_key)}`
      );
      setDetail(full);
      setEditAuthAppIds(Array.isArray(full.authorized_app_ids) ? [...full.authorized_app_ids] : []);
      if (!full.doc) {
        setDocStaleWarn(true);
      }
    } catch (e) {
      setDocError(e instanceof Error ? e.message : "加载接口详情文档失败");
    } finally {
      setDocLoading(false);
    }
  };

  const activeDoc: ApiEndpointDocBundle | null = useMemo(() => {
    if (!detail) return null;
    return detail.doc || buildFallbackDoc(detail);
  }, [detail]);

  const copyText = async (txt: string, label: string) => {
    const ok = await copyToClipboard(txt);
    if (ok) {
      notify(`已复制${label}`);
    } else {
      notify("复制失败，请手动选中复制", true);
    }
  };

  const saveConfig = async () => {
    if (!detail) return;
    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        endpoint_key: detail.endpoint_key,
        display_name: editName.trim() || detail.display_name,
        is_enabled: editEnabled,
        log_level: editLogLevel,
        sla_ms: Math.max(10, Number(editSla) || 500),
        rate_limit_qps: Math.max(0, Number(editQps) || 0)
      };
      if (detail.exposure_level === "external") {
        body.authorized_app_ids = editAuthAppIds;
      }
      const updated = await apiFetch<ApiEndpointItem>("/api/v1/api-center/endpoints/config", {
        method: "PUT",
        body: JSON.stringify(body)
      });
      setDetail((prev) => (prev ? { ...prev, ...updated } : updated));
      notify(`已保存「${updated.display_name}」治理配置并热生效`);
      void loadList();
      onChanged();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存配置失败", true);
    } finally {
      setSaving(false);
    }
  };

  const quickToggle = async (ep: ApiEndpointItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (ep.is_protected && ep.is_enabled) {
      notify("控制面与健康探针接口受保护，禁止停用", true);
      return;
    }
    try {
      await apiFetch("/api/v1/api-center/endpoints/config", {
        method: "PUT",
        body: JSON.stringify({ endpoint_key: ep.endpoint_key, is_enabled: !ep.is_enabled })
      });
      notify(`${!ep.is_enabled ? "已启用" : "已停用维护"}：${ep.endpoint_key}`);
      void loadList();
      onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : "切换状态失败", true);
    }
  };

  const syncRoutes = async () => {
    setSyncing(true);
    try {
      const res = await apiFetch<{ synced_endpoints: number; external_count: number }>(
        "/api/v1/api-center/endpoints/sync",
        { method: "POST" }
      );
      notify(`自省同步完成：共 ${res.synced_endpoints} 个端点（对外 ${res.external_count}）`);
      void loadList();
      onChanged();
    } catch (e) {
      notify(e instanceof Error ? e.message : "同步失败", true);
    } finally {
      setSyncing(false);
    }
  };

  const getExposureCount = (code: string): number | undefined => {
    const val = facets?.exposure_counts?.[code || "all"];
    return typeof val === "number" ? val : undefined;
  };

  const getCategoryCount = (cat: ApiCategoryMeta): number | undefined => {
    if (facets?.category_counts) {
      return facets.category_counts[cat.code] ?? 0;
    }
    if (exposureFilter === "external") return cat.external_count;
    if (exposureFilter === "business") return cat.business_count;
    if (exposureFilter === "ops") return cat.ops_count;
    return cat.endpoint_count;
  };

  const allCategoryCount = typeof facets?.category_counts?.all === "number" ? facets.category_counts.all : undefined;
  const hasActiveFilter = Boolean(exposureFilter || categoryFilter || methodFilter || keyword.trim());

  return (
    <div style={{ display: "grid", gridTemplateColumns: "230px minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
      {/* Left Sidebar Tree */}
      <div className="va-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 6, paddingLeft: 6 }}>暴露层级</div>
          {[
            { code: "", label: "全部层级" },
            { code: "external", label: "L1 外部集成接口" },
            { code: "business", label: "L2 业务与管理 API" },
            { code: "ops", label: "L3 运维与探针" }
          ].map((lvl) => {
            const active = exposureFilter === lvl.code;
            const lvlCount = getExposureCount(lvl.code);
            return (
              <button
                key={lvl.code || "all"}
                type="button"
                onClick={() => { setExposureFilter(lvl.code); setPage(1); }}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  textAlign: "left",
                  padding: "6px 9px",
                  borderRadius: 7,
                  border: 0,
                  background: active ? "#F0FDFA" : "transparent",
                  color: active ? "#0F766E" : "#334155",
                  fontWeight: active ? 700 : 500,
                  fontSize: 12.5,
                  cursor: "pointer",
                  opacity: lvlCount === 0 && !active ? 0.55 : 1
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lvl.label}</span>
                {typeof lvlCount === "number" && (
                  <span style={{ fontSize: 11, color: active ? "#0F766E" : lvlCount === 0 ? "#CBD5E1" : "#94A3B8" }}>{lvlCount}</span>
                )}
              </button>
            );
          })}
        </div>
        <div style={{ height: 1, background: "#EEF2F6" }} />
        <div>
          <div style={{ fontSize: 11, fontWeight: 700, color: "#64748B", marginBottom: 6, paddingLeft: 6 }}>12 大业务域</div>
          <button
            type="button"
            onClick={() => { setCategoryFilter(""); setPage(1); }}
            style={{
              width: "100%",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              textAlign: "left",
              padding: "6px 9px",
              borderRadius: 7,
              border: 0,
              background: !categoryFilter ? "#F0FDFA" : "transparent",
              color: !categoryFilter ? "#0F766E" : "#334155",
              fontWeight: !categoryFilter ? 700 : 500,
              fontSize: 12.5,
              cursor: "pointer",
              opacity: allCategoryCount === 0 && Boolean(categoryFilter) ? 0.55 : 1
            }}
          >
            <span>全部分类</span>
            {typeof allCategoryCount === "number" && (
              <span style={{ fontSize: 11, color: !categoryFilter ? "#0F766E" : allCategoryCount === 0 ? "#CBD5E1" : "#94A3B8" }}>{allCategoryCount}</span>
            )}
          </button>
          {categories.map((cat) => {
            const active = categoryFilter === cat.code;
            const catCount = getCategoryCount(cat);
            return (
              <button
                key={cat.code}
                type="button"
                onClick={() => { setCategoryFilter(cat.code); setPage(1); }}
                style={{
                  width: "100%",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  padding: "6px 9px",
                  borderRadius: 7,
                  border: 0,
                  background: active ? "#F0FDFA" : "transparent",
                  color: active ? "#0F766E" : "#334155",
                  fontWeight: active ? 700 : 500,
                  fontSize: 12,
                  cursor: "pointer",
                  opacity: catCount === 0 && !active ? 0.55 : 1
                }}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{cat.label}</span>
                {typeof catCount === "number" && (
                  <span style={{ fontSize: 11, color: active ? "#0F766E" : catCount === 0 ? "#CBD5E1" : "#94A3B8" }}>{catCount}</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Catalog Table */}
      <div className="va-card" style={{ padding: 0, overflow: "hidden", display: "flex", flexDirection: "column" }}>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <div style={{ position: "relative" }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "#94A3B8" }} />
              <input
                className="input"
                value={keyword}
                onChange={(e) => { setKeyword(e.target.value); setPage(1); }}
                placeholder="搜路径 / 中文名 / 标签..."
                style={{ paddingLeft: 28, height: 32, width: 210, fontSize: 12.5 }}
              />
            </div>
            <select
              className="input"
              value={methodFilter}
              onChange={(e) => { setMethodFilter(e.target.value); setPage(1); }}
              style={{ height: 32, width: 102, fontSize: 12.5 }}
            >
              <option value="">全部方法</option>
              <option value="GET">GET</option>
              <option value="POST">POST</option>
              <option value="PUT">PUT</option>
              <option value="DELETE">DELETE</option>
            </select>
            <span style={{ fontSize: 12, color: "#64748B" }}>共 {total} 个</span>
            {selectedKeys.length > 0 && (
              <button
                type="button"
                style={{ border: 0, background: "transparent", color: "#0F766E", fontSize: 11.5, cursor: "pointer", padding: 0 }}
                onClick={() => setSelectedKeys([])}
              >
                已选 {selectedKeys.length} · 清空
              </button>
            )}
          </div>

          <div style={{ display: "flex", gap: 7, alignItems: "center", flexWrap: "wrap" }}>
            <select
              className="input"
              value={exportFmt}
              onChange={(e) => setExportFmt(e.target.value as "markdown" | "openapi_json")}
              style={{ height: 30, width: 118, fontSize: 12 }}
              title="导出文档格式"
            >
              <option value="markdown">Markdown</option>
              <option value="openapi_json">OpenAPI JSON</option>
            </select>
            <button
              type="button"
              className={`va-btn va-btn-sm ${selectedKeys.length > 0 ? "va-btn-accent" : ""}`}
              disabled={exportBusy === "batch" || selectedKeys.length === 0}
              onClick={() => void handleBatchExport()}
            >
              <Download size={12} /> {exportBusy === "batch" ? "导出中..." : `批量导出 (${selectedKeys.length})`}
            </button>
            <button
              type="button"
              className="va-btn va-btn-sm"
              disabled={exportBusy === "all"}
              onClick={() => void handleAllExport()}
            >
              <Download size={12} /> {exportBusy === "all" ? "导出中..." : "全部导出"}
            </button>
            <button type="button" className="va-btn va-btn-sm" onClick={() => void syncRoutes()} disabled={syncing}>
              <RefreshCw size={12} /> {syncing ? "同步中..." : "同步"}
            </button>
          </div>
        </div>

        {toast && (
          <div style={{ padding: "8px 14px", fontSize: 12.5, background: toast.err ? "#FEF2F2" : "#ECFDF5", color: toast.err ? "#B91C1C" : "#047857", borderBottom: "1px solid #EEF2F6" }}>
            {toast.text}
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table className="va-table">
            <thead>
              <tr>
                <th style={{ width: 34, textAlign: "center" }}>
                  <input
                    type="checkbox"
                    checked={allPageSelected}
                    onChange={toggleSelectPage}
                    title="全选/取消本页"
                  />
                </th>
                <th style={{ width: 66 }}>方法</th>
                <th>接口路径与名称</th>
                <th>层级 / 分类</th>
                <th>授权对接系统</th>
                <th>日志 / SLA</th>
                <th style={{ textAlign: "right" }}>24h调用</th>
                <th style={{ textAlign: "center", width: 128 }}>文档与导出</th>
                <th style={{ textAlign: "center", width: 62 }}>开关</th>
              </tr>
            </thead>
            <tbody>
              {items.map((ep) => {
                const ms = methodBadgeStyle(ep.method);
                const checked = selectedSet.has(ep.endpoint_key);
                return (
                  <tr key={ep.endpoint_key} style={{ cursor: "pointer", opacity: ep.is_enabled ? 1 : 0.6, background: checked ? "#F0FDFA" : undefined }} onClick={() => void openDetail(ep, "doc")}>
                    <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => toggleSelectOne(ep.endpoint_key, e)}
                      />
                    </td>
                    <td>
                      <span style={{ display: "inline-block", fontFamily: "ui-monospace, monospace", fontSize: 10.5, fontWeight: 800, padding: "2px 6px", borderRadius: 5, background: ms.bg, color: ms.color }}>
                        {ep.method}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 12.5, color: "#0F172A" }}>
                        {ep.display_name}
                        {ep.is_protected && (
                          <span title="受保护控制面/探针接口" style={{ marginLeft: 5, color: "#0F766E", verticalAlign: "middle" }}>
                            <Shield size={11} />
                          </span>
                        )}
                      </div>
                      <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#64748B" }}>{ep.path_template}</div>
                    </td>
                    <td>
                      <span className={`va-pill ${ep.exposure_level === "external" ? "va-pill-amber" : ep.exposure_level === "ops" ? "va-pill-slate" : "va-pill-blue"}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                        {EXPOSURE_LABEL[ep.exposure_level] || ep.exposure_level}
                      </span>
                      <div style={{ fontSize: 11, color: "#64748B", marginTop: 2 }}>{ep.category_label}</div>
                    </td>
                    <td onClick={(e) => { if (ep.exposure_level === "external") { e.stopPropagation(); void openDetail(ep, "config"); } }}>
                      {ep.exposure_level === "external" ? (
                        (ep.authorized_systems && ep.authorized_systems.length > 0) ? (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {ep.authorized_systems.slice(0, 3).map((sys) => (
                              <span
                                key={sys.app_id}
                                className="va-pill"
                                style={{
                                  fontSize: 10.5,
                                  padding: "1px 6px",
                                  background: sys.is_enabled ? "#ECFDF5" : "#F1F5F9",
                                  color: sys.is_enabled ? "#047857" : "#64748B",
                                  border: `1px solid ${sys.is_enabled ? "#A7F3D0" : "#CBD5E1"}`
                                }}
                                title={`${sys.system_name} (${sys.app_id})`}
                              >
                                {sys.system_name}{!sys.is_enabled ? "(停用)" : ""}
                              </span>
                            ))}
                            {ep.authorized_systems.length > 3 && (
                              <span style={{ fontSize: 10.5, color: "#0F766E" }}>+{ep.authorized_systems.length - 3}</span>
                            )}
                          </div>
                        ) : (
                          <span
                            className="va-pill"
                            style={{ fontSize: 10.5, padding: "1px 6px", background: "#FEF2F2", color: "#B91C1C", border: "1px solid #FECACA" }}
                            title="点击配置授权对接系统"
                          >
                            未授权（禁访）
                          </span>
                        )
                      ) : (
                        <span style={{ fontSize: 11, color: "#94A3B8" }}>仅登录态 JWT</span>
                      )}
                    </td>
                    <td style={{ fontSize: 11.5, color: "#475569" }}>
                      <div>{LOG_LEVEL_LABEL[ep.log_level] || ep.log_level}</div>
                      <div className="tabular" style={{ fontSize: 11, color: "#94A3B8" }}>SLA {ep.sla_ms} ms</div>
                    </td>
                    <td className="tabular" style={{ textAlign: "right", fontSize: 12 }}>
                      <span style={{ fontWeight: 600 }}>{ep.calls_24h ?? 0}</span>
                      {(ep.errors_24h ?? 0) > 0 && (
                        <span style={{ display: "block", fontSize: 10.5, color: "#DC2626" }}>错 {ep.errors_24h}</span>
                      )}
                    </td>
                    <td style={{ textAlign: "center" }} onClick={(e) => e.stopPropagation()}>
                      <div style={{ display: "inline-flex", gap: 5 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "2px 7px", fontSize: 11.5 }}
                          onClick={() => void openDetail(ep, "doc")}
                        >
                          文档
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ padding: "2px 7px", fontSize: 11.5, color: "#0F766E", borderColor: "#99F6E4" }}
                          disabled={exportBusy === `single:${ep.endpoint_key}`}
                          onClick={(e) => void handleSingleExport(ep.endpoint_key, exportFmt, e)}
                        >
                          导出
                        </button>
                      </div>
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <button
                        type="button"
                        className={`va-toggle ${ep.is_enabled ? "on" : ""}`}
                        style={{ "--t-color": "#0F766E", transform: "scale(0.82)" } as React.CSSProperties}
                        onClick={(e) => void quickToggle(ep, e)}
                        title={ep.is_protected ? "受保护接口" : ep.is_enabled ? "点击停用维护" : "点击恢复启用"}
                      />
                    </td>
                  </tr>
                );
              })}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ padding: 32, textAlign: "center", color: "#64748B" }}>
                    <div style={{ fontWeight: 600, color: "#334155" }}>未找到匹配的接口</div>
                    {hasActiveFilter && (
                      <div style={{ marginTop: 8, display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                        {exposureFilter && categoryFilter && (
                          <div style={{ fontSize: 12, color: "#64748B" }}>当前业务域在所选暴露层级下暂无接口</div>
                        )}
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
                          {exposureFilter && categoryFilter && (
                            <>
                              <button
                                type="button"
                                className="va-btn va-btn-sm"
                                onClick={() => { setExposureFilter(""); setPage(1); }}
                              >
                                查看该分类全部层级
                              </button>
                              <button
                                type="button"
                                className="va-btn va-btn-sm"
                                onClick={() => { setCategoryFilter(""); setPage(1); }}
                              >
                                查看该层级全部分类
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            className="va-btn va-btn-sm"
                            onClick={() => {
                              setExposureFilter("");
                              setCategoryFilter("");
                              setMethodFilter("");
                              setKeyword("");
                              setPage(1);
                            }}
                          >
                            重置筛选
                          </button>
                        </div>
                      </div>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div style={{ padding: "10px 14px", borderTop: "1px solid #EEF2F6" }}>
          <PaginationBar total={total} page={page} pageSize={pageSize} onPageChange={setPage} />
        </div>
      </div>

      {/* Right Documentation & Governance Drawer */}
      {detail && (
        <div
          className="modal-backdrop"
          style={{ justifyContent: "flex-end", padding: 0 }}
          onClick={() => setDetail(null)}
        >
          <div
            style={{
              width: 680,
              maxWidth: "96vw",
              height: "100%",
              background: "#FFFFFF",
              boxShadow: "-8px 0 32px rgba(15,23,42,.12)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden"
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "14px 18px", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>{detail.display_name}</div>
                <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5, color: "#0F766E", marginTop: 2 }}>{detail.endpoint_key}</div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setDetail(null)}><X size={16} /></button>
            </div>

            {/* Action Bar */}
            <div style={{ padding: "10px 18px", borderBottom: "1px solid #EEF2F6", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, background: "#F8FAFC" }}>
              <div className="va-seg">
                <button type="button" className={`va-seg-btn ${drawerTab === "doc" ? "active" : ""}`} onClick={() => setDrawerTab("doc")}>
                  接口文档
                </button>
                <button type="button" className={`va-seg-btn ${drawerTab === "config" ? "active" : ""}`} onClick={() => setDrawerTab("config")}>
                  治理配置
                </button>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button type="button" className="va-btn va-btn-sm" onClick={() => void handleSingleExport(detail.endpoint_key, "markdown")}>
                  <Download size={12} /> 导出 MD
                </button>
                <button type="button" className="va-btn va-btn-sm" onClick={() => void handleSingleExport(detail.endpoint_key, "openapi_json")}>
                  <Download size={12} /> OpenAPI
                </button>
                {activeDoc?.doc_markdown && (
                  <button type="button" className="va-btn va-btn-sm" onClick={() => void copyText(activeDoc.doc_markdown, "接口 Markdown 文档")}>
                    <Copy size={12} /> 复制
                  </button>
                )}
                <button type="button" className="va-btn va-btn-sm" onClick={() => { onJumpToLogs(detail.endpoint_key); setDetail(null); }}>
                  <FileText size={12} /> 查日志
                </button>
                <button type="button" className="va-btn va-btn-sm va-btn-accent" onClick={() => { onJumpToDebug(detail); setDetail(null); }}>
                  <Bug size={12} /> 联调
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 14 }}>
              {drawerTab === "doc" ? (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontSize: 12, color: "#64748B" }}>
                      自动从运行时 OpenAPI 规范展开 `$ref` 字段定义与示例
                    </span>
                    <div className="va-seg">
                      <button type="button" className={`va-seg-btn ${docViewMode === "rendered" ? "active" : ""}`} onClick={() => setDocViewMode("rendered")}>
                        排版视图
                      </button>
                      <button type="button" className={`va-seg-btn ${docViewMode === "structured" ? "active" : ""}`} onClick={() => setDocViewMode("structured")}>
                        字段/源码
                      </button>
                    </div>
                  </div>

                  {docLoading ? (
                    <div style={{ padding: 28, textAlign: "center", color: "#64748B", fontSize: 13 }}>
                      正在加载接口文档...
                    </div>
                  ) : docError ? (
                    <div className="va-card va-card-pad" style={{ background: "#FEF2F2", borderColor: "#FECACA", color: "#B91C1C", fontSize: 12.5, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                      <span>加载失败：{docError}</span>
                      <button type="button" className="va-btn va-btn-sm" onClick={() => void openDetail(detail, "doc")}>
                        重试加载
                      </button>
                    </div>
                  ) : (
                    <>
                      {docStaleWarn && (
                        <div style={{ padding: "8px 12px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FDE68A", color: "#92400E", fontSize: 12, lineHeight: 1.5 }}>
                          当前后端服务（8090）返回的接口详情缺少 <code>doc</code> 字段，已自动切换为前端基础文档预览。请<strong>重启后端 FastAPI 服务</strong>以启用完整 <code>$ref</code> 字段展开与单/批/全导出。
                        </div>
                      )}
                      {activeDoc && docViewMode === "rendered" ? (
                        <div className="va-card va-card-pad" style={{ background: "#FFFFFF" }}>
                          <WikiMarkdown content={activeDoc.doc_markdown} />
                        </div>
                      ) : activeDoc ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                          {activeDoc.auth_headers && activeDoc.auth_headers.length > 0 && (
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>鉴权与请求头</div>
                              {activeDoc.auth_summary && (
                                <div style={{ fontSize: 11.5, color: "#0F766E", marginBottom: 6 }}>
                                  {activeDoc.auth_summary}
                                </div>
                              )}
                              <table className="va-table">
                                <thead><tr><th>Header</th><th>必填</th><th>说明</th></tr></thead>
                                <tbody>
                                  {activeDoc.auth_headers.map((ah) => (
                                    <tr key={ah.name}>
                                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>{ah.name}</td>
                                      <td>{ah.required}</td>
                                      <td style={{ fontSize: 11.5, color: "#475569" }}>{ah.description}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {activeDoc.parameters.length > 0 && (
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>路径与查询参数</div>
                              <table className="va-table">
                                <thead><tr><th>参数</th><th>位置</th><th>类型</th><th>必填</th><th>说明</th></tr></thead>
                                <tbody>
                                  {activeDoc.parameters.map((p) => (
                                    <tr key={`${p.in}:${p.name}`}>
                                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>{p.name}</td>
                                      <td>{p.in}</td>
                                      <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}>{p.type}</td>
                                      <td>{p.required ? "是" : "否"}</td>
                                      <td style={{ fontSize: 11.5, color: "#475569" }}>{p.description || "—"}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {activeDoc.request_fields.length > 0 && (
                            <div>
                              <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 6 }}>
                                请求体字段（{activeDoc.request_content_type}）
                              </div>
                              <table className="va-table">
                                <thead><tr><th>字段</th><th>类型</th><th>必填</th><th>默认</th><th>说明</th></tr></thead>
                                <tbody>
                                  {activeDoc.request_fields.map((f) => (
                                    <tr key={f.name}>
                                      <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 600 }}>{f.name}</td>
                                      <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11.5 }}>{f.type}</td>
                                      <td>{f.required ? "是" : "否"}</td>
                                      <td style={{ fontFamily: "ui-monospace, monospace", fontSize: 11 }}>{f.default || "—"}</td>
                                      <td style={{ fontSize: 11.5, color: "#475569" }}>{f.description || "—"}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}

                          {activeDoc.curl_example && (
                            <div>
                              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                <span style={{ fontSize: 12.5, fontWeight: 700 }}>cURL 调用示例</span>
                                <button type="button" className="va-btn va-btn-sm" onClick={() => void copyText(activeDoc.curl_example, "cURL 命令")}>
                                  <Copy size={11} /> 复制 cURL
                                </button>
                              </div>
                              <pre style={{ margin: 0, padding: 12, background: "#0F172A", color: "#E2E8F0", borderRadius: 8, fontSize: 11.5, overflow: "auto", whiteSpace: "pre-wrap" }}>
                                {activeDoc.curl_example}
                              </pre>
                            </div>
                          )}

                          <div>
                            <div style={{ fontSize: 12.5, fontWeight: 700, marginBottom: 4 }}>Markdown 源码</div>
                            <pre style={{ margin: 0, padding: 12, background: "#0F172A", color: "#A7F3D0", borderRadius: 8, fontSize: 11, maxHeight: 280, overflow: "auto", whiteSpace: "pre-wrap" }}>
                              {activeDoc.doc_markdown}
                            </pre>
                          </div>
                        </div>
                      ) : null}
                    </>
                  )}
                </>
              ) : (
                <div className="va-card va-card-pad" style={{ background: "#F8FAFC", display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontSize: 13, fontWeight: 800, color: "#0F172A" }}>治理参数配置（保存即热生效）</div>
                  <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                    <span>中文名称</span>
                    <input className="input" value={editName} onChange={(e) => setEditName(e.target.value)} />
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                      <span>日志采集级别</span>
                      <select className="input" value={editLogLevel} onChange={(e) => setEditLogLevel(e.target.value as ApiEndpointItem["log_level"])}>
                        <option value="full">全量脱敏 (full)</option>
                        <option value="meta_only">仅元数据 (meta_only)</option>
                        <option value="error_only">仅错误/慢请求 (error_only)</option>
                        <option value="off">关闭采集 (off)</option>
                      </select>
                    </label>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                      <span>慢接口 SLA (ms)</span>
                      <input className="input" type="number" min={10} value={editSla} onChange={(e) => setEditSla(e.target.value)} />
                    </label>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, alignItems: "end" }}>
                    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                      <span>单接口限流 QPS（0=不限）</span>
                      <input className="input" type="number" min={0} value={editQps} onChange={(e) => setEditQps(e.target.value)} />
                    </label>
                    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, paddingBottom: 7 }}>
                      <input
                        type="checkbox"
                        checked={editEnabled}
                        disabled={detail.is_protected}
                        onChange={(e) => setEditEnabled(e.target.checked)}
                      />
                      <span>{detail.is_protected ? "受保护（强制启用）" : "接口启用状态"}</span>
                    </label>
                  </div>

                  {detail.exposure_level === "external" && (
                    <div style={{ border: "1px solid #99F6E4", borderRadius: 8, padding: 12, background: "#F0FDFA", display: "flex", flexDirection: "column", gap: 8 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: "#115E59" }}>
                            授权可访问的对接系统（已选 {editAuthAppIds.length} 个）
                          </div>
                          <div style={{ fontSize: 11, color: "#0F766E" }}>
                            默认拒绝策略：未勾选的系统（或无凭证请求）将被禁止访问
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button type="button" className="va-btn va-btn-sm" onClick={() => setEditAuthAppIds(clientSystems.map((s) => s.app_id))}>
                            全选
                          </button>
                          <button type="button" className="va-btn va-btn-sm" onClick={() => setEditAuthAppIds([])}>
                            清空
                          </button>
                          {onJumpToSystems && (
                            <button type="button" className="va-btn va-btn-sm" onClick={() => { onJumpToSystems(); setDetail(null); }}>
                              管理对接系统
                            </button>
                          )}
                        </div>
                      </div>

                      {clientSystems.length === 0 ? (
                        <div style={{ fontSize: 12, color: "#92400E", background: "#FFFBEB", padding: "8px 10px", borderRadius: 6, border: "1px solid #FDE68A" }}>
                          尚未创建任何对接系统，请先前往「对接系统」标签页新增系统并生成 AppId / AppKey。
                        </div>
                      ) : (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 220, overflowY: "auto" }}>
                          {clientSystems.map((sys) => {
                            const checked = editAuthAppIds.includes(sys.app_id);
                            return (
                              <label
                                key={sys.app_id}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: 8,
                                  padding: "7px 10px",
                                  borderRadius: 6,
                                  border: `1px solid ${checked ? "#5EEAD4" : "#E2E8F0"}`,
                                  background: checked ? "#FFFFFF" : "#F8FAFC",
                                  cursor: "pointer",
                                  fontSize: 12
                                }}
                              >
                                <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      setEditAuthAppIds((prev) =>
                                        prev.includes(sys.app_id)
                                          ? prev.filter((id) => id !== sys.app_id)
                                          : [...prev, sys.app_id]
                                      )
                                    }
                                  />
                                  <strong style={{ color: "#0F172A" }}>{sys.system_name}</strong>
                                  <code style={{ color: "#0F766E", fontSize: 11 }}>{sys.app_id}</code>
                                </span>
                                <span className={`va-pill ${sys.is_enabled ? "va-pill-green" : "va-pill-slate"}`} style={{ fontSize: 10, padding: "1px 6px" }}>
                                  {sys.is_enabled ? "已启用" : "已停用"}
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void saveConfig()}>
                    {saving ? "保存中..." : "保存治理配置"}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
