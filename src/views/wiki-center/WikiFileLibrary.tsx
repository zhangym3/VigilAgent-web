import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileText, Layers, Plus, RefreshCw, Search, Sparkles } from "lucide-react";
import { apiFetch } from "../../lib/api";
import { WikiCitationDrawer } from "../../components/WikiCitationDrawer";
import { PaginationBar } from "../../components/PaginationBar";

export interface RawSourceItem {
  id: number;
  title: string;
  source_type: string;
  authority_level: number;
  doc_no: string | null;
  file_sha256: string;
  parse_status: string;
  uploaded_by: string | null;
  created_at: string | null;
  linked_page_count: number;
  has_outline: boolean;
}

export interface OutlineTopicItem {
  topic_key: string;
  title: string;
  page_type: string;
  sub_domain: string[];
  section_refs: string[];
  excerpt: string;
  raw_text: string;
  char_count: number;
  selected: boolean;
}

interface RawSourceDetail extends RawSourceItem {
  text_length: number;
  text_preview: string;
  outline: OutlineTopicItem[];
  linked_pages: Array<{
    id: number;
    title: string;
    page_type: string;
    version: number;
    status: string;
  }>;
}

const PARSE_STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  uploaded: { label: "已入库待拆编", cls: "pill-gray" },
  outlined: { label: "已拆大纲", cls: "pill-blue" },
  compiling: { label: "后台编译中", cls: "pill-amber" },
  compiled: { label: "已编译", cls: "pill-green" },
  archived_ref: { label: "已归档原件", cls: "pill-blue" },
  failed: { label: "编译失败", cls: "pill-red" }
};

const PAGE_TYPE_OPTS = [
  { code: "policy_regulation", label: "医保法规与支付限定" },
  { code: "clinical_evidence", label: "临床规范与举证要求" },
  { code: "precedent_sop", label: "院内审签判例与 SOP" }
];

interface WikiFileLibraryProps {
  refreshSignal?: number;
  initialOutlineRawId?: number | null;
  onClearInitialOutline?: () => void;
  onOpenUpload: () => void;
  onCompiledPages: (firstPageId?: number, message?: string) => Promise<void>;
  onOpenPage: (pageId: number) => void;
}

