import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Building2, ChevronDown, Search, X } from "lucide-react";
import { apiFetch } from "../lib/api";

export interface OrgDeptOption {
  id: number;
  parent_id: number | null;
  dept_code: string;
  dept_name: string;
  dept_type: string;
  his_dept_code?: string | null;
  sort_order?: number;
  children?: OrgDeptOption[];
}

export interface FlatOrgDeptRow {
  dept: OrgDeptOption;
  depth: number;
  pathLabel: string;
  effectiveCode: string;
}

const DEPT_TYPE_META: Record<string, { label: string; bg: string; color: string }> = {
  hospital: { label: "总院", bg: "#EEF2FF", color: "#4338CA" },
  campus: { label: "院区", bg: "#F0F9FF", color: "#0369A1" },
  admin: { label: "职能", bg: "#F1F5F9", color: "#475569" },
  clinical: { label: "临床", bg: "#ECFDF5", color: "#047857" },
  nursing: { label: "护理", bg: "#FFFBEB", color: "#B45309" }
};

let _cachedTree: OrgDeptOption[] | null = null;
let _inflightReq: Promise<OrgDeptOption[]> | null = null;
const _listeners = new Set<(tree: OrgDeptOption[]) => void>();

function _flattenTree(nodes: OrgDeptOption[], depth = 0, prefix = ""): FlatOrgDeptRow[] {
  const out: FlatOrgDeptRow[] = [];
  for (const n of nodes) {
    const pathLabel = prefix ? `${prefix} / ${n.dept_name}` : n.dept_name;
    const effectiveCode = (n.his_dept_code || n.dept_code || "").trim();
    out.push({ dept: n, depth, pathLabel, effectiveCode });
    if (Array.isArray(n.children) && n.children.length > 0) {
      out.push(..._flattenTree(n.children, depth + 1, pathLabel));
    }
  }
  return out;
}

function _buildByCodeMap(flatRows: FlatOrgDeptRow[]): Map<string, OrgDeptOption> {
  const map = new Map<string, OrgDeptOption>();
  for (const row of flatRows) {
    const d = row.dept;
    const keys = [d.dept_code, d.his_dept_code || ""].filter(Boolean);
    for (const k of keys) {
      const trimmed = k.trim();
      if (!trimmed) continue;
      if (!map.has(trimmed)) map.set(trimmed, d);
      const upper = trimmed.toUpperCase();
      if (!map.has(upper)) map.set(upper, d);
    }
  }
  return map;
}

async function _fetchDeptOptions(force = false): Promise<OrgDeptOption[]> {
  if (!force && _cachedTree !== null) return _cachedTree;
  if (_inflightReq) return _inflightReq;
  _inflightReq = apiFetch<{ tree?: OrgDeptOption[]; items?: OrgDeptOption[] }>("/api/v1/iam/depts/options")
    .then((res) => {
      const tree = Array.isArray(res?.tree) ? res.tree : [];
      _cachedTree = tree;
      for (const fn of _listeners) fn(tree);
      return tree;
    })
    .catch(() => {
      const empty: OrgDeptOption[] = [];
      return empty;
    })
    .finally(() => {
      _inflightReq = null;
    });
  return _inflightReq;
}

export function invalidateOrgDeptOptionsCache(): void {
  _cachedTree = null;
}

export function useOrgDeptOptions() {
  const [tree, setTree] = useState<OrgDeptOption[]>(() => _cachedTree || []);
  const [loading, setLoading] = useState<boolean>(() => _cachedTree === null);

  useEffect(() => {
    let active = true;
    const listener = (next: OrgDeptOption[]) => {
      if (active) {
        setTree(next);
        setLoading(false);
      }
    };
    _listeners.add(listener);
    if (_cachedTree === null) {
      setLoading(true);
      void _fetchDeptOptions(false).then((next) => {
        if (active) {
          setTree(next);
          setLoading(false);
        }
      });
    } else {
      setTree(_cachedTree);
      setLoading(false);
    }
    return () => {
      active = false;
      _listeners.delete(listener);
    };
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    const next = await _fetchDeptOptions(true);
    setTree(next);
    setLoading(false);
  }, []);

  const flatRows = useMemo(() => _flattenTree(tree), [tree]);
  const byCodeMap = useMemo(() => _buildByCodeMap(flatRows), [flatRows]);

  return { tree, flatRows, byCodeMap, loading, refresh };
}

export function formatDeptLabel(code: string, byCodeMap: Map<string, OrgDeptOption>): string {
  const raw = (code || "").trim();
  if (!raw) return "";
  const hit = byCodeMap.get(raw) || byCodeMap.get(raw.toUpperCase());
  if (!hit) return raw;
  const displayCode = (hit.his_dept_code || hit.dept_code || raw).trim();
  return `${hit.dept_name} (${displayCode})`;
}

