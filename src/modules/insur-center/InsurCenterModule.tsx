import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, HeartPulse, Wallet, ShieldAlert, Trash2, Plus, Building2 } from "lucide-react";
import { apiFetch, getHostContext } from "../../lib/api";
import { useAuth } from "../../shell/AuthContext";
import { useModules } from "../../shell/ModuleContext";

interface ChronicPolicyItem {
  id: number;
  record_type: string;
  disease_code: string;
  disease_name: string;
  patient_id_masked: string;
  annual_limit_amount: string;
  used_amount: string;
  allowed_items: string[];
}

interface BudgetQuotaItem {
  id?: number;
  fiscal_year: number;
  dept_code: string;
  dept_name: string;
  budget_level?: string;
  quota_amount: string;
  used_amount: string;
  usage_ratio?: string;
  used_ratio?: string;
  warn_ratio: string;
  alert_level: string;
}

interface ConsortiumBudgetHospital {
  org_code: string;
  org_name: string;
  short_name: string;
  org_role: string;
  org_level: string;
  org_level_label: string;
  share_ratio: string;
  quota_id: number | null;
  quota_amount: string;
  used_amount: string;
  usage_ratio: string;
  warn_ratio: string;
  alert_level: string;
  dept_count: number;
  dept_quota_sum: string;
  dept_used_sum: string;
}

interface ConsortiumBudgetPoolResp {
  fiscal_year: number;
  pool: {
    id: number | null;
    quota_amount: string;
    allocated_amount: string;
    unallocated_amount: string;
    used_amount: string;
    usage_ratio: string;
    warn_ratio: string;
    alert_level: string;
    configured: boolean;
  };
  hospitals: ConsortiumBudgetHospital[];
}

interface NoInsurItem {
  id: number;
  item_code: string;
  item_name: string | null;
  reason: string | null;
}

interface TxnLogItem {
  id: number;
  txn_code: string;
  idempotency_key: string;
  encounter_id: number | null;
  status: string;
  total_amount: string;
  error_message: string | null;
  uploaded_count: number;
  skipped_count: number;
  created_at: string | null;
}

