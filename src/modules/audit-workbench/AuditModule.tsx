import React, { useCallback, useEffect, useMemo, useState } from "react";
import { PaginationBar } from "../../components/PaginationBar";
import { apiFetch } from "../../lib/api";
import { formatLocalDate, formatLocalDateTime } from "../../lib/datetime";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { ApprovalPolicyTab } from "../../views/audit-workbench/ApprovalPolicyTab";
import { AuditWorkbench } from "../../views/audit-workbench/AuditWorkbench";
import { PreOrderMonitorTab } from "../../views/audit-workbench/PreOrderMonitorTab";
import { PreUploadCenterTab } from "../../views/audit-workbench/PreUploadCenterTab";
import { SPECIAL_TYPE_LABEL } from "../../views/audit-workbench/auditTypes";
import { PatrolCenterTab } from "../../views/catalog-map/PatrolCenterTab";
import { PreDischargeDictTab } from "../../views/pull-config/PreDischargeDictTab";
import { PolicyConfigPanel } from "../../views/rule-studio/PolicyConfigPanel";

const APPROVAL_TYPE_LABEL: Record<string, string> = {
  ...SPECIAL_TYPE_LABEL,
  fixed_appr: "固定费用免收审批",
  fixed_appr_item: "定点项目特批备案"
};

interface LedgerEventRow {
  id: number;
  event_type: string;
  actor_name_snapshot?: string | null;
  created_at?: string | null;
  event_detail?: Record<string, unknown>;
}

interface ApprovalRow {
  id: number;
  encounter_id?: number | null;
  approval_type: string;
  item_or_diag_code?: string | null;
  status: string;
  reason_text?: string | null;
  valid_until?: string | null;
  actor_id?: string | null;
  actor_name_snapshot?: string | null;
  created_at?: string | null;
  visit_no?: string | null;
  patient_name_masked?: string | null;
  dept_name?: string | null;
  doctor_name?: string | null;
  primary_diag_code?: string | null;
  primary_diag_name?: string | null;
  encounter_status?: string | null;
}

