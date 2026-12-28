import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { BookOpen, BookText, ExternalLink, X } from "lucide-react";
import { apiFetch } from "../lib/api";
import { WikiCitationItem, WikiMarkdown } from "./WikiMarkdown";

interface WikiDrawerPage {
  id: number;
  title: string;
  page_type: string;
  authority_level: number;
  version: number;
  status: string;
  effective_from: string;
  effective_to: string;
  content_md: string;
  citations: WikiCitationItem[];
}

interface WikiTargetSummary {
  id: number;
  title: string;
  page_type: string;
  authority_level: number;
  version: number;
  status: string;
  relation_type: string;
}

interface WikiCitationDrawerProps {
  open: boolean;
  pageId?: number | null;
  targetType?: string;
  targetRef?: string;
  title?: string;
  onClose: () => void;
  onOpenWikiPage?: (pageId: number) => void;
}

export const WikiCitationDrawer: React.FC<WikiCitationDrawerProps> = ({
  open,
  pageId,
  targetType,
  targetRef,
  title,
  onClose,
  onOpenWikiPage
}) => {
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [matches, setMatches] = useState<WikiTargetSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<WikiDrawerPage | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setErr("");
    setDetail(null);
    setMatches([]);

    const run = async () => {
      setLoading(true);
      try {
        if (pageId) {
          setSelectedId(pageId);
          const d = await apiFetch<WikiDrawerPage>(`/api/v1/wiki/pages/${pageId}`);
          if (!cancelled) setDetail(d);
          return;
        }
        if (targetType && targetRef) {
          const qs = new URLSearchParams({ target_type: targetType, target_ref: targetRef });
          const res = await apiFetch<{ total: number; items: WikiTargetSummary[] }>(`/api/v1/wiki/by-target?${qs.toString()}`);
          if (cancelled) return;
          setMatches(res.items || []);
          const first = res.items?.[0]?.id ?? null;
          setSelectedId(first);
          if (first) {
            const d = await apiFetch<WikiDrawerPage>(`/api/v1/wiki/pages/${first}`);
            if (!cancelled) setDetail(d);
          }
        }
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "加载政策条款失败");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [open, pageId, targetType, targetRef]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  const switchPage = async (nextId: number) => {
    setSelectedId(nextId);
    setLoading(true);
    setErr("");
    try {
      const d = await apiFetch<WikiDrawerPage>(`/api/v1/wiki/pages/${nextId}`);
      setDetail(d);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载政策正文失败");
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  return createPortal(
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15, 23, 42, 0.35)",
        zIndex: 1100,
        display: "flex",
        justifyContent: "flex-end"
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "min(1180px, 94vw)",
          height: "100%",
          background: "#fff",
          boxShadow: "-8px 0 32px rgba(15,23,42,0.16)",
          display: "flex",
          flexDirection: "column"
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "14px 18px",
            borderBottom: "1px solid var(--border)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <BookOpen size={17} style={{ color: "var(--primary)", flexShrink: 0 }} />
            <strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {title || detail?.title || "政策条款与原文溯源"}
            </strong>
          </div>
          <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
            {detail && onOpenWikiPage && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => {
                  onClose();
                  onOpenWikiPage(detail.id);
                }}
              >
                <ExternalLink size={12} /> 在政策 Wiki 打开
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
        </div>

        {matches.length > 1 && (
          <div
            style={{
              padding: "8px 18px",
              borderBottom: "1px solid var(--border-soft)",
              display: "flex",
              gap: 6,
              flexWrap: "wrap",
              background: "#f8fafc"
            }}
          >
            {matches.map((m) => (
              <button
                key={m.id}
                type="button"
                className={`btn btn-sm ${selectedId === m.id ? "btn-primary" : ""}`}
                onClick={() => void switchPage(m.id)}
              >
                L{m.authority_level} · {m.title.slice(0, 18)}
              </button>
            ))}
          </div>
        )}

        <div style={{ flex: 1, overflowY: "auto", padding: 18 }}>
          {loading && <div style={{ color: "var(--text-muted)", fontSize: 13 }}>加载政策条款中...</div>}
          {err && (
            <div style={{ padding: 10, borderRadius: 8, background: "var(--danger-soft)", color: "var(--danger)", fontSize: 12.5 }}>
              {err}
            </div>
          )}
          {!loading && !err && !detail && (
            <div style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
              当前对象暂无关联的已核验政策 Wiki 页面
            </div>
          )}
          {detail && (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <h3 style={{ margin: "0 0 8px", fontSize: 17 }}>{detail.title}</h3>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span className="pill pill-blue" style={{ fontSize: 11 }}>L{detail.authority_level} 权威等级</span>
                  <span className={`pill ${detail.status === "verified" ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                    {detail.status} · v{detail.version}
                  </span>
                  <span className="tabular" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    {detail.effective_from} ~ {detail.effective_to}
                  </span>
                </div>
              </div>

              <div
                style={{
                  background: "#fafbfe",
                  border: "1px solid var(--border-soft)",
                  borderRadius: 10,
                  padding: 14
                }}
              >
                <WikiMarkdown content={detail.content_md} citations={detail.citations} />
              </div>

              <div>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                  原文溯源锚点 ({detail.citations.length})
                </div>
                {detail.citations.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {detail.citations.map((c) => (
                      <div
                        key={c.id}
                        style={{
                          padding: 10,
                          borderRadius: 8,
                          border: "1px solid var(--border)",
                          background: "#fff",
                          fontSize: 12
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 5, color: "#2563eb", fontWeight: 700, marginBottom: 4 }}>
                          <BookText size={13} /> {c.section_ref} (RawSource #{c.raw_source_id})
                        </div>
                        <div style={{ color: "var(--text-sub)", lineHeight: 1.6 }}>{c.quote_text}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--text-muted)" }}>暂无挂载原文条款摘录</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
