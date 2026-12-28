import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X
} from "lucide-react";
import { apiFetch } from "../../lib/api";
import { copyToClipboard } from "../../lib/clipboard";
import {
  ApiClientSystemItem,
  ApiClientSystemsResp,
  ApiEndpointItem,
  methodBadgeStyle
} from "./apiCenterTypes";

const SYSTEM_TYPE_OPTIONS: Array<{ code: ApiClientSystemItem["system_type"]; label: string }> = [
  { code: "his", label: "医院 HIS" },
  { code: "esb", label: "集成平台 / ESB" },
  { code: "emr", label: "电子病历 EMR" },
  { code: "insur", label: "医保前置 / 结算" },
  { code: "third_party", label: "第三方业务系统" }
];

export const ApiSystemsTab: React.FC<{
  onChanged?: () => void;
  onJumpToCatalog?: () => void;
}> = ({ onChanged, onJumpToCatalog }) => {
  const [data, setData] = useState<ApiClientSystemsResp | null>(null);
  const [externalEps, setExternalEps] = useState<ApiEndpointItem[]>([]);
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);

  // Revealed plaintext keys cached in memory only while viewing
  const [revealedKeys, setRevealedKeys] = useState<Record<string, string>>({});

  // Create / Edit modal
  const [modalMode, setModalMode] = useState<"create" | "edit" | null>(null);
  const [editingSys, setEditingSys] = useState<ApiClientSystemItem | null>(null);
  const [formAppId, setFormAppId] = useState("");
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<ApiClientSystemItem["system_type"]>("his");
  const [formContact, setFormContact] = useState("");
  const [formRemark, setFormRemark] = useState("");
  const [formBoundOrg, setFormBoundOrg] = useState("");
  const [formEnabled, setFormEnabled] = useState(true);
  const [formCustomKey, setFormCustomKey] = useState("");
  const [formAuthEps, setFormAuthEps] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // One-time secret banner after create/rotate
  const [issuedCred, setIssuedCred] = useState<{ title: string; appId: string; appKey: string } | null>(null);

  // Authorization drawer
  const [authSys, setAuthSys] = useState<ApiClientSystemItem | null>(null);
  const [authSelected, setAuthSelected] = useState<string[]>([]);
  const [authKeyword, setAuthKeyword] = useState("");
  const [authSaving, setAuthSaving] = useState(false);

  const notify = (text: string, err?: boolean) => {
    setToast({ text, err });
    window.setTimeout(() => setToast((cur) => (cur?.text === text ? null : cur)), 3600);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (keyword.trim()) qs.set("keyword", keyword.trim());
      const [sysResp, epResp] = await Promise.all([
        apiFetch<ApiClientSystemsResp>(`/api/v1/api-center/systems?${qs.toString()}`),
        apiFetch<{ items: ApiEndpointItem[] }>(
          "/api/v1/api-center/endpoints?exposure_level=external&page=1&page_size=200"
        )
      ]);
      setData(sysResp);
      setExternalEps(Array.isArray(epResp.items) ? epResp.items : []);
    } catch (e) {
      notify(e instanceof Error ? e.message : "加载对接系统失败", true);
    } finally {
      setLoading(false);
    }
  }, [keyword]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const copyText = async (txt: string, label: string): Promise<boolean> => {
    const ok = await copyToClipboard(txt);
    if (ok) {
      notify(`已复制${label}`);
    } else {
      notify("复制失败，请手动选中复制", true);
    }
    return ok;
  };

  const openCreateModal = () => {
    setModalMode("create");
    setEditingSys(null);
    setFormAppId("");
    setFormName("");
    setFormType("his");
    setFormContact("");
    setFormRemark("");
    setFormBoundOrg("");
    setFormEnabled(true);
    setFormCustomKey("");
    setFormAuthEps([]);
  };

  const openEditModal = (sys: ApiClientSystemItem) => {
    setModalMode("edit");
    setEditingSys(sys);
    setFormAppId(sys.app_id);
    setFormName(sys.system_name);
    setFormType(sys.system_type);
    setFormContact(sys.contact);
    setFormRemark(sys.remark);
    setFormBoundOrg(sys.bound_org_code || "");
    setFormEnabled(sys.is_enabled);
    setFormCustomKey("");
    setFormAuthEps([]);
  };

  const submitModal = async () => {
    if (!formName.trim()) {
      notify("请填写对接系统名称", true);
      return;
    }
    setSaving(true);
    try {
      if (modalMode === "create") {
        if (!formAppId.trim()) {
          notify("请填写系统标识 AppId", true);
          return;
        }
        const created = await apiFetch<ApiClientSystemItem & { app_key: string }>(
          "/api/v1/api-center/systems",
          {
            method: "POST",
            body: JSON.stringify({
              app_id: formAppId.trim(),
              system_name: formName.trim(),
              system_type: formType,
              contact: formContact.trim(),
              remark: formRemark.trim(),
              bound_org_code: formBoundOrg.trim(),
              is_enabled: formEnabled,
              app_key: formCustomKey.trim() || null,
              authorized_endpoint_keys: formAuthEps
            })
          }
        );
        setModalMode(null);
        setIssuedCred({
          title: `已创建对接系统「${created.system_name}」`,
          appId: created.app_id,
          appKey: created.app_key
        });
        notify(`已创建对接系统 ${created.app_id}`);
      } else if (modalMode === "edit" && editingSys) {
        await apiFetch(`/api/v1/api-center/systems/${encodeURIComponent(editingSys.app_id)}`, {
          method: "PUT",
          body: JSON.stringify({
            system_name: formName.trim(),
            system_type: formType,
            contact: formContact.trim(),
            remark: formRemark.trim(),
            bound_org_code: formBoundOrg.trim(),
            is_enabled: formEnabled
          })
        });
        setModalMode(null);
        notify(`已更新对接系统「${formName.trim()}」`);
      }
      void loadAll();
      onChanged?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存失败", true);
    } finally {
      setSaving(false);
    }
  };

  const toggleEnabled = async (sys: ApiClientSystemItem) => {
    try {
      await apiFetch(`/api/v1/api-center/systems/${encodeURIComponent(sys.app_id)}`, {
        method: "PUT",
        body: JSON.stringify({ is_enabled: !sys.is_enabled })
      });
      notify(`${!sys.is_enabled ? "已启用" : "已停用"}对接系统：${sys.system_name}（${sys.app_id}）`);
      void loadAll();
      onChanged?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : "切换状态失败", true);
    }
  };

  const toggleRevealKey = async (sys: ApiClientSystemItem) => {
    if (revealedKeys[sys.app_id]) {
      setRevealedKeys((prev) => {
        const next = { ...prev };
        delete next[sys.app_id];
        return next;
      });
      return;
    }
    try {
      const res = await apiFetch<{ app_id: string; app_key: string }>(
        `/api/v1/api-center/systems/${encodeURIComponent(sys.app_id)}/reveal-key`,
        { method: "POST" }
      );
      setRevealedKeys((prev) => ({ ...prev, [sys.app_id]: res.app_key }));
    } catch (e) {
      notify(e instanceof Error ? e.message : "查看密钥失败", true);
    }
  };

  const handleCopyKey = async (sys: ApiClientSystemItem) => {
    let key = revealedKeys[sys.app_id];
    let justRevealed = false;
    if (!key) {
      try {
        const res = await apiFetch<{ app_id: string; app_key: string }>(
          `/api/v1/api-center/systems/${encodeURIComponent(sys.app_id)}/reveal-key`,
          { method: "POST" }
        );
        key = res.app_key;
        justRevealed = true;
        setRevealedKeys((prev) => ({ ...prev, [sys.app_id]: key }));
      } catch (e) {
        notify(e instanceof Error ? e.message : "获取密钥失败", true);
        return;
      }
    }
    const ok = await copyToClipboard(key);
    if (ok) {
      notify(`已复制${sys.app_id} 的 AppKey`);
    } else if (justRevealed) {
      notify("已展示明文密钥，请再次点击复制或直接选中复制", true);
    } else {
      notify("复制失败，请手动选中复制", true);
    }
  };

  const handleRotateKey = async (sys: ApiClientSystemItem) => {
    if (!window.confirm(`确定重置「${sys.system_name} (${sys.app_id})」的 AppKey 吗？旧密钥将立即失效！`)) {
      return;
    }
    try {
      const res = await apiFetch<{ app_id: string; app_key: string }>(
        `/api/v1/api-center/systems/${encodeURIComponent(sys.app_id)}/rotate-key`,
        { method: "POST", body: JSON.stringify({}) }
      );
      setRevealedKeys((prev) => ({ ...prev, [sys.app_id]: res.app_key }));
      setIssuedCred({
        title: `已重置「${sys.system_name}」密钥（旧密钥已失效）`,
        appId: res.app_id,
        appKey: res.app_key
      });
      notify(`已重置 ${sys.app_id} 的 AppKey`);
      void loadAll();
    } catch (e) {
      notify(e instanceof Error ? e.message : "重置密钥失败", true);
    }
  };

  const handleDelete = async (sys: ApiClientSystemItem) => {
    if (
      !window.confirm(
        `确定删除对接系统「${sys.system_name} (${sys.app_id})」吗？系统将同时从所有对外接口的授权列表中移除，后续请求将被禁止访问！`
      )
    ) {
      return;
    }
    try {
      await apiFetch(`/api/v1/api-center/systems/${encodeURIComponent(sys.app_id)}`, {
        method: "DELETE"
      });
      notify(`已删除对接系统 ${sys.app_id}`);
      if (authSys?.app_id === sys.app_id) setAuthSys(null);
      void loadAll();
      onChanged?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : "删除失败", true);
    }
  };

  const openAuthDrawer = (sys: ApiClientSystemItem) => {
    setAuthSys(sys);
    setAuthSelected(sys.authorized_endpoints.map((e) => e.endpoint_key));
    setAuthKeyword("");
  };

  const filteredExternalEps = useMemo(() => {
    const kw = authKeyword.trim().toLowerCase();
    if (!kw) return externalEps;
    return externalEps.filter((ep) =>
      `${ep.endpoint_key} ${ep.display_name} ${ep.category_label}`.toLowerCase().includes(kw)
    );
  }, [externalEps, authKeyword]);

  const saveAuths = async () => {
    if (!authSys) return;
    setAuthSaving(true);
    try {
      await apiFetch(`/api/v1/api-center/systems/${encodeURIComponent(authSys.app_id)}/authorizations`, {
        method: "PUT",
        body: JSON.stringify({ endpoint_keys: authSelected })
      });
      notify(`已更新「${authSys.system_name}」的接口授权（共 ${authSelected.length} 个对外接口）`);
      setAuthSys(null);
      void loadAll();
      onChanged?.();
    } catch (e) {
      notify(e instanceof Error ? e.message : "保存授权失败", true);
    } finally {
      setAuthSaving(false);
    }
  };

  const items = data?.items || [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* KPI strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 }}>
        <div className="va-card va-card-pad" style={{ padding: "12px 16px" }}>
          <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>已登记对接系统</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>
            {data?.total_all ?? 0}
          </div>
          <div style={{ fontSize: 11, color: "#0F766E" }}>启用中 {data?.enabled_count ?? 0} 个</div>
        </div>
        <div className="va-card va-card-pad" style={{ padding: "12px 16px" }}>
          <div style={{ fontSize: 11.5, color: "#64748B", fontWeight: 600 }}>L1 对外开放接口</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, color: "#0F172A", marginTop: 2 }}>
            {data?.external_endpoint_count ?? externalEps.length}
          </div>
          <div style={{ fontSize: 11, color: "#64748B" }}>支持多系统白名单授权</div>
        </div>
        <div
          className="va-card va-card-pad"
          style={{
            padding: "12px 16px",
            borderColor: (data?.unauthorized_external_count ?? 0) > 0 ? "#FDE68A" : undefined,
            background: (data?.unauthorized_external_count ?? 0) > 0 ? "#FFFBEB" : undefined,
            cursor: onJumpToCatalog ? "pointer" : undefined
          }}
          onClick={() => onJumpToCatalog?.()}
        >
          <div style={{ fontSize: 11.5, color: "#92400E", fontWeight: 600 }}>未授权对外接口</div>
          <div className="tabular" style={{ fontSize: 22, fontWeight: 800, color: (data?.unauthorized_external_count ?? 0) > 0 ? "#B45309" : "#047857", marginTop: 2 }}>
            {data?.unauthorized_external_count ?? 0}
          </div>
          <div style={{ fontSize: 11, color: "#92400E" }}>未授权的外部请求一律 403 禁止访问</div>
        </div>
      </div>

      {/* Security policy note */}
      <div style={{ padding: "10px 14px", borderRadius: 10, background: "#F0FDFA", border: "1px solid #99F6E4", color: "#115E59", fontSize: 12, lineHeight: 1.6, display: "flex", gap: 8, alignItems: "flex-start" }}>
        <ShieldCheck size={16} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>默认拒绝访问策略：</strong>每个对接系统拥有独立的 <code>X-App-Id</code> 和 <code>X-App-Key</code>（AES/Fernet 加密落库）。外部调用须携带有效凭证，且必须在目标接口的「授权系统」白名单内，否则网关直接返回 <code>401</code> / <code>403</code> 并记入调用日志。也支持单头 <code>X-API-Key: &lt;AppId&gt;:&lt;AppKey&gt;</code> 与 <code>Authorization: ApiKey &lt;AppId&gt;:&lt;AppKey&gt;</code>。
        </div>
      </div>

      {/* Newly issued credential banner */}
      {issuedCred && (
        <div className="va-card va-card-pad" style={{ background: "#ECFDF5", borderColor: "#6EE7B7", display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ fontWeight: 800, fontSize: 13.5, color: "#065F46" }}>{issuedCred.title}</div>
            <button type="button" className="va-icon-btn" onClick={() => setIssuedCred(null)}><X size={15} /></button>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12.5, fontFamily: "ui-monospace, monospace" }}>
            <div style={{ background: "#FFFFFF", border: "1px solid #A7F3D0", padding: "6px 10px", borderRadius: 6, display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: "#64748B" }}>X-App-Id:</span>
              <strong style={{ color: "#0F172A", userSelect: "all" }}>{issuedCred.appId}</strong>
              <button type="button" className="va-btn va-btn-sm" style={{ padding: "2px 6px" }} onClick={() => void copyText(issuedCred.appId, "AppId")}>
                <Copy size={11} />
              </button>
            </div>
            <div style={{ background: "#FFFFFF", border: "1px solid #A7F3D0", padding: "6px 10px", borderRadius: 6, display: "inline-flex", alignItems: "center", gap: 8 }}>
              <span style={{ color: "#64748B" }}>X-App-Key:</span>
              <strong style={{ color: "#0F172A", userSelect: "all" }}>{issuedCred.appKey}</strong>
              <button type="button" className="va-btn va-btn-sm" style={{ padding: "2px 6px" }} onClick={() => void copyText(issuedCred.appKey, "AppKey")}>
                <Copy size={11} />
              </button>
            </div>
            <button
              type="button"
              className="va-btn va-btn-sm"
              onClick={() =>
                void copyText(
                  `X-App-Id: ${issuedCred.appId}\nX-App-Key: ${issuedCred.appKey}`,
                  "请求头"
                )
              }
            >
              <Copy size={12} /> 复制双头
            </button>
            <button
              type="button"
              className="va-btn va-btn-sm"
              onClick={() =>
                void copyText(
                  `${issuedCred.appId}:${issuedCred.appKey}`,
                  "X-API-Key 组合值"
                )
              }
            >
              <Copy size={12} /> 复制 X-API-Key 值
            </button>
          </div>
        </div>
      )}

      {/* Main Table Card */}
      <div className="va-card" style={{ overflow: "hidden" }}>
        <div style={{ padding: "12px 14px", borderBottom: "1px solid #EEF2F6", display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flex: 1, minWidth: 220 }}>
            <div style={{ position: "relative", flex: 1, maxWidth: 320 }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }} />
              <input
                className="input"
                style={{ width: "100%", height: 32, paddingLeft: 28, fontSize: 12.5 }}
                placeholder="搜索系统名称 / AppId / 联系人..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
              />
            </div>
            <button type="button" className="va-btn va-btn-sm" onClick={() => void loadAll()} disabled={loading}>
              <RefreshCw size={12} /> 刷新
            </button>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
            <Plus size={13} /> 新建对接系统
          </button>
        </div>

        {toast && (
          <div style={{ padding: "8px 14px", fontSize: 12.5, background: toast.err ? "#FEF2F2" : "#ECFDF5", color: toast.err ? "#B91C1C" : "#047857", borderBottom: "1px solid #EEF2F6" }}>
            {toast.text}
          </div>
        )}

        <div style={{ overflowX: "auto" }}>
          <table className="va-table">
            <thead>
              <tr>
                <th>对接系统</th>
                <th>X-App-Id</th>
                <th>X-App-Key</th>
                <th>已授权对外接口</th>
                <th style={{ textAlign: "center", width: 68 }}>启用</th>
                <th style={{ textAlign: "right", width: 220 }}>操作</th>
              </tr>
            </thead>
            <tbody>
              {items.map((sys) => {
                const plain = revealedKeys[sys.app_id];
                return (
                  <tr key={sys.app_id} style={{ opacity: sys.is_enabled ? 1 : 0.62 }}>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: 13, color: "#0F172A" }}>{sys.system_name}</div>
                      <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                        <span className="va-pill va-pill-slate" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                          {sys.system_type_label}
                        </span>
                        {sys.contact && <span style={{ fontSize: 11, color: "#64748B" }}>{sys.contact}</span>}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <code style={{ fontSize: 12, fontWeight: 600, color: "#0F766E", background: "#F0FDFA", padding: "2px 6px", borderRadius: 4, userSelect: "all" }}>
                          {sys.app_id}
                        </code>
                        <button type="button" className="va-icon-btn" title="复制 AppId" onClick={() => void copyText(sys.app_id, "AppId")}>
                          <Copy size={12} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                        <code style={{ fontSize: 11.5, color: "#334155", background: "#F8FAFC", padding: "2px 6px", borderRadius: 4, maxWidth: 210, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", userSelect: "all" }}>
                          {plain || sys.key_masked}
                        </code>
                        <button
                          type="button"
                          className="va-icon-btn"
                          title={plain ? "隐藏密钥" : "显示明文密钥（记录审计）"}
                          onClick={() => void toggleRevealKey(sys)}
                        >
                          {plain ? <EyeOff size={12} /> : <Eye size={12} />}
                        </button>
                        <button type="button" className="va-icon-btn" title="复制 AppKey" onClick={() => void handleCopyKey(sys)}>
                          <Copy size={12} />
                        </button>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="va-btn va-btn-sm"
                        style={{
                          fontSize: 11.5,
                          padding: "3px 8px",
                          borderColor: sys.authorized_count > 0 ? "#99F6E4" : "#FDE68A",
                          color: sys.authorized_count > 0 ? "#0F766E" : "#B45309",
                          background: sys.authorized_count > 0 ? "#F0FDFA" : "#FFFBEB"
                        }}
                        onClick={() => openAuthDrawer(sys)}
                      >
                        <ShieldCheck size={12} /> 已授权 {sys.authorized_count} 个 · 配置
                      </button>
                      {sys.authorized_endpoints.length > 0 && (
                        <div style={{ fontSize: 10.5, color: "#64748B", marginTop: 3, maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {sys.authorized_endpoints.slice(0, 2).map((e) => e.display_name).join("、")}
                          {sys.authorized_endpoints.length > 2 ? ` 等 ${sys.authorized_endpoints.length} 项` : ""}
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: "center" }}>
                      <button
                        type="button"
                        className={`va-toggle ${sys.is_enabled ? "on" : ""}`}
                        style={{ "--t-color": "#0F766E", transform: "scale(0.84)" } as React.CSSProperties}
                        onClick={() => void toggleEnabled(sys)}
                        title={sys.is_enabled ? "点击停用（立即拒绝访问）" : "点击启用"}
                      />
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <div style={{ display: "inline-flex", gap: 5 }}>
                        <button type="button" className="btn btn-sm" style={{ padding: "2px 7px", fontSize: 11.5 }} onClick={() => openEditModal(sys)}>
                          编辑
                        </button>
                        <button type="button" className="btn btn-sm" style={{ padding: "2px 7px", fontSize: 11.5 }} onClick={() => void handleRotateKey(sys)}>
                          <KeyRound size={11} /> 重置密钥
                        </button>
                        <button type="button" className="btn btn-sm" style={{ padding: "2px 7px", fontSize: 11.5, color: "#DC2626", borderColor: "#FECACA" }} onClick={() => void handleDelete(sys)}>
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {!loading && items.length === 0 && (
                <tr>
                  <td colSpan={6} style={{ padding: 36, textAlign: "center", color: "#64748B", fontSize: 13 }}>
                    尚未创建任何对接系统。点击右上角「新建对接系统」为其生成专属 <code>AppId</code> 和 <code>AppKey</code>。
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Modal */}
      {modalMode && (
        <div className="modal-backdrop" onClick={() => setModalMode(null)}>
          <div
            className="va-card"
            style={{ width: 580, maxWidth: "95vw", maxHeight: "90vh", overflow: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div style={{ fontSize: 15.5, fontWeight: 800, color: "#0F172A" }}>
                {modalMode === "create" ? "新建对接系统" : `编辑对接系统：${editingSys?.app_id}`}
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setModalMode(null)}><X size={16} /></button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>系统标识（X-App-Id）*</span>
                <input
                  className="input"
                  placeholder="例如 his_esb / cis_doctor"
                  value={formAppId}
                  disabled={modalMode === "edit"}
                  onChange={(e) => setFormAppId(e.target.value)}
                />
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>系统名称 *</span>
                <input
                  className="input"
                  placeholder="例如 院内 ESB 接口平台"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                />
              </label>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>系统类型</span>
                <select className="input" value={formType} onChange={(e) => setFormType(e.target.value as ApiClientSystemItem["system_type"])}>
                  {SYSTEM_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>对接联系人</span>
                <input className="input" placeholder="姓名/科室/电话" value={formContact} onChange={(e) => setFormContact(e.target.value)} />
              </label>
            </div>

            {modalMode === "create" && (
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
                <span>自定义 AppKey（留空自动生成 32 位强随机密钥）</span>
                <input className="input" placeholder="至少 8 位，留空自动生成" value={formCustomKey} onChange={(e) => setFormCustomKey(e.target.value)} />
              </label>
            )}

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>绑定医共体机构编码（可选，防分院伪造 OrgCode）</span>
              <input className="input" placeholder="如 HOSP_A，留空则按报文 OrgCode/FixmedinsCode 自动路由" value={formBoundOrg} onChange={(e) => setFormBoundOrg(e.target.value)} />
            </label>

            <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12 }}>
              <span>备注说明</span>
              <input className="input" placeholder="例如 用于门诊/住院事前开单拦截调用" value={formRemark} onChange={(e) => setFormRemark(e.target.value)} />
            </label>

            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5 }}>
              <input type="checkbox" checked={formEnabled} onChange={(e) => setFormEnabled(e.target.checked)} />
              <span>启用该对接系统凭证</span>
            </label>

            {modalMode === "create" && externalEps.length > 0 && (
              <div style={{ border: "1px solid #E2E8F0", borderRadius: 8, padding: 10, background: "#F8FAFC" }}>
                <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  初始授权可访问的 L1 对外接口（已选 {formAuthEps.length} 个，可稍后调整）
                </div>
                <div style={{ maxHeight: 170, overflowY: "auto", display: "flex", flexDirection: "column", gap: 4 }}>
                  {externalEps.map((ep) => {
                    const checked = formAuthEps.includes(ep.endpoint_key);
                    return (
                      <label key={ep.endpoint_key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setFormAuthEps((prev) =>
                              prev.includes(ep.endpoint_key)
                                ? prev.filter((k) => k !== ep.endpoint_key)
                                : [...prev, ep.endpoint_key]
                            )
                          }
                        />
                        <span style={{ fontWeight: 600 }}>{ep.display_name}</span>
                        <code style={{ color: "#64748B" }}>{ep.path_template}</code>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
              <button type="button" className="btn btn-sm" onClick={() => setModalMode(null)}>取消</button>
              <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={() => void submitModal()}>
                {saving ? "保存中..." : modalMode === "create" ? "创建并生成密钥" : "保存修改"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Authorization Drawer */}
      {authSys && (
        <div className="modal-backdrop" style={{ justifyContent: "flex-end", padding: 0 }} onClick={() => setAuthSys(null)}>
          <div
            style={{ width: 600, maxWidth: "96vw", height: "100%", background: "#FFFFFF", boxShadow: "-8px 0 32px rgba(15,23,42,.12)", display: "flex", flexDirection: "column" }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "14px 18px", borderBottom: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
                  接口访问授权：{authSys.system_name}
                </div>
                <div style={{ fontSize: 11.5, color: "#0F766E", fontFamily: "ui-monospace, monospace", marginTop: 2 }}>
                  X-App-Id: {authSys.app_id} · 已勾选 {authSelected.length} / {externalEps.length} 个对外接口
                </div>
              </div>
              <button type="button" className="va-icon-btn" onClick={() => setAuthSys(null)}><X size={16} /></button>
            </div>

            <div style={{ padding: "10px 18px", borderBottom: "1px solid #EEF2F6", background: "#F8FAFC", display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
              <input
                className="input"
                style={{ height: 30, fontSize: 12, flex: 1, minWidth: 180 }}
                placeholder="筛选接口名称或路径..."
                value={authKeyword}
                onChange={(e) => setAuthKeyword(e.target.value)}
              />
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="va-btn va-btn-sm"
                  onClick={() => setAuthSelected(externalEps.map((e) => e.endpoint_key))}
                >
                  全选
                </button>
                <button type="button" className="va-btn va-btn-sm" onClick={() => setAuthSelected([])}>
                  清空
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "12px 18px", display: "flex", flexDirection: "column", gap: 8 }}>
              {filteredExternalEps.map((ep) => {
                const checked = authSelected.includes(ep.endpoint_key);
                const ms = methodBadgeStyle(ep.method);
                return (
                  <label
                    key={ep.endpoint_key}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 10,
                      padding: "10px 12px",
                      borderRadius: 8,
                      border: `1px solid ${checked ? "#5EEAD4" : "#E2E8F0"}`,
                      background: checked ? "#F0FDFA" : "#FFFFFF",
                      cursor: "pointer"
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      style={{ marginTop: 3 }}
                      onChange={() =>
                        setAuthSelected((prev) =>
                          prev.includes(ep.endpoint_key)
                            ? prev.filter((k) => k !== ep.endpoint_key)
                            : [...prev, ep.endpoint_key]
                        )
                      }
                    />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10, fontWeight: 800, padding: "1px 5px", borderRadius: 4, background: ms.bg, color: ms.color }}>
                          {ep.method}
                        </span>
                        <span style={{ fontWeight: 700, fontSize: 12.5, color: "#0F172A" }}>{ep.display_name}</span>
                      </div>
                      <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 11, color: "#64748B", marginTop: 2 }}>
                        {ep.path_template} · {ep.category_label}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div style={{ padding: "12px 18px", borderTop: "1px solid #E6EAF2", display: "flex", justifyContent: "space-between", alignItems: "center", background: "#F8FAFC" }}>
              <span style={{ fontSize: 11.5, color: "#64748B" }}>未勾选的接口对该系统返回 403 禁止访问</span>
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setAuthSys(null)}>取消</button>
                <button type="button" className="btn btn-primary btn-sm" disabled={authSaving} onClick={() => void saveAuths()}>
                  {authSaving ? "保存中..." : "保存授权（立即生效）"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
