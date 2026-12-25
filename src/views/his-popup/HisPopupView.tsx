import React, { useEffect, useMemo, useState } from "react";

export type HisPopupRouteName = "HIS01" | "HIS02" | "HIS03" | "HIS99";

export interface HisPopupRouteParams {
  route: HisPopupRouteName;
  fnCode: string;
  busiNo: string;
  ticket: string;
}

interface PopupDetailItem {
  ID?: string;
  No?: string | number;
  Code?: string;
  ItemCode?: string;
  FeeItemID?: string;
  Name?: string;
  ItemName?: string;
  PayType?: string;
  payType?: string;
  PayTypeFlag?: string;
  SelfPay?: string | number;
  SelfPayFlag?: string;
  SysSelfPay?: number;
  Result?: number;
  Rule?: string;
  RuleName?: string;
  WordID?: string;
  Message?: string;
  InsurMemo?: string;
  PayMoney?: string;
  Price?: string | number;
  Amount?: string | number;
  ViolationAmount?: string;
}

interface PopupSnapshot {
  Code?: number;
  Result?: number;
  Rule?: string;
  RuleName?: string;
  WordID?: string;
  Msg?: string;
  Message?: string;
  BusiNo?: string;
  FNCode?: string;
  InterName?: string;
  OrgCode?: string;
  VisitNo?: string;
  PatName?: string;
  PatDept?: string;
  PatSex?: string;
  PatAge?: string;
  OperID?: string;
  OperName?: string;
  OperDeptID?: string;
  OperDeptName?: string;
  Scene?: string;
  Decision?: string;
  CanDischarge?: boolean | null;
  BlockingItems?: string[];
  HitCount?: number;
  Detail?: PopupDetailItem[];
}

interface EditableRow extends PopupDetailItem {
  _rowKey: string;
  _selfPay: boolean;
  _reason: string;
}

interface HostBridgeWindow extends Window {
  cSharpEvent?: {
    setCallMessage?: (payload: string) => void;
  };
}

const QUICK_REASONS = ["病情需要", "维持治疗", "急诊抢救"];

function getResultBadge(result: number | undefined): {
  label: string;
  bg: string;
  color: string;
  border: string;
  rowBg?: string;
} {
  if (result === 0) {
    return { label: "禁用", bg: "#FEE2E2", color: "#B91C1C", border: "#FCA5A5", rowBg: "#FFF5F5" };
  }
  if (result === 3 || result === 8) {
    return { label: "自费", bg: "#DCFCE7", color: "#15803D", border: "#86EFAC", rowBg: "#F0FDF4" };
  }
  if (result === 4) {
    return { label: "告知", bg: "#DBEAFE", color: "#1D4ED8", border: "#93C5FD", rowBg: "#EFF6FF" };
  }
  if (result === 1) {
    return { label: "通过", bg: "#ECFDF5", color: "#047857", border: "#A7F3D0" };
  }
  return { label: "警示", bg: "#FEF3C7", color: "#B45309", border: "#FCD34D", rowBg: "#FFFBEB" };
}

function formatPayType(payType: string | undefined): string {
  if (payType === "1") return "甲类";
  if (payType === "2") return "乙类";
  if (payType === "3") return "丙类";
  return payType || "-";
}

function initialSelfPay(it: PopupDetailItem): boolean {
  return it.Result === 3 || it.Result === 8 || it.SysSelfPay === 1;
}

function dispatchToHost(exchange: {
  FnCode: string;
  BusiNo: string;
  IsExec: number;
  Items: Array<{ ID: string; FeeItemID: string; PayType: string }>;
}): string {
  const win = window as HostBridgeWindow;
  if (win.cSharpEvent && typeof win.cSharpEvent.setCallMessage === "function") {
    win.cSharpEvent.setCallMessage(JSON.stringify(exchange));
    return "cSharpEvent";
  }
  let posted = false;
  if (window.parent && window.parent !== window) {
    window.parent.postMessage(exchange, "*");
    posted = true;
  }
  if (window.top && window.top !== window && window.top !== window.parent) {
    window.top.postMessage(exchange, "*");
    posted = true;
  }
  return posted ? "postMessage" : "standalone";
}

