import React, { useCallback, useEffect, useState } from "react";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { apiFetch } from "../../lib/api";

interface PolicyRow {
  id: number;
  policy_name: string;
  priority: number;
  is_enabled: boolean;
  approval_domain: string;
  severity_filter: string;
  item_category_filter: string;
  dept_codes: string[];
  min_amount: string | null;
  max_amount: string | null;
  flow_mode: "auto_pass" | "single_insur" | "two_step_dept_insur" | string;
  require_attachment: boolean;
  require_quota_on_approve: boolean;
  sla_hours: number;
}

const FLOW_LABEL: Record<string, string> = {
  auto_pass: "模式1：医生自助确认直通留痕",
  single_insur: "单级医保终审",
  two_step_dept_insur: "二级审（科主任→医保办）",
  branch_to_primary_insur: "跨院二级审（分院初审→总院终审）",
  three_step_dept_branch_primary: "跨院三级审（科主任→分院→总院终审）",
};

const DOMAIN_LABEL: Record<string, string> = {
  "*": "全部类型",
  mid_appeal: "事中明细申诉",
  self_to_insur: "自费转医保",
  pre_order_force: "事前强制执行处置",
  fixed_appr: "固定费用免收",
  repeat_hospitalization: "15天重复住院",
  special_item: "耗材/限用药特批",
  disease_quota: "病种超限额",
  drg_apply: "DRG高倍率/特例单议",
};

