import {
  CHARACTER_MOTION_PRESETS,
  getAllAvailableCatalogProps,
  OBJECT_IDLE_MOTIONS,
  resolveCharacterMotionClipId,
  UPSTREAM_COSTUMES,
  UPSTREAM_STEM_PACKS,
} from "@mehan-studio/assets-core";
import { KOKORO_VOICES } from "@mehan-studio/pipeline/browser";
import {
  type CaptionStyle,
  type CastAccessory,
  type CastRigStyle,
  type ObjectIdleMotion,
  resolveActiveSceneActAtTime,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneBeat,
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
  Popover,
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
  ChevronDown,
  Layers,
  Library,
  MapPin,
  Mic,
  Palette,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Square,
  Trash2,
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
  "story-morning-to-horizon": {
    en: "One Day to the Horizon (1m Story)",
    id: "Sehari Menuju Cakrawala (Cerita 1m)",
    tag: "5 Scenes",
    styleId: "cinema-3d",
  },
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
  "style-6-lakeside-sunset": {
    en: "Lakeside Sunset Terrarium",
    id: "Terarium Senja Tepi Danau",
    tag: "16:9 Cinema",
    styleId: "cinema-3d",
  },
};

function formatHumanEpisodeName(slug: string, locale: "en" | "id", customTitle?: string): string {
  const known = FRIENDLY_EPISODE_LABELS[slug];
  if (known) return locale === "id" ? known.id : known.en;
  if (customTitle && customTitle.trim().length > 0) return customTitle.trim();
  return slug
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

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

const ENVIRONMENT_BUILDER_OPTIONS = [
  { value: "interior_room", en: "Indoor Room / Studio", id: "Kamar / Ruangan" },
  { value: "exterior_road", en: "City Street", id: "Jalan Kota" },
  { value: "forest_clearing", en: "Park & Forest", id: "Taman & Hutan" },
  { value: "coastal_water", en: "Coast & Harbor", id: "Pantai & Pelabuhan" },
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
    builder: "exterior_road",
    lightMood: "daylight",
    timeOfDay01: 0.42,
    titleEn: "City Street",
    titleId: "Jalan Kota",
    props: [
      { assetId: "bus-stop-shelter", x: 1.05, z: -1.65, yawDeg: -12 },
      { assetId: "vintage-bicycle", x: -1.45, z: -1.75, yawDeg: 18 },
      { assetId: "street-lamp", x: 2.05, z: -2.15, yawDeg: 0 },
    ],
    scriptEn: "Stepping out onto the street, a fresh direction opens up right ahead.",
    scriptId: "Melangkah keluar ke jalan kota, arah cerita baru mulai terlihat jelas.",
  },
  {
    builder: "forest_clearing",
    lightMood: "daylight",
    timeOfDay01: 0.45,
    titleEn: "Quiet Park",
    titleId: "Taman Teduh",
    props: [
      { assetId: "park-bench", x: 0.65, z: -1.35, yawDeg: -10 },
      { assetId: "sand3d-pond", x: -1.65, z: -2.1, yawDeg: 0 },
      { assetId: "acoustic-guitar", x: 1.65, z: -1.5, yawDeg: -18 },
    ],
    scriptEn: "Pausing in the quiet park brings the key idea cleanly into focus.",
    scriptId: "Berhenti sejenak di taman yang teduh membuat ide utama makin jernih.",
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
    titleEn: "Harbor Sunset",
    titleId: "Pantai Senja",
    props: [
      { assetId: "coastal-lighthouse", x: 1.35, z: -1.95, yawDeg: -18 },
      { assetId: "wooden-sailboat", x: -1.35, z: -2.05, yawDeg: 16 },
    ],
    scriptEn: "By the water's edge, the journey reaches a clear and memorable finale.",
    scriptId: "Di tepi pantai, perjalanan ini tiba pada akhir yang hangat dan utuh.",
  },
  {
    builder: "interior_room",
    lightMood: "practical_night",
    timeOfDay01: 0.84,
    titleEn: "Night Studio",
    titleId: "Ruang Malam",
    props: [
      { assetId: "studio-desk", x: 0.72, z: -1.28, yawDeg: -14 },
      { assetId: "sand3d-chair", x: -1.28, z: -1.38, yawDeg: 18 },
    ],
    scriptEn: "Back inside the warm room, the finished idea is ready to share.",
    scriptId: "Kembali di ruang hangat, karya yang dirintis kini siap dibagikan.",
  },
];

