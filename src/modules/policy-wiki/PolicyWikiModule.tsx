import React from "react";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { WikiCenter } from "../../views/wiki-center/WikiCenter";

const SUBTAB_TO_VIEW: Record<string, "kb" | "files" | "triage" | "graph"> = {
  pages: "kb",
  files: "files",
  lint: "triage",
  graph: "graph"
};

export const PolicyWikiModule: React.FC<{
  subTab: string;
  nav: NavTarget;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, nav, onNavigate }) => {
  const { gov } = useModules();
  return (
    <WikiCenter
      focusPageId={nav.entityId}
      externalView={SUBTAB_TO_VIEW[subTab] || "kb"}
      gov={gov}
      onOpenRule={(ruleId) => onNavigate({ tab: "rules", subTab: "editor", entityId: ruleId })}
      onOpenAiAuthoring={(pageId) => onNavigate({ tab: "rules", subTab: "ai_authoring", wikiPageId: pageId })}
      onOpenCatalog={(keyword) => onNavigate({ tab: "catalog", subTab: "map", keyword })}
      onOpenDatasets={() => onNavigate({ tab: "data_hub", subTab: "datasets" })}
      onOpenAudit={() => onNavigate({ tab: "audit", subTab: "workbench" })}
      onOpenModuleHub={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
    />
  );
};

export default PolicyWikiModule;
