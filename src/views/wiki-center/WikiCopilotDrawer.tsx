import React, { useEffect, useRef, useState } from "react";
import { ArrowRight, BookText, Send, Sparkles, X, Zap } from "lucide-react";
import { apiFetch } from "../../lib/api";
import "./wikiCenter.css";

interface CopilotCitation {
  wiki_page_id: number;
  title: string;
  authority_level: number;
  version: number;
}

interface CopilotLinkedRule {
  page_id: number;
  target_type: string;
  target_ref: string;
  relation_type?: string;
}

interface CopilotAnswer {
  refused: boolean;
  answer: string;
  confidence?: string;
  citations?: CopilotCitation[];
  linked_rules?: CopilotLinkedRule[];
}

interface ChatTurn {
  id: number;
  question: string;
  answer: CopilotAnswer;
}

interface WikiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  verifiedCount: number;
  currentPolicy?: { id: number; title: string } | null;
  initialQuestion?: string;
  onClearInitialQuestion?: () => void;
  onOpenPolicy: (pageId: number) => void;
  onOpenRule?: (ruleId: number) => void;
}

export const WikiCopilotDrawer: React.FC<WikiCopilotDrawerProps> = ({
  open,
  onClose,
  verifiedCount,
  currentPolicy,
  initialQuestion,
  onClearInitialQuestion,
  onOpenPolicy,
  onOpenRule
}) => {
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [loading, setLoading] = useState(false);
  const seqRef = useRef(1);
  const threadRef = useRef<HTMLDivElement | null>(null);

  const ask = async (rawQ?: string) => {
    const q = (rawQ ?? input).trim();
    if (!q || loading) return;
    setLoading(true);
    setInput("");
    try {
      const res = await apiFetch<CopilotAnswer>("/api/v1/wiki/copilot/ask", {
        method: "POST",
        body: JSON.stringify({ question: q })
      });
      setTurns((prev) => [...prev, { id: seqRef.current++, question: q, answer: res }]);
    } catch (e) {
      setTurns((prev) => [
        ...prev,
        {
          id: seqRef.current++,
          question: q,
          answer: { refused: true, answer: e instanceof Error ? e.message : "问答请求失败" }
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && initialQuestion) {
      void ask(initialQuestion);
      onClearInitialQuestion?.();
    }
  }, [open, initialQuestion]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (threadRef.current) {
      threadRef.current.scrollTop = threadRef.current.scrollHeight;
    }
  }, [turns.length, loading]);

  if (!open) return null;

  const shortTitle = currentPolicy?.title ? currentPolicy.title.slice(0, 10) : "";
  const quickChips = shortTitle
    ? [
        `${currentPolicy!.title}的限用条件是什么？`,
        `${shortTitle}怎么提供病历举证？`,
        `${shortTitle}关联了哪些质控规则？`
      ]
    : ["人血白蛋白怎么举证？", "哪些情况会触发医保阻断？", "合规证据要求汇总"];

  return (
    <>
      <div className="wk-copilot-backdrop" onClick={onClose} />
      <aside className="wk-copilot-drawer" aria-label="AI 政策问答助手">
        <div className="wk-copilot-head">
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <Sparkles size={17} style={{ color: "#7c3aed", flexShrink: 0 }} />
            <strong style={{ fontSize: 15, color: "#0f172a" }}>AI 政策问答助手</strong>
            <span className="pill pill-gray tabular" style={{ fontSize: 10.5, padding: "2px 8px" }}>
              已锁定 {verifiedCount} 篇核验政策
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭问答抽屉"
            style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748b", padding: 4 }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="wk-copilot-chips">
          {quickChips.map((chip) => (
            <button
              key={chip}
              type="button"
              className="wk-copilot-chip"
              onClick={() => void ask(chip)}
              disabled={loading}
            >
              {chip}
            </button>
          ))}
        </div>

        <div className="wk-copilot-thread" ref={threadRef}>
          {turns.length === 0 && !loading && (
            <div style={{ margin: "auto 0", padding: "18px 14px", borderRadius: 12, background: "#f8fafc", border: "1px dashed #cbd5e1", color: "#475569", fontSize: 12.5, lineHeight: 1.7 }}>
              <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 4 }}>
                带条款溯源的政策助手
              </div>
              仅基于已人工核验的 <strong>{verifiedCount}</strong> 篇政策快照作答，自动给出权威等级、原文溯源与关联规则跳转。若库内无可靠依据将明确拒答，杜绝幻觉。
            </div>
          )}

          {turns.map((turn) => {
            const ans = turn.answer;
            const rules = (ans.linked_rules || []).filter((lr) => lr.target_type === "rule").slice(0, 4);
            const confPct = ans.confidence ? Math.round(Number(ans.confidence) * 100) : null;
            return (
              <React.Fragment key={turn.id}>
                <div className="wk-copilot-user-msg">{turn.question}</div>
                <div
                  className="wk-copilot-ai-msg"
                  style={ans.refused ? { borderColor: "#fecaca", background: "#fef2f2" } : undefined}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11.5, fontWeight: 700, color: ans.refused ? "#dc2626" : "#6d28d9", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <Sparkles size={12} /> {ans.refused ? "未找到可靠依据（拒答）" : "政策问答结论"}
                    </span>
                    {!ans.refused && confPct !== null && (
                      <span className="pill pill-purple tabular" style={{ fontSize: 10.5, padding: "1px 8px" }}>
                        置信 {confPct}%
                      </span>
                    )}
                  </div>

                  <div style={{ fontSize: 12.5, lineHeight: 1.65, color: ans.refused ? "#991b1b" : "#1e293b", whiteSpace: "pre-wrap" }}>
                    {ans.answer}
                  </div>

                  {ans.citations && ans.citations.length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5, paddingTop: 4 }}>
                      {ans.citations.slice(0, 3).map((c) => (
                        <button
                          key={c.wiki_page_id}
                          type="button"
                          className="wk-copilot-jump-card"
                          onClick={() => {
                            onOpenPolicy(c.wiki_page_id);
                            onClose();
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                            <BookText size={13} style={{ color: "#2563eb", flexShrink: 0 }} />
                            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              查看原文：L{c.authority_level} · {c.title} (v{c.version})
                            </span>
                          </span>
                          <ArrowRight size={13} style={{ color: "#64748b", flexShrink: 0 }} />
                        </button>
                      ))}
                    </div>
                  )}

                  {rules.length > 0 && onOpenRule && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      {rules.map((lr, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="wk-copilot-jump-card"
                          onClick={() => {
                            const rid = Number(lr.target_ref);
                            if (Number.isFinite(rid) && rid > 0) {
                              onOpenRule(rid);
                              onClose();
                            }
                          }}
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            <Zap size={13} style={{ color: "#d97706", flexShrink: 0 }} />
                            <span>查看关联规则：#{lr.target_ref}</span>
                          </span>
                          <ArrowRight size={13} style={{ color: "#64748b", flexShrink: 0 }} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </React.Fragment>
            );
          })}

          {loading && (
            <div className="wk-copilot-ai-msg" style={{ color: "#64748b", fontSize: 12.5 }}>
              正在检索核验政策与关联规则...
            </div>
          )}
        </div>

        <div className="wk-copilot-foot">
          <input
            className="input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void ask();
            }}
            placeholder="输入自然语言问题，自动附条款溯源..."
            style={{ fontSize: 12.5, padding: "9px 12px" }}
          />
          <button
            type="button"
            className="btn btn-primary"
            style={{ padding: "9px 14px" }}
            onClick={() => void ask()}
            disabled={loading || !input.trim()}
          >
            <Send size={14} />
          </button>
        </div>
      </aside>
    </>
  );
};
