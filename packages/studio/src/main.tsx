import "@mehan-studio/ui/vendor/fonts.css";
import "@mehan-studio/ui/vendor/design-system.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.js";
import { adoptTurboPairingAtBoot } from "./security/turboClient.js";

// A Turbo pairing link carries its key in the URL fragment: take it and clear the address bar
// before anything else runs.
adoptTurboPairingAtBoot();

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root mount element in index.html");
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
