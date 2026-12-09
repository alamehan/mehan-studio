import {
  type CatalogPropEntry,
  CHARACTER_MOTION_CATEGORIES,
  CHARACTER_MOTION_PRESETS,
  type CharacterMotionCategory,
  findMotionClipById,
  getAllAvailableCatalogProps,
  getCompatibleMotionClipsForAsset,
  isHumanoidAssetMetadata,
  OBJECT_ACTION_MOTIONS,
  OBJECT_IDLE_MOTIONS,
  registerCustomCatalogProps,
  resolveCharacterMotionClipId,
  UPSTREAM_COSTUMES,
} from "@mehan-studio/assets-core";
import {
  applyRetargetedCharacterPresetToGlb,
  type ArticulatedGlbInstance,
  type ArticulatedJointSpec,
  type BuiltCatalogProp,
  buildCatalogPropObject,
  DisposablePool,
  evaluateMotionClipsAt,
  evaluateObjectMotionsAt,
  getOrParseCatalogGlbTemplate,
  MehanRig,
} from "@mehan-studio/engine";
import {
  type DeclarativeFoundrySpec,
  type FoundryValidationReport,
  SAND3D_VAULT_DOMAINS,
  type Sand3dVaultDomainId,
} from "@mehan-studio/pipeline/browser";
import {
  type CastAccessory,
  type CastRigStyle,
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
  Segmented,
  Select,
  Slider,
  Switch,
  Textarea,
  TextField,
} from "@mehan-studio/ui";
import {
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
  Microscope,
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
  Wrench,
  Zap,
} from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { studioGetJson } from "../security/studioRpcClient.js";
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

type AssetsSubview = "props" | "characters";
type PropSourceScope = "all" | "builtin_and_saved" | Sand3dVaultDomainId;