export function StudioTab() {
  const locale = useStudioStore((s) => s.locale);
  const episodes = useStudioStore((s) => s.episodes);
  const activeSlug = useStudioStore((s) => s.activeSlug);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const stylePacks = useStudioStore((s) => s.stylePacks);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const setPlayheadSec = useStudioStore((s) => s.setPlayheadSec);
  const setIsPlaying = useStudioStore((s) => s.setIsPlaying);
  const loadState = useStudioStore((s) => s.loadState);
  const setNewFilmOpen = useStudioStore((s) => s.setNewFilmOpen);
  const selectedEntityId = useStudioStore((s) => s.selectedEntityId);
  const selectEntity = useStudioStore((s) => s.selectEntity);
  const patchScene = useStudioStore((s) => s.patchScene);
  const uploadRecordedBeatVoice = useStudioStore((s) => s.uploadRecordedBeatVoice);
  const synthesizeNeuralVoice = useStudioStore((s) => s.synthesizeNeuralVoice);
  const openSand3dLibrary = useStudioStore((s) => s.openSand3dLibrary);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const localAssetBank = useStudioStore((s) => s.localAssetBank);
  const showToast = useStudioStore((s) => s.showToast);

  const [micMetrics, setMicMetrics] = useState<MicDspMetrics | null>(null);
  const [editingBeatId, setEditingBeatId] = useState<string | null>(null);
  const [beatDraftText, setBeatDraftText] = useState("");
  const [openAudioBeatId, setOpenAudioBeatId] = useState<string | null>(null);
  const [beatSceneFilter, setBeatSceneFilter] = useState<"all" | "active">("all");
  const [addPropAssetId, setAddPropAssetId] = useState("sand3d-chair");
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [recordingBeatId, setRecordingBeatId] = useState<string | null>(null);
  const [voicingBeatId, setVoicingBeatId] = useState<string | null>(null);
  const [addingSceneAct, setAddingSceneAct] = useState(false);
  const activeMicRef = useRef<ActiveMicRecordingSession | null>(null);

  useEffect(() => {
    setEditingBeatId(null);
    setOpenAudioBeatId(null);
    activeMicRef.current?.cancel();
    activeMicRef.current = null;
    setRecordingBeatId(null);
  }, [activeSlug]);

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
  const isId = locale === "id";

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
            isId
              ? "Panggung 3D siap untuk cerita pertamamu"
              : "Your 3D stage is ready for its first story"
          }
          description={
            isId
              ? "Tulis satu ide cerita apa saja atau muat contoh film multi-adegan bawaan."
              : "Start any animated story from one plain sentence or load the built-in sample films."
          }
          action={
            <>
              <Button variant="primary" onClick={() => setNewFilmOpen(true)}>
                <Plus size={15} />
                <span>{isId ? "Buat Film Baru" : "Create New Film"}</span>
              </Button>
              <Button variant="secondary" onClick={() => void loadState()}>
                <Sparkles size={15} />
                <span>{isId ? "Muat Koleksi Awal" : "Load Starter Films"}</span>
              </Button>
            </>
          }
        />
      </div>
    );
  }

  // Resolve Multi-Scene Acts (`scenes[]` or unified Act 0)
  const isMultiSceneDoc = scene.scenes.length > 0;
  const resolvedActs = resolveEffectiveSceneActs(scene, wordMap ?? undefined);
  const activeAct = wordMap
    ? resolveActiveSceneActAtTime(scene, wordMap, playheadSec).activeAct
    : resolvedActs[0]!;
  const activeActIdx = activeAct.index;
  const activePropsList = isMultiSceneDoc
    ? (scene.scenes[activeActIdx]?.props ?? [])
    : scene.props;
  const propsPathPrefix = isMultiSceneDoc ? `scenes.${activeActIdx}.props` : "props";
  const envPathPrefix = isMultiSceneDoc
    ? `scenes.${activeActIdx}.environment`
    : "environment";

  const selectedActorIdx = Math.max(
    0,
    scene.cast.findIndex((a) => a.id === selectedEntityId),
  );
  const selectedActor = scene.cast[selectedActorIdx] ?? scene.cast[0];

  const selectedPropIdx = activePropsList.findIndex((p) => p.id === selectedEntityId);
  const selectedProp =
    selectedPropIdx >= 0 ? activePropsList[selectedPropIdx] : activePropsList[0];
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
    currentCamFraming?.kind === "preset" && currentCamFraming.shot !== "top_down"
      ? currentCamFraming.shot
      : "";

  const handleSelectCameraShot = (shot: CameraPresetShot) => {
    const subjectId =
      shot === "macro_prop"
        ? (selectedProp?.id ?? activePropsList[0]?.id ?? scene.cast[0]?.id ?? "subject")
        : (selectedActor?.id ?? scene.cast[0]?.id ?? activePropsList[0]?.id ?? "subject");
    const fovDeg = shot === "isometric_telephoto" ? 14 : shot === "macro_prop" ? 28 : 35;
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

  const handleAddSceneAct = async () => {
    if (addingSceneAct) return;
    setAddingSceneAct(true);
    try {
      const usedBuilders = new Set(resolvedActs.map((a) => a.environment.builder));
      const preset =
        NEXT_SCENE_PRESETS.find((p) => !usedBuilders.has(p.builder)) ??
        NEXT_SCENE_PRESETS[resolvedActs.length % NEXT_SCENE_PRESETS.length]!;

      const nextActNum = resolvedActs.length + 1;
      const nextActId = `s${String(nextActNum).padStart(2, "0")}`;
      const nextBeatNum = scene.beats.length + 1;
      const nextBeatId = `b${String(nextBeatNum).padStart(2, "0")}`;
      const nextCamNum = scene.cameraTrack.length + 1;
      const nextCamId = `cam-${String(nextCamNum).padStart(2, "0")}`;
      const leadId = scene.cast[0]?.id ?? "lead";

      // When upgrading a single-scene doc into multi-scene, materialize Act 0 into `scenes[0]` first!
      const existingScenes: StorySceneAct[] = isMultiSceneDoc
        ? [...scene.scenes]
        : [
            {
              id: "s01",
              title: isId ? "Adegan 1 · Pembuka" : "Scene 1 · Opening",
              transition: "cut",
              environment: structuredClone(scene.environment),
              castPlacements: scene.cast.map((c) => ({
                actorId: c.id,
                placement: structuredClone(c.initialPlacement),
                visible: true,
              })),
              props: structuredClone(scene.props),
            },
          ];

      const newActProps: StorySceneAct["props"] = preset.props.map((p, idx) => ({
        id: `${nextActId}p-${idx + 1}-${p.assetId.split("-")[0]}`,
        source: { type: "catalog" as const, assetId: p.assetId },
        placement: { mode: "ground" as const, x: p.x, z: p.z, yawDeg: p.yawDeg },
        scale: 1,
        explode01: 0,
      }));

      const appendedAct: StorySceneAct = {
        id: nextActId,
        title: `${isId ? `Adegan ${nextActNum}` : `Scene ${nextActNum}`} · ${isId ? preset.titleId : preset.titleEn}`,
        transition: nextActNum % 2 === 0 ? "whip_pan" : "crossfade",
        environment: {
          builder: preset.builder,
          params: {},
          lightMood: preset.lightMood,
          timeOfDay01: preset.timeOfDay01,
        },
        castPlacements: scene.cast.map((c, idx) => ({
          actorId: c.id,
          placement: {
            mode: "ground" as const,
            x: idx === 0 ? -0.76 : 0.82,
            z: -0.24,
            yawDeg: idx === 0 ? 20 : -22,
          },
          visible: true,
        })),
        props: newActProps,
      };

      const existingBeatsTagged = scene.beats.map((b) => ({
        ...b,
        sceneId: b.sceneId ?? "s01",
      }));

      const nextBeats = [
        ...existingBeatsTagged,
        {
          id: nextBeatId,
          sceneId: nextActId,
          speaker: scene.cast[0] ? `actor:${leadId}` : "narrator",
          rawScript: isId ? preset.scriptId : preset.scriptEn,
          actions: scene.cast[0]
            ? [
                {
                  at: { kind: "word" as const, beatId: nextBeatId, wordIndex: 0, offsetSec: 0 },
                  actorId: scene.cast[0].id,
                  clip: "explain",
                  ...(newActProps[0] ? { lookAtId: newActProps[0].id } : {}),
                },
              ]
            : [],
          hudOverlays: [],
          propActions: [],
          sfxCues: [],
        },
      ];

      const nextCameraTrack = [
        ...scene.cameraTrack,
        {
          id: nextCamId,
          at: { kind: "word" as const, beatId: nextBeatId, wordIndex: 0, offsetSec: 0 },
          framing: {
            kind: "preset" as const,
            shot: "establishing_wide" as const,
            subjectId: scene.cast[0]?.id ?? newActProps[0]?.id ?? "stage",
            orbitDeg: nextActNum % 2 === 0 ? -8 : 8,
            fovDeg: 35,
          },
          shakePreset: "handheld_subtle" as const,
        },
      ];

      const ops: ScenePatchOperation[] = [
        { path: "scenes", value: [...existingScenes, appendedAct] },
        { path: "props", value: [] },
        { path: "beats", value: nextBeats },
        { path: "cameraTrack", value: nextCameraTrack },
        { path: "durationMode", value: "standard" },
        { path: "maxDurationSec", value: Math.max(90, scene.maxDurationSec) },
      ];

      const ok = await patchScene(ops, { unlock: true });
      if (ok) {
        const updatedScene = useStudioStore.getState().scene;
        const updatedWm = useStudioStore.getState().wordMap;
        if (updatedScene && updatedWm) {
          const nextResolved = resolveEffectiveSceneActs(updatedScene, updatedWm);
          const target = nextResolved.find((a) => a.id === nextActId);
          if (target) {
            setIsPlaying(false);
            setPlayheadSec(target.startSec + 0.05);
          }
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
    const rawSafeBeats =
      remainingBeats.length > 0
        ? remainingBeats
        : scene.beats.slice(0, 1).map((b) => ({ ...b, sceneId: fallbackSceneId }));
    const keptBeatIds = new Set(rawSafeBeats.map((b) => b.id));
    const keptPropIds = new Set<string>([
      ...scene.props.map((p) => p.id),
      ...remainingScenes.flatMap((s) => s.props.map((p) => p.id)),
    ]);

    const reanchorToOwnBeat = (
      at: SceneBeat["actions"][number]["at"],
      ownBeatId: string,
    ): SceneBeat["actions"][number]["at"] =>
      at.kind === "word" && !keptBeatIds.has(at.beatId)
        ? { kind: "word", beatId: ownBeatId, wordIndex: 0, offsetSec: 0 }
        : at;

    const safeBeats = rawSafeBeats.map((b) => ({
      ...b,
      actions: b.actions.map((a) => ({ ...a, at: reanchorToOwnBeat(a.at, b.id) })),
      hudOverlays: b.hudOverlays.map((h) => ({ ...h, at: reanchorToOwnBeat(h.at, b.id) })),
      propActions: b.propActions
        .filter((pa) => keptPropIds.has(pa.propId))
        .map((pa) => ({ ...pa, at: reanchorToOwnBeat(pa.at, b.id) })),
      sfxCues: b.sfxCues.map((sfx) => ({ ...sfx, at: reanchorToOwnBeat(sfx.at, b.id) })),
    }));

    const validEntityIds = new Set<string>([
      ...scene.cast.map((c) => c.id),
      ...keptPropIds,
    ]);
    const fallbackSubjectId =
      scene.cast[0]?.id ?? remainingScenes[0]?.props[0]?.id ?? scene.props[0]?.id ?? null;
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

  const handleAddCatalogProp = async () => {
    const count = activePropsList.length + 1;
    const prefix = isMultiSceneDoc ? `${activeAct.id}p` : "prop";
    const newId = `${prefix}-${count}-${addPropAssetId.split("-")[0]}`;
    const nextProps = [
      ...activePropsList,
      {
        id: newId,
        source: { type: "catalog" as const, assetId: addPropAssetId },
        placement: {
          mode: "ground" as const,
          x: Number((((count % 3) - 1) * 1.05).toFixed(2)),
          z: Number((-1.35 - Math.floor(count / 3) * 0.65).toFixed(2)),
          yawDeg: 12,
        },
        scale: 1,
        explode01: 0,
      },
    ];
    const ok = await patchScene([{ path: propsPathPrefix, value: nextProps }]);
    if (ok) {
      await selectEntity(newId);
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
    const defaultNames = isId ? ["Raka", "Naya", "Bima", "Sari"] : ["Milo", "Nora", "Aria", "Leo"];
    const slot = scene.cast.length;
    const xPos = slot % 2 === 0 ? -0.72 : 0.72;
    const yaw = slot % 2 === 0 ? 18 : -18;
    const newActor = {
      id: nextId,
      displayName: defaultNames[slot % defaultNames.length]!,
      rigStyle: "stickman" as const,
      costumeId: UPSTREAM_COSTUMES[slot % UPSTREAM_COSTUMES.length]?.id ?? "studio-casual",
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
    const nextIdx = scene.beats.length + 1;
    const nextId = `b${String(nextIdx).padStart(2, "0")}`;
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

  const gridStateClass =
    leftCollapsed && rightCollapsed
      ? "is-both-collapsed"
      : leftCollapsed
        ? "is-left-collapsed"
        : rightCollapsed
          ? "is-right-collapsed"
          : "";

  void localAssetBank;
  const allCatalogProps = getAllAvailableCatalogProps();

  const surfaceCarrier = activePropsList.find((p) => {
    if (p.id === selectedProp?.id) return false;
    // Prevent 2-prop `A <-> B` surface mounting cycles and only offer genuine surface carriers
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
  const availableStyles =
    stylePacks.length > 0
      ? stylePacks
      : [
          { id: "cinema-3d", titleEn: "Tactical 3D Cinema", titleId: "Sinema 3D Taktis" },
          { id: "illustrated-2d", titleEn: "Illustrated 2.5D", titleId: "Ilustrasi 2.5D" },
          { id: "ink-storybook", titleEn: "Ink Storybook", titleId: "Buku Cerita Tinta" },
          { id: "pixel-diorama", titleEn: "Pixel-3D Diorama", titleId: "Diorama Piksel-3D" },
          { id: "whitebox-lab", titleEn: "Whitebox Telemetry", titleId: "Whitebox Telemetri" },
        ];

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

  return (
    <div className="ms-studio-shell" data-testid="panel-studio">
      {/* Calm Universal Director Bar: Panel Toggle + Project Switcher + Multi-Scene Strip + Look & Mood Popover */}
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
          <PanelToggleButton
            side="left"
            collapsed={leftCollapsed}
            onToggle={() => setLeftCollapsed((v) => !v)}
            ariaLabel={t.toggleLeftPanel}
            testId="toggle-left-panel-btn"
          />

          {episodes.length > 0 ? (
            <div style={{ width: 192, flexShrink: 0 }} className="ms-hide-mobile">
              <Select
                compact
                ariaLabel={isId ? "Pilih Proyek Film" : "Switch Film Project"}
                value={activeSlug}
                onChange={(slug) => {
                  if (slug !== activeSlug) void loadState(slug);
                }}
                options={episodes.map((slug) => ({
                  value: slug,
                  label: formatHumanEpisodeName(
                    slug,
                    locale,
                    slug === activeSlug ? scene.title : undefined,
                  ),
                }))}
                testId="project-switcher-select"
              />
            </div>
          ) : null}

          {/* Visual Multi-Scene Strip (`Adegan 1 -> Adegan 2 -> ...` + `+ Adegan`) */}
          <div className="ms-scene-strip" data-testid="multi-scene-strip">
            {resolvedActs.map((act) => {
              const isCurrent = act.id === activeAct.id;
              const envMeta = ENVIRONMENT_BUILDER_OPTIONS.find(
                (o) => o.value === act.environment.builder,
              );
              const shortLoc = envMeta ? (isId ? envMeta.id : envMeta.en) : act.title;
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

        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <Popover
            variant="secondary"
            align="end"
            triggerIcon={<Palette size={13} />}
            triggerLabel={isId ? "Gaya & Suasana" : "Look & Mood"}
            ariaLabel={isId ? "Gaya Visual, Cahaya & Musik" : "Visual Style, Light & Music"}
            testId="mood-score-popover"
          >
            <PropertyRow label={isId ? "Visual" : "Style"}>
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

            <PropertyRow label={isId ? "Subtitel" : "Subtitles"}>
              <Select
                compact
                ariaLabel={isId ? "Gaya Subtitel" : "Subtitle Style"}
                value={scene.captionStyle ?? "auto"}
                onChange={(nextCap) =>
                  void patchScene([{ path: "captionStyle", value: nextCap as CaptionStyle }])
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
          </Popover>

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
        {/* Left Pane: Active Scene Location, 3D Stickman Cast, Asset-First Props & Tier-3 Sound/Mic */}
        {!leftCollapsed ? (
          <aside className="ms-panel">
            <div className="ms-panel-head">
              <span className="ms-panel-title">
                {isId ? `Panggung · Adegan ${activeActIdx + 1}` : `Stage · Scene ${activeActIdx + 1}`}
              </span>
              <span className="ms-badge ms-mono">
                {scene.cast.length + activePropsList.length}
              </span>
            </div>

            <div className="ms-scroll-body">
              {/* Group 1: Active Scene Location (<= 2 items) */}
              <div className="ms-field">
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
                    <span>{isId ? "Lokasi Adegan" : "Scene Location"}</span>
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
              </div>

              <div className="ms-section-divider" />

              {/* Group 2: Cast (3D Stickman / Mannequin / Cast-Free Object Cinema) */}
              <div className="ms-field">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                  }}
                >
                  <span className="ms-eyebrow">{t.castHeading}</span>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                    {selectedActor ? (
                      <IconButton
                        ariaLabel={isId ? "Hapus pemeran terpilih" : "Remove selected actor"}
                        onClick={() => void handleRemoveSelectedActor()}
                        data-testid="remove-selected-actor-btn"
                      >
                        <Trash2 size={12} />
                      </IconButton>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleAddCharacter()}
                      data-testid="add-character-btn"
                    >
                      <Plus size={12} />
                      <span>{isId ? "Karakter" : "Actor"}</span>
                    </Button>
                  </div>
                </div>
                {scene.cast.length === 0 ? (
                  <p className="ms-help" style={{ margin: 0 }} data-testid="cast-empty-object-note">
                    {isId
                      ? "Mode Sinema Objek aktif (panggung fokus pada objek & narator)."
                      : "Object-Only Cinema mode active (stage focused on props & narrator)."}
                  </p>
                ) : null}
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  {scene.cast.map((actor) => {
                    const active = selectedEntityId === actor.id;
                    const rigKind = actor.rigStyle ?? "stickman";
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
                          {actor.displayName ? `${actor.displayName} (${actor.id})` : actor.id}
                        </span>
                        <span className="ms-badge" style={{ marginLeft: "auto" }}>
                          {rigKind === "stickman" ? "Stickman 3D" : "Mannequin"}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedActor ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                    <Segmented<CastRigStyle>
                      ariaLabel={isId ? "Gaya Karakter" : "Character Style"}
                      value={selectedActor.rigStyle ?? "stickman"}
                      onChange={(nextRig) =>
                        void patchScene([
                          { path: `cast.${selectedActorIdx}.rigStyle`, value: nextRig },
                        ])
                      }
                      testIdPrefix="actor-rig-style"
                      options={[
                        { value: "stickman", label: "Stickman 3D" },
                        { value: "mannequin", label: isId ? "Manekin" : "Mannequin" },
                      ]}
                    />

                    <PropertyRow label={isId ? "Aksen" : "Detail"}>
                      <Select
                        compact
                        ariaLabel={isId ? "Aksesoris Karakter" : "Character Accessory"}
                        value={selectedActor.accessory ?? "none"}
                        onChange={(acc) =>
                          void patchScene([
                            {
                              path: `cast.${selectedActorIdx}.accessory`,
                              value: acc as CastAccessory,
                            },
                          ])
                        }
                        options={ACCESSORY_OPTIONS.map((a) => ({
                          value: a.value,
                          label: isId ? a.id : a.en,
                        }))}
                        testId="actor-accessory-select"
                      />
                    </PropertyRow>

                    <Collapsible
                      title={isId ? "Suara & Kostum Karakter" : "Voice & Outfit Details"}
                      testId="actor-details-collapsible"
                    >
                      <PropertyRow label={t.voiceActorLabel}>
                        <Select
                          compact
                          ariaLabel="Actor neural voice"
                          value={
                            (selectedActor.voiceProfileId as string | undefined) ?? "bm_george"
                          }
                          onChange={(nextVoice) =>
                            void patchScene([
                              {
                                path: `cast.${selectedActorIdx}.voiceProfileId`,
                                value: nextVoice,
                              },
                            ])
                          }
                          options={KOKORO_VOICES.map((v) => ({
                            value: v.id,
                            label: isId ? v.labelId : v.labelEn,
                          }))}
                          testId="actor-voice-select"
                        />
                      </PropertyRow>

                      <PropertyRow label={t.outfitLabel}>
                        <Select
                          compact
                          ariaLabel="Actor outfit"
                          value={selectedActor.costumeId}
                          onChange={(nextCostume) =>
                            void patchScene([
                              {
                                path: `cast.${selectedActorIdx}.costumeId`,
                                value: nextCostume,
                              },
                            ])
                          }
                          options={UPSTREAM_COSTUMES.map((c) => ({
                            value: c.id,
                            label: isId ? c.titleId : c.titleEn,
                          }))}
                          testId="actor-costume-select"
                        />
                      </PropertyRow>

                      <Segmented<"slim" | "regular" | "stocky">
                        ariaLabel={t.buildLabel}
                        value={selectedActor.bodyBuild ?? "regular"}
                        onChange={(nextBuild) =>
                          void patchScene([
                            {
                              path: `cast.${selectedActorIdx}.bodyBuild`,
                              value: nextBuild,
                            },
                          ])
                        }
                        options={[
                          { value: "slim", label: t.builds.slim },
                          { value: "regular", label: t.builds.regular },
                          { value: "stocky", label: t.builds.stocky },
                        ]}
                      />
                    </Collapsible>
                  </div>
                ) : null}
              </div>

              <div className="ms-section-divider" />

              {/* Group 3: Asset-First 3D Props (75+ Local Sand3D/Everyday + 100K Sand3D Hub Drawer) */}
              <div className="ms-field">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 6,
                  }}
                >
                  <span className="ms-eyebrow">{t.propsHeading}</span>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setActiveTab("assets")}
                      data-testid="jump-to-assets-tab-btn"
                    >
                      <Box size={12} />
                      <span>{isId ? "Bank Aset" : "Asset Bank"}</span>
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => openSand3dLibrary(null)}
                      data-testid="open-sand3d-library-btn"
                    >
                      <Library size={12} />
                      <span>Sand3D Vault</span>
                    </Button>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  {activePropsList.map((prop) => {
                    const active = selectedEntityId === prop.id;
                    const propSource = prop.source;
                    const isSand3d =
                      propSource.type === "sand3d" ||
                      (propSource.type === "catalog" &&
                        propSource.assetId.startsWith("sand3d-"));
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
                        {isSand3d ? (
                          <span className="ms-badge is-primary" style={{ marginLeft: "auto" }}>
                            Sand3D
                          </span>
                        ) : null}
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
                      options={allCatalogProps.map((p) => ({
                        value: p.id,
                        label: isId ? p.titleId : p.titleEn,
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
                  <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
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
                        onClick={() => openSand3dLibrary(selectedProp.id)}
                        data-testid="swap-prop-sand3d-btn"
                      >
                        <RefreshCw size={12} />
                        <span>{isId ? "Ganti (Vault)" : "Swap (Vault)"}</span>
                      </Button>

                      <IconButton
                        ariaLabel={isId ? "Hapus aset dari adegan" : "Remove prop from scene"}
                        onClick={() => void handleRemoveSelectedProp()}
                        data-testid="remove-prop-btn"
                      >
                        <Trash2 size={13} />
                      </IconButton>
                    </div>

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
                        void patchScene([
                          { path: `${propsPathPrefix}.${effectivePropIdx}.scale`, value: val },
                        ])
                      }
                      testId="prop-scale-slider"
                    />

                    <PropertyRow label={isId ? "Gerak Diam" : "Idle Motion"}>
                      <Select
                        compact
                        ariaLabel="Prop Idle Motion"
                        value={selectedProp.idleMotion ?? "none"}
                        onChange={(nextIdle) =>
                          void patchScene([
                            {
                              path: `${propsPathPrefix}.${effectivePropIdx}.idleMotion`,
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

                    <Collapsible
                      title={isId ? "Tata Letak & Bedah 3D" : "Placement & 3D Cutaway"}
                      icon={<Sliders size={13} />}
                      testId="prop-advanced-collapsible"
                    >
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
                                    path: `${propsPathPrefix}.${effectivePropIdx}.placement`,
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
                                    path: `${propsPathPrefix}.${effectivePropIdx}.placement`,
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
                                : undefined;
                            const socketNames = Object.keys(carrierCat?.sockets ?? {});
                            if (socketNames.length < 2) return null;
                            const activeSocket =
                              selectedProp.placement.socket ?? "top_surface";
                            return (
                              <PropertyRow label={isId ? "Soket" : "Socket"}>
                                <Select
                                  compact
                                  ariaLabel="Surface Socket"
                                  value={
                                    socketNames.includes(activeSocket)
                                      ? activeSocket
                                      : socketNames[0]!
                                  }
                                  onChange={(nextSocket) =>
                                    void patchScene([
                                      {
                                        path: `${propsPathPrefix}.${effectivePropIdx}.placement`,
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
                        <span className="ms-label">{t.cutawayLabel}</span>
                        <Switch
                          checked={Boolean(selectedProp.cutaway?.enabled)}
                          ariaLabel={t.cutawayLabel}
                          testId="prop-cutaway-switch"
                          onChange={(enabled) =>
                            void patchScene([
                              {
                                path: `${propsPathPrefix}.${effectivePropIdx}.cutaway`,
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
                              path: `${propsPathPrefix}.${effectivePropIdx}.explode01`,
                              value: val,
                            },
                          ])
                        }
                        testId="prop-explode-slider"
                      />
                    </Collapsible>
                  </div>
                ) : null}
              </div>

              <div className="ms-section-divider" />

              {/* Group 4: Tier-3 Collapsible for Auto/Manual Sound Design & Studio Mic Check */}
              <Collapsible
                title={isId ? "Efek Suara & Mikrofon" : "Sound Effects & Mic"}
                icon={<Volume2 size={13} />}
                badge={
                  <span className="ms-badge is-primary">
                    {scene.music.autoSfx !== false
                      ? isId
                        ? "Otomatis"
                        : "Auto"
                      : "Manual"}
                  </span>
                }
                testId="sound-mic-collapsible"
              >
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 8 }}
                  data-testid="sound-director-card"
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span className="ms-label">
                      {isId ? "SFX Otomatis (Aksi & Kamera)" : "Auto Hit-Point SFX"}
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

                  <PropertyRow label={isId ? "Atmosfer" : "Ambience"}>
                    <Select
                      compact
                      ariaLabel="Ambient Place Tone"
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

                  <div className="ms-section-divider" />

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
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: "var(--mds-success)",
                        }}
                      >
                        {t.micReadyMsg}
                      </span>
                      <span className="ms-mono ms-help">
                        Out {micMetrics.outputRmsDb.toFixed(1)} dB · Peak{" "}
                        {micMetrics.peakDb.toFixed(1)} dB
                      </span>
                    </div>
                  ) : null}
                </div>
              </Collapsible>
            </div>
          </aside>
        ) : null}

        {/* Center Main Stage: Calm Story Bar + Elevated Stage Card (3D Canvas + Timeline) */}
        <main className="ms-stage-col">
          <CrewProgressRail />
          <div className="ms-stage-card">
            <StageCanvas />
            <BeatTimeline />
          </div>
        </main>

        {/* Right Pane: Camera Framing + Anti-Card-Wall Divided Story Beats + Tier-3 Advanced */}
        {!rightCollapsed ? (
          <aside className="ms-panel">
            <div className="ms-panel-head">
              <span className="ms-panel-title">
                {isId ? "Cerita & Kamera" : "Story & Camera"}
              </span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleAddBeat()}
                data-testid="add-beat-btn"
              >
                <Plus size={13} />
                <span>{isId ? "Dialog" : "Beat"}</span>
              </Button>
            </div>

            <div className="ms-scroll-body">
              {/* Group 1: Visual Camera Shot Selector */}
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

              {/* Group 2: Anti-Card-Wall Divided Story Beats (3 calm controls visible, Audio/SFX on demand) */}
              <div className="ms-field">
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                  }}
                >
                  <span className="ms-eyebrow">{t.scriptBeatsHeading}</span>
                  {isMultiSceneDoc ? (
                    <Segmented<"all" | "active">
                      ariaLabel="Beat Scene Filter"
                      value={beatSceneFilter}
                      onChange={setBeatSceneFilter}
                      options={[
                        { value: "all", label: isId ? "Semua" : "All" },
                        {
                          value: "active",
                          label: isId
                            ? `Adegan ${activeActIdx + 1}`
                            : `Scene ${activeActIdx + 1}`,
                        },
                      ]}
                    />
                  ) : null}
                </div>

                <div className="ms-divided-list">
                  {visibleBeats.map(({ beat, bIdx }) => {
                    const isEditing = editingBeatId === beat.id;
                    const isAudioOpen = openAudioBeatId === beat.id;
                    const primaryActorId = beat.speaker.startsWith("actor:")
                      ? beat.speaker.slice("actor:".length)
                      : scene.cast[0]?.id;
                    const currentClip = beat.actions[0]?.clip ?? "idle";
                    const beatActIdx = resolvedActs.findIndex((a) =>
                      a.beatIds.includes(beat.id),
                    );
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
                              className="ms-badge is-primary ms-mono"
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
                            {isMultiSceneDoc && beatActIdx >= 0 ? (
                              <span className="ms-badge">
                                {isId ? `Adegan ${beatActIdx + 1}` : `Scene ${beatActIdx + 1}`}
                              </span>
                            ) : null}
                            {beat.recordedAudioPath ? (
                              <span
                                className="ms-badge is-success"
                                title={t.beatVoiceReadyBadge}
                              >
                                ✓ {isId ? "Suara" : "Voice"}
                              </span>
                            ) : null}
                          </div>

                          <div style={{ width: 112 }}>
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
                                {isId ? "Simpan" : "Apply"}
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
                                ? "Klik untuk mengedit dialog & teks"
                                : "Click to edit dialogue & captions"
                            }
                            data-testid={`beat-script-trigger-${beat.id}`}
                          >
                            {beat.rawScript}
                          </button>
                        )}

                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {primaryActorId ? (
                            <div style={{ flex: "1 1 0", minWidth: 0 }}>
                              <Select
                                compact
                                ariaLabel={`${t.actorActionLabel} ${beat.id}`}
                                value={resolveCharacterMotionClipId(currentClip)}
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
                                options={CHARACTER_MOTION_PRESETS.map((preset) => ({
                                  value: preset.id,
                                  label: isId ? preset.titleId : preset.titleEn,
                                }))}
                              />
                            </div>
                          ) : null}

                          <Button
                            variant={isAudioOpen ? "secondary" : "ghost"}
                            size="sm"
                            aria-expanded={isAudioOpen}
                            onClick={() =>
                              setOpenAudioBeatId((cur) => (cur === beat.id ? null : beat.id))
                            }
                            data-testid={`beat-audio-toggle-${beat.id}`}
                          >
                            <Volume2 size={12} />
                            <span>{isId ? "Suara & SFX" : "Voice & SFX"}</span>
                            <ChevronDown size={12} />
                          </Button>
                        </div>

                        {isAudioOpen ? (
                          <div
                            className="ms-tray-group"
                            style={{ marginTop: 2 }}
                            data-testid={`beat-audio-panel-${beat.id}`}
                          >
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 6,
                                flexWrap: "wrap",
                              }}
                            >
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
                                      showToast(
                                        err instanceof Error ? err.message : String(err),
                                      );
                                    }
                                    return;
                                  }
                                  activeMicRef.current?.cancel();
                                  try {
                                    const sess = await startBeatMicRecording();
                                    activeMicRef.current = sess;
                                    setRecordingBeatId(beat.id);
                                  } catch (err) {
                                    showToast(
                                      err instanceof Error ? err.message : String(err),
                                    );
                                  }
                                }}
                                data-testid={`record-beat-voice-btn-${beat.id}`}
                              >
                                {recordingBeatId === beat.id ? (
                                  <Square size={12} />
                                ) : (
                                  <Mic size={13} />
                                )}
                                <span>
                                  {recordingBeatId === beat.id
                                    ? t.stopRecordBtn
                                    : t.recordMicBtn}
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
                                    label: isId ? "Otomatis + Manual" : "Auto + Manual",
                                  },
                                  {
                                    value: "manual",
                                    label: isId ? "Hanya Manual" : "Manual Only",
                                  },
                                  {
                                    value: "muted",
                                    label: isId ? "Bisukan SFX" : "Mute Beat SFX",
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
                                    title={isId ? "Hapus SFX manual" : "Remove manual SFX"}
                                    onClick={() => {
                                      const nextCues = beat.sfxCues.filter(
                                        (_, i) => i !== cIdx,
                                      );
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
                              {(
                                [
                                  "whoosh",
                                  "impact",
                                  "riser",
                                  "shimmer",
                                  "splash",
                                  "tick",
                                ] as const
                              ).map((cueId) => (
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
                              ))}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="ms-section-divider" />

              {/* Group 3: Tier-3 Collapsible for Advanced Locks & Channel Preview Grid */}
              <Collapsible
                title={isId ? "Kunci Editan & Kisi Pratinjau" : "Protected Edits & Shot Grid"}
                icon={<Layers size={13} />}
                badge={
                  scene.userLockedPaths.length > 0 ? (
                    <span className="ms-badge is-primary ms-mono">
                      {scene.userLockedPaths.length}
                    </span>
                  ) : undefined
                }
                testId="advanced-director-collapsible"
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span className="ms-eyebrow">{t.lockedPathsHeading}</span>
                  {scene.userLockedPaths.length > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        void patchScene([{ path: "userLockedPaths", value: [] }], {
                          unlock: true,
                        })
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

                <div className="ms-section-divider" />
                <ProfileGrid scene={scene} />
              </Collapsible>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
