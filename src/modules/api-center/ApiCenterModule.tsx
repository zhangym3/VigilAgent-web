import React, { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import { NavTarget } from "../../shell/moduleRegistry";
import { ApiCatalogTab } from "./ApiCatalogTab";
import { ApiDebuggerTab, DebugTarget } from "./ApiDebuggerTab";
import { ApiDocsTab } from "./ApiDocsTab";
import { ApiLogsTab } from "./ApiLogsTab";
import { ApiOverviewTab } from "./ApiOverviewTab";
import { ApiSystemsTab } from "./ApiSystemsTab";
import { ApiCategoryMeta, ApiEndpointItem, ApiLogDetail, ApiOverviewResp } from "./apiCenterTypes";

export const ApiCenterModule: React.FC<{
  subTab: string;
  onNavigate: (target: NavTarget) => void;
}> = ({ subTab, onNavigate }) => {
  const [hours, setHours] = useState(24);
  const [overview, setOverview] = useState<ApiOverviewResp | null>(null);
  const [categories, setCategories] = useState<ApiCategoryMeta[]>([]);
  const [loadingOv, setLoadingOv] = useState(false);

  // Cross-tab context state
  const [catalogCategory, setCatalogCategory] = useState("");
  const [logEndpointKey, setLogEndpointKey] = useState("");
  const [logOnlyFailed, setLogOnlyFailed] = useState(false);
  const [debugTarget, setDebugTarget] = useState<DebugTarget | null>(null);

  const loadOverview = useCallback(async () => {
    setLoadingOv(true);
    try {
      const ov = await apiFetch<ApiOverviewResp>(`/api/v1/api-center/overview?hours=${hours}`);
      setOverview(ov);
      if (Array.isArray(ov.categories) && ov.categories.length > 0) {
        setCategories(ov.categories);
      }
    } catch {
      try {
        const cats = await apiFetch<{ categories: ApiCategoryMeta[] }>("/api/v1/api-center/categories");
        if (Array.isArray(cats.categories)) setCategories(cats.categories);
      } catch {
        // ignore offline fallback
      }
    } finally {
      setLoadingOv(false);
    }
  }, [hours]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSelectCategory = (catCode: string) => {
    setCatalogCategory(catCode);
    onNavigate({ tab: "api_center", subTab: "catalog" });
  };

  const handleInspectEndpointLogs = (epKey: string, onlyFailed = false) => {
    setLogEndpointKey(epKey);
    setLogOnlyFailed(onlyFailed);
    onNavigate({ tab: "api_center", subTab: "logs" });
  };

  const handleJumpToDebugFromEndpoint = (ep: ApiEndpointItem) => {
    const sampleStr = ep.sample_request
      ? typeof ep.sample_request === "string"
        ? ep.sample_request
        : JSON.stringify(ep.sample_request, null, 2)
      : ep.method === "GET"
      ? ""
      : "{}";
    setDebugTarget({
      method: ep.method,
      path: ep.path_template,
      contentType: ep.protocol === "xml_json" && sampleStr.trim().startsWith("<") ? "application/xml" : "application/json",
      body: sampleStr,
      label: ep.display_name
    });
    onNavigate({ tab: "api_center", subTab: "debugger" });
  };

  const handleReplayFromLog = (log: ApiLogDetail) => {
    const body = log.request_summary || "";
    const basePath = log.raw_path || "/";
    const query = (log.query || "").trim();
    const fullPath = query && !basePath.includes("?") ? `${basePath}?${query}` : basePath;
    setDebugTarget({
      method: log.method || "POST",
      path: fullPath,
      contentType: body.trim().startsWith("<") ? "application/xml" : "application/json",
      body
    });
    onNavigate({ tab: "api_center", subTab: "debugger" });
  };

  if (subTab === "catalog") {
    return (
      <ApiCatalogTab
        categories={categories}
        initialCategory={catalogCategory}
        onJumpToLogs={(epKey) => handleInspectEndpointLogs(epKey, false)}
        onJumpToDebug={handleJumpToDebugFromEndpoint}
        onJumpToSystems={() => onNavigate({ tab: "api_center", subTab: "systems" })}
        onChanged={() => void loadOverview()}
      />
    );
  }

  if (subTab === "systems") {
    return (
      <ApiSystemsTab
        onChanged={() => void loadOverview()}
        onJumpToCatalog={() => {
          setCatalogCategory("");
          onNavigate({ tab: "api_center", subTab: "catalog" });
        }}
      />
    );
  }

  if (subTab === "logs") {
    return (
      <ApiLogsTab
        categories={categories}
        initialEndpointKey={logEndpointKey}
        initialOnlyFailed={logOnlyFailed}
        onReplayToDebugger={handleReplayFromLog}
      />
    );
  }

  if (subTab === "debugger") {
    return <ApiDebuggerTab initialTarget={debugTarget} />;
  }

  if (subTab === "docs") {
    return <ApiDocsTab categories={categories} />;
  }

  return (
    <ApiOverviewTab
      data={overview}
      hours={hours}
      loading={loadingOv}
      onChangeHours={setHours}
      onRefresh={() => void loadOverview()}
      onSelectCategory={handleSelectCategory}
      onInspectEndpointLogs={handleInspectEndpointLogs}
    />
  );
};

export default ApiCenterModule;
