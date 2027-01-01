import React from "react";
import { AlertTriangle, Play, Plus } from "lucide-react";
import {
  ContractItemResp,
  DatasetFormState,
  DatasourceItem,
  DryRunResult
} from "../hisBridgeTypes";

interface StepVerifySandboxProps {
  form: DatasetFormState;
  busy: boolean;
  datasources: DatasourceItem[];
  contracts: ContractItemResp[];
  sandboxParams: Record<string, string>;
  applyOutputMap: boolean;
  maxRows: number;
  dryRunRes: DryRunResult | null;
  sandboxView: "table" | "sql";
  missingMacros: string[];
  onSandboxParamChange: (param: string, val: string) => void;
  onToggleApplyOutputMap: (val: boolean) => void;
  onMaxRowsChange: (val: number) => void;
  onSandboxViewChange: (view: "table" | "sql") => void;
  onRunDryRun: (execute: boolean) => Promise<void>;
  onImportColumns: () => void;
  onQuickFixMacro: (varName: string) => void;
  onJumpStep: (step: 1 | 2 | 3) => void;
}

export const StepVerifySandbox: React.FC<StepVerifySandboxProps> = ({
  form,
  busy,
  datasources,
  contracts,
  sandboxParams,
  applyOutputMap,
  maxRows,
  dryRunRes,
  sandboxView,
  missingMacros,
  onSandboxParamChange,
  onToggleApplyOutputMap,
  onMaxRowsChange,
  onSandboxViewChange,
  onRunDryRun,
  onImportColumns,
  onQuickFixMacro,
  onJumpStep
}) => {
  const isContractMode = form.intake_mode === "table_mapping";
  const selectedContract = isContractMode
    ? contracts.find((c) => c.contract_code === form.contract_code) || null
    : null;

  const effectiveDsCode = selectedContract?.ds_code || form.ds_code;
  const dsLabel =
    effectiveDsCode === "LOCAL_VIGIL"
      ? "平台本库 (vigilagent)"
      : datasources.find((d) => d.ds_code === effectiveDsCode)?.ds_name || effectiveDsCode || "未选择";

  const missingBasic = !form.dataset_name.trim() || !form.dataset_code.trim();
  const missingQuery = isContractMode
    ? !form.contract_code.trim() && !form.mapping_spec.source_table.trim()
    : !form.sql_template.trim() || !form.ds_code.trim();
  const contractUnconfigured = Boolean(selectedContract && !selectedContract.configured);

  const paramList =
    form.params.length > 0
      ? form.params.filter((p) => p.param.trim())
      : Object.keys(sandboxParams).map((k) => ({
          param: k,
          std_item: "",
          desc: k,
          required: false,
          default_value: ""
        }));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Verification Readiness Summary */}
      <div className="ds-section-card" style={{ padding: "12px 16px" }}>
        <div className="ds-verify-summary">
          <div className="ds-verify-cell">
            <span className="ds-kv-label">数据集名称 / 编码</span>
            <strong className="ds-kv-val">
              {form.dataset_name || "（未填写）"}
              {form.dataset_code && (
                <code style={{ marginLeft: 6, fontSize: 11, color: "var(--text-muted)", fontWeight: 400 }}>
                  {form.dataset_code}
                </code>
              )}
            </strong>
          </div>
          <div className="ds-verify-cell">
            <span className="ds-kv-label">取数模式 / 来源</span>
            <strong className="ds-kv-val">
              {isContractMode
                ? selectedContract
                  ? `标准契约 · ${selectedContract.name}`
                  : form.mapping_spec.source_table
                    ? `单表直连 · ${form.mapping_spec.source_table}`
                    : "标准契约（未选）"
                : "自定义宏 SQL"}
              <span style={{ display: "block", fontSize: 11, fontWeight: 400, color: "var(--text-muted)" }}>
                数据源：{dsLabel}
              </span>
            </strong>
          </div>
          <div className="ds-verify-cell">
            <span className="ds-kv-label">输入参数</span>
            <strong className="ds-kv-val">{form.params.filter((p) => p.param.trim()).length} 个</strong>
          </div>
          <div className="ds-verify-cell">
            <span className="ds-kv-label">输出字段</span>
            <strong className="ds-kv-val">
              {isContractMode && form.contract_code && form.select_fields.length === 0
                ? "全部已映射列"
                : `${form.outputs.length || form.select_fields.length} 列`}
            </strong>
          </div>
        </div>

        {(missingBasic || missingQuery || contractUnconfigured) && (
          <div
            style={{
              padding: "9px 12px",
              borderRadius: 8,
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
              {missingBasic
                ? "请先补全数据集名称和编码后再保存。"
                : contractUnconfigured
                  ? `所选契约「${selectedContract?.name}」尚未在「HIS契约与ESB」绑定物理表。`
                  : "取数口径尚未完成（请选择标准契约、填写单表映射或编写 SQL）。"}
            </span>
            <div style={{ display: "flex", gap: 6 }}>
              {missingBasic && (
                <button type="button" className="btn btn-sm" onClick={() => onJumpStep(1)}>
                  去补全第 1 步
                </button>
              )}
              {(missingQuery || contractUnconfigured) && (
                <button type="button" className="btn btn-sm" onClick={() => onJumpStep(2)}>
                  去完善第 2 步
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sandbox Execution Panel */}
      <div className="ds-section-card">
        <div className="ds-section-head">
          <div>
            <strong>只读试跑沙箱</strong>
            <div className="ds-section-sub">先点击「仅校验」检查语法与宏展开，再点「实时试跑」连接数据源抽样验证结果。</div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--text-sub)", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={applyOutputMap}
                onChange={(e) => onToggleApplyOutputMap(e.target.checked)}
              />
              应用标准字段投影
            </label>
            <input
              className="input"
              type="number"
              min={1}
              max={200}
              title="最大返回行数"
              style={{ width: 68, padding: "4px 6px", fontSize: 12 }}
              value={maxRows}
              onChange={(e) => onMaxRowsChange(Number(e.target.value) || 20)}
            />
            <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void onRunDryRun(false)}>
              仅校验
            </button>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => void onRunDryRun(true)}>
              <Play size={12} /> 实时试跑
            </button>
          </div>
        </div>

        {paramList.length > 0 ? (
          <div className="sandbox-param-grid">
            {paramList.map((p) => (
              <div key={p.param} className="sandbox-param-field">
                <div className="sandbox-param-label">
                  <span className="sandbox-param-desc">
                    {p.desc || p.param}
                    {p.required && <span style={{ color: "var(--danger)", marginLeft: 3 }}>*</span>}
                  </span>
                  <code style={{ fontSize: 11 }}>{p.param}</code>
                </div>
                <input
                  className="input"
                  style={{ padding: "5px 8px", fontSize: 12 }}
                  value={sandboxParams[p.param] ?? ""}
                  onChange={(e) => onSandboxParamChange(p.param, e.target.value)}
                  placeholder={p.default_value || `输入 ${p.param}`}
                />
              </div>
            ))}
          </div>
        ) : (
          <div className="ds-empty-hint">当前没有需要填写的输入参数，可直接执行「仅校验」或「实时试跑」。</div>
        )}

        {missingMacros.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              flexWrap: "wrap",
              padding: "8px 10px",
              borderRadius: 8,
              background: "#fef2f2",
              border: "1px solid #fecaca",
              fontSize: 12
            }}
          >
            <span style={{ fontWeight: 600, color: "#dc2626" }}>缺失宏变量，一键补录：</span>
            {missingMacros.map((m) => (
              <button
                key={m}
                type="button"
                className="code-chip"
                style={{ fontSize: 11, background: "#fff", borderColor: "#fca5a5" }}
                onClick={() => onQuickFixMacro(m)}
              >
                <Plus size={10} /> &amp;&amp;{m}&amp;&amp;
              </button>
            ))}
          </div>
        )}

        {dryRunRes && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12 }}>
                <span className="pill pill-green">
                  {dryRunRes.executed ? `返回 ${dryRunRes.row_count} 行` : "语法校验通过"}
                </span>
                <span className="tabular" style={{ color: "var(--text-muted)" }}>
                  耗时 {dryRunRes.latency_ms ?? 0}ms
                </span>
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                {!isContractMode && (dryRunRes.columns?.length || 0) > 0 && (
                  <button type="button" className="btn btn-sm" onClick={onImportColumns}>
                    导入结果列到输出映射
                  </button>
                )}
                <div className="ds-seg-group">
                  <button
                    type="button"
                    className={`ds-seg-btn ${sandboxView === "table" ? "active" : ""}`}
                    onClick={() => onSandboxViewChange("table")}
                  >
                    结果表
                  </button>
                  <button
                    type="button"
                    className={`ds-seg-btn ${sandboxView === "sql" ? "active" : ""}`}
                    onClick={() => onSandboxViewChange("sql")}
                  >
                    实际 SQL
                  </button>
                </div>
              </div>
            </div>

            {((dryRunRes.resolved_macros?.length || 0) > 0 || (dryRunRes.detected_params?.length || 0) > 0) && (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  fontSize: 11.5,
                  background: "#f8fafc",
                  padding: "7px 10px",
                  borderRadius: 7,
                  border: "1px solid var(--border-soft)"
                }}
              >
                {(dryRunRes.resolved_macros?.length || 0) > 0 && (
                  <span style={{ color: "var(--text-sub)" }}>
                    已展开宏 ({dryRunRes.resolved_macros!.length})：
                    {dryRunRes.resolved_macros!.slice(0, 8).map((m) => (
                      <code key={m} style={{ marginRight: 4, fontSize: 11 }}>
                        &amp;&amp;{m}&amp;&amp;
                      </code>
                    ))}
                    {dryRunRes.resolved_macros!.length > 8 && "…"}
                  </span>
                )}
                {(dryRunRes.detected_params?.length || 0) > 0 && (
                  <span style={{ color: "var(--primary)" }}>
                    检测参数 ({dryRunRes.detected_params!.length})：{dryRunRes.detected_params!.join(", ")}
                  </span>
                )}
              </div>
            )}

            {sandboxView === "sql" ? (
              <pre
                style={{
                  margin: 0,
                  padding: 12,
                  background: "#0f172a",
                  color: "#e2e8f0",
                  borderRadius: 8,
                  fontSize: 12,
                  maxHeight: 280,
                  overflow: "auto"
                }}
              >
                {dryRunRes.expanded_sql}
              </pre>
            ) : dryRunRes.rows.length > 0 ? (
              <div style={{ maxHeight: 300, overflow: "auto", border: "1px solid var(--border-soft)", borderRadius: 8 }}>
                <table>
                  <thead>
                    <tr>
                      {(dryRunRes.columns || Object.keys(dryRunRes.rows[0])).map((col) => (
                        <th key={col}>{col}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {dryRunRes.rows.map((r, ridx) => (
                      <tr key={ridx}>
                        {(dryRunRes.columns || Object.keys(r)).map((col) => (
                          <td key={col}>{r[col] == null ? "-" : String(r[col])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ds-empty-hint">
                {dryRunRes.executed ? "查询执行成功，但当前测试参数下暂无匹配数据。" : "只读 SQL 展开校验通过。"}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
