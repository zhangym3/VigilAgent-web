import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  Plus,
  Sparkles,
  Trash2,
  Wand2
} from "lucide-react";
import {
  ContractFilterRule,
  ContractItemResp,
  DatasetFormState,
  DatasourceItem,
  defaultBillingCalcSpec,
  DomainSchemaMeta,
  MacroItem,
  MappingFilterRule
} from "../hisBridgeTypes";
import {
  BILLING_ITEM_SCOPE_GROUPS,
  BILLING_TIME_WINDOWS,
  BILLING_TOGGLE_OPTIONS
} from "./billingMeta";

interface IntrospectTable {
  schema_name: string;
  table_name: string;
  full_name: string;
  table_type: string;
}

interface IntrospectColumn {
  column_name: string;
  data_type: string;
  is_nullable: string;
  comment: string;
}

interface StepQueryLogicProps {
  form: DatasetFormState;
  busy: boolean;
  datasources: DatasourceItem[];
  contracts: ContractItemResp[];
  macros: MacroItem[];
  activeDomainMeta: DomainSchemaMeta | null;
  tables: IntrospectTable[];
  columns: IntrospectColumn[];
  tableKw: string;
  introspectErr: string;
  contractParamTypes: Record<string, string>;
  legacyMappingOpen: boolean;
  compiledPreviewOpen: boolean;
  onChange: React.Dispatch<React.SetStateAction<DatasetFormState>>;
  onSwitchMode: (mode: "legacy_macro" | "table_mapping") => void;
  onContractSelect: (code: string) => void;
  onCompileContract: () => Promise<unknown>;
  onCompileMapping: () => Promise<unknown>;
  onTableKwChange: (kw: string) => void;
  onIntrospectTables: () => Promise<void>;
  onIntrospectColumns: () => Promise<void>;
  onSeedCanonicalFields: () => void;
  onToggleLegacyMapping: (open: boolean) => void;
  onToggleCompiledPreview: (open: boolean) => void;
  onExtractSqlParams: () => void;
  onPreviewMacroExpand: () => Promise<void>;
  onInsertMacroAtCursor: (token: string, el: HTMLTextAreaElement | null) => void;
  onOpenContracts?: () => void;
}

