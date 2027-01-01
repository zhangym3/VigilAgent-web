import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/theme.css";
import "./design-system/tokens.css";
import "./design-system/shell-v5.css";

// Automatically reload once when a browser hits a stale lazy-loaded chunk hash after deploy.
window.addEventListener("vite:preloadError", (event) => {
  event.preventDefault();
  try {
    const key = "va_chunk_reload_at";
    const last = Number(sessionStorage.getItem(key) || "0");
    const now = Date.now();
    if (now - last > 15000) {
      sessionStorage.setItem(key, String(now));
      window.location.reload();
    }
  } catch {
    window.location.reload();
  }
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
