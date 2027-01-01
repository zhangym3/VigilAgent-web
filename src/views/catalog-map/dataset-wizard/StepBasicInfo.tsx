import React, { useState } from "react";
import { ChevronDown, ChevronRight, Copy, Lock } from "lucide-react";
import { useModules } from "../../../shell/ModuleContext";
import {
  CategoryNode,
  DatasetFormState,
  DatasetItem,
  DomainSchemaMeta,
  HubSchemaResponse
} from "../hisBridgeTypes";

interface StepBasicInfoProps {
  form: DatasetFormState;
  isLocked: boolean;
  busy: boolean;
  activeCategories: CategoryNode[];
  domains: DomainSchemaMeta[];
  hubSchema: HubSchemaResponse | null;
  allDatasets: DatasetItem[];
  quickCatOpen: boolean;
  quickCatName: string;
  onChange: React.Dispatch<React.SetStateAction<DatasetFormState>>;
  onCloneAsCustom: (datasetCode: string) => Promise<void>;
  onToggleQuickCat: (open: boolean) => void;
  onQuickCatNameChange: (val: string) => void;
  onCreateQuickCategory: () => Promise<void>;
  onToggleVisitScope: (token: string) => void;
  federationRole?: "standalone" | "hub" | "spoke";
}

export const StepBasicInfo: React.FC<StepBasicInfoProps> = ({
  form,
  isLocked,
  busy,
  activeCategories,
  domains,
  hubSchema,
  allDatasets,
  quickCatOpen,
  quickCatName,
  onChange,
  onCloneAsCustom,
  onToggleQuickCat,
  onQuickCatNameChange,
  onCreateQuickCategory,
  onToggleVisitScope,
  federationRole
}) => {
  const { delegatedTarget } = useModules();
  const isDelegated = Boolean(delegatedTarget);
  const hasAdvancedValues =
    form.query_role !== "primary" || Boolean(form.is_xml) || Boolean(form.parent_dataset_code);
  const [advancedOpen, setAdvancedOpen] = useState(hasAdvancedValues);

  const visitScopeOptions = hubSchema?.visit_scopes || [
    { code: "20", label: "住院" },
    { code: "10", label: "门诊" },
    { code: "12", label: "急诊" },
    { code: "30", label: "预出院" },
    { code: "ALL", label: "全院" }
  ];

  const activeDomainMeta = domains.find((d) => d.code === form.domain);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {isLocked && (
        <div
          style={{
            padding: "10px 14px",
            borderRadius: 10,
            background: "#eff6ff",
            border: "1px solid #bfdbfe",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 10,
            fontSize: 12.5,
            color: "#1e40af"
          }}
        >
          <span>当前为系统内置基线数据集。如需按院内定制改造，建议克隆后修改，避免覆盖标准配置。</span>
          <button
            type="button"
            className="btn btn-sm"
            style={{ flexShrink: 0 }}
            onClick={() => void onCloneAsCustom(form.dataset_code)}
          >
            <Copy size={12} /> 克隆为院内定制
          </button>
        </div>
      )}

      {/* Card 1: Basic identity */}
      <div className="ds-section-card">
        <div className="ds-section-head">
          <div>
            <strong>基础标识</strong>
            <div className="ds-section-sub">先定义这个数据集叫什么、做什么用；所属数据源将在下一步随取数模式自动或手动确定。</div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <label style={{ fontSize: 12.5 }}>
            <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>
              数据集名称 <span style={{ color: "var(--danger)" }}>*</span>
            </div>
            <input
              className="input"
              value={form.dataset_name}
              onChange={(e) => onChange((p) => ({ ...p, dataset_name: e.target.value }))}
              placeholder="例如：住院收费明细查询"
            />
          </label>

          <label style={{ fontSize: 12.5 }}>
            <div
              style={{
                color: "var(--text-sub)",
                fontWeight: 600,
                marginBottom: 4,
                display: "flex",
                alignItems: "center",
                gap: 5
              }}
            >
              <span>
                数据集编码 <span style={{ color: "var(--danger)" }}>*</span>
              </span>
              {!form.isNew && (
                <span style={{ fontSize: 11, fontWeight: 400, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                  <Lock size={10} /> 创建后不可修改
                </span>
              )}
            </div>
            <input
              className="input"
              disabled={!form.isNew}
              style={{ fontFamily: "ui-monospace, monospace" }}
              value={form.dataset_code}
              onChange={(e) => onChange((p) => ({ ...p, dataset_code: e.target.value }))}
              placeholder="例如：DS_IPD_FEE_01"
            />
          </label>
        </div>

        <label style={{ fontSize: 12.5 }}>
          <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>业务说明（可选）</div>
          <textarea
            className="textarea"
            rows={2}
            value={form.desc}
            onChange={(e) => onChange((p) => ({ ...p, desc: e.target.value }))}
            placeholder="说明取数口径、适用规则或注意事项，方便后续实施与审计核对..."
          />
        </label>

        {(federationRole === "spoke" || isDelegated || form.local_bound) && (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: 9,
              background: isDelegated && !form.local_bound ? "#fffbeb" : form.local_bound ? "#eff6ff" : "#f8fafc",
              border: `1px solid ${isDelegated && !form.local_bound ? "#fcd34d" : form.local_bound ? "#bfdbfe" : "var(--border)"}`,
              display: "flex",
              flexDirection: "column",
              gap: 4
            }}
          >
            {isDelegated && !form.local_bound && (
              <div style={{ fontSize: 11.5, fontWeight: 700, color: "#b45309" }}>
                代管微调建议（G8）：为避免后续总院规则下发覆盖此处院内适配，强烈建议勾选锁定保护。
              </div>
            )}
            <label
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
                fontSize: 12.5,
                fontWeight: 600,
                color: form.local_bound ? "#1e40af" : "var(--text-main)",
                cursor: "pointer"
              }}
            >
              <input
                type="checkbox"
                checked={form.local_bound}
                onChange={(e) => onChange((p) => ({ ...p, local_bound: e.target.checked }))}
              />
              <span>锁定为本院自定义（总院基线升级时不覆盖本院数据源、SQL 与字段映射）</span>
            </label>
            <div style={{ fontSize: 11.5, color: "var(--text-muted)", paddingLeft: 22 }}>
              开启后，接收总院标准基线升级时仍会更新数据集名称、业务域与输出口径，但保留本院已配置的数据源、SQL 模板与物理表字段映射。
            </div>
          </div>
        )}
      </div>

      {/* Card 2: Classification & Scope */}
      <div className="ds-section-card">
        <div className="ds-section-head">
          <div>
            <strong>归类与适用范围</strong>
            <div className="ds-section-sub">决定它在台账目录树中的位置、业务域统计口径，以及面向哪类就诊场景生效。</div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr", gap: 12 }}>
          <div style={{ fontSize: 12.5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
              <span style={{ color: "var(--text-sub)", fontWeight: 600 }}>所属分类目录</span>
              <button
                type="button"
                style={{
                  border: 0,
                  background: "transparent",
                  color: "var(--primary)",
                  fontSize: 11.5,
                  cursor: "pointer",
                  padding: 0,
                  fontWeight: 600
                }}
                onClick={() => onToggleQuickCat(!quickCatOpen)}
              >
                {quickCatOpen ? "取消新建" : "+ 快速新建分类"}
              </button>
            </div>
            {!quickCatOpen ? (
              <select
                className="select"
                value={form.category_code}
                onChange={(e) => onChange((p) => ({ ...p, category_code: e.target.value }))}
              >
                <option value="">（未归类）</option>
                {activeCategories.map((c) => (
                  <option key={c.category_code} value={c.category_code}>
                    {"—".repeat(Math.max(0, c.level - 1))} {c.category_name} ({c.category_code})
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  className="input"
                  value={quickCatName}
                  onChange={(e) => onQuickCatNameChange(e.target.value)}
                  placeholder={form.category_code ? "在当前分类下新增子分类..." : "输入新顶级分类名称..."}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={busy}
                  onClick={() => void onCreateQuickCategory()}
                >
                  创建
                </button>
              </div>
            )}
            <div className="ds-field-hint">对应左侧可自定义的多级业务目录树，方便按科室或主题归档。</div>
          </div>

          <label style={{ fontSize: 12.5 }}>
            <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>业务域标签</div>
            <select
              className="select"
              value={form.domain}
              onChange={(e) => {
                const nextDomain = e.target.value;
                onChange((p) => ({
                  ...p,
                  domain: nextDomain,
                  is_code_table:
                    !p.is_code_table_touched && nextDomain === "DOM_CATALOG"
                      ? true
                      : p.is_code_table
                }));
              }}
            >
              {domains.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </select>
            <div className="ds-field-hint">
              用于台账按域统计与指标推荐，<strong>不影响</strong>第二步绑定的标准契约。
              {activeDomainMeta?.description ? `（${activeDomainMeta.short_name}）` : ""}
            </div>
          </label>
        </div>

        <div style={{ fontSize: 12.5 }}>
          <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 6 }}>适用就诊范围</div>
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
            {visitScopeOptions.map((vs) => {
              const tokens = (form.visit_scope || "").split(",").map((x) => x.trim());
              const active = tokens.includes(vs.code);
              return (
                <button
                  key={vs.code}
                  type="button"
                  className={`filter-chip ${active ? "active" : ""}`}
                  style={{ padding: "5px 12px", fontSize: 12.5 }}
                  onClick={() => onToggleVisitScope(vs.code)}
                >
                  {vs.label}
                </button>
              );
            })}
          </div>
        </div>

        <label
          style={{
            fontSize: 12.5,
            display: "flex",
            alignItems: "flex-start",
            gap: 8,
            cursor: "pointer",
            paddingTop: 4
          }}
        >
          <input
            type="checkbox"
            style={{ marginTop: 3 }}
            checked={Boolean(form.is_code_table)}
            onChange={(e) =>
              onChange((p) => ({
                ...p,
                is_code_table: e.target.checked,
                is_code_table_touched: true
              }))
            }
          />
          <div>
            <div style={{ color: "var(--text-main)", fontWeight: 600 }}>码表数据集</div>
            <div className="ds-field-hint" style={{ marginTop: 1 }}>
              标记为药品/诊疗/耗材/科室/职工等基础编码或字典码表（默认按绑定契约与业务域自动识别）
            </div>
          </div>
        </label>
      </div>

      {/* Collapsible Advanced Attribution */}
      <div className="ds-section-card" style={{ padding: "12px 16px" }}>
        <button
          type="button"
          className="ds-collapse-trigger"
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          {advancedOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
          <span>高级归属选项</span>
          <span className="ds-collapse-hint">
            查询拓扑角色（当前：{form.query_role === "primary" ? "主查询" : form.query_role}）· XML 清洗 · 生效日期
          </span>
        </button>

        {advancedOpen && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingTop: 10, borderTop: "1px dashed var(--border)" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              <label style={{ fontSize: 12.5 }}>
                <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>查询拓扑角色</div>
                <select
                  className="select"
                  value={form.query_role}
                  onChange={(e) => onChange((p) => ({ ...p, query_role: e.target.value }))}
                >
                  {(hubSchema?.query_roles || [
                    { code: "primary", label: "主查询", desc: "规则或同步任务直接入口" }
                  ]).map((qr) => (
                    <option key={qr.code} value={qr.code}>
                      {qr.label} · {qr.desc}
                    </option>
                  ))}
                </select>
              </label>

              {form.query_role !== "primary" ? (
                <label style={{ fontSize: 12.5 }}>
                  <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>挂载主数据集</div>
                  <select
                    className="select"
                    value={form.parent_dataset_code}
                    onChange={(e) => onChange((p) => ({ ...p, parent_dataset_code: e.target.value }))}
                  >
                    <option value="">无父数据集</option>
                    {allDatasets
                      .filter((d) => d.dataset_code !== form.dataset_code)
                      .slice(0, 120)
                      .map((d) => (
                        <option key={d.dataset_code} value={d.dataset_code}>
                          {d.dataset_name} ({d.dataset_code})
                        </option>
                      ))}
                  </select>
                </label>
              ) : (
                <label style={{ fontSize: 12.5 }}>
                  <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>生效日期</div>
                  <input
                    className="input"
                    type="date"
                    value={form.effective_from || "2020-01-01"}
                    onChange={(e) => onChange((p) => ({ ...p, effective_from: e.target.value }))}
                  />
                </label>
              )}
            </div>

            {form.query_role !== "primary" && (
              <label style={{ fontSize: 12.5, maxWidth: 260 }}>
                <div style={{ color: "var(--text-sub)", fontWeight: 600, marginBottom: 4 }}>生效日期</div>
                <input
                  className="input"
                  type="date"
                  value={form.effective_from || "2020-01-01"}
                  onChange={(e) => onChange((p) => ({ ...p, effective_from: e.target.value }))}
                />
              </label>
            )}

            <label style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={form.is_xml}
                onChange={(e) => onChange((p) => ({ ...p, is_xml: e.target.checked }))}
              />
              <span>返回正文含 XML/HTML 标签（同步与解析时自动清洗为纯文本）</span>
            </label>
          </div>
        )}
      </div>
    </div>
  );
};
