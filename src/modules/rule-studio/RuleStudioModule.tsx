import React, { useState } from "react";
import { NavTarget } from "../../shell/moduleRegistry";
import { useModules } from "../../shell/ModuleContext";
import { ItemGroupManager } from "../../views/catalog-map/ItemGroupManager";
import { RegionPacksManagerView } from "../../views/rule-studio/RegionPacksManagerView";
import { RuleStudio } from "../../views/rule-studio/RuleStudio";

export const RuleStudioModule: React.FC<{
  subTab: string;
  nav: NavTarget;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, nav, onNavigate }) => {
  const { isDelegatedSpoke } = useModules();
  const [groupTick, setGroupTick] = useState(0);
  const [msg, setMsg] = useState("");

  if (isDelegatedSpoke) {
    return (
      <RuleStudio
        focusRuleId={nav.entityId}
        initialTab="editor"
        readOnly={true}
        onNavigate={onNavigate}
        onOpenModuleHub={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
      />
    );
  }

  if (subTab === "region_packs") {
    return (
      <RegionPacksManagerView
        onOpenRule={(id) => onNavigate({ tab: "rules", subTab: "editor", entityId: id })}
        onOpenGroups={() => onNavigate({ tab: "rules", subTab: "groups" })}
        onOpenExchange={() => onNavigate({ tab: "catalog", subTab: "exchange" })}
        onOpenAiAuthoring={() => onNavigate({ tab: "rules", subTab: "ai_authoring" })}
        onNavigate={onNavigate}
      />
    );
  }

  if (subTab === "groups") {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div className="card" style={{ padding: "12px 16px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 800 }}>专项分组算子库（13 类）</div>
            <div style={{ fontSize: 12, color: "#64748B", marginTop: 2 }}>
              已从“贯标对码”归位至【合规规则引擎】，统一维护重复开药、排斥、同切口、合并/联合/分解、限价/限量等专项分组。
            </div>
          </div>
          {msg && <span className="pill pill-green">{msg}</span>}
        </div>
        <ItemGroupManager
          refreshTick={groupTick}
          onOpenImport={() => onNavigate({ tab: "catalog", subTab: "import" })}
          onMessage={(m) => setMsg(m)}
          onError={(m) => setMsg(m)}
          onChanged={() => setGroupTick((n) => n + 1)}
        />
      </div>
    );
  }

  const mappedTab =
    subTab === "terms" || subTab === "indicators" || subTab === "ai_authoring" ? subTab : "editor";

  return (
    <RuleStudio
      focusRuleId={nav.entityId}
      focusWikiPageId={nav.wikiPageId}
      initialTab={mappedTab}
      onNavigate={onNavigate}
      onSubTabChange={(nextTab) => onNavigate({ tab: "rules", subTab: nextTab })}
      onOpenWiki={(pageId) => onNavigate({ tab: "wiki", subTab: "pages", entityId: pageId })}
      onOpenModuleHub={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
      onOpenSettings={() => onNavigate({ tab: "audit", subTab: "settings" })}
      onOpenRegionPacks={() => onNavigate({ tab: "rules", subTab: "region_packs" })}
    />
  );
};

export default RuleStudioModule;
