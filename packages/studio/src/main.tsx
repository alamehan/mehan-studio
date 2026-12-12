import "@mehan-studio/ui/vendor/fonts.css";
import "@mehan-studio/ui/vendor/design-system.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { isStaticWebStudioMode } from "./security/studioRpcClient.js";
import { adoptTurboPairingAtBoot } from "./security/turboClient.js";

// A Turbo pairing link carries its key in the URL fragment: take it and clear the address bar
// before anything else runs.
adoptTurboPairingAtBoot();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root mount element in index.html");
}

// The static site is an installable app that works offline (the service worker is written by
// scripts/build-web.ts). Registered after load so it never competes with the first paint;
// automated browsers skip it unless the URL asks for it (`?pwa`). The dev server has no worker
// file, so registering there just fails quietly.
if (
  isStaticWebStudioMode &&
  "serviceWorker" in navigator &&
  (!navigator.webdriver || new URLSearchParams(window.location.search).has("pwa"))
) {
  window.addEventListener("load", () => {
    setTimeout(() => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    }, 2500);
  });
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
