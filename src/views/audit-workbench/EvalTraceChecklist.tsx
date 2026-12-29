import React, { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";

export interface EvalTraceCheckItem {
  ok: boolean;
  label: string;
  detail: string;
  source?: string;
}

interface EvalTraceChecklistProps {
  checks: EvalTraceCheckItem[];
  emptyText?: string;
  compact?: boolean;
}

export const EvalTraceChecklist: React.FC<EvalTraceChecklistProps> = ({
  checks,
  emptyText = "暂无明细条件轨迹记录。",
  compact = false,
}) => {
  const [passedOpen, setPassedOpen] = useState(false);

  if (checks.length === 0) {
    return (
      <div
        style={{
          padding: compact ? "8px 10px" : 12,
          borderRadius: compact ? 7 : 8,
          background: "#f8fafc",
          color: "var(--text-muted)",
          fontSize: compact ? 11.5 : 12.5,
        }}
      >
        {emptyText}
      </div>
    );
  }

  const failedChecks = checks.filter((c) => !c.ok);
  const passedChecks = checks.filter((c) => c.ok);
  const collapsePassed = failedChecks.length > 0 && passedChecks.length > 2;
  const showPassedList = !collapsePassed || passedOpen;

  const iconSize = compact ? 14 : 15;
  const cardPad = compact ? "7px 10px" : 10;
  const cardRadius = compact ? 7 : 8;
  const cardFontSize = compact ? 11.5 : 12.5;
  const gap = compact ? 5 : 7;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap }}>
      {failedChecks.map((ck, idx) => (
        <div
          key={`fail-${idx}`}
          style={{
            padding: cardPad,
            borderRadius: cardRadius,
            background: "#fef2f2",
            border: "1px solid #fecaca",
            display: "flex",
            gap: compact ? 7 : 8,
            alignItems: "flex-start",
            fontSize: cardFontSize,
          }}
        >
          <XCircle size={iconSize} style={{ color: "#dc2626", flexShrink: 0, marginTop: 1 }} />
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <span style={{ fontWeight: 600, color: "#7f1d1d" }}>{ck.label}</span>
              {ck.source && (
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 600,
                    color: "#991b1b",
                    background: "#fee2e2",
                    border: "1px solid #fecaca",
                    borderRadius: 4,
                    padding: "0 5px",
                    lineHeight: "16px",
                    whiteSpace: "nowrap",
                  }}
                >
                  {ck.source}
                </span>
              )}
            </div>
            {ck.detail && (
              <div style={{ color: "#475569", marginTop: compact ? 1 : 2, wordBreak: "break-word" }}>
                {ck.detail}
              </div>
            )}
          </div>
        </div>
      ))}

      {passedChecks.length > 0 && collapsePassed && (
        <button
          type="button"
          onClick={() => setPassedOpen((v) => !v)}
          style={{
            width: "100%",
            padding: compact ? "6px 10px" : "8px 10px",
            borderRadius: cardRadius,
            background: "#ecfdf5",
            border: "1px solid #a7f3d0",
            color: "#065f46",
            fontSize: compact ? 11.5 : 12,
            fontWeight: 600,
            cursor: "pointer",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            textAlign: "left",
          }}
        >
          <span>✓ 其余 {passedChecks.length} 项条件已通过</span>
          <span style={{ color: "#047857", whiteSpace: "nowrap" }}>
            {passedOpen ? "收起 ▲" : "展开查看 ▾"}
          </span>
        </button>
      )}

      {showPassedList &&
        passedChecks.map((ck, idx) => (
          <div
            key={`pass-${idx}`}
            style={{
              padding: cardPad,
              borderRadius: cardRadius,
              background: "#ecfdf5",
              border: "1px solid #a7f3d0",
              display: "flex",
              gap: compact ? 7 : 8,
              alignItems: "flex-start",
              fontSize: cardFontSize,
            }}
          >
            <CheckCircle2 size={iconSize} style={{ color: "#059669", flexShrink: 0, marginTop: 1 }} />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontWeight: 600, color: "#065f46" }}>{ck.label}</span>
                {ck.source && (
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: "#047857",
                      background: "#d1fae5",
                      border: "1px solid #a7f3d0",
                      borderRadius: 4,
                      padding: "0 5px",
                      lineHeight: "16px",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {ck.source}
                  </span>
                )}
              </div>
              {ck.detail && (
                <div style={{ color: "#475569", marginTop: compact ? 1 : 2, wordBreak: "break-word" }}>
                  {ck.detail}
                </div>
              )}
            </div>
          </div>
        ))}
    </div>
  );
};
