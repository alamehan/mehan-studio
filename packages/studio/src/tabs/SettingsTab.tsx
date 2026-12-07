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
    <div className="mh-stack" data-testid="panel-settings">
      <div>
        <h2 className="mh-h2">{t.heading}</h2>
        <p className="mh-muted">{t.subtitle}</p>
      </div>

      <div className="mh-grid-3">
        <div className="mh-card mh-stack" style={{ gap: 8 }}>
          <strong className="mh-h3">{t.securityCardTitle}</strong>
          <span className="mh-badge mh-badge-success">{t.localhostOk}</span>
          <span className={`mh-badge ${isolated ? "mh-badge-success" : "mh-badge-warning"}`}>
            {t.isolatedOk}
          </span>
        </div>

        <div className="mh-card mh-stack" style={{ gap: 8 }}>
          <strong className="mh-h3">{t.runtimeCardTitle}</strong>
          <span className="mh-badge mh-badge-info">
            {agyStatus.connected ? "Antigravity Live Bridge" : "Standalone File Queue"}
          </span>
          {workerProbe ? (
            <span className="mh-mono mh-muted">
              Worker: {workerProbe.activeBackend} · {workerProbe.modelId}
            </span>
          ) : null}
        </div>

        <div className="mh-card mh-stack" style={{ gap: 8 }}>
          <strong className="mh-h3">{t.voiceFirewallTitle}</strong>
          <span className="mh-badge mh-badge-success">{t.commercialSafeOk}</span>
        </div>
      </div>
    </div>
  );
}
