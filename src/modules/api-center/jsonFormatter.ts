export type PayloadLang = "json" | "xml" | "text";

export interface PrettyPayloadResult {
  text: string;
  lang: PayloadLang;
  truncated: boolean;
}

export type JsonTokenType =
  | "key"
  | "string"
  | "number"
  | "keyword"
  | "punct"
  | "redacted"
  | "truncated"
  | "plain";

export interface JsonToken {
  type: JsonTokenType;
  value: string;
}

const TRUNCATED_MARKER = "...[truncated]";

function formatXmlSimple(xml: string): string {
  const trimmed = xml.trim();
  if (!trimmed.startsWith("<")) return xml;
  const formatted = trimmed.replace(/(>)(<)(\/*)/g, "$1\n$2$3");
  let pad = 0;
  return formatted
    .split("\n")
    .map((line) => {
      let indent = 0;
      if (line.match(/^<\/\w/)) {
        if (pad > 0) pad -= 1;
      } else if (line.match(/^<\w[^>]*[^/]>.*$/) && !line.match(/<\/[^>]+>$/)) {
        indent = 1;
      }
      const out = "  ".repeat(pad) + line;
      pad += indent;
      return out;
    })
    .join("\n");
}

/**
 * Stateful O(n) formatter that pretty-prints JSON even when truncated or slightly malformed
 * (e.g. cut off at 4096 chars with `...[truncated]` or single-quoted Python dict previews).
 */
export function prettyPrintIncompleteJson(input: string): string {
  const s = input.trim();
  if (!s) return "";

  const out: string[] = [];
  let indent = 0;
  let inString: '"' | "'" | null = null;
  let escaped = false;
  let i = 0;
  const len = s.length;

  const pushNewline = () => {
    out.push("\n" + "  ".repeat(Math.max(0, indent)));
  };

  while (i < len) {
    const ch = s[i];

    if (inString !== null) {
      out.push(ch);
      if (escaped) {
        escaped = false;
      } else if (ch === "\\") {
        escaped = true;
      } else if (ch === inString) {
        inString = null;
      }
      i += 1;
      continue;
    }

    // Outside string: skip whitespace
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i += 1;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = ch;
      out.push(ch);
      i += 1;
      continue;
    }

    if (ch === "{" || ch === "[") {
      const closing = ch === "{" ? "}" : "]";
      // Peek ahead skipping whitespace for empty {} or []
      let j = i + 1;
      while (j < len && (s[j] === " " || s[j] === "\t" || s[j] === "\n" || s[j] === "\r")) {
        j += 1;
      }
      if (j < len && s[j] === closing) {
        out.push(ch, closing);
        i = j + 1;
        continue;
      }
      out.push(ch);
      indent += 1;
      pushNewline();
      i += 1;
      continue;
    }

    if (ch === "}" || ch === "]") {
      indent = Math.max(0, indent - 1);
      pushNewline();
      out.push(ch);
      i += 1;
      continue;
    }

    if (ch === ",") {
      out.push(",");
      pushNewline();
      i += 1;
      continue;
    }

    if (ch === ":") {
      out.push(": ");
      i += 1;
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out.join("");
}

function tryFormatJsonBody(body: string): string | null {
  const trimmed = body.trim();
  if (!trimmed) return null;

  // First try strict JSON.parse
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed === "string") {
      const inner = parsed.trim();
      if (inner.startsWith("{") || inner.startsWith("[")) {
        try {
          return JSON.stringify(JSON.parse(inner), null, 2);
        } catch {
          return prettyPrintIncompleteJson(inner);
        }
      }
      return null;
    }
    if (typeof parsed === "object" && parsed !== null) {
      return JSON.stringify(parsed, null, 2);
    }
    return null;
  } catch {
    // Tolerant fallback for truncated / partially redacted / single-quoted dict JSON
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      return prettyPrintIncompleteJson(trimmed);
    }
    return null;
  }
}

export function tryPrettyPayload(raw?: string | null): PrettyPayloadResult {
  const original = raw ?? "";
  let trimmed = original.trim();
  if (!trimmed) return { text: "", lang: "text", truncated: false };

  let truncated = false;
  if (trimmed.endsWith(TRUNCATED_MARKER)) {
    truncated = true;
    trimmed = trimmed.slice(0, -TRUNCATED_MARKER.length).trimEnd();
  }

  const appendTrunc = (formatted: string) =>
    truncated ? `${formatted}\n${TRUNCATED_MARKER}` : formatted;

  // Case 1: Starts with JSON object/array or quoted escaped JSON string
  if (trimmed.startsWith("{") || trimmed.startsWith("[") || trimmed.startsWith('"{') || trimmed.startsWith('"[')) {
    const formatted = tryFormatJsonBody(trimmed);
    if (formatted !== null) {
      return { text: appendTrunc(formatted), lang: "json", truncated };
    }
  }

  // Case 2: XML payload
  if (trimmed.startsWith("<")) {
    try {
      return { text: appendTrunc(formatXmlSimple(trimmed)), lang: "xml", truncated };
    } catch {
      return { text: original, lang: "xml", truncated };
    }
  }

  // Case 3: Short non-JSON prefix followed by JSON payload (e.g. "Error: {...}")
  const objIdx = trimmed.indexOf("{");
  const arrIdx = trimmed.indexOf("[");
  let jsonStart = -1;
  if (objIdx > 0 && arrIdx > 0) jsonStart = Math.min(objIdx, arrIdx);
  else if (objIdx > 0) jsonStart = objIdx;
  else if (arrIdx > 0) jsonStart = arrIdx;

  if (jsonStart > 0 && jsonStart <= 80) {
    const prefix = trimmed.slice(0, jsonStart).trimEnd();
    const tail = trimmed.slice(jsonStart);
    const formatted = tryFormatJsonBody(tail);
    if (formatted !== null) {
      return { text: appendTrunc(`${prefix}\n${formatted}`), lang: "json", truncated };
    }
  }

  return { text: original, lang: "text", truncated };
}

const REDACTED_SUB_RE = /(\*\*\*REDACTED\*\*\*|\[PII_[A-Z0-9_]+\])/g;

function pushStringWithRedactions(tokens: JsonToken[], str: string, baseType: "key" | "string") {
  REDACTED_SUB_RE.lastIndex = 0;
  let lastIdx = 0;
  let m: RegExpExecArray | null = null;
  while ((m = REDACTED_SUB_RE.exec(str)) !== null) {
    if (m.index > lastIdx) {
      tokens.push({ type: baseType, value: str.slice(lastIdx, m.index) });
    }
    tokens.push({ type: "redacted", value: m[0] });
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < str.length) {
    tokens.push({ type: baseType, value: str.slice(lastIdx) });
  }
}

/**
 * Pure JSON syntax tokenizer (no dangerouslySetInnerHTML) supporting truncated JSON,
 * `***REDACTED***`, `[PII_...]`, and `...[truncated]`.
 */
export function tokenizeJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  const len = text.length;
  let i = 0;

  while (i < len) {
    // Truncated marker
    if (text.startsWith(TRUNCATED_MARKER, i)) {
      tokens.push({ type: "truncated", value: TRUNCATED_MARKER });
      i += TRUNCATED_MARKER.length;
      continue;
    }

    const ch = text[i];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      let j = i + 1;
      while (j < len && (text[j] === " " || text[j] === "\t" || text[j] === "\n" || text[j] === "\r")) {
        j += 1;
      }
      tokens.push({ type: "plain", value: text.slice(i, j) });
      i = j;
      continue;
    }

    // String (double or single quote for Python dict previews)
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let j = i + 1;
      let escaped = false;
      while (j < len) {
        const c = text[j];
        if (escaped) {
          escaped = false;
        } else if (c === "\\") {
          escaped = true;
        } else if (c === quote) {
          j += 1;
          break;
        }
        j += 1;
      }
      const rawStr = text.slice(i, j);
      // Look ahead skipping spaces to check if this string is an object key
      let k = j;
      while (k < len && (text[k] === " " || text[k] === "\t")) {
        k += 1;
      }
      const isKey = k < len && text[k] === ":";
      pushStringWithRedactions(tokens, rawStr, isKey ? "key" : "string");
      i = j;
      continue;
    }

    // Punctuation
    if (ch === "{" || ch === "}" || ch === "[" || ch === "]" || ch === ":" || ch === ",") {
      tokens.push({ type: "punct", value: ch });
      i += 1;
      continue;
    }

    // Bare ***REDACTED*** or [PII_...]
    if (text.startsWith("***REDACTED***", i)) {
      tokens.push({ type: "redacted", value: "***REDACTED***" });
      i += "***REDACTED***".length;
      continue;
    }

    // Numbers
    if (ch === "-" || (ch >= "0" && ch <= "9")) {
      const numMatch = text.slice(i).match(/^-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
      if (numMatch) {
        tokens.push({ type: "number", value: numMatch[0] });
        i += numMatch[0].length;
        continue;
      }
    }

    // Keywords (JSON + Python repr)
    const kwMatch = text.slice(i).match(/^(?:true|false|null|True|False|None)\b/);
    if (kwMatch) {
      tokens.push({ type: "keyword", value: kwMatch[0] });
      i += kwMatch[0].length;
      continue;
    }

    // Fallback plain chunk up to next special character
    let j = i + 1;
    while (
      j < len &&
      text[j] !== '"' &&
      text[j] !== "'" &&
      text[j] !== "{" &&
      text[j] !== "}" &&
      text[j] !== "[" &&
      text[j] !== "]" &&
      text[j] !== ":" &&
      text[j] !== "," &&
      text[j] !== "\n" &&
      text[j] !== " " &&
      text[j] !== "\t" &&
      text[j] !== "*"
    ) {
      j += 1;
    }
    tokens.push({ type: "plain", value: text.slice(i, j) });
    i = j;
  }

  return tokens;
}

export const JSON_TOKEN_COLOR: Record<JsonTokenType, string> = {
  key: "#7DD3FC",
  string: "#86EFAC",
  number: "#FCD34D",
  keyword: "#C4B5FD",
  punct: "#94A3B8",
  redacted: "#FDA4AF",
  truncated: "#FBBF24",
  plain: "#E2E8F0"
};
