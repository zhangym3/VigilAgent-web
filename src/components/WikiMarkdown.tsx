import React, { useState } from "react";
import { BookText } from "lucide-react";

export interface WikiCitationItem {
  id: number;
  raw_source_id: number;
  section_ref: string;
  quote_text: string;
}

interface WikiMarkdownProps {
  content: string;
  citations?: WikiCitationItem[];
  onCitationClick?: (anchorKey: string) => void;
}

const INLINE_TOKEN_RE = /(\[\^cit-[A-Za-z0-9_-]+\]|\*\*[^*]+\*\*|`[^`]+`|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;

function renderInline(
  text: string,
  citations: WikiCitationItem[],
  activeAnchor: string | null,
  onToggleAnchor: (key: string) => void,
  depth = 0
): React.ReactNode[] {
  if (depth > 3) {
    return [text];
  }
  const parts = text.split(INLINE_TOKEN_RE);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (part.startsWith("[^") && part.endsWith("]")) {
      const key = part.slice(2, -1);
      const matched = citations.find(
        (c) =>
          (c.section_ref || "").startsWith(key) ||
          (c.section_ref || "").includes(key)
      );
      const active = activeAnchor === key;
      return (
        <button
          key={idx}
          type="button"
          onClick={() => onToggleAnchor(key)}
          title={matched ? `${matched.section_ref}: ${matched.quote_text.slice(0, 80)}` : `查看溯源锚点 ${key}`}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 4,
            margin: "0 4px",
            padding: "2px 8px",
            borderRadius: 999,
            border: active ? "1px solid #2563eb" : "1px solid #93c5fd",
            background: active ? "#2563eb" : "#eff6ff",
            color: active ? "#ffffff" : "#1d4ed8",
            fontSize: 11,
            fontWeight: 600,
            cursor: "pointer",
            verticalAlign: "middle",
            transition: "all 0.14s ease"
          }}
        >
          <BookText size={10} />
          {matched?.section_ref?.split("|")[0] || key}
        </button>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx}>
          {renderInline(part.slice(2, -2), citations, activeAnchor, onToggleAnchor, depth + 1)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          style={{
            padding: "1px 5px",
            borderRadius: 4,
            background: "#f1f5f9",
            color: "#0f172a",
            fontSize: "0.9em",
            fontFamily: "ui-monospace, Consolas, monospace"
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2 && !part.startsWith("**")) {
      return (
        <em key={idx}>
          {renderInline(part.slice(1, -1), citations, activeAnchor, onToggleAnchor, depth + 1)}
        </em>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line.trim());
}

export const WikiMarkdown: React.FC<WikiMarkdownProps> = ({
  content,
  citations = [],
  onCitationClick
}) => {
  const [activeAnchor, setActiveAnchor] = useState<string | null>(null);

  const handleToggleAnchor = (key: string) => {
    setActiveAnchor((prev) => (prev === key ? null : key));
    onCitationClick?.(key);
  };

  const lines = (content || "").replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([A-Za-z0-9_-]*)\s*$/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "";
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) {
        i += 1;
      }
      blocks.push(
        <div key={`code-${i}`} style={{ position: "relative", margin: "10px 0" }}>
          {lang && (
            <div
              style={{
                position: "absolute",
                top: 6,
                right: 10,
                fontSize: 10,
                fontFamily: "ui-monospace, Consolas, monospace",
                color: "#94A3B8",
                textTransform: "uppercase",
                pointerEvents: "none"
              }}
            >
              {lang}
            </div>
          )}
          <pre
            style={{
              margin: 0,
              padding: lang ? "18px 12px 10px" : "10px 12px",
              background: "#0F172A",
              color: "#E2E8F0",
              borderRadius: 8,
              fontSize: 11.5,
              lineHeight: 1.55,
              overflowX: "auto",
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
              fontFamily: "ui-monospace, Consolas, monospace"
            }}
          >
            <code>{codeLines.join("\n")}</code>
          </pre>
        </div>
      );
      continue;
    }

    // Horizontal rule
    if (/^-{3,}$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          style={{ border: 0, borderTop: "1px solid #e2e8f0", margin: "14px 0" }}
        />
      );
      i += 1;
      continue;
    }

    // Headings
    const hm = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hm) {
      const lvl = hm[1].length;
      const text = hm[2];
      const sizes = [19, 15.5, 14, 13];
      blocks.push(
        <div
          key={`h-${i}`}
          style={{
            fontSize: sizes[lvl - 1] ?? 13.5,
            fontWeight: 700,
            color: "var(--text-main)",
            marginTop: blocks.length === 0 ? 0 : lvl === 1 ? 16 : 15,
            marginBottom: lvl <= 2 ? 9 : 6,
            paddingBottom: lvl <= 2 ? 6 : 0,
            borderBottom: lvl === 2 ? "1px solid #e2e8f0" : "none",
            letterSpacing: "-0.1px"
          }}
        >
          {renderInline(text, citations, activeAnchor, handleToggleAnchor)}
        </div>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <div
          key={`bq-${i}`}
          style={{
            borderLeft: "3px solid #3b82f6",
            background: "#eff6ff",
            padding: "8px 12px",
            borderRadius: "0 8px 8px 0",
            color: "#1e3a8a",
            fontSize: 12.5,
            margin: "8px 0"
          }}
        >
          {quoteLines.map((ql, qi) => (
            <div key={qi}>{renderInline(ql, citations, activeAnchor, handleToggleAnchor)}</div>
          ))}
        </div>
      );
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const parseRow = (rowLine: string) =>
        rowLine
          .trim()
          .replace(/^\|/, "")
          .replace(/\|$/, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(raw);
      i += 2;
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim()) {
        bodyRows.push(parseRow(lines[i]));
        i += 1;
      }
      blocks.push(
        <div
          key={`tbl-${i}`}
          style={{
            overflowX: "auto",
            margin: "12px 0",
            borderRadius: 10,
            border: "1px solid #e2e8f0",
            background: "#ffffff"
          }}
        >
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: 12.5,
              background: "#fff"
            }}
          >
            <thead>
              <tr style={{ background: "#f8fafc" }}>
                {headers.map((h, hi) => (
                  <th
                    key={hi}
                    style={{
                      padding: "9px 12px",
                      borderBottom: "1px solid #e2e8f0",
                      borderRight: hi < headers.length - 1 ? "1px solid #f1f5f9" : "none",
                      textAlign: "left",
                      fontWeight: 700,
                      color: "#334155",
                      whiteSpace: "nowrap"
                    }}
                  >
                    {renderInline(h, citations, activeAnchor, handleToggleAnchor)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {bodyRows.map((br, ri) => (
                <tr key={ri}>
                  {headers.map((h, ci) => (
                    <td
                      key={ci}
                      style={{
                        padding: "9px 12px",
                        borderBottom: ri < bodyRows.length - 1 ? "1px solid #f1f5f9" : "none",
                        borderRight: ci < headers.length - 1 ? "1px solid #f1f5f9" : "none",
                        verticalAlign: "top",
                        lineHeight: 1.6,
                        minWidth: ci === 0 && h.trim() === "序号" ? 56 : 96,
                        wordBreak: "break-word"
                      }}
                    >
                      {renderInline(br[ci] || "", citations, activeAnchor, handleToggleAnchor)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${i}`} style={{ margin: "4px 0 8px", paddingLeft: 20 }}>
          {items.map((it, ii) => (
            <li key={ii} style={{ marginBottom: 4 }}>
              {renderInline(it, citations, activeAnchor, handleToggleAnchor)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${i}`} style={{ margin: "4px 0 8px", paddingLeft: 20 }}>
          {items.map((it, ii) => (
            <li key={ii} style={{ marginBottom: 4 }}>
              {renderInline(it, citations, activeAnchor, handleToggleAnchor)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Plain paragraph
    blocks.push(
      <p key={`p-${i}`} style={{ margin: "0 0 8px" }}>
        {renderInline(trimmed, citations, activeAnchor, handleToggleAnchor)}
      </p>
    );
    i += 1;
  }

  const activeCit = activeAnchor
    ? citations.find(
        (c) =>
          (c.section_ref || "").startsWith(activeAnchor) ||
          (c.section_ref || "").includes(activeAnchor)
      )
    : undefined;

  return (
    <div style={{ fontSize: 13.5, lineHeight: 1.78, color: "var(--text-main)" }}>
      {blocks}
      {activeAnchor && (
        <div className="wk-citation-popover-card" style={{ marginTop: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8, gap: 8 }}>
            <strong style={{ color: "#1d4ed8", display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <BookText size={14} />
              原文溯源 · {activeCit ? activeCit.section_ref : activeAnchor}
            </strong>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {activeCit && (
                <span className="pill pill-gray" style={{ fontSize: 10.5, padding: "2px 7px" }}>
                  RawSource #{activeCit.raw_source_id}
                </span>
              )}
              <button
                type="button"
                onClick={() => setActiveAnchor(null)}
                style={{ border: 0, background: "transparent", cursor: "pointer", color: "#64748b", fontSize: 13, lineHeight: 1 }}
              >
                ✕
              </button>
            </div>
          </div>
          <div
            style={{
              borderLeft: "3px solid #2563eb",
              paddingLeft: 12,
              color: "#334155",
              fontSize: 12.5,
              lineHeight: 1.7
            }}
          >
            {activeCit ? activeCit.quote_text : "未找到该锚点对应的原文摘录，请在下方溯源列表核查。"}
          </div>
        </div>
      )}
    </div>
  );
};
