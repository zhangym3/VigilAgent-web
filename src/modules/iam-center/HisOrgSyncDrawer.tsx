import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Users,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import {
  HisDeptSyncPreviewRes,
  HisDeptSyncRunRes,
  HisOrgSyncStatusRes,
  HisSsoConfigRes,
  HisStaffSyncPreviewRes,
  HisStaffSyncRunRes
} from "./iamTypes";

interface HisOrgSyncDrawerProps {
  open: boolean;
  initialTab?: "depts" | "staff" | "sso";
  onClose: () => void;
  onSynced?: () => void;
  onJumpPendingUsers?: () => void;
}

export const HisOrgSyncDrawer: React.FC<HisOrgSyncDrawerProps> = ({
  open,
  initialTab = "depts",
  onClose,
  onSynced,
  onJumpPendingUsers
}) => {
  const [tab, setTab] = useState<"depts" | "staff" | "sso">(initialTab);
  const [status, setStatus] = useState<HisOrgSyncStatusRes | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // Dept options & results
  const [disableDemoDepts, setDisableDemoDepts] = useState(false);
  const [disableMissingDepts, setDisableMissingDepts] = useState(false);
  const [deptPreview, setDeptPreview] = useState<HisDeptSyncPreviewRes | null>(null);
  const [deptRunRes, setDeptRunRes] = useState<HisDeptSyncRunRes | null>(null);

  // Staff options & results
  const [disableMissingStaff, setDisableMissingStaff] = useState(false);
  const [initialPwd, setInitialPwd] = useState("");
  const [staffPreview, setStaffPreview] = useState<HisStaffSyncPreviewRes | null>(null);
  const [staffRunRes, setStaffRunRes] = useState<HisStaffSyncRunRes | null>(null);

  // SSO config
  const [ssoForm, setSsoForm] = useState<HisSsoConfigRes>({
    sso_enabled: true,
    sso_secret_configured: false,
    sso_secret_masked: "",
    sso_ticket_ttl_sec: 120,
    sso_auto_activate_pending: false,
    sso_jit_create: false,
    default_post_code: "doctor_post",
    default_role_code: "doctor"
  });
  const [newPlainSecret, setNewPlainSecret] = useState("");
  const prevOpenRef = useRef(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch<HisOrgSyncStatusRes>("/api/v1/iam/his-sync/status");
      setStatus(res);
      setSsoForm(res.sso);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "加载同步状态失败");
    }
  }, []);

  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;
    setTab(initialTab);
    setMsg("");
    setErr("");
    setDeptPreview(null);
    setDeptRunRes(null);
    setStaffPreview(null);
    setStaffRunRes(null);
    setNewPlainSecret("");
    void loadStatus();
  }, [open, initialTab, loadStatus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const copyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text).then(
      () => setMsg(`已复制${label}`),
      () => setErr(`复制${label}失败，请手动选取`)
    );
  };

  const handlePreviewDepts = async () => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<HisDeptSyncPreviewRes>("/api/v1/iam/his-sync/depts/preview", {
        method: "POST",
        body: JSON.stringify({ sample_limit: 20 })
      });
      setDeptPreview(res);
      if (!res.ok && res.detail) setErr(res.detail);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "试拉部门预览失败");
    } finally {
      setBusy(false);
    }
  };

  const handleSyncDepts = async () => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<HisDeptSyncRunRes>("/api/v1/iam/his-sync/depts", {
        method: "POST",
        body: JSON.stringify({
          disable_demo_depts: disableDemoDepts,
          disable_missing: disableMissingDepts
        })
      });
      setDeptRunRes(res);
      if (res.ok) {
        setMsg(res.detail);
        void loadStatus();
        onSynced?.();
      } else {
        setErr(res.detail || "同步部门失败");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "同步部门失败");
    } finally {
      setBusy(false);
    }
  };

  const handlePreviewStaff = async () => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<HisStaffSyncPreviewRes>("/api/v1/iam/his-sync/staff/preview", {
        method: "POST",
        body: JSON.stringify({ sample_limit: 20 })
      });
      setStaffPreview(res);
      if (!res.ok && res.detail) setErr(res.detail);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "试拉人员预览失败");
    } finally {
      setBusy(false);
    }
  };

  const handleSyncStaff = async () => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<HisStaffSyncRunRes>("/api/v1/iam/his-sync/staff", {
        method: "POST",
        body: JSON.stringify({
          default_status: "pending",
          initial_password: initialPwd.trim() || undefined,
          disable_missing: disableMissingStaff
        })
      });
      setStaffRunRes(res);
      if (res.ok) {
        setMsg(res.detail);
        void loadStatus();
        onSynced?.();
      } else {
        setErr(res.detail || "同步人员失败");
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "同步人员失败");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSso = async () => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<HisSsoConfigRes>("/api/v1/iam/his-sso/config", {
        method: "PUT",
        body: JSON.stringify({
          sso_enabled: ssoForm.sso_enabled,
          sso_ticket_ttl_sec: Number(ssoForm.sso_ticket_ttl_sec) || 120,
          sso_auto_activate_pending: ssoForm.sso_auto_activate_pending,
          sso_jit_create: ssoForm.sso_jit_create,
          default_post_code: ssoForm.default_post_code,
          default_role_code: ssoForm.default_role_code
        })
      });
      setSsoForm(res);
      setMsg("已保存 HIS 免密 SSO 配置");
      void loadStatus();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "保存 SSO 配置失败");
    } finally {
      setBusy(false);
    }
  };

  const handleRotateSecret = async () => {
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      const res = await apiFetch<HisSsoConfigRes>("/api/v1/iam/his-sso/rotate-secret", {
        method: "POST"
      });
      setSsoForm(res);
      if (res.sso_secret_plaintext) {
        setNewPlainSecret(res.sso_secret_plaintext);
      }
      setMsg("已生成新 SSO 签名密钥，请立即复制并交由 HIS 方配置");
      void loadStatus();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "轮换密钥失败");
    } finally {
      setBusy(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "http://host:port";
  const ssoDemoUrl = `${origin}/#/his-sso?tenant_org_id=DEFAULT&staff_id={staff_id}&staff_code={staff_code}&dept_id={dept_id}&timestamp={unix_sec}&nonce={uuid}&signature={hmac_sha256_hex}`;

  return (
    <div className="iam-drawer-backdrop" onClick={onClose}>
      <div
        className="iam-drawer"
        style={{ width: "min(640px, 96vw)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="iam-drawer-head">
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
              HIS 组织 / 人员同步与免密 SSO
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              支持模式 A（HIS 工号 + 本系统密码，默认待激活）与模式 B（HMAC-SHA256 签名免密 SSO）
            </div>
          </div>
          <button type="button" className="va-icon-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="iam-drawer-body" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Mode Tabs */}
          <div className="va-seg" style={{ display: "flex", width: "100%" }}>
            <button
              type="button"
              className={`va-seg-btn ${tab === "depts" ? "active" : ""}`}
              style={{ flex: 1, justifyContent: "center" }}
              onClick={() => { setTab("depts"); setErr(""); setMsg(""); }}
            >
              <Building2 size={13} /> 同步部门 (org_dept)
            </button>
            <button
              type="button"
              className={`va-seg-btn ${tab === "staff" ? "active" : ""}`}
              style={{ flex: 1, justifyContent: "center" }}
              onClick={() => { setTab("staff"); setErr(""); setMsg(""); }}
            >
              <Users size={13} /> 同步人员 (org_staff)
            </button>
            <button
              type="button"
              className={`va-seg-btn ${tab === "sso" ? "active" : ""}`}
              style={{ flex: 1, justifyContent: "center" }}
              onClick={() => { setTab("sso"); setErr(""); setMsg(""); }}
            >
              <KeyRound size={13} /> 免密 SSO 配置
            </button>
          </div>

          {err && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                color: "#991B1B",
                fontSize: 12,
                display: "flex",
                alignItems: "flex-start",
                gap: 7
              }}
            >
              <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{err}</span>
            </div>
          )}

          {msg && (
            <div
              style={{
                padding: "9px 12px",
                borderRadius: 8,
                background: "#F0FDF4",
                border: "1px solid #BBF7D0",
                color: "#166534",
                fontSize: 12,
                display: "flex",
                alignItems: "flex-start",
                gap: 7
              }}
            >
              <CheckCircle2 size={15} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{msg}</span>
            </div>
          )}

          {/* Tab 1: Dept Sync */}
          {tab === "depts" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: status?.org_dept.configured ? "#F0FDF4" : "#FFFBEB",
                  border: `1px solid ${status?.org_dept.configured ? "#BBF7D0" : "#FDE68A"}`,
                  fontSize: 12,
                  color: "#334155",
                  lineHeight: 1.6
                }}
              >
                {status?.org_dept.configured ? (
                  <>
                    契约就绪：<strong className="iam-mono">{status.org_dept.ds_code}.{status.org_dept.source_table}</strong>
                    {" · "}本地部门 {status.org_dept.local_count} 个 · HIS 同步部门 {status.org_dept.his_count} 个
                  </>
                ) : (
                  <>尚未绑定 <code>org_dept</code> 契约，请先前往「数据接入枢纽 → HIS契约与ESB」完成绑定。</>
                )}
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 7, fontSize: 12.5 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={disableDemoDepts}
                    onChange={(e) => setDisableDemoDepts(e.target.checked)}
                  />
                  <span>停用内置演示临床科室（心内科 / 呼吸内科 / 骨科），保留 ROOT 与管理部门</span>
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={disableMissingDepts}
                    onChange={(e) => setDisableMissingDepts(e.target.checked)}
                  />
                  <span>软停用 HIS 源端已消失的历史同步科室（不物理删除，避免断链）</span>
                </label>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="va-btn va-btn-sm" disabled={busy} onClick={() => void handlePreviewDepts()}>
                  <Eye size={13} /> 试拉预览
                </button>
                <button type="button" className="va-btn va-btn-accent va-btn-sm" disabled={busy} onClick={() => void handleSyncDepts()}>
                  <RefreshCw size={13} /> {busy ? "同步中..." : "开始同步部门"}
                </button>
              </div>

              {deptPreview?.ok && (
                <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, overflow: "hidden" }}>
                  <div style={{ padding: "8px 12px", background: "#F8FAFC", fontSize: 12, fontWeight: 600 }}>
                    共拉取 {deptPreview.total} 个科室（含父子层级 {deptPreview.has_parent_count ?? 0} 个 / 停用 {deptPreview.inactive_count ?? 0} 个）
                  </div>
                  <div style={{ maxHeight: 240, overflowY: "auto" }}>
                    <table className="iam-table" style={{ fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th>HIS科室ID</th>
                          <th>名称</th>
                          <th>类型</th>
                          <th>状态</th>
                        </tr>
                      </thead>
                      <tbody>
                        {deptPreview.sample_items.map((d) => (
                          <tr key={d.dept_id}>
                            <td className="iam-mono">{d.dept_id}</td>
                            <td>{d.dept_name}</td>
                            <td>{d.dept_type}</td>
                            <td>{d.is_inactive ? "停用" : "启用"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {deptRunRes?.ok && (
                <div style={{ fontSize: 12, padding: "10px 12px", borderRadius: 8, background: "#EFF6FF", color: "#1E40AF" }}>
                  {deptRunRes.detail}
                </div>
              )}
            </div>
          )}

          {/* Tab 2: Staff Sync */}
          {tab === "staff" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: status?.org_staff.configured ? "#F0FDF4" : "#FFFBEB",
                  border: `1px solid ${status?.org_staff.configured ? "#BBF7D0" : "#FDE68A"}`,
                  fontSize: 12,
                  color: "#334155",
                  lineHeight: 1.6
                }}
              >
                {status?.org_staff.configured ? (
                  <>
                    契约就绪：<strong className="iam-mono">{status.org_staff.ds_code}.{status.org_staff.source_table}</strong>
                    {" · "}本地账号 {status.org_staff.local_count} 人 · HIS 账号 {status.org_staff.his_count} 人
                    {" · "}待激活 <strong>{status.org_staff.pending_count}</strong> 人
                  </>
                ) : (
                  <>尚未绑定 <code>org_staff</code> 契约，请先前往「数据接入枢纽 → HIS契约与ESB」绑定人员表（如中联 <code>bce1 + baa1</code>）。</>
                )}
              </div>

              <div
                style={{
                  padding: "10px 12px",
                  borderRadius: 8,
                  background: "#EFF6FF",
                  border: "1px solid #BFDBFE",
                  color: "#1E40AF",
                  fontSize: 12,
                  lineHeight: 1.6
                }}
              >
                <ShieldCheck size={14} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                <strong>最小权限策略：</strong>新增同步的 HIS 员工默认置为 <strong>「待激活」</strong> 状态；再次同步仅更新姓名、所属主/兼职科室与在职状态，<strong>绝不覆盖</strong>已分配的角色、岗位、密码及本地内置三员账号。
              </div>

              <div className="iam-field">
                <label className="iam-field-label">模式 A 初始密码（可选，留空则生成随机强密码）</label>
                <input
                  type="text"
                  className="iam-input"
                  value={initialPwd}
                  onChange={(e) => setInitialPwd(e.target.value)}
                  placeholder="留空安全随机生成；激活时也可统一设置初始密码"
                />
              </div>

              <label style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={disableMissingStaff}
                  onChange={(e) => setDisableMissingStaff(e.target.checked)}
                />
                <span>自动禁用 HIS 源端已离职/缺失的同步账号（不影响本地与内置账号）</span>
              </label>

              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="va-btn va-btn-sm" disabled={busy} onClick={() => void handlePreviewStaff()}>
                  <Eye size={13} /> 试拉预览
                </button>
                <button type="button" className="va-btn va-btn-accent va-btn-sm" disabled={busy} onClick={() => void handleSyncStaff()}>
                  <RefreshCw size={13} /> {busy ? "同步中..." : "开始同步人员"}
                </button>
              </div>

              {staffPreview?.ok && (
                <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, overflow: "hidden" }}>
                  <div style={{ padding: "8px 12px", background: "#F8FAFC", fontSize: 12, fontWeight: 600 }}>
                    原始 {staffPreview.raw_row_count ?? staffPreview.total} 行 → 去重 {staffPreview.total} 人（一人多科 {staffPreview.multi_dept_count ?? 0} 人）
                  </div>
                  <div style={{ maxHeight: 240, overflowY: "auto" }}>
                    <table className="iam-table" style={{ fontSize: 12 }}>
                      <thead>
                        <tr>
                          <th>工号 / ID</th>
                          <th>姓名</th>
                          <th>所属科室（含兼职）</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffPreview.sample_items.map((u) => (
                          <tr key={u.staff_id}>
                            <td className="iam-mono">
                              {u.staff_code}
                              <span style={{ color: "#94A3B8" }}> (#{u.staff_id})</span>
                            </td>
                            <td><strong>{u.staff_name}</strong></td>
                            <td>
                              <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                                {(u.dept_names || []).map((dn, idx) => (
                                  <span key={`${dn}-${idx}`} className={`va-pill ${idx === 0 ? "va-pill-blue" : "va-pill-slate"}`} style={{ fontSize: 10.5 }}>
                                    {dn}
                                  </span>
                                ))}
                                {(!u.dept_names || u.dept_names.length === 0) && <span style={{ color: "#94A3B8" }}>未匹配</span>}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {staffRunRes?.ok && (
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 8, background: "#EFF6FF", color: "#1E40AF", fontSize: 12 }}>
                  <span>{staffRunRes.detail}</span>
                  {onJumpPendingUsers && staffRunRes.created > 0 && (
                    <button
                      type="button"
                      className="va-btn va-btn-sm"
                      onClick={() => {
                        onClose();
                        onJumpPendingUsers();
                      }}
                    >
                      去批量激活 →
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Tab 3: Mode B SSO Config */}
          {tab === "sso" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="iam-field">
                  <label className="iam-field-label">票据有效期（秒，30~600）</label>
                  <input
                    type="number"
                    min={30}
                    max={600}
                    className="iam-input"
                    value={ssoForm.sso_ticket_ttl_sec}
                    onChange={(e) => setSsoForm({ ...ssoForm, sso_ticket_ttl_sec: Number(e.target.value) })}
                  />
                </div>
                <div className="iam-field">
                  <label className="iam-field-label">默认角色编码</label>
                  <input
                    className="iam-input"
                    value={ssoForm.default_role_code}
                    onChange={(e) => setSsoForm({ ...ssoForm, default_role_code: e.target.value })}
                  />
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8, fontSize: 12.5 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={ssoForm.sso_enabled}
                    onChange={(e) => setSsoForm({ ...ssoForm, sso_enabled: e.target.checked })}
                  />
                  <span>启用模式 B：HIS HMAC-SHA256 签名免密单点登录</span>
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={ssoForm.sso_auto_activate_pending}
                    onChange={(e) => setSsoForm({ ...ssoForm, sso_auto_activate_pending: e.target.checked })}
                  />
                  <span>通过 HIS 签名校验的「待激活」账号自动激活（免管理员手工逐个启用）</span>
                </label>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 7, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={ssoForm.sso_jit_create}
                    onChange={(e) => setSsoForm({ ...ssoForm, sso_jit_create: e.target.checked })}
                  />
                  <span>允许 JIT 即时建号（新入职医生尚未同步也能通过签名票据建档）</span>
                </label>
              </div>

              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="va-btn va-btn-accent va-btn-sm" disabled={busy} onClick={() => void handleSaveSso()}>
                  保存 SSO 配置
                </button>
                <button type="button" className="va-btn va-btn-sm" disabled={busy} onClick={() => void handleRotateSecret()}>
                  <KeyRound size={13} /> {ssoForm.sso_secret_configured ? "轮换签名密钥" : "生成签名密钥"}
                </button>
              </div>

              <div style={{ padding: "10px 12px", borderRadius: 8, background: "#F8FAFC", border: "1px solid #E2E8F0", fontSize: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                <div>
                  当前密钥状态：
                  {ssoForm.sso_secret_configured ? (
                    <strong className="iam-mono" style={{ color: "#166534", marginLeft: 4 }}>{ssoForm.sso_secret_masked}</strong>
                  ) : (
                    <span style={{ color: "#B45309", marginLeft: 4 }}>尚未生成（请点击上方「生成签名密钥」）</span>
                  )}
                </div>

                {newPlainSecret && (
                  <div style={{ padding: 8, borderRadius: 6, background: "#FFFBEB", border: "1px solid #FDE68A", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <code style={{ wordBreak: "break-all", fontSize: 11.5 }}>{newPlainSecret}</code>
                    <button type="button" className="va-btn va-btn-sm" onClick={() => copyText(newPlainSecret, "签名密钥")}>
                      <Copy size={12} /> 复制
                    </button>
                  </div>
                )}

                <div style={{ color: "#475569", lineHeight: 1.55 }}>
                  <strong>签名算法：</strong>
                  <code style={{ fontSize: 11 }}>HMAC-SHA256(secret, &quot;{"{tenant_org_id}|{staff_id}|{staff_code}|{dept_id}|{timestamp}|{nonce}"}&quot;)</code>
                </div>
                <div style={{ color: "#475569", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <code style={{ fontSize: 11, wordBreak: "break-all" }}>{ssoDemoUrl}</code>
                  <button type="button" className="va-btn va-btn-sm" style={{ flexShrink: 0 }} onClick={() => copyText(ssoDemoUrl, "跳转地址模板")}>
                    <Copy size={12} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="iam-drawer-foot">
          <button type="button" className="va-btn" onClick={onClose}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
};
