import React, { useState } from "react";
import { apiFetch } from "../lib/api";
import { useModules } from "./ModuleContext";
import { NavTarget } from "./moduleRegistry";

interface SearchResults {
  query: string;
  latency_ms: number;
  enabled_modules?: Record<string, boolean>;
  encounters: Array<{ id: number; visit_no: string; dept_name: string; primary_diag_name: string; status: string }>;
  rules: Array<{ id: number; rule_code: string; rule_name: string; severity: string }>;
  wiki_pages: Array<{ id: number; title: string; authority_level: number; status: string }>;
  catalog_items: Array<{ id: number; std_code: string; item_name: string; catalog_type: string }>;
}

export const GlobalSearchModal: React.FC<{
  open: boolean;
  onClose: () => void;
  onNavigate: (target: NavTarget) => void;
}> = ({ open, onClose, onNavigate }) => {
  const { isEnabled } = useModules();
  const [query, setQuery] = useState("");
  const [res, setRes] = useState<SearchResults | null>(null);
  const [err, setErr] = useState("");

  if (!open) return null;

  const runSearch = async (q: string) => {
    setQuery(q);
    if (!q.trim()) {
      setRes(null);
      return;
    }
    setErr("");
    try {
      const data = await apiFetch<SearchResults>(`/api/v1/search?q=${encodeURIComponent(q.trim())}&limit=5`);
      setRes(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "检索失败");
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box" style={{ maxWidth: 620 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <input
            className="input"
            autoFocus
            placeholder="输入患者/住院号、规则、政策条款或标准目录项目（仅检索已开启模块）..."
            value={query}
            onChange={(e) => void runSearch(e.target.value)}
          />
          <button type="button" className="btn" onClick={onClose}>关闭</button>
        </div>
        {err && <div style={{ color: "var(--warn)", fontSize: 12, marginBottom: 8 }}>{err}</div>}
        {res && (
          <div style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ color: "var(--text-muted)", fontSize: 12 }}>
              全局检索耗时：{res.latency_ms} ms（已自动跳过停用模块）
            </div>

            {isEnabled("rules") && (
              <div>
                <strong>合规规则 ({res.rules.length})</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {res.rules.map((r) => (
                    <li
                      key={r.id}
                      style={{ cursor: "pointer", color: "#4F46E5", padding: "2px 0" }}
                      onClick={() => { onClose(); onNavigate({ tab: "rules", subTab: "editor", entityId: r.id }); }}
                    >
                      [{r.rule_code}] {r.rule_name}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {isEnabled("wiki") && (
              <div>
                <strong>医保政策 Wiki ({res.wiki_pages.length})</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {res.wiki_pages.map((w) => (
                    <li
                      key={w.id}
                      style={{ cursor: "pointer", color: "#059669", padding: "2px 0" }}
                      onClick={() => { onClose(); onNavigate({ tab: "wiki", subTab: "pages", entityId: w.id }); }}
                    >
                      [L{w.authority_level}] {w.title}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {isEnabled("catalog") && (
              <div>
                <strong>贯标标准目录 ({res.catalog_items.length})</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {res.catalog_items.map((c) => (
                    <li
                      key={c.id}
                      style={{ cursor: "pointer", color: "#0891B2", padding: "2px 0" }}
                      onClick={() => { onClose(); onNavigate({ tab: "catalog", subTab: "map", keyword: c.item_name }); }}
                    >
                      {c.std_code} · {c.item_name}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {isEnabled("audit") && (
              <div>
                <strong>住院病例 ({res.encounters.length})</strong>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {res.encounters.map((e) => (
                    <li
                      key={e.id}
                      style={{ cursor: "pointer", color: "#2563EB", padding: "2px 0" }}
                      onClick={() => { onClose(); onNavigate({ tab: "audit", subTab: "workbench", entityId: e.id }); }}
                    >
                      {e.visit_no} · {e.dept_name} · {e.primary_diag_name}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
