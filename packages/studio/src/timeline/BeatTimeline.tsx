import { Button, Segmented } from "@mehan-studio/ui";
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useEffect } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";

export function BeatTimeline() {
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const isPlaying = useStudioStore((s) => s.isPlaying);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const audioMuted = useStudioStore((s) => s.audioMuted);
  const setAudioMuted = useStudioStore((s) => s.setAudioMuted);
  const historyMeta = useStudioStore((s) => s.historyMeta);
  const undo = useStudioStore((s) => s.undo);
  const redo = useStudioStore((s) => s.redo);
  const patchScene = useStudioStore((s) => s.patchScene);

  const t = STUDIO_COPY[locale].timeline;
  const totalSec = Math.max(0.5, wordMap?.totalDurationSec ?? 8);

  const canUndo = historyMeta.cursor > 1;
  const canRedo = historyMeta.cursor < historyMeta.count;

  // Spacebar Play/Pause shortcut when not typing in inputs/textareas
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.code !== "Space") return;
      const tag = (ev.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      ev.preventDefault();
      const cur = useStudioStore.getState().isPlaying;
      useStudioStore.getState().setIsPlaying(!cur);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="mh-tray mh-stack" style={{ gap: 10 }} data-testid="beat-timeline">
      <div className="mh-between">
        <div className="mh-row" style={{ gap: 6 }}>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setIsPlaying(!isPlaying)}
            data-testid="play-pause-btn"
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            <span>{isPlaying ? t.pause : t.play}</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            aria-label={audioMuted ? "Unmute stage audio" : "Mute stage audio"}
            title={audioMuted ? "Unmute stage audio" : "Mute stage audio"}
            onClick={() => setAudioMuted(!audioMuted)}
            data-testid="toggle-audio-mute-btn"
          >
            {audioMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </Button>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void undo()}
            disabled={!canUndo}
            data-testid="undo-btn"
          >
            <RotateCcw size={13} />
            <span>{t.undo}</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void redo()}
            disabled={!canRedo}
            data-testid="redo-btn"
          >
            <RotateCw size={13} />
            <span>{t.redo}</span>
          </Button>
          <span className="mh-badge mh-mono" data-testid="history-cursor-badge">
            {historyMeta.cursor}/{historyMeta.count}
          </span>
        </div>

        <div className="mh-row">
          {scene ? (
            <>
              <Segmented
                ariaLabel="Duration Mode"
                value={scene.durationMode}
                testIdPrefix="duration"
                onChange={(mode) => void patchScene([{ path: "durationMode", value: mode }])}
                options={[
                  { value: "test8s", label: t.duration8s },
                  { value: "short15s", label: t.duration15s },
                  { value: "standard", label: t.durationStd },
                ]}
              />
              <Segmented
                ariaLabel="Canvas Format"
                value={scene.canvasFormat}
                testIdPrefix="format"
                onChange={(fmt) => void patchScene([{ path: "canvasFormat", value: fmt }])}
                options={[
                  { value: "9:16", label: "9:16" },
                  { value: "16:9", label: "16:9" },
                  { value: "1:1", label: "1:1" },
                ]}
              />
            </>
          ) : null}
        </div>
      </div>

      {/* Tactile Mehan Recessed-Well + 3D Dome Scrubber */}
      <div className="mh-row" style={{ gap: 10 }}>
        <span className="mh-mono" style={{ minWidth: 88 }}>
          {playheadSec.toFixed(2)}s / {totalSec.toFixed(2)}s
        </span>
        <input
          type="range"
          className="mh-range"
          min={0}
          max={totalSec}
          step={1 / 60}
          value={Math.min(totalSec, playheadSec)}
          onChange={(e) => {
            setIsPlaying(false);
            setPlayheadSec(Number(e.target.value));
          }}
          style={{ flex: "1 1 140px", minWidth: 0 }}
          aria-label="Timeline Scrub"
          data-testid="timeline-scrub-input"
        />
        <span className="mh-kbd ms-hide-mobile">Space</span>
      </div>

      {/* Beat Segment Track */}
      {wordMap && wordMap.beats.length > 0 ? (
        <div
          style={{
            display: "flex",
            gap: 4,
            width: "100%",
            overflow: "hidden",
          }}
        >
          {wordMap.beats.map((b) => {
            const dur = Math.max(0.2, b.endSec - b.startSec);
            const active = playheadSec >= b.startSec && playheadSec <= b.endSec;
            return (
              <button
                key={b.beatId}
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setPlayheadSec(b.startSec + 0.02);
                }}
                style={{
                  flex: `${dur} 1 0px`,
                  minWidth: 0,
                  height: 28,
                  border: 0,
                  borderRadius: "var(--mh-r-sm)",
                  padding: "0 8px",
                  cursor: "pointer",
                  textAlign: "left",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontSize: 11.5,
                  fontWeight: 600,
                  background: active ? "var(--mh-accent-soft)" : "var(--mh-well)",
                  color: active ? "var(--mh-accent-text)" : "var(--mh-ink-2)",
                  boxShadow: active
                    ? "inset 0 0 0 1.5px var(--mh-accent)"
                    : "var(--mh-shadow-well)",
                }}
                data-testid={`beat-pill-${b.beatId}`}
              >
                {b.beatId} · {b.words.length}w
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
