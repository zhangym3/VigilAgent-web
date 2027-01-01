import React, { useEffect, useState } from "react";
import { AlertCircle, Check, Copy, Eye, EyeOff, KeyRound, Lock, ShieldCheck, User } from "lucide-react";
import { ApiError } from "../../lib/api";
import { WEB_APP_VERSION, formatVersion } from "../../lib/version";
import { useAuth } from "../../shell/AuthContext";

export const ChangePasswordModal: React.FC<{
  open: boolean;
  force?: boolean;
  onClose?: () => void;
}> = ({ open, force = false, onClose }) => {
  const { changeMyPassword } = useAuth();
  const [oldPwd, setOldPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (newPwd.length < 8) {
      setError("新密码长度至少 8 位");
      return;
    }
    if (newPwd !== confirmPwd) {
      setError("两次输入的新密码不一致");
      return;
    }
    setBusy(true);
    try {
      await changeMyPassword(oldPwd, newPwd);
      setOldPwd("");
      setNewPwd("");
      setConfirmPwd("");
      onClose?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "修改密码失败");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      onClick={() => {
        if (!force) onClose?.();
      }}
    >
      <div className="modal-box" style={{ maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 14 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 10,
              background: "#EEF2FF",
              color: "#4338CA",
              display: "flex",
              alignItems: "center",
              justifyContent: "center"
            }}
          >
            <KeyRound size={18} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: "#0F172A" }}>
              {force ? "首次登录请修改初始密码" : "修改登录密码"}
            </div>
            <div style={{ fontSize: 12, color: "#64748B" }}>
              至少 8 位，且包含大小写字母、数字、特殊符号中的 3 类
            </div>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#334155", display: "block", marginBottom: 4 }}>
              当前密码
            </label>
            <input
              type="password"
              className="inp"
              style={{ width: "100%" }}
              value={oldPwd}
              onChange={(e) => setOldPwd(e.target.value)}
              required
              autoComplete="current-password"
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#334155", display: "block", marginBottom: 4 }}>
              新密码
            </label>
            <input
              type="password"
              className="inp"
              style={{ width: "100%" }}
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>
          <div>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#334155", display: "block", marginBottom: 4 }}>
              确认新密码
            </label>
            <input
              type="password"
              className="inp"
              style={{ width: "100%" }}
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              required
              autoComplete="new-password"
            />
          </div>

          {error && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "8px 10px",
                borderRadius: 8,
                background: "#FEF2F2",
                color: "#B91C1C",
                fontSize: 12.5
              }}
            >
              <AlertCircle size={14} />
              <span>{error}</span>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
            {!force && (
              <button type="button" className="btn" onClick={onClose}>
                取消
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "正在提交..." : "确认修改"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [showPwd, setShowPwd] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [serverVersion, setServerVersion] = useState("");
  const [bootstrapHint, setBootstrapHint] = useState<{
    username: string;
    initial_password: string;
    must_change_pwd?: boolean;
  } | null>(null);
  const [copiedPwd, setCopiedPwd] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/health", { method: "GET" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { version?: string } | null) => {
        if (active && data?.version) {
          setServerVersion(String(data.version).trim());
        }
      })
      .catch(() => {
        // Silently fall back to build-time WEB_APP_VERSION
      });
    fetch("/api/v1/auth/bootstrap-hint", { method: "GET" })
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            show_initial_credentials?: boolean;
            username?: string;
            initial_password?: string;
            must_change_pwd?: boolean;
          } | null
        ) => {
          if (active && data?.show_initial_credentials && data.username && data.initial_password) {
            setBootstrapHint({
              username: data.username,
              initial_password: data.initial_password,
              must_change_pwd: Boolean(data.must_change_pwd)
            });
          } else if (active) {
            setBootstrapHint(null);
          }
        }
      )
      .catch(() => {
        // Silently ignore if backend hint endpoint is unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const handleCopyInitialPwd = async () => {
    if (!bootstrapHint?.initial_password) return;
    try {
      await navigator.clipboard.writeText(bootstrapHint.initial_password);
      setCopiedPwd(true);
      window.setTimeout(() => setCopiedPwd(false), 2000);
    } catch {
      // Fallback: fill directly if clipboard permission denied on HTTP
      setUsername(bootstrapHint.username);
      setPassword(bootstrapHint.initial_password);
    }
  };

  const displayVersion = formatVersion(serverVersion || WEB_APP_VERSION);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login("DEFAULT", username, password);
    } catch (err) {
      if (err instanceof ApiError && err.status === 423) {
        setError(err.message || "账号因连续失败已临时锁定，请稍后再试");
      } else {
        setError(err instanceof Error ? err.message : "登录失败，请检查账号和密码");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background:
          "radial-gradient(1100px 560px at 20% 10%, rgba(67,56,202,0.12), transparent 60%), radial-gradient(900px 500px at 85% 85%, rgba(15,118,110,0.10), transparent 55%), #F5F7FB"
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: 440,
          padding: 34,
          borderRadius: 20,
          boxShadow: "0 20px 60px -18px rgba(15,23,42,0.16)",
          border: "1px solid #E2E8F0"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 22 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 13,
              background: "linear-gradient(135deg, #0F172A, #4338CA)",
              color: "#FFFFFF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 10px 20px -8px rgba(67,56,202,0.55)"
            }}
          >
            <ShieldCheck size={24} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 20, fontWeight: 800, color: "#0F172A", letterSpacing: "-0.3px" }}>
                守鉴 · VigilAgent
              </span>
              <span className="va-ver-badge">{displayVersion}</span>
            </div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 1 }}>
              临床合规与医保费用智审底座 · 统一身份认证
            </div>
          </div>
        </div>

        {bootstrapHint && (
          <div
            style={{
              marginBottom: 16,
              padding: "11px 13px",
              borderRadius: 11,
              background: "#FFFBEB",
              border: "1px solid #FDE68A",
              display: "flex",
              flexDirection: "column",
              gap: 8
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 700, color: "#92400E" }}>
                <KeyRound size={13} /> 首次登录初始密码
              </span>
              <span style={{ fontSize: 10.5, color: "#B45309" }}>登录后自动隐藏</span>
            </div>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 4,
                fontSize: 12,
                color: "#78350F",
                fontFamily: "ui-monospace, 'Cascadia Mono', Consolas, monospace"
              }}
            >
              <div>
                <span style={{ color: "#A16207", fontFamily: "inherit" }}>默认账号：</span>
                <strong style={{ userSelect: "all" }}>{bootstrapHint.username}</strong>
              </div>
              <div>
                <span style={{ color: "#A16207", fontFamily: "inherit" }}>初始密码：</span>
                <strong style={{ userSelect: "all" }}>{bootstrapHint.initial_password}</strong>
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span style={{ fontSize: 11, color: "#A16207" }}>登录后请立即修改密码</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 26, padding: "0 9px", fontSize: 11.5, background: "#FFFFFF", borderColor: "#FCD34D", color: "#92400E" }}
                  onClick={() => void handleCopyInitialPwd()}
                >
                  {copiedPwd ? <Check size={12} /> : <Copy size={12} />}
                  <span>{copiedPwd ? "已复制" : "复制密码"}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ height: 26, padding: "0 9px", fontSize: 11.5, background: "#4338CA", borderColor: "#4338CA", color: "#FFFFFF" }}
                  onClick={() => {
                    setUsername(bootstrapHint.username);
                    setPassword(bootstrapHint.initial_password);
                    setError("");
                  }}
                >
                  一键填入
                </button>
              </div>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 5 }}>
              系统账号
            </label>
            <div style={{ position: "relative" }}>
              <User
                size={15}
                style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }}
              />
              <input
                type="text"
                className="inp"
                style={{ width: "100%", paddingLeft: 34, height: 38 }}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="请输入账号"
                autoComplete="username"
                required
              />
            </div>
          </div>

          <div>
            <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 5 }}>
              登录密码
            </label>
            <div style={{ position: "relative" }}>
              <Lock
                size={15}
                style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)", color: "#94A3B8" }}
              />
              <input
                type={showPwd ? "text" : "password"}
                className="inp"
                style={{ width: "100%", paddingLeft: 34, paddingRight: 36, height: 38 }}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="请输入密码"
                autoComplete="current-password"
                required
              />
              <button
                type="button"
                onClick={() => setShowPwd((v) => !v)}
                style={{
                  position: "absolute",
                  right: 8,
                  top: "50%",
                  transform: "translateY(-50%)",
                  border: 0,
                  background: "transparent",
                  color: "#64748B",
                  cursor: "pointer",
                  padding: 4
                }}
                aria-label="切换密码显隐"
              >
                {showPwd ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: "9px 12px",
                borderRadius: 9,
                background: "#FEF2F2",
                border: "1px solid #FECACA",
                color: "#B91C1C",
                fontSize: 12.5
              }}
            >
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary"
            style={{
              height: 40,
              fontSize: 14,
              fontWeight: 700,
              marginTop: 4,
              background: "linear-gradient(135deg, #0F172A, #4338CA)",
              borderColor: "transparent"
            }}
            disabled={busy}
          >
            {busy ? "正在验证身份..." : "安全登录"}
          </button>
        </form>

        <div
          className="tabular"
          style={{
            marginTop: 18,
            paddingTop: 12,
            borderTop: "1px solid #F1F5F9",
            textAlign: "center",
            fontSize: 11,
            color: "#94A3B8"
          }}
        >
          守鉴 VigilAgent · {displayVersion}
        </div>
      </div>
    </div>
  );
};