export interface DeptCodePickerProps {
  value: string;
  onChange: (code: string) => void;
  onSelectAndCommit?: (code: string) => void;
  placeholder?: string;
  allowClear?: boolean;
  clearLabel?: string;
  compact?: boolean;
  width?: number | string;
  disabled?: boolean;
}

export const DeptCodePicker: React.FC<DeptCodePickerProps> = ({
  value,
  onChange,
  onSelectAndCommit,
  placeholder = "选择或输入科室...",
  allowClear = true,
  clearLabel = "全院通用",
  compact = false,
  width,
  disabled = false
}) => {
  const { flatRows, byCodeMap, loading } = useOrgDeptOptions();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [dropdownPos, setDropdownPos] = useState<{
    top: number;
    left: number;
    minWidth: number;
    maxHeight: number;
  } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const updateDropdownPosition = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const gap = 4;
    const desiredWidth = Math.max(270, rect.width);
    const maxViewportLeft = Math.max(8, window.innerWidth - 270 - 8);
    const left = Math.max(8, Math.min(rect.left, maxViewportLeft));
    const spaceBelow = window.innerHeight - rect.bottom - gap - 8;
    const spaceAbove = rect.top - gap - 8;
    if (spaceBelow < 180 && spaceAbove > spaceBelow) {
      const maxHeight = Math.max(120, Math.min(280, spaceAbove));
      setDropdownPos({
        top: Math.max(8, rect.top - gap - maxHeight),
        left,
        minWidth: desiredWidth,
        maxHeight
      });
    } else {
      const maxHeight = Math.max(120, Math.min(280, spaceBelow));
      setDropdownPos({
        top: rect.bottom + gap,
        left,
        minWidth: desiredWidth,
        maxHeight
      });
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setDropdownPos(null);
      return;
    }
    updateDropdownPosition();
    const onOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!dropdownRef.current || !dropdownRef.current.contains(target))
      ) {
        setOpen(false);
        setSearch("");
      }
    };
    const onReposition = () => updateDropdownPosition();
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("scroll", onReposition, true);
    window.addEventListener("resize", onReposition);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("scroll", onReposition, true);
      window.removeEventListener("resize", onReposition);
    };
  }, [open, updateDropdownPosition]);

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return flatRows;
    return flatRows.filter((row) => {
      const d = row.dept;
      return (
        (d.dept_name || "").toLowerCase().includes(kw) ||
        (d.dept_code || "").toLowerCase().includes(kw) ||
        (d.his_dept_code || "").toLowerCase().includes(kw)
      );
    });
  }, [flatRows, search]);

  const matched = useMemo(() => {
    const raw = (value || "").trim();
    if (!raw) return undefined;
    return byCodeMap.get(raw) || byCodeMap.get(raw.toUpperCase());
  }, [value, byCodeMap]);

  const commit = (code: string) => {
    const trimmed = code.trim();
    onChange(trimmed);
    if (onSelectAndCommit) onSelectAndCommit(trimmed);
    setOpen(false);
    setSearch("");
  };

  const displayValue = open
    ? search
    : value
      ? matched
        ? `${matched.dept_name} (${value})`
        : value
      : "";

  return (
    <div
      ref={containerRef}
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        width: width ?? (compact ? "100%" : 190),
        minWidth: compact ? 130 : 140
      }}
    >
      <div style={{ position: "relative", width: "100%", display: "flex", alignItems: "center" }}>
        <input
          className="input"
          disabled={disabled}
          value={displayValue}
          placeholder={value && matched ? `${matched.dept_name} (${value})` : placeholder}
          onFocus={() => {
            if (!disabled) {
              setOpen(true);
              setSearch(value);
            }
          }}
          onChange={(e) => {
            const next = e.target.value;
            setSearch(next);
            if (!open) setOpen(true);
            if (!onSelectAndCommit) {
              // Keep controlled inputs responsive only on clear or explicit selection
              if (next === "") onChange("");
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(search);
            } else if (e.key === "Escape") {
              setOpen(false);
              setSearch("");
            }
          }}
          style={{
            width: "100%",
            height: compact ? 25 : 30,
            fontSize: compact ? 11.5 : 12,
            paddingLeft: compact ? 6 : 8,
            paddingRight: value && allowClear ? 40 : 22,
            textOverflow: "ellipsis"
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 4,
            display: "flex",
            alignItems: "center",
            gap: 2
          }}
        >
          {value && allowClear && !disabled && (
            <button
              type="button"
              title="清空"
              onMouseDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                commit("");
              }}
              style={{
                border: 0,
                background: "transparent",
                color: "#94A3B8",
                cursor: "pointer",
                padding: 1,
                display: "inline-flex"
              }}
            >
              <X size={compact ? 11 : 12} />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            disabled={disabled}
            onMouseDown={(e) => {
              e.preventDefault();
              if (!disabled) {
                setOpen((prev) => {
                  const next = !prev;
                  if (next) setSearch("");
                  return next;
                });
              }
            }}
            style={{
              border: 0,
              background: "transparent",
              color: "#64748B",
              cursor: disabled ? "default" : "pointer",
              padding: 1,
              display: "inline-flex"
            }}
          >
            <ChevronDown size={compact ? 12 : 13} />
          </button>
        </div>
      </div>

      {open && !disabled && dropdownPos &&
        createPortal(
          <div
            ref={dropdownRef}
            className="card"
            style={{
              position: "fixed",
              top: dropdownPos.top,
              left: dropdownPos.left,
              minWidth: dropdownPos.minWidth,
              width: "max-content",
              maxWidth: Math.min(360, window.innerWidth - 16),
              maxHeight: dropdownPos.maxHeight,
              overflowY: "auto",
              zIndex: 1200,
              padding: 6,
              boxShadow: "0 10px 28px rgba(15, 23, 42, 0.14)",
              border: "1px solid #CBD5E1",
              background: "#FFFFFF"
            }}
          >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "3px 6px 5px",
              borderBottom: "1px solid #F1F5F9",
              fontSize: 11,
              color: "#64748B"
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Building2 size={11} /> 组织中心科室树
            </span>
            <span>{loading ? "加载中..." : `${filtered.length} 项`}</span>
          </div>

          {allowClear && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commit("");
              }}
              style={{
                width: "100%",
                textAlign: "left",
                border: 0,
                background: !value ? "#EFF6FF" : "transparent",
                color: !value ? "#1D4ED8" : "#475569",
                borderRadius: 5,
                padding: "5px 8px",
                fontSize: 12,
                cursor: "pointer",
                marginTop: 2
              }}
            >
              {clearLabel}（清空科室限制）
            </button>
          )}

          {search.trim() && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                commit(search.trim());
              }}
              style={{
                width: "100%",
                textAlign: "left",
                border: "1px dashed #CBD5E1",
                background: "#F8FAFC",
                color: "#0F172A",
                borderRadius: 5,
                padding: "5px 8px",
                fontSize: 11.5,
                cursor: "pointer",
                marginTop: 3,
                display: "flex",
                alignItems: "center",
                gap: 5
              }}
            >
              <Search size={11} color="#64748B" />
              <span>
                直接使用手工编码：<strong style={{ fontFamily: "ui-monospace, monospace" }}>{search.trim()}</strong>
              </span>
            </button>
          )}

          <div style={{ display: "flex", flexDirection: "column", gap: 1, marginTop: 3 }}>
            {filtered.map((row) => {
              const d = row.dept;
              const meta = DEPT_TYPE_META[d.dept_type] || { label: d.dept_type, bg: "#F1F5F9", color: "#475569" };
              const isSel =
                value &&
                (value.toUpperCase() === row.effectiveCode.toUpperCase() ||
                  value.toUpperCase() === d.dept_code.toUpperCase());
              return (
                <button
                  key={d.id}
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    commit(row.effectiveCode);
                  }}
                  title={row.pathLabel}
                  style={{
                    width: "100%",
                    textAlign: "left",
                    border: 0,
                    background: isSel ? "#EFF6FF" : "transparent",
                    borderRadius: 5,
                    padding: "5px 8px",
                    paddingLeft: 8 + (search.trim() ? 0 : row.depth * 14),
                    fontSize: 12,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, minWidth: 0 }}>
                    <span
                      style={{
                        fontSize: 10,
                        padding: "1px 5px",
                        borderRadius: 4,
                        background: meta.bg,
                        color: meta.color,
                        flexShrink: 0,
                        fontWeight: 600
                      }}
                    >
                      {meta.label}
                    </span>
                    <span
                      style={{
                        color: isSel ? "#1D4ED8" : "#0F172A",
                        fontWeight: isSel ? 600 : 400,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis"
                      }}
                    >
                      {d.dept_name}
                    </span>
                  </span>
                  <span
                    style={{
                      fontFamily: "ui-monospace, Consolas, monospace",
                      fontSize: 10.5,
                      color: "#64748B",
                      flexShrink: 0
                    }}
                  >
                    {row.effectiveCode}
                  </span>
                </button>
              );
            })}
            {!loading && filtered.length === 0 && (
              <div style={{ padding: "10px 8px", fontSize: 11.5, color: "#94A3B8", textAlign: "center" }}>
                无匹配科室，可按回车直接使用手工编码
              </div>
            )}
          </div>
        </div>,
          document.body
        )}
    </div>
  );
};
