import {
  CHARACTER_MOTION_PRESETS,
  findMotionClipById,
  getAllAvailableCatalogProps,
  getAllAvailableMotionClips,
  isHumanoidAssetMetadata,
  OBJECT_IDLE_MOTIONS,
  resolveCharacterMotionClipId,
  UPSTREAM_COSTUMES,
  UPSTREAM_STEM_PACKS,
} from "@mehan-studio/assets-core";
import { getOrParseCatalogGlbTemplate, resolveSand3dRuntimeAssetId } from "@mehan-studio/engine";
import { EDGE_ID_VOICES, KOKORO_VOICES, selectVoiceForBeat } from "@mehan-studio/pipeline/browser";
import {
  type CaptionStyle,
  type CastAccessory,
  type CastRigStyle,
  type FaceExpression,
  type ObjectIdleMotion,
  resolveActiveSceneActAtTime,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type ScenePatchOperation,
  type StorySceneAct,
} from "@mehan-studio/schema";
import {
  Button,
  CameraShotGlyph,
  ChoiceTiles,
  Collapsible,
  EmptyState,
  IconButton,
  PanelToggleButton,
  PropertyRow,
  Segmented,
  Select,
  Slider,
  Switch,
  Textarea,
  TextField,
} from "@mehan-studio/ui";
import {
  Box,
  FileJson,
  Library,
  MapPin,
  Mic,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  User,
  Volume2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { type ActiveMicRecordingSession, startBeatMicRecording } from "../audio/VoiceRecorder.js";
import { STUDIO_COPY } from "../i18n/copy.js";
import { ProfileGrid } from "../publish/ProfileGrid.js";
import { type PromptDurationTarget, useStudioStore } from "../store/studioStore.js";
import { BeatTimeline } from "../timeline/BeatTimeline.js";
import { StageCanvas } from "../viewport/StageCanvas.js";
import { a11y } from "../i18n/a11yCopy.js";

export const FRIENDLY_EPISODE_LABELS: Record<
  string,
  { en: string; id: string; tag: string; styleId: string }
> = {
  "alamehan-sand-locomotive": {
    en: "Why Every Train Carries Sand (Gold Master)",
    id: "Kenapa Kereta Membawa Pasir (Gold Master)",
    tag: "16:9 Gold Master",
    styleId: "cinema-3d",
  },
};

export function formatHumanEpisodeName(
  slug: string,
  locale: "en" | "id",
  customTitle?: string,
): string {
  const known = FRIENDLY_EPISODE_LABELS[slug];
  if (known) return locale === "id" ? known.id : known.en;
  if (customTitle && customTitle.trim().length > 0) return customTitle.trim();
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

type InspectorPaneTab = "story" | "stage" | "sound";

type CameraPresetShot =
  | "establishing_wide"
  | "medium_two_shot"
  | "low_angle_close_up"
  | "over_shoulder"
  | "macro_prop"
  | "isometric_telephoto"
  | "follow_spline"
  | "crane_reveal"
  | "valley_aerial";

const FACE_EXPRESSION_OPTIONS: ReadonlyArray<{
  value: FaceExpression;
  en: string;
  id: string;
}> = [
  { value: "neutral", en: "Neutral", id: "Netral" },
  { value: "happy", en: "Happy", id: "Senyum" },
  { value: "laugh", en: "Laugh", id: "Tawa" },
  { value: "focused", en: "Focused", id: "Fokus" },
  { value: "idea", en: "Idea Spark", id: "Ide Cemerlang" },
  { value: "smug", en: "Confident", id: "Percaya Diri" },
  { value: "shock", en: "Shocked", id: "Terkejut" },
  { value: "panic_sweat", en: "Panic Sweat", id: "Panik" },
  { value: "angry", en: "Angry", id: "Marah" },
  { value: "tired", en: "Tired", id: "Lelah" },
];

const LIGHT_MOOD_OPTIONS = [
  { value: "daylight", en: "Daylight", id: "Siang Cerah" },
  { value: "golden_hour", en: "Golden Hour", id: "Senja Emas" },
  { value: "studio_bright", en: "Studio Bright", id: "Studio Terang" },
  { value: "tense_lab", en: "Tense Lab", id: "Lab Dramatis" },
  { value: "practical_night", en: "Warm Night", id: "Malam Hangat" },
  { value: "overcast_storm", en: "Storm Sky", id: "Mendung Badai" },
  { value: "dusk", en: "Deep Dusk", id: "Petang Dalam" },
  { value: "foggy_blue", en: "Cool Mist", id: "Kabut Biru" },
  { value: "ember", en: "Warm Ember", id: "Bara Hangat" },
] as const;

const ENVIRONMENT_BUILDER_OPTIONS = [
  { value: "railway_pass", en: "Alpine Railway (140m)", id: "Jalur Rel Gunung (140m)" },
  { value: "valley_corridor", en: "Valley Corridor (120m)", id: "Koridor Lembah (120m)" },
  { value: "coastal_water", en: "Lakeside & Pier", id: "Danau & Dermaga" },
  { value: "forest_clearing", en: "Park & Forest", id: "Taman & Hutan" },
  { value: "interior_room", en: "Indoor Room / Studio", id: "Ruangan / Studio" },
  { value: "exterior_road", en: "City Street", id: "Jalan Kota" },
  { value: "open_horizon", en: "Open Horizon", id: "Bentang Cakrawala" },
  { value: "editorial_cyclorama", en: "Explain Stage", id: "Panggung Penjelasan" },
  { value: "planet_surface", en: "Planet Surface", id: "Permukaan Planet" },
  { value: "diorama_island", en: "Diorama Island", id: "Pulau Diorama" },
  { value: "whitebox_arena", en: "Whitebox Arena", id: "Arena Whitebox" },
  { value: "exterior_trench", en: "Canyon Trench", id: "Ngarai Tebing" },
] as const;

const ACCESSORY_OPTIONS: ReadonlyArray<{ value: CastAccessory; en: string; id: string }> = [
  { value: "none", en: "None", id: "Tanpa" },
  { value: "glasses", en: "Glasses", id: "Kacamata" },
  { value: "cap", en: "Cap", id: "Topi" },
  { value: "tie", en: "Necktie", id: "Dasi" },
  { value: "headband", en: "Headband", id: "Ikat Kepala" },
  { value: "hardhat", en: "Hardhat", id: "Helm Kerja" },
];

const NEXT_SCENE_PRESETS: ReadonlyArray<{
  builder: StorySceneAct["environment"]["builder"];
  lightMood: StorySceneAct["environment"]["lightMood"];
  timeOfDay01: number;
  titleEn: string;
  titleId: string;
  props: Array<{ assetId: string; x: number; z: number; yawDeg: number }>;
  scriptEn: string;
  scriptId: string;
}> = [
  {
    builder: "forest_clearing",
    lightMood: "daylight",
    timeOfDay01: 0.45,
    titleEn: "Quiet Park",
    titleId: "Taman Teduh",
    props: [
      { assetId: "park-bench", x: 0.65, z: -1.35, yawDeg: -10 },
      { assetId: "sand3d-pond", x: -1.65, z: -2.1, yawDeg: 0 },
    ],
    scriptEn: "Pausing beneath the quiet trees brings the key idea cleanly into focus.",
    scriptId: "Berhenti sejenak di bawah pepohonan teduh membuat ide utama makin jernih.",
  },
  {
    builder: "exterior_road",
    lightMood: "daylight",
    timeOfDay01: 0.42,
    titleEn: "City Street",
    titleId: "Jalan Kota",
    props: [
      { assetId: "bus-stop-shelter", x: 1.05, z: -1.65, yawDeg: -12 },
      { assetId: "vintage-bicycle", x: -1.45, z: -1.75, yawDeg: 18 },
    ],
    scriptEn: "Stepping out onto the open street, a fresh direction opens up ahead.",
    scriptId: "Melangkah keluar ke jalan kota, arah cerita baru mulai terlihat jelas.",
  },
  {
    builder: "open_horizon",
    lightMood: "golden_hour",
    timeOfDay01: 0.28,
    titleEn: "Dusk Horizon",
    titleId: "Senja Cakrawala",
    props: [
      { assetId: "wooden-signpost", x: 0.85, z: -1.45, yawDeg: -16 },
      { assetId: "house-cottage", x: -1.85, z: -2.45, yawDeg: 14 },
    ],
    scriptEn: "Across the golden horizon, every small step builds real momentum.",
    scriptId: "Melintasi cakrawala senja, setiap langkah kecil membangun keyakinan baru.",
  },
  {
    builder: "coastal_water",
    lightMood: "golden_hour",
    timeOfDay01: 0.24,
    titleEn: "Lakeside Sunset",
    titleId: "Danau Senja",
    props: [
      { assetId: "coastal-lighthouse", x: 1.35, z: -1.95, yawDeg: -18 },
      { assetId: "wooden-sailboat", x: -1.35, z: -2.05, yawDeg: 16 },
    ],
    scriptEn: "By the tranquil water's edge, the journey reaches a memorable finale.",
    scriptId: "Di tepi danau yang tenang, perjalanan ini tiba pada akhir yang hangat dan utuh.",
  },
  {
    builder: "interior_room",
    lightMood: "practical_night",
    timeOfDay01: 0.84,
    titleEn: "Night Studio",
    titleId: "Ruang Malam",
    props: [{ assetId: "studio-desk", x: 0.72, z: -1.28, yawDeg: -14 }],
    scriptEn: "Back inside the warm studio, every detail settles neatly into place.",
    scriptId: "Kembali di ruang hangat, seluruh kepingan cerita menyatu dengan rapi.",
  },
];

export function StudioTab() {
  const loading = useStudioStore((s) => s.loading);
  const locale = useStudioStore((s) => s.locale);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const selectedEntityId = useStudioStore((s) => s.selectedEntityId);
  const selectEntity = useStudioStore((s) => s.selectEntity);
  const patchScene = useStudioStore((s) => s.patchScene);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const openJsonHandover = useStudioStore((s) => s.openJsonHandover);
  const openSand3dLibrary = useStudioStore((s) => s.openSand3dLibrary);
  const localAssetBank = useStudioStore((s) => s.localAssetBank);
  const sand3dHydrationTick = useStudioStore((s) => s.sand3dHydrationTick);
  const uploadRecordedBeatVoice = useStudioStore((s) => s.uploadRecordedBeatVoice);
  const synthesizeNeuralVoice = useStudioStore((s) => s.synthesizeNeuralVoice);
  const crewPrompt = useStudioStore((s) => s.crewPrompt);
  const setCrewPrompt = useStudioStore((s) => s.setCrewPrompt);
  const crewDurationTarget = useStudioStore((s) => s.crewDurationTarget);
  const setCrewDurationTarget = useStudioStore((s) => s.setCrewDurationTarget);
  const triggerCrewBuild = useStudioStore((s) => s.triggerCrewBuild);
  const lintSummary = useStudioStore((s) => s.lintSummary);
  const showToast = useStudioStore((s) => s.showToast);
  const customMotionLibraries = useStudioStore((s) => s.customMotionLibraries);

  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorPaneTab>("story");
  const [editingBeatId, setEditingBeatId] = useState<string | null>(null);
  const [beatDraftText, setBeatDraftText] = useState("");
  const [beatSceneFilter, setBeatSceneFilter] = useState<"all" | "active">("active");
  const [recordingBeatId, setRecordingBeatId] = useState<string | null>(null);
  const [synthesizingVoiceKey, setSynthesizingVoiceKey] = useState<string | null>(null);
  const [addingSceneAct, setAddingSceneAct] = useState(false);
  const [actorNameDraft, setActorNameDraft] = useState("");
  const activeMicRef = useRef<ActiveMicRecordingSession | null>(null);
  const prevSelectedRef = useRef<string | null>(null);

  const isId = locale === "id";
  const t = STUDIO_COPY[locale].inspector;

  const savedCustomCharacters = useMemo(
    () =>
      localAssetBank
        .map((e) => e.catalogEntry)
        .filter((entry) =>
          isHumanoidAssetMetadata({
            rig: entry.rig,
            jointIds: entry.joints,
            tags: entry.tags,
          }),
        ),
    [localAssetBank],
  );

  const actorMotionOptions = useMemo(() => {
    void customMotionLibraries;
    const humanoidClips = getAllAvailableMotionClips().filter(
      (c) => c.scope === "humanoid" || c.requires?.rig === "humanoid",
    );
    return [
      ...humanoidClips.map((clip) => ({
        value: clip.id,
        label: `★ ${isId ? clip.titleId : clip.titleEn}`,
      })),
      ...CHARACTER_MOTION_PRESETS.map((preset) => ({
        value: preset.id,
        label: isId ? preset.titleId : preset.titleEn,
      })),
    ];
  }, [customMotionLibraries, isId]);

  // Automatically reveal the contextual `Stage` inspector whenever the user clicks an object/actor on the 3D canvas
  useEffect(() => {
    if (selectedEntityId && selectedEntityId !== prevSelectedRef.current) {
      setInspectorTab("stage");
      if (rightCollapsed) setRightCollapsed(false);
    }
    prevSelectedRef.current = selectedEntityId;
    const hitActor = scene?.cast.find((c) => c.id === selectedEntityId);
    if (hitActor) {
      setActorNameDraft(hitActor.displayName ?? hitActor.id);
    }
  }, [selectedEntityId, rightCollapsed, scene]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if ((ev.ctrlKey || ev.metaKey) && ev.key === "\\") {
        ev.preventDefault();
        setRightCollapsed((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      activeMicRef.current?.cancel();
      activeMicRef.current = null;
    };
  }, []);

  const selectedPropJoints = useMemo(() => {
    void sand3dHydrationTick;
    if (!scene || !selectedEntityId) return [];
    const allProps = [...scene.props, ...scene.scenes.flatMap((s) => s.props)];
    const found = allProps.find((p) => p.id === selectedEntityId);
    if (!found) return [];
    if (found.source.type === "catalog") {
      const tpl = getOrParseCatalogGlbTemplate(found.source.assetId);
      return tpl ? [...tpl.joints.values()] : [];
    }
    if (found.source.type === "sand3d") {
      const runtimeId = resolveSand3dRuntimeAssetId(found.source);
      const tpl =
        getOrParseCatalogGlbTemplate(runtimeId) ??
        (found.source.fallbackAssetId
          ? getOrParseCatalogGlbTemplate(found.source.fallbackAssetId)
          : undefined);
      return tpl ? [...tpl.joints.values()] : [];
    }
    return [];
  }, [scene, selectedEntityId, sand3dHydrationTick]);

  if (loading) {
    return null;
  }

  if (!scene) {
    return (
      <main className="ms-page-scroll" data-testid="panel-studio-empty">
        <div className="ms-page-inner">
          <EmptyState
            hero
            title={STUDIO_COPY[locale].films.emptyTitle}
            description={STUDIO_COPY[locale].films.emptyDesc}
            action={
              <Button variant="primary" onClick={() => setNewFilmOpen(true)}>
                <Plus size={15} />
                <span>{STUDIO_COPY[locale].topbar.newFilm}</span>
              </Button>
            }
          />
        </div>
      </main>
    );
  }

  const isMultiSceneDoc = scene.scenes.length > 0;
  const resolvedActs = wordMap
    ? resolveEffectiveSceneActs(scene, wordMap)
    : (isMultiSceneDoc
        ? scene.scenes.map((sc, idx) => ({
            id: sc.id,
            title: sc.title,
            index: idx,
            transition: sc.transition,
            environment: sc.environment,
            props: sc.props,
            castBlocks: new Map(),
            beatIds: scene.beats.filter((b) => b.sceneId === sc.id).map((b) => b.id),
            startSec: idx * 6,
            endSec: (idx + 1) * 6,
          }))
        : [
            {
              id: "main",
              title: scene.title,
              index: 0,
              transition: "cut" as const,
              environment: scene.environment,
              props: scene.props,
              castBlocks: new Map(),
              beatIds: scene.beats.map((b) => b.id),
              startSec: 0,
              endSec: 12,
            },
          ]);
  const activeAct = wordMap
    ? resolveActiveSceneActAtTime(scene, wordMap, playheadSec).activeAct
    : resolvedActs[0]!;
  const activeActIdx = Math.max(
    0,
    resolvedActs.findIndex((a) => a.id === activeAct.id),
  );

  const activePropsList = isMultiSceneDoc
    ? (scene.scenes[activeActIdx]?.props ?? [])
    : scene.props;
  const propsPathPrefix = isMultiSceneDoc ? `scenes.${activeActIdx}.props` : "props";
  const envPathPrefix = isMultiSceneDoc ? `scenes.${activeActIdx}.environment` : "environment";

  const selectedActorIdx = scene.cast.findIndex((c) => c.id === selectedEntityId);
  const selectedActor = selectedActorIdx >= 0 ? scene.cast[selectedActorIdx] : null;
  const selectedPropIdx = activePropsList.findIndex((p) => p.id === selectedEntityId);
  const selectedProp = selectedPropIdx >= 0 ? activePropsList[selectedPropIdx] : null;

  const activeBeatIndex = (() => {
    if (!wordMap || wordMap.beats.length === 0) return 0;
    const hit = wordMap.beats.findIndex(
      (b) => playheadSec >= b.startSec && playheadSec <= b.endSec + 0.05,
    );
    if (hit >= 0) return hit;
    return playheadSec >= wordMap.totalDurationSec ? wordMap.beats.length - 1 : 0;
  })();

  const activeCameraKfIndex = (() => {
    if (!wordMap || scene.cameraTrack.length <= 1) return 0;
    let bestIdx = 0;
    let bestSec = -1;
    for (let i = 0; i < scene.cameraTrack.length; i += 1) {
      const kfSec = resolveTimeAnchor(scene.cameraTrack[i]!.at, wordMap).sec;
      if (kfSec <= playheadSec + 0.02 && kfSec >= bestSec) {
        bestSec = kfSec;
        bestIdx = i;
      }
    }
    return bestIdx;
  })();

  const activeCameraKf = scene.cameraTrack[activeCameraKfIndex] ?? scene.cameraTrack[0];
  const activeCameraShot =
    activeCameraKf?.framing.kind === "preset" ? activeCameraKf.framing.shot : "";

  const handleToggleMicRecord = async (beatId: string) => {
    if (recordingBeatId === beatId && activeMicRef.current) {
      const session = activeMicRef.current;
      activeMicRef.current = null;
      setRecordingBeatId(null);
      try {
        const result = await session.stopAndProcess();
        await uploadRecordedBeatVoice(beatId, result.wavBase64);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err));
      }
      return;
    }

    if (activeMicRef.current) {
      activeMicRef.current.cancel();
      activeMicRef.current = null;
    }

    try {
      const session = await startBeatMicRecording();
      activeMicRef.current = session;
      setRecordingBeatId(beatId);
    } catch (err) {
      setRecordingBeatId(null);
      showToast(err instanceof Error ? err.message : String(err));
    }
  };

  const handleRegenerateNeuralVoice = async (beatId?: string, voiceId?: string) => {
    const busyKey = beatId ?? "__all__";
    if (synthesizingVoiceKey) return;
    setSynthesizingVoiceKey(busyKey);
    try {
      await synthesizeNeuralVoice(beatId, voiceId);
    } finally {
      setSynthesizingVoiceKey(null);
    }
  };

  const handleSelectCameraShot = async (shot: CameraPresetShot) => {
    if (!activeCameraKf) return;
    const currentFraming = activeCameraKf.framing;
    const subjectId =
      currentFraming.kind === "preset"
        ? currentFraming.subjectId
        : (selectedProp?.id ?? selectedActor?.id ?? scene.cast[0]?.id ?? activePropsList[0]?.id ?? "hero");
    const orbitDeg = currentFraming.kind === "preset" ? currentFraming.orbitDeg : 0;
    const fovDeg = shot === "isometric_telephoto" ? 14 : 35;

    await patchScene([
      {
        path: `cameraTrack.${activeCameraKfIndex}.framing`,
        value: {
          kind: "preset",
          shot,
          subjectId,
          orbitDeg,
          fovDeg,
        },
      },
    ]);
  };

  const handleAddSceneAct = async () => {
    if (addingSceneAct) return;
    setAddingSceneAct(true);
    try {
      const existingScenes: StorySceneAct[] = isMultiSceneDoc
        ? scene.scenes
        : [
            {
              id: "s01",
              title: isId ? "Adegan 1" : "Scene 1",
              transition: "cut",
              environment: scene.environment,
              castPlacements: scene.cast.map((c) => ({
                actorId: c.id,
                placement: c.initialPlacement,
                visible: true,
              })),
              props: scene.props,
              splines: scene.splines ?? [],
            },
          ];

      const usedBuilders = new Set(existingScenes.map((s) => s.environment.builder));
      const preset =
        NEXT_SCENE_PRESETS.find((p) => !usedBuilders.has(p.builder)) ??
        NEXT_SCENE_PRESETS[existingScenes.length % NEXT_SCENE_PRESETS.length]!;

      const nextSceneNum = existingScenes.length + 1;
      const newSceneId = `s${String(nextSceneNum).padStart(2, "0")}`;
      let maxBeatNum = 0;
      for (const b of scene.beats) {
        const m = /^b(\d+)$/.exec(b.id);
        if (m) maxBeatNum = Math.max(maxBeatNum, Number(m[1]));
      }
      const newBeatId = `b${String(maxBeatNum + 1).padStart(2, "0")}`;

      const newAct: StorySceneAct = {
        id: newSceneId,
        title: isId
          ? `Adegan ${nextSceneNum} · ${preset.titleId}`
          : `Scene ${nextSceneNum} · ${preset.titleEn}`,
        transition: nextSceneNum % 2 === 0 ? "whip_pan" : "crossfade",
        environment: {
          builder: preset.builder,
          params: {},
          lightMood: preset.lightMood,
          timeOfDay01: preset.timeOfDay01,
        },
        castPlacements: scene.cast.map((c, cIdx) => ({
          actorId: c.id,
          placement: {
            mode: "ground" as const,
            x: cIdx === 0 ? -0.78 : 0.82,
            z: -0.24,
            yawDeg: cIdx === 0 ? 22 : -22,
          },
          visible: true,
        })),
        props: preset.props.map((p, idx) => ({
          id: `${newSceneId}p-${idx + 1}`,
          source: { type: "catalog" as const, assetId: p.assetId },
          placement: { mode: "ground" as const, x: p.x, z: p.z, yawDeg: p.yawDeg },
          scale: 1,
          explode01: 0,
        })),
        splines: [],
      };

      const normalizedExistingBeats = scene.beats.map((b) =>
        b.sceneId ? b : { ...b, sceneId: existingScenes[0]!.id },
      );

      const defaultSpeaker = scene.cast[0] ? `actor:${scene.cast[0].id}` : "narrator";
      const nextBeats = [
        ...normalizedExistingBeats,
        {
          id: newBeatId,
          sceneId: newSceneId,
          speaker: defaultSpeaker,
          rawScript: isId ? preset.scriptId : preset.scriptEn,
          actions: scene.cast[0]
            ? [
                {
                  at: { kind: "word" as const, beatId: newBeatId, wordIndex: 0, offsetSec: 0 },
                  actorId: scene.cast[0].id,
                  clip: "explain" as const,
                },
              ]
            : [],
          hudOverlays: [],
          propActions: [],
          sfxCues: [],
        },
      ];

      const camSubject = scene.cast[0]?.id ?? newAct.props[0]?.id;
      const nextCameraTrack = [
        ...scene.cameraTrack,
        {
          id: `cam-act-${nextSceneNum}`,
          at: { kind: "word" as const, beatId: newBeatId, wordIndex: 0, offsetSec: 0 },
          framing: camSubject
            ? {
                kind: "preset" as const,
                shot: "establishing_wide" as const,
                subjectId: camSubject,
                orbitDeg: nextSceneNum % 2 === 0 ? -10 : 10,
                fovDeg: 35,
              }
            : {
                kind: "manual" as const,
                position: [0, 1.4, 3.5] as [number, number, number],
                target: [0, 0.5, -0.5] as [number, number, number],
                fovDeg: 35,
              },
          shakePreset: "handheld_subtle" as const,
        },
      ];

      const nextScenes = [...existingScenes, newAct];
      const ok = await patchScene(
        [
          { path: "scenes", value: nextScenes },
          { path: "props", value: [] },
          { path: "beats", value: nextBeats },
          { path: "cameraTrack", value: nextCameraTrack },
          { path: "durationMode", value: "standard" },
          { path: "maxDurationSec", value: nextScenes.length >= 4 ? 120 : 90 },
        ],
        { unlock: true },
      );

      if (ok) {
        const latestWm = useStudioStore.getState().wordMap;
        const addedBeatTiming = latestWm?.beats.find((b) => b.beatId === newBeatId);
        if (addedBeatTiming) {
          setIsPlaying(false);
          setPlayheadSec(addedBeatTiming.startSec + 0.04);
        }
      }
    } finally {
      setAddingSceneAct(false);
    }
  };

  const handleRemoveActiveSceneAct = async () => {
    if (!isMultiSceneDoc || scene.scenes.length <= 1) return;
    const removeId = activeAct.id;
    const remainingScenes = scene.scenes.filter((s) => s.id !== removeId);
    const fallbackSceneId = remainingScenes[Math.max(0, activeActIdx - 1)]!.id;

    const remainingBeats = scene.beats.filter((b) => b.sceneId !== removeId);
    const fallbackSpeaker = scene.cast[0] ? `actor:${scene.cast[0].id}` : "narrator";
    const safeBeats =
      remainingBeats.length > 0
        ? remainingBeats
        : [
            {
              ...scene.beats[0]!,
              sceneId: fallbackSceneId,
              speaker:
                scene.cast.length === 0 && scene.beats[0]!.speaker.startsWith("actor:")
                  ? fallbackSpeaker
                  : scene.beats[0]!.speaker,
            },
          ];

    const keptBeatIds = new Set(safeBeats.map((b) => b.id));
    const validEntityIds = new Set<string>([
      ...scene.cast.map((c) => c.id),
      ...remainingScenes.flatMap((sc) => sc.props.map((p) => p.id)),
    ]);
    const fallbackSubjectId =
      scene.cast[0]?.id ?? remainingScenes[0]?.props[0]?.id ?? null;

    const safeCameras = scene.cameraTrack
      .filter((kf) => (kf.at.kind === "word" ? keptBeatIds.has(kf.at.beatId) : true))
      .map((kf) => {
        if (kf.framing.kind === "preset" && !validEntityIds.has(kf.framing.subjectId)) {
          return fallbackSubjectId
            ? { ...kf, framing: { ...kf.framing, subjectId: fallbackSubjectId } }
            : {
                ...kf,
                framing: {
                  kind: "manual" as const,
                  position: [0, 1.35, 3.4] as [number, number, number],
                  target: [0, 0.55, -0.5] as [number, number, number],
                  fovDeg: 35,
                },
              };
        }
        return kf;
      });
    const finalCameraTrack =
      safeCameras.length > 0
        ? safeCameras
        : [
            {
              id: "cam-01",
              at: { kind: "sec" as const, sec: 0 },
              framing: fallbackSubjectId
                ? {
                    kind: "preset" as const,
                    shot: "establishing_wide" as const,
                    subjectId: fallbackSubjectId,
                    orbitDeg: 0,
                    fovDeg: 35,
                  }
                : {
                    kind: "manual" as const,
                    position: [0, 1.35, 3.4] as [number, number, number],
                    target: [0, 0.55, -0.5] as [number, number, number],
                    fovDeg: 35,
                  },
              shakePreset: "handheld_subtle" as const,
            },
          ];

    const ops: ScenePatchOperation[] = [
      { path: "scenes", value: remainingScenes },
      { path: "beats", value: safeBeats },
      { path: "cameraTrack", value: finalCameraTrack },
    ];
    if (
      scene.music.climaxAt?.kind === "word" &&
      !keptBeatIds.has(scene.music.climaxAt.beatId)
    ) {
      ops.push({
        path: "music",
        value: {
          ...scene.music,
          climaxAt: {
            kind: "word" as const,
            beatId: safeBeats[safeBeats.length - 1]!.id,
            wordIndex: 0,
            offsetSec: 0,
          },
        },
      });
    }

    const ok = await patchScene(ops, { unlock: true });
    if (ok) {
      setIsPlaying(false);
      setPlayheadSec(0);
    }
  };

  const handleRemoveSelectedProp = async () => {
    if (!selectedProp) return;
    const removedId = selectedProp.id;
    const nextProps = activePropsList
      .filter((p) => p.id !== removedId)
      .map((p) =>
        p.placement.mode === "surface" && p.placement.targetId === removedId
          ? { ...p, placement: { mode: "ground" as const, x: 0, z: -0.85, yawDeg: 0 } }
          : p,
      );
    const ops: ScenePatchOperation[] = [{ path: propsPathPrefix, value: nextProps }];
    const touchesBeatPropAction = scene.beats.some(
      (b) =>
        b.propActions.some((pa) => pa.propId === removedId) ||
        b.actions.some((a) => a.lookAtId === removedId) ||
        b.hudOverlays.some((h) => h.targetId === removedId),
    );
    if (touchesBeatPropAction) {
      ops.push({
        path: "beats",
        value: scene.beats.map((b) => ({
          ...b,
          actions: b.actions.map((a) =>
            a.lookAtId === removedId ? { ...a, lookAtId: undefined } : a,
          ),
          hudOverlays: b.hudOverlays.map((h) =>
            h.targetId === removedId ? { ...h, targetId: undefined } : h,
          ),
          propActions: b.propActions.filter((pa) => pa.propId !== removedId),
        })),
      });
    }
    const touchesCam = scene.cameraTrack.some(
      (kf) => kf.framing.kind === "preset" && kf.framing.subjectId === removedId,
    );
    if (touchesCam) {
      const otherScenePropId = isMultiSceneDoc
        ? scene.scenes.flatMap((sc, idx) => (idx === activeActIdx ? nextProps : sc.props))[0]?.id
        : undefined;
      const fallbackSubj = scene.cast[0]?.id ?? nextProps[0]?.id ?? otherScenePropId ?? null;
      ops.push({
        path: "cameraTrack",
        value: scene.cameraTrack.map((kf) => {
          if (kf.framing.kind === "preset" && kf.framing.subjectId === removedId) {
            return fallbackSubj
              ? { ...kf, framing: { ...kf.framing, subjectId: fallbackSubj } }
              : {
                  ...kf,
                  framing: {
                    kind: "manual" as const,
                    position: [0, 1.35, 3.4] as [number, number, number],
                    target: [0, 0.55, -0.5] as [number, number, number],
                    fovDeg: 35,
                  },
                };
          }
          return kf;
        }),
      });
    }
    await patchScene(ops, { unlock: true });
    await selectEntity(nextProps[0]?.id ?? scene.cast[0]?.id ?? null);
  };

  const handleAddCharacter = async () => {
    const existingIds = new Set(scene.cast.map((c) => c.id));
    const candidateIds = ["lead", "cohost", "guest", "scout"];
    let nextId = candidateIds.find((id) => !existingIds.has(id));
    let n = scene.cast.length + 1;
    while (!nextId || existingIds.has(nextId)) {
      nextId = `actor-${n}`;
      n += 1;
    }
    const defaultNames = isId
      ? ["Alamehan", "Naya", "Bima", "Sari"]
      : ["Alamehan", "Nora", "Aria", "Leo"];
    const slot = scene.cast.length;
    const xPos = slot % 2 === 0 ? -0.72 : 0.72;
    const yaw = slot % 2 === 0 ? 18 : -18;
    const defaultAccents = ["#2563eb", "#dc2626", "#059669", "#d97706"];
    const newActor = {
      id: nextId,
      displayName: defaultNames[slot % defaultNames.length]!,
      rigStyle: slot === 0 ? ("alamehan" as const) : ("alamehan_npc" as const),
      assetId: slot === 0 ? "bank-alamehan-character" : "bank-alamehan-npc",
      costumeId:
        slot === 0
          ? "casual-hoodie"
          : (UPSTREAM_COSTUMES[slot % UPSTREAM_COSTUMES.length]?.id ?? "casual-hoodie"),
      accentColor: defaultAccents[slot % defaultAccents.length],
      voiceProfileId: slot % 2 === 0 ? "bm_george" : "af_heart",
      bodyBuild: "regular" as const,
      accessory: "none" as const,
      initialPlacement: { mode: "ground" as const, x: xPos, z: -0.25, yawDeg: yaw },
    };
    const ops: ScenePatchOperation[] = [{ path: "cast", value: [...scene.cast, newActor] }];
    if (isMultiSceneDoc) {
      ops.push({
        path: "scenes",
        value: scene.scenes.map((sc) => ({
          ...sc,
          castPlacements: [
            ...sc.castPlacements,
            {
              actorId: nextId,
              placement: { mode: "ground" as const, x: xPos, z: -0.25, yawDeg: yaw },
              visible: true,
            },
          ],
        })),
      });
    }
    const ok = await patchScene(ops, { unlock: true });
    if (ok) {
      await selectEntity(nextId);
    }
  };

  const handleRemoveSelectedActor = async () => {
    if (!selectedActor) return;
    const removedId = selectedActor.id;
    const remainingCast = scene.cast.filter((c) => c.id !== removedId);
    const fallbackSubject =
      remainingCast[0]?.id ??
      activePropsList[0]?.id ??
      scene.props[0]?.id ??
      scene.scenes.flatMap((s) => s.props)[0]?.id ??
      null;
    const ops: ScenePatchOperation[] = [
      { path: "cast", value: remainingCast },
      {
        path: "beats",
        value: scene.beats.map((b) => ({
          ...b,
          speaker: b.speaker === `actor:${removedId}` ? "narrator" : b.speaker,
          actions: b.actions.filter((a) => a.actorId !== removedId),
        })),
      },
      {
        path: "cameraTrack",
        value: scene.cameraTrack.map((kf) =>
          kf.framing.kind === "preset" && kf.framing.subjectId === removedId
            ? fallbackSubject
              ? { ...kf, framing: { ...kf.framing, subjectId: fallbackSubject } }
              : {
                  ...kf,
                  framing: {
                    kind: "manual" as const,
                    position: [0, 1.35, 3.4] as [number, number, number],
                    target: [0, 0.55, -0.5] as [number, number, number],
                    fovDeg: 35,
                  },
                }
            : kf,
        ),
      },
    ];
    if (isMultiSceneDoc) {
      ops.push({
        path: "scenes",
        value: scene.scenes.map((sc) => ({
          ...sc,
          castPlacements: sc.castPlacements.filter((cp) => cp.actorId !== removedId),
        })),
      });
    }
    await patchScene(ops, { unlock: true });
    await selectEntity(remainingCast[0]?.id ?? activePropsList[0]?.id ?? null);
  };

  const handleAddBeat = async () => {
    const maxBeatNum = scene.beats.reduce((mx, b) => {
      const m = /^b(\d+)$/i.exec(b.id);
      return m ? Math.max(mx, Number(m[1])) : mx;
    }, scene.beats.length);
    const nextId = `b${String(maxBeatNum + 1).padStart(2, "0")}`;
    const defaultSpeaker = scene.cast[0] ? `actor:${scene.cast[0].id}` : "narrator";
    const nextBeats = [
      ...scene.beats,
      {
        id: nextId,
        ...(isMultiSceneDoc ? { sceneId: activeAct.id } : {}),
        speaker: defaultSpeaker,
        rawScript: isId
          ? "Satu langkah baru membawa cerita ini semakin dekat ke tujuannya."
          : "One clear step forward carries the story closer to its turning point.",
        actions: [],
        hudOverlays: [],
        propActions: [],
        sfxCues: [],
      },
    ];
    await patchScene([{ path: "beats", value: nextBeats }]);
  };

  void localAssetBank;
  const allCatalogProps = getAllAvailableCatalogProps();

  const surfaceCarrier = activePropsList.find((p) => {
    if (p.id === selectedProp?.id) return false;
    let cursorCarrierId = p.placement.mode === "surface" ? p.placement.targetId : null;
    const seen = new Set<string>([p.id]);
    while (cursorCarrierId) {
      if (cursorCarrierId === selectedProp?.id || seen.has(cursorCarrierId)) return false;
      seen.add(cursorCarrierId);
      const nextParent = activePropsList.find((cand) => cand.id === cursorCarrierId);
      cursorCarrierId =
        nextParent?.placement.mode === "surface" ? nextParent.placement.targetId : null;
    }
    const pSource = p.source;
    if (pSource.type === "catalog") {
      const cat = allCatalogProps.find((c) => c.id === pSource.assetId);
      return Boolean(cat?.sockets && ("top_surface" in cat.sockets || "center" in cat.sockets));
    }
    return true;
  });

  const availableStyles = (
    stylePacks.length > 0
      ? stylePacks
      : [
          { id: "cinema-3d", titleEn: "Tactical 3D Cinema", titleId: "Sinema 3D Taktis", params: [] },
          { id: "illustrated-2d", titleEn: "Illustrated 2.5D", titleId: "Ilustrasi 2.5D", params: [] },
          { id: "ink-storybook", titleEn: "Ink Storybook", titleId: "Buku Cerita Tinta", params: [] },
          { id: "pixel-diorama", titleEn: "Pixel-3D Diorama", titleId: "Diorama Piksel-3D", params: [] },
        ]
  ).filter((sp) => sp.id !== "whitebox-lab" || sp.id === scene.styleId);
  const activeStylePack =
    stylePacks.find((sp) => sp.id === scene.styleId) ?? stylePacks[0];

  const speakerOptions = [
    { value: "narrator", label: isId ? "Narator" : "Narrator" },
    ...scene.cast.map((c) => ({
      value: `actor:${c.id}`,
      label: c.displayName ? `${c.displayName} (${c.id})` : c.id,
    })),
  ];

  const visibleBeats = scene.beats
    .map((beat, bIdx) => ({ beat, bIdx }))
    .filter(({ beat }) =>
      !isMultiSceneDoc || beatSceneFilter === "all"
        ? true
        : (beat.sceneId ?? resolvedActs[0]!.id) === activeAct.id,
    );

  // Current active beat's joint action lookup for selectedProp
  const activeBeatObj = scene.beats[activeBeatIndex] ?? scene.beats[0];
  const handleSetPropJointActionOnActiveBeat = async (jointId: string, targetVal: number) => {
    if (!selectedProp || !activeBeatObj) return;
    const bIdx = activeBeatIndex;
    const existingOther = activeBeatObj.propActions.filter(
      (pa) => !(pa.propId === selectedProp.id && pa.joint === jointId),
    );
    await patchScene([
      {
        path: `beats.${bIdx}.propActions`,
        value: [
          ...existingOther,
          {
            at: { kind: "word", beatId: activeBeatObj.id, wordIndex: 0, offsetSec: 0 },
            propId: selectedProp.id,
            joint: jointId,
            target: Number(targetVal.toFixed(3)),
            durationSec: 1.1,
          },
        ],
      },
    ]);
  };

  return (
    <div className="ms-studio-shell" data-testid="panel-studio">
      {/* Minimal Scene Strip Bar: Adegan 1 · Adegan 2 · ... · + Adegan + Right Theater Toggle */}
      <div className="ms-studio-toolbar" data-testid="studio-director-bar">
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            minWidth: 0,
            flex: "1 1 auto",
          }}
        >
          <div className="ms-scene-strip" data-testid="multi-scene-strip">
            {resolvedActs.map((act) => {
              const isCurrent = act.id === activeAct.id;
              const envMeta = ENVIRONMENT_BUILDER_OPTIONS.find(
                (o) => o.value === act.environment.builder,
              );
              const cleanedTitle = (act.title ?? "")
                .replace(/^Act\s+\d+\s*[·:-]\s*/i, "")
                .replace(/\s*\([^)]*\)\s*$/, "")
                .trim();
              const hasDescriptiveTitle =
                cleanedTitle.length > 0 && !/^Scene\s+\d+$/i.test(cleanedTitle);
              const shortLoc = hasDescriptiveTitle
                ? cleanedTitle.length > 24
                  ? `${cleanedTitle.slice(0, 23)}…`
                  : cleanedTitle
                : envMeta
                  ? isId
                    ? envMeta.id
                    : envMeta.en
                  : act.title;
              return (
                <button
                  key={act.id}
                  type="button"
                  className={`ms-scene-pill ${isCurrent ? "is-active" : ""}`}
                  onClick={() => {
                    setIsPlaying(false);
                    const act0Rest =
                      scene.introTransition === "clay_drop" && act.endSec > 1.1 ? 0.95 : 0;
                    setPlayheadSec(act.index === 0 ? act0Rest : act.startSec + 0.04);
                  }}
                  title={`${act.title} (${act.startSec.toFixed(1)}s–${act.endSec.toFixed(1)}s)`}
                  data-testid={`scene-act-pill-${act.id}`}
                >
                  <span className="ms-scene-num">{act.index + 1}</span>
                  <span>{shortLoc}</span>
                </button>
              );
            })}

            <Button
              variant="ghost"
              size="sm"
              disabled={addingSceneAct}
              onClick={() => void handleAddSceneAct()}
              title={
                isId
                  ? "Tambah adegan baru di lokasi berikutnya"
                  : "Add next scene in a new location"
              }
              data-testid="add-scene-act-btn"
            >
              <Plus size={13} />
              <span>
                {addingSceneAct
                  ? isId
                    ? "Menyusun..."
                    : "Adding..."
                  : isId
                    ? "Adegan"
                    : "Scene"}
              </span>
            </Button>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <span
            className={`mh-badge ${lintSummary.ok ? "mh-badge-success" : "mh-badge-warning"} ms-hide-mobile`}
            data-testid="lint-status-badge"
          >
            {lintSummary.ok
              ? STUDIO_COPY[locale].crew.lintReady
              : STUDIO_COPY[locale].crew.lintIssues(
                  lintSummary.errorCount,
                  lintSummary.warnCount,
                )}
          </span>

          <PanelToggleButton
            side="right"
            collapsed={rightCollapsed}
            onToggle={() => setRightCollapsed((v) => !v)}
            ariaLabel={t.toggleRightPanel}
            testId="toggle-right-panel-btn"
          />
        </div>
      </div>

      {/* Spacious 2-Column Workspace: Hero 3D Stage on Left/Center + Single Calm Contextual Sheet on Right */}
      <div className={`ms-studio-grid ${rightCollapsed ? "is-right-collapsed" : ""}`.trim()}>
        <main className="ms-stage-col">
          <div className="ms-stage-card">
            <StageCanvas />
            <BeatTimeline />
          </div>
        </main>

        {!rightCollapsed ? (
          <aside className="ms-panel" data-testid="studio-context-sheet">
            <div className="ms-panel-head" style={{ gap: 8 }}>
              <Segmented<InspectorPaneTab>
                ariaLabel={isId ? "Panel Kontekstual" : "Contextual Inspector"}
                value={inspectorTab}
                onChange={setInspectorTab}
                testIdPrefix="inspector-tab"
                options={[
                  { value: "story", label: isId ? "Cerita" : "Story" },
                  { value: "stage", label: isId ? "Panggung" : "Stage" },
                  { value: "sound", label: isId ? "Suara" : "Sound" },
                ]}
              />
            </div>

            <div className="ms-scroll-body">
              {/* ============================================================
                  TAB 1: CERITA (`Story` — Clean Script & On-Demand Prompt Rebuild)
                 ============================================================ */}
              {inspectorTab === "story" ? (
                <>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    <span className="ms-eyebrow">
                      {isMultiSceneDoc
                        ? isId
                          ? `Naskah · Adegan ${activeActIdx + 1}`
                          : `Script · Scene ${activeActIdx + 1}`
                        : t.scriptBeatsHeading}
                    </span>

                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {isMultiSceneDoc ? (
                        <Segmented<"active" | "all">
                          ariaLabel={a11y("Beat Scene Filter")}
                          value={beatSceneFilter}
                          onChange={setBeatSceneFilter}
                          options={[
                            {
                              value: "active",
                              label: isId
                                ? `Adegan ${activeActIdx + 1}`
                                : `Scene ${activeActIdx + 1}`,
                            },
                            { value: "all", label: isId ? "Semua" : "All" },
                          ]}
                        />
                      ) : null}

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleAddBeat()}
                        data-testid="add-beat-btn"
                      >
                        <Plus size={13} />
                        <span>{isId ? "Dialog" : "Beat"}</span>
                      </Button>
                    </div>
                  </div>

                  <div className="ms-divided-list">
                    {visibleBeats.map(({ beat, bIdx }) => {
                      const isEditing = editingBeatId === beat.id;
                      const beatActIdx = resolvedActs.findIndex((a) =>
                        a.beatIds.includes(beat.id),
                      );
                      const beatSceneObj = isMultiSceneDoc
                        ? scene.scenes[Math.max(0, beatActIdx)]
                        : null;
                      const candidateActorId = beat.speaker.startsWith("actor:")
                        ? beat.speaker.slice("actor:".length)
                        : scene.cast[0]?.id;
                      const primaryActorId =
                        candidateActorId &&
                        (!beatSceneObj ||
                          beatSceneObj.castPlacements.find(
                            (cp) => cp.actorId === candidateActorId,
                          )?.visible !== false)
                          ? candidateActorId
                          : undefined;
                      const currentClip = beat.actions[0]?.clip ?? "idle";
                      const timing = wordMap?.beats.find((wm) => wm.beatId === beat.id);

                      return (
                        <div key={beat.id} className="ms-beat-row">
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 6,
                            }}
                          >
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                              <button
                                type="button"
                                className="mh-badge mh-badge-accent ms-mono"
                                style={{ border: 0, cursor: "pointer" }}
                                onClick={() => {
                                  if (timing) {
                                    setIsPlaying(false);
                                    setPlayheadSec(timing.startSec + 0.02);
                                  }
                                }}
                                title={isId ? "Lompat ke dialog ini" : "Jump to this beat"}
                              >
                                {beat.id}
                              </button>
                              {isMultiSceneDoc && beatSceneFilter === "all" && beatActIdx >= 0 ? (
                                <span className="mh-badge">
                                  {isId ? `Adegan ${beatActIdx + 1}` : `Scene ${beatActIdx + 1}`}
                                </span>
                              ) : null}
                            </div>

                            <div style={{ width: 120 }}>
                              <Select
                                compact
                                ariaLabel={`Speaker ${beat.id}`}
                                value={beat.speaker}
                                onChange={(nextSpeaker) =>
                                  void patchScene([
                                    { path: `beats.${bIdx}.speaker`, value: nextSpeaker },
                                  ])
                                }
                                options={speakerOptions}
                              />
                            </div>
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
                                  {isId ? "Batal" : "Cancel"}
                                </Button>
                                <Button
                                  variant="primary"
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
                                  {isId ? "Simpan & Suarakan" : "Save & Voice"}
                                </Button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="ms-inline-edit-trigger"
                              onClick={() => {
                                setEditingBeatId(beat.id);
                                setBeatDraftText(beat.rawScript);
                              }}
                              title={
                                isId
                                  ? "Klik untuk mengedit dialog"
                                  : "Click to edit dialogue"
                              }
                              data-testid={`beat-script-trigger-${beat.id}`}
                            >
                              {beat.rawScript}
                            </button>
                          )}

                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            {primaryActorId ? (
                              <>
                                <div style={{ flex: "1 1 0", minWidth: 0 }}>
                                  <Select
                                    compact
                                    ariaLabel={`${t.actorActionLabel} ${beat.id}`}
                                    value={
                                      findMotionClipById(currentClip)
                                        ? currentClip
                                        : resolveCharacterMotionClipId(currentClip)
                                    }
                                    onChange={(nextClip) => {
                                      const prevExpr = beat.actions[0]?.expression;
                                      const nextActions =
                                        nextClip === "idle" && !prevExpr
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
                                                ...(prevExpr ? { expression: prevExpr } : {}),
                                              },
                                            ];
                                      void patchScene([
                                        { path: `beats.${bIdx}.actions`, value: nextActions },
                                      ]);
                                    }}
                                    options={actorMotionOptions}
                                  />
                                </div>
                                <div style={{ width: 96, flexShrink: 0 }}>
                                  <Select
                                    compact
                                    ariaLabel={
                                      isId
                                        ? `Ekspresi wajah ${beat.id}`
                                        : `Face expression ${beat.id}`
                                    }
                                    value={beat.actions[0]?.expression ?? "neutral"}
                                    onChange={(nextExpr) => {
                                      const expr = nextExpr as FaceExpression;
                                      const existing = beat.actions[0];
                                      const updatedFirst = existing
                                        ? { ...existing, expression: expr }
                                        : {
                                            at: {
                                              kind: "word" as const,
                                              beatId: beat.id,
                                              wordIndex: 0,
                                              offsetSec: 0,
                                            },
                                            actorId: primaryActorId,
                                            clip: "idle" as const,
                                            expression: expr,
                                          };
                                      const nextActions = [updatedFirst, ...beat.actions.slice(1)];
                                      void patchScene([
                                        { path: `beats.${bIdx}.actions`, value: nextActions },
                                      ]);
                                    }}
                                    options={FACE_EXPRESSION_OPTIONS.map((opt) => ({
                                      value: opt.value,
                                      label: isId ? opt.id : opt.en,
                                    }))}
                                    testId={`beat-expression-select-${beat.id}`}
                                  />
                                </div>
                              </>
                            ) : null}

                            <IconButton
                              ariaLabel={isId ? "Perbarui suara neural" : "Refresh neural voice"}
                              disabled={synthesizingVoiceKey === beat.id}
                              onClick={() => void handleRegenerateNeuralVoice(beat.id)}
                              data-testid={`regen-beat-voice-${beat.id}`}
                            >
                              <RefreshCw size={12} />
                            </IconButton>

                            <IconButton
                              ariaLabel={
                                recordingBeatId === beat.id
                                  ? isId
                                    ? "Berhenti merekam"
                                    : "Stop recording"
                                  : isId
                                    ? "Rekam suara sendiri"
                                    : "Record voice"
                              }
                              onClick={() => void handleToggleMicRecord(beat.id)}
                              data-testid={`record-beat-mic-${beat.id}`}
                            >
                              {recordingBeatId === beat.id ? (
                                <Square size={12} />
                              ) : (
                                <Mic size={12} />
                              )}
                            </IconButton>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <Collapsible
                    title={
                      isId
                        ? "Rombak Film dari Prompt atau JSON AI"
                        : "Rebuild from Story Prompt or AI JSON"
                    }
                    testId="story-prompt-rebuild-collapsible"
                  >
                    <Textarea
                      rows={2}
                      value={crewPrompt}
                      onChange={(e) => setCrewPrompt(e.target.value)}
                      placeholder={STUDIO_COPY[locale].crew.promptPlaceholder}
                      testId="crew-prompt-input"
                    />

                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <div style={{ flex: "1 1 110px" }}>
                        <Select
                          compact
                          ariaLabel={isId ? "Durasi cerita" : "Story length"}
                          value={crewDurationTarget}
                          onChange={(val) => setCrewDurationTarget(val as PromptDurationTarget)}
                          options={[
                            {
                              value: "short15s",
                              label: isId ? "Singkat (~15d)" : "Short (~15s)",
                            },
                            {
                              value: "standard",
                              label: isId ? "Multi-Adegan" : "Multi-Scene",
                            },
                            {
                              value: "full60s",
                              label: isId ? "Cerita ~1 Menit" : "Full ~1 Min",
                            },
                          ]}
                          testId="prompt-duration-select"
                        />
                      </div>

                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void triggerCrewBuild()}
                        data-testid="build-film-btn"
                      >
                        <Sparkles size={13} />
                        <span>{STUDIO_COPY[locale].crew.buildFilm}</span>
                      </Button>

                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={openJsonHandover}
                        data-testid="open-byoai-btn"
                      >
                        <FileJson size={13} />
                        <span>JSON</span>
                      </Button>
                    </div>
                  </Collapsible>
                </>
              ) : null}

              {/* ============================================================
                  TAB 2: PANGGUNG (`Stage` — Location, Look, Entities & On-Demand Inspector)
                 ============================================================ */}
              {inspectorTab === "stage" ? (
                <>
                  <div className="mh-field">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                      }}
                    >
                      <span
                        className="ms-eyebrow"
                        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
                      >
                        <MapPin size={11} />
                        <span>
                          {isId
                            ? `Lokasi & Visual · Adegan ${activeActIdx + 1}`
                            : `Location & Look · Scene ${activeActIdx + 1}`}
                        </span>
                      </span>
                      {isMultiSceneDoc && scene.scenes.length > 1 ? (
                        <IconButton
                          ariaLabel={isId ? "Hapus adegan ini" : "Remove this scene"}
                          onClick={() => void handleRemoveActiveSceneAct()}
                          data-testid="remove-scene-act-btn"
                        >
                          <Trash2 size={13} />
                        </IconButton>
                      ) : null}
                    </div>

                    <PropertyRow label={isId ? "Lokasi" : "Location"}>
                      <Select
                        compact
                        ariaLabel={isId ? "Lokasi panggung 3D" : "3D Stage Location"}
                        value={activeAct.environment.builder}
                        onChange={(nextBuilder) =>
                          void patchScene([{ path: `${envPathPrefix}.builder`, value: nextBuilder }])
                        }
                        options={ENVIRONMENT_BUILDER_OPTIONS.map((opt) => ({
                          value: opt.value,
                          label: isId ? opt.id : opt.en,
                        }))}
                        testId="scene-env-builder-select"
                      />
                    </PropertyRow>

                    <PropertyRow label={isId ? "Gaya" : "Style"}>
                      <Select
                        compact
                        ariaLabel={isId ? "Gaya Visual" : "Visual Style"}
                        value={scene.styleId}
                        onChange={(nextStyle) =>
                          void patchScene([{ path: "styleId", value: nextStyle }])
                        }
                        options={availableStyles.map((sp) => ({
                          value: sp.id,
                          label: isId ? sp.titleId : sp.titleEn,
                        }))}
                        testId="studio-style-select"
                      />
                    </PropertyRow>

                    <PropertyRow label={t.lightMoodLabel}>
                      <Select
                        compact
                        ariaLabel={t.lightMoodLabel}
                        value={activeAct.environment.lightMood}
                        onChange={(mood) =>
                          void patchScene([{ path: `${envPathPrefix}.lightMood`, value: mood }])
                        }
                        options={LIGHT_MOOD_OPTIONS.map((m) => ({
                          value: m.value,
                          label: isId ? m.id : m.en,
                        }))}
                        testId="studio-light-mood-select"
                      />
                    </PropertyRow>

                    {activeStylePack && activeStylePack.params.length > 0 ? (
                      <Collapsible
                        title={isId ? "Sesuaikan Detail Visual" : "Fine-Tune Visual Look"}
                        testId="stage-style-params-collapsible"
                      >
                        {activeStylePack.params.map((param) => {
                          const label = isId ? param.labelId : param.labelEn;
                          const currentVal = scene.styleParams[param.key] ?? param.defaultValue;
                          if (param.type !== "number") return null;
                          return (
                            <Slider
                              key={param.key}
                              label={label}
                              value={Number(currentVal)}
                              defaultValue={Number(param.defaultValue)}
                              min={param.min ?? 0}
                              max={param.max ?? 1}
                              step={0.05}
                              onChange={() => {}}
                              onCommit={(next) =>
                                void patchScene([
                                  { path: `styleParams.${param.key}`, value: next },
                                ])
                              }
                            />
                          );
                        })}
                      </Collapsible>
                    ) : null}
                  </div>

                  <div className="ms-section-divider" />

                  {/* Entities in Active Scene: Actors & Props */}
                  <div className="mh-field">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 6,
                        flexWrap: "wrap",
                      }}
                    >
                      <span className="ms-eyebrow">
                        {isId ? "Pemeran & Objek Panggung" : "Actors & Stage Objects"}
                      </span>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleAddCharacter()}
                          data-testid="add-actor-btn"
                        >
                          <Plus size={12} />
                          <span>{isId ? "Pemeran" : "Actor"}</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openSand3dLibrary(null)}
                          data-testid="open-sand3d-library-btn"
                        >
                          <Library size={12} />
                          <span>{isId ? "Pustaka Aset" : "Asset Library"}</span>
                        </Button>
                      </div>
                    </div>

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
                            <span>{actor.displayName || actor.id}</span>
                            <span className="mh-badge" style={{ marginLeft: "auto" }}>
                              {actor.rigStyle === "alamehan"
                                ? "Alamehan"
                                : actor.rigStyle === "alamehan_npc" || actor.rigStyle === "mannequin"
                                  ? "Alamehan NPC"
                                  : actor.rigStyle === "custom_glb"
                                    ? "3D Custom"
                                    : "Legacy Rig"}
                            </span>
                          </button>
                        );
                      })}

                      {activePropsList.map((prop) => {
                        const active = selectedEntityId === prop.id;
                        const propSource = prop.source;
                        const friendlyName =
                          propSource.type === "catalog"
                            ? (allCatalogProps.find((u) => u.id === propSource.assetId)?.[
                                isId ? "titleId" : "titleEn"
                              ] ?? prop.id)
                            : propSource.type === "sand3d"
                              ? propSource.query
                              : prop.id;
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
                              {friendlyName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Contextual Selected Actor Inspector */}
                  {selectedActor ? (
                    <div className="ms-tray-group" data-testid="selected-actor-inspector">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <strong style={{ fontSize: 13 }}>
                          {selectedActor.displayName || selectedActor.id}
                        </strong>
                        <IconButton
                          ariaLabel={isId ? "Hapus pemeran" : "Remove actor"}
                          onClick={() => void handleRemoveSelectedActor()}
                          data-testid="remove-actor-btn"
                        >
                          <Trash2 size={13} />
                        </IconButton>
                      </div>

                      <TextField
                        compact
                        label={isId ? "Nama" : "Name"}
                        value={actorNameDraft}
                        onChange={(e) => setActorNameDraft(e.target.value)}
                        onBlur={() => {
                          const trimmed = actorNameDraft.trim();
                          if (
                            trimmed.length > 0 &&
                            trimmed !== (selectedActor.displayName ?? selectedActor.id)
                          ) {
                            void patchScene([
                              {
                                path: `cast.${selectedActorIdx}.displayName`,
                                value: trimmed,
                              },
                            ]);
                          } else if (trimmed.length === 0) {
                            setActorNameDraft(selectedActor.displayName ?? selectedActor.id);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            (e.currentTarget as HTMLInputElement).blur();
                          }
                        }}
                      />

                      <PropertyRow label={isId ? "Wujud" : "Rig"}>
                        <Segmented<CastRigStyle>
                          ariaLabel={a11y("Actor Rig Style")}
                          value={selectedActor.rigStyle ?? "alamehan"}
                          onChange={(nextStyle) => {
                            const ops: ScenePatchOperation[] = [
                              { path: `cast.${selectedActorIdx}.rigStyle`, value: nextStyle },
                            ];
                            if (nextStyle === "alamehan") {
                              ops.push({
                                path: `cast.${selectedActorIdx}.assetId`,
                                value: "alamehan-character",
                              });
                            } else if (nextStyle === "alamehan_npc") {
                              ops.push({
                                path: `cast.${selectedActorIdx}.assetId`,
                                value: "alamehan-npc",
                              });
                            } else if (
                              nextStyle === "custom_glb" &&
                              !selectedActor.assetId &&
                              savedCustomCharacters[0]
                            ) {
                              ops.push({
                                path: `cast.${selectedActorIdx}.assetId`,
                                value: savedCustomCharacters[0].id,
                              });
                            }
                            void patchScene(ops);
                          }}
                          options={[
                            { value: "alamehan", label: "Alamehan" },
                            { value: "alamehan_npc", label: "Alamehan NPC" },
                            ...(savedCustomCharacters.length > 0 ||
                            selectedActor.rigStyle === "custom_glb"
                              ? [{ value: "custom_glb" as const, label: "3D Custom" }]
                              : []),
                          ]}
                        />
                      </PropertyRow>

                      {selectedActor.rigStyle === "custom_glb" ? (
                        <PropertyRow label={isId ? "Model 3D" : "3D Model"}>
                          <Select
                            compact
                            ariaLabel={isId ? "Model Karakter 3D" : "3D Character Model"}
                            value={selectedActor.assetId ?? savedCustomCharacters[0]?.id ?? ""}
                            onChange={(assetId) =>
                              void patchScene([
                                { path: `cast.${selectedActorIdx}.assetId`, value: assetId },
                              ])
                            }
                            options={savedCustomCharacters.map((c) => ({
                              value: c.id,
                              label: isId ? c.titleId : c.titleEn,
                            }))}
                            testId="actor-custom-glb-select"
                          />
                        </PropertyRow>
                      ) : (
                        <>
                          <PropertyRow label={t.outfitLabel}>
                            <Select
                              compact
                              ariaLabel={t.outfitLabel}
                              value={selectedActor.costumeId ?? "casual-hoodie"}
                              onChange={(costumeId) =>
                                void patchScene([
                                  { path: `cast.${selectedActorIdx}.costumeId`, value: costumeId },
                                ])
                              }
                              options={UPSTREAM_COSTUMES.map((c) => ({
                                value: c.id,
                                label: isId ? c.titleId : c.titleEn,
                              }))}
                            />
                          </PropertyRow>

                          <PropertyRow label={isId ? "Aksen" : "Accessory"}>
                            <Select
                              compact
                              ariaLabel={a11y("Actor Accessory")}
                              value={selectedActor.accessory ?? "none"}
                              onChange={(acc) =>
                                void patchScene([
                                  { path: `cast.${selectedActorIdx}.accessory`, value: acc },
                                ])
                              }
                              options={ACCESSORY_OPTIONS.map((a) => ({
                                value: a.value,
                                label: isId ? a.id : a.en,
                              }))}
                              testId="actor-accessory-select"
                            />
                          </PropertyRow>
                        </>
                      )}

                      <PropertyRow label={t.voiceActorLabel}>
                        <Select
                          compact
                          ariaLabel={t.voiceActorLabel}
                          value={selectVoiceForBeat(scene, { speaker: `actor:${selectedActor.id}` }, selectedActorIdx).voiceId}
                          onChange={(voiceId) =>
                            void patchScene([
                              { path: `cast.${selectedActorIdx}.voiceProfileId`, value: voiceId },
                            ])
                          }
                          options={(scene.episodeLang.startsWith("id") ? EDGE_ID_VOICES : KOKORO_VOICES).map((v) => ({
                            value: v.id,
                            label: isId ? v.labelId : v.labelEn,
                          }))}
                          testId="actor-voice-select"
                        />
                      </PropertyRow>
                    </div>
                  ) : null}

                  {/* Contextual Selected Prop Inspector */}
                  {selectedProp ? (
                    <div className="ms-tray-group" data-testid="selected-prop-inspector">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 6,
                        }}
                      >
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openSand3dLibrary(selectedProp.id)}
                          data-testid="swap-prop-sand3d-btn"
                        >
                          <RefreshCw size={12} />
                          <span>{isId ? "Ganti Aset" : "Swap Asset"}</span>
                        </Button>

                        <IconButton
                          ariaLabel={isId ? "Hapus objek dari adegan" : "Remove prop from scene"}
                          onClick={() => void handleRemoveSelectedProp()}
                          data-testid="remove-prop-btn"
                        >
                          <Trash2 size={13} />
                        </IconButton>
                      </div>

                      {selectedPropJoints.length > 0 ? (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                          <span className="ms-eyebrow">
                            {isId
                              ? `Engsel & Bukaan (${selectedPropJoints.length})`
                              : `Articulated Joints (${selectedPropJoints.length})`}
                          </span>
                          {selectedPropJoints.map((j) => {
                            const activeActVal =
                              activeBeatObj?.propActions.find(
                                (pa) => pa.propId === selectedProp.id && pa.joint === j.id,
                              )?.target ?? j.initial;
                            return (
                              <Slider
                                key={j.id}
                                label={j.id}
                                min={Number(j.min.toFixed(2))}
                                max={Number(j.max.toFixed(2))}
                                step={0.02}
                                defaultValue={j.initial}
                                value={activeActVal}
                                onChange={() => {}}
                                onCommit={(val) =>
                                  void handleSetPropJointActionOnActiveBeat(j.id, val)
                                }
                                testId={`prop-joint-slider-${j.id}`}
                              />
                            );
                          })}
                        </div>
                      ) : null}

                      {selectedProp.placement.mode === "ground" ? (
                        <>
                          <Slider
                            label={isId ? "Posisi Kiri–Kanan (X)" : "Left–Right (X)"}
                            min={-3.5}
                            max={3.5}
                            step={0.05}
                            unit="m"
                            defaultValue={0}
                            value={selectedProp.placement.x}
                            onChange={() => {}}
                            onCommit={(val) =>
                              void patchScene([
                                {
                                  path: `${propsPathPrefix}.${selectedPropIdx}.placement`,
                                  value: { ...selectedProp.placement, x: val },
                                },
                              ])
                            }
                          />
                          <Slider
                            label={isId ? "Kedalaman (Z)" : "Depth (Z)"}
                            min={-4.5}
                            max={1.8}
                            step={0.05}
                            unit="m"
                            defaultValue={-1.2}
                            value={selectedProp.placement.z}
                            onChange={() => {}}
                            onCommit={(val) =>
                              void patchScene([
                                {
                                  path: `${propsPathPrefix}.${selectedPropIdx}.placement`,
                                  value: { ...selectedProp.placement, z: val },
                                },
                              ])
                            }
                          />
                          <Slider
                            label={isId ? "Sudut Putar" : "Rotation"}
                            min={-180}
                            max={180}
                            step={2}
                            unit="°"
                            defaultValue={0}
                            value={selectedProp.placement.yawDeg}
                            onChange={() => {}}
                            onCommit={(val) =>
                              void patchScene([
                                {
                                  path: `${propsPathPrefix}.${selectedPropIdx}.placement`,
                                  value: { ...selectedProp.placement, yawDeg: val },
                                },
                              ])
                            }
                          />
                        </>
                      ) : null}

                      <Slider
                        label={t.scaleLabel}
                        min={0.4}
                        max={2.4}
                        step={0.05}
                        unit="×"
                        defaultValue={1}
                        value={selectedProp.scale ?? 1}
                        onChange={() => {}}
                        onCommit={(val) =>
                          void patchScene([
                            { path: `${propsPathPrefix}.${selectedPropIdx}.scale`, value: val },
                          ])
                        }
                        testId="prop-scale-slider"
                      />

                      <Collapsible
                        title={
                          isId
                            ? "Lanjutan (Dudukan Soket, Bedah 3D & Kamera)"
                            : "Advanced (Socket Mount, 3D Cutaway & Camera)"
                        }
                        icon={<Sliders size={13} />}
                        testId="prop-advanced-collapsible"
                      >
                        <PropertyRow label={isId ? "Gerak Diam" : "Idle Motion"}>
                          <Select
                            compact
                            ariaLabel={a11y("Prop Idle Motion")}
                            value={selectedProp.idleMotion ?? "none"}
                            onChange={(nextIdle) =>
                              void patchScene([
                                {
                                  path: `${propsPathPrefix}.${selectedPropIdx}.idleMotion`,
                                  value: nextIdle as ObjectIdleMotion,
                                },
                              ])
                            }
                            options={OBJECT_IDLE_MOTIONS.map((m) => ({
                              value: m.id,
                              label: isId ? m.titleId : m.titleEn,
                            }))}
                            testId="prop-idle-motion-select"
                          />
                        </PropertyRow>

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
                                      path: `${propsPathPrefix}.${selectedPropIdx}.placement`,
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
                                      path: `${propsPathPrefix}.${selectedPropIdx}.placement`,
                                      value: {
                                        mode: "ground",
                                        x: 0,
                                        z: -1.25,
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

                        {selectedProp.placement.mode === "surface"
                          ? (() => {
                              const carrierId = selectedProp.placement.targetId;
                              const carrierProp = activePropsList.find((p) => p.id === carrierId);
                              const carrierSource = carrierProp?.source;
                              const carrierCat =
                                carrierSource?.type === "catalog"
                                  ? allCatalogProps.find((c) => c.id === carrierSource.assetId)
                                  : carrierSource?.type === "sand3d" &&
                                      carrierSource.fallbackAssetId
                                    ? allCatalogProps.find(
                                        (c) => c.id === carrierSource.fallbackAssetId,
                                      )
                                    : undefined;
                              const socketNames =
                                carrierCat?.sockets && Object.keys(carrierCat.sockets).length >= 2
                                  ? Object.keys(carrierCat.sockets)
                                  : carrierSource?.type === "sand3d"
                                    ? ["top_surface", "interior"]
                                    : [];
                              if (socketNames.length < 2) return null;
                              const activeSocket =
                                selectedProp.placement.socket ?? "top_surface";
                              return (
                                <PropertyRow label={isId ? "Soket" : "Socket"}>
                                  <Select
                                    compact
                                    ariaLabel={a11y("Surface Socket")}
                                    value={
                                      socketNames.includes(activeSocket)
                                        ? activeSocket
                                        : socketNames[0]!
                                    }
                                    onChange={(nextSocket) =>
                                      void patchScene([
                                        {
                                          path: `${propsPathPrefix}.${selectedPropIdx}.placement`,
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
                            })()
                          : null}

                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                          }}
                        >
                          <span className="mh-label">{t.cutawayLabel}</span>
                          <Switch
                            checked={Boolean(selectedProp.cutaway?.enabled)}
                            ariaLabel={t.cutawayLabel}
                            testId="prop-cutaway-switch"
                            onChange={(enabled) =>
                              void patchScene([
                                {
                                  path: `${propsPathPrefix}.${selectedPropIdx}.cutaway`,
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
                              {
                                path: `${propsPathPrefix}.${selectedPropIdx}.explode01`,
                                value: val,
                              },
                            ])
                          }
                          testId="prop-explode-slider"
                        />
                      </Collapsible>
                    </div>
                  ) : null}

                  <Collapsible
                    title={isId ? "Sudut Kamera Adegan" : "Scene Camera Framing"}
                    testId="stage-camera-collapsible"
                  >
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
                        {
                          value: "follow_spline",
                          label: isId ? "Ikuti Jalur" : "Follow Track",
                          glyph: <CameraShotGlyph shot="follow_spline" />,
                        },
                        {
                          value: "crane_reveal",
                          label: isId ? "Derek Naik" : "Crane Reveal",
                          glyph: <CameraShotGlyph shot="crane_reveal" />,
                        },
                        {
                          value: "valley_aerial",
                          label: isId ? "Udara Lembah" : "Valley Aerial",
                          glyph: <CameraShotGlyph shot="valley_aerial" />,
                        },
                      ]}
                    />
                  </Collapsible>
                </>
              ) : null}

              {/* ============================================================
                  TAB 3: SUARA (`Sound & Subtitles` — Music, Auto-SFX, Captions & Format)
                 ============================================================ */}
              {inspectorTab === "sound" ? (
                <>
                  <div className="mh-field">
                    <span className="ms-eyebrow">
                      {isId ? "Musik, Efek Suara & Subtitel" : "Music, Sound Effects & Subtitles"}
                    </span>

                    <PropertyRow label={t.musicScoreLabel}>
                      <Select
                        compact
                        ariaLabel={t.musicScoreLabel}
                        value={scene.music.stemPackId}
                        onChange={(stemId) =>
                          void patchScene([{ path: "music.stemPackId", value: stemId }])
                        }
                        options={UPSTREAM_STEM_PACKS.map((sp) => ({
                          value: sp.id,
                          label: isId ? sp.titleId : sp.titleEn,
                        }))}
                        testId="studio-music-stem-select"
                      />
                    </PropertyRow>

                    <PropertyRow label={isId ? "Atmosfer" : "Ambience"}>
                      <Select
                        compact
                        ariaLabel={a11y("Ambient Place Tone")}
                        value={scene.music.ambientTone ?? "auto"}
                        onChange={(toneVal) =>
                          void patchScene([{ path: "music.ambientTone", value: toneVal }])
                        }
                        options={[
                          {
                            value: "auto",
                            label: isId ? "Otomatis (Sesuai Lokasi)" : "Auto (Match World)",
                          },
                          { value: "room", label: isId ? "Ruang Dalam" : "Quiet Room" },
                          { value: "wind", label: isId ? "Angin Terbuka" : "Open Breeze" },
                          { value: "night", label: isId ? "Malam Tenang" : "Night Air" },
                          { value: "none", label: isId ? "Mati" : "Off" },
                        ]}
                        testId="ambient-tone-select"
                      />
                    </PropertyRow>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span className="mh-label">
                        {isId ? "Efek Suara Otomatis (SFX)" : "Auto Sound Effects (SFX)"}
                      </span>
                      <Switch
                        checked={scene.music.autoSfx !== false}
                        ariaLabel={a11y("Auto Hit-Point SFX")}
                        onChange={(enabled) =>
                          void patchScene([{ path: "music.autoSfx", value: enabled }])
                        }
                        testId="auto-sfx-switch"
                      />
                    </div>

                    <PropertyRow label={isId ? "Subtitel" : "Subtitles"}>
                      <Select
                        compact
                        ariaLabel={isId ? "Gaya Subtitel" : "Subtitle Style"}
                        value={scene.captionStyle ?? "auto"}
                        onChange={(nextCap) =>
                          void patchScene([
                            { path: "captionStyle", value: nextCap as CaptionStyle },
                          ])
                        }
                        options={[
                          { value: "auto", label: isId ? "Otomatis" : "Auto" },
                          { value: "cinema_clean", label: isId ? "Sinema Bersih" : "Clean Cinema" },
                          { value: "karaoke_pill", label: isId ? "Shorts Karaoke" : "Shorts Karaoke" },
                          { value: "none", label: isId ? "Tanpa Subtitel" : "Off" },
                        ]}
                        testId="studio-caption-style-select"
                      />
                    </PropertyRow>

                    <PropertyRow label={isId ? "Format" : "Canvas"}>
                      <Segmented<"9:16" | "16:9" | "1:1">
                        ariaLabel={a11y("Canvas Format")}
                        value={scene.canvasFormat}
                        onChange={(fmt) =>
                          void patchScene([{ path: "canvasFormat", value: fmt }])
                        }
                        options={[
                          { value: "16:9", label: "16:9" },
                          { value: "9:16", label: "9:16" },
                          { value: "1:1", label: "1:1" },
                        ]}
                      />
                    </PropertyRow>

                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={synthesizingVoiceKey !== null}
                      onClick={() => void handleRegenerateNeuralVoice()}
                      data-testid="regen-all-voices-btn"
                    >
                      <Volume2 size={13} />
                      <span>
                        {synthesizingVoiceKey
                          ? isId
                            ? "Menyuarakan..."
                            : "Synthesizing..."
                          : isId
                            ? "Perbarui Seluruh Suara Film"
                            : "Refresh All Film Voices"}
                      </span>
                    </Button>
                  </div>

                  <Collapsible
                    title={isId ? "Profil Publikasi MP4" : "MP4 Publish Profiles"}
                    testId="sound-publish-profiles-collapsible"
                  >
                    <ProfileGrid scene={scene} />
                  </Collapsible>
                </>
              ) : null}
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
