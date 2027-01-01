import React from "react";
import { Lock, ShieldCheck } from "lucide-react";

const CHANNELS = [
  { id: "1", title: "入网与能力协商", path: "POST /hub/nodes/enroll", modes: "自管 + 代管", desc: "一次性令牌交换共享密钥、模式协商与 capabilities 上报" },
  { id: "2", title: "心跳与就绪度上报", path: "POST /hub/heartbeat", modes: "自管 + 代管", desc: "红线指纹、readiness_summary、待复核指标数、拒绝代管锁状态" },
  { id: "3", title: "1–N 规则正序拉取与签收", path: "GET /hub/dispatches/pending + download + ack", modes: "自管 + 代管", desc: "按 dispatched_at ASC 断点续拉、闭包依赖保护、版本单调防倒退" },
  { id: "4", title: "探活与签名唤醒", path: "GET /health + POST /spoke/wake", modes: "自管可选 / 代管必填", desc: "总院发版或切换代管前强校验角色与 delegated_proxy_v1 能力" },
  { id: "5", title: "零 PII 聚合遥测", path: "POST /hub/telemetry", modes: "自管 + 代管", desc: "双 Privacy Gate 校验，仅汇总拦截量、申诉推翻率与 DRG 汇总" },
  { id: "6", title: "HMAC 远程代管代理", path: "ANY /admin/nodes/{code}/proxy/{subpath}", modes: "仅代管开放（自管 403）", desc: "连接池转发、防串台 409、防提权校验、双层 JSON 脱敏与双边审计" },
  { id: "7", title: "HIS 弹窗与患者 PII 本地闭环", path: "#HIS01-#HIS99 / /audit / /appeals", modes: "100% 本地零 DB 快路径", desc: "病案审签、申诉与患者隐私绝不出院，代理黑名单硬拦截" }
];

const MATRIX_ROWS = [
  { domain: "HIS 弹窗 & 实时审方 / 审签 / 申诉 / 飞检", self: "本地完全可用", degLocal: "本地完全放行（零 DB 快路径）", hubProxy: "硬禁止（黑名单 403）" },
  { domain: "本院账号 / 部门 / 角色 / 个人改密", self: "本地自行维护", degLocal: "本院自治放行", hubProxy: "协助可用（须总院亦有 IAM 权限）" },
  { domain: "医保政策 Wiki", self: "本地自行维护", degLocal: "纯只读 + 放行 Copilot 问答", hubProxy: "可远程维护或下发" },
  { domain: "数据源 / 契约 / 数据集 / 双轨 EMR", self: "本地自行维护", degLocal: "隐藏 + 写操作 403", hubProxy: "全权代管（试跑自动脱敏）" },
  { domain: "智能对码 / 编码库 / 统一导入", self: "本地自行维护", degLocal: "隐藏 + 写操作 403", hubProxy: "全权代管（高危审计）" },
  { domain: "指标 / 词条 / 专项分组 / 地区包 / 例外", self: "本地自行维护（红线除外）", degLocal: "隐藏 + 写操作 403", hubProxy: "全权代管（推荐锁定保护）" },
  { domain: "统一接口中心（系统/AppKey/文档）", self: "本地自行维护", degLocal: "隐藏 + 写操作 403", hubProxy: "系统/文档/多源脱敏日志与清理（禁联调）" },
  { domain: "AI 智算 / 模块开关 / 审签审批策略 / 预算", self: "本地自行维护", degLocal: "隐藏 + 写操作 403", hubProxy: "全权代管（轻量模块开关）" },
  { domain: "联邦同步配置", self: "本地自行维护", degLocal: "只读健康灯（无 IP / 密钥）", hubProxy: "就绪诊断 / 复检 / 立即拉取" }
];

export const DualModeTopologyPanel: React.FC = () => {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="card" style={{ padding: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <ShieldCheck size={16} color="#1D4ED8" />
          <div style={{ fontSize: 15, fontWeight: 800, color: "#0F172A" }}>
            双模式 7 通道数据交互架构（零患者隐私出院）
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 10 }}>
          {CHANNELS.map((ch) => {
            const isDegOnly = ch.id === "6";
            const isLocalOnly = ch.id === "7";
            return (
              <div
                key={ch.id}
                style={{
                  border: `1px solid ${isDegOnly ? "#C7D2FE" : isLocalOnly ? "#A7F3D0" : "#E2E8F0"}`,
                  background: isDegOnly ? "#EEF2FF" : isLocalOnly ? "#ECFDF5" : "#F8FAFC",
                  borderRadius: 10,
                  padding: 12
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                  <span style={{ fontWeight: 800, fontSize: 13, color: "#0F172A" }}>
                    通道 {ch.id} · {ch.title}
                  </span>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "1px 6px",
                      borderRadius: 6,
                      background: "#FFFFFF",
                      color: isDegOnly ? "#4338CA" : isLocalOnly ? "#047857" : "#334155"
                    }}
                  >
                    {ch.modes}
                  </span>
                </div>
                <div style={{ fontSize: 11.5, fontFamily: "ui-monospace, monospace", color: "#475569", marginBottom: 4 }}>
                  {ch.path}
                </div>
                <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.5 }}>{ch.desc}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: "hidden" }}>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid #E2E8F0", display: "flex", alignItems: "center", gap: 8 }}>
          <Lock size={15} color="#4338CA" />
          <div style={{ fontSize: 14, fontWeight: 800, color: "#0F172A" }}>自管 vs 代管权限边界矩阵</div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12.5 }}>
            <thead>
              <tr style={{ background: "#F8FAFC", borderBottom: "1px solid #E2E8F0", textAlign: "left" }}>
                <th style={{ padding: "9px 14px" }}>资产 / 能力域</th>
                <th style={{ padding: "9px 12px" }}>自管分院</th>
                <th style={{ padding: "9px 12px" }}>代管分院本地</th>
                <th style={{ padding: "9px 14px" }}>总院远程代管</th>
              </tr>
            </thead>
            <tbody>
              {MATRIX_ROWS.map((row) => (
                <tr key={row.domain} style={{ borderBottom: "1px solid #F1F5F9" }}>
                  <td style={{ padding: "9px 14px", fontWeight: 600, color: "#0F172A" }}>{row.domain}</td>
                  <td style={{ padding: "9px 12px", color: "#334155" }}>{row.self}</td>
                  <td style={{ padding: "9px 12px", color: row.degLocal.includes("403") ? "#B45309" : "#047857" }}>{row.degLocal}</td>
                  <td style={{ padding: "9px 14px", color: row.hubProxy.includes("硬禁止") ? "#B91C1C" : "#1D4ED8", fontWeight: 600 }}>
                    {row.hubProxy}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card" style={{ padding: 14, background: "#FFFBEB", border: "1px solid #FDE68A", fontSize: 12.5, color: "#92400E" }}>
        <strong>分院双保险环境变量开关：</strong>
        <code>FEDERATION_ALLOW_DELEGATED_MANAGE=false</code>（大医院硬拒绝代管锁，上报 <code>delegated_refused</code>）·{" "}
        <code>FEDERATION_FORCE_SELF_MANAGED=true</code>（宿主机失联应急逃生舱，立即恢复本地自管写权限）。
      </div>
    </div>
  );
};