export const StepQueryLogic: React.FC<StepQueryLogicProps> = ({
  form,
  busy,
  datasources,
  contracts,
  macros,
  activeDomainMeta,
  tables,
  columns,
  tableKw,
  introspectErr,
  contractParamTypes,
  legacyMappingOpen,
  compiledPreviewOpen,
  onChange,
  onSwitchMode,
  onContractSelect,
  onCompileContract,
  onCompileMapping,
  onTableKwChange,
  onIntrospectTables,
  onIntrospectColumns,
  onSeedCanonicalFields,
  onToggleLegacyMapping,
  onToggleCompiledPreview,
  onExtractSqlParams,
  onPreviewMacroExpand,
  onInsertMacroAtCursor,
  onOpenContracts
}) => {
  const [metaTableOpen, setMetaTableOpen] = useState(false);
  const [macroInsertVar, setMacroInsertVar] = useState("");
  const sqlRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedContract = useMemo(
    () => contracts.find((c) => c.contract_code === form.contract_code) || null,
    [contracts, form.contract_code]
  );
  const isBillingContract =
    form.contract_code === "charge_item_ip" || form.contract_code === "charge_item_op";

  const hasSavedContract = Boolean(form.contract_config?.contract_code || form.contract_code);
  const hasSavedMacro = Boolean(
    form.macro_config?.sql_template ||
      form.has_legacy_backup ||
      (form.intake_mode === "legacy_macro" && form.sql_template)
  );

  const activeDsLabel = useMemo(() => {
    const code = selectedContract?.ds_code || form.ds_code;
    if (!code) return "未绑定";
    if (code === "LOCAL_VIGIL") return "平台本库 (vigilagent)";
    const hit = datasources.find((d) => d.ds_code === code);
    return hit ? `${hit.ds_name} (${hit.db_type})` : code;
  }, [selectedContract, form.ds_code, datasources]);

  const activeOutputFields = useMemo(() => {
    if (!selectedContract) return [];
    return selectedContract.fields.filter(
      (cf) => form.select_fields.length === 0 || form.select_fields.includes(cf.name)
    );
  }, [selectedContract, form.select_fields]);

  const mappedFieldCount = useMemo(() => {
    if (!selectedContract) return 0;
    return Object.values(selectedContract.mapping?.columns || {}).filter(Boolean).length;
  }, [selectedContract]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Mode selector: Primary Standard Contract vs Secondary Custom Macro SQL */}
      <div className="ds-mode-grid">
        <button
          type="button"
          className={`ds-mode-card ${form.intake_mode === "table_mapping" ? "active" : ""}`}
          onClick={() => onSwitchMode("table_mapping")}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <strong style={{ fontSize: 13.5, color: "var(--text-main)" }}>标准契约模式</strong>
              <span className="pill pill-green" style={{ fontSize: 10.5 }}>
                推荐
              </span>
            </div>
            {form.intake_mode === "table_mapping" ? (
              <span className="pill pill-blue" style={{ fontSize: 10.5 }}>
                当前使用
              </span>
            ) : (
              hasSavedContract && (
                <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                  已保留配置
                </span>
              )
            )}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-sub)", marginTop: 4, lineHeight: 1.45 }}>
            复用「HIS契约与ESB」配好的标准表映射，可视化选条件和输出列，<strong>免写 SQL、跨院通用</strong>。
          </div>
        </button>

        <button
          type="button"
          className={`ds-mode-card secondary ${form.intake_mode === "legacy_macro" ? "active" : ""}`}
          onClick={() => onSwitchMode("legacy_macro")}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <strong style={{ fontSize: 13.5, color: "var(--text-main)" }}>自定义宏 SQL</strong>
              <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                兼容 / 高级
              </span>
            </div>
            {form.intake_mode === "legacy_macro" ? (
              <span className="pill pill-amber" style={{ fontSize: 10.5 }}>
                当前使用
              </span>
            ) : (
              hasSavedMacro && (
                <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                  已保留配置
                </span>
              )
            )}
          </div>
          <div style={{ fontSize: 12, color: "var(--text-sub)", marginTop: 4, lineHeight: 1.45 }}>
            适合复杂跨表关联查询，或维护历史 <code>&amp;&amp;宏&amp;&amp;</code> 只读 SQL 模板（需自行维护参数与输出列）。
          </div>
        </button>
      </div>

      {/* ================================================================= */}
      {/* MODE A: STANDARD CONTRACT (推荐)                                   */}
      {/* ================================================================= */}
      {form.intake_mode === "table_mapping" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* A1. Contract Binding Card */}
          <div className="ds-section-card">
            <div className="ds-section-head">
              <div>
                <strong>1. 绑定标准基础契约</strong>
                <div className="ds-section-sub">选定契约后自动继承其数据源、物理表与字段映射关系，保存时自动编译只读 SQL。</div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={busy || !form.contract_code}
                onClick={() => void onCompileContract()}
              >
                <Sparkles size={12} /> 重新编译 SQL
              </button>
            </div>

            <select
              className="select"
              value={form.contract_code}
              onChange={(e) => onContractSelect(e.target.value)}
            >
              <option value="">-- 请选择标准基础契约 --</option>
              <optgroup label="临床核心契约">
                {contracts
                  .filter((c) => c.category === "clinical")
                  .map((c) => (
                    <option key={c.contract_code} value={c.contract_code}>
                      {c.name} ({c.contract_code}) · {c.configured ? `已绑定 ${c.mapping?.source_table}` : "未绑定物理表"}
                    </option>
                  ))}
              </optgroup>
              <optgroup label="组织同步契约">
                {contracts
                  .filter((c) => c.category === "org_sync")
                  .map((c) => (
                    <option key={c.contract_code} value={c.contract_code}>
                      {c.name} ({c.contract_code}) · {c.configured ? `已绑定 ${c.mapping?.source_table}` : "未绑定物理表"}
                    </option>
                  ))}
              </optgroup>
              {contracts.some((c) => c.category !== "clinical" && c.category !== "org_sync") && (
                <optgroup label="自定义扩展契约">
                  {contracts
                    .filter((c) => c.category !== "clinical" && c.category !== "org_sync")
                    .map((c) => (
                      <option key={c.contract_code} value={c.contract_code}>
                        {c.name} ({c.contract_code}) · {c.configured ? `已绑定 ${c.mapping?.source_table}` : "未绑定物理表"}
                      </option>
                    ))}
                </optgroup>
              )}
            </select>

            {selectedContract && (
              <div className="ds-contract-summary">
                <div className="ds-contract-kv">
                  <span className="ds-kv-label">自动继承数据源</span>
                  <strong className="ds-kv-val">{activeDsLabel}</strong>
                </div>
                <div className="ds-contract-kv">
                  <span className="ds-kv-label">映射物理主表</span>
                  <code className="ds-kv-val">{selectedContract.mapping?.source_table || "未配置"}</code>
                </div>
                <div className="ds-contract-kv">
                  <span className="ds-kv-label">推荐索引键</span>
                  <code className="ds-kv-val">
                    {selectedContract.index_keys.length > 0 ? selectedContract.index_keys.join(", ") : "无"}
                  </code>
                </div>
                <div className="ds-contract-kv">
                  <span className="ds-kv-label">字段映射完整度</span>
                  <strong className="ds-kv-val">
                    {mappedFieldCount} / {selectedContract.fields.length} 项（元数据 {selectedContract.metadata_mappings?.length ?? 0}）
                  </strong>
                </div>
              </div>
            )}

            {selectedContract && !selectedContract.configured && (
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 9,
                  background: "#fffbeb",
                  border: "1px solid #fcd34d",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 8,
                  fontSize: 12.5,
                  color: "#92400e"
                }}
              >
                <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <AlertTriangle size={14} />
                  契约「{selectedContract.name}」尚未绑定医院物理表与列名映射，暂时无法编译 SQL。
                </span>
                {onOpenContracts && (
                  <button type="button" className="btn btn-sm" onClick={onOpenContracts}>
                    前往「HIS契约与ESB」配置物理表 <ArrowUpRight size={12} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* A2. Query Filters */}
          {selectedContract && (
            <div className="ds-section-card">
              <div className="ds-section-head">
                <div>
                  <strong>2. 查询过滤条件 ({form.contract_filters.length})</strong>
                  <div className="ds-section-sub">
                    优先按 <code>[索引]</code> 字段过滤避免全表扫描；每行可设为动态「参数」（规则运行时传入）或固定「常量」。
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const mappedCols = Object.keys(selectedContract.mapping?.columns || {});
                    const defField =
                      selectedContract.index_keys[0] || mappedCols[0] || selectedContract.fields[0]?.name || "";
                    onChange((p) => ({
                      ...p,
                      contract_filters: [
                        ...p.contract_filters,
                        {
                          field: defField,
                          op: "=",
                          param: defField,
                          required: true,
                          default_value: "",
                          desc: selectedContract.fields.find((f) => f.name === defField)?.label || defField,
                          is_const: false
                        }
                      ]
                    }));
                  }}
                >
                  <Plus size={12} /> 添加条件
                </button>
              </div>

              {form.contract_filters.length === 0 ? (
                <div className="ds-empty-hint">暂无过滤条件，将查询该契约全表数据（建议至少添加一个索引键条件）。</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {form.contract_filters.map((flt: ContractFilterRule, idx: number) => {
                    const isConst =
                      Boolean(flt.is_const) || (flt.const_value !== undefined && flt.const_value !== null);
                    const constStr = Array.isArray(flt.const_value)
                      ? flt.const_value.join(", ")
                      : String(flt.const_value ?? "");
                    return (
                      <div key={idx} className="ds-filter-row">
                        <select
                          className="select"
                          style={{ padding: "5px 7px", fontSize: 12 }}
                          value={flt.field}
                          onChange={(e) => {
                            const fName = e.target.value;
                            const lbl = selectedContract.fields.find((f) => f.name === fName)?.label || fName;
                            onChange((p) => {
                              const next = [...p.contract_filters];
                              next[idx] = {
                                ...next[idx],
                                field: fName,
                                param: isConst ? "" : next[idx].param || fName,
                                desc: lbl
                              };
                              return { ...p, contract_filters: next };
                            });
                          }}
                        >
                          <option value="">选择契约字段...</option>
                          {selectedContract.fields.map((cf) => {
                            const isMapped = Boolean(selectedContract.mapping?.columns?.[cf.name]);
                            const isIdx = selectedContract.index_keys.includes(cf.name);
                            return (
                              <option
                                key={cf.name}
                                value={cf.name}
                                disabled={selectedContract.configured && !isMapped}
                              >
                                {cf.label} ({cf.name}){isIdx ? " [索引]" : ""}
                                {selectedContract.configured && !isMapped ? " [未映射]" : ""}
                              </option>
                            );
                          })}
                        </select>

                        <select
                          className="select"
                          style={{ padding: "5px 6px", fontSize: 12 }}
                          value={flt.op}
                          onChange={(e) =>
                            onChange((p) => {
                              const next = [...p.contract_filters];
                              next[idx] = { ...next[idx], op: e.target.value };
                              return { ...p, contract_filters: next };
                            })
                          }
                        >
                          {["=", "!=", ">", ">=", "<", "<=", "LIKE", "IN"].map((op) => (
                            <option key={op} value={op}>
                              {op}
                            </option>
                          ))}
                        </select>

                        <button
                          type="button"
                          className={`filter-chip ${isConst ? "active" : ""}`}
                          style={{ fontSize: 11.5, padding: "5px 7px", justifyContent: "center" }}
                          title="切换动态参数或固定常量"
                          onClick={() =>
                            onChange((p) => {
                              const next = [...p.contract_filters];
                              if (isConst) {
                                next[idx] = {
                                  ...next[idx],
                                  is_const: false,
                                  const_value: undefined,
                                  param: next[idx].field || "param",
                                  required: true
                                };
                              } else {
                                next[idx] = {
                                  ...next[idx],
                                  is_const: true,
                                  const_value: next[idx].default_value || "",
                                  param: "",
                                  required: false
                                };
                              }
                              return { ...p, contract_filters: next };
                            })
                          }
                        >
                          {isConst ? "常量" : "参数"}
                        </button>

                        {isConst ? (
                          <input
                            className="input"
                            style={{ padding: "5px 8px", fontSize: 12, gridColumn: "span 2" }}
                            value={constStr}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.contract_filters];
                                next[idx] = { ...next[idx], is_const: true, const_value: e.target.value };
                                return { ...p, contract_filters: next };
                              })
                            }
                            placeholder={flt.op === "IN" ? "逗号分隔多个常量值" : "固定过滤值，如 %白细胞%"}
                          />
                        ) : (
                          <>
                            <input
                              className="input"
                              style={{ padding: "5px 8px", fontSize: 12, fontFamily: "ui-monospace, monospace" }}
                              value={flt.param}
                              onChange={(e) =>
                                onChange((p) => {
                                  const next = [...p.contract_filters];
                                  next[idx] = { ...next[idx], param: e.target.value };
                                  return { ...p, contract_filters: next };
                                })
                              }
                              placeholder="参数名，如 visit_no"
                            />
                            <input
                              className="input"
                              style={{ padding: "5px 8px", fontSize: 12 }}
                              value={flt.default_value || ""}
                              onChange={(e) =>
                                onChange((p) => {
                                  const next = [...p.contract_filters];
                                  next[idx] = { ...next[idx], default_value: e.target.value };
                                  return { ...p, contract_filters: next };
                                })
                              }
                              placeholder="试跑默认测试值"
                            />
                          </>
                        )}

                        <label
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 4,
                            fontSize: 11.5,
                            cursor: isConst ? "not-allowed" : "pointer",
                            opacity: isConst ? 0.4 : 1,
                            whiteSpace: "nowrap"
                          }}
                        >
                          <input
                            type="checkbox"
                            disabled={isConst}
                            checked={!isConst && (flt.required ?? true)}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.contract_filters];
                                next[idx] = { ...next[idx], required: e.target.checked };
                                return { ...p, contract_filters: next };
                              })
                            }
                          />
                          必填
                        </label>

                        <button
                          type="button"
                          className="cat-icon-btn"
                          style={{ color: "var(--danger)" }}
                          title="删除条件"
                          onClick={() =>
                            onChange((p) => ({
                              ...p,
                              contract_filters: p.contract_filters.filter((_, i) => i !== idx)
                            }))
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* A3. Output Fields & Collapsible Metadata Preview */}
          {selectedContract && (
            <div className="ds-section-card">
              <div className="ds-section-head">
                <div>
                  <strong>
                    3. 输出字段（
                    {form.select_fields.length === 0
                      ? `全部 ${activeOutputFields.length} 个已映射字段`
                      : `已选 ${form.select_fields.length} 个字段子集`}
                    ）
                  </strong>
                  <div className="ds-section-sub">输出列名与标准数据项映射自动继承自契约，无需重复配置。</div>
                </div>
                <div className="ds-seg-group">
                  <button
                    type="button"
                    className={`ds-seg-btn ${form.select_fields.length === 0 ? "active" : ""}`}
                    onClick={() => onChange((p) => ({ ...p, select_fields: [] }))}
                  >
                    全部输出
                  </button>
                  <button
                    type="button"
                    className={`ds-seg-btn ${form.select_fields.length > 0 ? "active" : ""}`}
                    onClick={() => {
                      if (form.select_fields.length === 0) {
                        const mapped = Object.entries(selectedContract.mapping?.columns || {})
                          .filter(([, col]) => Boolean(col))
                          .map(([k]) => k);
                        onChange((p) => ({
                          ...p,
                          select_fields: mapped.length > 0 ? mapped : selectedContract.fields.map((f) => f.name)
                        }));
                      }
                    }}
                  >
                    自定义子集
                  </button>
                </div>
              </div>

              {form.select_fields.length > 0 && (
                <div
                  style={{
                    display: "flex",
                    gap: 6,
                    flexWrap: "wrap",
                    padding: "9px 10px",
                    background: "#f8fafc",
                    borderRadius: 8,
                    border: "1px solid var(--border-soft)"
                  }}
                >
                  {selectedContract.fields.map((cf) => {
                    const isMapped =
                      !selectedContract.configured || Boolean(selectedContract.mapping?.columns?.[cf.name]);
                    const checked = form.select_fields.includes(cf.name);
                    return (
                      <label
                        key={cf.name}
                        className={`pill-toggle ${checked ? "active-blue" : ""}`}
                        style={{ opacity: isMapped ? 1 : 0.45 }}
                      >
                        <input
                          type="checkbox"
                          style={{ display: "none" }}
                          disabled={!isMapped}
                          checked={checked}
                          onChange={(e) => {
                            const next = e.target.checked
                              ? [...form.select_fields, cf.name]
                              : form.select_fields.filter((x) => x !== cf.name);
                            onChange((p) => ({ ...p, select_fields: next }));
                          }}
                        />
                        {checked && <Check size={11} />}
                        <span>{cf.label}</span>
                        <code style={{ fontSize: 10.5 }}>{cf.name}</code>
                      </label>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                className="ds-collapse-trigger"
                onClick={() => setMetaTableOpen((v) => !v)}
              >
                {metaTableOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>
                  {metaTableOpen ? "收起" : "查看"}输出字段与标准数据项映射明细（{activeOutputFields.length} 列）
                </span>
              </button>

              {metaTableOpen && (
                <div style={{ maxHeight: 200, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>契约字段</th>
                        <th>物理列</th>
                        <th>标准数据项</th>
                        <th>输出别名</th>
                        <th>转换</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeOutputFields.map((cf) => {
                        const phys = selectedContract.mapping?.columns?.[cf.name] || "-";
                        const metaRule = (selectedContract.metadata_mappings || []).find(
                          (m) => m.field_name === cf.name
                        );
                        return (
                          <tr key={cf.name}>
                            <td>
                              <span>{cf.label}</span>{" "}
                              <code style={{ fontSize: 11, color: "var(--text-muted)" }}>{cf.name}</code>
                            </td>
                            <td>
                              <code style={{ fontSize: 11 }}>{phys}</code>
                            </td>
                            <td>
                              <code style={{ fontSize: 11, color: "var(--primary)" }}>
                                {metaRule?.std_item || cf.std_item || "-"}
                              </code>
                            </td>
                            <td style={{ fontSize: 11.5 }}>{metaRule?.output_alias || cf.name}</td>
                            <td>
                              <span className="pill pill-gray" style={{ fontSize: 10.5 }}>
                                {metaRule?.transform || "none"}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* A4. Billing Aggregation Rules (only for charge_item_ip / charge_item_op) */}
          {selectedContract && isBillingContract && (
            <div className="ds-section-card" style={{ background: "#f0f9ff", borderColor: "#bae6fd" }}>
              <div className="ds-section-head">
                <div>
                  <strong style={{ color: "#0369a1" }}>4. 费用聚合与去重口径</strong>
                  <div className="ds-section-sub" style={{ color: "#0c4a6e" }}>
                    费用明细类契约专用：控制时间窗口、项目归组范围、审核环节与历史去重策略。
                  </div>
                </div>
              </div>

              {(() => {
                const cs = form.calc_spec || defaultBillingCalcSpec();
                const patchSpec = (upd: Partial<typeof cs>) =>
                  onChange((p) => ({
                    ...p,
                    calc_spec: { ...(p.calc_spec || defaultBillingCalcSpec()), ...upd }
                  }));
                return (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 10 }}>
                      <label style={{ fontSize: 12 }}>
                        <div style={{ color: "#0c4a6e", fontWeight: 600, marginBottom: 4 }}>时间窗口</div>
                        <select
                          className="select"
                          style={{ padding: "5px 7px", fontSize: 12 }}
                          value={cs.time_window}
                          onChange={(e) => patchSpec({ time_window: e.target.value })}
                        >
                          {BILLING_TIME_WINDOWS.map((tw) => (
                            <option key={tw.value} value={tw.value} title={tw.hint}>
                              {tw.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label style={{ fontSize: 12 }}>
                        <div style={{ color: "#0c4a6e", fontWeight: 600, marginBottom: 4 }}>项目范围</div>
                        <select
                          className="select"
                          style={{ padding: "5px 7px", fontSize: 12 }}
                          value={cs.item_scope}
                          onChange={(e) => patchSpec({ item_scope: e.target.value })}
                        >
                          {BILLING_ITEM_SCOPE_GROUPS.map((grp) => (
                            <optgroup key={grp.label} label={grp.label}>
                              {grp.options.map((sc) => (
                                <option key={sc.value} value={sc.value}>
                                  {sc.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </label>

                      <label style={{ fontSize: 12 }}>
                        <div style={{ color: "#0c4a6e", fontWeight: 600, marginBottom: 4 }}>监管环节</div>
                        <select
                          className="select"
                          style={{ padding: "5px 7px", fontSize: 12 }}
                          value={cs.monitor_mode}
                          onChange={(e) => patchSpec({ monitor_mode: e.target.value })}
                        >
                          <option value="1">默认 / 在院核查</option>
                          <option value="10">事前审核截断</option>
                        </select>
                      </label>

                      <label style={{ fontSize: 12 }}>
                        <div style={{ color: "#0c4a6e", fontWeight: 600, marginBottom: 4 }}>时间计算基准</div>
                        <select
                          className="select"
                          style={{ padding: "5px 7px", fontSize: 12 }}
                          value={cs.bill_time_basis}
                          onChange={(e) => patchSpec({ bill_time_basis: e.target.value })}
                        >
                          <option value="1">按记账时间</option>
                          <option value="2">按执行时间</option>
                        </select>
                      </label>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                      {BILLING_TOGGLE_OPTIONS.map((opt) => (
                        <label
                          key={opt.key}
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            gap: 7,
                            padding: "7px 9px",
                            background: "rgba(255,255,255,0.72)",
                            border: "1px solid #bae6fd",
                            borderRadius: 8,
                            cursor: "pointer",
                            fontSize: 12
                          }}
                        >
                          <input
                            type="checkbox"
                            style={{ marginTop: 2 }}
                            checked={Boolean(cs[opt.key])}
                            onChange={(e) => patchSpec({ [opt.key]: e.target.checked })}
                          />
                          <div>
                            <div style={{ fontWeight: 600, color: "#0f172a" }}>{opt.label}</div>
                            <div style={{ fontSize: 11, color: "#475569", marginTop: 1 }}>{opt.desc}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>
          )}

          {/* A5. Sorting, Limit & Compiled SQL Preview */}
          {selectedContract && (
            <div className="ds-section-card" style={{ padding: "12px 16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-sub)" }}>排序与上限：</span>
                  <select
                    className="select"
                    style={{ width: 165, padding: "4px 6px", fontSize: 12 }}
                    value={form.contract_order_by?.field || ""}
                    onChange={(e) => {
                      const f = e.target.value;
                      onChange((p) => ({
                        ...p,
                        contract_order_by: f
                          ? { field: f, direction: p.contract_order_by?.direction || "DESC" }
                          : null
                      }));
                    }}
                  >
                    <option value="">默认不排序</option>
                    {selectedContract.fields.map((cf) => (
                      <option key={cf.name} value={cf.name}>
                        {cf.label} ({cf.name})
                      </option>
                    ))}
                  </select>
                  {form.contract_order_by?.field && (
                    <select
                      className="select"
                      style={{ width: 82, padding: "4px 6px", fontSize: 12 }}
                      value={form.contract_order_by.direction}
                      onChange={(e) =>
                        onChange((p) => ({
                          ...p,
                          contract_order_by: p.contract_order_by
                            ? { ...p.contract_order_by, direction: e.target.value === "ASC" ? "ASC" : "DESC" }
                            : null
                        }))
                      }
                    >
                      <option value="DESC">降序</option>
                      <option value="ASC">升序</option>
                    </select>
                  )}
                  <input
                    className="input"
                    type="number"
                    min={1}
                    max={20000}
                    style={{ width: 120, padding: "4px 8px", fontSize: 12 }}
                    value={form.contract_limit_rows ?? ""}
                    onChange={(e) =>
                      onChange((p) => ({
                        ...p,
                        contract_limit_rows: e.target.value ? Number(e.target.value) : null
                      }))
                    }
                    placeholder="行数上限（可选）"
                  />
                </div>

                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onToggleCompiledPreview(!compiledPreviewOpen)}
                >
                  <Code2 size={12} /> {compiledPreviewOpen ? "收起生成 SQL" : "查看生成 SQL"}
                </button>
              </div>

              {compiledPreviewOpen && (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {Object.keys(contractParamTypes).length > 0 && (
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", fontSize: 11.5, alignItems: "center" }}>
                      <span style={{ color: "var(--text-muted)" }}>参数强类型：</span>
                      {Object.entries(contractParamTypes).map(([k, t]) => (
                        <span key={k} className="pill pill-blue" style={{ fontSize: 11 }}>
                          {k}: {t}
                        </span>
                      ))}
                    </div>
                  )}
                  <pre
                    style={{
                      margin: 0,
                      padding: "10px 12px",
                      background: "#0f172a",
                      color: "#e2e8f0",
                      borderRadius: 8,
                      fontSize: 12,
                      overflowX: "auto"
                    }}
                  >
                    {form.sql_template || "（点击右上角「重新编译 SQL」后展示生成的只读 SQL）"}
                  </pre>
                </div>
              )}
            </div>
          )}

          {/* A6. Legacy Single-Table Mapping (collapsed compat section when no contract bound) */}
          {!form.contract_code && (
            <div className="ds-section-card" style={{ padding: "12px 16px" }}>
              <button
                type="button"
                className="ds-collapse-trigger"
                onClick={() => onToggleLegacyMapping(!legacyMappingOpen)}
              >
                {legacyMappingOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                <span>兼容模式：单表直连映射</span>
                <span className="ds-collapse-hint">无需预置契约，直接指定数据源与单张物理表完成列对齐</span>
              </button>

              {legacyMappingOpen && (
                <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 10, borderTop: "1px dashed var(--border)" }}>
                  <label style={{ fontSize: 12.5, maxWidth: 340 }}>
                    <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>
                      所属数据源 <span style={{ color: "var(--danger)" }}>*</span>
                    </div>
                    <select
                      className="select"
                      value={form.ds_code}
                      onChange={(e) => onChange((p) => ({ ...p, ds_code: e.target.value }))}
                    >
                      <option value="LOCAL_VIGIL">平台本库 (vigilagent) (local)</option>
                      {datasources.map((d) => (
                        <option key={d.ds_code} value={d.ds_code}>
                          {d.ds_name} ({d.db_type})
                        </option>
                      ))}
                    </select>
                  </label>

                  <div
                    style={{
                      background: "var(--bg-subtle)",
                      border: "1px solid var(--border-soft)",
                      borderRadius: 9,
                      padding: 10,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8
                    }}
                  >
                    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        className="input"
                        style={{ width: 170, fontSize: 12 }}
                        value={tableKw}
                        onChange={(e) => onTableKwChange(e.target.value)}
                        placeholder="按表名关键字嗅探..."
                      />
                      <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void onIntrospectTables()}>
                        <Database size={12} /> 嗅探库表
                      </button>
                      <div style={{ flex: 1, minWidth: 200 }}>
                        <input
                          className="input"
                          list="introspect-table-list"
                          value={form.mapping_spec.source_table}
                          onChange={(e) =>
                            onChange((p) => ({
                              ...p,
                              mapping_spec: { ...p.mapping_spec, source_table: e.target.value }
                            }))
                          }
                          placeholder="HIS 源表或视图名（如 public.charge_item）"
                        />
                        <datalist id="introspect-table-list">
                          {tables.map((t) => (
                            <option key={t.full_name} value={t.full_name}>
                              {t.table_type}
                            </option>
                          ))}
                        </datalist>
                      </div>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busy}
                        onClick={() => void onIntrospectColumns()}
                      >
                        <Sparkles size={12} /> 嗅探列并对齐
                      </button>
                    </div>
                    {introspectErr && <div style={{ fontSize: 11.5, color: "#b45309" }}>{introspectErr}</div>}
                  </div>

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>字段对齐表（院内列名 → 标准字段）</span>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button type="button" className="btn btn-sm" onClick={onSeedCanonicalFields}>
                          <Wand2 size={12} /> 载入域标准字段{activeDomainMeta ? ` (${activeDomainMeta.short_name})` : ""}
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            onChange((p) => ({
                              ...p,
                              mapping_spec: {
                                ...p.mapping_spec,
                                column_mappings: [
                                  ...p.mapping_spec.column_mappings,
                                  { source_col: "", std_item: "", alias: "", desc: "" }
                                ]
                              }
                            }))
                          }
                        >
                          <Plus size={12} /> 添加映射行
                        </button>
                      </div>
                    </div>

                    <datalist id="introspect-col-list">
                      {columns.map((c) => (
                        <option key={c.column_name} value={c.column_name}>
                          {c.data_type} {c.comment}
                        </option>
                      ))}
                    </datalist>

                    <div style={{ maxHeight: 220, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                      <table>
                        <thead>
                          <tr>
                            <th>院内源列名</th>
                            <th>标准字段 (std_item)</th>
                            <th>中文说明</th>
                            <th style={{ width: 52 }}>删</th>
                          </tr>
                        </thead>
                        <tbody>
                          {form.mapping_spec.column_mappings.map((row, idx) => (
                            <tr key={idx}>
                              <td>
                                <input
                                  className="input"
                                  list="introspect-col-list"
                                  style={{ padding: "4px 8px", fontSize: 12 }}
                                  value={row.source_col}
                                  onChange={(e) =>
                                    onChange((p) => {
                                      const next = [...p.mapping_spec.column_mappings];
                                      next[idx] = { ...next[idx], source_col: e.target.value };
                                      return { ...p, mapping_spec: { ...p.mapping_spec, column_mappings: next } };
                                    })
                                  }
                                  placeholder="例如 item_code / zyh"
                                />
                              </td>
                              <td>
                                <input
                                  className="input"
                                  list="std-feature-list"
                                  style={{ padding: "4px 8px", fontSize: 12 }}
                                  value={row.std_item}
                                  onChange={(e) =>
                                    onChange((p) => {
                                      const next = [...p.mapping_spec.column_mappings];
                                      next[idx] = { ...next[idx], std_item: e.target.value };
                                      return { ...p, mapping_spec: { ...p.mapping_spec, column_mappings: next } };
                                    })
                                  }
                                  placeholder="如 STD_ITEM_CODE"
                                />
                              </td>
                              <td>
                                <input
                                  className="input"
                                  style={{ padding: "4px 8px", fontSize: 12 }}
                                  value={row.desc || ""}
                                  onChange={(e) =>
                                    onChange((p) => {
                                      const next = [...p.mapping_spec.column_mappings];
                                      next[idx] = { ...next[idx], desc: e.target.value };
                                      return { ...p, mapping_spec: { ...p.mapping_spec, column_mappings: next } };
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="cat-icon-btn"
                                  style={{ color: "var(--danger)" }}
                                  onClick={() =>
                                    onChange((p) => ({
                                      ...p,
                                      mapping_spec: {
                                        ...p.mapping_spec,
                                        column_mappings: p.mapping_spec.column_mappings.filter((_, i) => i !== idx)
                                      }
                                    }))
                                  }
                                >
                                  <Trash2 size={13} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>安全过滤条件（自动生成 `:param` 绑定参数）</span>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          onChange((p) => ({
                            ...p,
                            mapping_spec: {
                              ...p.mapping_spec,
                              filters: [
                                ...p.mapping_spec.filters,
                                { column: "", op: "=", param: "", std_item: "", desc: "", required: true, default_value: "" }
                              ]
                            }
                          }))
                        }
                      >
                        <Plus size={12} /> 添加条件
                      </button>
                    </div>
                    {form.mapping_spec.filters.map((flt: MappingFilterRule, idx: number) => (
                      <div
                        key={idx}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 82px 1fr 1fr 28px",
                          gap: 6,
                          marginBottom: 6,
                          alignItems: "center"
                        }}
                      >
                        <input
                          className="input"
                          list="introspect-col-list"
                          style={{ padding: "4px 8px", fontSize: 12 }}
                          value={flt.column}
                          onChange={(e) =>
                            onChange((p) => {
                              const next = [...p.mapping_spec.filters];
                              next[idx] = { ...next[idx], column: e.target.value };
                              return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                            })
                          }
                          placeholder="源表列名 (如 visit_no)"
                        />
                        <select
                          className="select"
                          style={{ padding: "4px 6px", fontSize: 12 }}
                          value={flt.op}
                          onChange={(e) =>
                            onChange((p) => {
                              const next = [...p.mapping_spec.filters];
                              next[idx] = { ...next[idx], op: e.target.value };
                              return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                            })
                          }
                        >
                          {["=", "!=", ">", ">=", "<", "<=", "LIKE", "IN"].map((op) => (
                            <option key={op} value={op}>
                              {op}
                            </option>
                          ))}
                        </select>
                        <input
                          className="input"
                          style={{ padding: "4px 8px", fontSize: 12 }}
                          value={flt.param}
                          onChange={(e) =>
                            onChange((p) => {
                              const next = [...p.mapping_spec.filters];
                              next[idx] = { ...next[idx], param: e.target.value };
                              return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                            })
                          }
                          placeholder="参数名 (如 visit_no)"
                        />
                        <input
                          className="input"
                          style={{ padding: "4px 8px", fontSize: 12 }}
                          value={flt.default_value || ""}
                          onChange={(e) =>
                            onChange((p) => {
                              const next = [...p.mapping_spec.filters];
                              next[idx] = { ...next[idx], default_value: e.target.value };
                              return { ...p, mapping_spec: { ...p.mapping_spec, filters: next } };
                            })
                          }
                          placeholder="沙箱默认测试值"
                        />
                        <button
                          type="button"
                          className="cat-icon-btn"
                          style={{ color: "var(--danger)" }}
                          onClick={() =>
                            onChange((p) => ({
                              ...p,
                              mapping_spec: {
                                ...p.mapping_spec,
                                filters: p.mapping_spec.filters.filter((_, i) => i !== idx)
                              }
                            }))
                          }
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <button type="button" className="btn btn-sm" onClick={() => onToggleCompiledPreview(!compiledPreviewOpen)}>
                      <Code2 size={12} /> {compiledPreviewOpen ? "收起编译 SQL" : "查看生成的 SQL"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busy}
                      onClick={() => void onCompileMapping()}
                    >
                      <Sparkles size={12} /> 编译生成参数化 SQL
                    </button>
                  </div>

                  {compiledPreviewOpen && (
                    <pre
                      style={{
                        margin: 0,
                        padding: "10px 12px",
                        background: "#0f172a",
                        color: "#e2e8f0",
                        borderRadius: 8,
                        fontSize: 12,
                        overflowX: "auto"
                      }}
                    >
                      {form.sql_template || "（点击「编译生成参数化 SQL」后展示）"}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE B: CUSTOM MACRO SQL (兼容 / 高级)                             */}
      {/* ================================================================= */}
      {form.intake_mode === "legacy_macro" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* B1. Datasource */}
          <div className="ds-section-card" style={{ padding: "12px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <strong style={{ fontSize: 13 }}>
                  1. 所属数据源 <span style={{ color: "var(--danger)" }}>*</span>
                </strong>
                <div className="ds-field-hint" style={{ marginTop: 2 }}>选择该 SQL 查询要连接的目标数据库。</div>
              </div>
              <select
                className="select"
                style={{ width: 320, maxWidth: "100%" }}
                value={form.ds_code}
                onChange={(e) => onChange((p) => ({ ...p, ds_code: e.target.value }))}
              >
                <option value="LOCAL_VIGIL">平台本库 (vigilagent) (local)</option>
                {datasources.map((d) => (
                  <option key={d.ds_code} value={d.ds_code}>
                    {d.ds_name} ({d.db_type})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* B2. SQL & Macro Editor */}
          <div className="ds-section-card">
            <div className="ds-section-head">
              <div>
                <strong>2. 只读 SQL 与宏模板</strong>
                <div className="ds-section-sub">
                  支持嵌套 <code>&amp;&amp;宏&amp;&amp;</code> 展开、<code>@中文参数</code> 与 <code>:param</code>；仅允许只读 SELECT。
                </div>
              </div>
            </div>

            <div className="sql-studio">
              <div className="sql-studio-bar">
                <span>SQL 模板编辑器</span>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <select
                    className="select"
                    style={{
                      padding: "3px 6px",
                      fontSize: 11.5,
                      width: 210,
                      background: "#1e293b",
                      color: "#e2e8f0",
                      borderColor: "#334155"
                    }}
                    value={macroInsertVar}
                    onChange={(e) => {
                      const v = e.target.value;
                      setMacroInsertVar(v);
                      if (v) {
                        onInsertMacroAtCursor(v, sqlRef.current);
                        setMacroInsertVar("");
                      }
                    }}
                  >
                    <option value="">+ 插入宏变量...</option>
                    <optgroup label="L1 · CTE 骨架宏">
                      {macros
                        .filter((m) => m.is_enabled && m.macro_type === "1")
                        .map((m) => (
                          <option key={m.var_name} value={m.var_name}>
                            &amp;&amp;{m.var_name}&amp;&amp;
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="L2 · 关联与条件片段">
                      {macros
                        .filter((m) => m.is_enabled && m.macro_type === "2")
                        .map((m) => (
                          <option key={m.var_name} value={m.var_name}>
                            &amp;&amp;{m.var_name}&amp;&amp;
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="L3 · 表/字段原子宏">
                      {macros
                        .filter((m) => m.is_enabled && m.macro_type === "3")
                        .map((m) => (
                          <option key={m.var_name} value={m.var_name}>
                            &amp;&amp;{m.var_name}&amp;&amp;
                          </option>
                        ))}
                    </optgroup>
                    <optgroup label="系统内置安全宏">
                      {macros
                        .filter((m) => m.is_enabled && !["1", "2", "3"].includes(m.macro_type))
                        .map((m) => (
                          <option key={m.var_name} value={m.var_name}>
                            &amp;&amp;{m.var_name}&amp;&amp;
                          </option>
                        ))}
                    </optgroup>
                  </select>
                  <button
                    type="button"
                    className="floating-btn-ghost"
                    style={{ padding: "3px 8px", fontSize: 11.5 }}
                    onClick={onExtractSqlParams}
                  >
                    从 SQL 提取参数
                  </button>
                  <button
                    type="button"
                    className="floating-btn-ghost"
                    style={{ padding: "3px 8px", fontSize: 11.5 }}
                    disabled={busy}
                    onClick={() => void onPreviewMacroExpand()}
                  >
                    展开宏预览
                  </button>
                </div>
              </div>
              <textarea
                ref={sqlRef}
                className="sql-textarea"
                style={{ minHeight: 195 }}
                value={form.sql_template}
                onChange={(e) => onChange((p) => ({ ...p, sql_template: e.target.value }))}
                placeholder="SELECT v2.vaj25 FROM &&费用_明细数据_表&& WHERE v2.vaa07 = @就诊标识_In"
              />
            </div>
          </div>

          {/* B3. Editable Input Parameters (newly surfaced in macro mode!) */}
          <div className="ds-section-card">
            <div className="ds-section-head">
              <div>
                <strong>3. 输入参数配置 ({form.params.length})</strong>
                <div className="ds-section-sub">定义 SQL 中的入参、关联标准数据项及试跑默认值。</div>
              </div>
              <div style={{ display: "flex", gap: 6 }}>
                <button type="button" className="btn btn-sm" onClick={onExtractSqlParams}>
                  <Sparkles size={11} /> 从 SQL 提取
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() =>
                    onChange((p) => ({
                      ...p,
                      params: [
                        ...p.params,
                        {
                          param: "",
                          std_item: "",
                          desc: "",
                          seq: p.params.length + 1,
                          required: true,
                          default_value: ""
                        }
                      ]
                    }))
                  }
                >
                  <Plus size={11} /> 添加参数
                </button>
              </div>
            </div>

            {form.params.length === 0 ? (
              <div className="ds-empty-hint">暂无输入参数。点击「从 SQL 提取」自动识别 SQL 中的 `@参数` 或 `:param`。</div>
            ) : (
              <div style={{ maxHeight: 200, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                <table>
                  <thead>
                    <tr>
                      <th>参数名 (param)</th>
                      <th>绑定标准数据项 (std_item)</th>
                      <th>中文说明</th>
                      <th>试跑默认值</th>
                      <th style={{ width: 52 }}>必填</th>
                      <th style={{ width: 42 }}>删</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.params.map((pItem, idx) => (
                      <tr key={idx}>
                        <td>
                          <input
                            className="input"
                            style={{ padding: "4px 7px", fontSize: 12, fontFamily: "ui-monospace, monospace" }}
                            value={pItem.param}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.params];
                                next[idx] = { ...next[idx], param: e.target.value };
                                return { ...p, params: next };
                              })
                            }
                            placeholder="如 visit_no"
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            list="std-feature-list"
                            style={{ padding: "4px 7px", fontSize: 12 }}
                            value={pItem.std_item}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.params];
                                next[idx] = { ...next[idx], std_item: e.target.value };
                                return { ...p, params: next };
                              })
                            }
                            placeholder="如 STD_VISIT_NO"
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ padding: "4px 7px", fontSize: 12 }}
                            value={pItem.desc}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.params];
                                next[idx] = { ...next[idx], desc: e.target.value };
                                return { ...p, params: next };
                              })
                            }
                            placeholder="参数说明"
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ padding: "4px 7px", fontSize: 12 }}
                            value={pItem.default_value || ""}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.params];
                                next[idx] = { ...next[idx], default_value: e.target.value };
                                return { ...p, params: next };
                              })
                            }
                            placeholder="默认值"
                          />
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <input
                            type="checkbox"
                            checked={pItem.required ?? true}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.params];
                                next[idx] = { ...next[idx], required: e.target.checked };
                                return { ...p, params: next };
                              })
                            }
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="cat-icon-btn"
                            style={{ color: "var(--danger)" }}
                            onClick={() =>
                              onChange((p) => ({
                                ...p,
                                params: p.params.filter((_, i) => i !== idx)
                              }))
                            }
                          >
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* B4. Output Field Mapping */}
          <div className="ds-section-card">
            <div className="ds-section-head">
              <div>
                <strong>4. 输出字段映射 ({form.outputs.length})</strong>
                <div className="ds-section-sub">也可在下一步「试跑与验证」执行后，一键导入查询结果的列名。</div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() =>
                  onChange((p) => ({ ...p, outputs: [...p.outputs, { column: "", std_item: "", desc: "" }] }))
                }
              >
                <Plus size={11} /> 添加输出列
              </button>
            </div>

            {form.outputs.length === 0 ? (
              <div className="ds-empty-hint">暂无输出列映射（可直接前往第 3 步试跑并一键导入结果列名）。</div>
            ) : (
              <div style={{ maxHeight: 180, overflowY: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                <table>
                  <thead>
                    <tr>
                      <th>原始列名</th>
                      <th>标准数据项 (std_item)</th>
                      <th>中文说明</th>
                      <th style={{ width: 42 }}>删</th>
                    </tr>
                  </thead>
                  <tbody>
                    {form.outputs.map((o, idx) => (
                      <tr key={idx}>
                        <td>
                          <input
                            className="input"
                            style={{ padding: "4px 7px", fontSize: 12 }}
                            value={o.column}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.outputs];
                                next[idx] = { ...next[idx], column: e.target.value };
                                return { ...p, outputs: next };
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            list="std-feature-list"
                            style={{ padding: "4px 7px", fontSize: 12 }}
                            value={o.std_item}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.outputs];
                                next[idx] = { ...next[idx], std_item: e.target.value };
                                return { ...p, outputs: next };
                              })
                            }
                          />
                        </td>
                        <td>
                          <input
                            className="input"
                            style={{ padding: "4px 7px", fontSize: 12 }}
                            value={o.desc}
                            onChange={(e) =>
                              onChange((p) => {
                                const next = [...p.outputs];
                                next[idx] = { ...next[idx], desc: e.target.value };
                                return { ...p, outputs: next };
                              })
                            }
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            className="cat-icon-btn"
                            style={{ color: "var(--danger)" }}
                            onClick={() =>
                              onChange((p) => ({ ...p, outputs: p.outputs.filter((_, i) => i !== idx) }))
                            }
                          >
                            <Trash2 size={12} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