export const WikiFileLibrary: React.FC<WikiFileLibraryProps> = ({
  refreshSignal,
  initialOutlineRawId,
  onClearInitialOutline,
  onOpenUpload,
  onCompiledPages,
  onOpenPage
}) => {
  const [items, setItems] = useState<RawSourceItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [kw, setKw] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedDetail, setSelectedDetail] = useState<RawSourceDetail | null>(null);
  const [outlineModalRawId, setOutlineModalRawId] = useState<number | null>(null);
  const [outlineTopics, setOutlineTopics] = useState<OutlineTopicItem[]>([]);
  const [outlineTitle, setOutlineTitle] = useState("");
  const [drawerPageId, setDrawerPageId] = useState<number | null>(null);
  const [drawerTitle, setDrawerTitle] = useState<string>("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  const loadList = useCallback(async (targetPage?: number) => {
    setLoading(true);
    setErr("");
    try {
      const effectivePage = Math.max(1, targetPage ?? page);
      const offset = (effectivePage - 1) * pageSize;
      const qs = new URLSearchParams({ limit: String(pageSize), offset: String(offset) });
      if (kw.trim()) qs.set("keyword", kw.trim());
      if (statusFilter) qs.set("parse_status", statusFilter);
      const res = await apiFetch<{ total: number; items: RawSourceItem[] }>(
        `/api/v1/wiki/raw-sources?${qs.toString()}`
      );
      setItems(res.items || []);
      setTotal(res.total || 0);
      if (res.items.length > 0 && !selectedDetail) {
        const d = await apiFetch<RawSourceDetail>(`/api/v1/wiki/raw-sources/${res.items[0].id}`);
        setSelectedDetail(d);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载知识文件台账失败");
    } finally {
      setLoading(false);
    }
  }, [kw, statusFilter, page, pageSize, selectedDetail]);

  useEffect(() => {
    void loadList();
  }, [page, statusFilter, refreshSignal]); // eslint-disable-line react-hooks/exhaustive-deps

  const openOutlineWizard = useCallback(async (rawId: number, rawTitle?: string) => {
    setBusy(`outline:${rawId}`);
    setErr("");
    try {
      const res = await apiFetch<{
        raw_source_id: number;
        title: string;
        topics: OutlineTopicItem[];
      }>(`/api/v1/wiki/raw-sources/${rawId}/outline`, { method: "POST" });
      setOutlineModalRawId(rawId);
      setOutlineTitle(rawTitle || res.title);
      setOutlineTopics((res.topics || []).map((t) => ({ ...t, selected: t.selected !== false })));
      await loadList();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "提取文件大纲失败");
    } finally {
      setBusy("");
    }
  }, [loadList]);

  useEffect(() => {
    if (initialOutlineRawId) {
      void openOutlineWizard(initialOutlineRawId);
      onClearInitialOutline?.();
    }
  }, [initialOutlineRawId, openOutlineWizard, onClearInitialOutline]);

  const loadDetail = async (rawId: number) => {
    try {
      const d = await apiFetch<RawSourceDetail>(`/api/v1/wiki/raw-sources/${rawId}`);
      setSelectedDetail(d);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "读取文件详情失败");
    }
  };

  const submitBatchCompile = async () => {
    if (!outlineModalRawId) return;
    const picked = outlineTopics.filter((t) => t.selected);
    if (picked.length === 0) {
      setErr("请至少勾选 1 个要编译的专题");
      return;
    }
    setBusy("compile-batch");
    setErr("");
    try {
      const res = await apiFetch<{
        mode: "sync" | "queued";
        created_count: number;
        pages: Array<{ id: number; title: string }>;
      }>(`/api/v1/wiki/raw-sources/${outlineModalRawId}/compile-batch`, {
        method: "POST",
        body: JSON.stringify({ topics: picked, async_if_large: true })
      });
      setOutlineModalRawId(null);
      if (res.mode === "queued") {
        await onCompiledPages(undefined, "长文档已投递后台异步编译队列，请稍后刷新查看生成草稿");
        await loadList();
      } else {
        const firstId = res.pages?.[0]?.id;
        await onCompiledPages(firstId, `已完成 1→N 拆编，生成 ${res.created_count} 篇专题草稿 Wiki`);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "批量拆编失败");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="wk-kb-grid">
      {/* Left: RawSource Ledger */}
      <aside className="wk-nav-card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
          <strong style={{ fontSize: 14, color: "#0f172a" }}>知识文件台账 ({total})</strong>
          <div style={{ display: "flex", gap: 4 }}>
            <button type="button" className="btn btn-sm" onClick={() => void loadList()} title="刷新">
              <RefreshCw size={12} />
            </button>
            <button type="button" className="btn btn-sm btn-primary" onClick={onOpenUpload}>
              <Plus size={12} /> 上传
            </button>
          </div>
        </div>

        <div className="wk-search-wrap">
          <span className="wk-search-icon"><Search size={14} /></span>
          <input
            className="wk-search-input"
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (page !== 1) setPage(1);
                else void loadList(1);
              }
            }}
            placeholder="搜索文件名或文号..."
          />
        </div>

        <select
          className="select"
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          style={{ fontSize: 12, padding: "5px 8px" }}
        >
          <option value="">全部解析状态</option>
          <option value="uploaded">已入库待拆编</option>
          <option value="outlined">已拆大纲</option>
          <option value="compiling">后台编译中</option>
          <option value="compiled">已编译</option>
          <option value="archived_ref">已归档原件</option>
          <option value="failed">编译失败</option>
        </select>

        <div className="wk-page-list">
          {items.map((item) => {
            const badge = PARSE_STATUS_BADGE[item.parse_status] || { label: item.parse_status, cls: "pill-gray" };
            const active = selectedDetail?.id === item.id;
            return (
              <div
                key={item.id}
                className={`wk-page-item ${active ? "active" : ""}`}
                onClick={() => void loadDetail(item.id)}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                    L{item.authority_level}
                  </span>
                  <span className={`pill ${badge.cls}`} style={{ fontSize: 10.5, padding: "1px 6px" }}>
                    {badge.label}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, fontWeight: 600, color: "#0f172a", lineHeight: 1.4 }}>
                  {item.title}
                </div>
                <div style={{ fontSize: 11, color: "#64748b", marginTop: 4, display: "flex", justifyContent: "space-between" }}>
                  <span>{item.doc_no || "无文号"}</span>
                  <span>已产 {item.linked_page_count} 篇 Wiki</span>
                </div>
              </div>
            );
          })}
          {!loading && items.length === 0 && (
            <div style={{ padding: 20, textAlign: "center", fontSize: 12.5, color: "#64748b" }}>
              暂无政策源文件，点击右上角「上传」开始 1→N 拆编流程。
            </div>
          )}
        </div>

        <PaginationBar
          compact
          total={total}
          page={page}
          pageSize={pageSize}
          onPageChange={(nextPage) => setPage(nextPage)}
        />
      </aside>

      {/* Right: RawSource Detail & Linked Pages */}
      <section className="wk-doc-card" style={{ padding: 20, overflowY: "auto" }}>
        {err && (
          <div style={{ padding: "8px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12.5, marginBottom: 12 }}>
            {err}
          </div>
        )}
        {selectedDetail ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap", borderBottom: "1px solid #eef2f6", paddingBottom: 14 }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                  <FileText size={16} style={{ color: "#2563eb" }} />
                  <span className="pill pill-gray">L{selectedDetail.authority_level}</span>
                  <span className={`pill ${(PARSE_STATUS_BADGE[selectedDetail.parse_status] || { cls: "pill-gray" }).cls}`}>
                    {(PARSE_STATUS_BADGE[selectedDetail.parse_status] || { label: selectedDetail.parse_status }).label}
                  </span>
                  {selectedDetail.doc_no && <span className="pill pill-blue">{selectedDetail.doc_no}</span>}
                </div>
                <h2 style={{ margin: 0, fontSize: 19, color: "#0f172a" }}>{selectedDetail.title}</h2>
                <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
                  源文件 #{selectedDetail.id} · 正文 {selectedDetail.text_length} 字 · SHA-256: {selectedDetail.file_sha256.slice(0, 12)}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => void openOutlineWizard(selectedDetail.id, selectedDetail.title)}
                disabled={busy === `outline:${selectedDetail.id}`}
              >
                <Layers size={14} /> {busy === `outline:${selectedDetail.id}` ? "拆解中..." : "拆解大纲 (1→N 编译)"}
              </button>
            </div>

            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginBottom: 8 }}>
                已关联专题 Wiki 页 ({selectedDetail.linked_pages.length})
              </div>
              {selectedDetail.linked_pages.length > 0 ? (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 10 }}>
                  {selectedDetail.linked_pages.map((pg) => (
                    <button
                      key={pg.id}
                      type="button"
                      className="wk-rule-mini-card"
                      style={{ textAlign: "left", padding: "10px 12px" }}
                      onClick={() => {
                        setDrawerTitle(pg.title);
                        setDrawerPageId(pg.id);
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: 12.5, color: "#0f172a" }}>{pg.title}</div>
                        <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                          #{pg.id} · v{pg.version} · {pg.status}
                        </div>
                      </div>
                      <CheckCircle2 size={14} style={{ color: pg.status === "verified" ? "#10b981" : "#94a3b8", flexShrink: 0 }} />
                    </button>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 12.5, color: "#64748b", padding: 14, borderRadius: 8, background: "#f8fafc", border: "1px dashed #cbd5e1" }}>
                  该文件尚未生成 Wiki 页，点击右上角「拆解大纲 (1→N 编译)」按章节拆分为多篇专题页。
                </div>
              )}
            </div>

            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: "#0f172a", marginBottom: 8 }}>
                原文内容预览（前 4,000 字）
              </div>
              <pre style={{ margin: 0, padding: 14, borderRadius: 10, background: "#f8fafc", border: "1px solid #e2e8f0", fontSize: 12.5, lineHeight: 1.65, whiteSpace: "pre-wrap", maxHeight: 360, overflowY: "auto", color: "#1e293b" }}>
                {selectedDetail.text_preview || "（暂无可预览正文）"}
              </pre>
            </div>
          </div>
        ) : (
          <div style={{ margin: "auto", textAlign: "center", color: "#94a3b8", fontSize: 13.5 }}>
            请从左侧选择一份政策源文件查看原文、大纲与已生成的专题 Wiki 页。
          </div>
        )}
      </section>

      {/* 1->N Outline Batch Compile Modal */}
      {outlineModalRawId && (
        <div className="modal-backdrop" onClick={() => setOutlineModalRawId(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 760, maxHeight: "85vh", display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Sparkles size={16} style={{ color: "#2563eb" }} />
                <strong style={{ fontSize: 16 }}>1→N 专题大纲拆编确认 · {outlineTitle}</strong>
              </div>
              <span className="pill pill-blue">
                已勾选 {outlineTopics.filter((t) => t.selected).length}/{outlineTopics.length}
              </span>
            </div>
            <div style={{ fontSize: 12, color: "#64748b", marginTop: 6 }}>
              勾选需要落库的独立专题（自动剔除无关套话），每篇将生成独立的草稿 WikiPage 并保留原文页码引文锚点。
            </div>

            <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, marginTop: 12, paddingRight: 4 }}>
              {outlineTopics.map((t, idx) => (
                <div
                  key={t.topic_key}
                  style={{
                    padding: 10,
                    borderRadius: 8,
                    border: t.selected ? "1px solid #93c5fd" : "1px solid #e2e8f0",
                    background: t.selected ? "#eff6ff" : "#f8fafc"
                  }}
                >
                  <div style={{ display: "grid", gridTemplateColumns: "auto 1.5fr 0.9fr auto", gap: 8, alignItems: "center" }}>
                    <input
                      type="checkbox"
                      checked={t.selected}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setOutlineTopics((prev) => prev.map((x, i) => (i === idx ? { ...x, selected: checked } : x)));
                      }}
                    />
                    <input
                      className="input"
                      value={t.title}
                      style={{ fontSize: 12.5, padding: "4px 8px" }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOutlineTopics((prev) => prev.map((x, i) => (i === idx ? { ...x, title: val } : x)));
                      }}
                    />
                    <select
                      className="select"
                      value={t.page_type}
                      style={{ fontSize: 11.5, padding: "4px 6px" }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOutlineTopics((prev) => prev.map((x, i) => (i === idx ? { ...x, page_type: val } : x)));
                      }}
                    >
                      {PAGE_TYPE_OPTS.map((pt) => (
                        <option key={pt.code} value={pt.code}>{pt.label}</option>
                      ))}
                    </select>
                    <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                      {t.section_refs.slice(0, 2).join(", ")} · {t.char_count}字
                    </span>
                  </div>
                  <div style={{ fontSize: 11.5, color: "#475569", marginTop: 6, marginLeft: 22 }}>
                    {t.excerpt}
                  </div>
                </div>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14, paddingTop: 10, borderTop: "1px solid #e2e8f0" }}>
              <button type="button" className="btn" onClick={() => setOutlineModalRawId(null)}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => void submitBatchCompile()}
                disabled={busy === "compile-batch"}
              >
                {busy === "compile-batch" ? "批量拆编中..." : `批量编译选中专题 (${outlineTopics.filter((t) => t.selected).length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      <WikiCitationDrawer
        open={drawerPageId !== null}
        pageId={drawerPageId}
        title={drawerTitle || "关联专题 Wiki 页"}
        onClose={() => setDrawerPageId(null)}
        onOpenWikiPage={(pid) => {
          setDrawerPageId(null);
          onOpenPage(pid);
        }}
      />
    </div>
  );
};
