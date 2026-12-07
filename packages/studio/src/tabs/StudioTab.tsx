import { Button } from "@mehan-studio/ui";
import { useState } from "react";
import { type MicDspMetrics, runMicChainSelfTest } from "../audio/MicDspProcessor.js";
import { CrewProgressRail } from "../crew/CrewProgressRail.js";
import { STUDIO_COPY } from "../i18n/copy.js";
import { ProfileGrid } from "../publish/ProfileGrid.js";
import { useStudioStore } from "../store/studioStore.js";
import { BeatTimeline } from "../timeline/BeatTimeline.js";
import { StageCanvas } from "../viewport/StageCanvas.js";

export function StudioTab() {
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const selectedEntityId = useStudioStore((s) => s.selectedEntityId);
  const selectEntity = useStudioStore((s) => s.selectEntity);

  const [micMetrics, setMicMetrics] = useState<MicDspMetrics | null>(null);
  const t = STUDIO_COPY[locale].inspector;

  const handleTestMic = async () => {
    const metrics = await runMicChainSelfTest();
    setMicMetrics(metrics);
  };

  if (!scene) {
    return (
      <div className="mh-empty">
        <strong className="mh-h3">No active episode loaded</strong>
      </div>
    );
  }

  return (
    <div className="mh-workspace" data-testid="panel-studio">
      {/* Left Pane: Cast, Stage Props & $0 Studio Mic DSP */}
      <aside className="mh-ws-pane" style={{ minWidth: 0 }}>
        <strong className="mh-h3">{t.sceneEntities}</strong>

        <div className="mh-stack" style={{ gap: 6 }}>
          <span className="mh-label">{t.castHeading}</span>
          {scene.cast.map((actor) => {
            const active = selectedEntityId === actor.id;
            return (
              <button
                key={actor.id}
                type="button"
                className={`mh-nav-item ${active ? "is-active" : ""}`}
                onClick={() => void selectEntity(actor.id)}
                data-testid={`entity-actor-${actor.id}`}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{actor.id}</span>
                <span className="mh-badge" style={{ marginLeft: "auto" }}>
                  {actor.costumeId}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mh-stack" style={{ gap: 6 }}>
          <span className="mh-label">{t.propsHeading}</span>
          {scene.props.map((prop) => {
            const active = selectedEntityId === prop.id;
            return (
              <button
                key={prop.id}
                type="button"
                className={`mh-nav-item ${active ? "is-active" : ""}`}
                onClick={() => void selectEntity(prop.id)}
                data-testid={`entity-prop-${prop.id}`}
              >
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{prop.id}</span>
                <span className="mh-badge" style={{ marginLeft: "auto" }}>
                  {prop.placement.mode}
                </span>
              </button>
            );
          })}
        </div>

        <hr className="mh-divider" />

        <div className="mh-tray mh-stack" style={{ gap: 8 }}>
          <div className="mh-between">
            <strong style={{ fontSize: 13 }}>{t.voiceMicHeading}</strong>
            <span className="mh-badge mh-badge-success">{t.micCleanBadge}</span>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleTestMic()}
            data-testid="test-mic-dsp-btn"
          >
            {t.testMicDsp}
          </Button>
          {micMetrics ? (
            <div className="mh-stack" style={{ gap: 4 }} data-testid="mic-dsp-result">
              <span className="mh-inline-msg is-success">{t.micReadyMsg}</span>
              <span className="mh-mono mh-muted">
                Out {micMetrics.outputRmsDb.toFixed(1)} dB · Peak {micMetrics.peakDb.toFixed(1)} dB
              </span>
            </div>
          ) : null}
        </div>
      </aside>

      {/* Center Main Stage: Crew Rail + 3D Stage + Timeline (promoted first on mobile <=860px) */}
      <main className="mh-ws-main ms-ws-stage-first" style={{ minWidth: 0, padding: 14, gap: 10 }}>
        <CrewProgressRail />
        <StageCanvas />
        <BeatTimeline />
      </main>

      {/* Right Pane: Script Beats, Camera & Locked Paths, Profile Grid Simulator */}
      <aside className="mh-ws-pane is-end" style={{ minWidth: 0 }}>
        <strong className="mh-h3">{t.scriptBeatsHeading}</strong>
        <div className="mh-stack" style={{ gap: 8 }}>
          {scene.beats.map((beat) => (
            <div key={beat.id} className="mh-tray mh-stack" style={{ gap: 4 }}>
              <div className="mh-between">
                <span className="mh-badge mh-badge-accent mh-mono">{beat.id}</span>
                <span className="mh-mono mh-muted">{beat.speaker}</span>
              </div>
              <p style={{ fontSize: 12.5, lineHeight: 1.42, overflowWrap: "anywhere" }}>
                {beat.rawScript}
              </p>
            </div>
          ))}
        </div>

        <hr className="mh-divider" />

        <div className="mh-stack" style={{ gap: 6 }}>
          <span className="mh-label">{t.lockedPathsHeading}</span>
          {scene.userLockedPaths.length === 0 ? (
            <p className="mh-muted" style={{ fontSize: 12 }}>
              {t.noLocks}
            </p>
          ) : (
            <div className="mh-row">
              {scene.userLockedPaths.map((lp) => (
                <span key={lp} className="mh-badge mh-badge-info mh-mono">
                  {lp}
                </span>
              ))}
            </div>
          )}
        </div>

        <hr className="mh-divider" />
        <ProfileGrid scene={scene} />
      </aside>
    </div>
  );
}