const PAGE_SIZE = 60;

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
  if (!cleaned) return raw;
  return cleaned;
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
  if (low.includes("tree") || low.includes("flora") || low.includes("nature")) return <Trees size={size} />;
  if (low.includes("rock") || low.includes("terrain") || low.includes("shore")) return <Mountain size={size} />;
  if (low.includes("arch") || low.includes("street") || low.includes("dock")) return <Building2 size={size} />;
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

  const [subview, setSubview] = useState<AssetsSubview>("props");

  // --- Unified 3D Props Library (`75` Built-in + Saved Bank + `116,151` Sovereign Vault) ---
  const [propSearch, setPropSearch] = useState("");
  const [propScope, setPropScope] = useState<PropSourceScope>("all");
  const [articulatedOnly, setArticulatedOnly] = useState(false);
  const [selectedPropAssetId, setSelectedPropAssetId] = useState("living-sofa");
  const [hydratingPropId, setHydratingPropId] = useState<string | null>(null);

  const [vaultItems, setVaultItems] = useState<CatalogPropEntry[]>([]);
  const [vaultTotalMatches, setVaultTotalMatches] = useState(0);
  const [vaultLoading, setVaultLoading] = useState(false);

  // --- 1-Click External AI Asset Import Modal & Prompt Kit Dialog ---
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

  // --- Character Motions ---
  const [motionSearch, setMotionSearch] = useState("");
  const [motionCat, setMotionCat] = useState<"all" | CharacterMotionCategory>("all");
  const [selectedClipId, setSelectedClipId] = useState("explain");
  const [prevClipState, setPrevClipState] = useState<{ id: string; switchedAtSec: number } | null>(
    null,
  );
  const [auditionRigStyle, setAuditionRigStyle] = useState<CastRigStyle>("stickman");
  const [auditionCustomCharAssetId, setAuditionCustomCharAssetId] = useState<string>("");
  const [auditionSeated, setAuditionSeated] = useState(false);
  const [auditionAccessory, setAuditionAccessory] = useState<CastAccessory>("glasses");
  const [auditionCostumeId, setAuditionCostumeId] = useState("casual-hoodie");
  const [targetBeatId, setTargetBeatId] = useState<string>("");

  // --- Shared 60fps 3D Preview Stage ---
  const [auditionIdleMotion, setAuditionIdleMotion] = useState<ObjectIdleMotion>("none");
  const [auditionActionMotion, setAuditionActionMotion] = useState<ObjectActionMotion | null>(null);
  const [actionTriggerClockSec, setActionTriggerClockSec] = useState(0);
  const [auditionLibraryClipId, setAuditionLibraryClipId] = useState<string | null>(null);
  const [libraryClipStartClockSec, setLibraryClipStartClockSec] = useState(0);
  const [auditionHumanoidPresetOnProp, setAuditionHumanoidPresetOnProp] = useState<string>("");
  const [jointOverrides, setJointOverrides] = useState<Record<string, number>>({});
  const [autoSweepJoints, setAutoSweepJoints] = useState(false);
  const [rigCalibrationActive, setRigCalibrationActive] = useState(false);
  const [rigCalibrationStartClockSec, setRigCalibrationStartClockSec] = useState(0);
  const [rigCalibrationCaption, setRigCalibrationCaption] = useState<string | null>(null);
  const [auditionPlaying, setAuditionPlaying] = useState(true);
  const [auditionStyleId, setAuditionStyleId] = useState<string>(scene?.styleId ?? "cinema-3d");
  const [orbitYawRad, setOrbitYawRad] = useState(0.38);
  const [orbitPitchRad, setOrbitPitchRad] = useState(0.22);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const clockSecRef = useRef(0);
  const clipStartClockRef = useRef(0);
  const dragRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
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
    if (!importModalOpen) return undefined;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        setImportModalOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [importModalOpen]);

  const didAutoSelectSavedRef = useRef(false);
  useEffect(() => {
    if (!didAutoSelectSavedRef.current && localAssetBank.length > 0) {
      didAutoSelectSavedRef.current = true;
      setSelectedPropAssetId(localAssetBank[0]!.catalogEntry.id);
    }
  }, [localAssetBank]);

  const builtInAndSavedProps = useMemo(() => {
    void localAssetBank;
    void sand3dHydrationTick;
    const all = getAllAvailableCatalogProps().filter((p) => p.sourceOrigin !== "sand3d_shard");
    const saved = all.filter((p) => p.sourceOrigin === "local_bank");
    const builtIn = all.filter((p) => p.sourceOrigin !== "local_bank");
    return [...saved, ...builtIn];
  }, [localAssetBank, sand3dHydrationTick]);

  const filteredBuiltInProps = useMemo(() => {
    if (propScope !== "all" && propScope !== "builtin_and_saved") return [];
    const q = propSearch.trim().toLowerCase();
    return builtInAndSavedProps.filter((p) => {
      if (articulatedOnly && (p.nJoints ?? p.joints?.length ?? 0) <= 0) return false;
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.titleId.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
  }, [builtInAndSavedProps, propScope, propSearch, articulatedOnly]);

  // Paginated sovereign Vault query (`offset = 0` on filter change; progressive `+60` on Load More)
  useEffect(() => {
    const totalVault = sand3dPackStats?.totalAssets ?? 0;
    if (subview !== "props" || totalVault === 0 || propScope === "builtin_and_saved") {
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

  const displayedProps = useMemo(() => {
    if (propScope === "builtin_and_saved") return filteredBuiltInProps;
    if (propScope !== "all") return vaultItems;
    const seen = new Set(filteredBuiltInProps.map((p) => p.id));
    return [...filteredBuiltInProps, ...vaultItems.filter((p) => !seen.has(p.id))];
  }, [propScope, filteredBuiltInProps, vaultItems]);

  const overlapVaultCount = useMemo(() => {
    if (propScope !== "all") return 0;
    const seen = new Set(filteredBuiltInProps.map((p) => p.id));
    return vaultItems.reduce((acc, p) => (seen.has(p.id) ? acc + 1 : acc), 0);
  }, [propScope, filteredBuiltInProps, vaultItems]);

  const totalMatchingPropsCount =
    propScope === "builtin_and_saved"
      ? filteredBuiltInProps.length
      : propScope === "all"
        ? Math.max(
            displayedProps.length,
            filteredBuiltInProps.length + vaultTotalMatches - overlapVaultCount,
          )
        : vaultTotalMatches;

  const remainingToLoad = Math.max(0, totalMatchingPropsCount - displayedProps.length);

  const filteredCharacterMotions = useMemo(() => {
    const q = motionSearch.trim().toLowerCase();
    const fuzzyResolved = q.length >= 2 ? resolveCharacterMotionClipId(q) : null;
    return CHARACTER_MOTION_PRESETS.filter((preset) => {
      if (motionCat !== "all" && preset.category !== motionCat) return false;
      if (!q) return true;
      return (
        preset.id.includes(q) ||
        preset.titleEn.toLowerCase().includes(q) ||
        preset.titleId.toLowerCase().includes(q) ||
        preset.aliases.some((a) => a.includes(q)) ||
        preset.id === fuzzyResolved
      );
    });
  }, [motionSearch, motionCat]);

  const activeSelectedCatalogProp: CatalogPropEntry | undefined = useMemo(
    () =>
      displayedProps.find((p) => p.id === selectedPropAssetId) ??
      builtInAndSavedProps.find((p) => p.id === selectedPropAssetId) ??
      displayedProps[0] ??
      builtInAndSavedProps[0],
    [displayedProps, builtInAndSavedProps, selectedPropAssetId],
  );

  // Hydrate / warm-bake selected prop offline when clicked
  useEffect(() => {
    if (!activeSelectedCatalogProp) return;
    if (
      activeSelectedCatalogProp.sourceOrigin === "local_bank" ||
      activeSelectedCatalogProp.sourceOrigin === "sand3d_shard"
    ) {
      let cancelled = false;
      setHydratingPropId(activeSelectedCatalogProp.id);
      void hydrateSingleLocalBankAsset(activeSelectedCatalogProp.id)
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
  }, [activeSelectedCatalogProp, bumpSand3dHydrationTick]);

  // Also hydrate custom humanoid character when selected in Motions tab
  useEffect(() => {
    if (subview !== "characters" || !auditionCustomCharAssetId) return;
    let cancelled = false;
    void hydrateSingleLocalBankAsset(auditionCustomCharAssetId).then((loaded) => {
      if (!cancelled && loaded) bumpSand3dHydrationTick();
    });
    return () => {
      cancelled = true;
    };
  }, [subview, auditionCustomCharAssetId, bumpSand3dHydrationTick]);

  // Load stored Authoring JSON + validation + migration/joint tables for saved Local Bank assets
  useEffect(() => {
    if (!activeSelectedCatalogProp || activeSelectedCatalogProp.sourceOrigin !== "local_bank") {
      setActiveAuthoringBundle(null);
      return undefined;
    }
    let cancelled = false;
    const targetId = activeSelectedCatalogProp.id;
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
  }, [activeSelectedCatalogProp, sand3dHydrationTick, fetchAssetAuthoringBundle]);

  const activePropTemplateJoints = useMemo<ArticulatedJointSpec[]>(() => {
    void sand3dHydrationTick;
    const tpl = getOrParseCatalogGlbTemplate(selectedPropAssetId);
    return tpl ? [...tpl.joints.values()] : [];
  }, [selectedPropAssetId, sand3dHydrationTick]);

  const activePropTemplateParts = useMemo<readonly string[]>(() => {
    void sand3dHydrationTick;
    const tpl = getOrParseCatalogGlbTemplate(selectedPropAssetId);
    return tpl ? tpl.parts : [];
  }, [selectedPropAssetId, sand3dHydrationTick]);

  const isSelectedPropHumanoid = useMemo(() => {
    if (!activeSelectedCatalogProp) return false;
    return isHumanoidAssetMetadata({
      rig: activeSelectedCatalogProp.rig,
      jointIds:
        activePropTemplateJoints.length > 0
          ? activePropTemplateJoints.map((j) => j.id)
          : activeSelectedCatalogProp.joints,
      tags: activeSelectedCatalogProp.tags,
    });
  }, [activeSelectedCatalogProp, activePropTemplateJoints]);

  const savedHumanoidCharacters = useMemo(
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

  const compatibleMotionClips = useMemo(() => {
    void customMotionLibraries;
    void sand3dHydrationTick;
    if (!activeSelectedCatalogProp) return [];
    const jointIds =
      activePropTemplateJoints.length > 0
        ? activePropTemplateJoints.map((j) => j.id)
        : (activeSelectedCatalogProp.joints ?? []);
    const list = getCompatibleMotionClipsForAsset(activeSelectedCatalogProp, jointIds);
    const rank = (scope: string) =>
      scope === "asset" ? 0 : scope === "humanoid" ? 1 : scope === "role" ? 2 : 3;
    return [...list].sort((a, b) => rank(a.scope) - rank(b.scope));
  }, [
    activeSelectedCatalogProp,
    activePropTemplateJoints,
    customMotionLibraries,
    sand3dHydrationTick,
  ]);

  const rigCalibrationSteps = useMemo(
    () => (isSelectedPropHumanoid ? buildRigCalibrationSteps(activePropTemplateJoints) : []),
    [isSelectedPropHumanoid, activePropTemplateJoints],
  );

  const effectiveJointTableText = useMemo(() => {
    if (
      activeAuthoringBundle?.jointTableText &&
      activeAuthoringBundle.assetId === activeSelectedCatalogProp?.id
    ) {
      return activeAuthoringBundle.jointTableText;
    }
    if (!activeSelectedCatalogProp) return null;
    return formatFallbackJointTableFromTemplate({
      assetId: activeSelectedCatalogProp.id,
      rig: activeSelectedCatalogProp.rig,
      restHeightM: activeSelectedCatalogProp.dimensions?.[1] ?? 0.6,
      joints: activePropTemplateJoints,
      parts: activePropTemplateParts,
    });
  }, [
    activeAuthoringBundle,
    activeSelectedCatalogProp,
    activePropTemplateJoints,
    activePropTemplateParts,
  ]);

  const activePresetMeta =
    CHARACTER_MOTION_PRESETS.find((p) => p.id === selectedClipId) ?? CHARACTER_MOTION_PRESETS[0]!;

  const lastCalibrationCaptionRef = useRef<string | null>(null);

  const liveParamsRef = useRef({
    subview,
    isId,
    theme,
    auditionPlaying,
    auditionStyleId,
    selectedClipId,
    prevClipState,
    auditionRigStyle,
    auditionCustomCharAssetId,
    auditionCustomCharRig: savedHumanoidCharacters.find((c) => c.id === auditionCustomCharAssetId)
      ?.rig,
    auditionSeated,
    auditionAccessory,
    auditionCostumeId,
    activeAuditionPropId: selectedPropAssetId,
    activeSelectedPropRig: activeSelectedCatalogProp?.rig,
    auditionIdleMotion,
    auditionActionMotion,
    actionTriggerClockSec,
    auditionLibraryClipId,
    libraryClipStartClockSec,
    auditionHumanoidPresetOnProp,
    jointOverrides,
    autoSweepJoints,
    rigCalibrationActive,
    rigCalibrationStartClockSec,
    rigCalibrationSteps,
    activeJointSpecs: activePropTemplateJoints,
    orbitYawRad,
    orbitPitchRad,
    sand3dHydrationTick,
  });
  liveParamsRef.current = {
    subview,
    isId,
    theme,
    auditionPlaying,
    auditionStyleId,
    selectedClipId,
    prevClipState,
    auditionRigStyle,
    auditionCustomCharAssetId,
    auditionCustomCharRig: savedHumanoidCharacters.find((c) => c.id === auditionCustomCharAssetId)
      ?.rig,
    auditionSeated,
    auditionAccessory,
    auditionCostumeId,
    activeAuditionPropId: selectedPropAssetId,
    activeSelectedPropRig: activeSelectedCatalogProp?.rig,
    auditionIdleMotion,
    auditionActionMotion,
    actionTriggerClockSec,
    auditionLibraryClipId,
    libraryClipStartClockSec,
    auditionHumanoidPresetOnProp,
    jointOverrides,
    autoSweepJoints,
    rigCalibrationActive,
    rigCalibrationStartClockSec,
    rigCalibrationSteps,
    activeJointSpecs: activePropTemplateJoints,
    orbitYawRad,
    orbitPitchRad,
    sand3dHydrationTick,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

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
    renderer.setSize(520, 390, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene3d = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 520 / 390, 0.1, 45);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 0.92);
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
    let activeRig: MehanRig | null = null;
    let activeProp: BuiltCatalogProp | null = null;
    let propDims: [number, number, number] = [0.8, 0.8, 0.8];
    let propFrontYawRad = 0;

    const rebuildMountedSubject = () => {
      const p = liveParamsRef.current;
      const desiredKey =
        p.subview === "characters"
          ? p.auditionCustomCharAssetId
            ? `char-custom:${p.auditionStyleId}:${p.auditionCustomCharAssetId}:${p.auditionSeated ? "seat" : "stand"}:${p.sand3dHydrationTick}`
            : `char:${p.auditionStyleId}:${p.auditionRigStyle}:${p.auditionAccessory}:${p.auditionCostumeId}:${p.auditionSeated ? "seat" : "stand"}`
          : `prop:${p.auditionStyleId}:${p.activeAuditionPropId}:${p.sand3dHydrationTick}`;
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

      if (p.subview === "characters") {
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
        if (p.auditionCustomCharAssetId) {
          const tpl = getOrParseCatalogGlbTemplate(p.auditionCustomCharAssetId);
          propDims = tpl
            ? [
                Math.max(0.12, tpl.boundsMax[0] - tpl.boundsMin[0]),
                Math.max(0.12, tpl.boundsMax[1] - tpl.boundsMin[1]),
                Math.max(0.12, tpl.boundsMax[2] - tpl.boundsMin[2]),
              ]
            : [0.6, 1.2, 0.4];
          propFrontYawRad = tpl ? -((tpl.frontYawOffsetDeg ?? 0) * Math.PI) / 180 : 0;
          activeProp = buildCatalogPropObject({
            propId: "audition-custom-char",
            assetId: p.auditionCustomCharAssetId,
            seed: 42,
            stylePack,
            pool: activePool,
          });
          if (p.auditionSeated) {
            activeProp.root.position.set(0, 0.45, 0.02);
          }
          mountGroup.add(activeProp.root);
        } else {
          activeRig = new MehanRig({
            actorId: "audition-actor",
            rigStyle: p.auditionRigStyle,
            accessory: p.auditionAccessory,
            costumeId: p.auditionCostumeId,
            bodyBuild: "regular",
            seed: 42,
            stylePack,
            pool: activePool,
          });
          if (p.auditionSeated) {
            activeRig.root.position.set(0, 0.45, 0.02);
          }
          mountGroup.add(activeRig.root);
        }
      } else {
        const tpl = getOrParseCatalogGlbTemplate(p.activeAuditionPropId);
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
          assetId: p.activeAuditionPropId,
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

      let targetY = 0.82;
      let camDist = 3.15;

      if (p.subview === "characters" && activeRig) {
        const clipLocalSec = Math.max(0, t - clipStartClockRef.current);
        const fadeDur = 0.22;
        const prev = p.prevClipState;
        const sinceSwitch = prev ? Math.max(0, t - prev.switchedAtSec) : 99;
        const useBlend = Boolean(prev && prev.id !== p.selectedClipId && sinceSwitch < fadeDur);
        const rawU = useBlend ? sinceSwitch / fadeDur : 1;
        const blendW = rawU * rawU * (3 - 2 * rawU);

        activeRig.evaluateAt({
          timeSec: t,
          activeClip: p.selectedClipId,
          clipLocalSec,
          ...(useBlend && prev
            ? {
                prevClip: prev.id,
                prevClipLocalSec: sinceSwitch + 0.6,
                blendWeight01: blendW,
              }
            : {}),
          isSpeakingThisActor:
            p.selectedClipId.startsWith("explain") ||
            p.selectedClipId === "present_board" ||
            p.selectedClipId === "welcome_open",
          speechRms01: 0.45 + 0.35 * Math.abs(Math.sin(t * 12.0)),
          activeWordText: "Story",
          isSeated: p.auditionSeated,
        });
        targetY = p.auditionSeated ? 0.72 : 0.88;
        camDist = p.auditionSeated ? 2.75 : 3.15;
      } else if (p.subview === "characters" && activeProp && p.auditionCustomCharAssetId) {
        const clipLocalSec = Math.max(0, t - clipStartClockRef.current);
        const fadeDur = 0.22;
        const prev = p.prevClipState;
        const sinceSwitch = prev ? Math.max(0, t - prev.switchedAtSec) : 99;
        const useBlend = Boolean(prev && prev.id !== p.selectedClipId && sinceSwitch < fadeDur);
        const rawU = useBlend ? sinceSwitch / fadeDur : 1;
        const blendW = rawU * rawU * (3 - 2 * rawU);
        const tpl = getOrParseCatalogGlbTemplate(p.auditionCustomCharAssetId);

        if (activeProp.resetJoints && activeProp.setJointValue) {
          activeProp.resetJoints();
          applyRetargetedCharacterPresetToGlb({
            instance: activeProp as ArticulatedGlbInstance,
            joints: tpl?.joints ?? new Map(),
            rig: p.auditionCustomCharRig,
            restHeightM: propDims[1],
            activeClip: p.selectedClipId,
            clipLocalSec,
            timeSec: t,
            ...(useBlend && prev
              ? {
                  prevClip: prev.id,
                  prevClipLocalSec: sinceSwitch + 0.6,
                  blendWeight01: blendW,
                }
              : {}),
            isSeated: p.auditionSeated,
            isSpeaking:
              p.selectedClipId.startsWith("explain") ||
              p.selectedClipId === "present_board" ||
              p.selectedClipId === "welcome_open",
            speechRms01: 0.45 + 0.35 * Math.abs(Math.sin(t * 12.0)),
            activeWordText: "Story",
          });
        }
        activeProp.root.position.set(0, p.auditionSeated ? 0.32 : 0, p.auditionSeated ? 0.04 : 0);
        activeProp.root.rotation.set(0, propFrontYawRad, 0);
        const maxSpan = Math.max(propDims[0], propDims[1], propDims[2]);
        targetY = Math.max(0.28, propDims[1] * 0.52);
        camDist = Math.min(5.5, Math.max(1.85, maxSpan * 2.25));
      } else if (activeProp) {
        const tpl = getOrParseCatalogGlbTemplate(p.activeAuditionPropId);
        const activeLibClip = p.auditionLibraryClipId
          ? findMotionClipById(p.auditionLibraryClipId)
          : undefined;
        const libClipEval = activeLibClip
          ? evaluateMotionClipsAt({
              timeSec: t,
              restHeightM: propDims[1],
              joints: tpl?.joints ?? new Map(),
              rig: p.activeSelectedPropRig,
              ...(activeLibClip.loop
                ? { idleClip: activeLibClip, sceneStartSec: p.libraryClipStartClockSec }
                : {
                    scheduledClips: [
                      { clip: activeLibClip, startSec: p.libraryClipStartClockSec },
                    ],
                  }),
            })
          : null;

        const motionDelta = evaluateObjectMotionsAt({
          timeSec: t,
          propOrderIdx: 0,
          seed: 42,
          idleMotion: p.auditionIdleMotion,
          actionMotions: p.auditionActionMotion
            ? [
                {
                  motion: p.auditionActionMotion,
                  startSec: p.actionTriggerClockSec,
                  durationSec: 0.72,
                },
              ]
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
        if (activeProp.resetJoints) {
          activeProp.resetJoints();
          if (activeProp.setJointValue) {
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
            } else {
              if (lastCalibrationCaptionRef.current !== null) {
                lastCalibrationCaptionRef.current = null;
                setRigCalibrationCaption(null);
              }
              if (p.auditionHumanoidPresetOnProp) {
                applyRetargetedCharacterPresetToGlb({
                  instance: activeProp as ArticulatedGlbInstance,
                  joints: tpl?.joints ?? new Map(),
                  rig: p.activeSelectedPropRig,
                  restHeightM: propDims[1],
                  activeClip: p.auditionHumanoidPresetOnProp,
                  clipLocalSec: t,
                  timeSec: t,
                  isSpeaking: p.auditionHumanoidPresetOnProp.startsWith("explain"),
                  speechRms01: 0.45 + 0.35 * Math.abs(Math.sin(t * 12.0)),
                  activeWordText: "Story",
                });
              }
              if (libClipEval) {
                for (const [jId, jVal] of libClipEval.jointValues) {
                  activeProp.setJointValue(jId, jVal);
                }
              }
              if (p.autoSweepJoints && p.activeJointSpecs.length > 0) {
                for (let idx = 0; idx < p.activeJointSpecs.length; idx += 1) {
                  const j = p.activeJointSpecs[idx]!;
                  const mid = (j.min + j.max) * 0.5;
                  const half = (j.max - j.min) * 0.42;
                  const wave = Math.sin(t * 2.15 + idx * 0.82);
                  activeProp.setJointValue(j.id, mid + wave * half);
                }
              } else {
                for (const [jId, jVal] of Object.entries(p.jointOverrides)) {
                  activeProp.setJointValue(jId, jVal);
                }
              }
            }
          }
        }
        activeProp.updateAt?.(t);

        const maxSpan = Math.max(propDims[0], propDims[1], propDims[2]);
        targetY = Math.max(0.14, propDims[1] * 0.46);
        camDist = Math.min(7.5, Math.max(1.15, maxSpan * 2.15));
      }

      const cosP = Math.cos(p.orbitPitchRad);
      camera.position.set(
        Math.sin(p.orbitYawRad) * cosP * camDist,
        targetY + Math.sin(p.orbitPitchRad) * camDist,
        Math.cos(p.orbitYawRad) * cosP * camDist,
      );
      camera.lookAt(0, targetY, 0);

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

  const handleSelectCharacterClip = (clipId: string) => {
    setPrevClipState({ id: selectedClipId, switchedAtSec: clockSecRef.current });
    clipStartClockRef.current = clockSecRef.current;
    setSelectedClipId(clipId);
    const meta = CHARACTER_MOTION_PRESETS.find((p) => p.id === clipId);
    if (meta && (clipId === "sit" || clipId === "sit_relax" || clipId === "sit_work")) {
      setAuditionSeated(true);
    } else if (meta && !meta.worksSeated && auditionSeated) {
      setAuditionSeated(false);
    }
  };

  const handleTriggerObjectAction = (motionId: ObjectActionMotion) => {
    setAuditionLibraryClipId(null);
    setAuditionActionMotion(motionId);
    setActionTriggerClockSec(clockSecRef.current);
  };

  const handleTriggerLibraryClip = (clipId: string) => {
    setAuditionPlaying(true);
    setRigCalibrationActive(false);
    setAutoSweepJoints(false);
    setAuditionHumanoidPresetOnProp("");
    setAuditionActionMotion(null);
    setAuditionLibraryClipId((prev) => (prev === clipId ? null : clipId));
    setLibraryClipStartClockSec(clockSecRef.current);
  };

  const handleCapture4ViewPng = () => {
    if (!activeSelectedCatalogProp) return;
    const tpl = getOrParseCatalogGlbTemplate(activeSelectedCatalogProp.id);
    const dims: [number, number, number] = tpl
      ? [
          Math.max(0.12, tpl.boundsMax[0] - tpl.boundsMin[0]),
          Math.max(0.12, tpl.boundsMax[1] - tpl.boundsMin[1]),
          Math.max(0.12, tpl.boundsMax[2] - tpl.boundsMin[2]),
        ]
      : activeSelectedCatalogProp.dimensions;
    const frontYawRad = tpl ? -((tpl.frontYawOffsetDeg ?? 0) * Math.PI) / 180 : 0;
    const ok = renderAndDownload4ViewTurnaroundPng({
      assetId: activeSelectedCatalogProp.id,
      styleId: auditionStyleId,
      theme,
      dimensions: dims,
      frontYawRad,
      jointValues: jointOverrides,
    });
    if (ok) {
      showToast(
        isId
          ? "Gambar 4-View PNG (1600×1600) berhasil diunduh."
          : "Downloaded 4-View turnaround PNG (1600×1600).",
      );
    } else {
      showToast(
        isId
          ? "WebGL tidak tersedia di lingkungan ini untuk merender 4-View PNG."
          : "WebGL context unavailable to render 4-View PNG.",
      );
    }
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
    const lowerName = file.name.toLowerCase();
    if (lowerName.endsWith(".glb")) {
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
      if (file) {
        void handleIngestDroppedOrPickedFile(file);
      }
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
      if (importPendingGlb) {
        const res = await importExternalAiPayloadToStudio({
          kind: "glb",
          glbBase64: importPendingGlb.glbBase64,
          fileName: importPendingGlb.fileName,
        });
        if (res.ok && res.entries?.length) {
          setSubview("props");
          setPropScope("all");
          setPropSearch("");
          setArticulatedOnly(false);
          setSelectedPropAssetId(res.entries[0]!.catalogEntry.id);
          setJointOverrides({});
          setAutoSweepJoints(false);
          setRigCalibrationActive(false);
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

      const res = trimmed.startsWith("#usda")
        ? await importExternalAiPayloadToStudio({
            kind: "usda",
            usdaText: trimmed,
            title: "Imported OpenUSD Asset",
          })
        : await importExternalAiPayloadToStudio({
            kind: "foundry_json",
            jsonText: trimmed,
            targetAssetId: activeSelectedCatalogProp?.id,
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
          setSubview("props");
          setAuditionPlaying(true);
          setAuditionLibraryClipId(firstClip.id);
          setLibraryClipStartClockSec(clockSecRef.current);
        }
        setImportJsonDraft("");
        setImportModalOpen(false);
        return;
      }

      if (res.entries && res.entries.length > 0) {
        const firstId = res.entries[0]!.catalogEntry.id;
        setSubview("props");
        setPropScope("all");
        setPropSearch("");
        setArticulatedOnly(false);
        setSelectedPropAssetId(firstId);
        setJointOverrides({});
        setAutoSweepJoints(false);
        setRigCalibrationActive(false);
        setAuditionLibraryClipId(null);
        setAuditionHumanoidPresetOnProp("");
        setImportJsonDraft("");
        setImportPendingGlb(null);
        setImportModalOpen(false);
      }
    } finally {
      setImportingBusy(false);
    }
  };

  const handleApplyMotionToActiveBeat = async () => {
    if (!scene || scene.beats.length === 0) return;
    if (scene.cast.length === 0) {
      showToast(
        isId
          ? "Tambahkan karakter dulu di Studio untuk menerapkan gerak karakter."
          : "Add a character in Studio first to apply character motion.",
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

    const ok = await patchScene([
      {
        path: `beats.${bIdx}.actions`,
        value: [
          {
            at: { kind: "word", beatId: beat.id, wordIndex: 0, offsetSec: 0 },
            actorId,
            clip: selectedClipId,
          },
        ],
      },
    ]);
    if (ok) {
      showToast(
        isId
          ? `Gerak '${selectedClipId}' diterapkan ke dialog ${beat.id}.`
          : `Applied '${selectedClipId}' motion preset to beat ${beat.id}.`,
      );
      setActiveTab("studio");
    }
  };

  const handleStageOrSwapCatalogProp = async (propEntry: CatalogPropEntry) => {
    if (!scene) return;
    if (
      propEntry.sourceOrigin === "sand3d_shard" ||
      propEntry.sourceOrigin === "local_bank"
    ) {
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

    // Swap mode when opened from an existing stage prop (`Ganti Aset`)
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
                  ? {
                      placement: {
                        ...prevProp.placement,
                        yawDeg: -12 - frontOffset,
                      },
                    }
                  : {}),
              }
            : p,
        );
        const ok = await patchScene([{ path: propsPathPrefix, value: nextList }], {
          unlock: true,
        });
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
    const idleClipToStage = selectedLibClip?.loop
      ? selectedLibClip.id
      : auditionHumanoidPresetOnProp
        ? `humanoid:${auditionHumanoidPresetOnProp}`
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
            ...(idleClipToStage ? { idleClip: idleClipToStage } : {}),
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

  const totalUnifiedLocalAssets =
    builtInAndSavedProps.length + (sand3dPackStats?.totalAssets ?? 0);

  return (
    <div className="ms-assets-shell" data-testid="panel-assets">
      <div className="ms-assets-3zone">
        {/* ZONE 1 (LEFT RAIL): Mode Switch, 1-Click AI Asset Import, & Category Navigation */}
        <aside className="ms-assets-zone">
          <div className="ms-assets-zone-head">
            <Segmented<AssetsSubview>
              ariaLabel="Asset Library Category"
              value={subview}
              onChange={setSubview}
              testIdPrefix="assets-subview"
              options={[
                {
                  value: "props",
                  label: isId ? "Objek 3D" : "3D Objects",
                },
                {
                  value: "characters",
                  label: isId
                    ? `Gerak (${CHARACTER_MOTION_PRESETS.length})`
                    : `Motions (${CHARACTER_MOTION_PRESETS.length})`,
                },
              ]}
            />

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

              {subview === "props" ? (
                <>
                  {sand3dTargetPropId ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        closeSand3dLibrary();
                        setActiveTab("studio");
                      }}
                    >
                      <span>
                        {isId
                          ? `Batal Ganti (${sand3dTargetPropId})`
                          : `Cancel Swap (${sand3dTargetPropId})`}
                      </span>
                    </Button>
                  ) : null}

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
                </>
              ) : null}
            </div>
          </div>

          <div className="ms-assets-zone-scroll">
            {subview === "props" ? (
              <nav className="ms-domain-list" aria-label="3D Asset Categories">
                <button
                  type="button"
                  className={`ms-domain-btn ${propScope === "all" ? "is-active" : ""}`}
                  onClick={() => setPropScope("all")}
                  data-testid="prop-filter-all"
                >
                  <span className="ms-domain-btn-label">
                    <Layers size={14} />
                    <span>{isId ? "Semua Aset" : "All Assets"}</span>
                  </span>
                  <span className="ms-domain-count">
                    {isId
                      ? totalUnifiedLocalAssets.toLocaleString("id-ID")
                      : totalUnifiedLocalAssets.toLocaleString()}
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
                  <span className="ms-domain-count">{builtInAndSavedProps.length}</span>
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
              <nav className="ms-domain-list" aria-label="Character Motion Categories">
                <button
                  type="button"
                  className={`ms-domain-btn ${motionCat === "all" ? "is-active" : ""}`}
                  onClick={() => setMotionCat("all")}
                  data-testid="motion-cat-all"
                >
                  <span className="ms-domain-btn-label">
                    <Layers size={14} />
                    <span>{isId ? "Semua Gerak" : "All Motions"}</span>
                  </span>
                  <span className="ms-domain-count">{CHARACTER_MOTION_PRESETS.length}</span>
                </button>
                {CHARACTER_MOTION_CATEGORIES.map((cat) => {
                  const count = CHARACTER_MOTION_PRESETS.filter((p) => p.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`ms-domain-btn ${motionCat === cat.id ? "is-active" : ""}`}
                      onClick={() => setMotionCat(cat.id)}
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
              </nav>
            )}
          </div>
        </aside>

        {/* ZONE 2 (CENTER BROWSER): Instant Search & Scannable Visual Metadata Cards */}
        <section className="ms-assets-zone">
          <div className="ms-assets-zone-head">
            {subview === "props" ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 220px" }}>
                  <TextField
                    compact
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari aset 3D (mis. alamehan, espresso, tree, sofa, telescope)..."
                        : "Search 3D assets (e.g. alamehan, espresso, tree, sofa, telescope)..."
                    }
                    testId="local-prop-search-input"
                  />
                </div>
                <span className="ms-badge is-primary" data-testid="prop-total-count-badge">
                  {displayedProps.length > 0
                    ? isId
                      ? `1–${displayedProps.length.toLocaleString("id-ID")} dari ${totalMatchingPropsCount.toLocaleString("id-ID")}`
                      : `1–${displayedProps.length.toLocaleString()} of ${totalMatchingPropsCount.toLocaleString()}`
                    : "0"}
                </span>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 220px" }}>
                  <TextField
                    compact
                    value={motionSearch}
                    onChange={(e) => setMotionSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari gerak karakter (mis. duduk, ketik, jalan, jelaskan)..."
                        : "Search character motions (e.g. sit, type, walk, explain)..."
                    }
                    testId="motion-search-input"
                  />
                </div>
                <span className="ms-badge is-primary">
                  {filteredCharacterMotions.length} {isId ? "gerak" : "motions"}
                </span>
              </div>
            )}
          </div>

          <div className="ms-assets-zone-scroll">
            {subview === "props" ? (
              displayedProps.length === 0 ? (
                <EmptyState
                  title={
                    vaultLoading
                      ? isId
                        ? "Memuat katalog lokal..."
                        : "Loading local catalog..."
                      : isId
                        ? "Tidak ada aset yang cocok"
                        : "No matching local 3D assets"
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
                    {displayedProps.map((prop) => {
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
                            setRigCalibrationActive(false);
                            setAuditionLibraryClipId(null);
                            setAuditionHumanoidPresetOnProp("");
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

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 5,
                              flexWrap: "wrap",
                            }}
                          >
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
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "center",
                        paddingTop: 4,
                      }}
                    >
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
                {filteredCharacterMotions.map((preset) => {
                  const active = preset.id === selectedClipId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`ms-asset-card ${active ? "is-active" : ""}`}
                      onClick={() => handleSelectCharacterClip(preset.id)}
                      data-testid={`motion-chip-${preset.id}`}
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
                          {isId ? preset.titleId : preset.titleEn}
                        </strong>
                        {active ? <Check size={13} /> : null}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        <span className="ms-mono ms-help" style={{ fontSize: 10.5 }}>
                          {preset.id}
                        </span>
                        {preset.worksSeated ? (
                          <span className="ms-badge" style={{ fontSize: 10 }}>
                            {isId ? "Bisa Duduk" : "Seated OK"}
                          </span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ZONE 3 (RIGHT STAGE & STUDIO): 60fps 3D Preview + Surface Motions + Articulated Joints */}
        <aside
          className="ms-assets-zone ms-assets-stage-zone"
          data-testid="audition-stage-card"
        >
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
                {subview === "characters" ? <User size={14} /> : <Box size={14} />}
                <strong
                  style={{
                    fontSize: 13.5,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {subview === "characters"
                    ? isId
                      ? activePresetMeta.titleId
                      : activePresetMeta.titleEn
                    : activeSelectedCatalogProp
                      ? humanizeAssetTitle(
                          isId
                            ? activeSelectedCatalogProp.titleId
                            : activeSelectedCatalogProp.titleEn,
                        )
                      : "3D Preview"}
                </strong>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
                {subview === "props" && activeSelectedCatalogProp ? (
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
                  ariaLabel="Reset 3D orbit angle"
                  onClick={() => {
                    setOrbitYawRad(0.38);
                    setOrbitPitchRad(0.22);
                  }}
                >
                  <RotateCcw size={13} />
                </IconButton>
              </div>
            </div>

            <div
              style={{
                position: "relative",
                width: "100%",
                aspectRatio: "4 / 3",
                borderRadius: 12,
                overflow: "hidden",
                boxShadow: "var(--mds-shadow-well)",
                cursor: "grab",
                touchAction: "none",
              }}
              onPointerDown={(e) => {
                dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              }}
              onPointerMove={(e) => {
                if (!dragRef.current.active) return;
                const dx = e.clientX - dragRef.current.lastX;
                const dy = e.clientY - dragRef.current.lastY;
                dragRef.current.lastX = e.clientX;
                dragRef.current.lastY = e.clientY;
                setOrbitYawRad((y) => y - dx * 0.01);
                setOrbitPitchRad((p) => Math.max(-0.15, Math.min(1.05, p + dy * 0.008)));
              }}
              onPointerUp={() => {
                dragRef.current.active = false;
              }}
            >
              <canvas
                ref={canvasRef}
                width={520}
                height={390}
                style={{ width: "100%", height: "100%", display: "block" }}
                data-testid="audition-webgl-canvas"
                data-audition-mode={subview}
                data-audition-clip={selectedClipId}
                data-audition-prop={selectedPropAssetId}
                data-audition-seated={String(auditionSeated)}
              />

              <div
                style={{
                  position: "absolute",
                  top: 8,
                  right: 8,
                  zIndex: 2,
                }}
                onPointerDown={(e) => e.stopPropagation()}
              >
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
                    { value: "whitebox-lab", label: "Whitebox Lab" },
                  ]}
                />
              </div>

              {rigCalibrationActive && rigCalibrationCaption ? (
                <span
                  className="ms-badge is-primary"
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 8,
                    maxWidth: "calc(100% - 130px)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                    zIndex: 2,
                    pointerEvents: "none",
                  }}
                  data-testid="rig-calibration-caption"
                >
                  🧭 {rigCalibrationCaption}
                </span>
              ) : hydratingPropId === selectedPropAssetId ? (
                <span
                  className="ms-badge is-primary"
                  style={{
                    position: "absolute",
                    top: 8,
                    left: 8,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                >
                  <RefreshCw size={11} />
                  <span>{isId ? "Menyiapkan 3D..." : "Compiling 3D..."}</span>
                </span>
              ) : null}

              <span
                className="ms-badge"
                style={{
                  position: "absolute",
                  bottom: 8,
                  left: 8,
                  pointerEvents: "none",
                  opacity: 0.9,
                }}
              >
                {isId ? "Putar 360° · 60fps" : "Orbit 360° · 60fps"}
              </span>
            </div>

            {subview === "props" && scene && activeSelectedCatalogProp ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                {activeSelectedCatalogProp.sourceOrigin === "local_bank" ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void removeLocalBankAsset(activeSelectedCatalogProp.id)}
                    data-testid="remove-pinned-bank-asset-btn"
                  >
                    <Trash2 size={13} />
                    <span>{isId ? "Hapus Simpanan" : "Remove Saved"}</span>
                  </Button>
                ) : (
                  <span className="ms-mono ms-help" style={{ fontSize: 11 }}>
                    {formatDimensionsCompact(activeSelectedCatalogProp.dimensions) ??
                      activeSelectedCatalogProp.license}
                  </span>
                )}

                <Button
                  variant="primary"
                  size="sm"
                  disabled={hydratingPropId === activeSelectedCatalogProp.id}
                  onClick={() => void handleStageOrSwapCatalogProp(activeSelectedCatalogProp)}
                  data-testid="audition-add-prop-btn"
                >
                  <Plus size={14} />
                  <span>
                    {sand3dTargetPropId
                      ? isId
                        ? "Ganti di Panggung"
                        : "Replace Stage Object"
                      : isId
                        ? "Pakai di Adegan Aktif"
                        : "Add to Active Scene"}
                  </span>
                </Button>
              </div>
            ) : null}
          </div>

          <div className="ms-assets-zone-scroll">
            {subview === "props" ? (
              <>
                {/* SURFACE MOTION STUDIO: Idle Loops + Physical Entrance/Action Presets */}
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                    padding: "8px 10px",
                    borderRadius: "var(--mds-r-md)",
                    background: "var(--mds-surface-subtle)",
                    boxShadow: "var(--mds-shadow-tray)",
                  }}
                >
                  <PropertyRow label={isId ? "Gerak Diam" : "Idle Loop"}>
                    <Select
                      compact
                      ariaLabel="Object Idle Motion"
                      value={auditionIdleMotion}
                      onChange={(v) => setAuditionIdleMotion(v as ObjectIdleMotion)}
                      options={OBJECT_IDLE_MOTIONS.map((m) => ({
                        value: m.id,
                        label: isId ? m.titleId : m.titleEn,
                      }))}
                      testId="audition-idle-motion-select"
                    />
                  </PropertyRow>

                  <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                    <span className="ms-help" style={{ fontSize: 11, fontWeight: 650 }}>
                      {isId ? "Uji Preset Masuk & Reaksi" : "Entrance & Reaction Presets"}
                    </span>
                    <div className="ms-quick-chips">
                      {OBJECT_ACTION_MOTIONS.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={`ms-chip ${auditionActionMotion === m.id ? "is-active" : ""}`}
                          onClick={() => handleTriggerObjectAction(m.id)}
                          data-testid={`audition-object-motion-${m.id}`}
                        >
                          <span>{isId ? m.titleId : m.titleEn}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {compatibleMotionClips.length > 0 ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                      <span className="ms-help" style={{ fontSize: 11, fontWeight: 650 }}>
                        {isId
                          ? `Preset Gerak JSON (${compatibleMotionClips.length} cocok)`
                          : `JSON Motion Clips (${compatibleMotionClips.length} compatible)`}
                      </span>
                      <div
                        className="ms-quick-chips"
                        style={{ maxHeight: 86, overflowY: "auto" }}
                        data-testid="compatible-motion-clips-tray"
                      >
                        {compatibleMotionClips.map((clip) => (
                          <button
                            key={clip.id}
                            type="button"
                            className={`ms-chip ${auditionLibraryClipId === clip.id ? "is-active" : ""}`}
                            onClick={() => handleTriggerLibraryClip(clip.id)}
                            data-testid={`audition-library-clip-${clip.id}`}
                          >
                            <span>{isId ? clip.titleId : clip.titleEn}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {isSelectedPropHumanoid ? (
                    <PropertyRow label={isId ? "Akting (64)" : "Acting (64)"}>
                      <Select
                        compact
                        ariaLabel="Retargeted Character Acting Preset"
                        value={auditionHumanoidPresetOnProp}
                        onChange={(presetId) => {
                          setAuditionPlaying(true);
                          setRigCalibrationActive(false);
                          setAutoSweepJoints(false);
                          setAuditionLibraryClipId(null);
                          setAuditionHumanoidPresetOnProp(presetId);
                        }}
                        testId="audition-humanoid-retarget-select"
                        options={[
                          {
                            value: "",
                            label: isId ? "Pose Istirahat (Netral)" : "Rest Pose (Neutral)",
                          },
                          ...CHARACTER_MOTION_PRESETS.map((preset) => ({
                            value: preset.id,
                            label: `${isId ? preset.titleId : preset.titleEn} (${preset.id})`,
                          })),
                        ]}
                      />
                    </PropertyRow>
                  ) : null}
                </div>

                {/* ARTICULATED JOINTS STUDIO: Humanized Sliders + 1-Click Auto-Sweep + Rig Calibration */}
                {activePropTemplateJoints.length > 0 ? (
                  <Collapsible
                    title={
                      isId
                        ? `Sendi Bawaan Aset (${activePropTemplateJoints.length})`
                        : `Articulated Joints (${activePropTemplateJoints.length})`
                    }
                    defaultOpen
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
                            setAuditionHumanoidPresetOnProp("");
                            setAutoSweepJoints((v) => !v);
                          }}
                          data-testid="audition-autosweep-joints-btn"
                        >
                          {autoSweepJoints ? <Pause size={12} /> : <Play size={12} />}
                          <span>
                            {autoSweepJoints
                              ? isId
                                ? "Hentikan Demo"
                                : "Stop Demo"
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
                              setAuditionLibraryClipId(null);
                              setAuditionHumanoidPresetOnProp("");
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
                          setAuditionLibraryClipId(null);
                          setAuditionHumanoidPresetOnProp("");
                          setJointOverrides({});
                        }}
                        data-testid="audition-reset-joints-btn"
                      >
                        <RotateCcw size={12} />
                        <span>Reset</span>
                      </Button>
                    </div>

                    {activePropTemplateJoints.map((j) => (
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
                          setJointOverrides((prev) => ({ ...prev, [j.id]: val }));
                        }}
                        onCommit={(val) => {
                          setAutoSweepJoints(false);
                          setJointOverrides((prev) => ({ ...prev, [j.id]: val }));
                        }}
                      />
                    ))}
                  </Collapsible>
                ) : null}

                {/* POWERFUL ON DEMAND: Rig Contract Audit, JSON/Table Exporters, Auto-Snap Y=0 & Custom Joint Rigging */}
                <Collapsible
                  title={
                    isId
                      ? "Lanjutan (Inspeksi Rig, JSON & Rakit Sendi)"
                      : "Advanced (Rig Audit, JSON & Custom Rigging)"
                  }
                  testId="audition-advanced-prop-collapsible"
                >
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {activeAuthoringBundle?.validation &&
                    activeAuthoringBundle.assetId === activeSelectedCatalogProp?.id ? (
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
                          {activeAuthoringBundle.validation.contractCompliant
                            ? " · mehan-rig/v1 ✓"
                            : ""}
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
                            void handleCopyTextHelper(
                              effectiveJointTableText,
                              "Joint Table",
                              "Tabel Sendi",
                            )
                          }
                          data-testid="copy-joint-table-btn"
                        >
                          <Copy size={11} />
                          <span>{isId ? "Salin Tabel Sendi" : "Copy Joint Table"}</span>
                        </Button>
                      ) : null}

                      {activeAuthoringBundle?.authoringSpec &&
                      activeAuthoringBundle.assetId === activeSelectedCatalogProp?.id ? (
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
                      activeAuthoringBundle.assetId === activeSelectedCatalogProp?.id ? (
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
                      activeSelectedCatalogProp &&
                      activeAuthoringBundle.assetId === activeSelectedCatalogProp.id ? (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={async () => {
                            const out = await autoSnapSavedAssetToGround(
                              activeSelectedCatalogProp.id,
                            );
                            if (out.ok) {
                              const refreshed = await fetchAssetAuthoringBundle(
                                activeSelectedCatalogProp.id,
                              );
                              setActiveAuthoringBundle({
                                assetId: activeSelectedCatalogProp.id,
                                ...refreshed,
                              });
                            }
                          }}
                          data-testid="autosnap-ground-btn"
                        >
                          <Wrench size={11} />
                          <span>Auto-Snap Y=0</span>
                        </Button>
                      ) : null}
                    </div>

                    {customMotionLibraries.length > 0 ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span className="ms-help" style={{ fontWeight: 600 }}>
                          {isId
                            ? `Paket Gerak Kustom (${customMotionLibraries.length})`
                            : `Custom Motion Libraries (${customMotionLibraries.length})`}
                        </span>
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
                              onClick={() => {
                                if (
                                  auditionLibraryClipId &&
                                  lib.clips.some((c) => c.id === auditionLibraryClipId)
                                ) {
                                  setAuditionLibraryClipId(null);
                                }
                                void removeCustomMotionLibrary(lib.id);
                              }}
                              data-testid={`remove-motion-lib-${lib.id}`}
                            >
                              <Trash2 size={11} />
                              <span>{isId ? "Hapus" : "Remove"}</span>
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : null}

                    {activePropTemplateParts.length > 1 ? (
                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: 6,
                          maxHeight: 168,
                          overflowY: "auto",
                        }}
                      >
                        {activePropTemplateParts.slice(0, 24).map((partName) => {
                          const alreadyJointed = activePropTemplateJoints.some((j) =>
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
                                      sourceAssetId: selectedPropAssetId,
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
                                      setSelectedPropAssetId(res.entry.catalogEntry.id);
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
                    ) : (
                      <span className="ms-help">
                        {isId
                          ? "Pilih aset multi-bagian untuk menambahkan engsel atau slider baru."
                          : "Select a multi-part asset to promote any sub-part into a custom hinge or slider."}
                      </span>
                    )}
                  </div>
                </Collapsible>
              </>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 140px), 1fr))",
                    gap: 8,
                  }}
                >
                  <Segmented<CastRigStyle>
                    ariaLabel="Character Rig Style"
                    value={auditionRigStyle}
                    onChange={(v) => {
                      setAuditionCustomCharAssetId("");
                      setAuditionRigStyle(v);
                    }}
                    testIdPrefix="audition-rig"
                    options={[
                      { value: "stickman", label: "Stickman 3D" },
                      { value: "mannequin", label: isId ? "Manekin" : "Mannequin" },
                    ]}
                  />

                  <Segmented<"standing" | "seated">
                    ariaLabel="Character Posture"
                    value={auditionSeated ? "seated" : "standing"}
                    onChange={(v) => {
                      const nextSeated = v === "seated";
                      setAuditionSeated(nextSeated);
                      setPrevClipState(null);
                      if (
                        !nextSeated &&
                        (selectedClipId === "sit" ||
                          selectedClipId === "sit_relax" ||
                          selectedClipId === "sit_work")
                      ) {
                        clipStartClockRef.current = clockSecRef.current;
                        setSelectedClipId("idle_natural");
                      }
                    }}
                    testIdPrefix="audition-posture"
                    options={[
                      { value: "standing", label: isId ? "Berdiri" : "Standing" },
                      { value: "seated", label: isId ? "Duduk" : "Seated" },
                    ]}
                  />
                </div>

                {savedHumanoidCharacters.length > 0 ? (
                  <PropertyRow label={isId ? "Karakter JSON" : "Custom Rig"}>
                    <Select
                      compact
                      ariaLabel="Audition Custom Humanoid Character"
                      value={auditionCustomCharAssetId}
                      onChange={setAuditionCustomCharAssetId}
                      testId="audition-custom-char-select"
                      options={[
                        {
                          value: "",
                          label: isId
                            ? "Karakter Bawaan (Stickman / Manekin)"
                            : "Built-in Rig (Stickman / Mannequin)",
                        },
                        ...savedHumanoidCharacters.map((ch) => ({
                          value: ch.id,
                          label: humanizeAssetTitle(isId ? ch.titleId : ch.titleEn),
                        })),
                      ]}
                    />
                  </PropertyRow>
                ) : null}

                {scene && scene.beats.length > 0 ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <div style={{ flex: "1 1 120px" }}>
                      <Select
                        compact
                        ariaLabel="Target Beat"
                        value={targetBeatId || scene.beats[0]!.id}
                        onChange={setTargetBeatId}
                        options={scene.beats.map((b) => ({
                          value: b.id,
                          label: `${b.id} · ${b.rawScript.slice(0, 26)}...`,
                        }))}
                        testId="audition-target-beat-select"
                      />
                    </div>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleApplyMotionToActiveBeat()}
                      data-testid="apply-motion-to-beat-btn"
                    >
                      <Check size={14} />
                      <span>{isId ? "Pakai di Dialog" : "Apply to Beat"}</span>
                    </Button>
                  </div>
                ) : null}

                <Collapsible
                  title={isId ? "Kostum & Aksesoris Uji" : "Costume & Accessory"}
                  defaultOpen
                  testId="audition-char-options-collapsible"
                >
                  <PropertyRow label={isId ? "Aksen" : "Detail"}>
                    <Select
                      compact
                      ariaLabel="Preview Accessory"
                      value={auditionAccessory}
                      onChange={(v) => setAuditionAccessory(v as CastAccessory)}
                      options={[
                        { value: "none", label: isId ? "Tanpa" : "None" },
                        { value: "glasses", label: isId ? "Kacamata" : "Glasses" },
                        { value: "cap", label: isId ? "Topi" : "Cap" },
                        { value: "tie", label: isId ? "Dasi" : "Tie" },
                        { value: "headband", label: "Headband" },
                        { value: "hardhat", label: "Hardhat" },
                      ]}
                    />
                  </PropertyRow>

                  <PropertyRow label={isId ? "Kostum" : "Outfit"}>
                    <Select
                      compact
                      ariaLabel="Preview Outfit"
                      value={auditionCostumeId}
                      onChange={setAuditionCostumeId}
                      options={UPSTREAM_COSTUMES.map((c) => ({
                        value: c.id,
                        label: isId ? c.titleId : c.titleEn,
                      }))}
                    />
                  </PropertyRow>
                </Collapsible>
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* 1-CLICK EXTERNAL AI ASSET IMPORTER MODAL (`.json` Foundry single/batch, `.glb`, `.usda`) */}
      <Dialog
        open={importModalOpen}
        title={isId ? "Impor Aset 3D dari AI Luar" : "Import External AI 3D Asset"}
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
            if (file) {
              void handleIngestDroppedOrPickedFile(file);
            }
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
                ? "Mendukung jawaban AI utuh (```json), Authoring JSON (#HEX, mirrorX, humanoidRig), Patch Bedah (mehan.foundry-patch/v1), Preset Gerak (mehan.motion-library/v1), .glb, atau #usda."
                : "Supports raw AI replies (```json), Authoring JSON (#HEX, mirrorX, humanoidRig), Surgical Patches (mehan.foundry-patch/v1), Motion Libraries (mehan.motion-library/v1), .glb, or #usda."}
            </span>
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={handleBrowseDeviceFile}
          >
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
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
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
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setImportPendingGlb(null)}
                >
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
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setImportModalOpen(false)}
          >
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

      {/* IN-STUDIO AI PROMPT KIT v5.0 DIALOG (Auto-Prefilled with Selected Asset Context) */}
      <PromptKitDialog
        open={promptKitOpen}
        isId={isId}
        selectedAssetTitle={
          activeSelectedCatalogProp
            ? humanizeAssetTitle(
                isId ? activeSelectedCatalogProp.titleId : activeSelectedCatalogProp.titleEn,
              )
            : null
        }
        authoringJsonText={
          activeAuthoringBundle?.authoringSpec &&
          activeAuthoringBundle.assetId === activeSelectedCatalogProp?.id
            ? JSON.stringify(activeAuthoringBundle.authoringSpec, null, 2)
            : null
        }
        migrationTableJsonText={
          activeAuthoringBundle?.migrationTable &&
          activeAuthoringBundle.assetId === activeSelectedCatalogProp?.id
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
