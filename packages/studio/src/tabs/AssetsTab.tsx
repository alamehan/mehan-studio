import {
  type CatalogPropEntry,
  CHARACTER_MOTION_CATEGORIES,
  CHARACTER_MOTION_PRESETS,
  type CharacterMotionCategory,
  type CharacterMotionPreset,
  findCatalogProp,
  findMotionClipById,
  getAllAvailableCatalogProps,
  getAllAvailableMotionClips,
  getCompatibleMotionClipsForAsset,
  isHumanoidAssetMetadata,
  OBJECT_ACTION_MOTIONS,
  OBJECT_IDLE_MOTIONS,
  type ObjectActionMotionDescriptor,
  type ObjectIdleMotionDescriptor,
  registerCustomCatalogProps,
  resolveCharacterMotionClipId,
  STARTER_MOTION_CLIPS,
  UPSTREAM_COSTUMES,
} from "@mehan-studio/assets-core";
import {
  applyRetargetedCharacterPresetToGlb,
  type ArticulatedGlbInstance,
  type ArticulatedJointSpec,
  type BuiltCatalogProp,
  buildCatalogPropObject,
  CustomGlbActorRig,
  DisposablePool,
  evaluateMotionClipsAt,
  evaluateObjectMotionsAt,
  getOrParseCatalogGlbTemplate,
  hasRegisteredGlbAsset,
  registerExternalGlbBytes,
} from "@mehan-studio/engine";
import {
  type DeclarativeFoundrySpec,
  extractScultaScriptFromReply,
  type FoundryValidationReport,
  SAND3D_VAULT_DOMAINS,
  type Sand3dVaultDomainId,
} from "@mehan-studio/pipeline/browser";
import {
  type CastAccessory,
  type FaceExpression,
  type MotionClipSpec,
  type ObjectActionMotion,
  type ObjectIdleMotion,
  resolveActiveSceneActAtTime,
  type ScenePatchOperation,
} from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import {
  Button,
  Collapsible,
  Dialog,
  EmptyState,
  IconButton,
  PropertyRow,
  Select,
  Slider,
  Switch,
  Textarea,
  TextField,
} from "@mehan-studio/ui";
import {
  Activity,
  Armchair,
  BookOpen,
  Bot,
  Box,
  Building2,
  Camera,
  Car,
  Check,
  ChevronDown,
  Coffee,
  Cog,
  Compass,
  Copy,
  Cpu,
  Layers,
  Maximize2,
  Microscope,
  Minimize2,
  Mountain,
  Music,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Trees,
  Upload,
  User,
  Users,
  Wrench,
  X,
  Zap,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { studioGetJson, studioPostJson } from "../security/studioRpcClient.js";
import { useStudioStore } from "../store/studioStore.js";
import { hydrateSingleLocalBankAsset } from "../viewport/sand3dClientHydrator.js";
import {
  buildRigCalibrationSteps,
  evaluateRigCalibrationAt,
  formatFallbackJointTableFromTemplate,
  inspectImportDraftPayload,
  renderAndDownload4ViewTurnaroundPng,
} from "./assetFactoryHelpers.js";
import { PromptKitDialog } from "./PromptKitDialog.js";

type AssetsSubview = "characters" | "objects" | "motions";
type CharacterScope = "all" | "custom" | "builtin";
type PropSourceScope = "all" | "builtin_and_saved" | Sand3dVaultDomainId;
type MotionFilterScope =
  | "all"
  | "custom"
  | CharacterMotionCategory
  | "humanoid_clips"
  | "objects";

type UnifiedMotionSelection =
  | { kind: "char_preset"; id: string }
  | { kind: "library_clip"; id: string; isHumanoid: boolean; libraryId?: string }
  | { kind: "obj_idle"; id: ObjectIdleMotion }
  | { kind: "obj_action"; id: ObjectActionMotion };

interface UnifiedMotionCard {
  key: string;
  selection: UnifiedMotionSelection;
  titleEn: string;
  titleId: string;
  codeLabel: string;
  scope: "character" | "object";
  badgeEn?: string;
  badgeId?: string;
  isCustom?: boolean;
  worksSeated?: boolean;
  categoryKey: MotionFilterScope;
  searchBlob: string;
}

const PAGE_SIZE = 60;
const BUILTIN_ALAMEHAN_KEY = "alamehan-character";
const BUILTIN_ALAMEHAN_NPC_KEY = "alamehan-npc";
const PREVIEW_FACE_EXPRESSIONS: readonly { id: FaceExpression; label: string }[] = [
  { id: "neutral", label: "Neutral" },
  { id: "happy", label: "Happy" },
  { id: "laugh", label: "Laugh" },
  { id: "shock", label: "Shock" },
  { id: "panic_sweat", label: "Panic" },
  { id: "angry", label: "Angry" },
  { id: "smug", label: "Smug" },
  { id: "focused", label: "Focused" },
  { id: "idea", label: "Idea" },
  { id: "tired", label: "Tired" },
];
const PREVIEW_JACKET_SWATCHES = [
  { hex: "#2563eb", label: "Cobalt" },
  { hex: "#9a3412", label: "Rust" },
  { hex: "#15803d", label: "Pine" },
  { hex: "#6d28d9", label: "Violet" },
  { hex: "#334155", label: "Slate" },
] as const;
const DEFAULT_OBJECT_PREVIEW_IDS = [
  "sand-locomotive-blue",
  "freight-boxcar",
  "wooden-workbench",
  "modern-laptop",
  "aqua-regia-jar",
  "microscope",
  "coastal-lighthouse",
  "ceramic-mug",
] as const;

function uint8ToBase64Chunked(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += chunkSize) {
    const sub = bytes.subarray(i, Math.min(bytes.byteLength, i + chunkSize));
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function humanizeAssetTitle(raw: string): string {
  const cleaned = raw
    .replace(/^rec_/i, "")
    .replace(/_[0-9a-f]{16,}$/i, "")
    .replace(/_/g, " ")
    .trim();
  return cleaned || raw;
}

function humanizeJointLabel(rawId: string): string {
  const cleaned = rawId.replace(/_joint$/i, "").trim();
  if (cleaned.includes("_to_")) {
    const [from, to] = cleaned.split("_to_");
    const fmt = (s: string) =>
      s
        .split("_")
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
    return `${fmt(from ?? "")} → ${fmt(to ?? "")}`;
  }
  return cleaned
    .split(/[_-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function formatDimensionsCompact(dims?: readonly [number, number, number]): string | null {
  if (!dims || dims.length < 3) return null;
  const fmt = (n: number) => (n >= 10 ? n.toFixed(0) : n.toFixed(1));
  return `${fmt(dims[0])}×${fmt(dims[1])}×${fmt(dims[2])}m`;
}

function renderDomainOrCategoryIcon(key: string, size = 14): ReactNode {
  const low = key.toLowerCase();
  if (low.includes("articulated") || low.includes("mech")) return <Cog size={size} />;
  if (low.includes("furniture") || low.includes("interior")) return <Armchair size={size} />;
  if (low.includes("appliance") || low.includes("electronic")) return <Cpu size={size} />;
  if (low.includes("kitchen") || low.includes("everyday")) return <Coffee size={size} />;
  if (low.includes("tree") || low.includes("flora") || low.includes("nature")) {
    return <Trees size={size} />;
  }
  if (low.includes("rock") || low.includes("terrain") || low.includes("shore")) {
    return <Mountain size={size} />;
  }
  if (low.includes("arch") || low.includes("street") || low.includes("dock")) {
    return <Building2 size={size} />;
  }
  if (low.includes("vehicle") || low.includes("transport")) return <Car size={size} />;
  if (low.includes("science") || low.includes("laboratory") || low.includes("tool")) {
    return <Microscope size={size} />;
  }
  if (low.includes("music") || low.includes("instrument") || low.includes("relic")) {
    return <Music size={size} />;
  }
  if (low.includes("creature") || low.includes("robot") || low.includes("figurine")) {
    return <Bot size={size} />;
  }
  if (low.includes("cad")) return <Wrench size={size} />;
  return <Box size={size} />;
}

function isClipHumanoid(clip: MotionClipSpec): boolean {
  return clip.scope === "humanoid" || clip.requires?.rig === "humanoid";
}

function isSeatedOnlyPreset(clipId: string): boolean {
  return clipId === "sit" || clipId === "sit_relax" || clipId === "sit_work";
}

function formatClipSelectValue(sel: UnifiedMotionSelection | null): string {
  if (!sel) return "rest";
  if (sel.kind === "char_preset") return `preset:${sel.id}`;
  if (sel.kind === "library_clip") return `clip:${sel.id}`;
  if (sel.kind === "obj_idle") return `idle:${sel.id}`;
  return `action:${sel.id}`;
}

export function AssetsTab() {
  const locale = useStudioStore((s) => s.locale);
  const theme = useStudioStore((s) => s.theme);
  const scene = useStudioStore((s) => s.scene);
  const wordMap = useStudioStore((s) => s.wordMap);
  const playheadSec = useStudioStore((s) => s.playheadSec);
  const patchScene = useStudioStore((s) => s.patchScene);
  const setActiveTab = useStudioStore((s) => s.setActiveTab);
  const selectEntity = useStudioStore((s) => s.selectEntity);
  const showToast = useStudioStore((s) => s.showToast);
  const localAssetBank = useStudioStore((s) => s.localAssetBank);
  const customMotionLibraries = useStudioStore((s) => s.customMotionLibraries);
  const sand3dPackStats = useStudioStore((s) => s.sand3dPackStats);
  const promotePartToJointInLocalBank = useStudioStore((s) => s.promotePartToJointInLocalBank);
  const importExternalAiPayloadToStudio = useStudioStore((s) => s.importExternalAiPayloadToStudio);
  const fetchAssetAuthoringBundle = useStudioStore((s) => s.fetchAssetAuthoringBundle);
  const autoSnapSavedAssetToGround = useStudioStore((s) => s.autoSnapSavedAssetToGround);
  const removeLocalBankAsset = useStudioStore((s) => s.removeLocalBankAsset);
  const removeCustomMotionLibrary = useStudioStore((s) => s.removeCustomMotionLibrary);
  const sand3dTargetPropId = useStudioStore((s) => s.sand3dTargetPropId);
  const closeSand3dLibrary = useStudioStore((s) => s.closeSand3dLibrary);
  const sand3dHydrationTick = useStudioStore((s) => s.sand3dHydrationTick);
  const bumpSand3dHydrationTick = useStudioStore((s) => s.bumpSand3dHydrationTick);

  const isId = locale === "id";

  // 3 Pure Human Pillars: Characters · 3D Objects · Motions
  const [subview, setSubview] = useState<AssetsSubview>(
    sand3dTargetPropId ? "objects" : "characters",
  );

  useEffect(() => {
    if (sand3dTargetPropId) {
      setSubview("objects");
    }
  }, [sand3dTargetPropId]);

  // --- PILLAR 1: Characters (`Alamehan Hero`, `Alamehan NPC`, + Saved Custom `mehan-rig/v1` GLBs) ---
  const [charScope, setCharScope] = useState<CharacterScope>("all");
  const [charSearch, setCharSearch] = useState("");
  const [selectedCharacterKey, setSelectedCharacterKey] = useState<string>(BUILTIN_ALAMEHAN_KEY);
  const [charTestMotion, setCharTestMotion] = useState<UnifiedMotionSelection | null>({
    kind: "char_preset",
    id: "idle",
  });
  const [charTestMotionStartSec, setCharTestMotionStartSec] = useState(0);
  const [auditionSeated, setAuditionSeated] = useState(false);
  const [auditionAccessory, setAuditionAccessory] = useState<CastAccessory>("none");
  const [auditionCostumeId, setAuditionCostumeId] = useState("casual-hoodie");
  const [auditionExpression, setAuditionExpression] = useState<FaceExpression>("happy");
  const [auditionTalkDemo, setAuditionTalkDemo] = useState(false);
  const [auditionAccentColor, setAuditionAccentColor] = useState("#2563eb");

  // --- PILLAR 2: 3D Objects (Strictly Non-Character Props, Mechanisms & Sand3D Vault) ---
  const [propSearch, setPropSearch] = useState("");
  const [propScope, setPropScope] = useState<PropSourceScope>("all");
  const [articulatedOnly, setArticulatedOnly] = useState(false);
  const [selectedPropAssetId, setSelectedPropAssetId] = useState("wooden-workbench");
  const [hydratingPropId, setHydratingPropId] = useState<string | null>(null);
  const [vaultItems, setVaultItems] = useState<CatalogPropEntry[]>([]);
  const [vaultTotalMatches, setVaultTotalMatches] = useState(0);
  const [vaultLoading, setVaultLoading] = useState(false);

  const [auditionIdleMotion, setAuditionIdleMotion] = useState<ObjectIdleMotion>("none");
  const [auditionActionMotion, setAuditionActionMotion] = useState<ObjectActionMotion | null>(null);
  const [actionTriggerClockSec, setActionTriggerClockSec] = useState(0);
  const [auditionLibraryClipId, setAuditionLibraryClipId] = useState<string | null>(null);
  const [libraryClipStartClockSec, setLibraryClipStartClockSec] = useState(0);

  // --- PILLAR 3: Unified Motions (Custom Clips + 64 Character Acting + Starter Clips + Object Formulas) ---
  const [motionSearch, setMotionSearch] = useState("");
  const [motionScope, setMotionScope] = useState<MotionFilterScope>("all");
  const [activeMotionCardKey, setActiveMotionCardKey] = useState<string>("preset:explain");
  const [prevClipState, setPrevClipState] = useState<{ id: string; switchedAtSec: number } | null>(
    null,
  );
  const [motionPreviewCharKey, setMotionPreviewCharKey] = useState<string>(BUILTIN_ALAMEHAN_KEY);
  const [motionPreviewPropId, setMotionPreviewPropId] = useState<string>("wooden-workbench");
  const [targetBeatId, setTargetBeatId] = useState<string>("");

  // --- Shared Advanced Rigging & On-Demand Inspection ---
  const [jointOverrides, setJointOverrides] = useState<Record<string, number>>({});
  const [autoSweepJoints, setAutoSweepJoints] = useState(false);
  const [rigCalibrationActive, setRigCalibrationActive] = useState(false);
  const [rigCalibrationStartClockSec, setRigCalibrationStartClockSec] = useState(0);
  const [rigCalibrationCaption, setRigCalibrationCaption] = useState<string | null>(null);

  // --- Interactive HiDPI 3D Stage & Fullscreen Theater Controls ---
  const [auditionPlaying, setAuditionPlaying] = useState(true);
  const [auditionStyleId, setAuditionStyleId] = useState<string>(scene?.styleId ?? "cinema-3d");
  const [orbitYawRad, setOrbitYawRad] = useState(0.38);
  const [orbitPitchRad, setOrbitPitchRad] = useState(0.18);
  const [zoomFactor, setZoomFactor] = useState(1.0);
  const [panOffset, setPanOffset] = useState<[number, number]>([0, 0]);
  const [activeCameraPreset, setActiveCameraPreset] = useState<
    "3/4" | "front" | "side" | "back" | "close" | null
  >("3/4");
  const [isDraggingStage, setIsDraggingStage] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // --- 1-Click External AI Import Modal & Prompt Kit Dialog ---
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [promptKitOpen, setPromptKitOpen] = useState(false);
  const [importJsonDraft, setImportJsonDraft] = useState("");
  const [importPendingGlb, setImportPendingGlb] = useState<{
    fileName: string;
    glbBase64: string;
    byteLength: number;
  } | null>(null);
  const [importDragging, setImportDragging] = useState(false);
  const [importingBusy, setImportingBusy] = useState(false);
  const [importErrorText, setImportErrorText] = useState<string | null>(null);

  const [activeAuthoringBundle, setActiveAuthoringBundle] = useState<{
    assetId: string;
    authoringSpec: Record<string, unknown> | null;
    strictSpec?: DeclarativeFoundrySpec;
    validation?: FoundryValidationReport;
    jointTableText?: string;
    migrationTable?: Record<string, unknown>;
  } | null>(null);

  const viewportBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clockSecRef = useRef(0);
  const clipStartClockRef = useRef(0);
  const lastCalibrationCaptionRef = useRef<string | null>(null);
  const dragRef = useRef<{
    active: boolean;
    mode: "orbit" | "pan";
    lastX: number;
    lastY: number;
  }>({
    active: false,
    mode: "orbit",
    lastX: 0,
    lastY: 0,
  });

  // Smooth camera refs for buttery zoom/pan/orbit damping inside RAF
  const smoothCamRef = useRef({
    yaw: 0.38,
    pitch: 0.18,
    zoom: 1.0,
    panX: 0,
    panY: 0,
  });

  useEffect(() => {
    if (scene?.beats.length && (!targetBeatId || !scene.beats.some((b) => b.id === targetBeatId))) {
      const activeBeatFromTime = wordMap?.beats.find(
        (bm) => playheadSec >= bm.startSec && playheadSec <= bm.endSec,
      )?.beatId;
      setTargetBeatId(activeBeatFromTime ?? scene.beats[0]!.id);
    }
  }, [scene, wordMap, playheadSec, targetBeatId]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        if (isFullscreen) {
          setIsFullscreen(false);
        } else if (importModalOpen) {
          setImportModalOpen(false);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isFullscreen, importModalOpen]);

  // --- Saved Custom 3D Humanoid Characters vs Non-Character 3D Objects ---
  // Exclude promoted built-in Alamehan / NPC IDs so they never duplicate in "My Custom 3D"
  const PROMOTED_BUILTIN_CHAR_IDS = new Set([
    "alamehan-character",
    "alamehan-npc",
    "bank-alamehan-character",
    "bank-alamehan-npc",
  ]);
  const savedHumanoidCharacters = useMemo(
    () =>
      localAssetBank
        .map((e) => e.catalogEntry)
        .filter(
          (entry) =>
            !PROMOTED_BUILTIN_CHAR_IDS.has(entry.id) &&
            isHumanoidAssetMetadata({
              rig: entry.rig,
              jointIds: entry.joints,
              tags: entry.tags,
            }),
        ),
    [localAssetBank],
  );

  // Auto-select flagship custom character in Characters & Motions tabs on initial load
  const didAutoSelectCharRef = useRef(false);
  useEffect(() => {
    if (!didAutoSelectCharRef.current && savedHumanoidCharacters.length > 0) {
      didAutoSelectCharRef.current = true;
      const topCharId = savedHumanoidCharacters[0]!.id;
      setSelectedCharacterKey(topCharId);
      setMotionPreviewCharKey(topCharId);
    }
  }, [savedHumanoidCharacters]);

  // Keep selectedCharacterKey & motionPreviewCharKey valid if a custom character is removed
  useEffect(() => {
    const validIds = new Set([
      BUILTIN_ALAMEHAN_KEY,
      BUILTIN_ALAMEHAN_NPC_KEY,
      ...savedHumanoidCharacters.map((c) => c.id),
    ]);
    if (!validIds.has(selectedCharacterKey)) {
      setSelectedCharacterKey(BUILTIN_ALAMEHAN_KEY);
    }
    if (!validIds.has(motionPreviewCharKey)) {
      setMotionPreviewCharKey(BUILTIN_ALAMEHAN_KEY);
    }
  }, [savedHumanoidCharacters, selectedCharacterKey, motionPreviewCharKey]);

  const builtInAndSavedObjects = useMemo(() => {
    void localAssetBank;
    void sand3dHydrationTick;
    const all = getAllAvailableCatalogProps().filter((p) => {
      if (p.sourceOrigin === "sand3d_shard") return false;
      // Keep humanoid characters (both built-in Alamehan family and Local Bank characters) strictly in the `Characters` tab!
      if (
        p.id === BUILTIN_ALAMEHAN_KEY ||
        p.id === BUILTIN_ALAMEHAN_NPC_KEY ||
        isHumanoidAssetMetadata({ rig: p.rig, jointIds: p.joints, tags: p.tags })
      ) {
        return false;
      }
      return true;
    });
    const saved = all.filter((p) => p.sourceOrigin === "local_bank");
    const builtIn = all.filter((p) => p.sourceOrigin !== "local_bank");
    return [...saved, ...builtIn];
  }, [localAssetBank, sand3dHydrationTick]);

  const filteredBuiltInObjects = useMemo(() => {
    if (propScope !== "all" && propScope !== "builtin_and_saved") return [];
    const q = propSearch.trim().toLowerCase();
    return builtInAndSavedObjects.filter((p) => {
      if (articulatedOnly && (p.nJoints ?? p.joints?.length ?? 0) <= 0) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.titleId.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [builtInAndSavedObjects, propScope, propSearch, articulatedOnly]);

  // Paginated sovereign Vault query (`offset = 0` on filter change; progressive `+60` on Load More)
  useEffect(() => {
    const totalVault = sand3dPackStats?.totalAssets ?? 0;
    if (subview !== "objects" || totalVault === 0 || propScope === "builtin_and_saved") {
      setVaultItems([]);
      setVaultTotalMatches(0);
      return;
    }
    let cancelled = false;
    setVaultLoading(true);
    const domainParam = propScope === "all" ? "all" : propScope;
    const qs = new URLSearchParams({
      q: propSearch.trim(),
      domain: domainParam,
      ...(articulatedOnly ? { articulated: "1" } : {}),
      limit: String(PAGE_SIZE),
      offset: "0",
    });
    void studioGetJson<{
      ok: boolean;
      totalMatches?: number;
      items?: CatalogPropEntry[];
    }>(`/__studio/api/sand3d-packs/search?${qs.toString()}`)
      .then((res) => {
        if (cancelled) return;
        const items = res.items ?? [];
        if (items.length > 0) {
          registerCustomCatalogProps(items);
        }
        setVaultItems(items);
        setVaultTotalMatches(res.totalMatches ?? items.length);
      })
      .catch(() => {
        if (!cancelled) {
          setVaultItems([]);
          setVaultTotalMatches(0);
        }
      })
      .finally(() => {
        if (!cancelled) setVaultLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subview, sand3dPackStats?.totalAssets, propSearch, propScope, articulatedOnly]);

  const handleLoadMoreVaultProps = async () => {
    if (vaultLoading || propScope === "builtin_and_saved") return;
    setVaultLoading(true);
    try {
      const domainParam = propScope === "all" ? "all" : propScope;
      const qs = new URLSearchParams({
        q: propSearch.trim(),
        domain: domainParam,
        ...(articulatedOnly ? { articulated: "1" } : {}),
        limit: String(PAGE_SIZE),
        offset: String(vaultItems.length),
      });
      const res = await studioGetJson<{
        ok: boolean;
        totalMatches?: number;
        items?: CatalogPropEntry[];
      }>(`/__studio/api/sand3d-packs/search?${qs.toString()}`);
      const more = res.items ?? [];
      if (more.length > 0) {
        registerCustomCatalogProps(more);
        setVaultItems((prev) => {
          const existing = new Set(prev.map((x) => x.id));
          return [...prev, ...more.filter((p) => !existing.has(p.id))];
        });
      }
      if (typeof res.totalMatches === "number") {
        setVaultTotalMatches(res.totalMatches);
      }
    } finally {
      setVaultLoading(false);
    }
  };

  const displayedObjects = useMemo(() => {
    if (propScope === "builtin_and_saved") return filteredBuiltInObjects;
    if (propScope !== "all") return vaultItems;
    const seen = new Set(filteredBuiltInObjects.map((p) => p.id));
    return [...filteredBuiltInObjects, ...vaultItems.filter((p) => !seen.has(p.id))];
  }, [propScope, filteredBuiltInObjects, vaultItems]);

  const overlapVaultCount = useMemo(() => {
    if (propScope !== "all") return 0;
    const seen = new Set(filteredBuiltInObjects.map((p) => p.id));
    return vaultItems.reduce((acc, p) => (seen.has(p.id) ? acc + 1 : acc), 0);
  }, [propScope, filteredBuiltInObjects, vaultItems]);

  const totalMatchingPropsCount =
    propScope === "builtin_and_saved"
      ? filteredBuiltInObjects.length
      : propScope === "all"
        ? Math.max(
            displayedObjects.length,
            filteredBuiltInObjects.length + vaultTotalMatches - overlapVaultCount,
          )
        : vaultTotalMatches;

  const remainingToLoad = Math.max(0, totalMatchingPropsCount - displayedObjects.length);

  // --- Filtered Characters List ---
  const displayedCharacterCards = useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    const customCards = savedHumanoidCharacters
      .filter(
        (entry) =>
          entry.id !== "bank-alamehan-character" &&
          entry.id !== "bank-alamehan-npc" &&
          entry.id !== BUILTIN_ALAMEHAN_KEY &&
          entry.id !== BUILTIN_ALAMEHAN_NPC_KEY,
      )
      .map((entry) => ({
        key: entry.id,
        isCustom: true as const,
        titleEn: humanizeAssetTitle(entry.titleEn),
        titleId: humanizeAssetTitle(entry.titleId),
        subtitleEn: `${entry.nJoints ?? entry.joints?.length ?? 0} joints · ${formatDimensionsCompact(entry.dimensions) ?? "mehan-rig/v1"}`,
        subtitleId: `${entry.nJoints ?? entry.joints?.length ?? 0} sendi · ${formatDimensionsCompact(entry.dimensions) ?? "mehan-rig/v1"}`,
        entry,
        searchBlob: `${entry.id} ${entry.titleEn} ${entry.titleId} ${entry.tags.join(" ")}`.toLowerCase(),
      }));
    const builtinCards = [
      {
        key: BUILTIN_ALAMEHAN_KEY,
        isCustom: false as const,
        titleEn: "Alamehan (Hero)",
        titleId: "Alamehan (Utama)",
        subtitleEn: "2.5D Inked Gouache · 10 Faces · 64+ Motions",
        subtitleId: "Gouache Tinta 2.5D · 10 Ekspresi · 64+ Gerak",
        entry: findCatalogProp(BUILTIN_ALAMEHAN_KEY),
        searchBlob: "alamehan hero character protagonist 2.5d inked gouache karakter utama bawaan",
      },
      {
        key: BUILTIN_ALAMEHAN_NPC_KEY,
        isCustom: false as const,
        titleEn: "Alamehan NPC (Modular)",
        titleId: "NPC Alamehan (Modular)",
        subtitleEn: "Custom Jacket Color & Accessories · 10 Faces",
        subtitleId: "Warna Jaket & Aksesori Bebas · 10 Ekspresi",
        entry: findCatalogProp(BUILTIN_ALAMEHAN_NPC_KEY),
        searchBlob: "alamehan npc modular supporting engineer cast karakter bawaan",
      },
    ];

    const pool =
      charScope === "custom"
        ? customCards
        : charScope === "builtin"
          ? builtinCards
          : [...builtinCards, ...customCards];

    if (!q) return pool;
    return pool.filter((c) => c.searchBlob.includes(q));
  }, [savedHumanoidCharacters, charScope, charSearch]);

  // --- Unified Motions Catalog (Custom Packs + 64 Character Acting + Starter Clips + Object Formulas) ---
  const allUnifiedMotionCards = useMemo<UnifiedMotionCard[]>(() => {
    const out: UnifiedMotionCard[] = [];

    // 1. User-imported custom motion libraries (`alamehan-gangnam-style-motions`, etc.)
    for (const lib of customMotionLibraries) {
      for (const clip of lib.clips) {
        const hum = isClipHumanoid(clip);
        out.push({
          key: `clip:${clip.id}`,
          selection: { kind: "library_clip", id: clip.id, isHumanoid: hum, libraryId: lib.id },
          titleEn: clip.titleEn,
          titleId: clip.titleId,
          codeLabel: `${clip.durationSec}s${clip.loop ? " · loop" : ""}`,
          scope: hum ? "character" : "object",
          badgeEn: "Custom",
          badgeId: "Kustom",
          isCustom: true,
          categoryKey: "custom",
          searchBlob: `${clip.id} ${clip.titleEn} ${clip.titleId} ${lib.titleEn} ${lib.titleId} ${(clip.tags ?? []).join(" ")}`.toLowerCase(),
        });
      }
    }

    // 2. Built-in 64 Character Acting Presets
    for (const preset of CHARACTER_MOTION_PRESETS) {
      out.push({
        key: `preset:${preset.id}`,
        selection: { kind: "char_preset", id: preset.id },
        titleEn: preset.titleEn,
        titleId: preset.titleId,
        codeLabel: preset.id,
        scope: "character",
        worksSeated: preset.worksSeated,
        categoryKey: preset.category,
        searchBlob: `${preset.id} ${preset.titleEn} ${preset.titleId} ${preset.aliases.join(" ")}`.toLowerCase(),
      });
    }

    // 3. Built-in Starter JSON Clips (9 Humanoid + 24 Object/Mechanism)
    for (const clip of STARTER_MOTION_CLIPS) {
      const hum = isClipHumanoid(clip);
      out.push({
        key: `clip:${clip.id}`,
        selection: { kind: "library_clip", id: clip.id, isHumanoid: hum },
        titleEn: clip.titleEn,
        titleId: clip.titleId,
        codeLabel: `${clip.durationSec}s${clip.loop ? " · loop" : ""}`,
        scope: hum ? "character" : "object",
        badgeEn: hum ? "Clip" : "Mechanism",
        badgeId: hum ? "Klip" : "Mekanisme",
        categoryKey: hum ? "humanoid_clips" : "objects",
        searchBlob: `${clip.id} ${clip.titleEn} ${clip.titleId} ${(clip.tags ?? []).join(" ")}`.toLowerCase(),
      });
    }

    // 4. Built-in Object Idle Loops (5 non-none) & Entrance/Action Formulas (10)
    for (const desc of OBJECT_IDLE_MOTIONS) {
      if (desc.id === "none") continue;
      out.push({
        key: `idle:${desc.id}`,
        selection: { kind: "obj_idle", id: desc.id },
        titleEn: desc.titleEn,
        titleId: desc.titleId,
        codeLabel: `${desc.id} · loop`,
        scope: "object",
        badgeEn: "Object Loop",
        badgeId: "Loop Objek",
        categoryKey: "objects",
        searchBlob: `${desc.id} ${desc.titleEn} ${desc.titleId} idle object loop`.toLowerCase(),
      });
    }

    for (const desc of OBJECT_ACTION_MOTIONS) {
      out.push({
        key: `action:${desc.id}`,
        selection: { kind: "obj_action", id: desc.id },
        titleEn: desc.titleEn,
        titleId: desc.titleId,
        codeLabel: desc.id,
        scope: "object",
        badgeEn: "Reaction",
        badgeId: "Reaksi",
        categoryKey: "objects",
        searchBlob: `${desc.id} ${desc.titleEn} ${desc.titleId} object action entrance reaction`.toLowerCase(),
      });
    }

    return out;
  }, [customMotionLibraries]);

  const filteredUnifiedMotions = useMemo(() => {
    const q = motionSearch.trim().toLowerCase();
    const fuzzyPreset = q.length >= 2 ? resolveCharacterMotionClipId(q) : null;
    return allUnifiedMotionCards.filter((card) => {
      if (motionScope !== "all" && card.categoryKey !== motionScope) return false;
      if (!q) return true;
      return (
        card.searchBlob.includes(q) ||
        (card.selection.kind === "char_preset" && card.selection.id === fuzzyPreset)
      );
    });
  }, [allUnifiedMotionCards, motionScope, motionSearch]);

  const activeMotionCard = useMemo(
    () =>
      allUnifiedMotionCards.find((m) => m.key === activeMotionCardKey) ??
      allUnifiedMotionCards[0]!,
    [allUnifiedMotionCards, activeMotionCardKey],
  );

  // Active custom catalog prop (either selected Character GLB or selected Object GLB)
  const activeSelectedCharacterEntry = useMemo(
    () => savedHumanoidCharacters.find((c) => c.id === selectedCharacterKey),
    [savedHumanoidCharacters, selectedCharacterKey],
  );

  const activeSelectedObjectProp: CatalogPropEntry | undefined = useMemo(
    () =>
      displayedObjects.find((p) => p.id === selectedPropAssetId) ??
      builtInAndSavedObjects.find((p) => p.id === selectedPropAssetId) ??
      displayedObjects[0] ??
      builtInAndSavedObjects[0],
    [displayedObjects, builtInAndSavedObjects, selectedPropAssetId],
  );

  // The active GLB asset being inspected in the right-hand panel (if any)
  const activeInspectedGlbEntry: CatalogPropEntry | undefined = useMemo(() => {
    if (subview === "characters") return activeSelectedCharacterEntry;
    if (subview === "objects") return activeSelectedObjectProp;
    return undefined;
  }, [subview, activeSelectedCharacterEntry, activeSelectedObjectProp]);

  const activeStageGlbId: string | null = useMemo(() => {
    if (subview === "characters") {
      return selectedCharacterKey.startsWith("builtin:") ? null : selectedCharacterKey;
    }
    if (subview === "objects") {
      return activeSelectedObjectProp?.id ?? null;
    }
    // subview === "motions"
    if (activeMotionCard.scope === "character") {
      return motionPreviewCharKey.startsWith("builtin:") ? null : motionPreviewCharKey;
    }
    return motionPreviewPropId;
  }, [
    subview,
    selectedCharacterKey,
    activeSelectedObjectProp,
    activeMotionCard,
    motionPreviewCharKey,
    motionPreviewPropId,
  ]);

  // Hydrate offline GLB whenever an unregistered custom/vault asset becomes active on stage
  useEffect(() => {
    if (!activeStageGlbId || hasRegisteredGlbAsset(activeStageGlbId)) return undefined;
    const cat = findCatalogProp(activeStageGlbId);
    if (cat && (cat.sourceOrigin === "local_bank" || cat.sourceOrigin === "sand3d_shard")) {
      let cancelled = false;
      setHydratingPropId(activeStageGlbId);
      void hydrateSingleLocalBankAsset(activeStageGlbId)
        .then((loaded) => {
          if (!cancelled && loaded) bumpSand3dHydrationTick();
        })
        .finally(() => {
          if (!cancelled) setHydratingPropId(null);
        });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [activeStageGlbId, bumpSand3dHydrationTick]);

  // Load stored Authoring JSON + validation + joint tables for saved Local Bank assets
  useEffect(() => {
    if (!activeInspectedGlbEntry || activeInspectedGlbEntry.sourceOrigin !== "local_bank") {
      setActiveAuthoringBundle(null);
      return undefined;
    }
    let cancelled = false;
    const targetId = activeInspectedGlbEntry.id;
    void fetchAssetAuthoringBundle(targetId).then((bundle) => {
      if (!cancelled) {
        setActiveAuthoringBundle({
          assetId: targetId,
          ...bundle,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeInspectedGlbEntry, sand3dHydrationTick, fetchAssetAuthoringBundle]);

  const activeInspectedJoints = useMemo<ArticulatedJointSpec[]>(() => {
    void sand3dHydrationTick;
    if (!activeInspectedGlbEntry) return [];
    const tpl = getOrParseCatalogGlbTemplate(activeInspectedGlbEntry.id);
    return tpl ? [...tpl.joints.values()] : [];
  }, [activeInspectedGlbEntry, sand3dHydrationTick]);

  const activeInspectedParts = useMemo<readonly string[]>(() => {
    void sand3dHydrationTick;
    if (!activeInspectedGlbEntry) return [];
    const tpl = getOrParseCatalogGlbTemplate(activeInspectedGlbEntry.id);
    return tpl ? tpl.parts : [];
  }, [activeInspectedGlbEntry, sand3dHydrationTick]);

  const isInspectedHumanoid = useMemo(() => {
    if (!activeInspectedGlbEntry) return false;
    return isHumanoidAssetMetadata({
      rig: activeInspectedGlbEntry.rig,
      jointIds:
        activeInspectedJoints.length > 0
          ? activeInspectedJoints.map((j) => j.id)
          : activeInspectedGlbEntry.joints,
      tags: activeInspectedGlbEntry.tags,
    });
  }, [activeInspectedGlbEntry, activeInspectedJoints]);

  const rigCalibrationSteps = useMemo(
    () => (isInspectedHumanoid ? buildRigCalibrationSteps(activeInspectedJoints) : []),
    [isInspectedHumanoid, activeInspectedJoints],
  );

  const compatibleObjectClips = useMemo(() => {
    void customMotionLibraries;
    void sand3dHydrationTick;
    if (!activeSelectedObjectProp) return [];
    const jointIds =
      activeInspectedJoints.length > 0 && subview === "objects"
        ? activeInspectedJoints.map((j) => j.id)
        : (activeSelectedObjectProp.joints ?? []);
    const list = getCompatibleMotionClipsForAsset(activeSelectedObjectProp, jointIds);
    const rank = (scope: string) => (scope === "asset" ? 0 : scope === "role" ? 1 : 2);
    return [...list].sort((a, b) => rank(a.scope) - rank(b.scope));
  }, [
    activeSelectedObjectProp,
    activeInspectedJoints,
    subview,
    customMotionLibraries,
    sand3dHydrationTick,
  ]);

  const humanoidCustomClips = useMemo(
    () =>
      customMotionLibraries.flatMap((lib) =>
        lib.clips.filter((c) => isClipHumanoid(c)),
      ),
    [customMotionLibraries],
  );

  const humanoidStarterClips = useMemo(
    () => STARTER_MOTION_CLIPS.filter((c) => isClipHumanoid(c)),
    [],
  );

  const effectiveJointTableText = useMemo(() => {
    if (
      activeAuthoringBundle?.jointTableText &&
      activeAuthoringBundle.assetId === activeInspectedGlbEntry?.id
    ) {
      return activeAuthoringBundle.jointTableText;
    }
    if (!activeInspectedGlbEntry) return null;
    return formatFallbackJointTableFromTemplate({
      assetId: activeInspectedGlbEntry.id,
      rig: activeInspectedGlbEntry.rig,
      restHeightM: activeInspectedGlbEntry.dimensions?.[1] ?? 0.6,
      joints: activeInspectedJoints,
      parts: activeInspectedParts,
    });
  }, [
    activeAuthoringBundle,
    activeInspectedGlbEntry,
    activeInspectedJoints,
    activeInspectedParts,
  ]);

  // Resolve what is currently mounted and animated on the 3D Stage
  const stageMode = useMemo(() => {
    if (subview === "characters") {
      return {
        isCharacterStage: true as const,
        charKey: selectedCharacterKey,
        motion: charTestMotion,
        motionStartSec: charTestMotionStartSec,
        propId: "",
      };
    }
    if (subview === "objects") {
      return {
        isCharacterStage: false as const,
        charKey: "",
        motion: null,
        motionStartSec: 0,
        propId: activeSelectedObjectProp?.id ?? "wooden-workbench",
      };
    }
    // subview === "motions"
    if (activeMotionCard.scope === "character") {
      return {
        isCharacterStage: true as const,
        charKey: motionPreviewCharKey,
        motion: activeMotionCard.selection,
        motionStartSec: clipStartClockRef.current,
        propId: "",
      };
    }
    return {
      isCharacterStage: false as const,
      charKey: "",
      motion: activeMotionCard.selection,
      motionStartSec: clipStartClockRef.current,
      propId: motionPreviewPropId,
    };
  }, [
    subview,
    selectedCharacterKey,
    charTestMotion,
    charTestMotionStartSec,
    activeSelectedObjectProp,
    activeMotionCard,
    motionPreviewCharKey,
    motionPreviewPropId,
  ]);

  const showSeatToggleOnHud = useMemo(() => {
    if (!stageMode.isCharacterStage) return false;
    if (subview === "characters") return true;
    if (activeMotionCard.selection.kind === "char_preset") {
      const meta = CHARACTER_MOTION_PRESETS.find(
        (p) => p.id === activeMotionCard.selection.id,
      );
      return Boolean(meta?.worksSeated);
    }
    return false;
  }, [stageMode.isCharacterStage, subview, activeMotionCard]);

  const liveParamsRef = useRef({
    subview,
    isId,
    theme,
    auditionPlaying,
    auditionStyleId,
    stageMode,
    prevClipState,
    auditionSeated,
    auditionAccessory,
    auditionCostumeId,
    auditionExpression,
    auditionTalkDemo,
    auditionAccentColor,
    activeCharRig:
      findCatalogProp(stageMode.charKey)?.rig ??
      savedHumanoidCharacters.find((c) => c.id === stageMode.charKey)?.rig,
    activePropRig: activeSelectedObjectProp?.rig,
    auditionIdleMotion,
    auditionActionMotion,
    actionTriggerClockSec,
    auditionLibraryClipId,
    libraryClipStartClockSec,
    jointOverrides,
    autoSweepJoints,
    rigCalibrationActive,
    rigCalibrationStartClockSec,
    rigCalibrationSteps,
    activeJointSpecs: activeInspectedJoints,
    orbitYawRad,
    orbitPitchRad,
    zoomFactor,
    panOffset,
    sand3dHydrationTick,
  });
  liveParamsRef.current = {
    subview,
    isId,
    theme,
    auditionPlaying,
    auditionStyleId,
    stageMode,
    prevClipState,
    auditionSeated,
    auditionAccessory,
    auditionCostumeId,
    auditionExpression,
    auditionTalkDemo,
    auditionAccentColor,
    activeCharRig:
      findCatalogProp(stageMode.charKey)?.rig ??
      savedHumanoidCharacters.find((c) => c.id === stageMode.charKey)?.rig,
    activePropRig: activeSelectedObjectProp?.rig,
    auditionIdleMotion,
    auditionActionMotion,
    actionTriggerClockSec,
    auditionLibraryClipId,
    libraryClipStartClockSec,
    jointOverrides,
    autoSweepJoints,
    rigCalibrationActive,
    rigCalibrationStartClockSec,
    rigCalibrationSteps,
    activeJointSpecs: activeInspectedJoints,
    orbitYawRad,
    orbitPitchRad,
    zoomFactor,
    panOffset,
    sand3dHydrationTick,
  };

  // --- HiDPI ResizeObserver + 60fps Single-Context WebGL Turntable Stage ---
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = viewportBoxRef.current;
    if (!canvas || !container) return undefined;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch {
      return undefined;
    }

    let disposed = false;
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene3d = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 4 / 3, 0.08, 55);

    const syncCanvasSize = () => {
      if (disposed || !container) return;
      const rect = container.getBoundingClientRect();
      const w = Math.max(240, Math.round(rect.width || 520));
      const h = Math.max(180, Math.round(rect.height || 390));
      renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    syncCanvasSize();

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(syncCanvasSize) : null;
    resizeObserver?.observe(container);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.94);
    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(2.8, 4.4, 3.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 0.4;
    keyLight.shadow.camera.far = 14;
    keyLight.shadow.camera.left = -2.6;
    keyLight.shadow.camera.right = 2.6;
    keyLight.shadow.camera.top = 2.6;
    keyLight.shadow.camera.bottom = -2.6;
    keyLight.shadow.bias = -0.0005;

    const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.72);
    rimLight.position.set(-2.6, 2.5, -2.8);
    scene3d.add(hemi, keyLight, rimLight);

    const pedestalGeo = new THREE.CylinderGeometry(1.18, 1.24, 0.06, 48);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0xe7e2d8,
      roughness: 0.86,
      metalness: 0.04,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.03;
    pedestal.receiveShadow = true;

    const ringGeo = new THREE.RingGeometry(1.16, 1.21, 48);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.24,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.002;
    scene3d.add(pedestal, ring);

    const mountGroup = new THREE.Group();
    scene3d.add(mountGroup);

    let activePool = new DisposablePool();
    let mountedKey = "";
    let activeRig: CustomGlbActorRig | null = null;
    let activeProp: BuiltCatalogProp | null = null;
    let propDims: [number, number, number] = [0.8, 0.8, 0.8];
    let propFrontYawRad = 0;

    const rebuildMountedSubject = () => {
      const p = liveParamsRef.current;
      const sm = p.stageMode;
      const desiredKey = sm.isCharacterStage
        ? `char-custom:${p.auditionStyleId}:${sm.charKey}:${p.auditionAccessory}:${p.auditionAccentColor}:${p.auditionSeated ? "seat" : "stand"}:${p.sand3dHydrationTick}`
        : `prop:${p.auditionStyleId}:${sm.propId}:${p.sand3dHydrationTick}`;
      if (desiredKey === mountedKey) return;
      mountedKey = desiredKey;

      while (mountGroup.children.length > 0) {
        mountGroup.remove(mountGroup.children[0]!);
      }
      activePool.disposeAll();
      activePool = new DisposablePool();
      activeRig = null;
      activeProp = null;
      propFrontYawRad = 0;

      const stylePack = defaultStyleRegistry.get(p.auditionStyleId);

      if (sm.isCharacterStage) {
        if (p.auditionSeated) {
          const seatProp = buildCatalogPropObject({
            propId: "audition-chair",
            assetId: "sand3d-chair",
            seed: 42,
            stylePack,
            pool: activePool,
          });
          mountGroup.add(seatProp.root);
        }
        const tpl = getOrParseCatalogGlbTemplate(sm.charKey);
        propDims = tpl
          ? [
              Math.max(0.12, tpl.boundsMax[0] - tpl.boundsMin[0]),
              Math.max(0.12, tpl.boundsMax[1] - tpl.boundsMin[1]),
              Math.max(0.12, tpl.boundsMax[2] - tpl.boundsMin[2]),
            ]
          : [0.56, 1.52, 0.36];
        propFrontYawRad = tpl ? -((tpl.frontYawOffsetDeg ?? 0) * Math.PI) / 180 : 0;

        activeRig = new CustomGlbActorRig({
          actorId: "audition-actor",
          assetId: sm.charKey,
          seed: 42,
          stylePack,
          accentColor: p.auditionAccentColor,
          accessory: p.auditionAccessory,
          pool: activePool,
        });
        activeProp = activeRig.getBuiltProp();
        if (p.auditionSeated) {
          activeRig.root.position.set(0, 0.45, 0.02);
        }
        mountGroup.add(activeRig.root);
      } else {
        const tpl = getOrParseCatalogGlbTemplate(sm.propId);
        if (tpl) {
          propDims = [
            Math.max(0.12, tpl.boundsMax[0] - tpl.boundsMin[0]),
            Math.max(0.12, tpl.boundsMax[1] - tpl.boundsMin[1]),
            Math.max(0.12, tpl.boundsMax[2] - tpl.boundsMin[2]),
          ];
          propFrontYawRad = -((tpl.frontYawOffsetDeg ?? 0) * Math.PI) / 180;
        } else {
          propDims = [0.65, 0.65, 0.65];
        }
        activeProp = buildCatalogPropObject({
          propId: "audition-prop",
          assetId: sm.propId,
          seed: 42,
          stylePack,
          pool: activePool,
        });
        mountGroup.add(activeProp.root);
      }
    };

    let lastTs = performance.now();
    let frameCounter = 0;

    const tick = (now: number) => {
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0, (now - lastTs) / 1000));
      lastTs = now;

      const p = liveParamsRef.current;
      if (p.auditionPlaying) {
        clockSecRef.current += dt;
      }
      const t = clockSecRef.current;

      const isDark = p.theme === "dark";
      scene3d.background = new THREE.Color(isDark ? 0x131720 : 0xf4f1ea);
      pedestalMat.color.setHex(isDark ? 0x222938 : 0xe7e2d8);

      rebuildMountedSubject();

      const sm = p.stageMode;
      let baseTargetY = 0.82;
      let baseCamDist = 3.1;

      if (sm.isCharacterStage && activeRig) {
        const hasManualRigInspection =
          p.subview === "characters" &&
          (p.rigCalibrationActive || p.autoSweepJoints || Object.keys(p.jointOverrides).length > 0);

        if (!hasManualRigInspection) {
          const presetId =
            sm.motion?.kind === "char_preset" || sm.motion?.kind === "library_clip"
              ? sm.motion.id
              : p.auditionSeated
                ? "sit"
                : "idle";
          const startBase =
            p.subview === "characters" ? sm.motionStartSec : clipStartClockRef.current;
          const clipLocalSec = Math.max(0, t - startBase);
          const fadeDur = 0.22;
          const prev = p.prevClipState;
          const sinceSwitch = prev ? Math.max(0, t - prev.switchedAtSec) : 99;
          const useBlend = Boolean(prev && prev.id !== presetId && sinceSwitch < fadeDur);
          const rawU = useBlend ? sinceSwitch / fadeDur : 1;
          const blendW = rawU * rawU * (3 - 2 * rawU);

          activeRig.evaluateAt({
            timeSec: t,
            activeClip: presetId,
            clipLocalSec,
            ...(useBlend && prev
              ? {
                  prevClip: prev.id,
                  prevClipLocalSec: sinceSwitch + 0.6,
                  blendWeight01: blendW,
                }
              : {}),
            expression: p.auditionExpression,
            isSpeakingThisActor:
              p.auditionTalkDemo ||
              presetId.startsWith("explain") ||
              presetId === "present_board" ||
              presetId === "welcome_open",
            speechRms01: 0.48 + 0.36 * Math.abs(Math.sin(t * 11.5)),
            activeWordText: Math.floor(t * 4) % 2 === 0 ? "Story" : "Aha",
            isSeated: p.auditionSeated,
          });
        } else if (activeProp && activeProp.resetJoints && activeProp.setJointValue) {
          activeProp.resetJoints();
          if (p.rigCalibrationActive && p.rigCalibrationSteps.length > 0) {
            const cal = evaluateRigCalibrationAt(
              p.rigCalibrationSteps,
              Math.max(0, t - p.rigCalibrationStartClockSec),
            );
            if (cal) {
              activeProp.setJointValue(cal.jointId, cal.currentValue);
              const nextCap = `[${cal.stepIndex}/${cal.totalSteps}] ${p.isId ? cal.captionId : cal.captionEn}`;
              if (lastCalibrationCaptionRef.current !== nextCap) {
                lastCalibrationCaptionRef.current = nextCap;
                setRigCalibrationCaption(nextCap);
              }
            }
          } else if (p.autoSweepJoints && p.activeJointSpecs.length > 0) {
            for (let idx = 0; idx < p.activeJointSpecs.length; idx += 1) {
              const j = p.activeJointSpecs[idx]!;
              const mid = (j.min + j.max) * 0.5;
              const half = (j.max - j.min) * 0.42;
              activeProp.setJointValue(j.id, mid + Math.sin(t * 2.15 + idx * 0.82) * half);
            }
          }
          for (const [jId, jVal] of Object.entries(p.jointOverrides)) {
            activeProp.setJointValue(jId, jVal);
          }
        }
        baseTargetY = p.auditionSeated ? 0.72 : Math.max(0.74, propDims[1] * 0.54);
        baseCamDist = p.auditionSeated ? 2.65 : 2.95;
      } else if (activeProp) {
        const tpl = getOrParseCatalogGlbTemplate(sm.propId);
        const effLibClipId =
          p.subview === "motions" && sm.motion?.kind === "library_clip"
            ? sm.motion.id
            : p.auditionLibraryClipId;
        const effLibStart =
          p.subview === "motions" ? clipStartClockRef.current : p.libraryClipStartClockSec;
        const activeLibClip = effLibClipId ? findMotionClipById(effLibClipId) : undefined;
        const libClipEval = activeLibClip
          ? evaluateMotionClipsAt({
              timeSec: t,
              restHeightM: propDims[1],
              joints: tpl?.joints ?? new Map(),
              rig: p.activePropRig,
              ...(activeLibClip.loop
                ? { idleClip: activeLibClip, sceneStartSec: effLibStart }
                : { scheduledClips: [{ clip: activeLibClip, startSec: effLibStart }] }),
            })
          : null;

        const effIdle: ObjectIdleMotion =
          p.subview === "motions"
            ? sm.motion?.kind === "obj_idle"
              ? sm.motion.id
              : "none"
            : p.auditionIdleMotion;
        const effAction: ObjectActionMotion | null =
          p.subview === "motions"
            ? sm.motion?.kind === "obj_action"
              ? sm.motion.id
              : null
            : p.auditionActionMotion;
        const effActionStart =
          p.subview === "motions" ? clipStartClockRef.current : p.actionTriggerClockSec;

        const motionDelta = evaluateObjectMotionsAt({
          timeSec: t,
          propOrderIdx: 0,
          seed: 42,
          idleMotion: effIdle,
          actionMotions: effAction
            ? [{ motion: effAction, startSec: effActionStart, durationSec: 0.72 }]
            : [],
        });

        activeProp.root.position.set(
          motionDelta.posOffset[0] + (libClipEval?.posOffset[0] ?? 0),
          motionDelta.posOffset[1] + (libClipEval?.posOffset[1] ?? 0),
          motionDelta.posOffset[2] + (libClipEval?.posOffset[2] ?? 0),
        );
        activeProp.root.rotation.set(
          motionDelta.rotRadOffset[0] + (libClipEval?.rotRadOffset[0] ?? 0),
          propFrontYawRad + motionDelta.rotRadOffset[1] + (libClipEval?.rotRadOffset[1] ?? 0),
          motionDelta.rotRadOffset[2] + (libClipEval?.rotRadOffset[2] ?? 0),
        );
        activeProp.root.scale.set(
          motionDelta.scaleMul[0] * (libClipEval?.scaleMul[0] ?? 1),
          motionDelta.scaleMul[1] * (libClipEval?.scaleMul[1] ?? 1),
          motionDelta.scaleMul[2] * (libClipEval?.scaleMul[2] ?? 1),
        );

        if (activeProp.resetParts) {
          activeProp.resetParts();
          if (activeProp.setPartOverride && libClipEval && libClipEval.partOverrides.size > 0) {
            for (const [partId, ov] of libClipEval.partOverrides) {
              activeProp.setPartOverride(partId, ov);
            }
          }
        }
        if (activeProp.resetJoints && activeProp.setJointValue) {
          activeProp.resetJoints();
          if (libClipEval) {
            for (const [jId, jVal] of libClipEval.jointValues) {
              activeProp.setJointValue(jId, jVal);
            }
          }
          if (p.subview === "objects" && p.autoSweepJoints && p.activeJointSpecs.length > 0) {
            for (let idx = 0; idx < p.activeJointSpecs.length; idx += 1) {
              const j = p.activeJointSpecs[idx]!;
              const mid = (j.min + j.max) * 0.5;
              const half = (j.max - j.min) * 0.42;
              activeProp.setJointValue(j.id, mid + Math.sin(t * 2.15 + idx * 0.82) * half);
            }
          } else if (p.subview === "objects") {
            for (const [jId, jVal] of Object.entries(p.jointOverrides)) {
              activeProp.setJointValue(jId, jVal);
            }
          }
        }
        activeProp.updateAt?.(t);

        const maxSpan = Math.max(propDims[0], propDims[1], propDims[2]);
        baseTargetY = Math.max(0.14, propDims[1] * 0.46);
        baseCamDist = Math.min(7.5, Math.max(1.15, maxSpan * 2.15));
      }

      // Smooth damped interpolation for silky Zoom, Pan & Camera Angle Preset transitions
      const damp = 1 - Math.exp(-14 * dt);
      const sc = smoothCamRef.current;
      sc.yaw += (p.orbitYawRad - sc.yaw) * damp;
      sc.pitch += (p.orbitPitchRad - sc.pitch) * damp;
      sc.zoom += (p.zoomFactor - sc.zoom) * damp;
      sc.panX += (p.panOffset[0] - sc.panX) * damp;
      sc.panY += (p.panOffset[1] - sc.panY) * damp;

      const effectiveDist = Math.max(0.42, baseCamDist * sc.zoom);
      const cosP = Math.cos(sc.pitch);
      const targetX = sc.panX;
      const targetY = Math.max(0.05, baseTargetY + sc.panY);

      camera.position.set(
        targetX + Math.sin(sc.yaw) * cosP * effectiveDist,
        targetY + Math.sin(sc.pitch) * effectiveDist,
        Math.cos(sc.yaw) * cosP * effectiveDist,
      );
      camera.lookAt(targetX, targetY, 0);

      renderer.render(scene3d, camera);
      frameCounter += 1;
      if (canvasRef.current && frameCounter % 6 === 1) {
        canvasRef.current.dataset.auditionFrame = String(frameCounter);
      }
      rafId = requestAnimationFrame(tick);
    };

    let rafId = 0;
    tick(performance.now());

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      activePool.disposeAll();
      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      try {
        renderer.forceContextLoss?.();
      } catch {
        // Safe cleanup
      }
    };
  }, []);

  // --- Camera Preset & Zoom Helpers ---
  const applyCameraPreset = (preset: "3/4" | "front" | "side" | "back" | "close") => {
    setActiveCameraPreset(preset);
    if (preset === "3/4") {
      setOrbitYawRad(0.38);
      setOrbitPitchRad(0.18);
      setZoomFactor(1.0);
      setPanOffset([0, 0]);
    } else if (preset === "front") {
      setOrbitYawRad(0);
      setOrbitPitchRad(0.08);
      setZoomFactor(1.0);
      setPanOffset([0, 0]);
    } else if (preset === "side") {
      setOrbitYawRad(Math.PI * 0.5);
      setOrbitPitchRad(0.08);
      setZoomFactor(1.0);
      setPanOffset([0, 0]);
    } else if (preset === "back") {
      setOrbitYawRad(Math.PI);
      setOrbitPitchRad(0.12);
      setZoomFactor(1.0);
      setPanOffset([0, 0]);
    } else {
      setOrbitYawRad(0.2);
      setOrbitPitchRad(0.1);
      setZoomFactor(0.46);
      setPanOffset([0, stageMode.isCharacterStage ? 0.34 : 0.08]);
    }
  };

  const adjustZoomByFactor = (multiplier: number) => {
    setActiveCameraPreset(null);
    setZoomFactor((z) => Math.max(0.3, Math.min(2.6, Number((z * multiplier).toFixed(3)))));
  };

  // --- Motion Selection Handlers ---
  const handleSelectUnifiedMotionCard = (card: UnifiedMotionCard) => {
    setAuditionPlaying(true);
    setAutoSweepJoints(false);
    setRigCalibrationActive(false);

    const prevCard = activeMotionCard;
    if (
      prevCard.selection.kind === "char_preset" &&
      card.selection.kind === "char_preset"
    ) {
      setPrevClipState({ id: prevCard.selection.id, switchedAtSec: clockSecRef.current });
    } else {
      setPrevClipState(null);
    }
    clipStartClockRef.current = clockSecRef.current;
    setActiveMotionCardKey(card.key);

    if (card.selection.kind === "char_preset") {
      const id = card.selection.id;
      const meta = CHARACTER_MOTION_PRESETS.find((p) => p.id === id);
      if (isSeatedOnlyPreset(id)) {
        setAuditionSeated(true);
      } else if (meta && !meta.worksSeated) {
        setAuditionSeated(false);
      }
    } else if (card.scope === "character") {
      setAuditionSeated(false);
    } else if (card.selection.kind === "library_clip") {
      // Auto-select a compatible articulated prop if the clip specifies target assets/joints
      const libClip = findMotionClipById(card.selection.id);
      const reqAssetId = libClip?.requires?.assetId;
      if (reqAssetId) {
        const hit = builtInAndSavedObjects.find(
          (p) => p.id === reqAssetId || p.id.endsWith(`-${reqAssetId}`),
        );
        if (hit) setMotionPreviewPropId(hit.id);
      }
    }
  };

  const handleSelectCharacterSurfaceMotion = (encoded: string) => {
    setAuditionPlaying(true);
    setAutoSweepJoints(false);
    setRigCalibrationActive(false);
    setJointOverrides({});

    if (encoded === "rest") {
      setCharTestMotion(null);
      setAuditionSeated(false);
      return;
    }
    const nowSec = clockSecRef.current;
    if (encoded.startsWith("clip:")) {
      const clipId = encoded.slice("clip:".length);
      setCharTestMotion({ kind: "library_clip", id: clipId, isHumanoid: true });
      setCharTestMotionStartSec(nowSec);
      setAuditionSeated(false);
      return;
    }
    if (encoded.startsWith("preset:")) {
      const presetId = encoded.slice("preset:".length);
      if (charTestMotion?.kind === "char_preset") {
        setPrevClipState({ id: charTestMotion.id, switchedAtSec: nowSec });
      }
      setCharTestMotion({ kind: "char_preset", id: presetId });
      setCharTestMotionStartSec(nowSec);
      const meta = CHARACTER_MOTION_PRESETS.find((p) => p.id === presetId);
      if (isSeatedOnlyPreset(presetId)) {
        setAuditionSeated(true);
      } else if (meta && !meta.worksSeated) {
        setAuditionSeated(false);
      }
    }
  };

  const handleSelectObjectSurfaceMotion = (encoded: string) => {
    setAuditionPlaying(true);
    setAutoSweepJoints(false);
    setJointOverrides({});
    if (encoded === "rest") {
      setAuditionIdleMotion("none");
      setAuditionActionMotion(null);
      setAuditionLibraryClipId(null);
      return;
    }
    if (encoded.startsWith("clip:")) {
      const clipId = encoded.slice("clip:".length);
      setAuditionIdleMotion("none");
      setAuditionActionMotion(null);
      setAuditionLibraryClipId(clipId);
      setLibraryClipStartClockSec(clockSecRef.current);
      return;
    }
    if (encoded.startsWith("idle:")) {
      setAuditionLibraryClipId(null);
      setAuditionActionMotion(null);
      setAuditionIdleMotion(encoded.slice("idle:".length) as ObjectIdleMotion);
      return;
    }
    if (encoded.startsWith("action:")) {
      setAuditionLibraryClipId(null);
      setAuditionActionMotion(encoded.slice("action:".length) as ObjectActionMotion);
      setActionTriggerClockSec(clockSecRef.current);
    }
  };

  // --- Primary Actions: Use as Film Actor / Add Object to Scene / Apply Motion to Beat ---
  const handleUseCharacterAsFilmActor = async () => {
    if (!scene) return;
    const isBuiltinHero = selectedCharacterKey === BUILTIN_ALAMEHAN_KEY;
    const isBuiltinNpc = selectedCharacterKey === BUILTIN_ALAMEHAN_NPC_KEY;
    const isCustom = !isBuiltinHero && !isBuiltinNpc;
    if (isCustom) {
      setHydratingPropId(selectedCharacterKey);
      await hydrateSingleLocalBankAsset(selectedCharacterKey);
      setHydratingPropId(null);
      bumpSand3dHydrationTick();
    }

    const rigStyle = isBuiltinHero
      ? ("alamehan" as const)
      : isBuiltinNpc
        ? ("alamehan_npc" as const)
        : ("custom_glb" as const);

    const displayName = isBuiltinHero
      ? "Alamehan"
      : isBuiltinNpc
        ? "Alamehan NPC"
        : humanizeAssetTitle(
            (isId
              ? activeSelectedCharacterEntry?.titleId
              : activeSelectedCharacterEntry?.titleEn) ?? "Hero",
          );

    if (scene.cast.length > 0) {
      const targetIdx = 0;
      const existing = scene.cast[targetIdx]!;
      const updatedActor = {
        ...existing,
        displayName,
        rigStyle,
        assetId: selectedCharacterKey,
        accentColor: auditionAccentColor,
        accessory: auditionAccessory,
      };
      const ok = await patchScene(
        [{ path: `cast.${targetIdx}`, value: updatedActor }],
        { unlock: true },
      );
      if (ok) {
        await selectEntity(existing.id);
        setActiveTab("studio");
        showToast(
          isId
            ? `'${displayName}' kini menjadi aktor utama film.`
            : `'${displayName}' is now the lead film actor.`,
        );
      }
      return;
    }

    const newActorId = isCustom
      ? selectedCharacterKey.replace(/^bank-/, "").slice(0, 18) || "hero"
      : "host";
    const ok = await patchScene(
      [
        {
          path: "cast",
          value: [
            {
              id: newActorId,
              displayName,
              rigStyle,
              ...(isCustom ? { assetId: selectedCharacterKey } : {}),
              costumeId: auditionCostumeId,
              accessory: auditionAccessory,
              bodyBuild: "regular",
              voiceProfileId: "am_michael",
              initialPlacement: { mode: "ground", x: -0.45, z: -0.2, yawDeg: 14 },
            },
          ],
        },
      ],
      { unlock: true },
    );
    if (ok) {
      await selectEntity(newActorId);
      setActiveTab("studio");
      showToast(
        isId
          ? `'${displayName}' ditambahkan sebagai aktor film.`
          : `Added '${displayName}' as film actor.`,
      );
    }
  };

  const handleApplyMotionToActiveBeat = async () => {
    if (!scene || scene.beats.length === 0) return;
    if (scene.cast.length === 0) {
      showToast(
        isId
          ? "Tambahkan karakter dulu agar gerak dapat diterapkan ke dialog."
          : "Add a character first to apply character motion to a beat.",
      );
      return;
    }
    const bIdx = Math.max(
      0,
      scene.beats.findIndex((b) => b.id === targetBeatId),
    );
    const beat = scene.beats[bIdx]!;
    const actorId = beat.speaker.startsWith("actor:")
      ? beat.speaker.slice("actor:".length)
      : scene.cast[0]!.id;
    const clipId =
      activeMotionCard.selection.kind === "char_preset" ||
      activeMotionCard.selection.kind === "library_clip"
        ? activeMotionCard.selection.id
        : "explain";

    const ok = await patchScene([
      {
        path: `beats.${bIdx}.actions`,
        value: [
          {
            at: { kind: "word", beatId: beat.id, wordIndex: 0, offsetSec: 0 },
            actorId,
            clip: clipId,
          },
        ],
      },
    ]);
    if (ok) {
      showToast(
        isId
          ? `Gerak '${clipId}' diterapkan ke dialog ${beat.id}.`
          : `Applied '${clipId}' motion to beat ${beat.id}.`,
      );
      setActiveTab("studio");
    }
  };

  const handleStageOrSwapCatalogProp = async (propEntry: CatalogPropEntry) => {
    if (!scene) return;
    if (propEntry.sourceOrigin === "sand3d_shard" || propEntry.sourceOrigin === "local_bank") {
      setHydratingPropId(propEntry.id);
      await hydrateSingleLocalBankAsset(propEntry.id);
      setHydratingPropId(null);
      bumpSand3dHydrationTick();
    }

    const isMulti = scene.scenes.length > 0;
    const activeActIndex =
      isMulti && wordMap
        ? resolveActiveSceneActAtTime(scene, wordMap, playheadSec).activeAct.index
        : 0;
    const activeProps = isMulti ? (scene.scenes[activeActIndex]?.props ?? []) : scene.props;
    const propsPathPrefix = isMulti ? `scenes.${activeActIndex}.props` : "props";
    const frontOffset =
      getOrParseCatalogGlbTemplate(propEntry.id)?.frontYawOffsetDeg ??
      propEntry.frontYawOffsetDeg ??
      0;

    if (sand3dTargetPropId) {
      const targetIdx = activeProps.findIndex((p) => p.id === sand3dTargetPropId);
      if (targetIdx >= 0) {
        const prevProp = activeProps[targetIdx]!;
        const nextList = activeProps.map((p, idx) =>
          idx === targetIdx
            ? {
                ...prevProp,
                source: { type: "catalog" as const, assetId: propEntry.id },
                ...(prevProp.placement.mode === "ground"
                  ? { placement: { ...prevProp.placement, yawDeg: -12 - frontOffset } }
                  : {}),
              }
            : p,
        );
        const ok = await patchScene([{ path: propsPathPrefix, value: nextList }], { unlock: true });
        closeSand3dLibrary();
        if (ok) {
          await selectEntity(sand3dTargetPropId);
          setActiveTab("studio");
          showToast(
            isId
              ? `Objek diganti menjadi '${propEntry.titleId}'.`
              : `Replaced stage prop with '${propEntry.titleEn}'.`,
          );
        }
        return;
      }
      closeSand3dLibrary();
    }

    const baseSlug =
      propEntry.id
        .replace(/^s3d-[a-z]+-/, "")
        .replace(/^bank-/, "")
        .split("-")
        .slice(0, 2)
        .join("-")
        .slice(0, 14) || "prop";
    const allUsedPropIds = new Set(
      [...scene.props, ...scene.scenes.flatMap((sc) => sc.props)].map((p) => p.id),
    );
    let seqNum = activeProps.length + 1;
    let newPropId = `${baseSlug}-${seqNum}`;
    while (allUsedPropIds.has(newPropId)) {
      seqNum += 1;
      newPropId = `${baseSlug}-${seqNum}`;
    }
    const spreadX = ((activeProps.length % 3) - 1) * 0.88;

    const selectedLibClip = auditionLibraryClipId
      ? findMotionClipById(auditionLibraryClipId)
      : undefined;

    const ops: ScenePatchOperation[] = [
      {
        path: propsPathPrefix,
        value: [
          ...activeProps,
          {
            id: newPropId,
            source: { type: "catalog", assetId: propEntry.id },
            placement: {
              mode: "ground",
              x: Number(spreadX.toFixed(2)),
              z: -1.32,
              yawDeg: -12 - frontOffset,
            },
            scale: 1,
            ...(auditionIdleMotion !== "none" ? { idleMotion: auditionIdleMotion } : {}),
            ...(selectedLibClip?.loop ? { idleClip: selectedLibClip.id } : {}),
            explode01: 0,
          },
        ],
      },
    ];

    if (selectedLibClip && !selectedLibClip.loop && scene.beats.length > 0) {
      const activeActId = isMulti ? scene.scenes[activeActIndex]?.id : undefined;
      const targetBeatIdx = Math.max(
        0,
        activeActId ? scene.beats.findIndex((b) => b.sceneId === activeActId) : 0,
      );
      const targetBeat = scene.beats[targetBeatIdx] ?? scene.beats[0]!;
      ops.push({
        path: `beats.${targetBeatIdx}.propActions`,
        value: [
          ...targetBeat.propActions,
          {
            at: { kind: "word", beatId: targetBeat.id, wordIndex: 0, offsetSec: 0 },
            propId: newPropId,
            clip: selectedLibClip.id,
            durationSec: selectedLibClip.durationSec,
          },
        ],
      });
    } else if (auditionActionMotion && scene.beats.length > 0) {
      const activeActId = isMulti ? scene.scenes[activeActIndex]?.id : undefined;
      const targetBeatIdx = Math.max(
        0,
        activeActId ? scene.beats.findIndex((b) => b.sceneId === activeActId) : 0,
      );
      const targetBeat = scene.beats[targetBeatIdx] ?? scene.beats[0]!;
      ops.push({
        path: `beats.${targetBeatIdx}.propActions`,
        value: [
          ...targetBeat.propActions,
          {
            at: { kind: "word", beatId: targetBeat.id, wordIndex: 0, offsetSec: 0 },
            propId: newPropId,
            motion: auditionActionMotion,
            durationSec: 0.72,
          },
        ],
      });
    }

    const ok = await patchScene(ops, { unlock: true });
    if (ok) {
      await selectEntity(newPropId);
      setActiveTab("studio");
      showToast(
        isId
          ? `'${propEntry.titleId}' ditambahkan ke adegan aktif.`
          : `Added '${propEntry.titleEn}' to the active scene.`,
      );
    }
  };

  // --- 4-View Turnaround, Copy Helpers & External AI Importer ---
  const handleCapture4ViewPng = () => {
    if (!activeInspectedGlbEntry) return;
    const tpl = getOrParseCatalogGlbTemplate(activeInspectedGlbEntry.id);
    const dims: [number, number, number] = tpl
      ? [
          Math.max(0.12, tpl.boundsMax[0] - tpl.boundsMin[0]),
          Math.max(0.12, tpl.boundsMax[1] - tpl.boundsMin[1]),
          Math.max(0.12, tpl.boundsMax[2] - tpl.boundsMin[2]),
        ]
      : activeInspectedGlbEntry.dimensions;
    const frontYawRad = tpl ? -((tpl.frontYawOffsetDeg ?? 0) * Math.PI) / 180 : 0;
    const ok = renderAndDownload4ViewTurnaroundPng({
      assetId: activeInspectedGlbEntry.id,
      styleId: auditionStyleId,
      theme,
      dimensions: dims,
      frontYawRad,
      jointValues: jointOverrides,
    });
    showToast(
      ok
        ? isId
          ? "Gambar 4-View PNG (1600×1600) berhasil diunduh."
          : "Downloaded 4-View turnaround PNG (1600×1600)."
        : isId
          ? "WebGL tidak tersedia di lingkungan ini untuk merender 4-View PNG."
          : "WebGL context unavailable to render 4-View PNG.",
    );
  };

  const handleCopyTextHelper = async (text: string, labelEn: string, labelId: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Safe fallback in restricted headless tests
    }
    showToast(isId ? `${labelId} berhasil disalin.` : `Copied ${labelEn}.`);
  };

  const handleIngestDroppedOrPickedFile = async (file: File) => {
    setImportErrorText(null);
    if (file.name.toLowerCase().endsWith(".glb")) {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      setImportPendingGlb({
        fileName: file.name,
        glbBase64: uint8ToBase64Chunked(bytes),
        byteLength: bytes.byteLength,
      });
      setImportJsonDraft("");
      return;
    }
    const text = await file.text();
    setImportPendingGlb(null);
    setImportJsonDraft(text);
  };

  const handleBrowseDeviceFile = () => {
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".json,.glb,.usda,.usd,application/json,model/gltf-binary";
    picker.onchange = () => {
      const file = picker.files?.[0];
      if (file) void handleIngestDroppedOrPickedFile(file);
    };
    picker.click();
  };

  const parsedDraftPreview = useMemo(
    () =>
      inspectImportDraftPayload({
        pendingGlb: importPendingGlb,
        jsonDraft: importJsonDraft,
        isId,
      }),
    [importPendingGlb, importJsonDraft, isId],
  );

  const handleConfirmImportAiAsset = async () => {
    if (importingBusy) return;
    setImportErrorText(null);
    setImportingBusy(true);
    try {
      const routeImportedEntry = (entry: CatalogPropEntry) => {
        const isChar = isHumanoidAssetMetadata({
          rig: entry.rig,
          jointIds: entry.joints,
          tags: entry.tags,
        });
        setJointOverrides({});
        setAutoSweepJoints(false);
        setRigCalibrationActive(false);
        if (isChar) {
          setSubview("characters");
          setCharScope("all");
          setCharSearch("");
          setSelectedCharacterKey(entry.id);
          setMotionPreviewCharKey(entry.id);
        } else {
          setSubview("objects");
          setPropScope("all");
          setPropSearch("");
          setArticulatedOnly(false);
          setSelectedPropAssetId(entry.id);
          setAuditionLibraryClipId(null);
        }
      };

      if (importPendingGlb) {
        const res = await importExternalAiPayloadToStudio({
          kind: "glb",
          glbBase64: importPendingGlb.glbBase64,
          fileName: importPendingGlb.fileName,
        });
        if (res.ok && res.entries?.length) {
          routeImportedEntry(res.entries[0]!.catalogEntry);
          setImportPendingGlb(null);
          setImportModalOpen(false);
          return;
        }
        setImportErrorText(res.error ?? "Failed to import GLB.");
        return;
      }

      const trimmed = importJsonDraft.trim();
      if (!trimmed) {
        setImportErrorText(
          isId
            ? "Tempel kode JSON aset/patch/gerak atau pilih file .json / .glb terlebih dahulu."
            : "Paste 3D asset / patch / motion JSON or choose a .json / .glb file first.",
        );
        return;
      }

      const scultaScript = extractScultaScriptFromReply(trimmed);
      if (scultaScript && !trimmed.startsWith("{") && !trimmed.startsWith("[")) {
        try {
          const scultaRes = await studioPostJson<{
            ok: boolean;
            assetId: string;
            catalogEntry?: CatalogPropEntry;
            glbBase64?: string;
            error?: string;
          }>("/__studio/api/sculta/compile", {
            script: scultaScript,
            assetId: `sculta-${Date.now().toString(36)}`,
          });
          if (!scultaRes.ok || !scultaRes.catalogEntry) {
            setImportErrorText(scultaRes.error ?? "Sculta compilation failed.");
            return;
          }
          if (scultaRes.glbBase64) {
            const bin = atob(scultaRes.glbBase64);
            const bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
            registerExternalGlbBytes(scultaRes.assetId, bytes);
          }
          registerCustomCatalogProps([scultaRes.catalogEntry]);
          bumpSand3dHydrationTick();
          routeImportedEntry(scultaRes.catalogEntry);
          setImportJsonDraft("");
          setImportModalOpen(false);
          return;
        } catch (err) {
          setImportErrorText(err instanceof Error ? err.message : String(err));
          return;
        }
      }

      const res = trimmed.startsWith("#usda")
        ? await importExternalAiPayloadToStudio({
            kind: "usda",
            usdaText: trimmed,
            title: "Imported OpenUSD Asset",
          })
        : await importExternalAiPayloadToStudio({
            kind: "foundry_json",
            jsonText: trimmed,
            targetAssetId: activeInspectedGlbEntry?.id,
          });

      if (!res.ok) {
        setImportErrorText(
          res.error ??
            (isId
              ? "Gagal mengompilasi. Pastikan struktur JSON sesuai format v5.0."
              : "Compilation failed. Verify the JSON matches v5.0 schema."),
        );
        return;
      }

      if (res.resultKind === "motion_library" && res.libraries?.length) {
        const firstClip = res.libraries[0]?.clips[0];
        if (firstClip) {
          setSubview("motions");
          setMotionScope("custom");
          setMotionSearch("");
          setAuditionPlaying(true);
          clipStartClockRef.current = clockSecRef.current;
          setActiveMotionCardKey(`clip:${firstClip.id}`);
          if (isClipHumanoid(firstClip) && savedHumanoidCharacters[0]) {
            setMotionPreviewCharKey(savedHumanoidCharacters[0].id);
          }
        }
        setImportJsonDraft("");
        setImportModalOpen(false);
        return;
      }

      if (res.entries && res.entries.length > 0) {
        routeImportedEntry(res.entries[0]!.catalogEntry);
        setImportJsonDraft("");
        setImportPendingGlb(null);
        setImportModalOpen(false);
      }
    } finally {
      setImportingBusy(false);
    }
  };

  // --- Stage Title & Derived Options ---
  const stageHeaderTitle = useMemo(() => {
    if (subview === "characters") {
      if (selectedCharacterKey === BUILTIN_ALAMEHAN_KEY) return isId ? "Alamehan (Utama)" : "Alamehan (Hero)";
      if (selectedCharacterKey === BUILTIN_ALAMEHAN_NPC_KEY) return isId ? "NPC Alamehan (Modular)" : "Alamehan NPC (Modular)";
      return activeSelectedCharacterEntry
        ? humanizeAssetTitle(
            isId ? activeSelectedCharacterEntry.titleId : activeSelectedCharacterEntry.titleEn,
          )
        : "3D Character";
    }
    if (subview === "objects") {
      return activeSelectedObjectProp
        ? humanizeAssetTitle(
            isId ? activeSelectedObjectProp.titleId : activeSelectedObjectProp.titleEn,
          )
        : "3D Object";
    }
    return isId ? activeMotionCard.titleId : activeMotionCard.titleEn;
  }, [
    subview,
    selectedCharacterKey,
    activeSelectedCharacterEntry,
    activeSelectedObjectProp,
    activeMotionCard,
    isId,
  ]);

  const objectPreviewOptions = useMemo(() => {
    const picks: CatalogPropEntry[] = [];
    const seen = new Set<string>();
    const addProp = (p?: CatalogPropEntry) => {
      if (!p || seen.has(p.id)) return;
      seen.add(p.id);
      picks.push(p);
    };
    for (const p of builtInAndSavedObjects) {
      if (p.sourceOrigin === "local_bank") addProp(p);
    }
    for (const id of DEFAULT_OBJECT_PREVIEW_IDS) {
      addProp(builtInAndSavedObjects.find((p) => p.id === id));
    }
    addProp(builtInAndSavedObjects.find((p) => p.id === motionPreviewPropId));
    return picks.map((p) => ({
      value: p.id,
      label: humanizeAssetTitle(isId ? p.titleId : p.titleEn),
    }));
  }, [builtInAndSavedObjects, motionPreviewPropId, isId]);

  const totalUnifiedObjectsCount =
    builtInAndSavedObjects.length + (sand3dPackStats?.totalAssets ?? 0);

  const customMotionsCount = useMemo(
    () => allUnifiedMotionCards.filter((m) => m.categoryKey === "custom").length,
    [allUnifiedMotionCards],
  );
  const humanoidClipsCount = useMemo(
    () => allUnifiedMotionCards.filter((m) => m.categoryKey === "humanoid_clips").length,
    [allUnifiedMotionCards],
  );
  const objectMotionsCount = useMemo(
    () => allUnifiedMotionCards.filter((m) => m.categoryKey === "objects").length,
    [allUnifiedMotionCards],
  );

  // Unified Character Test Motion dropdown options
  const characterSurfaceMotionOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "rest", label: isId ? "Pose Istirahat (Netral)" : "Rest Pose (Neutral)" },
    ];
    for (const c of humanoidCustomClips) {
      opts.push({ value: `clip:${c.id}`, label: `★ ${isId ? c.titleId : c.titleEn}` });
    }
    for (const c of humanoidStarterClips) {
      opts.push({ value: `clip:${c.id}`, label: `◆ ${isId ? c.titleId : c.titleEn}` });
    }
    for (const preset of CHARACTER_MOTION_PRESETS) {
      opts.push({
        value: `preset:${preset.id}`,
        label: isId ? preset.titleId : preset.titleEn,
      });
    }
    return opts;
  }, [humanoidCustomClips, humanoidStarterClips, isId]);

  // Unified Object Test Motion dropdown options
  const objectSurfaceMotionOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "rest", label: isId ? "Diam (Netral)" : "Rest (Static)" },
    ];
    for (const c of compatibleObjectClips) {
      opts.push({ value: `clip:${c.id}`, label: `★ ${isId ? c.titleId : c.titleEn}` });
    }
    for (const m of OBJECT_IDLE_MOTIONS) {
      if (m.id === "none") continue;
      opts.push({ value: `idle:${m.id}`, label: `∞ ${isId ? m.titleId : m.titleEn}` });
    }
    for (const m of OBJECT_ACTION_MOTIONS) {
      opts.push({ value: `action:${m.id}`, label: `⚡ ${isId ? m.titleId : m.titleEn}` });
    }
    return opts;
  }, [compatibleObjectClips, isId]);

  const currentObjectSurfaceMotionValue = useMemo(() => {
    if (auditionLibraryClipId) return `clip:${auditionLibraryClipId}`;
    if (auditionActionMotion) return `action:${auditionActionMotion}`;
    if (auditionIdleMotion !== "none") return `idle:${auditionIdleMotion}`;
    return "rest";
  }, [auditionLibraryClipId, auditionActionMotion, auditionIdleMotion]);

  // Shared On-Demand Collapsible Drawers for Custom GLB Characters & 3D Objects
  const renderOnDemandTechnicalDrawers = () => {
    if (!activeInspectedGlbEntry) return null;
    const targetAssetId = activeInspectedGlbEntry.id;

    return (
      <>
        {activeInspectedJoints.length > 0 ? (
          <Collapsible
            title={
              isId
                ? `Sendi & Kalibrasi (${activeInspectedJoints.length})`
                : `Joints & Calibration (${activeInspectedJoints.length})`
            }
            defaultOpen={false}
            testId="audition-joints-collapsible"
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 6,
                paddingBottom: 4,
                flexWrap: "wrap",
              }}
            >
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                <Button
                  variant={autoSweepJoints ? "primary" : "secondary"}
                  size="sm"
                  onClick={() => {
                    setAuditionPlaying(true);
                    setRigCalibrationActive(false);
                    setAutoSweepJoints((v) => !v);
                  }}
                  data-testid="audition-autosweep-joints-btn"
                >
                  {autoSweepJoints ? <Pause size={12} /> : <Play size={12} />}
                  <span>
                    {autoSweepJoints
                      ? isId
                        ? "Stop Demo"
                        : "Stop Sweep"
                      : isId
                        ? "Demo Sendi"
                        : "Auto-Sweep"}
                  </span>
                </Button>

                {rigCalibrationSteps.length > 0 ? (
                  <Button
                    variant={rigCalibrationActive ? "primary" : "secondary"}
                    size="sm"
                    onClick={() => {
                      setAuditionPlaying(true);
                      setAutoSweepJoints(false);
                      setRigCalibrationStartClockSec(clockSecRef.current);
                      setRigCalibrationActive((v) => !v);
                    }}
                    data-testid="audition-rig-calibration-btn"
                  >
                    <Compass size={12} />
                    <span>
                      {rigCalibrationActive
                        ? isId
                          ? "Stop Kalibrasi"
                          : "Stop Calibration"
                        : isId
                          ? "Kalibrasi Rig"
                          : "Rig Calibration"}
                    </span>
                  </Button>
                ) : null}
              </div>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setAutoSweepJoints(false);
                  setRigCalibrationActive(false);
                  setJointOverrides({});
                }}
                data-testid="audition-reset-joints-btn"
              >
                <RotateCcw size={12} />
                <span>Reset</span>
              </Button>
            </div>

            {activeInspectedJoints.map((j) => (
              <Slider
                key={j.id}
                label={humanizeJointLabel(j.id)}
                min={Number(j.min.toFixed(2))}
                max={Number(j.max.toFixed(2))}
                step={0.02}
                defaultValue={j.initial}
                value={jointOverrides[j.id] ?? j.initial}
                onChange={(val) => {
                  setAutoSweepJoints(false);
                  setRigCalibrationActive(false);
                  setJointOverrides((prev) => ({ ...prev, [j.id]: val }));
                }}
                onCommit={(val) => {
                  setAutoSweepJoints(false);
                  setRigCalibrationActive(false);
                  setJointOverrides((prev) => ({ ...prev, [j.id]: val }));
                }}
              />
            ))}
          </Collapsible>
        ) : null}

        <Collapsible
          title={isId ? "AI & Rigging Teknis" : "AI & Technical Rigging"}
          defaultOpen={false}
          testId="audition-advanced-prop-collapsible"
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {activeAuthoringBundle?.validation &&
            activeAuthoringBundle.assetId === targetAssetId ? (
              <div
                style={{ display: "flex", flexDirection: "column", gap: 4 }}
                data-testid="foundry-validation-summary"
              >
                <span
                  className={`ms-badge ${
                    activeAuthoringBundle.validation.contractCompliant
                      ? "is-success"
                      : "is-primary"
                  }`}
                  style={{ fontSize: 10.5, alignSelf: "flex-start" }}
                >
                  {activeAuthoringBundle.validation.rigKind} ·{" "}
                  {activeAuthoringBundle.validation.triangleCount.toLocaleString()} /{" "}
                  {activeAuthoringBundle.validation.triangleBudget.toLocaleString()} tris
                  {activeAuthoringBundle.validation.contractCompliant ? " · mehan-rig/v1 ✓" : ""}
                </span>
                {activeAuthoringBundle.validation.warnings.slice(0, 3).map((w, wIdx) => (
                  <span key={wIdx} className="ms-help" style={{ fontSize: 11 }}>
                    ⚠ {w}
                  </span>
                ))}
              </div>
            ) : null}

            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {effectiveJointTableText ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void handleCopyTextHelper(effectiveJointTableText, "Joint Table", "Tabel Sendi")
                  }
                  data-testid="copy-joint-table-btn"
                >
                  <Copy size={11} />
                  <span>{isId ? "Salin Tabel Sendi" : "Copy Joint Table"}</span>
                </Button>
              ) : null}

              {activeAuthoringBundle?.authoringSpec &&
              activeAuthoringBundle.assetId === targetAssetId ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    void handleCopyTextHelper(
                      JSON.stringify(activeAuthoringBundle.authoringSpec, null, 2),
                      "Authoring JSON",
                      "Authoring JSON",
                    )
                  }
                  data-testid="copy-authoring-json-btn"
                >
                  <Copy size={11} />
                  <span>{isId ? "Salin Authoring JSON" : "Copy Authoring JSON"}</span>
                </Button>
              ) : null}

              {activeAuthoringBundle?.migrationTable &&
              activeAuthoringBundle.assetId === targetAssetId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    void handleCopyTextHelper(
                      JSON.stringify(activeAuthoringBundle.migrationTable, null, 2),
                      "Migration Table",
                      "Tabel Migrasi",
                    )
                  }
                  data-testid="copy-migration-table-btn"
                >
                  <Copy size={11} />
                  <span>{isId ? "Salin Tabel Migrasi" : "Copy Migration Table"}</span>
                </Button>
              ) : null}

              {activeAuthoringBundle?.authoringSpec &&
              activeAuthoringBundle.assetId === targetAssetId ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    const out = await autoSnapSavedAssetToGround(targetAssetId);
                    if (out.ok) {
                      const refreshed = await fetchAssetAuthoringBundle(targetAssetId);
                      setActiveAuthoringBundle({ assetId: targetAssetId, ...refreshed });
                    }
                  }}
                  data-testid="autosnap-ground-btn"
                >
                  <Wrench size={11} />
                  <span>Auto-Snap Y=0</span>
                </Button>
              ) : null}
            </div>

            {activeInspectedParts.length > 1 ? (
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 5,
                  maxHeight: 164,
                  overflowY: "auto",
                }}
              >
                {activeInspectedParts.slice(0, 24).map((partName) => {
                  const alreadyJointed = activeInspectedJoints.some((j) =>
                    j.id.toLowerCase().includes(partName.toLowerCase()),
                  );
                  return (
                    <div
                      key={partName}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <span
                        className="ms-mono"
                        style={{
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {partName}
                      </span>
                      {alreadyJointed ? (
                        <span className="ms-badge is-primary" style={{ fontSize: 10 }}>
                          {isId ? "Bersendi" : "Jointed"}
                        </span>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            const res = await promotePartToJointInLocalBank({
                              sourceAssetId: targetAssetId,
                              partName,
                              jointType: /drawer|slide|tray/i.test(partName)
                                ? "prismatic"
                                : "revolute",
                              axis: /drawer|slide|tray/i.test(partName)
                                ? [0, 0, 1]
                                : /lid|hood|cover|flap/i.test(partName)
                                  ? [1, 0, 0]
                                  : [0, 1, 0],
                            });
                            if (res) {
                              if (subview === "objects") {
                                setSelectedPropAssetId(res.entry.catalogEntry.id);
                              } else {
                                setSelectedCharacterKey(res.entry.catalogEntry.id);
                              }
                              setAutoSweepJoints(false);
                              setJointOverrides({ [res.jointId]: 0.55 });
                            }
                          }}
                          data-testid={`promote-part-joint-${partName}`}
                        >
                          <Plus size={11} />
                          <span>{isId ? "Pasang Sendi" : "Rig Joint"}</span>
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>
        </Collapsible>
      </>
    );
  };

  return (
    <div className="ms-assets-shell" data-testid="panel-assets">
      <div className="ms-assets-3zone">
        {/* ZONE 1 (LEFT RAIL): 3 Human Pillars + AI Creation Actions + Scoped Navigation */}
        <aside className="ms-assets-zone">
          <div className="ms-assets-zone-head">
            <div className="ms-pillar-tabs" role="tablist" aria-label="Asset Library Pillars">
              <button
                type="button"
                role="tab"
                aria-selected={subview === "characters"}
                className={`ms-pillar-tab ${subview === "characters" ? "is-active" : ""}`}
                onClick={() => setSubview("characters")}
                data-testid="assets-subview-characters"
              >
                <Users size={14} />
                <span>{isId ? "Karakter" : "Characters"}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subview === "objects"}
                className={`ms-pillar-tab ${subview === "objects" ? "is-active" : ""}`}
                onClick={() => setSubview("objects")}
                data-testid="assets-subview-objects"
              >
                <Box size={14} />
                <span>{isId ? "Objek 3D" : "3D Objects"}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={subview === "motions"}
                className={`ms-pillar-tab ${subview === "motions" ? "is-active" : ""}`}
                onClick={() => setSubview("motions")}
                data-testid="assets-subview-motions"
              >
                <Activity size={14} />
                <span>{isId ? "Gerak" : "Motions"}</span>
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6 }}>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setImportErrorText(null);
                    setImportModalOpen(true);
                  }}
                  data-testid="open-import-ai-asset-btn"
                >
                  <Upload size={13} />
                  <span>{isId ? "+ Impor AI" : "+ Import AI"}</span>
                </Button>

                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setPromptKitOpen(true)}
                  data-testid="open-prompt-kit-btn"
                >
                  <BookOpen size={13} />
                  <span>Prompt Kit</span>
                </Button>
              </div>

              {subview === "objects" ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "2px 4px 0",
                    gap: 8,
                  }}
                >
                  <span
                    className="ms-help"
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, fontWeight: 600 }}
                  >
                    <Zap size={12} />
                    {isId ? "Hanya Bersendi" : "Articulated Only"}
                  </span>
                  <Switch
                    checked={articulatedOnly}
                    ariaLabel={isId ? "Hanya objek berengsel" : "Articulated assets only"}
                    onChange={setArticulatedOnly}
                    testId="prop-articulated-switch"
                  />
                </div>
              ) : null}
            </div>
          </div>

          <div className="ms-assets-zone-scroll">
            {subview === "characters" ? (
              <nav className="ms-domain-list" aria-label="Character Sources">
                <button
                  type="button"
                  className={`ms-domain-btn ${charScope === "all" ? "is-active" : ""}`}
                  onClick={() => setCharScope("all")}
                  data-testid="char-filter-all"
                >
                  <span className="ms-domain-btn-label">
                    <Layers size={14} />
                    <span>{isId ? "Semua Karakter" : "All Characters"}</span>
                  </span>
                  <span className="ms-domain-count">{savedHumanoidCharacters.length + 2}</span>
                </button>
                <button
                  type="button"
                  className={`ms-domain-btn ${charScope === "custom" ? "is-active" : ""}`}
                  onClick={() => setCharScope("custom")}
                  data-testid="char-filter-custom"
                >
                  <span className="ms-domain-btn-label">
                    <Sparkles size={14} />
                    <span>{isId ? "Karakter 3D Kustom" : "My Custom 3D"}</span>
                  </span>
                  <span className="ms-domain-count">{savedHumanoidCharacters.length}</span>
                </button>
                <button
                  type="button"
                  className={`ms-domain-btn ${charScope === "builtin" ? "is-active" : ""}`}
                  onClick={() => setCharScope("builtin")}
                  data-testid="char-filter-builtin"
                >
                  <span className="ms-domain-btn-label">
                    <User size={14} />
                    <span>{isId ? "Aktor Bawaan" : "Built-in Actors"}</span>
                  </span>
                  <span className="ms-domain-count">2</span>
                </button>
              </nav>
            ) : subview === "objects" ? (
              <nav className="ms-domain-list" aria-label="3D Object Categories">
                <button
                  type="button"
                  className={`ms-domain-btn ${propScope === "all" ? "is-active" : ""}`}
                  onClick={() => setPropScope("all")}
                  data-testid="prop-filter-all"
                >
                  <span className="ms-domain-btn-label">
                    <Layers size={14} />
                    <span>{isId ? "Semua Objek 3D" : "All 3D Objects"}</span>
                  </span>
                  <span className="ms-domain-count">
                    {isId
                      ? totalUnifiedObjectsCount.toLocaleString("id-ID")
                      : totalUnifiedObjectsCount.toLocaleString()}
                  </span>
                </button>

                <button
                  type="button"
                  className={`ms-domain-btn ${propScope === "builtin_and_saved" ? "is-active" : ""}`}
                  onClick={() => setPropScope("builtin_and_saved")}
                  data-testid="prop-filter-builtin"
                >
                  <span className="ms-domain-btn-label">
                    <Sparkles size={14} />
                    <span>{isId ? "Simpanan & Bawaan" : "Saved & Built-in"}</span>
                  </span>
                  <span className="ms-domain-count">{builtInAndSavedObjects.length}</span>
                </button>

                {SAND3D_VAULT_DOMAINS.map((dom) => {
                  const domStat = sand3dPackStats?.domains?.find((d) => d.domain === dom.id);
                  const count = domStat?.assetCount ?? 0;
                  if (count === 0 && (sand3dPackStats?.totalAssets ?? 0) === 0) return null;
                  return (
                    <button
                      key={dom.id}
                      type="button"
                      className={`ms-domain-btn ${propScope === dom.id ? "is-active" : ""}`}
                      onClick={() => setPropScope(dom.id)}
                      data-testid={`prop-filter-${dom.id}`}
                      title={isId ? dom.titleId : dom.titleEn}
                    >
                      <span className="ms-domain-btn-label">
                        {renderDomainOrCategoryIcon(dom.id, 14)}
                        <span>{isId ? dom.titleId : dom.titleEn}</span>
                      </span>
                      {count > 0 ? (
                        <span className="ms-domain-count">
                          {isId ? count.toLocaleString("id-ID") : count.toLocaleString()}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </nav>
            ) : (
              <nav className="ms-domain-list" aria-label="Motion Library Categories">
                <button
                  type="button"
                  className={`ms-domain-btn ${motionScope === "all" ? "is-active" : ""}`}
                  onClick={() => setMotionScope("all")}
                  data-testid="motion-cat-all"
                >
                  <span className="ms-domain-btn-label">
                    <Layers size={14} />
                    <span>{isId ? "Semua Gerak" : "All Motions"}</span>
                  </span>
                  <span className="ms-domain-count">{allUnifiedMotionCards.length}</span>
                </button>

                {customMotionsCount > 0 ? (
                  <button
                    type="button"
                    className={`ms-domain-btn ${motionScope === "custom" ? "is-active" : ""}`}
                    onClick={() => setMotionScope("custom")}
                    data-testid="motion-cat-custom"
                  >
                    <span className="ms-domain-btn-label">
                      <Sparkles size={14} />
                      <span>{isId ? "Gerak Kustom" : "My Custom Motions"}</span>
                    </span>
                    <span className="ms-domain-count">{customMotionsCount}</span>
                  </button>
                ) : null}

                {CHARACTER_MOTION_CATEGORIES.map((cat) => {
                  const count = CHARACTER_MOTION_PRESETS.filter((p) => p.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`ms-domain-btn ${motionScope === cat.id ? "is-active" : ""}`}
                      onClick={() => setMotionScope(cat.id)}
                      data-testid={`motion-cat-${cat.id}`}
                    >
                      <span className="ms-domain-btn-label">
                        <User size={14} />
                        <span>{isId ? cat.titleId : cat.titleEn}</span>
                      </span>
                      <span className="ms-domain-count">{count}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  className={`ms-domain-btn ${motionScope === "humanoid_clips" ? "is-active" : ""}`}
                  onClick={() => setMotionScope("humanoid_clips")}
                  data-testid="motion-cat-humanoid-clips"
                >
                  <span className="ms-domain-btn-label">
                    <Activity size={14} />
                    <span>{isId ? "Klip Humanoid" : "Humanoid Clips"}</span>
                  </span>
                  <span className="ms-domain-count">{humanoidClipsCount}</span>
                </button>

                <button
                  type="button"
                  className={`ms-domain-btn ${motionScope === "objects" ? "is-active" : ""}`}
                  onClick={() => setMotionScope("objects")}
                  data-testid="motion-cat-objects"
                >
                  <span className="ms-domain-btn-label">
                    <Cog size={14} />
                    <span>{isId ? "Objek & Mekanisme" : "Object & Mechanism"}</span>
                  </span>
                  <span className="ms-domain-count">{objectMotionsCount}</span>
                </button>
              </nav>
            )}
          </div>
        </aside>

        {/* ZONE 2 (CENTER BROWSER): Instant Search & Clean Scannable Cards */}
        <section className="ms-assets-zone">
          <div className="ms-assets-zone-head">
            {subview === "characters" ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}>
                  <TextField
                    compact
                    value={charSearch}
                    onChange={(e) => setCharSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari karakter (mis. alamehan, npc, karakter kustom)..."
                        : "Search characters (e.g. alamehan, npc, custom character)..."
                    }
                    testId="character-search-input"
                  />
                </div>
                <span className="ms-badge is-primary">
                  {displayedCharacterCards.length} {isId ? "karakter" : "characters"}
                </span>
              </div>
            ) : subview === "objects" ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}>
                  <TextField
                    compact
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari objek 3D (mis. workbench, espresso, tree, microscope)..."
                        : "Search 3D objects (e.g. workbench, espresso, tree, microscope)..."
                    }
                    testId="local-prop-search-input"
                  />
                </div>
                <span className="ms-badge is-primary" data-testid="prop-total-count-badge">
                  {displayedObjects.length > 0
                    ? isId
                      ? `1–${displayedObjects.length.toLocaleString("id-ID")} dari ${totalMatchingPropsCount.toLocaleString("id-ID")}`
                      : `1–${displayedObjects.length.toLocaleString()} of ${totalMatchingPropsCount.toLocaleString()}`
                    : "0"}
                </span>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}>
                  <TextField
                    compact
                    value={motionSearch}
                    onChange={(e) => setMotionSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari gerak karakter & objek (mis. gangnam, duduk, jalan, spin)..."
                        : "Search character & object motions (e.g. gangnam, sit, walk, spin)..."
                    }
                    testId="motion-search-input"
                  />
                </div>
                <span className="ms-badge is-primary">
                  {filteredUnifiedMotions.length} {isId ? "gerak" : "motions"}
                </span>
              </div>
            )}
          </div>

          <div className="ms-assets-zone-scroll">
            {subview === "characters" ? (
              displayedCharacterCards.length === 0 ? (
                <EmptyState
                  title={isId ? "Belum ada karakter yang cocok" : "No matching characters"}
                  description={
                    isId
                      ? "Gunakan Prompt Kit untuk membuat karakter 3D kustom atau bersihkan kolom pencarian."
                      : "Use Prompt Kit to craft a custom 3D character or clear the search box."
                  }
                />
              ) : (
                <div className="ms-asset-card-grid">
                  {displayedCharacterCards.map((card) => {
                    const active = card.key === selectedCharacterKey;
                    const jointCount = card.entry
                      ? (card.entry.nJoints ?? card.entry.joints?.length ?? 0)
                      : 0;
                    return (
                      <button
                        key={card.key}
                        type="button"
                        className={`ms-asset-card ${active ? "is-active" : ""}`}
                        onClick={() => {
                          setSelectedCharacterKey(card.key);
                          setJointOverrides({});
                          setAutoSweepJoints(false);
                          setRigCalibrationActive(false);
                        }}
                        data-testid={`character-card-${card.key}`}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "space-between",
                            width: "100%",
                            gap: 8,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
                            <span
                              className={`ms-asset-icon-tile ${
                                card.isCustom ? "is-saved" : "is-articulated"
                              }`}
                            >
                              {card.isCustom ? <Sparkles size={13} /> : <User size={13} />}
                            </span>
                            <strong style={{ fontSize: 12.5, lineHeight: 1.3 }}>
                              {isId ? card.titleId : card.titleEn}
                            </strong>
                          </div>
                          {active ? <Check size={13} style={{ flexShrink: 0, marginTop: 2 }} /> : null}
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          {card.isCustom ? (
                            <>
                              <span className="ms-badge is-success" style={{ fontSize: 10 }}>
                                {isId ? "Kustom 3D" : "Custom 3D"}
                              </span>
                              {jointCount > 0 ? (
                                <span className="ms-badge is-primary" style={{ fontSize: 10 }}>
                                  ⚡ {jointCount} {isId ? "sendi" : "joints"}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span className="ms-badge" style={{ fontSize: 10 }}>
                              {isId ? "Rig Bawaan" : "Built-in Rig"}
                            </span>
                          )}
                          <span className="ms-help" style={{ fontSize: 10.5 }}>
                            {isId ? card.subtitleId : card.subtitleEn}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )
            ) : subview === "objects" ? (
              displayedObjects.length === 0 ? (
                <EmptyState
                  title={
                    vaultLoading
                      ? isId
                        ? "Memuat katalog lokal..."
                        : "Loading local catalog..."
                      : isId
                        ? "Tidak ada objek yang cocok"
                        : "No matching 3D objects"
                  }
                  description={
                    isId
                      ? "Coba kata kunci lain (mis. tree, lamp, cabinet, telescope) atau matikan filter Hanya Bersendi."
                      : "Try another keyword (e.g. tree, lamp, cabinet, telescope) or turn off Articulated Only."
                  }
                />
              ) : (
                <>
                  <div className="ms-asset-card-grid">
                    {displayedObjects.map((prop) => {
                      const active = prop.id === selectedPropAssetId;
                      const isPinned = prop.sourceOrigin === "local_bank";
                      const jointCount = prop.nJoints ?? prop.joints?.length ?? 0;
                      const dimsLabel = formatDimensionsCompact(prop.dimensions);
                      const cleanTitle = humanizeAssetTitle(isId ? prop.titleId : prop.titleEn);
                      return (
                        <button
                          key={prop.id}
                          type="button"
                          className={`ms-asset-card ${active ? "is-active" : ""}`}
                          onClick={() => {
                            setSelectedPropAssetId(prop.id);
                            setJointOverrides({});
                            setAutoSweepJoints(false);
                            setAuditionLibraryClipId(null);
                          }}
                          data-testid={`prop-bank-card-${prop.id}`}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "flex-start",
                              justifyContent: "space-between",
                              width: "100%",
                              gap: 8,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
                              <span
                                className={`ms-asset-icon-tile ${
                                  isPinned ? "is-saved" : jointCount > 0 ? "is-articulated" : ""
                                }`}
                              >
                                {isPinned ? (
                                  <Sparkles size={13} />
                                ) : (
                                  renderDomainOrCategoryIcon(prop.category, 13)
                                )}
                              </span>
                              <strong
                                style={{
                                  fontSize: 12.5,
                                  lineHeight: 1.3,
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  display: "-webkit-box",
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: "vertical",
                                }}
                              >
                                {cleanTitle}
                              </strong>
                            </div>
                            {active ? <Check size={13} style={{ flexShrink: 0, marginTop: 2 }} /> : null}
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                            {jointCount > 0 ? (
                              <span className="ms-badge is-primary" style={{ fontSize: 10 }}>
                                ⚡ {jointCount} {isId ? "sendi" : jointCount === 1 ? "joint" : "joints"}
                              </span>
                            ) : null}
                            {isPinned ? (
                              <span className="ms-badge is-success" style={{ fontSize: 10 }}>
                                {isId ? "Simpanan" : "Saved"}
                              </span>
                            ) : null}
                            {dimsLabel ? (
                              <span className="ms-mono ms-help" style={{ fontSize: 10.5 }}>
                                {dimsLabel}
                              </span>
                            ) : (
                              <span className="ms-help" style={{ fontSize: 10.5 }}>
                                {prop.isBaked === false ? "DNA Offline" : "GLB"}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {remainingToLoad > 0 ? (
                    <div style={{ display: "flex", justifyContent: "center", paddingTop: 4 }}>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={vaultLoading}
                        onClick={() => void handleLoadMoreVaultProps()}
                        data-testid="load-more-props-btn"
                      >
                        <ChevronDown size={14} />
                        <span>
                          {vaultLoading
                            ? isId
                              ? "Memuat..."
                              : "Loading..."
                            : isId
                              ? `Muat ${Math.min(PAGE_SIZE, remainingToLoad)} Berikutnya (${remainingToLoad.toLocaleString("id-ID")} tersisa)`
                              : `Load Next ${Math.min(PAGE_SIZE, remainingToLoad)} (${remainingToLoad.toLocaleString()} more)`}
                        </span>
                      </Button>
                    </div>
                  ) : null}
                </>
              )
            ) : (
              <div className="ms-asset-card-grid">
                {filteredUnifiedMotions.map((card) => {
                  const active = card.key === activeMotionCard.key;
                  const testId =
                    card.selection.kind === "char_preset"
                      ? `motion-chip-${card.selection.id}`
                      : `motion-card-${card.selection.id}`;
                  return (
                    <button
                      key={card.key}
                      type="button"
                      className={`ms-asset-card ${active ? "is-active" : ""}`}
                      onClick={() => handleSelectUnifiedMotionCard(card)}
                      data-testid={testId}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          width: "100%",
                          gap: 6,
                        }}
                      >
                        <strong style={{ fontSize: 12.5 }}>
                          {isId ? card.titleId : card.titleEn}
                        </strong>
                        {active ? <Check size={13} /> : null}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        {card.isCustom ? (
                          <span className="ms-badge is-success" style={{ fontSize: 10 }}>
                            ★ {isId ? "Kustom" : "Custom"}
                          </span>
                        ) : card.badgeEn ? (
                          <span className="ms-badge is-primary" style={{ fontSize: 10 }}>
                            {isId ? card.badgeId : card.badgeEn}
                          </span>
                        ) : null}
                        {card.worksSeated ? (
                          <span className="ms-badge" style={{ fontSize: 10 }}>
                            {isId ? "Bisa Duduk" : "Seated OK"}
                          </span>
                        ) : null}
                        <span className="ms-mono ms-help" style={{ fontSize: 10.5 }}>
                          {card.codeLabel}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ZONE 3 (RIGHT STAGE): HiDPI Zoom/Pan/Fit/Fullscreen Preview + Simple Surface / Powerful On-Demand */}
        <aside className="ms-assets-zone ms-assets-stage-zone" data-testid="audition-stage-card">
          <div className="ms-assets-zone-head">
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                {stageMode.isCharacterStage ? <User size={14} /> : <Box size={14} />}
                <strong
                  style={{
                    fontSize: 13.5,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {stageHeaderTitle}
                </strong>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                {activeInspectedGlbEntry ? (
                  <IconButton
                    ariaLabel={
                      isId
                        ? "Unduh Gambar 4-View PNG (1600×1600)"
                        : "Download 4-View Turnaround PNG (1600×1600)"
                    }
                    onClick={handleCapture4ViewPng}
                    data-testid="capture-4view-png-btn"
                  >
                    <Camera size={13} />
                  </IconButton>
                ) : null}
                <IconButton
                  ariaLabel={auditionPlaying ? "Pause 3D preview" : "Play 3D preview"}
                  onClick={() => setAuditionPlaying((v) => !v)}
                  data-testid="audition-play-toggle"
                >
                  {auditionPlaying ? <Pause size={13} /> : <Play size={13} />}
                </IconButton>
                <IconButton
                  ariaLabel={isId ? "Layar Penuh 3D" : "Fullscreen 3D Preview"}
                  onClick={() => setIsFullscreen((v) => !v)}
                  data-testid="audition-fullscreen-btn"
                >
                  <Maximize2 size={13} />
                </IconButton>
              </div>
            </div>

            {/* Interactive HiDPI 3D Viewport (Zoom Wheel, Shift/Right-Drag Pan, Double-Click Fit, Fullscreen Theater) */}
            <div
              ref={viewportBoxRef}
              className={`ms-stage-viewport ${isDraggingStage ? "is-dragging" : ""} ${
                isFullscreen ? "is-fullscreen" : ""
              }`}
              data-testid="audition-viewport-box"
              data-fullscreen={String(isFullscreen)}
              onContextMenu={(e) => e.preventDefault()}
              onDoubleClick={() => applyCameraPreset("3/4")}
              onWheel={(e) => {
                e.preventDefault();
                const step = e.deltaY > 0 ? 1.12 : 0.89;
                adjustZoomByFactor(step);
              }}
              onPointerDown={(e) => {
                const isPan = e.shiftKey || e.button === 2 || e.button === 1;
                dragRef.current = {
                  active: true,
                  mode: isPan ? "pan" : "orbit",
                  lastX: e.clientX,
                  lastY: e.clientY,
                };
                setIsDraggingStage(true);
                setActiveCameraPreset(null);
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                const dx = e.clientX - dragRef.current.lastX;
                const dy = e.clientY - dragRef.current.lastY;
                dragRef.current.lastX = e.clientX;
                dragRef.current.lastY = e.clientY;
                if (dragRef.current.mode === "pan") {
                  const panSpeed = 0.0028 * zoomFactor;
                  setPanOffset(([px, py]) => [
                    Math.max(-1.2, Math.min(1.2, px - dx * panSpeed)),
                    Math.max(-0.85, Math.min(1.25, py + dy * panSpeed)),
                  ]);
                } else {
                  setOrbitYawRad((y) => y - dx * 0.01);
                  setOrbitPitchRad((p) => Math.max(-0.22, Math.min(1.18, p + dy * 0.008)));
                }
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
                setIsDraggingStage(false);
              }}
              onPointerCancel={() => {
                dragRef.current.active = false;
                setIsDraggingStage(false);
              }}
            >
              <canvas
                ref={canvasRef}
                style={{ width: "100%", height: "100%", display: "block" }}
                data-testid="audition-webgl-canvas"
                data-audition-mode={subview}
                data-audition-clip={
                  stageMode.motion?.kind === "char_preset" ||
                  stageMode.motion?.kind === "library_clip"
                    ? stageMode.motion.id
                    : "rest"
                }
                data-audition-prop={activeStageGlbId ?? stageMode.charKey}
                data-audition-seated={String(auditionSeated)}
                data-audition-zoom={zoomFactor.toFixed(2)}
              />

              {/* Top Overlay Bar (Status Badge + StylePack + Fullscreen Title/Exit) */}
              <div className="ms-stage-hud-top" onPointerDown={(e) => e.stopPropagation()}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                  {isFullscreen ? (
                    <span className="ms-stage-hud-pill" style={{ padding: "5px 11px", gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{stageHeaderTitle}</strong>
                      <span className="ms-help" style={{ fontSize: 11 }}>
                        {isId
                          ? "Scroll: Zoom · Shift+Drag: Geser · Esc: Tutup"
                          : "Scroll: Zoom · Shift+Drag: Pan · Esc: Exit"}
                      </span>
                    </span>
                  ) : rigCalibrationActive && rigCalibrationCaption ? (
                    <span
                      className="ms-badge is-primary"
                      style={{
                        maxWidth: "calc(100% - 130px)",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                      data-testid="rig-calibration-caption"
                    >
                      🧭 {rigCalibrationCaption}
                    </span>
                  ) : hydratingPropId && hydratingPropId === activeStageGlbId ? (
                    <span
                      className="ms-badge is-primary"
                      style={{ display: "inline-flex", alignItems: "center", gap: 5 }}
                    >
                      <RefreshCw size={11} />
                      <span>{isId ? "Menyiapkan 3D..." : "Loading 3D..."}</span>
                    </span>
                  ) : (
                    <span />
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <Select
                    compact
                    ariaLabel="Preview StylePack"
                    value={auditionStyleId}
                    onChange={setAuditionStyleId}
                    testId="audition-style-select"
                    options={[
                      { value: "cinema-3d", label: "Cinema 3D" },
                      { value: "illustrated-2d", label: "Illustrated 2.5D" },
                      { value: "ink-storybook", label: "Ink Storybook" },
                      { value: "pixel-diorama", label: "Pixel Diorama" },
                    ]}
                  />
                  {isFullscreen ? (
                    <button
                      type="button"
                      className="ms-stage-hud-pill ms-stage-hud-btn"
                      onClick={() => setIsFullscreen(false)}
                      data-testid="audition-fullscreen-exit-btn"
                      aria-label={isId ? "Keluar Layar Penuh" : "Exit Fullscreen"}
                    >
                      <X size={13} />
                      <span>Esc</span>
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Floating Glass Bottom HUD: Camera Angles + Zoom [−] [Fit] [+] + Smart Seat + Fullscreen */}
              <div className="ms-stage-hud-bottom" onPointerDown={(e) => e.stopPropagation()}>
                <div className="ms-stage-hud-pill" aria-label="Camera Angle Presets">
                  {(
                    [
                      { id: "3/4", en: "3/4", idLbl: "3/4" },
                      { id: "front", en: "Front", idLbl: "Depan" },
                      { id: "side", en: "Side", idLbl: "Samping" },
                      { id: "close", en: "Close", idLbl: "Dekat" },
                    ] as const
                  ).map((ang) => (
                    <button
                      key={ang.id}
                      type="button"
                      className={`ms-stage-hud-btn ${activeCameraPreset === ang.id ? "is-active" : ""}`}
                      onClick={() => applyCameraPreset(ang.id)}
                      data-testid={`audition-angle-${ang.id}`}
                    >
                      {isId ? ang.idLbl : ang.en}
                    </button>
                  ))}
                </div>

                <div className="ms-stage-hud-pill" aria-label="Zoom and Stage Controls">
                  {showSeatToggleOnHud ? (
                    <button
                      type="button"
                      className={`ms-stage-hud-btn ${auditionSeated ? "is-active" : ""}`}
                      onClick={() => setAuditionSeated((s) => !s)}
                      title={isId ? "Uji Posisi Duduk" : "Toggle Seated Chair"}
                      data-testid="audition-seat-toggle-btn"
                    >
                      <Armchair size={12} />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="ms-stage-hud-btn"
                    onClick={() => adjustZoomByFactor(1.22)}
                    aria-label={isId ? "Perkecil (Zoom Out)" : "Zoom Out"}
                    data-testid="audition-zoom-out-btn"
                  >
                    <ZoomOut size={12} />
                  </button>
                  <button
                    type="button"
                    className="ms-stage-hud-btn"
                    onClick={() => applyCameraPreset("3/4")}
                    aria-label={isId ? "Pas layar" : "Fit to view"}
                    data-testid="audition-zoom-fit-btn"
                  >
                    {isId ? "Pas" : "Fit"}
                  </button>
                  <button
                    type="button"
                    className="ms-stage-hud-btn"
                    onClick={() => adjustZoomByFactor(0.8)}
                    aria-label={isId ? "Perbesar (Zoom In)" : "Zoom In"}
                    data-testid="audition-zoom-in-btn"
                  >
                    <ZoomIn size={12} />
                  </button>
                  <button
                    type="button"
                    className="ms-stage-hud-btn"
                    onClick={() => setIsFullscreen((v) => !v)}
                    aria-label={isId ? "Layar Penuh" : "Toggle Fullscreen"}
                    data-testid="audition-hud-fullscreen-btn"
                  >
                    {isFullscreen ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
                  </button>
                </div>
              </div>
            </div>

            {/* Single Clear Primary CTA Row */}
            {subview === "characters" && scene ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {activeSelectedCharacterEntry ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeLocalBankAsset(activeSelectedCharacterEntry.id)}
                    data-testid="remove-pinned-bank-asset-btn"
                  >
                    <Trash2 size={13} />
                    <span>{isId ? "Hapus" : "Remove"}</span>
                  </Button>
                ) : (
                  <span className="ms-help" style={{ fontSize: 11.5 }}>
                    {isId ? "Rig Karakter Bawaan" : "Built-in Film Actor"}
                  </span>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  disabled={Boolean(hydratingPropId && hydratingPropId === selectedCharacterKey)}
                  onClick={() => void handleUseCharacterAsFilmActor()}
                  data-testid="use-as-film-actor-btn"
                >
                  <Plus size={14} />
                  <span>{isId ? "Jadikan Aktor Film" : "Use as Film Actor"}</span>
                </Button>
              </div>
            ) : subview === "objects" && scene && activeSelectedObjectProp ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {activeSelectedObjectProp.sourceOrigin === "local_bank" ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeLocalBankAsset(activeSelectedObjectProp.id)}
                    data-testid="remove-pinned-bank-asset-btn"
                  >
                    <Trash2 size={13} />
                    <span>{isId ? "Hapus" : "Remove"}</span>
                  </Button>
                ) : (
                  <span className="ms-mono ms-help" style={{ fontSize: 11 }}>
                    {formatDimensionsCompact(activeSelectedObjectProp.dimensions) ??
                      activeSelectedObjectProp.license}
                  </span>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  disabled={hydratingPropId === activeSelectedObjectProp.id}
                  onClick={() => void handleStageOrSwapCatalogProp(activeSelectedObjectProp)}
                  data-testid="audition-add-prop-btn"
                >
                  <Plus size={14} />
                  <span>
                    {sand3dTargetPropId
                      ? isId
                        ? "Ganti di Panggung"
                        : "Replace Stage Object"
                      : isId
                        ? "Tambah ke Adegan"
                        : "Add to Scene"}
                  </span>
                </Button>
              </div>
            ) : null}
          </div>

          {/* CALM SURFACE + POWERFUL ON-DEMAND INSPECTOR */}
          <div className="ms-assets-zone-scroll">
            {subview === "characters" ? (
              <>
                <div className="ms-surface-motion-card">
                  <PropertyRow label={isId ? "Uji Gerak" : "Test Motion"}>
                    <Select
                      compact
                      ariaLabel={isId ? "Pilih gerak uji karakter" : "Test character motion"}
                      value={formatClipSelectValue(charTestMotion)}
                      onChange={handleSelectCharacterSurfaceMotion}
                      options={characterSurfaceMotionOptions}
                      testId="character-test-motion-select"
                    />
                  </PropertyRow>

                  <div className="ms-quick-chips">
                    {[
                      { val: "preset:idle", en: "Idle", idLbl: "Diam" },
                      { val: "preset:walk", en: "Walk", idLbl: "Jalan" },
                      { val: "preset:explain", en: "Explain", idLbl: "Jelaskan" },
                      ...(humanoidCustomClips[0]
                        ? [
                            {
                              val: `clip:${humanoidCustomClips[0].id}`,
                              en: `★ ${humanoidCustomClips[0].titleEn}`,
                              idLbl: `★ ${humanoidCustomClips[0].titleId}`,
                            },
                          ]
                        : []),
                    ].map((chip) => (
                      <button
                        key={chip.val}
                        type="button"
                        className={`ms-chip ${formatClipSelectValue(charTestMotion) === chip.val ? "is-active" : ""}`}
                        onClick={() => handleSelectCharacterSurfaceMotion(chip.val)}
                      >
                        <span>{isId ? chip.idLbl : chip.en}</span>
                      </button>
                    ))}
                  </div>

                  {/* Live 2.5D SegmentZero Comic Face Expressions, Lip-Sync, Jacket Accent & Accessories */}
                  <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <span className="ms-label" style={{ margin: 0 }}>
                        {isId ? "Ekspresi Wajah 2.5D" : "2.5D Face Expression"}
                      </span>
                      <button
                        type="button"
                        className={`ms-chip ${auditionTalkDemo ? "is-active" : ""}`}
                        onClick={() => setAuditionTalkDemo((v) => !v)}
                        data-testid="audition-talk-lipsync-toggle"
                      >
                        <span>{auditionTalkDemo ? (isId ? "● Bicara Aktif" : "● Talking") : (isId ? "Tes Lip-Sync" : "Talk Test")}</span>
                      </button>
                    </div>
                    <div className="ms-quick-chips" data-testid="audition-expression-chips">
                      {PREVIEW_FACE_EXPRESSIONS.map((expr) => (
                        <button
                          key={expr.id}
                          type="button"
                          className={`ms-chip ${auditionExpression === expr.id ? "is-active" : ""}`}
                          onClick={() => setAuditionExpression(expr.id)}
                          data-testid={`audition-expr-${expr.id}`}
                        >
                          <span>{expr.label}</span>
                        </button>
                      ))}
                    </div>

                    <PropertyRow label={isId ? "Warna Jaket" : "Jacket Accent"}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {PREVIEW_JACKET_SWATCHES.map((sw) => (
                          <button
                            key={sw.hex}
                            type="button"
                            title={sw.label}
                            aria-label={sw.label}
                            onClick={() => setAuditionAccentColor(sw.hex)}
                            style={{
                              width: 22,
                              height: 22,
                              borderRadius: 999,
                              background: sw.hex,
                              cursor: "pointer",
                              border:
                                auditionAccentColor === sw.hex
                                  ? "2.5px solid var(--mds-ink)"
                                  : "1.5px solid var(--mds-line)",
                            }}
                          />
                        ))}
                      </div>
                    </PropertyRow>

                    <PropertyRow label={isId ? "Aksesori 3D" : "3D Accessory"}>
                      <Select
                        compact
                        ariaLabel="Preview Accessory"
                        value={auditionAccessory}
                        onChange={(v) => setAuditionAccessory(v as CastAccessory)}
                        options={[
                          { value: "none", label: isId ? "Tanpa" : "None" },
                          { value: "cap", label: isId ? "Topi Masinis" : "Conductor Cap" },
                          { value: "hardhat", label: "Hardhat" },
                          { value: "glasses", label: isId ? "Kacamata" : "Glasses" },
                          { value: "tie", label: isId ? "Dasi" : "Tie" },
                          { value: "headband", label: "Headband" },
                        ]}
                      />
                    </PropertyRow>
                  </div>
                </div>

                {renderOnDemandTechnicalDrawers()}
              </>
            ) : subview === "objects" ? (
              <>
                <div className="ms-surface-motion-card">
                  <PropertyRow label={isId ? "Uji Gerak" : "Test Motion"}>
                    <Select
                      compact
                      ariaLabel={isId ? "Pilih gerak uji objek" : "Test object motion"}
                      value={currentObjectSurfaceMotionValue}
                      onChange={handleSelectObjectSurfaceMotion}
                      options={objectSurfaceMotionOptions}
                      testId="object-test-motion-select"
                    />
                  </PropertyRow>

                  <div className="ms-quick-chips">
                    <button
                      type="button"
                      className={`ms-chip ${auditionActionMotion === "drop_bounce" ? "is-active" : ""}`}
                      onClick={() => handleSelectObjectSurfaceMotion("action:drop_bounce")}
                      data-testid="audition-object-motion-drop_bounce"
                    >
                      <span>{isId ? "Jatuh Memantul" : "Drop Bounce"}</span>
                    </button>
                    <button
                      type="button"
                      className={`ms-chip ${auditionIdleMotion === "spin_turntable" ? "is-active" : ""}`}
                      onClick={() =>
                        handleSelectObjectSurfaceMotion(
                          auditionIdleMotion === "spin_turntable" ? "rest" : "idle:spin_turntable",
                        )
                      }
                    >
                      <span>{isId ? "Putar 360°" : "Turntable"}</span>
                    </button>
                    {compatibleObjectClips[0] ? (
                      <button
                        type="button"
                        className={`ms-chip ${auditionLibraryClipId === compatibleObjectClips[0].id ? "is-active" : ""}`}
                        onClick={() =>
                          handleSelectObjectSurfaceMotion(`clip:${compatibleObjectClips[0]!.id}`)
                        }
                        data-testid={`audition-library-clip-${compatibleObjectClips[0].id}`}
                      >
                        <span>
                          ★ {isId ? compatibleObjectClips[0].titleId : compatibleObjectClips[0].titleEn}
                        </span>
                      </button>
                    ) : null}
                  </div>
                </div>

                {renderOnDemandTechnicalDrawers()}
              </>
            ) : (
              /* PILLAR 3: MOTIONS INSPECTOR — ONE clean Preview On selector, ZERO tab spaghetti! */
              <>
                <div className="ms-surface-motion-card">
                  <PropertyRow label={isId ? "Pratinjau Pada" : "Preview On"}>
                    {activeMotionCard.scope === "character" ? (
                      <Select
                        compact
                        ariaLabel={isId ? "Pilih karakter pratinjau" : "Preview motion on character"}
                        value={motionPreviewCharKey}
                        onChange={setMotionPreviewCharKey}
                        testId="motion-preview-subject-select"
                        options={[
                          { value: BUILTIN_ALAMEHAN_KEY, label: isId ? "Alamehan (Utama)" : "Alamehan (Hero)" },
                          { value: BUILTIN_ALAMEHAN_NPC_KEY, label: isId ? "NPC Alamehan (Modular)" : "Alamehan NPC (Modular)" },
                          ...savedHumanoidCharacters
                            .filter(
                              (ch) =>
                                ch.id !== "bank-alamehan-character" &&
                                ch.id !== "bank-alamehan-npc" &&
                                ch.id !== BUILTIN_ALAMEHAN_KEY &&
                                ch.id !== BUILTIN_ALAMEHAN_NPC_KEY,
                            )
                            .map((ch) => ({
                              value: ch.id,
                              label: `★ ${humanizeAssetTitle(isId ? ch.titleId : ch.titleEn)}`,
                            })),
                        ]}
                      />
                    ) : (
                      <Select
                        compact
                        ariaLabel={isId ? "Pilih objek pratinjau" : "Preview motion on object"}
                        value={motionPreviewPropId}
                        onChange={setMotionPreviewPropId}
                        testId="motion-preview-subject-select"
                        options={objectPreviewOptions}
                      />
                    )}
                  </PropertyRow>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 6,
                      flexWrap: "wrap",
                    }}
                  >
                    <span className="ms-mono ms-help" style={{ fontSize: 11 }}>
                      {activeMotionCard.codeLabel}
                    </span>
                    <span className="ms-badge" style={{ fontSize: 10 }}>
                      {activeMotionCard.scope === "character"
                        ? isId
                          ? "Gerak Karakter"
                          : "Character Motion"
                        : isId
                          ? "Gerak Objek"
                          : "Object Motion"}
                    </span>
                  </div>
                </div>

                {activeMotionCard.scope === "character" && scene && scene.beats.length > 0 ? (
                  <Collapsible
                    title={isId ? "Terapkan ke Dialog Film" : "Apply to Film Beat"}
                    defaultOpen={false}
                    testId="motion-apply-beat-collapsible"
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <Select
                        compact
                        ariaLabel="Target Beat"
                        value={targetBeatId || scene.beats[0]!.id}
                        onChange={setTargetBeatId}
                        options={scene.beats.map((b) => ({
                          value: b.id,
                          label: `${b.id} · ${b.rawScript.slice(0, 28)}...`,
                        }))}
                        testId="audition-target-beat-select"
                      />
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => void handleApplyMotionToActiveBeat()}
                        data-testid="apply-motion-to-beat-btn"
                      >
                        <Check size={14} />
                        <span>{isId ? "Pakai di Dialog Ini" : "Apply to Selected Beat"}</span>
                      </Button>
                    </div>
                  </Collapsible>
                ) : null}

                {customMotionLibraries.length > 0 ? (
                  <Collapsible
                    title={
                      isId
                        ? `Kelola Paket Gerak Kustom (${customMotionLibraries.length})`
                        : `Manage Custom Motion Packs (${customMotionLibraries.length})`
                    }
                    defaultOpen={false}
                    testId="manage-custom-motion-packs-collapsible"
                  >
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {customMotionLibraries.map((lib) => (
                        <div
                          key={lib.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 8,
                            fontSize: 12,
                          }}
                        >
                          <span
                            style={{
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {isId ? lib.titleId : lib.titleEn} ({lib.clips.length})
                          </span>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => void removeCustomMotionLibrary(lib.id)}
                            data-testid={`remove-motion-lib-${lib.id}`}
                          >
                            <Trash2 size={11} />
                            <span>{isId ? "Hapus" : "Remove"}</span>
                          </Button>
                        </div>
                      ))}
                    </div>
                  </Collapsible>
                ) : null}
              </>
            )}
          </div>
        </aside>
      </div>

      {/* 1-CLICK EXTERNAL AI ASSET / MOTION IMPORTER MODAL */}
      <Dialog
        open={importModalOpen}
        title={isId ? "Impor Aset atau Gerak 3D dari AI" : "Import External AI Asset or Motion"}
        closeLabel={isId ? "Tutup" : "Close"}
        onClose={() => setImportModalOpen(false)}
        testId="import-ai-asset-dialog"
      >
        <div
          className={`ms-import-dropzone ${importDragging ? "is-dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setImportDragging(true);
          }}
          onDragLeave={() => setImportDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setImportDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file) void handleIngestDroppedOrPickedFile(file);
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
            <strong style={{ fontSize: 13 }}>
              {isId
                ? "Tarik file ke sini atau pilih dari perangkat"
                : "Drop a file here or browse from device"}
            </strong>
            <span className="ms-help">
              {isId
                ? "Mendukung jawaban AI utuh (```json), Authoring JSON, Patch Bedah, Preset Gerak (mehan.motion-library/v1), .glb, atau #usda."
                : "Supports raw AI replies (```json), Authoring JSON, Surgical Patches, Motion Libraries (mehan.motion-library/v1), .glb, or #usda."}
            </span>
          </div>

          <Button variant="secondary" size="sm" onClick={handleBrowseDeviceFile}>
            <Upload size={13} />
            <span>{isId ? "Pilih File" : "Choose File"}</span>
          </Button>
        </div>

        <Textarea
          label={
            isId
              ? "Atau tempel langsung hasil JSON dari AI luar"
              : "Or paste JSON output directly from external AI"
          }
          rows={8}
          value={importJsonDraft}
          onChange={(e) => {
            setImportPendingGlb(null);
            setImportErrorText(null);
            setImportJsonDraft(e.target.value);
          }}
          placeholder='{"id": "my-custom-prop", "titleEn": "...", "rootNodes": [...] }'
          testId="import-ai-json-textarea"
        />

        {parsedDraftPreview ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
              }}
            >
              <span
                className={`ms-badge ${parsedDraftPreview.ok ? "is-success" : "is-danger"}`}
                style={{ fontSize: 11.5 }}
                data-testid="import-draft-preview-badge"
              >
                {parsedDraftPreview.summary}
              </span>
              {importPendingGlb ? (
                <Button variant="ghost" size="sm" onClick={() => setImportPendingGlb(null)}>
                  <span>{isId ? "Ganti" : "Clear"}</span>
                </Button>
              ) : null}
            </div>
            {parsedDraftPreview.validation?.warnings
              ? parsedDraftPreview.validation.warnings.slice(0, 2).map((w, idx) => (
                  <span key={idx} className="ms-help" style={{ fontSize: 11 }}>
                    ⚠ {w}
                  </span>
                ))
              : null}
          </div>
        ) : null}

        {importErrorText ? (
          <span className="ms-badge is-danger" style={{ fontSize: 11.5 }}>
            {importErrorText}
          </span>
        ) : null}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <Button variant="ghost" size="sm" onClick={() => setImportModalOpen(false)}>
            <span>{isId ? "Batal" : "Cancel"}</span>
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={importingBusy || (parsedDraftPreview !== null && !parsedDraftPreview.ok)}
            onClick={() => void handleConfirmImportAiAsset()}
            data-testid="confirm-import-ai-asset-btn"
          >
            <Check size={14} />
            <span>
              {importingBusy
                ? isId
                  ? "Mengompilasi..."
                  : "Compiling..."
                : isId
                  ? "Impor ke Pustaka"
                  : "Import to Library"}
            </span>
          </Button>
        </div>
      </Dialog>

      {/* IN-STUDIO AI PROMPT KIT v5.0 DIALOG */}
      <PromptKitDialog
        open={promptKitOpen}
        isId={isId}
        selectedAssetTitle={
          activeInspectedGlbEntry
            ? humanizeAssetTitle(
                isId ? activeInspectedGlbEntry.titleId : activeInspectedGlbEntry.titleEn,
              )
            : null
        }
        authoringJsonText={
          activeAuthoringBundle?.authoringSpec &&
          activeAuthoringBundle.assetId === activeInspectedGlbEntry?.id
            ? JSON.stringify(activeAuthoringBundle.authoringSpec, null, 2)
            : null
        }
        migrationTableJsonText={
          activeAuthoringBundle?.migrationTable &&
          activeAuthoringBundle.assetId === activeInspectedGlbEntry?.id
            ? JSON.stringify(activeAuthoringBundle.migrationTable, null, 2)
            : null
        }
        jointTableText={effectiveJointTableText}
        onCapture4ViewPng={handleCapture4ViewPng}
        onCopySuccess={(badge) =>
          showToast(
            isId
              ? `${badge} siap ditempel ke Web AI (Gemini / ChatGPT / Claude).`
              : `${badge} copied — ready to paste into external Web AI.`,
          )
        }
        onClose={() => setPromptKitOpen(false)}
      />
    </div>
  );
}
