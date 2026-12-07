import { UPSTREAM_COSTUMES, UPSTREAM_PROPS } from "@mehan-studio/assets-core";
import { Button, PropertyRow } from "@mehan-studio/ui";
import { Film, Mic, Plus, Sparkles, Unlock } from "lucide-react";
import { useEffect, useState } from "react";
import { type MicDspMetrics, runMicChainSelfTest } from "../audio/MicDspProcessor.js";
import { CrewProgressRail } from "../crew/CrewProgressRail.js";
import { STUDIO_COPY } from "../i18n/copy.js";
import { ProfileGrid } from "../publish/ProfileGrid.js";
import { useStudioStore } from "../store/studioStore.js";
import { BeatTimeline } from "../timeline/BeatTimeline.js";
import { StageCanvas } from "../viewport/StageCanvas.js";

const FRIENDLY_EPISODE_LABELS: Record<string, { en: string; id: string; tag: string }> = {
  "starter-nobel-jar": {
    en: "1940 Nobel Gold in Acid",
    id: "Emas Nobel di Larutan Asam",
    tag: "Cinema 3D",
  },
  "style-2-galileo-storybook": {
    en: "Galileo Gravity Drop",
    id: "Uji Gravitasi Galileo",
    tag: "Ink Storybook",
  },
  "style-3-archimedes-diorama": {
    en: "Archimedes Gold Crown",
    id: "Mahkota Emas Archimedes",
    tag: "Pixel Diorama",
  },
  "style-4-rage-whitebox": {
    en: "RAGE Physics Telemetry",
    id: "Telemetri Fisika RAGE",
    tag: "Whitebox Lab",
  },
};

