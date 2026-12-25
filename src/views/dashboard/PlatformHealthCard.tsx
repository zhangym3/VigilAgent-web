import React from "react";
import { NavTarget } from "../../layout/AppShell";
import { PlatformHealth, fmtPct } from "./dashboardTypes";

export const PlatformHealthCard: React.FC<{
  health?: PlatformHealth;
  onNavigate: (target: NavTarget) => void;
}> = ({ health, onNavigate }) => {
  const cat = health?.catalog;
  const rules = health?.rules;
  const wiki = health?.wiki;
  const dset = health?.datasets;

  const catPct = Math.round(Number(cat?.confirm_rate || "0") * 1000) / 10;
  const ruleTotal = Math.max(1, (rules?.verified_count ?? 0) + (rules?.draft_count ?? 0));
  const rulePct = Math.round(((rules?.verified_count ?? 0) / ruleTotal) * 100);
  const wikiTotal = Math.max(1, (wiki?.verified_count ?? 0) + (wiki?.draft_count ?? 0) + (wiki?.pending_review_count ?? 0));
  const wikiPct = Math.round(((wiki?.verified_count ?? 0) / wikiTotal) * 100);
  const dsetTotal = Math.max(1, dset?.dataset_total ?? 0);
  const dsetPct = dset?.dataset_total ? Math.round(((dset.dataset_enabled ?? 0) / dsetTotal) * 100) : 0;

  const warnDomains =
    ((cat?.unmapped_charge_count ?? 0) > 0 ? 1 : 0) +
    ((rules?.drifted_count ?? 0) > 0 ? 1 : 0) +
    ((wiki?.open_lint_count ?? 0) > 0 ? 1 : 0);

  const items = [
    {
      title: "医保贯标对码",
      tab: "catalog" as const,
      badge: fmtPct(cat?.confirm_rate),
      badgeCls: catPct >= 95 ? "pill-green" : "pill-amber",
      barColor: catPct >= 95 ? "#059669" : "#d97706",
      pct: Math.min(100, catPct),
      meta: `待兜底 ${cat?.pending_count ?? 0} · 费用流未对码 ${cat?.unmapped_charge_count ?? 0}`,
      cta: "去对码 →"
    },
    {
      title: "规则与词条资产",
      tab: "rules" as const,
      badge: (rules?.drifted_count ?? 0) > 0 ? `漂移 ${rules?.drifted_count}` : `生效 ${rules?.verified_count ?? 0}`,
      badgeCls: (rules?.drifted_count ?? 0) > 0 ? "pill-amber" : "pill-green",
      barColor: (rules?.drifted_count ?? 0) > 0 ? "#d97706" : "#2563eb",
      pct: Math.min(100, rulePct),
      meta: `生效 ${rules?.verified_count ?? 0} · 草稿 ${rules?.draft_count ?? 0} · 停用 ${rules?.disabled_count ?? 0}`,
      cta: "去核验 →"
    },
    {
      title: "政策 Wiki 治理",
      tab: "wiki" as const,
      badge: (wiki?.open_lint_count ?? 0) > 0 ? `Lint ${wiki?.open_lint_count}` : "无冲突",
      badgeCls: (wiki?.open_lint_count ?? 0) > 0 ? "pill-red" : "pill-green",
      barColor: (wiki?.open_lint_count ?? 0) > 0 ? "#dc2626" : "#059669",
      pct: Math.min(100, wikiPct),
      meta: `已核验 ${wiki?.verified_count ?? 0} · 草稿 ${wiki?.draft_count ?? 0} · 待审 ${wiki?.pending_review_count ?? 0}`,
      cta: "去修补 →"
    },
    {
      title: "HIS 数据集与取数",
      tab: "datasets" as const,
      badge: `数据集 ${dset?.dataset_enabled ?? 0}/${dset?.dataset_total ?? 0}`,
      badgeCls: "pill-blue",
      barColor: "#2563eb",
      pct: Math.min(100, dsetPct),
      meta: `数据源 ${dset?.datasource_enabled ?? 0}/${dset?.datasource_total ?? 0} 已启用`,
      cta: "去排查 →"
    }
  ];

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>四维底座健康度</h3>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
            识别未贯标、规则漂移、政策冲突与数据源盲区
          </div>
        </div>
        <span className={`pill ${warnDomains > 0 ? "pill-amber" : "pill-green"}`} style={{ fontSize: 11 }}>
          {warnDomains > 0 ? `需关注 ${warnDomains} 域` : "健康"}
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 9, flex: 1, justifyContent: "space-between" }}>
        {items.map((it) => (
          <div key={it.tab} className="dash-health-item" onClick={() => onNavigate({ tab: it.tab })}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <strong style={{ fontSize: 12.5 }}>{it.title}</strong>
              <span className={`pill ${it.badgeCls} tabular`} style={{ fontSize: 11, padding: "2px 8px" }}>
                {it.badge}
              </span>
            </div>
            <div style={{ height: 6, borderRadius: 999, background: "#e2e8f0", overflow: "hidden" }}>
              <div style={{ width: `${Math.max(it.pct > 0 ? 4 : 0, it.pct)}%`, height: "100%", background: it.barColor, borderRadius: 999 }} />
            </div>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 11.5, color: "var(--text-muted)" }}>
              <span className="tabular" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.meta}</span>
              <span style={{ color: "var(--primary)", fontWeight: 600, flexShrink: 0 }}>{it.cta}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
