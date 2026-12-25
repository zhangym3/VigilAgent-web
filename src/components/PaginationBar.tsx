import React from "react";

export interface PaginationBarProps {
  total: number;
  page: number;
  pageSize: number;
  pageSizeOptions?: number[];
  compact?: boolean;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange?: (nextSize: number) => void;
}

export const PaginationBar: React.FC<PaginationBarProps> = ({
  total,
  page,
  pageSize,
  pageSizeOptions = [10, 20, 30, 50, 100],
  compact = false,
  onPageChange,
  onPageSizeChange
}) => {
  const safePageSize = Math.max(1, pageSize || 10);
  const totalPages = Math.max(1, Math.ceil(total / safePageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);

  if (compact) {
    return (
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 6,
          padding: "8px 4px 2px",
          borderTop: "1px solid var(--border-soft)",
          marginTop: 8,
          fontSize: 12,
          color: "var(--text-muted)"
        }}
      >
        <span className="tabular">共 {total} 条</span>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 7px", fontSize: 11.5 }}
            disabled={safePage <= 1}
            onClick={() => onPageChange(safePage - 1)}
          >
            上一页
          </button>
          <span className="tabular" style={{ padding: "0 4px", fontSize: 11.5, color: "var(--text-main)" }}>
            {safePage}/{totalPages}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ padding: "2px 7px", fontSize: 11.5 }}
            disabled={safePage >= totalPages}
            onClick={() => onPageChange(safePage + 1)}
          >
            下一页
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 10,
        paddingTop: 10,
        marginTop: 10,
        borderTop: "1px solid var(--border-soft)",
        fontSize: 12,
        color: "var(--text-muted)"
      }}
    >
      <div className="tabular">
        共 <strong>{total}</strong> 条 · 第 <strong>{safePage}</strong> / {totalPages} 页
      </div>

      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        {onPageSizeChange && (
          <select
            className="select"
            style={{ width: 96, padding: "4px 6px", fontSize: 12 }}
            value={safePageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value) || safePageSize)}
          >
            {pageSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n} 条/页
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(1)}
        >
          首页
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
        >
          上一页
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
        >
          下一页
        </button>
        <button
          type="button"
          className="btn btn-sm"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(totalPages)}
        >
          末页
        </button>
      </div>
    </div>
  );
};
