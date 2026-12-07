import { UPSTREAM_COSTUMES, UPSTREAM_PROPS, UPSTREAM_STEM_PACKS } from "@mehan-studio/assets-core";
import { KOKORO_VOICES } from "@mehan-studio/pipeline/browser";
import { resolveTimeAnchor } from "@mehan-studio/schema";
import {
  Button,
  CameraShotGlyph,
  ChoiceTiles,
  EmptyState,
  PanelToggleButton,
  PropertyRow,
  Segmented,
  Select,
  Slider,
  Switch,
  Textarea,
} from "@mehan-studio/ui";
import {
  AudioLines,
  Box,
  Library,
  Mic,
  Plus,
  RefreshCw,
  Sparkles,
  Square,
  Unlock,
  User,
  Volume2,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type MicDspMetrics, runMicChainSelfTest } from "../audio/MicDspProcessor.js";
import { type ActiveMicRecordingSession, startBeatMicRecording } from "../audio/VoiceRecorder.js";
import { CrewProgressRail } from "../crew/CrewProgressRail.js";
import { STUDIO_COPY } from "../i18n/copy.js";
import { ProfileGrid } from "../publish/ProfileGrid.js";
import { useStudioStore } from "../store/studioStore.js";
import { BeatTimeline } from "../timeline/BeatTimeline.js";
import { StageCanvas } from "../viewport/StageCanvas.js";

export const FRIENDLY_EPISODE_LABELS: Record<
  string,
  { en: string; id: string; tag: string; styleId: string }
> = {
  "starter-nobel-jar": {
    en: "1940 Nobel Gold in Acid",
    id: "Emas Nobel di Larutan Asam",
    tag: "Cinema 3D",
    styleId: "cinema-3d",
  },
  "style-5-harbor-dawn": {
    en: "Harbor Dawn Lighthouse",
    id: "Fajar Pelabuhan Fresnel",
    tag: "Illustrated 2D",
    styleId: "illustrated-2d",
  },
  "style-2-galileo-storybook": {
    en: "Galileo Gravity Drop",
    id: "Uji Gravitasi Galileo",
    tag: "Storybook",
    styleId: "ink-storybook",
  },
  "style-3-archimedes-diorama": {
    en: "Archimedes Gold Crown",
    id: "Mahkota Emas Archimedes",
    tag: "Diorama",
    styleId: "pixel-diorama",
  },
  "style-4-rage-whitebox": {
    en: "RAGE Physics Telemetry",
    id: "Telemetri Fisika RAGE",
    tag: "Whitebox",
    styleId: "whitebox-lab",
  },
};

type CameraPresetShot =
  | "establishing_wide"
  | "medium_two_shot"
  | "low_angle_close_up"
  | "over_shoulder"
  | "macro_prop"
  | "isometric_telephoto";

const LIGHT_MOOD_OPTIONS = [
  { value: "daylight", en: "Daylight", id: "Siang Cerah" },
  { value: "golden_hour", en: "Golden Hour", id: "Senja Emas" },
  { value: "studio_bright", en: "Studio Bright", id: "Studio Terang" },
  { value: "tense_lab", en: "Tense Lab", id: "Lab Tegang" },
  { value: "practical_night", en: "Warm Night", id: "Malam Hangat" },
  { value: "overcast_storm", en: "Storm Sky", id: "Mendung Badai" },
  { value: "dusk", en: "Deep Dusk", id: "Petang Dalam" },
  { value: "foggy_blue", en: "Cool Mist", id: "Kabut Biru" },
  { value: "ember", en: "Warm Ember", id: "Bara Hangat" },
] as const;