export const InsurCenterModule: React.FC<{ subTab: string }> = ({ subTab }) => {
  const { canSwitchOrg, canViewAll, accessibleOrgs, activeOrgId } = useAuth();
  const { isDelegatedSpoke, hasDelegatedWriteScope } = useModules();
  const configReadOnly = isDelegatedSpoke && !hasDelegatedWriteScope("insur");
  const showConsortiumPool = canSwitchOrg || canViewAll;
  const [chronics, setChronics] = useState<ChronicPolicyItem[]>([]);
  const [budgets, setBudgets] = useState<BudgetQuotaItem[]>([]);
  const [poolData, setPoolData] = useState<ConsortiumBudgetPoolResp | null>(null);
  const [allocModalOpen, setAllocModalOpen] = useState(false);
  const [allocTotal, setAllocTotal] = useState("10000000.00");
  const [allocWarnRatio, setAllocWarnRatio] = useState("0.8500");
  const [allocRatios, setAllocRatios] = useState<Record<string, string>>({});
  const [noInsurItems, setNoInsurItems] = useState<NoInsurItem[]>([]);
  const [txLogs, setTxLogs] = useState<TxnLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");

  // Chronic enroll / check forms
  const [cCode, setCCode] = useState("");
  const [cName, setCName] = useState("");
  const [cPat, setCPat] = useState("");
  const [cLimit, setCLimit] = useState("5000.00");
  const [cCheckResult, setCCheckResult] = useState<Record<string, unknown> | null>(null);

  // Budget form
  const [bYear, setBYear] = useState("2026");
  const [bDeptCode, setBDeptCode] = useState("");
  const [bDeptName, setBDeptName] = useState("");
  const [bQuota, setBQuota] = useState("500000.00");

  // No-insur form
  const [niCode, setNiCode] = useState("");
  const [niName, setNiName] = useState("");
  const [niReason, setNiReason] = useState("");

  const loadChronic = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const list = await apiFetch<ChronicPolicyItem[]>("/api/v1/insur/chronic/policies");
      setChronics(list || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载慢特病数据失败");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadBudgets = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const fy = Number(bYear) || 2026;
      const list = await apiFetch<BudgetQuotaItem[]>(`/api/v1/insur/budgets?fiscal_year=${fy}`);
      setBudgets(list || []);
      if (showConsortiumPool) {
        try {
          const pool = await apiFetch<ConsortiumBudgetPoolResp>(`/api/v1/insur/budgets/consortium-pool?fiscal_year=${fy}`);
          setPoolData(pool);
          const nextRatios: Record<string, string> = {};
          for (const h of pool.hospitals || []) {
            nextRatios[h.org_code] = h.share_ratio || "1.0000";
          }
          setAllocRatios(nextRatios);
          if (pool.pool?.configured && pool.pool.quota_amount) {
            setAllocTotal(pool.pool.quota_amount);
          }
        } catch {
          setPoolData(null);
        }
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载年度预算额度失败");
    } finally {
      setLoading(false);
    }
  }, [bYear, showConsortiumPool, activeOrgId]);

  const loadTxAndWhitelist = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      const [ni, logs] = await Promise.all([
        apiFetch<NoInsurItem[]>("/api/v1/insur/no-insur-items"),
        apiFetch<TxnLogItem[]>("/api/v1/insur/tx-logs?limit=50")
      ]);
      setNoInsurItems(ni || []);
      setTxLogs(logs || []);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载 2301 交易与白名单失败");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === "chronic") void loadChronic();
    if (subTab === "budgets") void loadBudgets();
    if (subTab === "tx2301") void loadTxAndWhitelist();
  }, [subTab, loadChronic, loadBudgets, loadTxAndWhitelist]);

  const handleEnrollChronic = async () => {
    if (!cCode.trim() || !cName.trim() || !cPat.trim()) {
      setErr("请填写病种编码、病种名称与脱敏患者标识");
      return;
    }
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const ctx = getHostContext();
      await apiFetch("/api/v1/insur/chronic/enroll", {
        method: "POST",
        headers: { "X-Actor-Role": ctx.actorRole || "insur_admin" },
        body: JSON.stringify({
          disease_code: cCode.trim(),
          disease_name: cName.trim(),
          patient_id_masked: cPat.trim(),
          annual_limit_amount: cLimit || "0"
        })
      });
      setMsg("慢特病建档成功");
      setCCode("");
      setCName("");
      setCPat("");
      await loadChronic();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "建档失败");
    } finally {
      setLoading(false);
    }
  };

  const handleCheckChronic = async () => {
    if (!cCode.trim() || !cPat.trim()) {
      setErr("预审请填写病种编码与脱敏患者标识");
      return;
    }
    setLoading(true);
    setErr("");
    try {
      const res = await apiFetch<Record<string, unknown>>("/api/v1/insur/chronic/check", {
        method: "POST",
        body: JSON.stringify({
          disease_code: cCode.trim(),
          patient_id_masked: cPat.trim(),
          item_codes: [],
          order_amount: "0"
        })
      });
      setCCheckResult(res);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "预审失败");
    } finally {
      setLoading(false);
    }
  };

  const handleSaveBudget = async () => {
    if (!bDeptCode.trim()) {
      setErr("请填写科室编码（全院用 HOSPITAL）");
      return;
    }
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const ctx = getHostContext();
      await apiFetch("/api/v1/insur/budgets", {
        method: "POST",
        headers: { "X-Actor-Role": ctx.actorRole || "insur_admin" },
        body: JSON.stringify({
          fiscal_year: Number(bYear) || 2026,
          dept_code: bDeptCode.trim(),
          dept_name: bDeptName.trim() || bDeptCode.trim(),
          quota_amount: bQuota || "0",
          used_amount: "0",
          warn_ratio: "0.8500"
        })
      });
      setMsg("年度预算额度已保存");
      setBDeptCode("");
      setBDeptName("");
      await loadBudgets();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存额度失败");
    } finally {
      setLoading(false);
    }
  };

  const handleAllocatePool = async () => {
    const orgList = poolData?.hospitals?.length
      ? poolData.hospitals.map((h) => h.org_code)
      : accessibleOrgs.map((o) => o.org_code);
    if (orgList.length === 0) {
      setErr("暂无可分配的医共体机构");
      return;
    }
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const ctx = getHostContext();
      const res = await apiFetch<ConsortiumBudgetPoolResp>("/api/v1/insur/budgets/allocate", {
        method: "POST",
        headers: { "X-Actor-Role": ctx.actorRole || "insur_admin" },
        body: JSON.stringify({
          fiscal_year: Number(bYear) || 2026,
          total_quota_amount: allocTotal.trim() || "0",
          warn_ratio: allocWarnRatio.trim() || "0.8500",
          allocations: orgList.map((code) => ({
            org_code: code,
            share_ratio: allocRatios[code] || "1.0000"
          }))
        })
      });
      setPoolData(res);
      setAllocModalOpen(false);
      setMsg("已完成医共体总额打包付费拆解下达（零尾差精确平账）");
      await loadBudgets();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "拆解下达失败");
    } finally {
      setLoading(false);
    }
  };

  const handleAddNoInsur = async () => {
    if (!niCode.trim()) {
      setErr("请填写项目编码");
      return;
    }
    setLoading(true);
    setErr("");
    setMsg("");
    try {
      const ctx = getHostContext();
      await apiFetch("/api/v1/insur/no-insur-items", {
        method: "POST",
        headers: { "X-Actor-Role": ctx.actorRole || "insur_admin" },
        body: JSON.stringify({
          item_code: niCode.trim(),
          item_name: niName.trim() || null,
          reason: niReason.trim() || null
        })
      });
      setMsg("已加入不上传白名单");
      setNiCode("");
      setNiName("");
      setNiReason("");
      await loadTxAndWhitelist();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "新增失败");
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteNoInsur = async (id: number) => {
    setLoading(true);
    setErr("");
    try {
      const ctx = getHostContext();
      await apiFetch(`/api/v1/insur/no-insur-items/${id}`, {
        method: "DELETE",
        headers: { "X-Actor-Role": ctx.actorRole || "insur_admin" }
      });
      await loadTxAndWhitelist();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "删除失败");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {err && (
        <div className="card" style={{ padding: "10px 14px", background: "#FEF2F2", borderColor: "#FECACA", color: "#991B1B", fontSize: 13 }}>
          {err}
        </div>
      )}
      {msg && (
        <div className="card" style={{ padding: "10px 14px", background: "#F0FDF4", borderColor: "#BBF7D0", color: "#166534", fontSize: 13 }}>
          {msg}
        </div>
      )}

      {subTab === "chronic" && (
        <>
          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <HeartPulse size={16} color="#0D9488" />
              <span style={{ fontWeight: 700, fontSize: 14 }}>慢特病患者建档与资格预审</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "150px 180px 160px 140px auto auto", gap: 10, alignItems: "end" }}>
              <label style={{ fontSize: 12, color: "#475569" }}>
                病种编码
                <input className="input" value={cCode} onChange={(e) => setCCode(e.target.value)} style={{ width: "100%", marginTop: 4 }} placeholder="如 CS001" />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                病种名称
                <input className="input" value={cName} onChange={(e) => setCName(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                患者标识（脱敏）
                <input className="input" value={cPat} onChange={(e) => setCPat(e.target.value)} style={{ width: "100%", marginTop: 4 }} placeholder="如 李**" />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                年限额（元）
                <input className="input" value={cLimit} onChange={(e) => setCLimit(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void handleEnrollChronic()}>新建建档</button>
              <button type="button" className="btn" disabled={loading} onClick={() => void handleCheckChronic()}>资格预审</button>
            </div>
            {cCheckResult && (
              <pre style={{ marginTop: 12, background: "#0F172A", color: "#E2E8F0", padding: 10, borderRadius: 8, fontSize: 11.5, overflow: "auto" }}>
                {JSON.stringify(cCheckResult, null, 2)}
              </pre>
            )}
          </div>

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>慢特病政策与建档清单（{chronics.length} 条）</span>
              <button type="button" className="btn btn-sm" onClick={() => void loadChronic()} disabled={loading}><RefreshCw size={13} /> 刷新</button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 10px" }}>类型</th>
                    <th style={{ padding: "8px 10px" }}>病种编码 / 名称</th>
                    <th style={{ padding: "8px 10px" }}>患者标识</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>年度限额</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>已使用额度</th>
                    <th style={{ padding: "8px 10px" }}>允许目录项数</th>
                  </tr>
                </thead>
                <tbody>
                  {chronics.map((row) => (
                    <tr key={row.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "8px 10px" }}>
                        <span style={{ background: row.record_type === "policy" ? "#CCFBF1" : "#E0F2FE", color: row.record_type === "policy" ? "#0F766E" : "#0369A1", padding: "2px 8px", borderRadius: 999, fontSize: 11.5 }}>
                          {row.record_type === "policy" ? "政策" : "建档"}
                        </span>
                      </td>
                      <td style={{ padding: "8px 10px" }}><strong>{row.disease_code}</strong> · {row.disease_name}</td>
                      <td style={{ padding: "8px 10px" }}>{row.patient_id_masked}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{row.annual_limit_amount}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{row.used_amount}</td>
                      <td style={{ padding: "8px 10px" }}>{row.allowed_items?.length || 0}</td>
                    </tr>
                  ))}
                  {chronics.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>暂无慢特病记录</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === "budgets" && (
        <>
          {configReadOnly && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                background: "#EEF2FF",
                border: "1px solid #C7D2FE",
                color: "#3730A3",
                fontSize: 12.5
              }}
            >
              当前分院处于总院托管模式：<strong>预算配置与非医保白名单由总院统一维护</strong>（只读展示）；慢特病登记/资格校验与 2301 交易可正常使用。如需本院维护请联系牵头总院下放维护权。
            </div>
          )}
          {showConsortiumPool && poolData && (
            <div className="card" style={{ padding: 16, borderColor: "#BAE6FD", background: "linear-gradient(180deg, #F0F9FF 0%, #FFFFFF 36%)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Building2 size={17} color="#0369A1" />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 14.5, color: "#0F172A" }}>
                      {poolData.fiscal_year} 年度医共体医保总额打包付费资金池
                    </div>
                    <div style={{ fontSize: 11.5, color: "#475569" }}>
                      按比例拆解下达至牵头总院及各成员分院，最后一家自动吸收尾差确保总额严格平账
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setAllocModalOpen(true)}
                  disabled={loading || configReadOnly}
                >
                  按比例拆解下达
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 10, marginBottom: 12 }}>
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 9, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>总额池上限</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>¥{poolData.pool.quota_amount}</div>
                </div>
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 9, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>已拆解下达</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, color: "#0369A1", marginTop: 2 }}>¥{poolData.pool.allocated_amount}</div>
                </div>
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 9, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>累计已使用</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>¥{poolData.pool.used_amount}</div>
                </div>
                <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 9, padding: "10px 12px" }}>
                  <div style={{ fontSize: 11.5, color: "#64748B" }}>总池执行率</div>
                  <div className="tabular" style={{ fontSize: 18, fontWeight: 800, color: poolData.pool.alert_level === "exceeded" ? "#DC2626" : poolData.pool.alert_level === "warn" ? "#D97706" : "#059669", marginTop: 2 }}>
                    {(Number(poolData.pool.usage_ratio || 0) * 100).toFixed(2)}%
                  </div>
                </div>
              </div>

              <div style={{ overflowX: "auto" }}>
                <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                  <thead>
                    <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                      <th style={{ padding: "7px 10px" }}>成员机构</th>
                      <th style={{ padding: "7px 10px" }}>等级</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>分摊比例</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>年度额度</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>已使用</th>
                      <th style={{ padding: "7px 10px", textAlign: "right" }}>使用率</th>
                      <th style={{ padding: "7px 10px" }}>预警状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {poolData.hospitals.map((h) => {
                      const badge =
                        h.alert_level === "exceeded"
                          ? { text: "已超额", bg: "#FEE2E2", color: "#991B1B" }
                          : h.alert_level === "warn"
                          ? { text: "临近预警", bg: "#FEF3C7", color: "#92400E" }
                          : { text: "正常", bg: "#DCFCE7", color: "#166534" };
                      return (
                        <tr key={h.org_code} style={{ borderTop: "1px solid #F1F5F9" }}>
                          <td style={{ padding: "7px 10px" }}>
                            <strong>{h.org_name}</strong>{" "}
                            <span style={{ color: "#94A3B8", fontSize: 11.5 }}>({h.org_code})</span>
                          </td>
                          <td style={{ padding: "7px 10px" }}>{h.org_level_label}</td>
                          <td className="tabular" style={{ padding: "7px 10px", textAlign: "right" }}>{(Number(h.share_ratio || 0) * 100).toFixed(2)}%</td>
                          <td className="tabular" style={{ padding: "7px 10px", textAlign: "right" }}>¥{h.quota_amount}</td>
                          <td className="tabular" style={{ padding: "7px 10px", textAlign: "right" }}>¥{h.used_amount}</td>
                          <td className="tabular" style={{ padding: "7px 10px", textAlign: "right" }}>{(Number(h.usage_ratio || 0) * 100).toFixed(2)}%</td>
                          <td style={{ padding: "7px 10px" }}>
                            <span style={{ background: badge.bg, color: badge.color, padding: "2px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 600 }}>{badge.text}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Wallet size={16} color="#0D9488" />
              <span style={{ fontWeight: 700, fontSize: 14 }}>新增 / 调整院科年度医保额度</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "110px 160px 180px 160px auto", gap: 10, alignItems: "end" }}>
              <label style={{ fontSize: 12, color: "#475569" }}>
                年度
                <input className="input" value={bYear} onChange={(e) => setBYear(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                科室编码
                <input className="input" value={bDeptCode} onChange={(e) => setBDeptCode(e.target.value)} style={{ width: "100%", marginTop: 4 }} placeholder="HOSPITAL 或科室码" />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                科室名称
                <input className="input" value={bDeptName} onChange={(e) => setBDeptName(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                预算额度（元）
                <input className="input" value={bQuota} onChange={(e) => setBQuota(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <button type="button" className="btn btn-primary" disabled={loading || configReadOnly} onClick={() => void handleSaveBudget()}>保存额度</button>
            </div>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>预算额度执行与预警（{budgets.length} 项）</span>
              <button type="button" className="btn btn-sm" onClick={() => void loadBudgets()} disabled={loading}><RefreshCw size={13} /> 刷新</button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 10px" }}>年度</th>
                    <th style={{ padding: "8px 10px" }}>科室</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>额度上限</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>已使用</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>使用率</th>
                    <th style={{ padding: "8px 10px" }}>预警状态</th>
                  </tr>
                </thead>
                <tbody>
                  {budgets.map((b, idx) => {
                    const lvl = b.alert_level;
                    const badge =
                      lvl === "exceeded"
                        ? { text: "已超额", bg: "#FEE2E2", color: "#991B1B" }
                        : lvl === "warn"
                        ? { text: "临近预警", bg: "#FEF3C7", color: "#92400E" }
                        : { text: "正常", bg: "#DCFCE7", color: "#166534" };
                    return (
                      <tr key={`${b.fiscal_year}-${b.dept_code}-${idx}`} style={{ borderTop: "1px solid #F1F5F9" }}>
                        <td style={{ padding: "8px 10px" }}>{b.fiscal_year}</td>
                        <td style={{ padding: "8px 10px" }}><strong>{b.dept_name}</strong> <span style={{ color: "#94A3B8", fontSize: 11.5 }}>({b.dept_code})</span></td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{b.quota_amount}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{b.used_amount}</td>
                        <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                          {b.usage_ratio || b.used_ratio ? `${(Number(b.usage_ratio || b.used_ratio) * 100).toFixed(2)}%` : "-"}
                        </td>
                        <td style={{ padding: "8px 10px" }}>
                          <span style={{ background: badge.bg, color: badge.color, padding: "2px 8px", borderRadius: 999, fontSize: 11.5, fontWeight: 600 }}>{badge.text}</span>
                        </td>
                      </tr>
                    );
                  })}
                  {budgets.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 28, textAlign: "center", color: "#94A3B8" }}>暂无预算额度记录</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {subTab === "tx2301" && (
        <>
          <div className="card" style={{ padding: 16 }}>
            {configReadOnly && (
              <div
                style={{
                  padding: "8px 11px",
                  borderRadius: 7,
                  background: "#EEF2FF",
                  border: "1px solid #C7D2FE",
                  color: "#3730A3",
                  fontSize: 12,
                  marginBottom: 10
                }}
              >
                非医保白名单由总院统一维护（只读展示）；下方 2301 交易功能可正常使用。
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <ShieldAlert size={16} color="#0D9488" />
              <span style={{ fontWeight: 700, fontSize: 14 }}>2301 不上传编码白名单（no_insur_item，{noInsurItems.length} 项）</span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "180px 220px 1fr auto", gap: 10, alignItems: "end", marginBottom: 14 }}>
              <label style={{ fontSize: 12, color: "#475569" }}>
                项目编码
                <input className="input" value={niCode} onChange={(e) => setNiCode(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                项目名称
                <input className="input" value={niName} onChange={(e) => setNiName(e.target.value)} style={{ width: "100%", marginTop: 4 }} />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                排除原因
                <input className="input" value={niReason} onChange={(e) => setNiReason(e.target.value)} style={{ width: "100%", marginTop: 4 }} placeholder="如 院内自费材料不参与医保2301上传" />
              </label>
              <button type="button" className="btn btn-primary" disabled={loading || configReadOnly} onClick={() => void handleAddNoInsur()}><Plus size={14} /> 加入白名单</button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 10px" }}>编码</th>
                    <th style={{ padding: "8px 10px" }}>名称</th>
                    <th style={{ padding: "8px 10px" }}>原因</th>
                    <th style={{ padding: "8px 10px" }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {noInsurItems.map((it) => (
                    <tr key={it.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>{it.item_code}</td>
                      <td style={{ padding: "8px 10px" }}>{it.item_name || "-"}</td>
                      <td style={{ padding: "8px 10px" }}>{it.reason || "-"}</td>
                      <td style={{ padding: "8px 10px" }}>
                        <button type="button" className="btn btn-sm" disabled={configReadOnly} onClick={() => void handleDeleteNoInsur(it.id)}><Trash2 size={13} color={configReadOnly ? "#94A3B8" : "#DC2626"} /> 移除</button>
                      </td>
                    </tr>
                  ))}
                  {noInsurItems.length === 0 && (
                    <tr><td colSpan={4} style={{ padding: 18, textAlign: "center", color: "#94A3B8" }}>暂无白名单项</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card" style={{ padding: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <span style={{ fontWeight: 700, fontSize: 14 }}>医保交易幂等流水（9001/9002/1301/2301/2302/2303）</span>
              <button type="button" className="btn btn-sm" onClick={() => void loadTxAndWhitelist()} disabled={loading}><RefreshCw size={13} /> 刷新</button>
            </div>
            <div style={{ overflowX: "auto" }}>
              <table className="va-table" style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "8px 10px" }}>交易码</th>
                    <th style={{ padding: "8px 10px" }}>幂等键</th>
                    <th style={{ padding: "8px 10px" }}>状态</th>
                    <th style={{ padding: "8px 10px", textAlign: "right" }}>金额</th>
                    <th style={{ padding: "8px 10px" }}>上传/跳过项</th>
                    <th style={{ padding: "8px 10px" }}>时间</th>
                  </tr>
                </thead>
                <tbody>
                  {txLogs.map((l) => (
                    <tr key={l.id} style={{ borderTop: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace", fontWeight: 700 }}>{l.txn_code}</td>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace", fontSize: 11.5 }}>{l.idempotency_key}</td>
                      <td style={{ padding: "8px 10px" }}>{l.status}</td>
                      <td style={{ padding: "8px 10px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>¥{l.total_amount}</td>
                      <td style={{ padding: "8px 10px" }}>{l.uploaded_count} / {l.skipped_count}</td>
                      <td style={{ padding: "8px 10px", fontSize: 11.5, color: "#64748B" }}>{l.created_at || "-"}</td>
                    </tr>
                  ))}
                  {txLogs.length === 0 && (
                    <tr><td colSpan={6} style={{ padding: 24, textAlign: "center", color: "#94A3B8" }}>暂无交易流水</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {allocModalOpen && poolData && (
        <div className="modal-backdrop" onClick={() => setAllocModalOpen(false)}>
          <div className="modal-box" style={{ width: "min(620px, 94vw)" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 10 }}>
              医共体医保总额打包付费拆解下达（{bYear} 年度）
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 12 }}>
              <label style={{ fontSize: 12, color: "#475569" }}>
                总额池上限（元）
                <input className="input tabular" style={{ width: "100%", marginTop: 4 }} value={allocTotal} onChange={(e) => setAllocTotal(e.target.value)} />
              </label>
              <label style={{ fontSize: 12, color: "#475569" }}>
                预警阈值（0~1）
                <input className="input tabular" style={{ width: "100%", marginTop: 4 }} value={allocWarnRatio} onChange={(e) => setAllocWarnRatio(e.target.value)} />
              </label>
            </div>
            <div style={{ maxHeight: 280, overflowY: "auto", border: "1px solid #E2E8F0", borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
                <thead>
                  <tr style={{ background: "#F8FAFC", textAlign: "left", color: "#475569" }}>
                    <th style={{ padding: "7px 10px" }}>机构</th>
                    <th style={{ padding: "7px 10px" }}>角色</th>
                    <th style={{ padding: "7px 10px", textAlign: "right" }}>权重 / 比例</th>
                  </tr>
                </thead>
                <tbody>
                  {poolData.hospitals.map((h) => (
                    <tr key={h.org_code} style={{ borderTop: "1px solid #F1F5F9" }}>
                      <td style={{ padding: "7px 10px" }}><strong>{h.org_name}</strong> ({h.org_code})</td>
                      <td style={{ padding: "7px 10px" }}>{h.org_role === "primary" ? "牵头总院" : h.org_level_label}</td>
                      <td style={{ padding: "7px 10px", textAlign: "right" }}>
                        <input
                          className="input tabular"
                          style={{ width: 110, textAlign: "right", padding: "4px 8px" }}
                          value={allocRatios[h.org_code] ?? h.share_ratio ?? "1.0000"}
                          onChange={(e) => setAllocRatios((prev) => ({ ...prev, [h.org_code]: e.target.value }))}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 11.5, color: "#64748B", marginTop: 8 }}>
              系统将自动按权重归一化分配至 4 位小数精度，并由最后一家机构吸收舍入尾差，保证各院之和严格等于总额池。
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
              <button type="button" className="btn" onClick={() => setAllocModalOpen(false)}>取消</button>
              <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void handleAllocatePool()}>
                确认拆解下达
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InsurCenterModule;