export const ApprovalPolicyTab: React.FC<{ onNotify: (msg: string, isErr?: boolean) => void }> = ({ onNotify }) => {
  const [rows, setRows] = useState<PolicyRow[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState("");
  const [domain, setDomain] = useState("mid_appeal");
  const [severity, setSeverity] = useState("block");
  const [minAmt, setMinAmt] = useState("");
  const [deptCodesInput, setDeptCodesInput] = useState("");
  const [flowMode, setFlowMode] = useState<
    "auto_pass" | "single_insur" | "two_step_dept_insur" | "branch_to_primary_insur" | "three_step_dept_branch_primary"
  >("two_step_dept_insur");
  const [orgLevelFilter, setOrgLevelFilter] = useState("*");
  const [reqAtt, setReqAtt] = useState(false);
  const [reqQuota, setReqQuota] = useState(false);
  const [sla, setSla] = useState("24");
  const [prio, setPrio] = useState("20");

  const load = useCallback(async () => {
    try {
      const r = await apiFetch<PolicyRow[]>("/api/v1/approvals/policies");
      setRows(Array.isArray(r) ? r : []);
    } catch {
      setRows([]);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const seedDefaults = async () => {
    try {
      await apiFetch("/api/v1/approvals/policies/seed-defaults", { method: "POST" });
      onNotify("已初始化推荐分级审批策略");
      await load();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "初始化失败", true);
    }
  };

  const addPolicy = async () => {
    if (!name.trim()) return;
    try {
      await apiFetch("/api/v1/approvals/policies", {
        method: "POST",
        body: JSON.stringify({
          policy_name: name.trim(),
          priority: Number(prio) || 100,
          approval_domain: domain,
          severity_filter: severity,
          dept_codes: deptCodesInput.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean).length > 0
            ? deptCodesInput.split(/[,，\s]+/).map((s) => s.trim()).filter(Boolean)
            : ["*"],
          min_amount: minAmt.trim() || null,
          flow_mode: flowMode,
          org_level_filter: orgLevelFilter || "*",
          require_attachment: reqAtt,
          require_quota_on_approve: reqQuota,
          sla_hours: Number(sla) || 24,
        }),
      });
      setShowAdd(false);
      setName("");
      setDeptCodesInput("");
      onNotify("已新增审批路由策略");
      await load();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "新增失败", true);
    }
  };

  const toggleEnabled = async (r: PolicyRow) => {
    try {
      await apiFetch(`/api/v1/approvals/policies/${r.id}`, {
        method: "PUT",
        body: JSON.stringify({ is_enabled: !r.is_enabled }),
      });
      await load();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "更新失败", true);
    }
  };

  const delPolicy = async (id: number) => {
    if (!window.confirm("确认删除该路由策略？")) return;
    try {
      await apiFetch(`/api/v1/approvals/policies/${id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      onNotify(e instanceof Error ? e.message : "删除失败", true);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="card" style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <div>
          <div style={{ fontWeight: 700, fontSize: 14 }}>声明式分级审批路由策略</div>
          <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
            按优先级从低到高匹配首个生效规则；未命中时默认回退为单级医保终审。
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {rows.length === 0 && (
            <button type="button" className="btn btn-sm" onClick={() => void seedDefaults()}>
              <Sparkles size={13} /> 初始化推荐策略
            </button>
          )}
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setShowAdd((v) => !v)}>
            <Plus size={13} /> 新增策略
          </button>
        </div>
      </div>

      {showAdd && (
        <div className="card" style={{ padding: 14, display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10 }}>
          <input className="input" placeholder="策略名称" value={name} onChange={(e) => setName(e.target.value)} style={{ gridColumn: "span 2" }} />
          <select className="select" value={domain} onChange={(e) => setDomain(e.target.value)}>
            {Object.entries(DOMAIN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="select" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="*">全部严重度</option>
            <option value="block">block 阻断</option>
            <option value="warn">warn 警示</option>
            <option value="self_pay">self_pay 自费</option>
            <option value="info">info 告知</option>
          </select>
          <select className="select" value={flowMode} onChange={(e) => setFlowMode(e.target.value as typeof flowMode)}>
            <option value="single_insur">单级医保终审</option>
            <option value="two_step_dept_insur">二级审（科主任→医保办）</option>
            <option value="branch_to_primary_insur">跨院二级审（分院初审→总院终审）</option>
            <option value="three_step_dept_branch_primary">跨院三级审（科主任→分院→总院终审）</option>
            <option value="auto_pass">模式1：医生自助确认直通留痕</option>
          </select>
          <select className="select" value={orgLevelFilter} onChange={(e) => setOrgLevelFilter(e.target.value)}>
            <option value="*">全部医院等级</option>
            <option value="grade_3a">三级甲等</option>
            <option value="grade_2a">二级甲等</option>
            <option value="grade_2b">二级乙等</option>
            <option value="grade_1">一级医院</option>
            <option value="township">乡镇卫生院</option>
            <option value="community">社区卫生服务中心</option>
          </select>
          <input className="input" placeholder="最低金额 (可选)" value={minAmt} onChange={(e) => setMinAmt(e.target.value)} />
          <input
            className="input"
            placeholder="适用科室编码(逗号分隔，留空=全院)"
            value={deptCodesInput}
            onChange={(e) => setDeptCodesInput(e.target.value)}
            style={{ gridColumn: "span 2" }}
          />
          <input className="input" placeholder="优先级 (越小越先)" value={prio} onChange={(e) => setPrio(e.target.value)} />
          <input className="input" placeholder="SLA小时数" value={sla} onChange={(e) => setSla(e.target.value)} />
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <input type="checkbox" checked={reqAtt} onChange={(e) => setReqAtt(e.target.checked)} /> 必传佐证附件
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12 }}>
            <input type="checkbox" checked={reqQuota} onChange={(e) => setReqQuota(e.target.checked)} /> 核准必填额度
          </label>
          <div style={{ gridColumn: "span 2", display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="btn btn-sm" onClick={() => setShowAdd(false)}>取消</button>
            <button type="button" className="btn btn-sm btn-primary" onClick={() => void addPolicy()} disabled={!name.trim()}>保存策略</button>
          </div>
        </div>
      )}

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <table className="va-table" style={{ width: "100%", fontSize: 12.5 }}>
          <thead>
            <tr>
              <th>优先级</th>
              <th>策略名称</th>
              <th>审批分类</th>
              <th>严重度 / 金额门槛</th>
              <th>流转模式</th>
              <th>约束 / SLA</th>
              <th>状态</th>
              <th style={{ textAlign: "right" }}>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="tabular" style={{ fontWeight: 700 }}>{r.priority}</td>
                <td style={{ fontWeight: 600 }}>{r.policy_name}</td>
                <td>{DOMAIN_LABEL[r.approval_domain] || r.approval_domain}</td>
                <td className="tabular">
                  {r.severity_filter === "*" ? "全等级" : r.severity_filter}
                  {r.min_amount ? ` · ≥¥${r.min_amount}` : ""}
                  {Array.isArray(r.dept_codes) && r.dept_codes.length > 0 && !(r.dept_codes.length === 1 && r.dept_codes[0] === "*")
                    ? ` · 科室:${r.dept_codes.join(",")}`
                    : ""}
                </td>
                <td>
                  <span className={`pill ${r.flow_mode === "two_step_dept_insur" ? "pill-purple" : r.flow_mode === "auto_pass" ? "pill-green" : "pill-blue"}`}>
                    {FLOW_LABEL[r.flow_mode] || r.flow_mode}
                  </span>
                </td>
                <td style={{ fontSize: 11.5, color: "#475569" }}>
                  {r.require_attachment ? "必传附件 · " : ""}
                  {r.require_quota_on_approve ? "必填额度 · " : ""}
                  SLA {r.sla_hours}h
                </td>
                <td>
                  <button type="button" className={`btn btn-sm`} style={{ fontSize: 11, padding: "2px 8px", color: r.is_enabled ? "#059669" : "#64748B" }} onClick={() => void toggleEnabled(r)}>
                    {r.is_enabled ? "启用中" : "已停用"}
                  </button>
                </td>
                <td style={{ textAlign: "right" }}>
                  <button type="button" className="btn btn-sm" style={{ color: "#DC2626", padding: "2px 7px" }} onClick={() => void delPolicy(r.id)}>
                    <Trash2 size={12} />
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={8} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>
                  暂无自定义路由策略（当前全院使用默认单级医保终审）。点击上方「初始化推荐策略」即可一键启用。
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
