import { resolveEffectiveSceneActs } from "@mehan-studio/schema";
import {
  AspectRatioGlyph,
  Button,
  ChoiceTiles,
  IconButton,
  Kbd,
  Slider,
} from "@mehan-studio/ui";
import { Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { useEffect } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { useStudioStore } from "../store/studioStore.js";
import { a11y } from "../i18n/a11yCopy.js";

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

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.code !== "Space") return;
      const el = ev.target as HTMLElement | null;
      if (
        el?.closest(
          'input, textarea, select, button, [role="combobox"], [role="listbox"], [role="slider"], [role="radio"]',
        )
      ) {
        return;
      }
      ev.preventDefault();
      const cur = useStudioStore.getState().isPlaying;
      useStudioStore.getState().setIsPlaying(!cur);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const resolvedActs = scene ? resolveEffectiveSceneActs(scene, wordMap ?? undefined) : [];
  const beatToActIndex = new Map<string, number>();
  for (const act of resolvedActs) {
    for (const bid of act.beatIds) {
      beatToActIndex.set(bid, act.index + 1);
    }
  }

  return (
    <div
      style={{ flex: "none", display: "flex", flexDirection: "column", gap: 8 }}
      data-testid="beat-timeline"
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
          <Button
            variant="primary"
            size="sm"
            onClick={() => setIsPlaying(!isPlaying)}
            data-testid="play-pause-btn"
          >
            {isPlaying ? <Pause size={13} /> : <Play size={13} />}
            <span>{isPlaying ? t.pause : t.play}</span>
          </Button>

          <IconButton
            raised
            ariaLabel={audioMuted ? "Unmute stage audio" : "Mute stage audio"}
            onClick={() => setAudioMuted(!audioMuted)}
            data-testid="toggle-audio-mute-btn"
          >
            {audioMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
          </IconButton>

          <IconButton
            raised
            ariaLabel={t.undo}
            onClick={() => void undo()}
            disabled={!canUndo}
            data-testid="undo-btn"
          >
            <RotateCcw size={14} />
          </IconButton>

          <IconButton
            raised
            ariaLabel={t.redo}
            onClick={() => void redo()}
            disabled={!canRedo}
            data-testid="redo-btn"
          >
            <RotateCw size={14} />
          </IconButton>

          <span className="ms-badge ms-mono" data-testid="history-cursor-badge">
            {historyMeta.cursor}/{historyMeta.count}
          </span>
        </div>

        {scene ? (
          <ChoiceTiles<"9:16" | "16:9" | "1:1">
            ariaLabel={a11y("Canvas Format")}
            columns={3}
            inline
            value={scene.canvasFormat}
            testIdPrefix="format"
            onChange={(fmt) => void patchScene([{ path: "canvasFormat", value: fmt }])}
            items={[
              { value: "9:16", label: "9:16", glyph: <AspectRatioGlyph ratio="9:16" /> },
              { value: "16:9", label: "16:9", glyph: <AspectRatioGlyph ratio="16:9" /> },
              { value: "1:1", label: "1:1", glyph: <AspectRatioGlyph ratio="1:1" /> },
            ]}
          />
        ) : null}
      </div>

      {/* Tactile Porcelain Recessed-Well + 3D Ceramic Dome Scrubber */}
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span className="ms-mono" style={{ fontSize: 12, color: "var(--mds-ink-2)", minWidth: 88 }}>
          {playheadSec.toFixed(2)}s / {totalSec.toFixed(2)}s
        </span>
        <div style={{ flex: "1 1 140px", minWidth: 0 }}>
          <Slider
            ariaLabel={a11y("Timeline Scrub")}
            min={0}
            max={totalSec}
            step={1 / 60}
            value={Math.min(totalSec, playheadSec)}
            onChange={(nextSec) => {
              setIsPlaying(false);
              setPlayheadSec(nextSec);
            }}
            testId="timeline-scrub-input"
          />
        </div>
        <Kbd className="ms-hide-mobile">Space</Kbd>
      </div>

      {/* Scene-Aware Beat Segment Track */}
      {wordMap && wordMap.beats.length > 0 ? (
        <div
          style={{
            display: "flex",
            gap: 4,
            width: "100%",
            overflowX: "auto",
            scrollbarWidth: "none",
          }}
        >
          {wordMap.beats.map((b) => {
            const dur = Math.max(0.2, b.endSec - b.startSec);
            const active = playheadSec >= b.startSec && playheadSec <= b.endSec;
            const actNum = resolvedActs.length > 1 ? beatToActIndex.get(b.beatId) : undefined;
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
                  minWidth: 46,
                  flexShrink: 0,
                  height: 26,
                  border: 0,
                  borderRadius: "var(--mds-r-sm)",
                  padding: "0 8px",
                  cursor: "pointer",
                  textAlign: "left",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  fontSize: 11,
                  fontWeight: 650,
                  background: active ? "var(--mds-primary-soft)" : "var(--mds-well)",
                  color: active ? "var(--mds-primary-text)" : "var(--mds-ink-2)",
                  boxShadow: active
                    ? "inset 0 0 0 1.5px var(--mds-primary-line)"
                    : "var(--mds-shadow-well)",
                }}
                title={`${actNum ? `Scene ${actNum} · ` : ""}${b.beatId}`}
                data-testid={`beat-pill-${b.beatId}`}
              >
                {actNum ? `S${actNum}·` : ""}
                {b.beatId}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
