import {
  type CatalogPropEntry,
  CHARACTER_MOTION_CATEGORIES,
  CHARACTER_MOTION_PRESETS,
  type CharacterMotionCategory,
  getAllAvailableCatalogProps,
  OBJECT_ACTION_MOTIONS,
  OBJECT_IDLE_MOTIONS,
  registerCustomCatalogProps,
  resolveCharacterMotionClipId,
  UPSTREAM_COSTUMES,
} from "@mehan-studio/assets-core";
import {
  type ArticulatedJointSpec,
  type BuiltCatalogProp,
  buildCatalogPropObject,
  DisposablePool,
  evaluateObjectMotionsAt,
  getOrParseCatalogGlbTemplate,
  MehanRig,
} from "@mehan-studio/engine";
import type { Sand3dSearchHit } from "@mehan-studio/pipeline/browser";
import {
  type AssetAssemblyPolicy,
  type CastAccessory,
  type CastRigStyle,
  type ObjectActionMotion,
  type ObjectIdleMotion,
  resolveActiveSceneActAtTime,
  type ScenePatchOperation,
} from "@mehan-studio/schema";
import { defaultStyleRegistry } from "@mehan-studio/styles";
import * as THREE from "three";
import {
  Button,
  Collapsible,
  EmptyState,
  IconButton,
  PropertyRow,
  Segmented,
  Select,
  Slider,
  Switch,
  TextField,
} from "@mehan-studio/ui";
import {
  BookmarkPlus,
  Box,
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { STUDIO_COPY } from "../i18n/copy.js";
import { studioGetJson } from "../security/studioRpcClient.js";
import { useStudioStore } from "../store/studioStore.js";
import {
  hydrateSingleLocalBankAsset,
  hydrateSingleSand3dSource,
} from "../viewport/sand3dClientHydrator.js";

type AssetsSubview = "characters" | "props" | "sand3d";
type PropCategoryFilter =
  | "all"
  | "local_bank"
  | "sand3d_shard"
  | "furniture"
  | "artifact"
  | "street"
  | "nature"
  | "vehicle"
  | "laboratory";

const SAND3D_SHOWCASE_CHIPS = [
  "violin",
  "piano",
  "teapot",
  "umbrella",
  "helicopter",
  "anchor",
  "fountain",
  "robot",
] as const;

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
  const sand3dPackStats = useStudioStore((s) => s.sand3dPackStats);
  const pinSand3dToLocalBank = useStudioStore((s) => s.pinSand3dToLocalBank);
  const promotePartToJointInLocalBank = useStudioStore((s) => s.promotePartToJointInLocalBank);
  const removeLocalBankAsset = useStudioStore((s) => s.removeLocalBankAsset);
  const crewAssetPolicy = useStudioStore((s) => s.crewAssetPolicy);
  const setCrewAssetPolicy = useStudioStore((s) => s.setCrewAssetPolicy);
  const sand3dHydrationTick = useStudioStore((s) => s.sand3dHydrationTick);
  const bumpSand3dHydrationTick = useStudioStore((s) => s.bumpSand3dHydrationTick);

  const isId = locale === "id";
  const tPolicy = STUDIO_COPY[locale].assetPolicies;

  const [subview, setSubview] = useState<AssetsSubview>("characters");

  // --- Sub-view 1: Character & 64 Motions state ---
  const [motionSearch, setMotionSearch] = useState("");
  const [motionCat, setMotionCat] = useState<"all" | CharacterMotionCategory>("all");
  const [selectedClipId, setSelectedClipId] = useState("explain");
  const [prevClipState, setPrevClipState] = useState<{ id: string; switchedAtSec: number } | null>(
    null,
  );
  const [auditionRigStyle, setAuditionRigStyle] = useState<CastRigStyle>("stickman");
  const [auditionSeated, setAuditionSeated] = useState(false);
  const [auditionAccessory, setAuditionAccessory] = useState<CastAccessory>("glasses");
  const [auditionCostumeId, setAuditionCostumeId] = useState("casual-hoodie");
  const [targetBeatId, setTargetBeatId] = useState<string>("");

  // --- Sub-view 2: Local 3D Props (75+ Built-in + Saved Local Bank) state ---
  const [propSearch, setPropSearch] = useState("");
  const [propFilter, setPropFilter] = useState<PropCategoryFilter>("all");
  const [selectedPropAssetId, setSelectedPropAssetId] = useState("living-sofa");
  const [auditionIdleMotion, setAuditionIdleMotion] = useState<ObjectIdleMotion>("none");
  const [auditionActionMotion, setAuditionActionMotion] = useState<ObjectActionMotion | null>(null);
  const [actionTriggerClockSec, setActionTriggerClockSec] = useState(0);
  const [jointOverrides, setJointOverrides] = useState<Record<string, number>>({});
  const [shardSearchItems, setShardSearchItems] = useState<CatalogPropEntry[]>([]);

  // --- Sub-view 3: 100K Sand3D Hub -> Save Local state ---
  const [hubQuery, setHubQuery] = useState("teapot");
  const [hubArticulatedOnly, setHubArticulatedOnly] = useState(false);
  const [hubSearching, setHubSearching] = useState(false);
  const [hubHits, setHubHits] = useState<Sand3dSearchHit[]>([]);
  const [hubSearchedOnce, setHubSearchedOnce] = useState(false);
  const [previewedHubRuntimeId, setPreviewedHubRuntimeId] = useState<string | null>(null);
  const [selectedHubHit, setSelectedHubHit] = useState<Sand3dSearchHit | null>(null);
  const [busyHubKey, setBusyHubKey] = useState<string | null>(null);

  // --- Shared Single-Context 60fps 3D Audition Stage state ---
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

  const effectivePolicy: AssetAssemblyPolicy = scene?.assetPolicy ?? crewAssetPolicy;

  const handleChangeAssetPolicy = async (nextPolicy: AssetAssemblyPolicy) => {
    setCrewAssetPolicy(nextPolicy);
    if (scene) {
      await patchScene([{ path: "assetPolicy", value: nextPolicy }]);
    }
  };

  // Built-in 75 props + user's pinned `custom-library/asset-bank/`
  const allLocalProps = useMemo(() => {
    void localAssetBank;
    void sand3dHydrationTick;
    return getAllAvailableCatalogProps().filter((p) => p.sourceOrigin !== "sand3d_shard");
  }, [localAssetBank, sand3dHydrationTick]);

  // Paginated <2ms offline search across `custom-library/sand3d-packs/*.s3dpack` (1,000..100,000+ assets)
  useEffect(() => {
    const totalPacked = sand3dPackStats?.totalAssets ?? 0;
    if (subview !== "props" || totalPacked === 0 || propFilter === "local_bank") {
      setShardSearchItems([]);
      return;
    }
    let cancelled = false;
    const catParam =
      propFilter !== "all" && propFilter !== "sand3d_shard" ? propFilter : "all";
    const qs = new URLSearchParams({
      q: propSearch.trim(),
      category: catParam,
      limit: "48",
    });
    void studioGetJson<{ ok: boolean; items?: CatalogPropEntry[] }>(
      `/__studio/api/sand3d-packs/search?${qs.toString()}`,
    )
      .then((res) => {
        if (cancelled) return;
        const items = res.items ?? [];
        if (items.length > 0) {
          registerCustomCatalogProps(items);
        }
        setShardSearchItems(items);
      })
      .catch(() => {
        if (!cancelled) setShardSearchItems([]);
      });
    return () => {
      cancelled = true;
    };
  }, [subview, sand3dPackStats?.totalAssets, propSearch, propFilter]);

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

  const filteredLocalProps = useMemo(() => {
    if (propFilter === "sand3d_shard") {
      return shardSearchItems;
    }
    const q = propSearch.trim().toLowerCase();
    const baseMatches = allLocalProps.filter((p) => {
      if (propFilter === "local_bank" && p.sourceOrigin !== "local_bank") return false;
      if (
        propFilter !== "all" &&
        propFilter !== "local_bank" &&
        p.category !== propFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.id.toLowerCase().includes(q) ||
        p.titleEn.toLowerCase().includes(q) ||
        p.titleId.toLowerCase().includes(q) ||
        p.tags.some((tag) => tag.toLowerCase().includes(q))
      );
    });
    if (propFilter === "local_bank" || shardSearchItems.length === 0) {
      return baseMatches;
    }
    const seen = new Set(baseMatches.map((p) => p.id));
    const shardSlice = shardSearchItems
      .filter((p) => !seen.has(p.id))
      .slice(0, q.length > 0 ? 48 : 24);
    return [...baseMatches, ...shardSlice];
  }, [allLocalProps, shardSearchItems, propSearch, propFilter]);

  const activeAuditionPropId =
    subview === "sand3d" && previewedHubRuntimeId ? previewedHubRuntimeId : selectedPropAssetId;

  const activePropTemplateJoints = useMemo<ArticulatedJointSpec[]>(() => {
    void sand3dHydrationTick;
    const tpl = getOrParseCatalogGlbTemplate(activeAuditionPropId);
    return tpl ? [...tpl.joints.values()] : [];
  }, [activeAuditionPropId, sand3dHydrationTick]);

  const activePropTemplateParts = useMemo<readonly string[]>(() => {
    void sand3dHydrationTick;
    const tpl = getOrParseCatalogGlbTemplate(activeAuditionPropId);
    return tpl ? tpl.parts : [];
  }, [activeAuditionPropId, sand3dHydrationTick]);

  const activeSelectedCatalogProp: CatalogPropEntry | undefined = useMemo(
    () =>
      allLocalProps.find((p) => p.id === selectedPropAssetId) ??
      shardSearchItems.find((p) => p.id === selectedPropAssetId) ??
      allLocalProps[0],
    [allLocalProps, shardSearchItems, selectedPropAssetId],
  );

  // Hydrate pinned `local_bank` or packed `sand3d_shard` `.glb` bytes on selection if not yet in memory
  useEffect(() => {
    if (subview !== "props") return;
    if (
      activeSelectedCatalogProp?.sourceOrigin === "local_bank" ||
      activeSelectedCatalogProp?.sourceOrigin === "sand3d_shard"
    ) {
      void hydrateSingleLocalBankAsset(activeSelectedCatalogProp.id).then((loaded) => {
        if (loaded) bumpSand3dHydrationTick();
      });
    }
  }, [subview, activeSelectedCatalogProp, bumpSand3dHydrationTick]);

  const runHubSearch = async (q: string, artic: boolean) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    setHubSearching(true);
    try {
      const qs = new URLSearchParams({
        q: trimmed,
        ...(artic ? { articulated: "1" } : {}),
      });
      const res = await studioGetJson<{ ok: boolean; hits: Sand3dSearchHit[] }>(
        `/__studio/api/sand3d/search?${qs.toString()}`,
      );
      setHubHits(artic ? (res.hits ?? []).filter((h) => h.nJoints > 0) : (res.hits ?? []));
      setHubSearchedOnce(true);
    } catch {
      setHubHits([]);
      setHubSearchedOnce(true);
    } finally {
      setHubSearching(false);
    }
  };

  useEffect(() => {
    if (subview === "sand3d" && !hubSearchedOnce) {
      void runHubSearch(hubQuery, hubArticulatedOnly);
    }
  }, [subview, hubSearchedOnce, hubQuery, hubArticulatedOnly]);

  const handleSelectCharacterClip = (nextClipId: string) => {
    if (nextClipId !== selectedClipId) {
      setPrevClipState({ id: selectedClipId, switchedAtSec: clockSecRef.current });
      clipStartClockRef.current = clockSecRef.current;
      setSelectedClipId(nextClipId);
    } else {
      clipStartClockRef.current = clockSecRef.current;
    }
  };

  const handleTriggerObjectAction = (motion: ObjectActionMotion) => {
    setAuditionActionMotion(motion);
    setActionTriggerClockSec(clockSecRef.current);
  };

  // =========================================================================
  // SINGLE-CONTEXT 60FPS WEBGL 3D AUDITION STAGE (`1` Renderer, `0` Leaks!)
  // =========================================================================
  const liveParamsRef = useRef({
    subview,
    theme,
    auditionPlaying,
    auditionStyleId,
    selectedClipId,
    prevClipState,
    auditionRigStyle,
    auditionSeated,
    auditionAccessory,
    auditionCostumeId,
    activeAuditionPropId,
    auditionIdleMotion,
    auditionActionMotion,
    actionTriggerClockSec,
    jointOverrides,
    orbitYawRad,
    orbitPitchRad,
    sand3dHydrationTick,
  });
  liveParamsRef.current = {
    subview,
    theme,
    auditionPlaying,
    auditionStyleId,
    selectedClipId,
    prevClipState,
    auditionRigStyle,
    auditionSeated,
    auditionAccessory,
    auditionCostumeId,
    activeAuditionPropId,
    auditionIdleMotion,
    auditionActionMotion,
    actionTriggerClockSec,
    jointOverrides,
    orbitYawRad,
    orbitPitchRad,
    sand3dHydrationTick,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    let disposed = false;
    let rafId = 0;

    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(520, 390, false);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene3d = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(34, 520 / 390, 0.08, 60);

    const hemi = new THREE.HemisphereLight(0xf8fafc, 0xcbd5e1, 1.05);
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.85);
    keyLight.position.set(2.8, 4.2, 3.4);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.82);
    rimLight.position.set(-2.6, 2.4, -2.8);
    scene3d.add(hemi, keyLight, rimLight);

    const pedestalGeo = new THREE.CylinderGeometry(1.18, 1.24, 0.05, 40);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0xe7e2d8,
      roughness: 0.84,
      metalness: 0.04,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.set(0, -0.025, 0);
    pedestal.receiveShadow = true;

    const ringGeo = new THREE.RingGeometry(1.06, 1.1, 48);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: 0.35,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(0, 0.002, 0);
    scene3d.add(pedestal, ring);

    const mountGroup = new THREE.Group();
    scene3d.add(mountGroup);

    let activePool = new DisposablePool();
    let mountedKey = "";
    let activeRig: MehanRig | null = null;
    let activeSeatProp: BuiltCatalogProp | null = null;
    let activeProp: BuiltCatalogProp | null = null;
    let propDims: [number, number, number] = [0.8, 0.8, 0.8];

    const rebuildMountedSubject = () => {
      const p = liveParamsRef.current;
      const desiredKey =
        p.subview === "characters"
          ? `char:${p.auditionStyleId}:${p.auditionRigStyle}:${p.auditionAccessory}:${p.auditionCostumeId}:${p.auditionSeated ? "seat" : "stand"}`
          : `prop:${p.auditionStyleId}:${p.activeAuditionPropId}:${p.sand3dHydrationTick}`;
      if (desiredKey === mountedKey) return;
      mountedKey = desiredKey;

      while (mountGroup.children.length > 0) {
        mountGroup.remove(mountGroup.children[0]!);
      }
      activePool.disposeAll();
      activePool = new DisposablePool();
      activeRig = null;
      activeSeatProp = null;
      activeProp = null;

      const stylePack = defaultStyleRegistry.get(p.auditionStyleId);

      if (p.subview === "characters") {
        if (p.auditionSeated) {
          activeSeatProp = buildCatalogPropObject({
            propId: "audition-chair",
            assetId: "sand3d-chair",
            seed: 42,
            stylePack,
            pool: activePool,
          });
          mountGroup.add(activeSeatProp.root);
        }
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
      } else {
        const tpl = getOrParseCatalogGlbTemplate(p.activeAuditionPropId);
        if (tpl) {
          propDims = [
            Math.max(0.12, tpl.boundsMax[0] - tpl.boundsMin[0]),
            Math.max(0.12, tpl.boundsMax[1] - tpl.boundsMin[1]),
            Math.max(0.12, tpl.boundsMax[2] - tpl.boundsMin[2]),
          ];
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
      } else if (activeProp) {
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
          motionDelta.posOffset[0],
          motionDelta.posOffset[1],
          motionDelta.posOffset[2],
        );
        activeProp.root.rotation.set(
          motionDelta.rotRadOffset[0],
          motionDelta.rotRadOffset[1],
          motionDelta.rotRadOffset[2],
        );
        activeProp.root.scale.set(
          motionDelta.scaleMul[0],
          motionDelta.scaleMul[1],
          motionDelta.scaleMul[2],
        );
        if (activeProp.resetJoints) {
          activeProp.resetJoints();
          if (activeProp.setJointValue) {
            for (const [jId, jVal] of Object.entries(p.jointOverrides)) {
              activeProp.setJointValue(jId, jVal);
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

    rafId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      activePool.disposeAll();
      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
    };
  }, []);

  // =========================================================================
  // 1-CLICK STAGE ACTIONS (`Apply Motion to Beat`, `+ Add Prop`, `Pin to Bank`)
  // =========================================================================
  const handleApplyMotionToActiveBeat = async () => {
    if (!scene || scene.beats.length === 0) return;
    if (scene.cast.length === 0) {
      showToast(
        isId
          ? "Tambahkan karakter dulu di tab Studio untuk menerapkan gerak karakter."
          : "Add a character in the Studio tab first to apply character motion.",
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
    }
  };

  const handleAddCatalogPropToActiveScene = async (assetIdToStage: string) => {
    if (!scene) return;
    const isMulti = scene.scenes.length > 0;
    const activeActIndex =
      isMulti && wordMap
        ? resolveActiveSceneActAtTime(scene, wordMap, playheadSec).activeAct.index
        : 0;
    const activeProps = isMulti ? (scene.scenes[activeActIndex]?.props ?? []) : scene.props;
    const propsPathPrefix = isMulti ? `scenes.${activeActIndex}.props` : "props";

    const baseSlug =
      assetIdToStage
        .replace(/^bank-/, "")
        .split("-")
        .slice(0, 2)
        .join("-")
        .slice(0, 16) || "prop";
    const newPropId = `${baseSlug}-${activeProps.length + 1}`;
    const spreadX = ((activeProps.length % 3) - 1) * 0.88;

    const ops: ScenePatchOperation[] = [
      {
        path: propsPathPrefix,
        value: [
          ...activeProps,
          {
            id: newPropId,
            source: { type: "catalog", assetId: assetIdToStage },
            placement: {
              mode: "ground",
              x: Number(spreadX.toFixed(2)),
              z: -1.32,
              yawDeg: -12,
            },
            scale: 1,
            ...(auditionIdleMotion !== "none" ? { idleMotion: auditionIdleMotion } : {}),
            explode01: 0,
          },
        ],
      },
    ];

    if (auditionActionMotion && scene.beats.length > 0) {
      const bIdx = Math.max(
        0,
        scene.beats.findIndex((b) => b.id === targetBeatId),
      );
      const targetBeat = scene.beats[bIdx]!;
      ops.push({
        path: `beats.${bIdx}.propActions`,
        value: [
          ...targetBeat.propActions,
          {
            at: { kind: "word", beatId: targetBeat.id, wordIndex: 0, offsetSec: 0 },
            propId: newPropId,
            motion: auditionActionMotion,
            durationSec: 0.68,
          },
        ],
      });
    }

    const ok = await patchScene(ops);
    if (ok) {
      await selectEntity(newPropId);
      showToast(
        isId
          ? `Aset '${assetIdToStage}' ditambahkan ke adegan aktif!`
          : `Added '${assetIdToStage}' to active scene!`,
      );
      setActiveTab("studio");
    }
  };

  const handlePreviewSand3dHit = async (hit: Sand3dSearchHit) => {
    const key = `${hit.dataset}:${hit.entryId}`;
    setBusyHubKey(key);
    setSelectedHubHit(hit);
    try {
      const res = await hydrateSingleSand3dSource({
        query: hit.title,
        dataset: hit.dataset,
        entryId: hit.entryId,
        usdaPath: hit.usdaPath,
      });
      if (res?.runtimeAssetId) {
        bumpSand3dHydrationTick();
        setPreviewedHubRuntimeId(res.runtimeAssetId);
        setJointOverrides({});
      } else {
        showToast(
          isId
            ? "Gagal memuat pratinjau 3D Sand3D (periksa koneksi internet)."
            : "Could not load Sand3D 3D preview (check network connection).",
        );
      }
    } finally {
      setBusyHubKey(null);
    }
  };

  const handlePinHitToLocalBank = async (hit: Sand3dSearchHit) => {
    const key = `${hit.dataset}:${hit.entryId}`;
    setBusyHubKey(key);
    try {
      const entry = await pinSand3dToLocalBank({
        query: hit.title,
        dataset: hit.dataset,
        entryId: hit.entryId,
        usdaPath: hit.usdaPath,
      });
      if (entry) {
        setSelectedPropAssetId(entry.catalogEntry.id);
      }
    } finally {
      setBusyHubKey(null);
    }
  };

  const totalOfflinePropsCount = allLocalProps.length + (sand3dPackStats?.totalAssets ?? 0);
  const formattedOfflinePropsCount = totalOfflinePropsCount.toLocaleString(isId ? "id-ID" : "en-US");

  const activePresetMeta =
    CHARACTER_MOTION_PRESETS.find((p) => p.id === selectedClipId) ?? CHARACTER_MOTION_PRESETS[0]!;

  return (
    <div
      style={{ display: "flex", flexDirection: "column", gap: 16 }}
      data-testid="panel-assets"
    >
      {/* Top Header + 3-Mode Asset Assembly Policy Bar */}
      <div
        className="ms-panel"
        style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
        data-testid="assets-policy-bar"
      >
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            <h2 style={{ margin: 0, fontSize: 19, fontWeight: 780 }}>
              {isId ? "Bank Aset 3D & Preset Gerak" : "3D Asset & Motion Bank"}
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: "var(--mds-ink-2)" }}>
              {isId
                ? `${formattedOfflinePropsCount} aset 3D lokal siap pakai offline, 64 gerak karakter, & 16 rumus gerak objek instan.`
                : `${formattedOfflinePropsCount} offline-ready 3D props, 64 character acting clips, & 16 instant object motion formulas.`}
            </p>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 5, minWidth: 260 }}>
            <span className="ms-eyebrow">{tPolicy.label}</span>
            <Segmented<AssetAssemblyPolicy>
              ariaLabel={tPolicy.label}
              value={effectivePolicy}
              onChange={(val) => void handleChangeAssetPolicy(val)}
              testIdPrefix="asset-policy"
              options={[
                { value: "local_only", label: tPolicy.localOnlyLabel },
                { value: "smart_hybrid", label: tPolicy.smartHybridLabel },
                { value: "custom_code", label: tPolicy.customCodeLabel },
              ]}
            />
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <Segmented<AssetsSubview>
            ariaLabel={isId ? "Kategori Bank Aset" : "Asset Bank Section"}
            value={subview}
            onChange={setSubview}
            testIdPrefix="assets-subview"
            options={[
              {
                value: "characters",
                label: isId ? "Karakter & 64 Gerak" : "Characters & 64 Motions",
              },
              {
                value: "props",
                label: isId
                  ? `Aset 3D Lokal (${formattedOfflinePropsCount})`
                  : `Local 3D Props (${formattedOfflinePropsCount})`,
              },
              {
                value: "sand3d",
                label: isId ? "Sand3D Vault -> Bank Lokal" : "Sand3D Vault -> Save Bank",
              },
            ]}
          />

          <span
            className={`ms-badge ${effectivePolicy === "custom_code" ? "is-warning" : "is-primary"}`}
            data-testid="asset-policy-hint-badge"
          >
            {effectivePolicy === "local_only"
              ? tPolicy.localOnlyDesc
              : effectivePolicy === "custom_code"
                ? tPolicy.customCodeWarn
                : tPolicy.smartHybridDesc}
          </span>
        </div>
      </div>

      {/* Responsive Split: Catalog Grid (Left) + Single-Context 60fps 3D Audition Stage (Right) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))",
          gap: 16,
          alignItems: "start",
        }}
      >
        {/* LEFT PANE: Fast Lightweight HTML Catalog Cards (`0` multi-canvas WebGL pressure) */}
        <section className="ms-panel" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}>
          {subview === "characters" ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}>
                  <TextField
                    compact
                    value={motionSearch}
                    onChange={(e) => setMotionSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari gerak atau kata kerja (mis. ketik, minum, tertawa, lompat)..."
                        : "Search motion or verb (e.g. typing, drink, laugh, jump)..."
                    }
                    testId="motion-search-input"
                  />
                </div>
                <span className="ms-badge is-primary">
                  {filteredCharacterMotions.length} / 64
                </span>
              </div>

              <div className="ms-quick-chips">
                <button
                  type="button"
                  className={`ms-chip ${motionCat === "all" ? "is-active" : ""}`}
                  onClick={() => setMotionCat("all")}
                  data-testid="motion-cat-all"
                >
                  <span>{isId ? "Semua (64)" : "All (64)"}</span>
                </button>
                {CHARACTER_MOTION_CATEGORIES.map((cat) => {
                  const count = CHARACTER_MOTION_PRESETS.filter((p) => p.category === cat.id).length;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      className={`ms-chip ${motionCat === cat.id ? "is-active" : ""}`}
                      onClick={() => setMotionCat(cat.id)}
                      data-testid={`motion-cat-${cat.id}`}
                    >
                      <span>
                        {isId ? cat.titleId : cat.titleEn} ({count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 185px), 1fr))",
                  gap: 8,
                }}
              >
                {filteredCharacterMotions.map((preset) => {
                  const active = preset.id === selectedClipId;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`ms-entity-row ${active ? "is-active" : ""}`}
                      style={{
                        flexDirection: "column",
                        alignItems: "flex-start",
                        padding: "9px 11px",
                        gap: 4,
                      }}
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
                        <strong style={{ fontSize: 12.5, textAlign: "left" }}>
                          {isId ? preset.titleId : preset.titleEn}
                        </strong>
                        {active ? <Check size={12} /> : null}
                      </div>
                      <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                        <span className="ms-mono ms-help">{preset.id}</span>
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
            </>
          ) : null}

          {subview === "props" ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}>
                  <TextField
                    compact
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari aset 3D lokal (mis. sofa, kompor, tas, mercusuar, sepeda)..."
                        : "Search local 3D props (e.g. sofa, stove, backpack, lighthouse)..."
                    }
                    testId="local-prop-search-input"
                  />
                </div>
                <span className="ms-badge is-primary">
                  {filteredLocalProps.length} {isId ? "aset" : "props"}
                </span>
              </div>

              <div className="ms-quick-chips">
                {(
                  [
                    {
                      id: "all" as const,
                      en: `All (${(allLocalProps.length + (sand3dPackStats?.totalAssets ?? 0)).toLocaleString()})`,
                      idLabel: `Semua (${(allLocalProps.length + (sand3dPackStats?.totalAssets ?? 0)).toLocaleString("id-ID")})`,
                    },
                    {
                      id: "local_bank" as const,
                      en: `Saved Bank (${localAssetBank.length})`,
                      idLabel: `Simpanan (${localAssetBank.length})`,
                    },
                    ...(sand3dPackStats && sand3dPackStats.totalAssets > 0
                      ? [
                          {
                            id: "sand3d_shard" as const,
                            en: `Sand3D Vault (${sand3dPackStats.totalAssets.toLocaleString()} · ${sand3dPackStats.shardCount} packs)`,
                            idLabel: `Vault Sand3D (${sand3dPackStats.totalAssets.toLocaleString("id-ID")} · ${sand3dPackStats.shardCount} paket)`,
                          },
                        ]
                      : []),
                    { id: "furniture" as const, en: "Furniture", idLabel: "Perabot" },
                    { id: "artifact" as const, en: "Everyday", idLabel: "Sehari-hari" },
                    { id: "street" as const, en: "Street & City", idLabel: "Jalan & Kota" },
                    { id: "nature" as const, en: "Nature", idLabel: "Alam" },
                    { id: "vehicle" as const, en: "Vehicle", idLabel: "Kendaraan" },
                    { id: "laboratory" as const, en: "Science", idLabel: "Sains" },
                  ]
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    className={`ms-chip ${propFilter === pill.id ? "is-active" : ""}`}
                    onClick={() => setPropFilter(pill.id)}
                    data-testid={`prop-filter-${pill.id}`}
                  >
                    <span>{isId ? pill.idLabel : pill.en}</span>
                  </button>
                ))}
              </div>

              {filteredLocalProps.length === 0 ? (
                <EmptyState
                  title={
                    propFilter === "local_bank"
                      ? isId
                        ? "Belum ada aset Sand3D yang disimpan ke Bank Lokal"
                        : "No Sand3D assets pinned to Local Bank yet"
                      : isId
                        ? "Tidak ada aset yang cocok"
                        : "No matching local 3D props"
                  }
                  description={
                    propFilter === "local_bank"
                      ? isId
                        ? "Buka tab 'Sand3D Vault -> Bank Lokal' untuk menyematkan aset menjadi salinan .glb kustom di ruang kerjamu."
                        : "Switch to 'Sand3D Vault -> Save Bank' to pin any vault object as a customizable .glb in your workspace."
                      : isId
                        ? "Coba kata kunci lain atau cari di Sand3D Vault."
                        : "Try another keyword or search the Sand3D Vault."
                  }
                  action={
                    propFilter === "local_bank" ? (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setSubview("sand3d")}
                      >
                        <BookmarkPlus size={14} />
                        <span>{isId ? "Jelajahi Sand3D Vault" : "Browse Sand3D Vault"}</span>
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 190px), 1fr))",
                    gap: 8,
                  }}
                >
                  {filteredLocalProps.map((prop) => {
                    const active = prop.id === selectedPropAssetId;
                    const isPinned = prop.sourceOrigin === "local_bank";
                    const isShard = prop.sourceOrigin === "sand3d_shard";
                    const isBundledSand3d = prop.id.startsWith("sand3d-");
                    return (
                      <button
                        key={prop.id}
                        type="button"
                        className={`ms-entity-row ${active ? "is-active" : ""}`}
                        style={{
                          flexDirection: "column",
                          alignItems: "flex-start",
                          padding: "10px 11px",
                          gap: 5,
                        }}
                        onClick={() => {
                          setSelectedPropAssetId(prop.id);
                          setJointOverrides({});
                        }}
                        data-testid={`prop-bank-card-${prop.id}`}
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
                          <strong style={{ fontSize: 12.5, textAlign: "left" }}>
                            {isId ? prop.titleId : prop.titleEn}
                          </strong>
                          <Box size={12} />
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          <span
                            className={`ms-badge ${isPinned ? "is-success" : isShard || isBundledSand3d ? "is-primary" : ""}`}
                            style={{ fontSize: 10 }}
                          >
                            {isPinned
                              ? isId
                                ? "Simpanan Lokal"
                                : "Pinned Local"
                              : isShard
                                ? isId
                                  ? "Shard Offline"
                                  : "Offline Shard"
                                : isBundledSand3d
                                  ? "Sand3D Offline"
                                  : "Offline .glb"}
                          </span>
                          <span className="ms-mono ms-help" style={{ fontSize: 10.5 }}>
                            {prop.dimensions[0].toFixed(1)}×{prop.dimensions[1].toFixed(1)}m
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}

          {subview === "sand3d" ? (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runHubSearch(hubQuery, hubArticulatedOnly);
                }}
                style={{ display: "flex", alignItems: "center", gap: 8 }}
              >
                <div style={{ flex: "1 1 0" }}>
                  <TextField
                    compact
                    value={hubQuery}
                    onChange={(e) => setHubQuery(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari di 100.000+ aset Sand3D CC-BY-4.0 (Inggris: violin, piano, robot)..."
                        : "Search 100,000+ CC-BY-4.0 Sand3D assets (e.g. violin, piano, robot)..."
                    }
                    testId="assets-hub-search-input"
                  />
                </div>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={hubSearching}
                  data-testid="assets-hub-search-btn"
                >
                  <Search size={13} />
                  <span>{hubSearching ? "..." : isId ? "Cari" : "Search"}</span>
                </Button>
              </form>

              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  flexWrap: "wrap",
                }}
              >
                <div className="ms-quick-chips">
                  {SAND3D_SHOWCASE_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className={`ms-chip ${hubQuery === chip ? "is-active" : ""}`}
                      onClick={() => {
                        setHubQuery(chip);
                        void runHubSearch(chip, hubArticulatedOnly);
                      }}
                    >
                      <Sparkles size={10} />
                      <span>{chip}</span>
                    </button>
                  ))}
                </div>

                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span className="ms-help">{isId ? "Berengsel saja" : "Articulated"}</span>
                  <Switch
                    checked={hubArticulatedOnly}
                    ariaLabel="Articulated only"
                    onChange={(val) => {
                      setHubArticulatedOnly(val);
                      void runHubSearch(hubQuery, val);
                    }}
                  />
                </div>
              </div>

              {hubHits.length === 0 ? (
                <EmptyState
                  title={
                    hubSearching
                      ? isId
                        ? "Mencari di Sand3D Vault..."
                        : "Searching Sand3D Vault..."
                      : isId
                        ? "Tidak ada hasil yang cocok di Vault"
                        : "No matching results in Vault"
                  }
                  description={
                    isId
                      ? `Tenang — ${allLocalProps.length} aset .glb lokal di tab 'Aset 3D Lokal' selalu siap 100% tanpa internet.`
                      : `All ${allLocalProps.length} offline .glb props in 'Local 3D Props' remain 100% ready without internet.`
                  }
                />
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {hubHits.map((hit) => {
                    const key = `${hit.dataset}:${hit.entryId}`;
                    const busy = busyHubKey === key;
                    return (
                      <div
                        key={key}
                        className="ms-panel"
                        style={{
                          padding: 11,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap",
                        }}
                        data-testid={`hub-hit-card-${hit.entryId}`}
                      >
                        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                          <strong style={{ fontSize: 13 }}>{hit.title}</strong>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                            <span className="ms-badge">{hit.dataset.replace("sand3d-", "")}</span>
                            <span className="ms-badge is-success">CC-BY-4.0</span>
                            {hit.nJoints > 0 ? (
                              <span className="ms-badge is-primary">
                                {hit.nJoints} {isId ? "sendi" : "joints"}
                              </span>
                            ) : null}
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <Button
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handlePreviewSand3dHit(hit)}
                          >
                            <Play size={12} />
                            <span>{isId ? "Uji 3D" : "Preview 3D"}</span>
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={busy}
                            onClick={() => void handlePinHitToLocalBank(hit)}
                            data-testid={`pin-hub-hit-${hit.entryId}`}
                          >
                            <BookmarkPlus size={13} />
                            <span>{isId ? "Simpan Lokal" : "Save Local"}</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : null}
        </section>

        {/* RIGHT PANE: Single-Context 60fps Interactive 3D Audition Stage */}
        <aside
          className="ms-panel ms-audition-sticky-pane"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
          data-testid="audition-stage-card"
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
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <User size={14} />
              <strong style={{ fontSize: 14 }}>
                {subview === "characters"
                  ? isId
                    ? activePresetMeta.titleId
                    : activePresetMeta.titleEn
                  : subview === "sand3d" && selectedHubHit
                    ? selectedHubHit.title
                    : activeSelectedCatalogProp
                      ? isId
                        ? activeSelectedCatalogProp.titleId
                        : activeSelectedCatalogProp.titleEn
                      : "3D Audition"}
              </strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <IconButton
                ariaLabel={auditionPlaying ? "Pause 3D audition" : "Play 3D audition"}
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

          {/* Interactive Single-WebGL-Context Viewport */}
          <div
            style={{
              position: "relative",
              width: "100%",
              aspectRatio: "4 / 3",
              borderRadius: 12,
              overflow: "hidden",
              border: "1px solid var(--mds-line, rgba(148,163,184,0.24))",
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
              data-audition-prop={activeAuditionPropId}
              data-audition-seated={String(auditionSeated)}
            />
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
              {isId ? "Geser untuk putar 360° · 60fps" : "Drag to orbit 360° · 60fps"}
            </span>
          </div>

          {/* Context-Specific Audition Controls */}
          {subview === "characters" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 150px), 1fr))",
                  gap: 8,
                }}
              >
                <Segmented<CastRigStyle>
                  ariaLabel="Character Rig Style"
                  value={auditionRigStyle}
                  onChange={setAuditionRigStyle}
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
                    { value: "seated", label: isId ? "Duduk Kursi" : "Seated" },
                  ]}
                />
              </div>

              <Collapsible
                title={isId ? "Gaya Visual & Aksesoris Uji" : "Preview Style & Accessory"}
                testId="audition-char-options-collapsible"
              >
                <PropertyRow label={isId ? "Gaya" : "Style"}>
                  <Select
                    compact
                    ariaLabel="Preview StylePack"
                    value={auditionStyleId}
                    onChange={setAuditionStyleId}
                    options={[
                      { value: "cinema-3d", label: "Tactical 3D Cinema" },
                      { value: "illustrated-2d", label: "Illustrated 2.5D" },
                      { value: "ink-storybook", label: "Ink Storybook" },
                      { value: "pixel-diorama", label: "Pixel-3D Diorama" },
                      { value: "whitebox-lab", label: "Whitebox Lab" },
                    ]}
                  />
                </PropertyRow>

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
                    <span>{isId ? "Pakai di Dialog Ini" : "Apply to Beat"}</span>
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {/* Universal 16 Object Motion Formulas (6 Idle Loops + 10 Physical Actions) */}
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

              <div className="ms-field">
                <span className="ms-eyebrow">
                  {isId ? "Uji 10 Rumus Gerak Objek (0 Token)" : "Test 10 Object Action Formulas (0 Tokens)"}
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

              {activePropTemplateJoints.length > 0 ? (
                <Collapsible
                  title={
                    isId
                      ? `Sendi Mekanis Aset (${activePropTemplateJoints.length})`
                      : `Articulated Asset Joints (${activePropTemplateJoints.length})`
                  }
                  defaultOpen
                  testId="audition-joints-collapsible"
                >
                  {activePropTemplateJoints.map((j) => (
                    <Slider
                      key={j.id}
                      label={j.id}
                      min={Number(j.min.toFixed(2))}
                      max={Number(j.max.toFixed(2))}
                      step={0.02}
                      defaultValue={j.initial}
                      value={jointOverrides[j.id] ?? j.initial}
                      onChange={(val) =>
                        setJointOverrides((prev) => ({ ...prev, [j.id]: val }))
                      }
                      onCommit={(val) =>
                        setJointOverrides((prev) => ({ ...prev, [j.id]: val }))
                      }
                    />
                  ))}
                </Collapsible>
              ) : null}

              {subview === "props" && activePropTemplateParts.length > 1 ? (
                <Collapsible
                  title={
                    isId
                      ? `Bagian Aset & Pasang Sendi (${activePropTemplateParts.length})`
                      : `Asset Sub-Parts & Rig Joint (${activePropTemplateParts.length})`
                  }
                  testId="audition-subparts-collapsible"
                >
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
                                  sourceAssetId: activeAuditionPropId,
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
                </Collapsible>
              ) : null}

              {subview === "props" && activeSelectedCatalogProp ? (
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
                    <span className="ms-mono ms-help">
                      {activeSelectedCatalogProp.license}
                    </span>
                  )}

                  {scene ? (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        void handleAddCatalogPropToActiveScene(activeSelectedCatalogProp.id)
                      }
                      data-testid="audition-add-prop-btn"
                    >
                      <Plus size={14} />
                      <span>{isId ? "Tambah ke Adegan Aktif" : "Add to Active Scene"}</span>
                    </Button>
                  ) : null}
                </div>
              ) : null}

              {subview === "sand3d" && selectedHubHit ? (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 8 }}>
                  <Button
                    variant="primary"
                    size="sm"
                    disabled={busyHubKey !== null}
                    onClick={() => void handlePinHitToLocalBank(selectedHubHit)}
                    data-testid="audition-pin-bank-btn"
                  >
                    <BookmarkPlus size={14} />
                    <span>
                      {isId ? "Simpan Permanen ke Bank Lokal" : "Save Permanently to Local Bank"}
                    </span>
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