export function StudioTab() {
  const locale = useStudioStore((s) => s.locale);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const loadState = useStudioStore((s) => s.loadState);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const selectedEntityId = useStudioStore((s) => s.selectedEntityId);
  const selectEntity = useStudioStore((s) => s.selectEntity);
  const patchScene = useStudioStore((s) => s.patchScene);
  const uploadRecordedBeatVoice = useStudioStore((s) => s.uploadRecordedBeatVoice);
  const synthesizeNeuralVoice = useStudioStore((s) => s.synthesizeNeuralVoice);
  const openSand3dLibrary = useStudioStore((s) => s.openSand3dLibrary);
  const showToast = useStudioStore((s) => s.showToast);

  const [micMetrics, setMicMetrics] = useState<MicDspMetrics | null>(null);
  const [editingBeatId, setEditingBeatId] = useState<string | null>(null);
  const [beatDraftText, setBeatDraftText] = useState("");
  const [addPropAssetId, setAddPropAssetId] = useState("gold-medal");
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [recordingBeatId, setRecordingBeatId] = useState<string | null>(null);
  const [voicingBeatId, setVoicingBeatId] = useState<string | null>(null);
  const activeMicRef = useRef<ActiveMicRecordingSession | null>(null);

  useEffect(() => {
    setEditingBeatId(null);
    activeMicRef.current?.cancel();
    activeMicRef.current = null;
    setRecordingBeatId(null);
  }, [activeSlug]);

  // `Ctrl+\` / `Cmd+\` Focus Cinema Stage shortcut (collapses/restores side inspectors)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        const bothOpen = !leftCollapsed && !rightCollapsed;
        setLeftCollapsed(bothOpen);
        setRightCollapsed(bothOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [leftCollapsed, rightCollapsed]);

  const t = STUDIO_COPY[locale].inspector;

  const handleTestMic = async () => {
    const metrics = await runMicChainSelfTest();
    setMicMetrics(metrics);
  };

  if (!scene) {
    return (
      <div className="ms-studio-shell">
        <EmptyState
          hero
          testId="panel-studio-empty"
          title={
            locale === "id"
              ? "Panggung 3D siap untuk cerita pertamamu"
              : "Your 3D stage is ready for its first story"
          }
          description={
            locale === "id"
              ? "Mulai film pendek 3D baru dari satu kalimat ide atau muat 4 sampel film bawaan."
              : "Start a new 3D short from one plain sentence or load the 4 built-in showcase films."
          }
          action={
            <>
              <Button variant="primary" onClick={() => setNewFilmOpen(true)}>
                <Plus size={15} />
                <span>{locale === "id" ? "Buat Film Baru" : "Create New Film"}</span>
              </Button>
              <Button variant="secondary" onClick={() => void loadState()}>
                <Sparkles size={15} />
                <span>{locale === "id" ? "Muat Sampel Bawaan" : "Load Sample Films"}</span>
              </Button>
            </>
          }
        />
      </div>
    );
  }

  const selectedActorIdx = Math.max(
    0,
    scene.cast.findIndex((a) => a.id === selectedEntityId),
  );
  const selectedActor = scene.cast[selectedActorIdx] ?? scene.cast[0];

  const selectedPropIdx = scene.props.findIndex((p) => p.id === selectedEntityId);
  const selectedProp =
    selectedPropIdx >= 0 ? scene.props[selectedPropIdx] : scene.props[0];
  const effectivePropIdx = selectedPropIdx >= 0 ? selectedPropIdx : 0;

  const activeCamIdx = (() => {
    if (!wordMap || scene.cameraTrack.length <= 1) return 0;
    let bestIdx = 0;
    let bestSec = -Infinity;
    for (let i = 0; i < scene.cameraTrack.length; i += 1) {
      const kfSec = resolveTimeAnchor(scene.cameraTrack[i]!.at, wordMap).sec;
      if (kfSec <= playheadSec + 0.05 && kfSec >= bestSec) {
        bestSec = kfSec;
        bestIdx = i;
      }
    }
    return bestIdx;
  })();

  const currentCamFraming = scene.cameraTrack[activeCamIdx]?.framing;
  const activeCameraShot: CameraPresetShot | "" =
    currentCamFraming?.kind === "preset" &&
    currentCamFraming.shot !== "top_down"
      ? currentCamFraming.shot
      : "";

  const handleSelectCameraShot = (shot: CameraPresetShot) => {
    const subjectId =
      shot === "macro_prop"
        ? (selectedProp?.id ?? scene.props[0]?.id ?? scene.cast[0]?.id ?? "subject")
        : (selectedActor?.id ?? scene.cast[0]?.id ?? scene.props[0]?.id ?? "subject");
    const fovDeg = shot === "isometric_telephoto" ? 14 : shot === "macro_prop" ? 28 : 38;
    void patchScene(
      [
        {
          path: `cameraTrack.${activeCamIdx}.framing`,
          value: {
            kind: "preset",
            shot,
            subjectId,
            orbitDeg: shot === "isometric_telephoto" ? 45 : 0,
            fovDeg,
          },
          lockPath: false,
        },
      ],
      { unlock: true },
    );
  };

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
        explode01: 0,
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
        hudOverlays: [],
        propActions: [],
        sfxCues: [],
      },
    ];
    await patchScene([{ path: "beats", value: nextBeats }]);
  };

  const gridStateClass =
    leftCollapsed && rightCollapsed
      ? "is-both-collapsed"
      : leftCollapsed
        ? "is-left-collapsed"
        : rightCollapsed
          ? "is-right-collapsed"
          : "";

  const surfaceCarrier = scene.props.find((p) => p.id !== selectedProp?.id);

  return (
    <div className="ms-studio-shell" data-testid="panel-studio">
      {/* Slim Studio Director Bar: Panel Toggles + 1-Click Film Strip + Light & Score Co-Director */}
      <div className="ms-studio-toolbar" data-testid="showcase-episode-strip">
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0, flex: "1 1 auto" }}>
          <PanelToggleButton
            side="left"
            collapsed={leftCollapsed}
            onToggle={() => setLeftCollapsed((v) => !v)}
            ariaLabel={t.toggleLeftPanel}
            testId="toggle-left-panel-btn"
          />

          <span className="ms-eyebrow ms-hide-mobile" style={{ flexShrink: 0 }}>
            {STUDIO_COPY[locale].topbar.showcaseLabel}
          </span>

          <div className="ms-film-strip">
            {episodes.map((slug) => {
              const active = slug === activeSlug;
              const meta = FRIENDLY_EPISODE_LABELS[slug];
              const label = meta ? (locale === "id" ? meta.id : meta.en) : slug;
              return (
                <button
                  key={slug}
                  type="button"
                  className={`ms-btn ms-btn-sm ${active ? "ms-btn-secondary" : "ms-btn-ghost"}`}
                  style={{
                    height: 28,
                    padding: "0 8px",
                    fontSize: 12,
                    gap: 5,
                    ...(active
                      ? {
                          background: "var(--mds-primary-soft)",
                          color: "var(--mds-primary-text)",
                          boxShadow: "inset 0 0 0 1.5px var(--mds-primary-line)",
                        }
                      : {}),
                  }}
                  onClick={() => {
                    if (!active) void loadState(slug);
                  }}
                  data-testid={`quick-episode-${slug}`}
                >
                  <span>{label}</span>
                  {meta ? (
                    <span
                      className={`ms-badge ${active ? "is-primary" : ""}`}
                      style={{ fontSize: 10, padding: "0 6px", minHeight: 18 }}
                    >
                      {meta.tag}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <div
            className="ms-hide-mobile"
            style={{ display: "flex", alignItems: "center", gap: 5, width: 142 }}
          >
            <span className="ms-eyebrow">{t.lightMoodLabel}</span>
            <Select
              compact
              ariaLabel={t.lightMoodLabel}
              value={scene.environment.lightMood}
              onChange={(mood) =>
                void patchScene([{ path: "environment.lightMood", value: mood }])
              }
              options={LIGHT_MOOD_OPTIONS.map((m) => ({
                value: m.value,
                label: locale === "id" ? m.id : m.en,
              }))}
              testId="studio-light-mood-select"
            />
          </div>

          <div
            className="ms-hide-mobile"
            style={{ display: "flex", alignItems: "center", gap: 5, width: 160 }}
          >
            <span className="ms-eyebrow">{t.musicScoreLabel}</span>
            <Select
              compact
              ariaLabel={t.musicScoreLabel}
              value={scene.music.stemPackId}
              onChange={(stemId) =>
                void patchScene([{ path: "music.stemPackId", value: stemId }])
              }
              options={UPSTREAM_STEM_PACKS.map((sp) => ({
                value: sp.id,
                label: locale === "id" ? sp.titleId : sp.titleEn,
              }))}
              testId="studio-music-stem-select"
            />
          </div>

          <PanelToggleButton
            side="right"
            collapsed={rightCollapsed}
            onToggle={() => setRightCollapsed((v) => !v)}
            ariaLabel={t.toggleRightPanel}
            testId="toggle-right-panel-btn"
          />
        </div>
      </div>

      {/* 3-Pane 100dvh Workspace Grid */}
      <div className={`ms-studio-grid ${gridStateClass}`.trim()}>
        {/* Left Pane: Cast, Active Prop Co-Director & Studio Mic */}
        {!leftCollapsed ? (
          <aside className="ms-panel">
            <div className="ms-panel-head">
              <span className="ms-panel-title">{t.sceneEntities}</span>
              <span className="ms-badge ms-mono">
                {scene.cast.length + scene.props.length}
              </span>
            </div>

            <div className="ms-scroll-body">
              {/* Cast Section */}
              <div className="ms-field">
                <span className="ms-eyebrow">{t.castHeading}</span>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  {scene.cast.map((actor) => {
                    const active = selectedEntityId === actor.id;
                    return (
                      <button
                        key={actor.id}
                        type="button"
                        className={`ms-entity-row ${active ? "is-active" : ""}`}
                        onClick={() => void selectEntity(actor.id)}
                        data-testid={`entity-actor-${actor.id}`}
                      >
                        <User size={13} />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                          {actor.id}
                        </span>
                        <span className="ms-badge" style={{ marginLeft: "auto" }}>
                          {actor.costumeId}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedActor ? (
                  <div className="ms-tray-group" style={{ marginTop: 4 }}>
                    <PropertyRow label={t.outfitLabel}>
                      <Select
                        compact
                        ariaLabel="Actor outfit"
                        value={selectedActor.costumeId}
                        onChange={(nextCostume) => {
                          void patchScene([
                            {
                              path: `cast.${selectedActorIdx}.costumeId`,
                              value: nextCostume,
                            },
                          ]);
                        }}
                        options={UPSTREAM_COSTUMES.map((c) => ({
                          value: c.id,
                          label: locale === "id" ? c.titleId : c.titleEn,
                        }))}
                        testId="actor-costume-select"
                      />
                    </PropertyRow>

                    <PropertyRow label={t.voiceActorLabel}>
                      <Select
                        compact
                        ariaLabel="Actor neural voice"
                        value={(selectedActor.voiceProfileId as string | undefined) ?? "bm_george"}
                        onChange={(nextVoice) => {
                          void patchScene([
                            {
                              path: `cast.${selectedActorIdx}.voiceProfileId`,
                              value: nextVoice,
                            },
                          ]);
                        }}
                        options={KOKORO_VOICES.map((v) => ({
                          value: v.id,
                          label: locale === "id" ? v.labelId : v.labelEn,
                        }))}
                        testId="actor-voice-select"
                      />
                    </PropertyRow>

                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span className="ms-label">{t.buildLabel}</span>
                      <Segmented<"slim" | "regular" | "stocky">
                        ariaLabel={t.buildLabel}
                        value={selectedActor.bodyBuild ?? "regular"}
                        onChange={(nextBuild) => {
                          void patchScene([
                            {
                              path: `cast.${selectedActorIdx}.bodyBuild`,
                              value: nextBuild,
                            },
                          ]);
                        }}
                        options={[
                          { value: "slim", label: t.builds.slim },
                          { value: "regular", label: t.builds.regular },
                          { value: "stocky", label: t.builds.stocky },
                        ]}
                      />
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="ms-section-divider" />

              {/* Stage Props & Prop Co-Director */}
              <div className="ms-field">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <span className="ms-eyebrow">{t.propsHeading}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openSand3dLibrary(null)}
                    data-testid="open-sand3d-library-btn"
                  >
                    <Library size={12} />
                    <span>{locale === "id" ? "100K 3D" : "100K 3D"}</span>
                  </Button>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  {scene.props.map((prop) => {
                    const active = selectedEntityId === prop.id;
                    const isSand3d = prop.source.type === "sand3d";
                    return (
                      <button
                        key={prop.id}
                        type="button"
                        className={`ms-entity-row ${active ? "is-active" : ""}`}
                        onClick={() => void selectEntity(prop.id)}
                        data-testid={`entity-prop-${prop.id}`}
                      >
                        <Box size={13} />
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                          {prop.id}
                        </span>
                        {isSand3d ? (
                          <span className="ms-badge is-primary" style={{ marginLeft: "auto" }}>
                            Sand3D
                          </span>
                        ) : (
                          <span className="ms-badge" style={{ marginLeft: "auto" }}>
                            {prop.placement.mode}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 4 }}>
                  <div style={{ flex: "1 1 0", minWidth: 0 }}>
                    <Select
                      compact
                      ariaLabel="Catalog prop to add"
                      value={addPropAssetId}
                      onChange={setAddPropAssetId}
                      options={UPSTREAM_PROPS.map((p) => ({
                        value: p.id,
                        label: locale === "id" ? p.titleId : p.titleEn,
                      }))}
                      testId="add-prop-select"
                    />
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => void handleAddCatalogProp()}
                    aria-label="Add prop"
                    data-testid="add-prop-btn"
                  >
                    <Plus size={14} />
                  </Button>
                </div>

                {selectedProp ? (
                  <div className="ms-tray-group" style={{ marginTop: 4 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span className="ms-mono ms-help" style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                        {selectedProp.source.type === "sand3d"
                          ? `Sand3D: ${selectedProp.source.query}`
                          : selectedProp.source.type === "catalog"
                            ? selectedProp.source.assetId
                            : selectedProp.source.modulePath}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => openSand3dLibrary(selectedProp.id)}
                        data-testid="swap-prop-sand3d-btn"
                      >
                        <RefreshCw size={12} />
                        <span>{locale === "id" ? "Ganti (100K)" : "Swap (100K)"}</span>
                      </Button>
                    </div>
                    {surfaceCarrier &&
                    (selectedProp.placement.mode === "ground" ||
                      selectedProp.placement.mode === "surface") ? (
                      <PropertyRow label={t.placementLabel}>
                        <Segmented<"ground" | "surface">
                          ariaLabel={t.placementLabel}
                          value={selectedProp.placement.mode}
                          onChange={(nextMode) => {
                            if (nextMode === "surface") {
                              void patchScene([
                                {
                                  path: `props.${effectivePropIdx}.placement`,
                                  value: {
                                    mode: "surface",
                                    targetId: surfaceCarrier.id,
                                    socket: "top_surface",
                                    align: "center",
                                    offsetXZ: [0, 0],
                                  },
                                },
                              ]);
                            } else {
                              void patchScene([
                                {
                                  path: `props.${effectivePropIdx}.placement`,
                                  value: {
                                    mode: "ground",
                                    x: 0,
                                    z: -1.2,
                                    yawDeg: 0,
                                  },
                                },
                              ]);
                            }
                          }}
                          options={[
                            { value: "ground", label: t.placementGround },
                            { value: "surface", label: t.placementSurface },
                          ]}
                        />
                      </PropertyRow>
                    ) : null}

                    {selectedProp.placement.mode === "surface" ? (() => {
                      const carrierId = selectedProp.placement.targetId;
                      const carrierProp = scene.props.find((p) => p.id === carrierId);
                      const carrierSource = carrierProp?.source;
                      const carrierCat =
                        carrierSource?.type === "catalog"
                          ? UPSTREAM_PROPS.find((c) => c.id === carrierSource.assetId)
                          : undefined;
                      const socketNames = Object.keys(carrierCat?.sockets ?? {});
                      if (socketNames.length < 2) return null;
                      const activeSocket = selectedProp.placement.socket ?? "top_surface";
                      return (
                        <PropertyRow label={locale === "id" ? "Soket" : "Socket"}>
                          <Select
                            compact
                            ariaLabel="Surface Socket"
                            value={socketNames.includes(activeSocket) ? activeSocket : socketNames[0]!}
                            onChange={(nextSocket) =>
                              void patchScene([
                                {
                                  path: `props.${effectivePropIdx}.placement`,
                                  value: {
                                    ...selectedProp.placement,
                                    socket: nextSocket,
                                  },
                                },
                              ])
                            }
                            options={socketNames.map((sn) => ({
                              value: sn,
                              label: sn.replace(/_/g, " "),
                            }))}
                            testId="prop-socket-select"
                          />
                        </PropertyRow>
                      );
                    })() : null}

                    <Slider
                      label={t.scaleLabel}
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      unit="×"
                      defaultValue={1}
                      value={selectedProp.scale ?? 1}
                      onChange={() => {}}
                      onCommit={(val) =>
                        void patchScene([{ path: `props.${effectivePropIdx}.scale`, value: val }])
                      }
                      testId="prop-scale-slider"
                    />

                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                      <span className="ms-label">{t.cutawayLabel}</span>
                      <Switch
                        checked={Boolean(selectedProp.cutaway?.enabled)}
                        ariaLabel={t.cutawayLabel}
                        testId="prop-cutaway-switch"
                        onChange={(enabled) =>
                          void patchScene([
                            {
                              path: `props.${effectivePropIdx}.cutaway`,
                              value: {
                                enabled,
                                axis: selectedProp.cutaway?.axis ?? "z",
                                offset: selectedProp.cutaway?.offset ?? 0,
                              },
                            },
                          ])
                        }
                      />
                    </div>

                    <Slider
                      label={t.explodeLabel}
                      min={0}
                      max={1}
                      step={0.05}
                      defaultValue={0}
                      value={selectedProp.explode01 ?? 0}
                      onChange={() => {}}
                      onCommit={(val) =>
                        void patchScene([
                          { path: `props.${effectivePropIdx}.explode01`, value: val },
                        ])
                      }
                      testId="prop-explode-slider"
                    />
                  </div>
                ) : null}
              </div>

              <div className="ms-section-divider" />

              {/* Auto + Manual Sound Design (sound_kit) */}
              <div className="ms-tray-group" data-testid="sound-director-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <strong style={{ fontSize: 12.5, display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Volume2 size={13} />
                    <span>{locale === "id" ? "Efek Suara & Ruang" : "Sound Effects & Room"}</span>
                  </strong>
                  <span className="ms-badge is-primary">
                    {scene.music.autoSfx !== false
                      ? locale === "id"
                        ? "Otomatis + Manual"
                        : "Auto + Manual"
                      : locale === "id"
                        ? "Manual"
                        : "Manual"}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className="ms-label">
                    {locale === "id" ? "SFX Otomatis (Aksi & Kamera)" : "Auto Hit-Point SFX"}
                  </span>
                  <Switch
                    checked={scene.music.autoSfx !== false}
                    ariaLabel="Auto Hit-Point SFX"
                    onChange={(enabled) =>
                      void patchScene([{ path: "music.autoSfx", value: enabled }])
                    }
                    testId="auto-sfx-switch"
                  />
                </div>

                <PropertyRow label={locale === "id" ? "Atmosfer" : "Ambience"}>
                  <Select
                    compact
                    ariaLabel="Ambient Place Tone"
                    value={scene.music.ambientTone ?? "auto"}
                    onChange={(toneVal) =>
                      void patchScene([{ path: "music.ambientTone", value: toneVal }])
                    }
                    options={[
                      { value: "auto", label: locale === "id" ? "Otomatis (Sesuai Dunia)" : "Auto (Match World)" },
                      { value: "room", label: locale === "id" ? "Ruang Studio" : "Quiet Room" },
                      { value: "wind", label: locale === "id" ? "Angin Udara Terbuka" : "Open Breeze" },
                      { value: "night", label: locale === "id" ? "Malam Tenang" : "Night Air" },
                      { value: "none", label: locale === "id" ? "Mati" : "Off" },
                    ]}
                    testId="ambient-tone-select"
                  />
                </PropertyRow>
              </div>

              <div className="ms-section-divider" />

              {/* Studio Mic Filter */}
              <div className="ms-tray-group">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                  <strong style={{ fontSize: 12.5 }}>{t.voiceMicHeading}</strong>
                  <span className="ms-badge is-success">{t.micCleanBadge}</span>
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
                  <div
                    style={{ display: "flex", flexDirection: "column", gap: 3 }}
                    data-testid="mic-dsp-result"
                  >
                    <span style={{ fontSize: 11.5, fontWeight: 600, color: "var(--mds-success)" }}>
                      {t.micReadyMsg}
                    </span>
                    <span className="ms-mono ms-help">
                      Out {micMetrics.outputRmsDb.toFixed(1)} dB · Peak{" "}
                      {micMetrics.peakDb.toFixed(1)} dB
                    </span>
                  </div>
                ) : null}
              </div>
            </div>
          </aside>
        ) : null}

        {/* Center Main Stage: Crew Rail + Elevated Stage Card (3D Canvas + Timeline) */}
        <main className="ms-stage-col">
          <CrewProgressRail />
          <div className="ms-stage-card">
            <StageCanvas />
            <BeatTimeline />
          </div>
        </main>

        {/* Right Pane: Active Visual Co-Director (Camera Framing, Script & Acting Beats, Grid) */}
        {!rightCollapsed ? (
          <aside className="ms-panel">
            <div className="ms-panel-head">
              <span className="ms-panel-title">{t.coDirectorHeading}</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleAddBeat()}
                data-testid="add-beat-btn"
              >
                <Plus size={13} />
                <span>Beat</span>
              </Button>
            </div>

            <div className="ms-scroll-body">
              {/* 1-Click Visual Camera Shot Selector */}
              <div className="ms-field">
                <span className="ms-eyebrow">{t.cameraHeading}</span>
                <ChoiceTiles<CameraPresetShot>
                  ariaLabel={t.cameraHeading}
                  columns={3}
                  value={(activeCameraShot || "establishing_wide") as CameraPresetShot}
                  onChange={handleSelectCameraShot}
                  testIdPrefix="camera-shot"
                  items={[
                    {
                      value: "establishing_wide",
                      label: t.cameraShots.wide,
                      glyph: <CameraShotGlyph shot="establishing_wide" />,
                    },
                    {
                      value: "medium_two_shot",
                      label: t.cameraShots.twoShot,
                      glyph: <CameraShotGlyph shot="medium_two_shot" />,
                    },
                    {
                      value: "low_angle_close_up",
                      label: t.cameraShots.closeUp,
                      glyph: <CameraShotGlyph shot="low_angle_close_up" />,
                    },
                    {
                      value: "over_shoulder",
                      label: t.cameraShots.overShoulder,
                      glyph: <CameraShotGlyph shot="over_shoulder" />,
                    },
                    {
                      value: "macro_prop",
                      label: t.cameraShots.macro,
                      glyph: <CameraShotGlyph shot="macro_prop" />,
                    },
                    {
                      value: "isometric_telephoto",
                      label: t.cameraShots.isometric,
                      glyph: <CameraShotGlyph shot="isometric_telephoto" />,
                    },
                  ]}
                />
              </div>

              <div className="ms-section-divider" />

              {/* Editable Story Beats & Per-Beat Actor Action Picker */}
              <div className="ms-field">
                <span className="ms-eyebrow">{t.scriptBeatsHeading}</span>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {scene.beats.map((beat, bIdx) => {
                    const isEditing = editingBeatId === beat.id;
                    const primaryActorId = beat.speaker.startsWith("actor:")
                      ? beat.speaker.slice("actor:".length)
                      : scene.cast[0]?.id;
                    const currentClip = beat.actions[0]?.clip ?? "idle";

                    return (
                      <div key={beat.id} className="ms-tray-group">
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 6,
                          }}
                        >
                          <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            <span className="ms-badge is-primary ms-mono">{beat.id}</span>
                            {beat.recordedAudioPath ? (
                              <span className="ms-badge is-success">
                                {t.beatVoiceReadyBadge}
                              </span>
                            ) : null}
                          </div>
                          <span className="ms-mono ms-help">{beat.speaker}</span>
                        </div>

                        {isEditing ? (
                          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                            <Textarea
                              rows={3}
                              value={beatDraftText}
                              onChange={(e) => setBeatDraftText(e.target.value)}
                              testId={`edit-beat-textarea-${beat.id}`}
                            />
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 6,
                              }}
                            >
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
                              color: "var(--mds-ink)",
                              fontSize: 12.5,
                              lineHeight: 1.45,
                              overflowWrap: "anywhere",
                            }}
                            data-testid={`beat-script-trigger-${beat.id}`}
                          >
                            {beat.rawScript}
                          </button>
                        )}

                        {primaryActorId ? (
                          <PropertyRow label={t.actorActionLabel}>
                            <Select
                              compact
                              ariaLabel={`${t.actorActionLabel} ${beat.id}`}
                              value={currentClip}
                              onChange={(nextClip) => {
                                const nextActions =
                                  nextClip === "idle"
                                    ? []
                                    : [
                                        {
                                          at: {
                                            kind: "word" as const,
                                            beatId: beat.id,
                                            wordIndex: 0,
                                            offsetSec: 0,
                                          },
                                          actorId: primaryActorId,
                                          clip: nextClip,
                                        },
                                      ];
                                void patchScene([
                                  { path: `beats.${bIdx}.actions`, value: nextActions },
                                ]);
                              }}
                              options={[
                                { value: "idle", label: t.actorActions.idle },
                                { value: "point_camera", label: t.actorActions.point_camera },
                                { value: "hold_inspect", label: t.actorActions.hold_inspect },
                                { value: "anxious_glance", label: t.actorActions.anxious_glance },
                                { value: "walk", label: t.actorActions.walk },
                                { value: "dramatic_turn", label: t.actorActions.dramatic_turn },
                              ]}
                            />
                          </PropertyRow>
                        ) : null}

                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <Button
                            variant={recordingBeatId === beat.id ? "danger" : "secondary"}
                            size="sm"
                            onClick={async () => {
                              if (recordingBeatId === beat.id && activeMicRef.current) {
                                const sess = activeMicRef.current;
                                activeMicRef.current = null;
                                setRecordingBeatId(null);
                                try {
                                  const out = await sess.stopAndProcess();
                                  await uploadRecordedBeatVoice(beat.id, out.wavBase64);
                                } catch (err) {
                                  showToast(err instanceof Error ? err.message : String(err));
                                }
                                return;
                              }
                              activeMicRef.current?.cancel();
                              try {
                                const sess = await startBeatMicRecording();
                                activeMicRef.current = sess;
                                setRecordingBeatId(beat.id);
                              } catch (err) {
                                showToast(err instanceof Error ? err.message : String(err));
                              }
                            }}
                            data-testid={`record-beat-voice-btn-${beat.id}`}
                          >
                            {recordingBeatId === beat.id ? <Square size={12} /> : <Mic size={13} />}
                            <span>
                              {recordingBeatId === beat.id ? t.stopRecordBtn : t.recordMicBtn}
                            </span>
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={voicingBeatId === beat.id}
                            onClick={async () => {
                              setVoicingBeatId(beat.id);
                              try {
                                await synthesizeNeuralVoice(beat.id);
                              } finally {
                                setVoicingBeatId(null);
                              }
                            }}
                            data-testid={`synth-beat-voice-btn-${beat.id}`}
                          >
                            <AudioLines size={13} />
                            <span>
                              {voicingBeatId === beat.id
                                ? t.synthesizingVoiceLabel
                                : t.neuralVoiceBtn}
                            </span>
                          </Button>
                        </div>

                        {/* Per-Beat Sound Effect Controls: Auto/Manual/Mute + 1-Click Manual Cues */}
                        <div
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: 5,
                            paddingTop: 4,
                            borderTop: "1px solid var(--mds-line-soft, rgba(148,163,184,0.18))",
                          }}
                        >
                          <PropertyRow label="SFX">
                            <Select
                              compact
                              ariaLabel={`SFX mode ${beat.id}`}
                              value={beat.sfxMode ?? "auto"}
                              onChange={(modeVal) =>
                                void patchScene([
                                  { path: `beats.${bIdx}.sfxMode`, value: modeVal },
                                ])
                              }
                              options={[
                                {
                                  value: "auto",
                                  label: locale === "id" ? "Otomatis + Manual" : "Auto + Manual",
                                },
                                {
                                  value: "manual",
                                  label: locale === "id" ? "Hanya Manual" : "Manual Only",
                                },
                                {
                                  value: "muted",
                                  label: locale === "id" ? "Bisukan SFX" : "Mute Beat SFX",
                                },
                              ]}
                              testId={`beat-sfx-mode-${beat.id}`}
                            />
                          </PropertyRow>

                          {beat.sfxCues.length > 0 ? (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                              {beat.sfxCues.map((cue, cIdx) => (
                                <button
                                  key={`${cue.sfxId}-${cIdx}`}
                                  type="button"
                                  className="ms-badge ms-mono"
                                  style={{ cursor: "pointer", border: 0, gap: 4 }}
                                  title={locale === "id" ? "Hapus SFX manual" : "Remove manual SFX"}
                                  onClick={() => {
                                    const nextCues = beat.sfxCues.filter((_, i) => i !== cIdx);
                                    void patchScene([
                                      { path: `beats.${bIdx}.sfxCues`, value: nextCues },
                                    ]);
                                  }}
                                  data-testid={`remove-sfx-${beat.id}-${cIdx}`}
                                >
                                  <span>{cue.sfxId}</span>
                                  <X size={10} />
                                </button>
                              ))}
                            </div>
                          ) : null}

                          <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                            {(["whoosh", "impact", "riser", "shimmer", "splash", "tick"] as const).map(
                              (cueId) => (
                                <button
                                  key={cueId}
                                  type="button"
                                  className="ms-chip"
                                  style={{ fontSize: 10.5, padding: "2px 7px" }}
                                  onClick={() => {
                                    const nextCues = [
                                      ...beat.sfxCues,
                                      {
                                        at: {
                                          kind: "word" as const,
                                          beatId: beat.id,
                                          wordIndex: 0,
                                          offsetSec: 0,
                                        },
                                        sfxId: cueId,
                                        gainDb: -4,
                                      },
                                    ];
                                    void patchScene([
                                      { path: `beats.${bIdx}.sfxCues`, value: nextCues },
                                    ]);
                                  }}
                                  data-testid={`add-sfx-${beat.id}-${cueId}`}
                                >
                                  +{cueId}
                                </button>
                              ),
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="ms-section-divider" />

              {/* Protected Edits */}
              <div className="ms-field">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span className="ms-eyebrow">{t.lockedPathsHeading}</span>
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
                  <p className="ms-help" style={{ margin: 0 }}>
                    {t.noLocks}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {scene.userLockedPaths.map((lp) => (
                      <span key={lp} className="ms-badge is-primary ms-mono">
                        {lp}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="ms-section-divider" />
              <ProfileGrid scene={scene} />
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