export const AuditModule: React.FC<{
  subTab: string;
  nav: NavTarget;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, nav, onNavigate }) => {
  const { isDelegatedSpoke } = useModules();
  const [ledgerTab, setLedgerTab] = useState<"approvals" | "events" | "writeoffs">("approvals");
  const [approvals, setApprovals] = useState<ApprovalRow[]>([]);
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<"all" | "approved" | "revoked">("all");
  const [approvalKw, setApprovalKw] = useState("");
  const [approvalPage, setApprovalPage] = useState(1);
  const approvalPageSize = 10;
  const [revokingId, setRevokingId] = useState<number | null>(null);
  const [events, setEvents] = useState<LedgerEventRow[]>([]);
  const [settingsTab, setSettingsTab] = useState<"policy" | "approval_policy" | "dict">("policy");
  const [notice, setNotice] = useState<{ msg: string; isErr?: boolean } | null>(null);

  const notify = useCallback((msg: string, isErr?: boolean) => {
    setNotice({ msg, isErr });
    window.setTimeout(() => setNotice((cur) => (cur?.msg === msg ? null : cur)), 3500);
  }, []);

  const loadApprovals = useCallback(async () => {
    try {
      const r = await apiFetch<ApprovalRow[]>("/api/v1/special-approvals");
      setApprovals(Array.isArray(r) ? r : []);
    } catch {
      setApprovals([]);
    }
  }, []);

  const revokeApproval = useCallback(
    async (row: ApprovalRow) => {
      if (!window.confirm(`确认撤销特批凭证 #${row.id}？撤销后相关核准将失效。`)) return;
      setRevokingId(row.id);
      try {
        await apiFetch(`/api/v1/special-approvals/${row.id}/revoke`, {
          method: "POST",
          body: JSON.stringify({ reason: "台账人工撤销特批" })
        });
        notify(`已撤销特批凭证 #${row.id}`);
        await loadApprovals();
      } catch (e) {
        notify(e instanceof Error ? e.message : "撤销特批失败", true);
      } finally {
        setRevokingId(null);
      }
    },
    [loadApprovals, notify]
  );

  const filteredApprovals = useMemo(() => {
    const kw = approvalKw.trim().toLowerCase();
    return approvals.filter((a) => {
      if (approvalStatusFilter !== "all" && a.status !== approvalStatusFilter) return false;
      if (!kw) return true;
      const typeLabel = APPROVAL_TYPE_LABEL[a.approval_type] || a.approval_type;
      const hay = [
        String(a.id),
        a.encounter_id ? String(a.encounter_id) : "",
        a.visit_no || "",
        a.patient_name_masked || "",
        a.dept_name || "",
        a.doctor_name || "",
        a.primary_diag_code || "",
        a.primary_diag_name || "",
        a.approval_type,
        typeLabel,
        a.item_or_diag_code || "",
        a.reason_text || "",
        a.actor_name_snapshot || ""
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(kw);
    });
  }, [approvals, approvalStatusFilter, approvalKw]);

  const safeApprovalPage = Math.min(approvalPage, Math.max(1, Math.ceil(filteredApprovals.length / approvalPageSize)));
  const pagedApprovals = useMemo(
    () => filteredApprovals.slice((safeApprovalPage - 1) * approvalPageSize, safeApprovalPage * approvalPageSize),
    [filteredApprovals, safeApprovalPage]
  );

  useEffect(() => {
    if (subTab !== "ledgers") return;
    if (ledgerTab === "approvals") {
      void loadApprovals();
    } else if (ledgerTab === "events") {
      void apiFetch<LedgerEventRow[]>("/api/v1/audit/events?limit=50")
        .then((r) => setEvents(Array.isArray(r) ? r : []))
        .catch(() => setEvents([]));
    } else {
      void apiFetch<LedgerEventRow[]>("/api/v1/patrol/writeoffs?limit=50")
        .then((r) => setEvents(Array.isArray(r) ? r : []))
        .catch(() => setEvents([]));
    }
  }, [subTab, ledgerTab, loadApprovals]);

  if (subTab === "pre_order_monitor") {
    return <PreOrderMonitorTab onNavigate={onNavigate} />;
  }

  if (subTab === "patrol") {
    return <PatrolCenterTab />;
  }

  if (subTab === "settings" && isDelegatedSpoke) {
    return (
      <div className="card" style={{ padding: 36, textAlign: "center", maxWidth: 480, margin: "32px auto" }}>
        <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A", marginBottom: 6 }}>
          审签策略已由牵头总院代管
        </div>
        <div style={{ fontSize: 13, color: "#64748B", lineHeight: 1.6 }}>
          当前分院处于代管模式，审核策略、审批流配置与预出院字典由牵头总院统一维护，本地仅保留审签工作台与申诉处置。
        </div>
      </div>
    );
  }

  if (subTab === "pre_upload") {
    return (
      <PreUploadCenterTab
        focusEncounterId={nav.entityId}
        initialDeptCode={nav.deptCode}
        onNavigate={onNavigate}
      />
    );
  }

  if (subTab === "settings") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="card" style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>临床合规智审 · 专属策略与字典</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              归属于审签业务模块（原“基础设置”已拆解归位），仅管理审核开关、科室覆写与预出院基础字典。
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className={`btn btn-sm ${settingsTab === "policy" ? "btn-primary" : ""}`} onClick={() => setSettingsTab("policy")}>
              医院与审核开关
            </button>
            <button type="button" className={`btn btn-sm ${settingsTab === "approval_policy" ? "btn-primary" : ""}`} onClick={() => setSettingsTab("approval_policy")}>
              审批路由策略
            </button>
            <button type="button" className={`btn btn-sm ${settingsTab === "dict" ? "btn-primary" : ""}`} onClick={() => setSettingsTab("dict")}>
              预出院基础字典
            </button>
          </div>
        </div>
        {notice && (
          <div className="card" style={{ padding: "9px 14px", fontSize: 13, background: notice.isErr ? "#FEF2F2" : "#F0FDF4", borderColor: notice.isErr ? "#FECACA" : "#BBF7D0" }}>
            {notice.msg}
          </div>
        )}
        {settingsTab === "policy" ? (
          <PolicyConfigPanel
            onNotify={notify}
            onSwitchSettingsTab={(t) => {
              if (t === "patrol") onNavigate({ tab: "audit", subTab: "patrol" });
              else if (t === "emr") onNavigate({ tab: "data_hub", subTab: "emr" });
              else if (t === "pre_upload") onNavigate({ tab: "audit", subTab: "pre_upload" });
              else setSettingsTab("dict");
            }}
          />
        ) : settingsTab === "approval_policy" ? (
          <ApprovalPolicyTab onNotify={notify} />
        ) : (
          <PreDischargeDictTab onNotify={notify} />
        )}
      </div>
    );
  }

  if (subTab === "ledgers") {
    const nowMs = Date.now();
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div
          className="card"
          style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}
        >
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className={`btn btn-sm ${ledgerTab === "approvals" ? "btn-primary" : ""}`} onClick={() => setLedgerTab("approvals")}>特批凭证台账</button>
            <button type="button" className={`btn btn-sm ${ledgerTab === "writeoffs" ? "btn-primary" : ""}`} onClick={() => setLedgerTab("writeoffs")}>自动销账流水</button>
            <button type="button" className={`btn btn-sm ${ledgerTab === "events" ? "btn-primary" : ""}`} onClick={() => setLedgerTab("events")}>审签审计日志</button>
          </div>
          {ledgerTab === "approvals" && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div className="va-seg" style={{ padding: 2 }}>
                {([
                  ["all", "全部"],
                  ["approved", "生效中"],
                  ["revoked", "已撤销"]
                ] as const).map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    className={`va-seg-btn ${approvalStatusFilter === val ? "active-white" : ""}`}
                    style={{ height: 24, fontSize: 11.5, padding: "0 9px" }}
                    onClick={() => {
                      setApprovalStatusFilter(val);
                      setApprovalPage(1);
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              <input
                className="input"
                style={{ width: 220, height: 30, fontSize: 12 }}
                placeholder="搜患者 / 住院号 / 编码 / 原因..."
                value={approvalKw}
                onChange={(e) => {
                  setApprovalKw(e.target.value);
                  setApprovalPage(1);
                }}
              />
              <span style={{ fontSize: 12, color: "#64748B", whiteSpace: "nowrap" }}>
                共 <strong className="tabular">{filteredApprovals.length}</strong> 条
              </span>
            </div>
          )}
        </div>
        {notice && (
          <div className="card" style={{ padding: "9px 14px", fontSize: 13, background: notice.isErr ? "#FEF2F2" : "#F0FDF4", borderColor: notice.isErr ? "#FECACA" : "#BBF7D0" }}>
            {notice.msg}
          </div>
        )}
        <div className="card" style={{ padding: 0, overflow: "hidden" }}>
          {ledgerTab === "approvals" ? (
            <>
              <div style={{ overflowX: "auto" }}>
                <table className="va-table" style={{ width: "100%", minWidth: 1180, fontSize: 12.5 }}>
                  <thead>
                    <tr>
                      <th style={{ whiteSpace: "nowrap" }}>凭证编号</th>
                      <th style={{ whiteSpace: "nowrap" }}>患者 / 住院号</th>
                      <th style={{ whiteSpace: "nowrap" }}>科室 / 管床医生</th>
                      <th>主诊断</th>
                      <th style={{ whiteSpace: "nowrap" }}>特批类型</th>
                      <th style={{ whiteSpace: "nowrap" }}>特批编码 / 范围</th>
                      <th style={{ minWidth: 200 }}>特批依据 / 原因</th>
                      <th style={{ whiteSpace: "nowrap" }}>审批人 / 签发时间</th>
                      <th style={{ whiteSpace: "nowrap" }}>状态 / 有效期</th>
                      <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>操作</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pagedApprovals.map((a) => {
                      const diagText = [a.primary_diag_code, a.primary_diag_name].filter(Boolean).join(" ");
                      const isRevoked = a.status === "revoked";
                      const isPending = a.status === "pending";
                      const isExpired = !isRevoked && !isPending && Boolean(a.valid_until && Date.parse(a.valid_until) < nowMs);
                      const statusCls = isRevoked ? "va-pill-slate" : isPending || isExpired ? "va-pill-amber" : "va-pill-emerald";
                      const statusLabel = isRevoked
                        ? "已撤销"
                        : isPending
                          ? "待审批"
                          : isExpired
                            ? "已过期"
                            : a.status === "approved"
                              ? "生效中"
                              : a.status;
                      const isCodeSameAsVisit = Boolean(a.item_or_diag_code && a.visit_no && a.item_or_diag_code.trim() === a.visit_no.trim());
                      return (
                        <tr key={a.id}>
                          <td style={{ fontFamily: "ui-monospace, monospace", fontWeight: 700, whiteSpace: "nowrap" }}>
                            #{a.id}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <div style={{ fontWeight: 600, color: "#0F172A" }}>
                              {a.patient_name_masked || (a.visit_no ? "历史归档患者" : a.encounter_id ? `病案#${a.encounter_id}` : "院级通用")}
                            </div>
                            <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>
                              {a.visit_no ? `住院号 ${a.visit_no}` : a.encounter_id ? `ID:${a.encounter_id}` : "不限单次就诊"}
                            </div>
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <div style={{ color: "#0F172A" }}>{a.dept_name || "—"}</div>
                            {a.doctor_name && <div style={{ fontSize: 11, color: "#94A3B8" }}>{a.doctor_name}</div>}
                          </td>
                          <td
                            title={diagText || undefined}
                            style={{ maxWidth: 190, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "#334155" }}
                          >
                            {diagText || "—"}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <span className="va-pill va-pill-sky" style={{ fontSize: 11, padding: "2px 8px", whiteSpace: "nowrap" }}>
                              {APPROVAL_TYPE_LABEL[a.approval_type] || a.approval_type}
                            </span>
                          </td>
                          <td
                            title={a.item_or_diag_code || undefined}
                            style={{ fontFamily: isCodeSameAsVisit ? "inherit" : "ui-monospace, monospace", fontSize: 12, color: isCodeSameAsVisit ? "#64748B" : "#334155", whiteSpace: "nowrap" }}
                          >
                            {isCodeSameAsVisit ? "整案/按就诊号特批" : a.item_or_diag_code || "整案/不限项目"}
                          </td>
                          <td style={{ color: "#334155", lineHeight: 1.45, maxWidth: 260, wordBreak: "break-word" }}>
                            {a.reason_text || "—"}
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <div style={{ color: "#0F172A", fontWeight: 500 }}>{a.actor_name_snapshot || "system"}</div>
                            <div style={{ fontSize: 11, color: "#94A3B8", fontFamily: "ui-monospace, monospace" }}>
                              {formatLocalDateTime(a.created_at, { includeSeconds: false })}
                            </div>
                          </td>
                          <td style={{ whiteSpace: "nowrap" }}>
                            <div>
                              <span className={`va-pill ${statusCls}`} style={{ fontSize: 10.5, padding: "1px 8px", whiteSpace: "nowrap" }}>
                                {statusLabel}
                              </span>
                            </div>
                            <div style={{ fontSize: 11, color: "#94A3B8", marginTop: 2, fontFamily: a.valid_until ? "ui-monospace, monospace" : "inherit" }}>
                              {a.valid_until ? `至 ${formatLocalDate(a.valid_until)}` : "本次就诊有效"}
                            </div>
                          </td>
                          <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                            <div style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                              {a.encounter_id && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: "2px 8px", fontSize: 11.5 }}
                                  onClick={() => onNavigate({ tab: "audit", subTab: "workbench", entityId: a.encounter_id! })}
                                >
                                  查看病案
                                </button>
                              )}
                              {a.status === "approved" && (
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ padding: "2px 8px", fontSize: 11.5, color: "#DC2626", borderColor: "#FECACA" }}
                                  disabled={revokingId === a.id}
                                  onClick={() => void revokeApproval(a)}
                                >
                                  {revokingId === a.id ? "撤销中..." : "撤销"}
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {pagedApprovals.length === 0 && (
                      <tr>
                        <td colSpan={10} style={{ padding: 32, textAlign: "center", color: "#64748B" }}>
                          {approvals.length === 0 ? "暂无特批凭证记录" : "当前筛选条件下无匹配的特批凭证"}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div style={{ padding: "10px 14px", borderTop: "1px solid #EEF2F6" }}>
                <PaginationBar
                  total={filteredApprovals.length}
                  page={safeApprovalPage}
                  pageSize={approvalPageSize}
                  onPageChange={setApprovalPage}
                />
              </div>
            </>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E6EAF2", textAlign: "left" }}><th style={{ padding: "10px 14px" }}>ID</th><th style={{ padding: "10px 14px" }}>事件类型</th><th style={{ padding: "10px 14px" }}>操作人</th><th style={{ padding: "10px 14px" }}>时间</th></tr></thead>
              <tbody>
                {events.map((ev) => (
                  <tr key={ev.id} style={{ borderBottom: "1px solid #F1F5F9" }}>
                    <td style={{ padding: "10px 14px" }}>#{ev.id}</td>
                    <td style={{ padding: "10px 14px", fontFamily: "ui-monospace, monospace" }}>{ev.event_type}</td>
                    <td style={{ padding: "10px 14px" }}>{ev.actor_name_snapshot || "system"}</td>
                    <td style={{ padding: "10px 14px", color: "#64748B" }}>{formatLocalDateTime(ev.created_at)}</td>
                  </tr>
                ))}
                {events.length === 0 && <tr><td colSpan={4} style={{ padding: 28, textAlign: "center", color: "#64748B" }}>暂无流水记录</td></tr>}
              </tbody>
            </table>
          )}
        </div>
      </div>
    );
  }

  return (
    <AuditWorkbench
      focusEncounterId={nav.entityId}
      initialDeptCode={nav.deptCode}
      initialQueueFilter={nav.queueFilter}
      initialSceneMode={nav.scene === "pre_order" ? "pre_order" : "workbench"}
      onOpenWiki={(pageId) => onNavigate({ tab: "wiki", subTab: "pages", entityId: pageId })}
      onOpenRule={
        isDelegatedSpoke
          ? undefined
          : (ruleId) => onNavigate({ tab: "rules", subTab: "editor", entityId: ruleId })
      }
      onOpenModuleHub={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
      onOpenApprovalCategory={(category) => {
        if (category === "fixed_appr" || category === "repeat_hospitalization" || category === "special_item_quota") {
          onNavigate({ tab: "audit", subTab: "ledgers" });
        } else if (category === "pre_order_force") {
          onNavigate({ tab: "audit", subTab: "workbench", queueFilter: "pre_order", scene: "pre_order" });
        } else {
          onNavigate({ tab: "audit", subTab: "workbench", queueFilter: category === "mid_appeal" || category === "self_to_insur" ? "appealing" : undefined });
        }
      }}
    />
  );
};

export default AuditModule;