export function StudioTab() {
  const locale = useStudioStore((s) => s.locale);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const loadState = useStudioStore((s) => s.loadState);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const selectedEntityId = useStudioStore((s) => s.selectedEntityId);
  const selectEntity = useStudioStore((s) => s.selectEntity);
  const patchScene = useStudioStore((s) => s.patchScene);

  const [micMetrics, setMicMetrics] = useState<MicDspMetrics | null>(null);
  const [editingBeatId, setEditingBeatId] = useState<string | null>(null);
  const [beatDraftText, setBeatDraftText] = useState("");
  const [addPropAssetId, setAddPropAssetId] = useState("gold-medal");

  useEffect(() => {
    setEditingBeatId(null);
  }, [activeSlug]);

  const t = STUDIO_COPY[locale].inspector;

  const handleTestMic = async () => {
    const metrics = await runMicChainSelfTest();
    setMicMetrics(metrics);
  };

  if (!scene) {
    return (
      <div className="mh-empty" data-testid="panel-studio-empty">
        <Film size={28} />
        <strong className="mh-h3">
          {locale === "id"
            ? "Belum ada episode yang dimuat"
            : "No active episode loaded yet"}
        </strong>
        <p className="mh-muted">
          {locale === "id"
            ? "Muat 4 sampel film animasi bawaan atau mulai cerita 3D baru dalam 1 klik."
            : "Load the 4 built-in showcase films or create a new 3D short in one click."}
        </p>
        <div className="mh-row" style={{ justifyContent: "center", marginTop: 6 }}>
          <Button variant="secondary" size="sm" onClick={() => void loadState()}>
            <Sparkles size={14} />
            <span>{locale === "id" ? "Muat Sampel Bawaan" : "Load Sample Films"}</span>
          </Button>
          <Button variant="primary" size="sm" onClick={() => setNewFilmOpen(true)}>
            <Plus size={14} />
            <span>{locale === "id" ? "Buat Film Baru" : "Create New Film"}</span>
          </Button>
        </div>
      </div>
    );
  }

  const selectedActor = scene.cast.find((a) => a.id === selectedEntityId) ?? scene.cast[0];

  const handleAddCatalogProp = async () => {
    const count = scene.props.length + 1;
    const newId = `prop-${count}`;
    const nextProps = [
      ...scene.props,
      {
        id: newId,
        source: { type: "catalog" as const, assetId: addPropAssetId },
        placement: {
          mode: "ground" as const,
          x: Number((((count % 3) - 1) * 0.85).toFixed(2)),
          z: -1.35,
          yawDeg: 12,
        },
        scale: 1,
      },
    ];
    await patchScene([{ path: "props", value: nextProps }]);
  };

  const handleAddBeat = async () => {
    const nextIdx = scene.beats.length + 1;
    const nextId = `b${String(nextIdx).padStart(2, "0")}`;
    const defaultSpeaker = scene.cast[0] ? `actor:${scene.cast[0].id}` : "narrator";
    const nextBeats = [
      ...scene.beats,
      {
        id: nextId,
        speaker: defaultSpeaker,
        rawScript:
          locale === "id"
            ? "Satu fakta kunci mengubah seluruh eksperimen dalam hitungan detik."
            : "One decisive physical measurement changes the entire experiment in seconds.",
        actions: [],
        sfxCues: [],
      },
    ];
    await patchScene([{ path: "beats", value: nextBeats }]);
  };

  return (
    <div className="mh-stack" style={{ gap: 12 }} data-testid="panel-studio">
      {/* 1-Click Sample Film Switcher Bar (instant discovery across all 4 StylePacks!) */}
      <div
        className="mh-card"
        style={{
          padding: "10px 14px",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
        data-testid="showcase-episode-strip"
      >
        <div className="mh-row" style={{ gap: 6, minWidth: 0 }}>
          <span className="mh-label" style={{ marginRight: 4 }}>
            {STUDIO_COPY[locale].topbar.showcaseLabel}:
          </span>
          {episodes.map((slug) => {
            const active = slug === activeSlug;
            const meta = FRIENDLY_EPISODE_LABELS[slug];
            const label = meta ? (locale === "id" ? meta.id : meta.en) : slug;
            return (
              <button
                key={slug}
                type="button"
                className={`mh-btn mh-btn-sm ${active ? "mh-btn-secondary" : "mh-btn-ghost"}`}
                style={
                  active
                    ? {
                        boxShadow: "0 0 0 1.5px var(--mh-accent), var(--mh-shadow-raised)",
                        color: "var(--mh-accent-text)",
                      }
                    : undefined
                }
                onClick={() => {
                  if (!active) void loadState(slug);
                }}
                data-testid={`quick-episode-${slug}`}
              >
                <span>{label}</span>
                {meta ? (
                  <span className="mh-badge mh-badge-accent" style={{ fontSize: 10.5, padding: "1px 6px" }}>
                    {meta.tag}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mh-workspace">
        {/* Left Pane: Cast, Costume Picker, Stage Props & $0 Studio Mic DSP */}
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

            {selectedActor ? (
              <PropertyRow label={locale === "id" ? "Kostum" : "Outfit"}>
                <select
                  className="mh-select"
                  style={{ height: 30, fontSize: 12, width: "100%" }}
                  aria-label="Actor outfit"
                  value={selectedActor.costumeId}
                  onChange={(e) => {
                    const idx = scene.cast.findIndex((c) => c.id === selectedActor.id);
                    if (idx >= 0) {
                      void patchScene([
                        { path: `cast.${idx}.costumeId`, value: e.target.value },
                      ]);
                    }
                  }}
                  data-testid="actor-costume-select"
                >
                  {UPSTREAM_COSTUMES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {locale === "id" ? c.titleId : c.titleEn}
                    </option>
                  ))}
                </select>
              </PropertyRow>
            ) : null}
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

            <div className="mh-row" style={{ gap: 6, marginTop: 2 }}>
              <select
                className="mh-select"
                style={{ flex: "1 1 110px", minWidth: 0, height: 30, fontSize: 12 }}
                aria-label="Catalog prop to add"
                value={addPropAssetId}
                onChange={(e) => setAddPropAssetId(e.target.value)}
                data-testid="add-prop-select"
              >
                {UPSTREAM_PROPS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {locale === "id" ? p.titleId : p.titleEn}
                  </option>
                ))}
              </select>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleAddCatalogProp()}
                data-testid="add-prop-btn"
              >
                <Plus size={13} />
              </Button>
            </div>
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
              <Mic size={14} />
              <span>{t.testMicDsp}</span>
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
        <main
          className="mh-ws-main ms-ws-stage-first"
          style={{ minWidth: 0, padding: 14, gap: 10 }}
        >
          <CrewProgressRail />
          <StageCanvas />
          <BeatTimeline />
        </main>

        {/* Right Pane: Live Editable Script Beats, Camera & Locked Paths, Profile Grid Simulator */}
        <aside className="mh-ws-pane is-end" style={{ minWidth: 0 }}>
          <div className="mh-between">
            <strong className="mh-h3">{t.scriptBeatsHeading}</strong>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void handleAddBeat()}
              data-testid="add-beat-btn"
            >
              <Plus size={13} />
              <span>{locale === "id" ? "Beat" : "Beat"}</span>
            </Button>
          </div>

          <div className="mh-stack" style={{ gap: 8 }}>
            {scene.beats.map((beat, bIdx) => {
              const isEditing = editingBeatId === beat.id;
              return (
                <div key={beat.id} className="mh-tray mh-stack" style={{ gap: 6 }}>
                  <div className="mh-between">
                    <span className="mh-badge mh-badge-accent mh-mono">{beat.id}</span>
                    <span className="mh-mono mh-muted">{beat.speaker}</span>
                  </div>

                  {isEditing ? (
                    <div className="mh-stack" style={{ gap: 6 }}>
                      <textarea
                        className="mh-textarea"
                        style={{ minHeight: 68, fontSize: 12.5 }}
                        value={beatDraftText}
                        onChange={(e) => setBeatDraftText(e.target.value)}
                        data-testid={`edit-beat-textarea-${beat.id}`}
                      />
                      <div className="mh-between">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setEditingBeatId(null)}
                        >
                          {locale === "id" ? "Batal" : "Cancel"}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={async () => {
                            if (beatDraftText.trim()) {
                              await patchScene([
                                {
                                  path: `beats.${bIdx}.rawScript`,
                                  value: beatDraftText.trim(),
                                },
                              ]);
                            }
                            setEditingBeatId(null);
                          }}
                          data-testid={`save-beat-btn-${beat.id}`}
                        >
                          {locale === "id" ? "Simpan" : "Apply"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingBeatId(beat.id);
                        setBeatDraftText(beat.rawScript);
                      }}
                      title={
                        locale === "id"
                          ? "Klik untuk mengedit naskah & teks layar"
                          : "Click to edit script & dual-token captions"
                      }
                      style={{
                        border: 0,
                        background: "transparent",
                        padding: 0,
                        textAlign: "left",
                        cursor: "pointer",
                        fontSize: 12.5,
                        lineHeight: 1.44,
                        overflowWrap: "anywhere",
                      }}
                      data-testid={`beat-script-trigger-${beat.id}`}
                    >
                      {beat.rawScript}
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <hr className="mh-divider" />

          <div className="mh-stack" style={{ gap: 6 }}>
            <div className="mh-between">
              <span className="mh-label">{t.lockedPathsHeading}</span>
              {scene.userLockedPaths.length > 0 ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void patchScene([{ path: "userLockedPaths", value: [] }], { unlock: true })
                  }
                >
                  <Unlock size={12} />
                </Button>
              ) : null}
            </div>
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
    </div>
  );
}
