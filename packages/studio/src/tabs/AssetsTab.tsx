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
import {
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
  Box,
  Check,
  ChevronDown,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { studioGetJson } from "../security/studioRpcClient.js";
import { useStudioStore } from "../store/studioStore.js";
import { hydrateSingleLocalBankAsset } from "../viewport/sand3dClientHydrator.js";

type AssetsSubview = "props" | "characters";
type PropSourceScope = "all" | "builtin_and_saved" | Sand3dVaultDomainId;

const PAGE_SIZE = 60;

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
  const promotePartToJointInLocalBank = useStudioStore((s) => s.promotePartToJointInLocalBank);
  const removeLocalBankAsset = useStudioStore((s) => s.removeLocalBankAsset);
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

  // --- Character Motions ---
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

  // --- Shared 60fps 3D Preview Stage ---
  const [auditionIdleMotion, setAuditionIdleMotion] = useState<ObjectIdleMotion>("none");
  const [auditionActionMotion, setAuditionActionMotion] = useState<ObjectActionMotion | null>(null);
  const [actionTriggerClockSec, setActionTriggerClockSec] = useState(0);
  const [jointOverrides, setJointOverrides] = useState<Record<string, number>>({});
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

  const builtInAndSavedProps = useMemo(() => {
    void localAssetBank;
    void sand3dHydrationTick;
    return getAllAvailableCatalogProps().filter((p) => p.sourceOrigin !== "sand3d_shard");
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
          return [...prev, ...more.filter((x) => !existing.has(x.id))];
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
        ? Math.max(displayedProps.length, filteredBuiltInProps.length + vaultTotalMatches - overlapVaultCount)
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
    if (subview !== "props" || !activeSelectedCatalogProp) return;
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
  }, [subview, activeSelectedCatalogProp, bumpSand3dHydrationTick]);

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

  const activePresetMeta =
    CHARACTER_MOTION_PRESETS.find((p) => p.id === selectedClipId) ?? CHARACTER_MOTION_PRESETS[0]!;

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
    activeAuditionPropId: selectedPropAssetId,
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
    activeAuditionPropId: selectedPropAssetId,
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
    keyLight.shadow.camera.left = -2.4;
    keyLight.shadow.camera.right = 2.4;
    keyLight.shadow.camera.top = 2.4;
    keyLight.shadow.camera.bottom = -2.4;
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
          propFrontYawRad + motionDelta.rotRadOffset[1],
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
    setAuditionActionMotion(motionId);
    setActionTriggerClockSec(clockSecRef.current);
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
    // Ensure GLB is warm-baked before staging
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
            explode01: 0,
          },
        ],
      },
    ];

    if (auditionActionMotion && scene.beats.length > 0) {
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
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }} data-testid="panel-assets">
      <div
        className="ms-panel"
        style={{
          padding: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 750 }}>
            {isId ? "Pustaka Aset & Gerak Lokal" : "Local 3D Asset & Motion Library"}
          </h2>
          <p className="ms-help" style={{ margin: 0 }}>
            {isId
              ? `${totalUnifiedLocalAssets.toLocaleString("id-ID")} objek 3D berdaulat di lokal (12 kategori) + ${CHARACTER_MOTION_PRESETS.length} preset gerak karakter — 100% siap offline.`
              : `${totalUnifiedLocalAssets.toLocaleString()} sovereign local 3D objects across 12 categories + ${CHARACTER_MOTION_PRESETS.length} character motions — 100% offline-ready.`}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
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

          <Segmented<AssetsSubview>
            ariaLabel="Asset Library Category"
            value={subview}
            onChange={setSubview}
            testIdPrefix="assets-subview"
            options={[
              {
                value: "props",
                label: isId
                  ? `Objek 3D (${totalUnifiedLocalAssets.toLocaleString("id-ID")})`
                  : `3D Objects (${totalUnifiedLocalAssets.toLocaleString()})`,
              },
              {
                value: "characters",
                label: isId
                  ? `Gerak Karakter (${CHARACTER_MOTION_PRESETS.length})`
                  : `Character Motions (${CHARACTER_MOTION_PRESETS.length})`,
              },
            ]}
          />
        </div>
      </div>

      <div className="ms-assets-split-grid">
        {/* LEFT PANE: Unified Paginated Catalog Browser */}
        <section
          className="ms-panel"
          style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12 }}
        >
          {subview === "props" ? (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 220px" }}>
                  <TextField
                    compact
                    value={propSearch}
                    onChange={(e) => setPropSearch(e.target.value)}
                    placeholder={
                      isId
                        ? "Cari aset 3D lokal (mis. washing machine, espresso, tree, sofa, telescope)..."
                        : "Search local 3D assets (e.g. washing machine, espresso, tree, sofa, telescope)..."
                    }
                    testId="local-prop-search-input"
                  />
                </div>

                <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                  <span className="ms-help">{isId ? "Berengsel" : "Articulated"}</span>
                  <Switch
                    checked={articulatedOnly}
                    ariaLabel={isId ? "Hanya objek berengsel" : "Articulated assets only"}
                    onChange={setArticulatedOnly}
                    testId="prop-articulated-switch"
                  />
                </div>

                <span className="ms-badge is-primary" data-testid="prop-total-count-badge">
                  {displayedProps.length > 0
                    ? isId
                      ? `1–${displayedProps.length.toLocaleString("id-ID")} dari ${totalMatchingPropsCount.toLocaleString("id-ID")}`
                      : `1–${displayedProps.length.toLocaleString()} of ${totalMatchingPropsCount.toLocaleString()}`
                    : `0`}
                </span>
              </div>

              <div className="ms-quick-chips">
                <button
                  type="button"
                  className={`ms-chip ${propScope === "all" ? "is-active" : ""}`}
                  onClick={() => setPropScope("all")}
                  data-testid="prop-filter-all"
                >
                  <span>
                    {isId
                      ? `Semua (${totalUnifiedLocalAssets.toLocaleString("id-ID")})`
                      : `All (${totalUnifiedLocalAssets.toLocaleString()})`}
                  </span>
                </button>

                <button
                  type="button"
                  className={`ms-chip ${propScope === "builtin_and_saved" ? "is-active" : ""}`}
                  onClick={() => setPropScope("builtin_and_saved")}
                  data-testid="prop-filter-builtin"
                >
                  <span>
                    {isId
                      ? `Bawaan & Simpanan (${builtInAndSavedProps.length})`
                      : `Built-in & Saved (${builtInAndSavedProps.length})`}
                  </span>
                </button>

                {SAND3D_VAULT_DOMAINS.map((dom) => {
                  const domStat = sand3dPackStats?.domains?.find((d) => d.domain === dom.id);
                  const count = domStat?.assetCount ?? 0;
                  if (count === 0 && (sand3dPackStats?.totalAssets ?? 0) === 0) return null;
                  return (
                    <button
                      key={dom.id}
                      type="button"
                      className={`ms-chip ${propScope === dom.id ? "is-active" : ""}`}
                      onClick={() => setPropScope(dom.id)}
                      data-testid={`prop-filter-${dom.id}`}
                    >
                      <span>
                        {isId ? dom.titleId : dom.titleEn}
                        {count > 0
                          ? ` (${isId ? count.toLocaleString("id-ID") : count.toLocaleString()})`
                          : ""}
                      </span>
                    </button>
                  );
                })}
              </div>

              {displayedProps.length === 0 ? (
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
                      ? "Coba kata kunci lain (mis. tree, rock, lamp, cabinet, violin) atau matikan filter Berengsel."
                      : "Try another keyword (e.g. tree, rock, lamp, cabinet, violin) or turn off Articulated filter."
                  }
                />
              ) : (
                <>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 190px), 1fr))",
                      gap: 8,
                    }}
                  >
                    {displayedProps.map((prop) => {
                      const active = prop.id === selectedPropAssetId;
                      const isPinned = prop.sourceOrigin === "local_bank";
                      const jointCount = prop.nJoints ?? prop.joints?.length ?? 0;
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
                            <strong
                              style={{
                                fontSize: 12.5,
                                textAlign: "left",
                                overflow: "hidden",
                                textOverflow: "ellipsis",
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                              }}
                            >
                              {isId ? prop.titleId : prop.titleEn}
                            </strong>
                            <Box size={12} style={{ flexShrink: 0 }} />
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
                                {jointCount} {isId ? "sendi" : "joints"}
                              </span>
                            ) : null}
                            <span
                              className={`ms-badge ${isPinned ? "is-success" : ""}`}
                              style={{ fontSize: 10 }}
                            >
                              {isPinned
                                ? isId
                                  ? "Simpanan"
                                  : "Saved"
                                : prop.isBaked === false
                                  ? "DNA Offline"
                                  : "GLB Offline"}
                            </span>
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
                        paddingTop: 6,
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
              )}
            </>
          ) : (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div style={{ flex: "1 1 200px" }}>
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

              <div className="ms-quick-chips">
                <button
                  type="button"
                  className={`ms-chip ${motionCat === "all" ? "is-active" : ""}`}
                  onClick={() => setMotionCat("all")}
                  data-testid="motion-cat-all"
                >
                  <span>{isId ? "Semua" : "All"}</span>
                </button>
                {CHARACTER_MOTION_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`ms-chip ${motionCat === cat.id ? "is-active" : ""}`}
                    onClick={() => setMotionCat(cat.id)}
                    data-testid={`motion-cat-${cat.id}`}
                  >
                    <span>{isId ? cat.titleId : cat.titleEn}</span>
                  </button>
                ))}
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 175px), 1fr))",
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
          )}
        </section>

        {/* RIGHT PANE: Single-Context 60fps Interactive 3D Preview Stage */}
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
            <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
              {subview === "characters" ? <User size={14} /> : <Box size={14} />}
              <strong
                style={{
                  fontSize: 14,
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
                    ? isId
                      ? activeSelectedCatalogProp.titleId
                      : activeSelectedCatalogProp.titleEn
                    : "3D Preview"}
              </strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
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

            {hydratingPropId === selectedPropAssetId ? (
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
                <span>
                  {isId ? "Menyiapkan model 3D lokal..." : "Compiling local 3D model..."}
                </span>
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
              {isId ? "Geser putar 360° · 60fps" : "Drag to orbit 360° · 60fps"}
            </span>
          </div>

          {subview === "props" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {scene && activeSelectedCatalogProp ? (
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
                          ? "Ganti Objek di Panggung"
                          : "Replace Stage Object"
                        : isId
                          ? "Pakai di Adegan Aktif"
                          : "Add to Active Scene"}
                    </span>
                  </Button>
                </div>
              ) : null}

              {activePropTemplateJoints.length > 0 ? (
                <Collapsible
                  title={
                    isId
                      ? `Uji Engsel & Bukaan (${activePropTemplateJoints.length})`
                      : `Test Articulated Joints (${activePropTemplateJoints.length})`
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

              <Collapsible
                title={
                  isId
                    ? "Lanjutan (Gerak Objek & Rakit Sendi Kustom)"
                    : "Advanced (Object Motions & Custom Joint Rigging)"
                }
                testId="audition-advanced-prop-collapsible"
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

                {activePropTemplateParts.length > 1 ? (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                      maxHeight: 156,
                      overflowY: "auto",
                      paddingTop: 4,
                    }}
                  >
                    {activePropTemplateParts.slice(0, 20).map((partName) => {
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
              </Collapsible>
            </div>
          ) : (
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
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
