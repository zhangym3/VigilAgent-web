import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, RefreshCw, Search, ShieldCheck, Trash2, Zap } from "lucide-react";
import {
  HisLibraryOverviewRes,
  HisMetadataDictGroup,
  HisOrgDeptItem,
  HisSourceSummary
} from "./catalogTypes";

const MATRIX_COLS: Array<{ key: string; label: string }> = [
  { key: "drug", label: "药品 (drug)" },
  { key: "charge", label: "诊疗 (charge)" },
  { key: "material", label: "耗材 (material)" },
  { key: "disease", label: "疾病 (ICD-10)" },
  { key: "operation", label: "手术 (ICD-9)" },
  { key: "org_dept", label: "科室 (org_dept)" }
];

const CATALOG_COL_KEYS = ["drug", "charge", "material", "disease", "operation"] as const;

interface HisMatrixWorkspaceProps {
  overview: HisLibraryOverviewRes | null;
  summaries: HisSourceSummary[];
  deptSyncing?: boolean;
  onSyncSource: (dsCode: string) => void;
  onSyncDept?: (dsCode: string) => void;
  onResetSource: (dsCode: string) => void;
}

export const HisMatrixWorkspace: React.FC<HisMatrixWorkspaceProps> = ({
  overview,
  summaries,
  deptSyncing = false,
  onSyncSource,
  onSyncDept,
  onResetSource
}) => {
  const [showUnbound, setShowUnbound] = useState(false);
  const syncStatus = overview?.sync_status;
  const authSources = overview?.prefs.auth_sources || {};
  const conflicts = syncStatus?.conflicts || [];
  const conflictSet = new Set(conflicts.map((c) => c.catalog_type));
  const orgDept = overview?.org_dept;

  const { primaryRows, unboundRows, totalAll } = useMemo(() => {
    const map = new Map<
      string,
      {
        dsCode: string;
        dsName: string;
        dbType: string;
        cursor: string;
        total: number;
        isVirtual: boolean;
        hasCatalogContract: boolean;
        hasAnyBoundSlot: boolean;
        byCat: Record<string, number>;
        slots: Record<string, { bound: boolean; table: string; contract: string; count?: number; conflict?: boolean; inferred?: boolean }>;
        unifiedCatalogContract: { source_table: string; contract_code: string } | null;
      }
    >();

    for (const s of summaries) {
      const isVirtual = s.source_ds_code === "DEFAULT";
      map.set(s.source_ds_code, {
        dsCode: s.source_ds_code,
        dsName: isVirtual ? "系统默认（历史/离线导入 · 无物理连接）" : s.ds_name || s.source_ds_code,
        dbType: "",
        cursor: "",
        total: s.total || 0,
        isVirtual,
        hasCatalogContract: false,
        hasAnyBoundSlot: false,
        byCat: s.by_catalog || {},
        slots: {},
        unifiedCatalogContract: null
      });
    }

    for (const m of syncStatus?.matrix || []) {
      const existing = map.get(m.ds_code) || {
        dsCode: m.ds_code,
        dsName: m.ds_name || m.ds_code,
        dbType: m.db_type || "",
        cursor: "",
        total: 0,
        isVirtual: m.ds_code === "DEFAULT",
        hasCatalogContract: false,
        hasAnyBoundSlot: false,
        byCat: {},
        slots: {},
        unifiedCatalogContract: null
      };
      if (!existing.isVirtual) existing.dsName = m.ds_name || existing.dsName;
      existing.dbType = m.db_type || existing.dbType;
      for (const c of m.contracts || []) {
        if (!existing.cursor && c.cursor_field) existing.cursor = c.cursor_field;
        if (c.contract_code === "item_catalog") {
          existing.unifiedCatalogContract = {
            source_table: c.source_table,
            contract_code: c.contract_code
          };
        }
        for (const ct of c.covered_catalog_types || []) {
          existing.hasAnyBoundSlot = true;
          if ((CATALOG_COL_KEYS as readonly string[]).includes(ct)) {
            existing.hasCatalogContract = true;
          }
          existing.slots[ct] = {
            bound: true,
            table: c.source_table,
            contract: c.contract_code,
            count: existing.byCat[ct],
            conflict: conflictSet.has(ct)
          };
        }
      }
      map.set(m.ds_code, existing);
    }

    for (const row of map.values()) {
      if (!row.unifiedCatalogContract) continue;
      for (const ct of CATALOG_COL_KEYS) {
        if (!row.slots[ct] && (row.byCat[ct] || 0) > 0) {
          row.slots[ct] = {
            bound: true,
            table: row.unifiedCatalogContract.source_table,
            contract: row.unifiedCatalogContract.contract_code,
            count: row.byCat[ct],
            conflict: conflictSet.has(ct),
            inferred: true
          };
        }
      }
    }

    if (orgDept?.configured && orgDept.ds_code) {
      const target = map.get(orgDept.ds_code);
      if (target) {
        target.hasAnyBoundSlot = true;
        target.slots.org_dept = {
          bound: true,
          table: orgDept.source_table,
          contract: "org_dept",
          count: orgDept.total_count
        };
      }
    }

    const all = Array.from(map.values());
    const tAll = all.reduce((acc, r) => acc + r.total, 0);
    const prim = all.filter((r) => r.hasAnyBoundSlot || r.total > 0);
    const unb = all.filter((r) => !r.hasAnyBoundSlot && r.total === 0);
    // Order: physical catalog sources first, then other active/dept sources, then virtual DEFAULT last
    prim.sort((a, b) => {
      if (a.hasCatalogContract !== b.hasCatalogContract) return a.hasCatalogContract ? -1 : 1;
      if (a.isVirtual !== b.isVirtual) return a.isVirtual ? 1 : -1;
      return b.total - a.total;
    });
    return { primaryRows: prim, unboundRows: unb, totalAll: tAll };
  }, [summaries, syncStatus, orgDept, conflictSet]);

  const visibleRows = showUnbound ? [...primaryRows, ...unboundRows] : primaryRows;

  return (
    <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <strong style={{ fontSize: 14.5 }}>数据源 × 码表同步矩阵（一眼看清每个数据源同步哪些码表）</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            兼容合并单表（如中联 bby1）与分表/多源（HIS + SPD + EMR）；拉取同步与清空编码已分离，默认折叠未绑码表的空数据源。
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {conflicts.length > 0 ? (
            <span className="pill pill-amber" style={{ fontSize: 11.5 }}>
              检测到 {conflicts.length} 处跨源大类冲突
            </span>
          ) : (
            <span className="pill pill-green" style={{ fontSize: 11.5 }}>无跨源大类冲突</span>
          )}
          {totalAll > 0 && (
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: "var(--danger)", borderColor: "#FECACA" }}
              onClick={() => onResetSource("__ALL__")}
            >
              <Trash2 size={12} /> 全量清空 ({totalAll.toLocaleString()})
            </button>
          )}
        </div>
      </div>

      <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 8 }}>
        <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ minWidth: 190 }}>数据源 / 游标字段</th>
              {MATRIX_COLS.map((c) => (
                <th key={c.key} style={{ minWidth: 130 }}>{c.label}</th>
              ))}
              <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>整源操作</th>
            </tr>
          </thead>
          <tbody>
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={MATRIX_COLS.length + 2} style={{ textAlign: "center", padding: 28, color: "var(--text-muted)" }}>
                  暂未发现已绑码表或有数据的数据源
                </td>
              </tr>
            ) : (
              visibleRows.map((row) => {
                const canSync = !row.isVirtual && row.hasCatalogContract;
                const canSyncDept = !row.isVirtual && Boolean(row.slots.org_dept?.bound) && Boolean(onSyncDept);
                const canClear = row.total > 0;
                return (
                  <tr key={row.dsCode}>
                    <td style={{ verticalAlign: "top" }}>
                      <div style={{ fontWeight: 700, color: "#0F172A", display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span>{row.dsName}</span>
                        {row.isVirtual && (
                          <span className="pill pill-gray" style={{ fontSize: 10, padding: "0 4px" }}>虚拟桶</span>
                        )}
                      </div>
                      <div style={{ fontFamily: "monospace", fontSize: 11, color: "var(--text-muted)" }}>
                        {row.dsCode}
                        {row.dbType ? ` · ${row.dbType}` : ""}
                      </div>
                      {row.cursor && (
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                          游标：<code>{row.cursor}</code>
                        </div>
                      )}
                      <div className="tabular" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        已落库 {row.total.toLocaleString()} 条
                      </div>
                    </td>
                    {MATRIX_COLS.map((col) => {
                      const sl = row.slots[col.key];
                      const cnt = row.byCat[col.key] || 0;
                      if (!sl || !sl.bound) {
                        if (col.key === "disease" && overview?.prefs.disease_pass_through) {
                          return (
                            <td key={col.key} style={{ verticalAlign: "top" }}>
                              <span className="pill pill-green" style={{ fontSize: 10.5 }}>直通国标</span>
                            </td>
                          );
                        }
                        return (
                          <td key={col.key} style={{ verticalAlign: "top", color: "var(--text-muted)" }}>
                            {cnt > 0 ? (
                              <span className="tabular" style={{ fontSize: 11.5 }}>历史 {cnt.toLocaleString()} 条</span>
                            ) : (
                              "—"
                            )}
                          </td>
                        );
                      }
                      const isAuth = authSources[col.key] === row.dsCode;
                      return (
                        <td key={col.key} style={{ verticalAlign: "top" }}>
                          <div
                            style={{
                              padding: "6px 8px",
                              borderRadius: 6,
                              border: `1px solid ${sl.conflict ? (isAuth ? "#93C5FD" : "#FCD34D") : "#E2E8F0"}`,
                              background: sl.conflict ? (isAuth ? "#EFF6FF" : "#FFFBEB") : "#F8FAFC",
                              display: "flex",
                              flexDirection: "column",
                              gap: 2
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4 }}>
                              <strong style={{ fontFamily: "monospace", fontSize: 11 }}>{sl.table}</strong>
                              {sl.conflict ? (
                                <span className={`pill ${isAuth ? "pill-blue" : "pill-amber"}`} style={{ fontSize: 10, padding: "0 4px" }}>
                                  {isAuth ? "权威" : "冲突"}
                                </span>
                              ) : (
                                <span className="pill pill-green" style={{ fontSize: 10, padding: "0 4px" }}>
                                  {sl.inferred ? "已含" : "已绑"}
                                </span>
                              )}
                            </div>
                            <span style={{ fontFamily: "monospace", fontSize: 10.5, color: "var(--text-muted)" }}>
                              {sl.contract}
                            </span>
                            {typeof sl.count === "number" && (
                              <span className="tabular" style={{ fontSize: 11, fontWeight: 600 }}>
                                {sl.count.toLocaleString()} 条
                              </span>
                            )}
                          </div>
                        </td>
                      );
                    })}
                    <td style={{ textAlign: "right", verticalAlign: "top", whiteSpace: "nowrap" }}>
                      <div style={{ display: "flex", flexDirection: "column", gap: 5, alignItems: "flex-end" }}>
                        {canSync && (
                          <button type="button" className="btn btn-primary btn-sm" onClick={() => onSyncSource(row.dsCode)}>
                            <Zap size={12} /> 拉取同步
                          </button>
                        )}
                        {canSyncDept && (
                          <button
                            type="button"
                            className={`btn btn-sm ${canSync ? "" : "btn-primary"}`}
                            disabled={deptSyncing}
                            onClick={() => onSyncDept!(row.dsCode)}
                          >
                            <RefreshCw size={12} /> {deptSyncing ? "拉取中..." : "拉取科室"}
                          </button>
                        )}
                        {canClear && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ color: "var(--danger)", borderColor: "#FECACA" }}
                            onClick={() => onResetSource(row.dsCode)}
                          >
                            <Trash2 size={12} /> 清空
                          </button>
                        )}
                        {!canSync && !canSyncDept && !canClear && (
                          <span style={{ fontSize: 11, color: "var(--text-muted)" }}>—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {unboundRows.length > 0 && (
        <div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ color: "var(--text-muted)" }}
            onClick={() => setShowUnbound((v) => !v)}
          >
            {showUnbound ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {showUnbound
              ? `收起其余 ${unboundRows.length} 个未绑码表的数据源`
              : `展开其余 ${unboundRows.length} 个未绑码表的数据源 ▾`}
          </button>
        </div>
      )}
    </div>
  );
};

interface HisOrgDeptViewProps {
  orgDept: HisLibraryOverviewRes["org_dept"] | undefined;
  syncing: boolean;
  onSyncDept: () => void;
}

export const HisOrgDeptView: React.FC<HisOrgDeptViewProps> = ({ orgDept, syncing, onSyncDept }) => {
  const [kw, setKw] = useState("");
  const items: HisOrgDeptItem[] = useMemo(() => {
    const raw = orgDept?.items || [];
    const q = kw.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter((d) =>
      `${d.dept_code} ${d.dept_name} ${d.his_dept_code || ""} ${d.dept_type}`.toLowerCase().includes(q)
    );
  }, [orgDept, kw]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="card" style={{ padding: 14, display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <strong style={{ fontSize: 14.5 }}>院内科室字典（org_dept）</strong>
            <span className={`pill ${orgDept?.configured ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
              {orgDept?.configured ? `契约就绪 · ${orgDept.ds_code}.${orgDept.source_table}` : "契约待绑定：org_dept"}
            </span>
          </div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
            独立于 <code>item_mapping</code> 计费对码表；共 {orgDept?.total_count ?? 0} 个科室（已绑定 HIS 编码 {orgDept?.mapped_count ?? 0} 个）。
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={syncing || !orgDept?.configured}
          onClick={onSyncDept}
        >
          <RefreshCw size={13} /> {syncing ? "拉取中..." : "重新拉取 org_dept"}
        </button>
      </div>

      <div className="card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <Search size={14} color="#64748B" />
          <input
            className="input"
            style={{ width: 260, fontSize: 12.5 }}
            value={kw}
            onChange={(e) => setKw(e.target.value)}
            placeholder="过滤科室编码 / 名称 / HIS映射码..."
          />
          <span className="tabular" style={{ fontSize: 12, color: "var(--text-muted)" }}>
            显示 {items.length} 个科室
          </span>
        </div>

        <div style={{ overflowX: "auto", border: "1px solid #E2E8F0", borderRadius: 8 }}>
          <table className="hub-ledger-table" style={{ width: "100%", fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>科室编码</th>
                <th>科室名称</th>
                <th>科室类型</th>
                <th>HIS 映射码 (his_dept_code)</th>
                <th>状态</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: "center", padding: 26, color: "var(--text-muted)" }}>
                    暂无科室记录，绑定 <code>org_dept</code> 契约后可一键拉取
                  </td>
                </tr>
              ) : (
                items.map((d) => (
                  <tr key={d.id}>
                    <td style={{ fontFamily: "monospace", fontWeight: 600 }}>{d.dept_code}</td>
                    <td><strong>{d.dept_name}</strong></td>
                    <td><span className="pill pill-gray" style={{ fontSize: 11 }}>{d.dept_type || "clinical"}</span></td>
                    <td style={{ fontFamily: "monospace", color: d.his_dept_code ? "var(--primary)" : "var(--text-muted)" }}>
                      {d.his_dept_code || "待映射"}
                    </td>
                    <td>
                      <span className={`pill ${d.status === "active" ? "pill-green" : "pill-amber"}`} style={{ fontSize: 11 }}>
                        {d.status === "active" ? "启用" : d.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export const HisMetadataDictView: React.FC<{ dicts: HisMetadataDictGroup[] }> = ({ dicts }) => (
  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
    <div className="card" style={{ padding: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14.5 }}>业务基础值域字典（跨医院标准枚举 ↔ 本院原始值）</strong>
        <span className="pill pill-green" style={{ fontSize: 11 }}>平台统一标准值</span>
      </div>
      <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
        以下枚举值跨医院统一，各院仅在契约字段上完成原始值映射，不混入 <code>item_mapping</code> 收费编码库。
      </div>
    </div>

    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 12 }}>
      {dicts.map((d) => (
        <div key={d.key} className="card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <strong style={{ fontSize: 13 }}>{d.name}</strong>
            <span className={`pill ${d.configured ? "pill-green" : "pill-gray"}`} style={{ fontFamily: "monospace", fontSize: 10.5 }}>
              {d.configured ? `${d.source_table}.${d.source_column}` : `${d.contract_code}.${d.field}`}
            </span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {d.pairs.map((p) => (
              <div
                key={p.std}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 6,
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: "#F8FAFC",
                  fontSize: 12
                }}
              >
                <strong style={{ color: "#0F172A" }}>{p.std}</strong>
                <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                  <span style={{ color: "var(--text-muted)" }}>←</span>
                  {p.raw.map((rv) => (
                    <span
                      key={rv}
                      style={{
                        fontFamily: "monospace",
                        fontSize: 11,
                        padding: "1px 6px",
                        borderRadius: 4,
                        background: "#FFFFFF",
                        border: "1px solid #CBD5E1"
                      }}
                    >
                      {rv}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);

interface HisSharedStrategyViewProps {
  overview: HisLibraryOverviewRes | null;
  saving: boolean;
  onChangeMode: (mode: "independent" | "inherit_parent") => void;
}

export const HisSharedStrategyView: React.FC<HisSharedStrategyViewProps> = ({
  overview,
  saving,
  onChangeMode
}) => {
  const mode = overview?.prefs.shared_his_mode || "independent";
  const consortium = overview?.consortium;
  const isInd = mode === "independent";

  return (
    <div className="card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <strong style={{ fontSize: 14.5 }}>跨医院基础编码共享与复用策略</strong>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            严格区分「全网 / 医共体只读标准底座」与「各院私有 HIS 编码库」，避免串码污染。
          </div>
        </div>
        <div className="va-seg">
          <button
            type="button"
            disabled={saving}
            className={`va-seg-btn ${isInd ? "active" : ""}`}
            onClick={() => onChangeMode("independent")}
          >
            独立 HIS 医院模式
          </button>
          <button
            type="button"
            disabled={saving}
            className={`va-seg-btn ${!isInd ? "active" : ""}`}
            onClick={() => onChangeMode("inherit_parent")}
          >
            集团 / 云HIS 共享模式
          </button>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 12 }}>
        <div
          style={{
            padding: 14,
            borderRadius: 10,
            background: "#F0FDF4",
            border: "1px solid #BBF7D0",
            fontSize: 12.5,
            display: "flex",
            flexDirection: "column",
            gap: 6
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, color: "#166534" }}>
            <ShieldCheck size={16} />
            <span>第 1 层：全网 / 医共体共享底座（只读继承）</span>
          </div>
          <div style={{ color: "#15803D" }}>
            当前标准库归属租户：<strong style={{ fontFamily: "monospace" }}>{consortium?.std_catalog_owner || "DEFAULT"}</strong>
            {consortium?.parent_org_code ? `（牵头院：${consortium.parent_org_code}）` : "（本院自主维护）"}
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, color: "#166534", lineHeight: 1.7 }}>
            <li>国家标准编码库（<code>std_item</code>：药 / 诊 / 材 / ICD）</li>
            <li>目录大类树（<code>std_category</code>）</li>
            <li>省标 / 国标双轨桥（<code>std_code_bridge</code>）</li>
            <li>规则特殊分组与除外耗材清单</li>
          </ul>
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: 10,
            background: "#EFF6FF",
            border: "1px solid #BFDBFE",
            fontSize: 12.5,
            display: "flex",
            flexDirection: "column",
            gap: 8
          }}
        >
          <strong style={{ color: "#1E40AF" }}>
            第 2 层：本院 HIS 编码库策略（当前：{isInd ? "独立隔离 + L2.5 黄金复用" : "共享总院云HIS"}）
          </strong>
          <div style={{ color: "#1E3A8A", lineHeight: 1.6 }}>
            {isInd
              ? "本院维护独立的 item_mapping；一键同步时自动按 L1 国码精确 → L2 前缀 → L2.5 牵头院黄金对码（consortium_golden）批量复用经验。"
              : "适用于集团多院区或紧密型医共体共用同一套云 HIS（院内码完全一致），分院优先对齐牵头总院已确认编码，仅存差异项。"}
          </div>
          <div style={{ padding: 10, borderRadius: 8, background: "#FFFFFF", border: "1px solid #DBEAFE" }}>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>牵头院可复用黄金对码（consortium_golden）</div>
            <strong className="tabular" style={{ fontSize: 18, color: "var(--primary)" }}>
              {(consortium?.golden_mapping_count ?? 0).toLocaleString()} 条
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
};
