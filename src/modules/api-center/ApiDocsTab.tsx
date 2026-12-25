import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Download, Eye, Search } from "lucide-react";
import { WikiMarkdown } from "../../components/WikiMarkdown";
import { apiFetch } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import {
  ApiCategoryMeta,
  ApiEndpointItem,
  exportAndDownloadApiDocs,
  methodBadgeStyle
} from "./apiCenterTypes";

type ExportMode = "all" | "filtered" | "selected";

export const ApiDocsTab: React.FC<{ categories: ApiCategoryMeta[] }> = ({ categories }) => {
  const [exportMode, setExportMode] = useState<ExportMode>("all");
  const [selectedCats, setSelectedCats] = useState<string[]>(["his_compat", "audit_core", "esb_data_hub", "insur_tx"]);
  const [exposure, setExposure] = useState<string>("external");
  const [format, setFormat] = useState<"markdown" | "openapi_json">("markdown");
  const [includeDetails, setIncludeDetails] = useState(true);

  const [allEndpoints, setAllEndpoints] = useState<ApiEndpointItem[]>([]);
  const [epSearch, setEpSearch] = useState("");
  const [pickedKeys, setPickedKeys] = useState<string[]>([]);

  const [preview, setPreview] = useState("");
  const [filename, setFilename] = useState("vigilagent-api-all.md");
  const [epCount, setEpCount] = useState<number | null>(null);
  const [viewMode, setViewMode] = useState<"rendered" | "source">("source");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const loadAllEndpoints = useCallback(async () => {
    try {
      const collected: ApiEndpointItem[] = [];
      let page = 1;
      while (page <= 5) {
        const res = await apiFetch<{ total: number; items: ApiEndpointItem[] }>(
          `/api/v1/api-center/endpoints?page=${page}&page_size=200`
        );
        const batch = Array.isArray(res.items) ? res.items : [];
        collected.push(...batch);
        if (collected.length >= Number(res.total || 0) || batch.length === 0) break;
        page += 1;
      }
      setAllEndpoints(collected);
    } catch {
      // ignore offline
    }
  }, []);

  useEffect(() => {
    if (exportMode === "selected" && allEndpoints.length === 0) {
      void loadAllEndpoints();
    }
  }, [exportMode, allEndpoints.length, loadAllEndpoints]);

  const filteredPicker = useMemo(() => {
    const kw = epSearch.trim().toLowerCase();
    if (!kw) return allEndpoints.slice(0, 120);
    return allEndpoints
      .filter((e) => `${e.endpoint_key} ${e.display_name} ${e.category_label}`.toLowerCase().includes(kw))
      .slice(0, 120);
  }, [allEndpoints, epSearch]);

  const toggleCat = (code: string) => {
    setSelectedCats((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]));
  };

  const togglePickedKey = (epKey: string) => {
    setPickedKeys((prev) => (prev.includes(epKey) ? prev.filter((k) => k !== epKey) : [...prev, epKey]));
  };

  const generate = async (doDownload: boolean) => {
    if (exportMode === "selected" && pickedKeys.length === 0) {
      setMsg("请先勾选至少一个接口");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const res = await exportAndDownloadApiDocs(
        {
          export_scope: exportMode,
          categories: exportMode === "filtered" ? selectedCats : undefined,
          exposure_levels: exportMode === "filtered" && exposure ? [exposure] : undefined,
          endpoint_keys: exportMode === "selected" ? pickedKeys : undefined,
          include_details: includeDetails,
          format
        },
        doDownload
      );
      setPreview(res.text);
      setFilename(res.filename);
      setEpCount(res.endpoint_count);
      // Auto switch to rendered view for reasonable Markdown size
      if (format === "markdown" && res.text.length < 40000) {
        setViewMode("rendered");
      } else {
        setViewMode("source");
      }
      if (doDownload) setMsg(`已下载 ${res.filename}（共 ${res.endpoint_count} 个接口）`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "生成导出失败");
    } finally {
      setBusy(false);
    }
  };

  const copyPreview = async () => {
    if (!preview) return;
    const ok = await copyToClipboard(preview);
    setMsg(ok ? "已复制文档内容到剪贴板" : "复制失败，请手动选中复制");
  };

  const isLargeMarkdown = format === "markdown" && preview.length >= 40000;

  return (
    <div style={{ display: "grid", gridTemplateColumns: "360px minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>接口文档中心与导出</div>
        <div style={{ fontSize: 12, color: "#64748B", lineHeight: 1.5 }}>
          支持单个接口、批量多选、按分类/层级筛选及全站全部导出，自动展开 OpenAPI 字段定义与 cURL 示例。
        </div>

        {/* 3 Export Modes */}
        <div className="va-seg" style={{ width: "100%", display: "grid", gridTemplateColumns: "repeat(3, 1fr)" }}>
          <button type="button" className={`va-seg-btn ${exportMode === "all" ? "active" : ""}`} onClick={() => setExportMode("all")}>
            全部导出
          </button>
          <button type="button" className={`va-seg-btn ${exportMode === "filtered" ? "active" : ""}`} onClick={() => setExportMode("filtered")}>
            按分类批量
          </button>
          <button type="button" className={`va-seg-btn ${exportMode === "selected" ? "active" : ""}`} onClick={() => setExportMode("selected")}>
            精准勾选
          </button>
        </div>

        {exportMode === "all" && (
          <div style={{ padding: 10, background: "#F0FDFA", border: "1px solid #99F6E4", borderRadius: 8, fontSize: 12, color: "#0F766E", lineHeight: 1.5 }}>
            将导出全站全部已发现接口（HIS 适配网关、实时审核、ESB、医保、规则、Wiki、贯标、AI 治理与运维探针）。
          </div>
        )}

        {exportMode === "filtered" && (
          <>
            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span style={{ fontWeight: 700 }}>暴露层级范围</span>
              <select className="input" value={exposure} onChange={(e) => setExposure(e.target.value)}>
                <option value="">全部层级（含内部业务与运维）</option>
                <option value="external">仅 L1 外部集成接口</option>
                <option value="business">仅 L2 业务与管理 API</option>
                <option value="ops">仅 L3 运维与探针</option>
              </select>
            </label>

            <div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                <span>业务分类筛选</span>
                <button type="button" style={{ border: 0, background: "transparent", color: "#0F766E", cursor: "pointer", fontSize: 11.5 }} onClick={() => setSelectedCats(selectedCats.length === categories.length ? [] : categories.map((c) => c.code))}>
                  {selectedCats.length === categories.length ? "清空" : "全选"}
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 240, overflowY: "auto" }}>
                {categories.map((c) => (
                  <label key={c.code} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                    <input type="checkbox" checked={selectedCats.includes(c.code)} onChange={() => toggleCat(c.code)} />
                    <span>{c.label}</span>
                  </label>
                ))}
              </div>
            </div>
          </>
        )}

        {exportMode === "selected" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ position: "relative" }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "#94A3B8" }} />
              <input
                className="input"
                style={{ width: "100%", height: 31, paddingLeft: 28, fontSize: 12 }}
                placeholder="搜路径或中文名勾选..."
                value={epSearch}
                onChange={(e) => setEpSearch(e.target.value)}
              />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11.5, color: "#64748B" }}>
              <span>已选 <strong style={{ color: "#0F766E" }}>{pickedKeys.length}</strong> 个接口</span>
              {pickedKeys.length > 0 && (
                <button type="button" style={{ border: 0, background: "transparent", color: "#DC2626", cursor: "pointer", fontSize: 11.5 }} onClick={() => setPickedKeys([])}>
                  清空已选
                </button>
              )}
            </div>
            <div style={{ maxHeight: 260, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 8, padding: 6, display: "flex", flexDirection: "column", gap: 3 }}>
              {filteredPicker.map((ep) => {
                const ms = methodBadgeStyle(ep.method);
                return (
                  <label key={ep.endpoint_key} style={{ display: "flex", alignItems: "flex-start", gap: 6, padding: "4px 6px", borderRadius: 6, cursor: "pointer", background: pickedKeys.includes(ep.endpoint_key) ? "#F0FDFA" : "transparent", fontSize: 11.5 }}>
                    <input
                      type="checkbox"
                      style={{ marginTop: 2 }}
                      checked={pickedKeys.includes(ep.endpoint_key)}
                      onChange={() => togglePickedKey(ep.endpoint_key)}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, color: "#0F172A", display: "flex", alignItems: "center", gap: 4 }}>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 9.5, fontWeight: 800, padding: "1px 4px", borderRadius: 4, background: ms.bg, color: ms.color }}>
                          {ep.method}
                        </span>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{ep.display_name}</span>
                      </div>
                      <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 10.5, color: "#64748B", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {ep.path_template}
                      </div>
                    </div>
                  </label>
                );
              })}
              {filteredPicker.length === 0 && (
                <div style={{ padding: 14, textAlign: "center", color: "#94A3B8", fontSize: 12 }}>无匹配接口</div>
              )}
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 10, fontSize: 12 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input type="radio" checked={format === "markdown"} onChange={() => setFormat("markdown")} /> Markdown 手册
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <input type="radio" checked={format === "openapi_json"} onChange={() => setFormat("openapi_json")} /> OpenAPI JSON
          </label>
        </div>

        {format === "markdown" && (
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "#475569" }}>
            <input type="checkbox" checked={includeDetails} onChange={(e) => setIncludeDetails(e.target.checked)} />
            包含单接口参数、字段表与 cURL 明细
          </label>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <button type="button" className="va-btn va-btn-sm" disabled={busy} onClick={() => void generate(false)}>
            <Eye size={13} /> 预览内容
          </button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void generate(true)}>
            <Download size={13} /> {exportMode === "all" ? "全部导出下载" : "下载文档"}
          </button>
        </div>
        {msg && <div style={{ fontSize: 12, color: "#0F766E", fontWeight: 600 }}>{msg}</div>}
      </div>

      {/* Preview Panel */}
      <div className="va-card va-card-pad" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 14, fontWeight: 800 }}>导出预览 · {filename}</span>
            {epCount !== null && <span className="va-pill va-pill-emerald" style={{ fontSize: 11 }}>包含 {epCount} 个接口</span>}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {format === "markdown" && preview && (
              <div className="va-seg">
                <button type="button" className={`va-seg-btn ${viewMode === "rendered" ? "active" : ""}`} onClick={() => setViewMode("rendered")}>
                  排版阅读
                </button>
                <button type="button" className={`va-seg-btn ${viewMode === "source" ? "active" : ""}`} onClick={() => setViewMode("source")}>
                  源码预览
                </button>
              </div>
            )}
            {preview && (
              <button type="button" className="va-btn va-btn-sm" onClick={() => void copyPreview()}>
                <Copy size={12} /> 一键复制
              </button>
            )}
          </div>
        </div>

        {isLargeMarkdown && viewMode === "rendered" && (
          <div style={{ padding: "7px 10px", borderRadius: 8, background: "#FFFBEB", border: "1px solid #FDE68A", fontSize: 12, color: "#92400E" }}>
            文档体积较大（{Math.round(preview.length / 1024)} KB），建议切换「源码预览」或直接下载本地查看以获得最佳流畅度。
          </div>
        )}

        {preview ? (
          viewMode === "rendered" && format === "markdown" ? (
            <div style={{ maxHeight: 640, overflowY: "auto", padding: "6px 10px", border: "1px solid #EEF2F6", borderRadius: 10 }}>
              <WikiMarkdown content={preview} />
            </div>
          ) : (
            <pre style={{ margin: 0, padding: 14, background: "#0F172A", color: "#E2E8F0", borderRadius: 10, fontSize: 11.5, minHeight: 420, maxHeight: 640, overflow: "auto", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
              {preview}
            </pre>
          )
        ) : (
          <div style={{ padding: 48, textAlign: "center", color: "#64748B", fontSize: 13, border: "1px dashed #CBD5E1", borderRadius: 10 }}>
            选择导出范围后点击「预览内容」或「下载文档」
          </div>
        )}
      </div>
    </div>
  );
};
