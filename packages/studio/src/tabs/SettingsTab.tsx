import { Cpu, Lock, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";
import type { PhononWorkerResponse } from "../workers/phonon.worker.js";

export function SettingsTab() {
  const locale = useStudioStore((s) => s.locale);
  const agyStatus = useStudioStore((s) => s.agyStatus);
  const [workerProbe, setWorkerProbe] = useState<PhononWorkerResponse["capabilities"] | null>(
    null,
  );

  useEffect(() => {
    try {
      const worker = new Worker(new URL("../workers/phonon.worker.ts", import.meta.url), {
        type: "module",
      });
      worker.onmessage = (ev: MessageEvent<PhononWorkerResponse>) => {
        if (ev.data.capabilities) {
          setWorkerProbe(ev.data.capabilities);
        }
        worker.terminate();
      };
      worker.postMessage({ id: "probe-1", type: "probe" });
      return () => worker.terminate();
    } catch {
      return undefined;
    }
  }, []);

  const t = STUDIO_COPY[locale].settings;
  const isolated = typeof window !== "undefined" && Boolean(window.crossOriginIsolated);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }} data-testid="panel-settings">
      <div className="ms-page-head">
        <div>
          <h2>{t.heading}</h2>
          <p>{t.subtitle}</p>
        </div>
      </div>

      <div className="ms-grid-3">
        <div className="ms-panel" style={{ padding: 18, gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Lock size={16} style={{ color: "var(--mds-success)" }} />
            <strong style={{ fontSize: 15.5, fontWeight: 750 }}>{t.securityCardTitle}</strong>
          </div>
          <p className="ms-help" style={{ margin: 0 }}>
            {t.securityCardDesc}
          </p>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <span className="ms-badge is-success">{t.localhostOk}</span>
            <span className={`ms-badge ${isolated ? "is-success" : "is-warning"}`}>
              {t.isolatedOk}
            </span>
          </div>
          <details className="ms-details">
            <summary>{t.technicalDetailsLabel}</summary>
            <div className="ms-mono ms-help">
              127.0.0.1 Loopback · Closure X-Studio-Token · COOP/COEP:{" "}
              {isolated ? "enabled" : "static-mode"}
            </div>
          </details>
        </div>

        <div className="ms-panel" style={{ padding: 18, gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Cpu size={16} style={{ color: "var(--mds-primary-text)" }} />
            <strong style={{ fontSize: 15.5, fontWeight: 750 }}>{t.runtimeCardTitle}</strong>
          </div>
          <p className="ms-help" style={{ margin: 0 }}>
            {t.runtimeCardDesc}
          </p>
          <div>
            <span className="ms-badge is-primary">
              {agyStatus.connected
                ? locale === "id"
                  ? "Terhubung ke Antigravity"
                  : "Antigravity Live Bridge"
                : locale === "id"
                  ? "Mode Mandiri Lokal"
                  : "Local Standalone Mode"}
            </span>
          </div>
          {workerProbe ? (
            <details className="ms-details">
              <summary>{t.technicalDetailsLabel}</summary>
              <div className="ms-mono ms-help">
                Worker: {workerProbe.activeBackend} · {workerProbe.modelId}
              </div>
            </details>
          ) : null}
        </div>

        <div className="ms-panel" style={{ padding: 18, gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={16} style={{ color: "var(--mds-success)" }} />
            <strong style={{ fontSize: 15.5, fontWeight: 750 }}>{t.voiceFirewallTitle}</strong>
          </div>
          <p className="ms-help" style={{ margin: 0 }}>
            {t.voiceFirewallDesc}
          </p>
          <div>
            <span className="ms-badge is-success">{t.commercialSafeOk}</span>
          </div>
          <details className="ms-details">
            <summary>{t.technicalDetailsLabel}</summary>
            <div className="ms-mono ms-help">
              Allowed: MIT · Apache-2.0 · CC0-1.0 · Cleanroom (CC-BY-NC blocked)
            </div>
          </details>
        </div>
      </div>
    </div>
  );
}
