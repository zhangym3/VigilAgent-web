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

const VIEW_TO_SUBTAB: Record<"kb" | "files" | "triage" | "graph", string> = {
  kb: "pages",
  files: "files",
  triage: "lint",
  graph: "graph"
};

export const PolicyWikiModule: React.FC<{
  subTab: string;
  nav: NavTarget;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, nav, onNavigate }) => {
  const { gov, isDelegatedSpoke, hasDelegatedWriteScope, isModuleAllowedByHub } = useModules();
  const wikiReadOnly = isDelegatedSpoke && !hasDelegatedWriteScope("wiki");
  return (
    <WikiCenter
      focusPageId={nav.entityId}
      externalView={SUBTAB_TO_VIEW[subTab] || "kb"}
      onViewChange={(view) => onNavigate({ tab: "wiki", subTab: VIEW_TO_SUBTAB[view] || "pages" })}
      gov={gov}
      readOnly={wikiReadOnly}
      onOpenRule={
        isDelegatedSpoke
          ? undefined
          : (ruleId) => onNavigate({ tab: "rules", subTab: "editor", entityId: ruleId })
      }
      onOpenAiAuthoring={
        isDelegatedSpoke
          ? undefined
          : (pageId) => onNavigate({ tab: "rules", subTab: "ai_authoring", wikiPageId: pageId })
      }
      onOpenCatalog={
        isDelegatedSpoke && !isModuleAllowedByHub("catalog")
          ? undefined
          : (keyword) => onNavigate({ tab: "catalog", subTab: "map", keyword })
      }
      onOpenDatasets={
        isDelegatedSpoke && !isModuleAllowedByHub("data_hub")
          ? undefined
          : () => onNavigate({ tab: "data_hub", subTab: "datasets" })
      }
      onOpenIndicators={
        isDelegatedSpoke ? undefined : () => onNavigate({ tab: "rules", subTab: "indicators" })
      }
      onOpenAudit={() => onNavigate({ tab: "audit", subTab: "workbench" })}
      onOpenModuleHub={() => onNavigate({ tab: "module_hub", subTab: "overview" })}
    />
  );
};

export default PolicyWikiModule;
