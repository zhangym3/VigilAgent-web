import React from "react";
import { useModules } from "../../shell/ModuleContext";
import { NavTarget } from "../../shell/moduleRegistry";
import { CatalogMap } from "../../views/catalog-map/CatalogMap";
import { DataExchangeView } from "../../views/data-exchange/DataExchangeView";

export const CatalogMapModule: React.FC<{
  subTab: string;
  nav: NavTarget;
  onNavigate?: (target: NavTarget) => void;
}> = ({ subTab, nav, onNavigate }) => {
  const { isDelegatedSpoke, hasDelegatedWriteScope } = useModules();
  const readOnly = isDelegatedSpoke && !hasDelegatedWriteScope("catalog");

  if (subTab === "exchange") {
    return <DataExchangeView />;
  }
  let mapped: "map" | "std" | "his" | "types" | "import" = "map";
  if (subTab === "std") {
    mapped = nav.subMode === "types" ? "types" : "std";
  } else if (subTab === "his") {
    mapped = "his";
  } else if (subTab === "types") {
    mapped = "types";
  } else if (subTab === "import") {
    mapped = "import";
  } else if (nav.subMode === "his") {
    mapped = "his";
  } else if (nav.subMode === "import") {
    mapped = "import";
  }
  return (
    <CatalogMap
      focusKeyword={nav.keyword}
      externalSubTab={mapped}
      readOnly={readOnly}
      isDelegatedSpoke={isDelegatedSpoke}
      onNavigate={onNavigate}
    />
  );
};

export default CatalogMapModule;