function defaultTitleByRoute(route: HisPopupRouteName): string {
  if (route === "HIS01") return "预出院审核";
  if (route === "HIS03") return "特殊医嘱校验";
  if (route === "HIS99") return "系统校验异常";
  return "医嘱校验";
}

function sexLabel(raw: string | undefined): string {
  if (raw === "1") return "男";
  if (raw === "2") return "女";
  return raw || "";
}

export const HisPopupView: React.FC<HisPopupRouteParams> = ({ route, fnCode, busiNo, ticket }) => {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [snapshot, setSnapshot] = useState<PopupSnapshot | null>(null);
  const [rows, setRows] = useState<EditableRow[]>([]);
  const [globalReason, setGlobalReason] = useState("");
  const [notice, setNotice] = useState<{ kind: "warn" | "ok" | "err"; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setErrorMsg("");
      setNotice(null);
      if (!busiNo || !ticket) {
        setErrorMsg("缺少校验流水号或访问票据参数（BusiNo / t）");
        setLoading(false);
        return;
      }
      try {
        const qs = new URLSearchParams({ busiNo, t: ticket });
        const res = await fetch(`/api/v1/his-popup/result?${qs.toString()}`, {
          method: "GET",
          headers: { Accept: "application/json" }
        });
        const text = await res.text();
        let body: { code?: number; msg?: string; message?: string; data?: PopupSnapshot } = {};
        try {
          body = text ? (JSON.parse(text) as typeof body) : {};
        } catch {
          body = { message: text };
        }
        if (cancelled) return;
        if (!res.ok || (body.code !== undefined && body.code !== 200)) {
          setErrorMsg(String(body.msg || body.message || `读取校验结果失败 (HTTP ${res.status})`));
          setLoading(false);
          return;
        }
        const snap = body.data || {};
        setSnapshot(snap);
        const detailList = Array.isArray(snap.Detail) ? snap.Detail : [];
        setRows(
          detailList.map((it, idx) => ({
            ...it,
            _rowKey: `${it.ID || it.ItemCode || it.Code || "row"}-${idx}`,
            _selfPay: initialSelfPay(it),
            _reason: ""
          }))
        );
      } catch (e) {
        if (!cancelled) {
          setErrorMsg(e instanceof Error ? e.message : "网络请求失败");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [busiNo, ticket]);

  const abnormalRows = useMemo(
    () => rows.filter((r) => r.Result !== 1),
    [rows]
  );

  const selectedSelfPayCount = useMemo(() => {
    const list = abnormalRows.length > 0 ? abnormalRows : rows;
    return list.filter((r) => r._selfPay).length;
  }, [abnormalRows, rows]);

  const allAbnormalSelfPay = useMemo(
    () => abnormalRows.length > 0 && abnormalRows.every((r) => r._selfPay),
    [abnormalRows]
  );

  const toggleAllSelfPay = (checked: boolean) => {
    const keys = new Set(abnormalRows.map((r) => r._rowKey));
    setRows((prev) => prev.map((r) => (keys.has(r._rowKey) ? { ...r, _selfPay: checked } : r)));
  };

  const summaryCounts = useMemo(() => {
    const out = { block: 0, warn: 0, selfPay: 0, info: 0 };
    for (const r of abnormalRows) {
      if (r.Result === 0) out.block += 1;
      else if (r.Result === 3 || r.Result === 8) out.selfPay += 1;
      else if (r.Result === 4) out.info += 1;
      else out.warn += 1;
    }
    return out;
  }, [abnormalRows]);

  const isHis01HardBlocked =
    route === "HIS01" && (snapshot?.Result === 0 || snapshot?.CanDischarge === false);
  const disableForceExec =
    route === "HIS99" || isHis01HardBlocked || submitting || loading;

  const updateRow = (rowKey: string, patch: Partial<EditableRow>) => {
    setRows((prev) => prev.map((r) => (r._rowKey === rowKey ? { ...r, ...patch } : r)));
  };

  const handleAction = async (isExec: 0 | 1) => {
    if (submitting) return;
    setNotice(null);

    const effFn = fnCode || snapshot?.FNCode || "1020";
    const targetItems = abnormalRows.length > 0 ? abnormalRows : rows;

    if (isExec === 1 && route === "HIS99") {
      setNotice({ kind: "err", text: "系统异常状态不允许强制执行，请返回修改。" });
      return;
    }

    if (isExec === 1 && isHis01HardBlocked) {
      setNotice({
        kind: "warn",
        text: `规则【${snapshot?.WordID || snapshot?.Rule || "预出院阻断"}】禁止办理出院，请返回修改或处理阻断项！`
      });
      return;
    }

    if (isExec === 1 && (route === "HIS02" || route === "HIS03")) {
      const blockedMsgs: string[] = [];
      for (const r of abnormalRows) {
        if (r.Result === 0 && !r._selfPay) {
          const word = r.WordID || r.Rule || r.RuleName || r.Name || "禁用规则";
          if (route === "HIS03" && word.includes("中药饮片单味不支付")) {
            continue;
          }
          blockedMsgs.push(`规则【${word}】禁用，请返回修改或勾选转自费支付！`);
        }
      }
      if (blockedMsgs.length > 0) {
        setNotice({ kind: "warn", text: blockedMsgs.join(" ") });
        return;
      }
    }

    const detailPayload = rows.map((r) => ({
      No: r.No ?? "",
      ID: r.ID ?? "",
      ItemCode: r.ItemCode || r.Code || "",
      ItemName: r.ItemName || r.Name || "",
      FeeItemID: r.FeeItemID || "",
      Price: r.Price ?? "",
      Amount: r.Amount ?? "",
      Result: r.Result ?? 1,
      Confirm: isExec,
      SelfPay: r._selfPay ? 1 : 0,
      Reason: r._reason.trim() || globalReason.trim()
    }));

    setSubmitting(true);
    try {
      const confirmRes = await fetch("/api/v1/his-popup/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          busiNo,
          t: ticket,
          confirm: isExec,
          fnCode: effFn,
          reason: globalReason.trim(),
          detail: detailPayload
        })
      });
      const confirmText = await confirmRes.text();
      let confirmBody: { code?: number; msg?: string; message?: string; data?: { Message?: string } } = {};
      try {
        confirmBody = confirmText ? (JSON.parse(confirmText) as typeof confirmBody) : {};
      } catch {
        confirmBody = {};
      }
      if (!confirmRes.ok) {
        setNotice({
          kind: "err",
          text: String(confirmBody.msg || confirmBody.message || `确认回写失败 (HTTP ${confirmRes.status})`)
        });
        return;
      }

      const exchange = {
        FnCode: effFn,
        BusiNo: busiNo,
        IsExec: isExec,
        Items: targetItems.map((r) => ({
          ID: String(r.ID || ""),
          FeeItemID: String(r.FeeItemID || ""),
          PayType: r._selfPay ? "1" : "0"
        }))
      };
      const channel = dispatchToHost(exchange);
      const actionLabel = isExec === 1 ? "强制执行" : "返回修改";
      const channelHint =
        channel === "cSharpEvent"
          ? "已通知桌面 HIS 客户端"
          : channel === "postMessage"
            ? "已通知父窗口"
            : "已记录确认结果（独立浏览器预览模式）";
      setNotice({ kind: "ok", text: `已完成「${actionLabel}」回写，${channelHint}。` });
    } catch (e) {
      setNotice({
        kind: "err",
        text: e instanceof Error ? e.message : "提交确认失败"
      });
    } finally {
      setSubmitting(false);
    }
  };

  const titleSuffix = snapshot?.InterName || defaultTitleByRoute(route);
  const patInfoParts = [
    snapshot?.PatName ? `患者：${snapshot.PatName}` : "",
    snapshot?.PatSex ? sexLabel(snapshot.PatSex) : "",
    snapshot?.PatAge || "",
    snapshot?.PatDept ? `科室：${snapshot.PatDept}` : "",
    snapshot?.VisitNo ? `就诊号：${snapshot.VisitNo}` : ""
  ].filter(Boolean);

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "#F4F6FA",
        color: "#0F172A",
        display: "flex",
        flexDirection: "column",
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif"
      }}
    >
      {/* Compact single-row popup header */}
      <header
        style={{
          background: "#FFFFFF",
          borderBottom: "1px solid #E2E8F0",
          padding: "10px 16px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
          boxShadow: "0 1px 3px rgba(15,23,42,.05)"
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flexWrap: "wrap" }}>
          <span
            style={{
              width: 4,
              height: 22,
              borderRadius: 4,
              background: "#4338CA",
              display: "inline-block"
            }}
          />
          <strong style={{ fontSize: 15, color: "#0F172A", whiteSpace: "nowrap" }}>
            智医审 · {titleSuffix}
          </strong>
          {summaryCounts.block > 0 && (
            <span style={pillStyle("#FEE2E2", "#B91C1C")}>禁用 {summaryCounts.block}</span>
          )}
          {summaryCounts.warn > 0 && (
            <span style={pillStyle("#FEF3C7", "#B45309")}>警示 {summaryCounts.warn}</span>
          )}
          {summaryCounts.selfPay > 0 && (
            <span style={pillStyle("#DCFCE7", "#15803D")}>自费 {summaryCounts.selfPay}</span>
          )}
          {summaryCounts.info > 0 && (
            <span style={pillStyle("#DBEAFE", "#1D4ED8")}>告知 {summaryCounts.info}</span>
          )}
          {!loading && !errorMsg && abnormalRows.length === 0 && route !== "HIS99" && (
            <span style={pillStyle("#ECFDF5", "#047857")}>通过检查</span>
          )}
          <span style={{ fontSize: 12, color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace" }}>
            流水：{busiNo || "-"}
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            disabled={disableForceExec}
            onClick={() => void handleAction(1)}
            title={
              selectedSelfPayCount > 0
                ? `将强制执行，其中 ${selectedSelfPayCount} 项标记为转自费并生成自费告知书`
                : "将按原医保属性强制执行（不转自费），进入审签待复核"
            }
            style={{
              padding: "6px 14px",
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 600,
              cursor: disableForceExec ? "not-allowed" : "pointer",
              border: "1px solid #DC2626",
              background: disableForceExec ? "#FEE2E2" : "#DC2626",
              color: disableForceExec ? "#991B1B" : "#FFFFFF",
              opacity: disableForceExec ? 0.65 : 1
            }}
          >
            {selectedSelfPayCount > 0 ? `强制执行（含 ${selectedSelfPayCount} 项转自费）` : "强制执行"}
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleAction(0)}
            style={{
              padding: "6px 14px",
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 600,
              cursor: submitting ? "not-allowed" : "pointer",
              border: "1px solid #2563EB",
              background: "#FFFFFF",
              color: "#2563EB"
            }}
          >
            返回修改
          </button>
        </div>
      </header>

      {/* Patient metadata strip */}
      {patInfoParts.length > 0 && (
        <div
          style={{
            background: "#F8FAFC",
            borderBottom: "1px solid #E2E8F0",
            padding: "6px 16px",
            fontSize: 12,
            color: "#475569",
            display: "flex",
            gap: 16,
            flexWrap: "wrap"
          }}
        >
          {patInfoParts.map((part, idx) => (
            <span key={idx}>{part}</span>
          ))}
        </div>
      )}

      {/* Feedback banner */}
      {notice && (
        <div
          style={{
            margin: "10px 16px 0",
            padding: "9px 14px",
            borderRadius: 8,
            fontSize: 12.5,
            fontWeight: 500,
            border: `1px solid ${
              notice.kind === "ok" ? "#86EFAC" : notice.kind === "warn" ? "#FCD34D" : "#FCA5A5"
            }`,
            background:
              notice.kind === "ok" ? "#F0FDF4" : notice.kind === "warn" ? "#FFFBEB" : "#FEF2F2",
            color:
              notice.kind === "ok" ? "#166534" : notice.kind === "warn" ? "#92400E" : "#991B1B"
          }}
        >
          {notice.text}
        </div>
      )}

      <main style={{ padding: 14, flex: 1, minHeight: 0, overflow: "auto" }}>
        {loading && (
          <div style={cardStyle}>正在加载当次校验结果...</div>
        )}

        {!loading && errorMsg && (
          <div style={{ ...cardStyle, borderColor: "#FCA5A5", background: "#FEF2F2", color: "#991B1B" }}>
            <strong>无法加载校验明细：</strong>{errorMsg}
          </div>
        )}

        {!loading && !errorMsg && route === "HIS99" && (
          <div style={{ ...cardStyle, borderColor: "#FCA5A5", background: "#FEF2F2", color: "#991B1B" }}>
            <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
              系统校验异常
            </div>
            <div style={{ fontSize: 13.5 }}>
              系统错误：{snapshot?.Message || snapshot?.Msg || "未知错误"}，请联系管理员！
            </div>
          </div>
        )}

        {!loading && !errorMsg && route === "HIS01" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div
              style={{
                ...cardStyle,
                borderColor: isHis01HardBlocked ? "#FCA5A5" : "#FCD34D",
                background: isHis01HardBlocked ? "#FEF2F2" : "#FFFBEB"
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, color: isHis01HardBlocked ? "#991B1B" : "#92400E" }}>
                {isHis01HardBlocked ? "禁止办理出院（存在硬阻断项）" : snapshot?.Result === 1 ? "通过预出院检查" : "预出院警示提醒"}
              </div>
              <div style={{ fontSize: 13, marginBottom: 6 }}>
                <strong>预警消息：</strong>{snapshot?.Message || snapshot?.Msg || "-"}
              </div>
              {snapshot?.WordID && (
                <div style={{ fontSize: 13 }}>
                  <strong>违反规则：</strong>{snapshot.WordID}
                </div>
              )}
            </div>

            {Array.isArray(snapshot?.BlockingItems) && snapshot.BlockingItems.length > 0 && (
              <div style={cardStyle}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>阻断项清单</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {snapshot.BlockingItems.map((bi, idx) => (
                    <span key={`${bi}-${idx}`} style={pillStyle("#FEE2E2", "#B91C1C")}>{bi}</span>
                  ))}
                </div>
              </div>
            )}

            {abnormalRows.length > 0 && (
              <PopupDetailTable
                rows={abnormalRows}
                showSelfPay={false}
                onToggleSelfPay={() => undefined}
                onReasonChange={() => undefined}
              />
            )}
          </div>
        )}

        {!loading && !errorMsg && (route === "HIS02" || route === "HIS03") && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {abnormalRows.length === 0 ? (
              <div style={{ ...cardStyle, borderColor: "#86EFAC", background: "#F0FDF4", color: "#166534" }}>
                <strong>通过限用检查：</strong>本次开单共 {rows.length} 项，未命中违规或警示规则。
              </div>
            ) : (
              <>
                <div
                  style={{
                    ...cardStyle,
                    padding: "9px 14px",
                    background: selectedSelfPayCount > 0 ? "#F5F3FF" : "#F8FAFC",
                    borderColor: selectedSelfPayCount > 0 ? "#C4B5FD" : "#CBD5E1",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ fontSize: 12.5, color: "#334155", lineHeight: 1.5 }}>
                    <strong>操作说明：</strong>
                    直接点「强制执行」将按医保执行并进入待审；如需患者自费，请勾选下方{" "}
                    <strong style={{ color: "#6D28D9" }}>「转自费」</strong> 后再执行（将自动生成自费告知书）。
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                    <span
                      style={
                        selectedSelfPayCount > 0
                          ? pillStyle("#EDE9FE", "#6D28D9")
                          : pillStyle("#F1F5F9", "#475569")
                      }
                    >
                      已选转自费 {selectedSelfPayCount} / {abnormalRows.length} 项
                    </span>
                    <button
                      type="button"
                      onClick={() => toggleAllSelfPay(!allAbnormalSelfPay)}
                      style={{
                        border: "1px solid #C4B5FD",
                        background: allAbnormalSelfPay ? "#6D28D9" : "#FFFFFF",
                        color: allAbnormalSelfPay ? "#FFFFFF" : "#6D28D9",
                        borderRadius: 6,
                        padding: "3px 10px",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      {allAbnormalSelfPay ? "取消全部转自费" : "全部转自费"}
                    </button>
                  </div>
                </div>
                <PopupDetailTable
                  rows={abnormalRows}
                  showSelfPay
                  allSelfPaySelected={allAbnormalSelfPay}
                  onToggleAllSelfPay={toggleAllSelfPay}
                  onToggleSelfPay={(key, val) => updateRow(key, { _selfPay: val })}
                  onReasonChange={(key, val) => updateRow(key, { _reason: val })}
                />
              </>
            )}

            {abnormalRows.length > 0 && (
              <div
                style={{
                  ...cardStyle,
                  padding: "10px 14px",
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap"
                }}
              >
                <span style={{ fontSize: 12.5, fontWeight: 600, color: "#334155" }}>整单说明：</span>
                {QUICK_REASONS.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => setGlobalReason(qr)}
                    style={{
                      border: "1px solid #CBD5E1",
                      background: globalReason === qr ? "#EEF2FF" : "#FFFFFF",
                      color: globalReason === qr ? "#4338CA" : "#475569",
                      borderRadius: 999,
                      padding: "2px 10px",
                      fontSize: 12,
                      cursor: "pointer"
                    }}
                  >
                    {qr}
                  </button>
                ))}
                <input
                  value={globalReason}
                  onChange={(e) => setGlobalReason(e.target.value)}
                  placeholder="可选填写临床例外理由（随确认记录留痕）..."
                  style={{
                    flex: 1,
                    minWidth: 220,
                    height: 30,
                    border: "1px solid #CBD5E1",
                    borderRadius: 6,
                    padding: "0 10px",
                    fontSize: 12.5
                  }}
                />
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

const PopupDetailTable: React.FC<{
  rows: EditableRow[];
  showSelfPay: boolean;
  allSelfPaySelected?: boolean;
  onToggleAllSelfPay?: (val: boolean) => void;
  onToggleSelfPay: (rowKey: string, val: boolean) => void;
  onReasonChange: (rowKey: string, val: string) => void;
}> = ({ rows, showSelfPay, allSelfPaySelected, onToggleAllSelfPay, onToggleSelfPay, onReasonChange }) => (
  <div style={{ background: "#FFFFFF", border: "1px solid #E2E8F0", borderRadius: 10, overflow: "hidden" }}>
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
        <thead>
          <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", color: "#334155" }}>
            <th style={thStyle}>No</th>
            <th style={thStyle}>等级</th>
            <th style={{ ...thStyle, textAlign: "left", minWidth: 180 }}>药品/收费项目</th>
            {showSelfPay && (
              <th style={{ ...thStyle, minWidth: 96 }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={Boolean(allSelfPaySelected)}
                    onChange={(e) => onToggleAllSelfPay?.(e.target.checked)}
                  />
                  <span>转自费</span>
                </label>
              </th>
            )}
            <th style={thStyle}>目录等级</th>
            <th style={{ ...thStyle, textAlign: "left", minWidth: 220 }}>预警消息</th>
            <th style={{ ...thStyle, textAlign: "left", minWidth: 200 }}>违反规则</th>
            <th style={{ ...thStyle, textAlign: "right", minWidth: 92 }}>违规金额</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, idx) => {
            const badge = getResultBadge(r.Result);
            const colSpan = showSelfPay ? 8 : 7;
            const rowBg = r._selfPay ? "#FAF5FF" : badge.rowBg || "#FFFFFF";
            return (
              <React.Fragment key={r._rowKey}>
                <tr
                  style={{
                    background: rowBg,
                    borderBottom: "1px solid #E2E8F0",
                    color: "#0F172A"
                  }}
                >
                  <td style={{ ...tdStyle, textAlign: "center", width: 44 }}>{r.No ?? idx + 1}</td>
                  <td style={{ ...tdStyle, textAlign: "center", width: 68 }}>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "2px 8px",
                        borderRadius: 999,
                        fontSize: 11.5,
                        fontWeight: 700,
                        background: badge.bg,
                        color: badge.color,
                        border: `1px solid ${badge.border}`
                      }}
                    >
                      {badge.label}
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <div style={{ fontWeight: 600 }}>{r.Name || r.ItemName || "-"}</div>
                    <div style={{ fontSize: 11, color: "#64748B", fontFamily: "ui-monospace, Consolas, monospace" }}>
                      {r.ItemCode || r.Code || "-"}
                    </div>
                  </td>
                  {showSelfPay && (
                    <td style={{ ...tdStyle, textAlign: "center", width: 96 }}>
                      <label style={{ display: "inline-flex", alignItems: "center", gap: 4, cursor: "pointer" }}>
                        <input
                          type="checkbox"
                          checked={r._selfPay}
                          onChange={(e) => onToggleSelfPay(r._rowKey, e.target.checked)}
                          style={{ accentColor: "#6D28D9" }}
                        />
                        {r._selfPay ? (
                          <span
                            style={{
                              fontSize: 11.5,
                              fontWeight: 700,
                              padding: "1px 6px",
                              borderRadius: 999,
                              background: "#F5F3FF",
                              color: "#6D28D9",
                              border: "1px solid #C4B5FD",
                              whiteSpace: "nowrap",
                            }}
                          >
                            转自费
                          </span>
                        ) : (
                          <span style={{ fontSize: 12, color: "#475569", whiteSpace: "nowrap" }}>转自费</span>
                        )}
                      </label>
                    </td>
                  )}
                  <td style={{ ...tdStyle, textAlign: "center", width: 76 }}>
                    {formatPayType(r.PayType ?? r.payType)}
                  </td>
                  <td style={tdStyle}>{r.Message || "-"}</td>
                  <td style={tdStyle}>{r.WordID || r.Rule || "-"}</td>
                  <td style={{ ...tdStyle, textAlign: "right", fontFamily: "ui-monospace, Consolas, monospace" }}>
                    {r.PayMoney || r.ViolationAmount || "0.00"}
                  </td>
                </tr>
                <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #CBD5E1" }}>
                  <td colSpan={colSpan} style={{ padding: "8px 14px 10px 44px" }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: "4px 18px", fontSize: 12, color: "#334155" }}>
                      <div><strong>预警信息：</strong>{r.Message || "-"}</div>
                      <div><strong>违规类型：</strong><span style={{ color: "#DC2626", fontWeight: 600 }}>{r.WordID || "-"}</span></div>
                      <div><strong>规则说明：</strong>{r.Rule || "-"}</div>
                      <div><strong>规则依据：</strong>{r.RuleName || "-"}</div>
                      <div style={{ gridColumn: "1 / -1" }}><strong>规则描述：</strong>{r.InsurMemo || "-"}</div>
                    </div>
                    {showSelfPay && (
                      <div style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 11.5, color: "#64748B" }}>单项理由：</span>
                        {QUICK_REASONS.map((qr) => (
                          <button
                            key={qr}
                            type="button"
                            onClick={() => onReasonChange(r._rowKey, qr)}
                            style={{
                              border: "1px solid #CBD5E1",
                              background: r._reason === qr ? "#EEF2FF" : "#FFFFFF",
                              color: r._reason === qr ? "#4338CA" : "#475569",
                              borderRadius: 4,
                              padding: "1px 7px",
                              fontSize: 11,
                              cursor: "pointer"
                            }}
                          >
                            {qr}
                          </button>
                        ))}
                        <input
                          value={r._reason}
                          onChange={(e) => onReasonChange(r._rowKey, e.target.value)}
                          placeholder="可选备注"
                          style={{
                            height: 24,
                            width: 200,
                            border: "1px solid #CBD5E1",
                            borderRadius: 4,
                            padding: "0 7px",
                            fontSize: 11.5
                          }}
                        />
                      </div>
                    )}
                  </td>
                </tr>
              </React.Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  </div>
);

const cardStyle: React.CSSProperties = {
  background: "#FFFFFF",
  border: "1px solid #E2E8F0",
  borderRadius: 10,
  padding: 16,
  fontSize: 13
};

const thStyle: React.CSSProperties = {
  padding: "8px 10px",
  fontWeight: 700,
  fontSize: 12,
  whiteSpace: "nowrap"
};

const tdStyle: React.CSSProperties = {
  padding: "8px 10px",
  verticalAlign: "middle"
};

function pillStyle(bg: string, color: string): React.CSSProperties {
  return {
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: 999,
    fontSize: 11.5,
    fontWeight: 700,
    background: bg,
    color
  };
}

export default HisPopupView;
