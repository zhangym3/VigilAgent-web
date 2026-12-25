import React from "react";
import { NavTarget } from "../../shell/moduleRegistry";
import { CatalogMap } from "../../views/catalog-map/CatalogMap";

export const CatalogMapModule: React.FC<{
  subTab: string;
  nav: NavTarget;
}> = ({ subTab, nav }) => {
  const mapped: "map" | "std" | "his" | "types" | "import" =
    subTab === "std" || subTab === "his" || subTab === "types" || subTab === "import" ? subTab : "map";
  return <CatalogMap focusKeyword={nav.keyword} externalSubTab={mapped} />;
};

export default CatalogMapModule;
