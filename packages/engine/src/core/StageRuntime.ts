import {
  findCatalogProp,
  findCharacterMotionPreset,
  findMotionClipById,
  isHumanoidAssetMetadata,
  matchUniversalCatalogArchetype,
} from "@mehan-studio/assets-core";
import {
  type DecodedTakeBuffer,
  type EpisodeWordMap,
  type FaceExpression,
  type PropSpec,
  type PropVfxKind,
  type ResolvedStorySceneAct,
  resolveActiveSceneActAtTime,
  resolveEffectiveSceneActs,
  resolveTimeAnchor,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";
import type { BeatModuleDefinition, PropModuleDefinition } from "@mehan-studio/sdk-sandbox";
import {
  defaultStyleRegistry,
  type LightingRigResult,
  type LightMood,
  type StylePackRegistry,
  type StyleQualityTier,
} from "@mehan-studio/styles";
import * as THREE from "three";
import { batchRigidMeshes } from "./StaticBatcher.js";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { evaluateCameraAt } from "../camera/CameraSolver.js";
import {
  type ActivePropVfxCue,
  evaluateMechanicalVibrationOffset,
  PropMicroVfxSystem,
} from "../fx/PropMicroVfx.js";
import { StageAtmosphereFx } from "../fx/StageAtmosphereFx.js";
import {
  type CaptionPillChunk,
  computeCaptionChunks,
  getCanvasSafeZoneSpec,
  type ResolvedHudOverlayItem,
  type ResolvedInfographicHudItem,
  renderHudCanvasAt,
} from "../hud/CaptionHudLayer.js";
import {
  type BrandOverlaySpec,
  presetAnchorY,
  presetDisplayText,
  presetFontCss,
  presetFontPx,
} from "../hud/BrandOverlay.js";
import { DisposablePool } from "../math/DeterministicRng.js";
import {
  evaluateMotionClipsAt,
  type ScheduledMotionClipAction,
} from "../math/MotionClipEvaluator.js";
import {
  evaluateObjectMotionsAt,
  type ScheduledObjectActionMotion,
} from "../math/ObjectMotionEvaluator.js";
import { evaluateVehicleChugBounce } from "../math/SpringBounceKinematics.js";
import {
  type NamedSocketSpec,
  type SolvedSceneLayout,
  solveActPlacements,
} from "../placement/SocketSolver.js";
import { type PostRenderOptions, StylePostProcessor } from "../post/StylePostProcessor.js";
import { addMotivatedPracticals, applyGroundTint, applyWetGround, applyLightPlanToRig } from "../lighting/LightPlanApplier.js";
import { applySurfaceDetail } from "../materials/StylizedPbrTextures.js";
import { CustomGlbActorRig, type StageCastActor } from "../rig/CustomGlbActorRig.js";
import { applyRetargetedCharacterPresetToGlb } from "../rig/HumanoidRigRetargeter.js";
import { MehanRig } from "../rig/MehanRig.js";
import {
  createSandboxContext,
  type MountedCustomBeat,
  type MountedCustomProp,
} from "../sandbox/CustomHost.js";
import { TakePlayer } from "../takes/TakePlayer.js";
import { evaluateClayDropAt } from "../transitions/ClayDrop.js";
import {
  type ArticulatedGlbInstance,
  type ArticulatedJointSpec,
  type PropXrayBoundsConfig,
  type PropXrayConfig,
  applyObjectCutawayPlane,
  getOrParseCatalogGlbTemplate,
  hasRegisteredGlbAsset,
  externalPropAsset,
} from "../world/ArticulatedGlb.js";
import { InfiniteHorizonDome } from "../world/InfiniteHorizonDome.js";
import {
  type BuiltCatalogProp,
  buildCatalogPropObject,
  buildEnvironmentWorld,
} from "../world/KitbashCore.js";
import { buildSurfaceDecal3D } from "../world/StorybookPrimitives.js";
import { CrowdSystem } from "../fx/CrowdSystem.js";
import { EmoteBubbles, type EmoteKind, ObjectFace, type ObjectFaceExpression } from "../fx/ObjectFaces.js";

export interface StageInitOptions {
  canvas: HTMLCanvasElement;
  quality?: StyleQualityTier;
  styleRegistry?: StylePackRegistry;
}

export interface LoadEpisodeOptions {
  scene: SceneDocumentV1;
  wordMap: EpisodeWordMap;
  customProps?: ReadonlyMap<string, PropModuleDefinition>;
  customBeats?: ReadonlyMap<string, BeatModuleDefinition>;
  bakedTracks?: ReadonlyMap<string, DecodedTakeBuffer>;
  /**
   * Optional per-frame RMS amplitude lookup `[0, 1]` for accurate speaker lip motion.
   */
  speechRmsAt?: (timeSec: number, beatId: string) => number;
}

export interface StageMemoryStats {
  geometries: number;
  textures: number;
  programs: number;
}

/** The film without prop placements, the camera track or locks: what a placement edit may change. */
function withoutPlacements(scene: SceneDocumentV1): unknown {
  const stripProps = (props: readonly { placement: unknown }[] | undefined) =>
    props?.map((p) => ({ ...p, placement: null }));
  return {
    ...scene,
    cameraTrack: null,
    userLockedPaths: null,
    props: stripProps(scene.props),
    scenes: scene.scenes?.map((sc) => ({ ...sc, props: stripProps(sc.props) })),
  };
}

interface MountedActStage {
  act: ResolvedStorySceneAct;
  group: THREE.Group;
  lightingRig: LightingRigResult;
  /** Fog from the act's light plan (weather and time aware), overriding the pack's fog. */
  planFog?: THREE.FogExp2;
  shadowLight?: THREE.DirectionalLight;
  /** The rig's lights built to cast shadows (normally just the key). */
  shadowCasters: THREE.Light[];
  baseShadowOffset?: THREE.Vector3;
  wallBoxes: THREE.Box3[];
  updateEnvironmentAt?: (timeSec: number) => void;
  catalogProps: Map<string, BuiltCatalogProp>;
  customProps: MountedCustomProp[];
  customSocketsMap: Map<string, Record<string, NamedSocketSpec>>;
  baseLayoutAtZero: SolvedSceneLayout;
  hasWalkTo: boolean;
  atmosphereFx: StageAtmosphereFx;
  microVfx: PropMicroVfxSystem;
  crowds: CrowdSystem;
  faces: Array<{ propId: string; face: ObjectFace; speakerId?: string; expression: ObjectFaceExpression }>;
  emotes: EmoteBubbles;
  horizonDome?: InfiniteHorizonDome;
}

function createSharedContactShadowTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const ny = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1)) * 2 - 1;
      const r2 = Math.min(1, nx * nx + ny * ny);
      const falloff = Math.pow(1 - r2, 2.15);
      const idx = (y * size + x) * 4;
      data[idx] = 10;
      data[idx + 1] = 14;
      data[idx + 2] = 20;
      data[idx + 3] = Math.round(falloff * 138);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

function createProceduralStudioEnvTarget(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  // Pure mathematical 64x32 equirectangular Studio Softbox dome (0 BufferGeometries leaked!)
  const w = 64;
  const h = 32;
  const data = new Uint8Array(w * h * 4);

  for (let y = 0; y < h; y += 1) {
    const v = y / (h - 1); // 0 = bottom nadir, 1 = top zenith
    for (let x = 0; x < w; x += 1) {
      const u = x / w;
      const theta = u * Math.PI * 2;

      // Sky-to-floor studio base gradient
      let r = 0.22 + 0.48 * v;
      let g = 0.25 + 0.52 * v;
      let b = 0.30 + 0.58 * v;

      // Warm key softbox panel (upper front-right)
      const keySpot = Math.max(0, Math.cos(theta - 0.85)) * Math.max(0, Math.sin(v * Math.PI));
      const keyPow = Math.pow(keySpot, 5);
      r += keyPow * 1.45;
      g += keyPow * 1.28;
      b += keyPow * 1.02;

      // Crisp cyan-white rim bounce panel (upper back-left)
      const rimSpot = Math.max(0, Math.cos(theta - 3.95)) * Math.max(0, Math.sin(v * Math.PI));
      const rimPow = Math.pow(rimSpot, 6);
      r += rimPow * 0.82;
      g += rimPow * 1.15;
      b += rimPow * 1.48;

      // Overhead softbox zenith strip
      if (v > 0.78) {
        const zen = (v - 0.78) / 0.22;
        r += zen * 0.55;
        g += zen * 0.58;
        b += zen * 0.62;
      }

      const idx = (y * w + x) * 4;
      data[idx] = Math.min(255, Math.round(r * 135));
      data[idx + 1] = Math.min(255, Math.round(g * 135));
      data[idx + 2] = Math.min(255, Math.round(b * 135));
      data[idx + 3] = 255;
    }
  }

  const equirect = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  equirect.magFilter = THREE.LinearFilter;
  equirect.minFilter = THREE.LinearFilter;
  equirect.needsUpdate = true;

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envTarget = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return envTarget;
}

/** Halton low-discrepancy sequence value in [0, 1). */
function halton(index: number, base: number): number {
  let f = 1;
  let r = 0;
  let i = index;
  while (i > 0) {
    f /= base;
    r += f * (i % base);
    i = Math.floor(i / base);
  }
  return r;
}

export class StageRuntime {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene3d = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly registry: StylePackRegistry;

  private readonly hudCanvas: HTMLCanvasElement;
  private readonly hudCtx2d: CanvasRenderingContext2D;
  private readonly postProcessor: StylePostProcessor;
  /** Soft light travelling with the lens (light plan `cameraFill`): close subjects never go black. */
  private readonly eyeLight = new THREE.PointLight(0xfff4e6, 0, 14, 1);
  private subpixelJitter: [number, number] | null = null;
  private finalSubframe: { index: number; count: number } | null = null;
  private readonly studioEnvTarget: THREE.WebGLRenderTarget;
  private readonly contactShadowTex: THREE.DataTexture;
  private readonly skyEnvCache = new Map<string, THREE.WebGLRenderTarget>();
  /** One light probe per act: the set itself, seen from the middle of the stage. */
  private readonly setProbes = new Map<string, THREE.WebGLRenderTarget>();
  private readonly scenePool = new DisposablePool();
  private readonly takePlayer = new TakePlayer();

  private quality: StyleQualityTier;
  private activeLoad: LoadEpisodeOptions | null = null;
  private activeLayout: SolvedSceneLayout | null = null;
  private activeWallBoxes: THREE.Box3[] = [];
  private activeCaptionChunks: CaptionPillChunk[] = [];
  private activeHudOverlays: Array<
    Omit<ResolvedHudOverlayItem, "targetScreenNorm"> & { targetId?: string }
  > = [];
  private activeInfographicWidgets: ResolvedInfographicHudItem[] = [];
  private readonly actStages = new Map<string, MountedActStage>();

  private readonly actors = new Map<string, StageCastActor>();
  private readonly customPropCutaways = new Map<
    string,
    { plane: THREE.Plane; sides: Map<THREE.Material, THREE.Side> }
  >();
  private readonly customBeats: MountedCustomBeat[] = [];
  private currentTimeSec = 0;
  private lastHudStateKey = "";
  private brandOverlay: BrandOverlaySpec | undefined;
  private worldOrbitOverride: {
    position: [number, number, number];
    target: [number, number, number];
    fovDeg?: number;
  } | null = null;

  constructor(options: StageInitOptions) {
    this.canvas = options.canvas;
    this.quality = options.quality ?? "ultra";
    this.registry = options.styleRegistry ?? defaultStyleRegistry;

    const width = this.canvas.width || 1080;
    const height = this.canvas.height || 1920;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      // The canvas only ever receives the post chain's full-screen quad: anti-aliasing happens in
      // the chain (MSAA scene target, FXAA, and sub-frame supersampling in Final renders).
      antialias: false,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // The scene renders into an HDR target, where three.js never tone maps; the post chain owns
    // exposure and the AgX transform.
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.localClippingEnabled = true;
    this.renderer.autoClear = false;

    this.studioEnvTarget = createProceduralStudioEnvTarget(this.renderer);
    this.contactShadowTex = createSharedContactShadowTexture();
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.16, 700);
    this.scene3d.add(this.takePlayer.root);
    this.eyeLight.name = "camera-eye-light";
    this.scene3d.add(this.eyeLight);

    this.hudCanvas = document.createElement("canvas");
    this.hudCanvas.width = width;
    this.hudCanvas.height = height;
    const ctx2d = this.hudCanvas.getContext("2d");
    if (!ctx2d) {
      throw new Error("Failed to acquire 2D context for HUD overlay canvas.");
    }
    this.hudCtx2d = ctx2d;
    this.postProcessor = new StylePostProcessor(
      width,
      height,
      this.hudCanvas,
      this.quality === "ultra" ? 2 : 0,
    );
  }

  loadEpisode(options: LoadEpisodeOptions): void {
    const validatedScene = SceneDocumentV1Schema.parse(options.scene);
    this.activeLoad = { ...options, scene: validatedScene };
    this.resizeToFormat(validatedScene.canvasFormat);
    const retired = this.rebuildSceneGraph();
    try {
      this.renderAt(0);
    } finally {
      retired.disposeAll();
    }
  }

  /**
   * Fast-path 60fps camera track update during interactive orbit gizmo drags without rebuilding 3D geometry.
   */
  updateCameraTrackOnly(cameraTrack: SceneDocumentV1["cameraTrack"]): void {
    if (!this.activeLoad) return;
    this.activeLoad = {
      ...this.activeLoad,
      scene: {
        ...this.activeLoad.scene,
        cameraTrack,
      },
    };
  }

  /**
   * Fast path for moving props (a drag on the floor): when the only difference from the loaded
   * film is where props stand (and the camera track), the layouts are solved again and nothing
   * is rebuilt. Returns false when the edit needs a full `loadEpisode`. The caller still runs a
   * full load once the edits settle, so effects placed from the layout catch up.
   */
  applyPlacementEdit(next: SceneDocumentV1, wordMap: EpisodeWordMap): boolean {
    const load = this.activeLoad;
    if (!load || this.actStages.size === 0) return false;
    if (JSON.stringify(wordMap) !== JSON.stringify(load.wordMap)) return false;
    if (JSON.stringify(withoutPlacements(next)) !== JSON.stringify(withoutPlacements(load.scene))) return false;
    const acts = resolveEffectiveSceneActs(next, wordMap);
    if (acts.length !== this.actStages.size || acts.some((a) => !this.actStages.has(a.id))) return false;
    this.activeLoad = { ...load, scene: next, wordMap };
    for (const act of acts) {
      const stage = this.actStages.get(act.id)!;
      stage.act = act;
      stage.baseLayoutAtZero = solveActPlacements(next, act, 0, new Map(), stage.customSocketsMap);
    }
    return true;
  }

  resizeToFormat(canvasFormat: SceneDocumentV1["canvasFormat"]): void {
    const spec = getCanvasSafeZoneSpec(canvasFormat);
    this.hudCanvas.width = spec.widthPx;
    this.hudCanvas.height = spec.heightPx;
    this.postProcessor.syncHudCanvasDimensions();
    this.resize(spec.widthPx, spec.heightPx);
  }

  /**
   * Resizes the WebGL viewport & render target (e.g. 540x960 Draft preview vs 1080x1920 Export)
   * while keeping `hudCanvas` locked to canonical `canvasFormat` coordinates so captions never clip
   * or trigger WebGL2 immutable `texStorage2D` dimension mismatches.
   */
  resize(widthPx: number, heightPx: number): void {
    this.canvas.width = widthPx;
    this.canvas.height = heightPx;
    this.renderer.setSize(widthPx, heightPx, false);
    this.camera.aspect = widthPx / heightPx;
    this.camera.updateProjectionMatrix();
    this.postProcessor.resize(widthPx, heightPx);
  }

  setStyle(styleId: string, styleParams?: Record<string, string | number | boolean>): void {
    if (!this.activeLoad) return;
    this.activeLoad = {
      ...this.activeLoad,
      scene: {
        ...this.activeLoad.scene,
        styleId,
        styleParams: styleParams ?? this.activeLoad.scene.styleParams,
      },
    };
    const retired = this.rebuildSceneGraph();
    this.renderAt(this.currentTimeSec);
    retired.disposeAll();
  }

  setQuality(quality: StyleQualityTier): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.postProcessor.setMultisampleCount(quality === "ultra" ? 2 : 0);
    if (this.activeLoad) {
      const retired = this.rebuildSceneGraph();
      this.renderAt(this.currentTimeSec);
      retired.disposeAll();
    }
  }

  /**
   * Rebuilds the scene graph and re-renders at `currentTimeSec` after external `sand3d` `.glb`
   * assets finish asynchronous hydration into `ArticulatedGlb`.
   */
  refreshHydratedAssets(): void {
    if (!this.activeLoad) return;
    const retired = this.rebuildSceneGraph();
    this.renderAt(this.currentTimeSec);
    retired.disposeAll();
  }

  seek(timeSec: number): void {
    this.renderAt(timeSec);
  }

  /** Shot identity at a time (act + camera keyframe): a change between two times is a cut. */
  private shotKeyAt(timeSec: number): string {
    if (!this.activeLoad) return "";
    const { scene, wordMap } = this.activeLoad;
    const { activeAct } = resolveActiveSceneActAtTime(scene, wordMap, Math.max(0, timeSec));
    const stage = this.actStages.get(activeAct.id);
    if (!stage) return activeAct.id;
    const pose = evaluateCameraAt({
      scene,
      wordMap,
      layout: stage.baseLayoutAtZero,
      timeSec: Math.max(0, timeSec),
      wallBoxes: stage.wallBoxes,
    });
    return `${activeAct.id}|${pose.activeKeyframeId}`;
  }

  /**
   * Final-quality frame: `subframes` renders spread over the shutter interval (motion blur) with
   * Halton sub-pixel jitter (supersampling), averaged in HDR before one post-process pass.
   * The shutter-centre sample renders last so depth effects, the HUD and grain use the frame's own
   * time. Sub-frames that would fall in another shot (a cut) are held at the centre time instead,
   * so a cut never ghosts two shots together. Deterministic: the same inputs give the same pixels.
   */
  renderFinalFrame(timeSec: number, fps: number, options: { subframes?: number; shutter?: number } = {}): void {
    const count = Math.max(1, Math.min(32, Math.round(options.subframes ?? 8)));
    const shutter = Math.max(0, Math.min(1, options.shutter ?? 0.5));
    if (count === 1) {
      this.renderAt(timeSec);
      return;
    }
    const centre = Math.max(0, timeSec);
    const centreKey = this.shotKeyAt(centre);
    // Offsets across the shutter, ordered so the one nearest the centre renders last.
    const offsets = Array.from({ length: count }, (_, k) => ((k + 0.5) / count - 0.5) * (shutter / fps));
    offsets.sort((a, b) => Math.abs(b) - Math.abs(a));
    offsets[count - 1] = 0;
    // Sub-frames lie within one shutter (under 1/60 s): the shadow map is drawn once per frame,
    // not once per sub-frame (it is the largest pass after the scene itself).
    const shadowMap = this.renderer.shadowMap;
    const shadowAutoUpdate = shadowMap.autoUpdate;
    try {
      for (let k = 0; k < count; k += 1) {
        let t = Math.max(0, centre + offsets[k]!);
        if (t !== centre && this.shotKeyAt(t) !== centreKey) t = centre;
        this.subpixelJitter = [halton(k + 1, 2) - 0.5, halton(k + 1, 3) - 0.5];
        this.finalSubframe = { index: k, count };
        shadowMap.autoUpdate = false;
        shadowMap.needsUpdate = k === 0;
        this.renderAt(t);
      }
    } finally {
      shadowMap.autoUpdate = shadowAutoUpdate;
      this.subpixelJitter = null;
      this.finalSubframe = null;
    }
  }

  /**
   * Enables or clears a free-orbit World-Inspect camera override (for Studio's `World Orbit` toggle).
   */
  setWorldOrbitOverride(
    override: {
      position: [number, number, number];
      target: [number, number, number];
      fovDeg?: number;
    } | null,
  ): void {
    this.worldOrbitOverride = override;
    if (this.activeLoad) {
      this.renderAt(this.currentTimeSec);
    }
  }

  /**
   * Pure deterministic frame renderer: `renderAt(4.5) -> renderAt(16.8) -> renderAt(4.5)`
   * produces 100% byte-identical canvas pixels across all StylePacks and custom beats.
   */
  renderAt(timeSec: number): void {
    if (!this.activeLoad || this.actStages.size === 0) return;
    this.currentTimeSec = Math.max(0, timeSec);
    const { scene, wordMap, speechRmsAt } = this.activeLoad;
    const stylePack = this.registry.get(scene.styleId);

    // 0. Resolve active Multi-Scene Act (`scenes[]` or unified single-scene act) in O(1)
    const { activeAct, actLocalSec, transitionProgress01 } = resolveActiveSceneActAtTime(
      scene,
      wordMap,
      this.currentTimeSec,
    );
    const activeStage =
      this.actStages.get(activeAct.id) ?? this.actStages.values().next().value!;
    this.applyActLook(activeStage, scene.styleId);
    activeStage.updateEnvironmentAt?.(this.currentTimeSec);
    this.activeWallBoxes = activeStage.wallBoxes;
    this.activeLayout = activeStage.hasWalkTo
      ? solveActPlacements(
          scene,
          activeStage.act,
          actLocalSec,
          new Map(),
          activeStage.customSocketsMap,
        )
      : activeStage.baseLayoutAtZero;

    const actProps = activeStage.act.props;
    const useActClayDrop =
      activeStage.act.index === 0 && scene.introTransition === "clay_drop";

    // 1. Evaluate active spoken beat & synthetic/supplied RMS amplitude
    const activeBeat = wordMap.beats.find(
      (b) => this.currentTimeSec >= b.startSec && this.currentTimeSec <= b.endSec,
    );
    const activeWord = activeBeat?.words.find(
      (w) => this.currentTimeSec >= w.startSec && this.currentTimeSec <= w.endSec,
    );

    const defaultRms = activeWord
      ? 0.35 + 0.55 * Math.abs(Math.sin((this.currentTimeSec - activeWord.startSec) * 18.0))
      : 0;
    const rms01 = activeBeat
      ? (speechRmsAt ? speechRmsAt(this.currentTimeSec, activeBeat.beatId) : defaultRms)
      : 0;

    // 2. Evaluate O(1) MSTK binary simulation tracks first so dynamic entities are ready for lookAt, camera & HUD
    const dynamicPositions = this.takePlayer.evaluateAt(this.currentTimeSec);
    const activeMicroVfxCues: ActivePropVfxCue[] = [];
    const propLiveYOffset = new Map<string, number>();

    const evaluateSinglePropAt = (propSpec: PropSpec, propOrderIdx: number): void => {
      const solved = this.activeLayout?.entities.get(propSpec.id);
      if (!solved) return;

      const clay = evaluateClayDropAt(this.currentTimeSec, propOrderIdx, useActClayDrop);

      const builtCat = activeStage.catalogProps.get(propSpec.id);
      const customMounted = activeStage.customProps.find((cp) => cp.id === propSpec.id);
      const targetGroup = builtCat?.root ?? customMounted?.root;
      if (!targetGroup) return;

      const actBeatIdSet =
        scene.scenes.length > 0 ? new Set(activeStage.act.beatIds) : null;
      const jointActionsForProp: Array<{
        joint: string;
        startSec: number;
        durationSec: number;
        target: number;
      }> = [];
      const partActionsForProp: Array<{
        part: string;
        startSec: number;
        durationSec: number;
        rotateDeg?: [number, number, number];
        translate?: [number, number, number];
        scale?: [number, number, number];
        visible?: boolean;
        tintHex?: number;
      }> = [];
      const objectMotionsForProp: ScheduledObjectActionMotion[] = [];
      const scheduledLibraryClips: ScheduledMotionClipAction[] = [];
      const scheduledHumanoidPresets: Array<{ startSec: number; presetId: string }> = [];
      const xrayToggles: Array<{
        startSec: number;
        endSec: number;
        enabled: boolean;
        highlightParts?: readonly string[];
        bounds?: PropXrayBoundsConfig;
      }> = [];
      const vfxActions: Array<{
        startSec: number;
        durationSec: number;
        kind: PropVfxKind;
      }> = [];

      const catEntry = builtCat ? findCatalogProp(builtCat.assetId) : undefined;
      const glbTpl = builtCat ? getOrParseCatalogGlbTemplate(builtCat.assetId) : undefined;
      const templateJoints: ReadonlyMap<string, ArticulatedJointSpec> =
        glbTpl?.joints ?? new Map();
      const isHumanoidProp = isHumanoidAssetMetadata({
        rig: catEntry?.rig,
        jointIds: builtCat?.jointIds ?? catEntry?.joints,
        tags: catEntry?.tags,
      });

      const resolveClipRef = (rawClipId: string) => {
        const foundLib = findMotionClipById(rawClipId);
        if (foundLib) return { kind: "library" as const, clip: foundLib };
        if (rawClipId.startsWith("humanoid:")) {
          return { kind: "humanoid_preset" as const, presetId: rawClipId.slice(9) };
        }
        if (isHumanoidProp && findCharacterMotionPreset(rawClipId)) {
          return { kind: "humanoid_preset" as const, presetId: rawClipId };
        }
        return null;
      };

      for (const beat of scene.beats) {
        if (actBeatIdSet && !actBeatIdSet.has(beat.id)) continue;
        for (const pa of beat.propActions) {
          if (pa.propId !== propSpec.id) continue;
          const startSec = resolveTimeAnchor(pa.at, wordMap).sec;
          const durationSec = Math.max(1e-4, pa.durationSec ?? 0.6);
          if (pa.clip) {
            const resolvedClip = resolveClipRef(pa.clip);
            if (resolvedClip?.kind === "library") {
              scheduledLibraryClips.push({
                clip: resolvedClip.clip,
                startSec,
                ...(pa.clipSpeed ? { speed: pa.clipSpeed } : {}),
              });
            } else if (resolvedClip?.kind === "humanoid_preset") {
              scheduledHumanoidPresets.push({
                startSec,
                presetId: resolvedClip.presetId,
              });
            }
          }
          if (pa.joint && typeof pa.target === "number") {
            jointActionsForProp.push({
              joint: pa.joint,
              startSec,
              durationSec,
              target: pa.target,
            });
          }
          if (pa.part) {
            partActionsForProp.push({
              part: pa.part,
              startSec,
              durationSec,
              ...(pa.rotateDeg ? { rotateDeg: pa.rotateDeg } : {}),
              ...(pa.translate ? { translate: pa.translate } : {}),
              ...(typeof pa.scale === "number" ? { scale: [pa.scale, pa.scale, pa.scale] } : {}),
              ...(pa.visible !== undefined ? { visible: pa.visible } : {}),
              ...(typeof pa.tintHex === "number" ? { tintHex: pa.tintHex } : {}),
            });
          }
          if (pa.motion) {
            objectMotionsForProp.push({
              motion: pa.motion,
              startSec,
              durationSec,
            });
          }
          if (pa.xray !== undefined) {
            xrayToggles.push({
              startSec,
              endSec: startSec + durationSec,
              enabled: pa.xray,
              ...(pa.highlightParts ? { highlightParts: pa.highlightParts } : {}),
              ...(pa.xrayBounds ? { bounds: pa.xrayBounds } : {}),
            });
          }
          if (pa.vfx && pa.vfx !== "none") {
            vfxActions.push({
              startSec,
              durationSec,
              kind: pa.vfx,
            });
          }
        }
      }

      const resolvedIdleClip = propSpec.idleClip ? resolveClipRef(propSpec.idleClip) : null;
      const clipEval =
        resolvedIdleClip?.kind === "library" || scheduledLibraryClips.length > 0
          ? evaluateMotionClipsAt({
              timeSec: this.currentTimeSec,
              restHeightM: solved.dimensions[1],
              joints: templateJoints,
              rig: catEntry?.rig,
              idleClip: resolvedIdleClip?.kind === "library" ? resolvedIdleClip.clip : undefined,
              scheduledClips: scheduledLibraryClips,
              sceneStartSec: activeStage.act.startSec,
            })
          : null;

      const objMotion = evaluateObjectMotionsAt({
        timeSec: this.currentTimeSec,
        propOrderIdx,
        seed: scene.seed,
        idleMotion: propSpec.idleMotion,
        actionMotions: objectMotionsForProp,
        sceneStartSec: activeStage.act.startSec,
      });

      let vibX = 0;
      let vibY = 0;
      let vibZ = 0;
      for (const va of vfxActions) {
        if (this.currentTimeSec >= va.startSec && this.currentTimeSec <= va.startSec + va.durationSec) {
          const localVfxSec = this.currentTimeSec - va.startSec;
          if (va.kind === "mechanical_vibrate") {
            const [dx, dy, dz] = evaluateMechanicalVibrationOffset(
              localVfxSec,
              va.durationSec,
              scene.seed + propOrderIdx * 31,
            );
            vibX += dx;
            vibY += dy;
            vibZ += dz;
          } else {
            activeMicroVfxCues.push({
              kind: va.kind,
              origin: new THREE.Vector3(
                solved.position[0],
                solved.position[1] + clay.yOffset,
                solved.position[2],
              ),
              localSec: localVfxSec,
              durationSec: va.durationSec,
              seed: scene.seed + propOrderIdx * 53,
              dims: solved.dimensions,
              ...(solved.travelTangent ? { tangent: solved.travelTangent } : {}),
            });
          }
        }
      }

      // Opt-in engine rumble for spline vehicles (`pathTravel.chugBounce: true`); never on by default.
      let chugY = 0;
      let chugPitch = 0;
      let chugRoll = 0;
      let chugSx = 1;
      let chugSy = 1;
      let chugSz = 1;
      if (propSpec.pathTravel?.chugBounce === true) {
        const pt = propSpec.pathTravel;
        const moving =
          actLocalSec >= pt.startSec && actLocalSec <= pt.startSec + pt.durationSec;
        const chug = evaluateVehicleChugBounce(
          this.currentTimeSec,
          moving ? 1.0 : 0.32,
          scene.seed + propOrderIdx * 23,
        );
        chugY = chug.yOffsetM;
        chugPitch = chug.pitchRad;
        chugRoll = chug.rollRad;
        chugSx = chug.scaleX;
        chugSy = chug.scaleY;
        chugSz = chug.scaleZ;
      }
      propLiveYOffset.set(propSpec.id, chugY + vibY + objMotion.posOffset[1]);

      const posOffX = objMotion.posOffset[0] + (clipEval?.posOffset[0] ?? 0) + vibX;
      const posOffY = objMotion.posOffset[1] + (clipEval?.posOffset[1] ?? 0) + vibY + chugY;
      const posOffZ = objMotion.posOffset[2] + (clipEval?.posOffset[2] ?? 0) + vibZ;
      const rotOffX = objMotion.rotRadOffset[0] + (clipEval?.rotRadOffset[0] ?? 0) + chugPitch;
      const rotOffY = objMotion.rotRadOffset[1] + (clipEval?.rotRadOffset[1] ?? 0);
      const rotOffZ = objMotion.rotRadOffset[2] + (clipEval?.rotRadOffset[2] ?? 0) + chugRoll;
      const scaleMulX = objMotion.scaleMul[0] * (clipEval?.scaleMul[0] ?? 1) * chugSx;
      const scaleMulY = objMotion.scaleMul[1] * (clipEval?.scaleMul[1] ?? 1) * chugSy;
      const scaleMulZ = objMotion.scaleMul[2] * (clipEval?.scaleMul[2] ?? 1) * chugSz;

      if (propSpec.placement.mode === "hold") {
        const holderRig = this.actors.get(propSpec.placement.actorId);
        if (holderRig && holderRig.root.visible) {
          targetGroup.visible = true;
          const handWorld = holderRig.getHandWorldTransform(propSpec.placement.hand);
          // True `grip_point` palm attachment: subtract rotated grip offset so handles seat cleanly in hand!
          const sx = solved.scale * clay.scaleXZ * scaleMulX;
          const sy = solved.scale * clay.scaleY * scaleMulY;
          const sz = solved.scale * clay.scaleXZ * scaleMulZ;
          const gripLocal = solved.gripPointOffset
            ? new THREE.Vector3(
                solved.gripPointOffset[0] * sx,
                solved.gripPointOffset[1] * sy,
                solved.gripPointOffset[2] * sz,
              ).applyQuaternion(handWorld.quaternion)
            : new THREE.Vector3(0, 0, 0);
          targetGroup.position.set(
            handWorld.position.x - gripLocal.x + posOffX,
            handWorld.position.y - gripLocal.y + posOffY,
            handWorld.position.z - gripLocal.z + posOffZ,
          );
          targetGroup.quaternion.copy(handWorld.quaternion);
          targetGroup.scale.set(sx, sy, sz);
        } else {
          targetGroup.visible = false;
        }
      } else {
        targetGroup.visible = true;
        targetGroup.position.set(
          solved.position[0] + posOffX,
          solved.position[1] + clay.yOffset + posOffY,
          solved.position[2] + posOffZ,
        );
        targetGroup.rotation.order = "YXZ";
        targetGroup.rotation.set(
          (solved.rotationDeg[0] * Math.PI) / 180 + rotOffX,
          (solved.rotationDeg[1] * Math.PI) / 180 + rotOffY,
          (solved.rotationDeg[2] * Math.PI) / 180 + rotOffZ,
        );
        targetGroup.scale.set(
          solved.scale * clay.scaleXZ * scaleMulX,
          solved.scale * clay.scaleY * scaleMulY,
          solved.scale * clay.scaleXZ * scaleMulZ,
        );
      }

      // Stateless deterministic articulated joint (`s3d_joint`) actuation via clips, retargeted presets, & `beat.propActions`
      if (builtCat?.resetJoints) {
        builtCat.resetJoints();
        if (builtCat.setJointValue) {
          // 1. Retargeted 64-preset humanoid acting (when `idleClip: "humanoid:idle"` or `propActions[].clip: "humanoid:wave"`)
          const defaultHumanoidPreset =
            resolvedIdleClip?.kind === "humanoid_preset" ? resolvedIdleClip.presetId : null;
          if (defaultHumanoidPreset || scheduledHumanoidPresets.length > 0) {
            scheduledHumanoidPresets.sort((a, b) => a.startSec - b.startSec);
            let activePreset = defaultHumanoidPreset ?? (solved.isSeated ? "sit" : "idle");
            let activeStart = activeStage.act.startSec;
            let prevPreset: string | undefined;
            for (const hp of scheduledHumanoidPresets) {
              if (hp.startSec <= this.currentTimeSec + 1e-6) {
                if (hp.startSec > activeStage.act.startSec + 0.03 && hp.presetId !== activePreset) {
                  prevPreset = activePreset;
                }
                activePreset = hp.presetId;
                activeStart = hp.startSec;
              }
            }
            const sinceSwitch = Math.max(0, this.currentTimeSec - activeStart);
            const rawBlend = prevPreset && sinceSwitch < 0.22 ? sinceSwitch / 0.22 : 1;
            const blendW = rawBlend * rawBlend * (3 - 2 * rawBlend);
            applyRetargetedCharacterPresetToGlb({
              instance: builtCat as ArticulatedGlbInstance,
              joints: templateJoints,
              rig: catEntry?.rig,
              restHeightM: solved.dimensions[1],
              activeClip: activePreset,
              clipLocalSec: sinceSwitch,
              timeSec: this.currentTimeSec,
              prevClip: prevPreset,
              prevClipLocalSec: sinceSwitch + 0.6,
              blendWeight01: blendW,
              isSeated: Boolean(solved.isSeated),
              actorId: propSpec.id,
              seed: scene.seed,
            });
          }

          // 2. `mehan.motion-library/v1` joint & role tracks
          if (clipEval) {
            for (const [jId, val] of clipEval.jointValues) {
              builtCat.setJointValue(jId, val);
            }
          }

          // 3. Explicit `propActions[].joint` overrides
          if (jointActionsForProp.length > 0) {
            jointActionsForProp.sort((a, b) => a.startSec - b.startSec);
            const jointValues = new Map<string, number>(clipEval?.jointValues ?? []);
            for (const act of jointActionsForProp) {
              if (this.currentTimeSec < act.startSec) continue;
              const fromVal =
                jointValues.get(act.joint) ?? builtCat.getJointInitialValue?.(act.joint) ?? 0;
              const u = Math.min(
                1,
                Math.max(0, (this.currentTimeSec - act.startSec) / act.durationSec),
              );
              const eased = u * u * (3 - 2 * u);
              jointValues.set(act.joint, fromVal + (act.target - fromVal) * eased);
            }
            for (const [jointId, val] of jointValues) {
              builtCat.setJointValue(jointId, val);
            }
          }

          // 4. Exact distance-coupled wheel-spin on spline vehicles (`pathTravel.wheelJointPattern`)
          if (
            propSpec.pathTravel?.wheelJointPattern &&
            solved.travelDistanceM !== undefined &&
            builtCat.jointIds &&
            builtCat.jointIds.length > 0
          ) {
            const rx = new RegExp(propSpec.pathTravel.wheelJointPattern, "i");
            const wheelRad = Math.max(0.05, propSpec.pathTravel.wheelRadiusM ?? 0.45);
            const spinAngle = solved.travelDistanceM / wheelRad;
            for (const jId of builtCat.jointIds) {
              if (rx.test(jId)) {
                builtCat.setJointValue(jId, spinAngle);
              }
            }
          }
        }
      }

      // Stateless deterministic Level-2 named sub-part (`s3d_part`) actuation via clips & `beat.propActions`
      if (builtCat?.resetParts) {
        builtCat.resetParts();
        if (builtCat.setPartOverride) {
          if (clipEval && clipEval.partOverrides.size > 0) {
            for (const [partId, ov] of clipEval.partOverrides) {
              builtCat.setPartOverride(partId, ov);
            }
          }
          // 4b. Exact distance-coupled wheel-spin on Sculta/glTF named wheel sub-parts (`wheel_axle_*`)
          if (
            propSpec.pathTravel?.wheelJointPattern &&
            solved.travelDistanceM !== undefined &&
            builtCat.partIds &&
            builtCat.partIds.length > 0
          ) {
            const rx = new RegExp(propSpec.pathTravel.wheelJointPattern, "i");
            const wheelRad = Math.max(0.05, propSpec.pathTravel.wheelRadiusM ?? 0.44);
            const spinDeg = (solved.travelDistanceM / wheelRad) * (180 / Math.PI);
            for (const pId of builtCat.partIds) {
              if (rx.test(pId)) {
                builtCat.setPartOverride(pId, {
                  rotateDeg: [-spinDeg, 0, 0],
                });
              }
            }
          }
          if (partActionsForProp.length > 0) {
            partActionsForProp.sort((a, b) => a.startSec - b.startSec);
            const partStates = new Map<
              string,
              {
                rotateDeg: [number, number, number];
                translate: [number, number, number];
                scale: [number, number, number];
                visible: boolean;
                tintHex?: number;
              }
            >();
            for (const act of partActionsForProp) {
              if (this.currentTimeSec < act.startSec) continue;
              const prev = partStates.get(act.part) ?? {
                rotateDeg: [0, 0, 0] as [number, number, number],
                translate: [0, 0, 0] as [number, number, number],
                scale: [1, 1, 1] as [number, number, number],
                visible: true,
              };
            const u = Math.min(
              1,
              Math.max(0, (this.currentTimeSec - act.startSec) / act.durationSec),
            );
            const eased = u * u * (3 - 2 * u);
            const lerpTuple = (
              from: [number, number, number],
              to: [number, number, number] | undefined,
            ): [number, number, number] =>
              to
                ? [
                    from[0] + (to[0] - from[0]) * eased,
                    from[1] + (to[1] - from[1]) * eased,
                    from[2] + (to[2] - from[2]) * eased,
                  ]
                : from;
            partStates.set(act.part, {
              rotateDeg: lerpTuple(prev.rotateDeg, act.rotateDeg),
              translate: lerpTuple(prev.translate, act.translate),
              scale: lerpTuple(prev.scale, act.scale),
              visible: act.visible !== undefined ? (u >= 0.5 ? act.visible : prev.visible) : prev.visible,
              ...(act.tintHex !== undefined
                ? { tintHex: act.tintHex }
                : prev.tintHex !== undefined
                  ? { tintHex: prev.tintHex }
                  : {}),
            });
          }
            for (const [partId, st] of partStates) {
              builtCat.setPartOverride(partId, st);
            }
          }
        }
      }

      builtCat?.setExplode01?.(propSpec.explode01 ?? 0);
      builtCat?.updateAt?.(this.currentTimeSec, solved.travelDistanceM ?? 0);
      customMounted?.definition.update?.(this.currentTimeSec, customMounted.ctx, customMounted.root);

      // reference-style Translucent Cyan X-Ray Blueprint Reveal (`propSpec.xray` + dynamic `propActions[].xray` + localized `bounds`)
      if (builtCat?.setXrayMode) {
        let activeXray: PropXrayConfig | undefined = propSpec.xray?.enabled
          ? propSpec.xray
          : undefined;
        for (const xt of xrayToggles) {
          if (this.currentTimeSec >= xt.startSec && this.currentTimeSec <= xt.endSec) {
            const effBounds = xt.bounds ?? propSpec.xray?.bounds;
            activeXray = xt.enabled
              ? {
                  enabled: true,
                  colorHex: propSpec.xray?.colorHex ?? 0x22d3ee,
                  opacity: propSpec.xray?.opacity ?? 0.26,
                  highlightParts: [...(xt.highlightParts ?? propSpec.xray?.highlightParts ?? [])],
                  ...(effBounds ? { bounds: effBounds } : {}),
                }
              : undefined;
          }
        }
        builtCat.setXrayMode(activeXray);
      }

      const centerHeightY = solved.dimensions[1] * 0.5;
      if (builtCat?.setCutaway) {
        builtCat.setCutaway(propSpec.cutaway, centerHeightY);
      } else if (customMounted) {
        let holder = this.customPropCutaways.get(`${activeStage.act.id}:${propSpec.id}`);
        if (!holder) {
          holder = { plane: new THREE.Plane(), sides: new Map() };
          this.customPropCutaways.set(`${activeStage.act.id}:${propSpec.id}`, holder);
        }
        applyObjectCutawayPlane(
          customMounted.root,
          propSpec.cutaway,
          centerHeightY,
          holder.plane,
          holder.sides,
        );
      }
    };

    // 3a. Evaluate non-held props BEFORE cast rigs so actor `lookAtId` reads exact current-frame prop transforms
    for (let pIdx = 0; pIdx < actProps.length; pIdx += 1) {
      const propSpec = actProps[pIdx]!;
      if (propSpec.placement.mode !== "hold") {
        evaluateSinglePropAt(propSpec, scene.cast.length + pIdx);
      }
    }

    // 3b. Position all cast roots first (preserving 100% stateless cross-actor `lookAtId` determinism)
    for (let cIdx = 0; cIdx < scene.cast.length; cIdx += 1) {
      const actorSpec = scene.cast[cIdx]!;
      const rig = this.actors.get(actorSpec.id);
      const solved = this.activeLayout.entities.get(actorSpec.id);
      if (!rig || !solved || solved.visible === false) {
        if (rig) rig.root.visible = false;
        continue;
      }
      rig.root.visible = true;

      const clay = evaluateClayDropAt(this.currentTimeSec, cIdx, useActClayDrop);
      const carrierYBounce = solved.carrierId ? (propLiveYOffset.get(solved.carrierId) ?? 0) : 0;
      rig.root.position.set(
        solved.position[0],
        solved.position[1] + clay.yOffset + carrierYBounce,
        solved.position[2],
      );
      rig.root.rotation.set(
        (solved.rotationDeg[0] * Math.PI) / 180,
        (solved.rotationDeg[1] * Math.PI) / 180,
        (solved.rotationDeg[2] * Math.PI) / 180,
      );
      rig.root.scale.set(
        solved.scale * clay.scaleXZ,
        solved.scale * clay.scaleY,
        solved.scale * clay.scaleXZ,
      );
      rig.root.updateMatrixWorld(true);
    }

    // 3c. Evaluate cast rigs (deterministic pose + locomotion + seated sockets + speaker-gated Life-Rig jaw & visemes)
    const actActionFloorSec = scene.scenes.length > 0 ? activeStage.act.startSec - 1e-4 : -1;
    for (const actorSpec of scene.cast) {
      const rig = this.actors.get(actorSpec.id);
      const solved = this.activeLayout.entities.get(actorSpec.id);
      if (!rig || !solved || !rig.root.visible) continue;

      const defaultClip = solved.isSeated ? "sit" : "idle";
      let activeClip = defaultClip;
      let activeStartSec = activeStage.act.startSec;
      let clipLocalSec = actLocalSec;
      let prevClip: string | undefined;
      let prevStartSec = activeStage.act.startSec;
      let lookAtWorldPos: THREE.Vector3 | undefined;
      /** `lookAtId: "forward"`: the actor faces out along their own heading (delivering a line). */
      let lookForward = false;
      let activeExpression: FaceExpression | undefined;

      const resolvedActorActions: Array<{
        sec: number;
        clip: string;
        lookAtId?: string;
        expression?: FaceExpression;
      }> = [];
      for (const beat of scene.beats) {
        for (const act of beat.actions) {
          if (act.actorId !== actorSpec.id) continue;
          const actSec = resolveTimeAnchor(act.at, wordMap).sec;
          if (actSec >= actActionFloorSec && actSec <= this.currentTimeSec + 1e-6) {
            resolvedActorActions.push({
              sec: actSec,
              clip: act.clip,
              ...(act.lookAtId ? { lookAtId: act.lookAtId } : {}),
              ...(act.expression ? { expression: act.expression } : {}),
            });
          }
        }
      }
      resolvedActorActions.sort((a, b) => a.sec - b.sec);

      for (const item of resolvedActorActions) {
        if (item.sec > activeStage.act.startSec + 0.03 && item.clip !== activeClip) {
          prevClip = activeClip;
          prevStartSec = activeStartSec;
        }
        activeClip = item.clip;
        activeStartSec = item.sec;
        clipLocalSec = Math.max(0, this.currentTimeSec - item.sec);
        if (item.expression) {
          activeExpression = item.expression;
        }

        if (item.lookAtId === "forward") {
          lookAtWorldPos = undefined;
          lookForward = true;
        } else if (item.lookAtId) {
          lookForward = false;
          const dynPos = dynamicPositions.get(item.lookAtId);
          const liveActor = this.actors.get(item.lookAtId);
          const liveCatProp = activeStage.catalogProps.get(item.lookAtId)?.root;
          const liveCustomProp = activeStage.customProps.find(
            (cp) => cp.id === item.lookAtId,
          )?.root;
          const lookTarget = this.activeLayout.entities.get(item.lookAtId);
          if (dynPos) {
            lookAtWorldPos = dynPos.clone();
          } else if (liveActor && liveActor.root.visible) {
            const actorH = lookTarget ? lookTarget.dimensions[1] * 0.88 : 1.52;
            lookAtWorldPos = new THREE.Vector3(
              liveActor.root.position.x,
              liveActor.root.position.y + actorH,
              liveActor.root.position.z,
            );
          } else if (liveCatProp || liveCustomProp) {
            const grp = (liveCatProp ?? liveCustomProp)!;
            const hOff = lookTarget ? lookTarget.dimensions[1] * 0.6 : 0.35;
            lookAtWorldPos = new THREE.Vector3(
              grp.position.x,
              grp.position.y + hOff,
              grp.position.z,
            );
          } else if (lookTarget) {
            lookAtWorldPos = new THREE.Vector3(
              lookTarget.position[0],
              lookTarget.position[1] + lookTarget.dimensions[1] * 0.7,
              lookTarget.position[2],
            );
          }
        }
      }

      // Auto Eye-Line bias: if no explicit `lookAtId` is active, glance naturally toward any prop currently executing a `propAction`
      if (!lookAtWorldPos && !lookForward) {
        let activePropTargetId: string | undefined;
        let latestPropStart = -Infinity;
        for (const beat of scene.beats) {
          for (const pa of beat.propActions) {
            const paStart = resolveTimeAnchor(pa.at, wordMap).sec;
            const paDur = Math.max(0.25, pa.durationSec ?? 0.6);
            if (
              this.currentTimeSec >= paStart - 0.15 &&
              this.currentTimeSec <= paStart + paDur + 0.9 &&
              paStart >= latestPropStart
            ) {
              latestPropStart = paStart;
              activePropTargetId = pa.propId;
            }
          }
        }
        if (activePropTargetId) {
          const liveCatProp = activeStage.catalogProps.get(activePropTargetId)?.root;
          const liveCustomProp = activeStage.customProps.find(
            (cp) => cp.id === activePropTargetId,
          )?.root;
          const lookTarget = this.activeLayout.entities.get(activePropTargetId);
          if (liveCatProp || liveCustomProp) {
            const grp = (liveCatProp ?? liveCustomProp)!;
            const hOff = lookTarget ? lookTarget.dimensions[1] * 0.58 : 0.35;
            lookAtWorldPos = new THREE.Vector3(
              grp.position.x,
              grp.position.y + hOff,
              grp.position.z,
            );
          }
        }
      }

      // Automatic distance-locked locomotion stride while `walkTo` moves the actor across the stage
      // (preserves smooth crossfade when stopping!)
      if (solved.isWalking && activeClip !== "carry") {
        activeClip = "walk";
        clipLocalSec = actLocalSec;
        prevClip = undefined;
      } else {
        const block = activeStage.act.castBlocks.get(actorSpec.id);
        if (block?.walkTo) {
          const walkEndSec = (block.walkTo.delaySec ?? 0) + Math.max(0.2, block.walkTo.durationSec ?? 2.4);
          const sinceWalkEnded = actLocalSec - walkEndSec;
          if (sinceWalkEnded >= 0 && sinceWalkEnded < 0.25 && activeClip !== "walk") {
            prevClip = "walk";
            prevStartSec = activeStage.act.startSec;
            clipLocalSec = sinceWalkEnded;
          }
        }
      }

      const crossfadeWindowSec = 0.25;
      const shouldCrossfade =
        prevClip !== undefined && prevClip !== activeClip && clipLocalSec < crossfadeWindowSec;
      const rawFadeU = shouldCrossfade ? clipLocalSec / crossfadeWindowSec : 1;
      const blendWeight01 = shouldCrossfade ? rawFadeU * rawFadeU * (3 - 2 * rawFadeU) : 1;
      const prevClipLocalSec = shouldCrossfade
        ? Math.max(0, this.currentTimeSec - prevStartSec)
        : undefined;

      const isSpeakingThisActor = activeBeat?.speaker === `actor:${actorSpec.id}`;
      rig.evaluateAt({
        timeSec: this.currentTimeSec,
        activeClip,
        clipLocalSec,
        ...(shouldCrossfade ? { prevClip, prevClipLocalSec, blendWeight01 } : {}),
        isSpeakingThisActor,
        speechRms01: isSpeakingThisActor ? rms01 : 0,
        activeWordText: isSpeakingThisActor ? activeWord?.display : undefined,
        lookAtWorldPos,
        isSeated: Boolean(solved.isSeated),
        ...(activeExpression ? { expression: activeExpression } : {}),
        ...(solved.travelDistanceM !== undefined ? { walkDistanceM: solved.travelDistanceM } : {}),
      });
    }

    // 3d. Evaluate hand-held props AFTER cast rigs so hand sockets reflect current-frame arm poses
    for (let pIdx = 0; pIdx < actProps.length; pIdx += 1) {
      const propSpec = actProps[pIdx]!;
      if (propSpec.placement.mode === "hold") {
        evaluateSinglePropAt(propSpec, scene.cast.length + pIdx);
      }
    }

    // 4. Evaluate custom procedural beat modules
    for (const cb of this.customBeats) {
      const active = this.currentTimeSec >= cb.startSec && this.currentTimeSec <= cb.endSec;
      cb.root.visible = active;
      if (active) {
        cb.definition.update(
          this.currentTimeSec,
          this.currentTimeSec - cb.startSec,
          cb.ctx,
          cb.root,
        );
      }
    }

    // 5. Evaluate stateless atmosphere VFX & contextual physical micro-VFX (`sparks`, `dust`, `steam`)
    activeStage.atmosphereFx.evaluateAt(this.currentTimeSec);
    activeStage.microVfx.evaluateCues(activeMicroVfxCues);
    activeStage.crowds.evaluateAt(this.currentTimeSec);
    this.evaluateFacesAndEmotes(activeStage, activeBeat?.speaker, rms01, actActionFloorSec);

    // 6. Solve deterministic camera pose & frustum (or active Studio World-Orbit inspection view!)
    const camPose = this.worldOrbitOverride
      ? {
          position: new THREE.Vector3(...this.worldOrbitOverride.position),
          target: new THREE.Vector3(...this.worldOrbitOverride.target),
          fovDeg: this.worldOrbitOverride.fovDeg ?? 40,
          activeKeyframeId: "world-orbit",
        }
      : evaluateCameraAt({
          scene,
          wordMap,
          layout: this.activeLayout,
          timeSec: this.currentTimeSec,
          wallBoxes: this.activeWallBoxes,
          dynamicEntityPositions: dynamicPositions,
        });
    this.camera.position.copy(camPose.position);
    this.camera.fov = camPose.fovDeg;
    if (this.subpixelJitter) {
      // Final renders: sub-pixel projection jitter per sub-frame (supersampling).
      const w = this.canvas.width;
      const h = this.canvas.height;
      this.camera.setViewOffset(w, h, this.subpixelJitter[0], this.subpixelJitter[1], w, h);
    } else if (this.camera.view) {
      this.camera.clearViewOffset();
    } else {
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(camPose.target);
    // Dutch angle: roll the frame about the line of sight.
    if ("rollDeg" in camPose && camPose.rollDeg) this.camera.rotateZ((camPose.rollDeg * Math.PI) / 180);
    this.eyeLight.position.copy(camPose.position).y += 0.15;
    this.camera.updateMatrixWorld(true);

    // 6a. Camera-locked 360° × 180° Infinite Horizon Dome (guarantees 0% black void at ANY elevation/orbit!)
    activeStage.horizonDome?.syncToCamera(this.camera.position, this.currentTimeSec);

    // 6b. Dynamically focus directional sun shadow frustum around active shot target for crisp close-up/medium shadows
    const shotDist = camPose.position.distanceTo(camPose.target);
    if (activeStage.shadowLight && activeStage.baseShadowOffset) {
      const sl = activeStage.shadowLight;
      sl.target.position.set(camPose.target.x, 0, camPose.target.z);
      sl.target.updateMatrixWorld(true);
      sl.position.copy(sl.target.position).add(activeStage.baseShadowOffset);
      sl.updateMatrixWorld(true);
      const halfExt = Math.max(4.5, Math.min(18.0, shotDist * 1.15));
      const scam = sl.shadow.camera;
      scam.left = -halfExt;
      scam.right = halfExt;
      scam.top = halfExt;
      scam.bottom = -halfExt;
      scam.updateProjectionMatrix();
    }

    // 7. Project any targeted `hudOverlays` into normalized 2D screen coordinates & draw HUD canvas
    // Clean Cinema Fiction discipline: suppress ugly CCTV debug `highlight_box`/`pointer_arrow` overlays in narrative fiction cinema!
    const visibleHudSource =
      scene.storyGenre === "fiction" && scene.styleId === "cinema-3d"
        ? this.activeHudOverlays.filter(
            (ov) => ov.kind !== "highlight_box" && ov.kind !== "pointer_arrow",
          )
        : this.activeHudOverlays;
    const projVec = new THREE.Vector3();
    const resolvedOverlays: ResolvedHudOverlayItem[] = visibleHudSource.map((ov) => {
      if (!ov.targetId || !this.activeLayout) return ov;
      const dynPos = dynamicPositions.get(ov.targetId);
      const targetEnt = this.activeLayout.entities.get(ov.targetId);
      const liveActor = this.actors.get(ov.targetId);
      const liveProp =
        activeStage.catalogProps.get(ov.targetId)?.root ??
        activeStage.customProps.find((cp) => cp.id === ov.targetId)?.root;
      if (dynPos) {
        projVec.copy(dynPos);
      } else if (liveActor && liveActor.root.visible) {
        liveActor.getChestWorldPosition(projVec);
      } else if (liveProp) {
        const hOff = targetEnt ? targetEnt.dimensions[1] * 0.55 : 0.3;
        projVec.set(liveProp.position.x, liveProp.position.y + hOff, liveProp.position.z);
      } else if (targetEnt) {
        projVec.set(
          targetEnt.position[0],
          targetEnt.position[1] + targetEnt.dimensions[1] * 0.55,
          targetEnt.position[2],
        );
      } else {
        return ov;
      }
      projVec.project(this.camera);
      // Guard against behind-camera targets (`projVec.z > 1`) inverting screen coordinates
      if (projVec.z > 1.0) {
        return ov;
      }
      const normX = (projVec.x + 1) * 0.5;
      const normY = (1 - projVec.y) * 0.5;
      return {
        ...ov,
        targetScreenNorm: [normX, normY],
      };
    });

    const hudUpdate = renderHudCanvasAt({
      ctx2d: this.hudCtx2d,
      widthPx: this.hudCanvas.width,
      heightPx: this.hudCanvas.height,
      chunks: this.activeCaptionChunks,
      overlays: resolvedOverlays,
      infographicWidgets: this.activeInfographicWidgets,
      sceneTransition:
        activeStage.act.index >= 1
          ? {
              kind: activeStage.act.transition,
              progress01: transitionProgress01,
            }
          : undefined,
      theme: stylePack.captionTheme,
      canvasFormat: scene.canvasFormat,
      captionStyle: scene.captionStyle,
      styleId: scene.styleId,
      timeSec: this.currentTimeSec,
      previousStateKey: this.lastHudStateKey,
      brand: this.brandOverlay,
      durationSec: wordMap.totalDurationSec,
      ...("mask" in camPose && camPose.mask ? { cameraMask: camPose.mask } : {}),
      ...("cutTransition" in camPose && camPose.cutTransition ? { cutTransition: camPose.cutTransition } : {}),
    });
    this.lastHudStateKey = hudUpdate.stateKey;

    const postConfig = stylePack.resolvePostConfig(this.quality, scene.styleParams);
    const resolveFocusDistanceForTarget = (targetId: string | undefined): number | null => {
      if (!targetId) return null;
      const dynPos = dynamicPositions.get(targetId);
      if (dynPos) return camPose.position.distanceTo(dynPos);
      const liveActor = this.actors.get(targetId);
      if (liveActor && liveActor.root.visible) {
        return camPose.position.distanceTo(liveActor.getChestWorldPosition(new THREE.Vector3()));
      }
      const liveProp =
        activeStage.catalogProps.get(targetId)?.root ??
        activeStage.customProps.find((cp) => cp.id === targetId)?.root;
      const ent = this.activeLayout?.entities.get(targetId);
      if (liveProp) {
        const hOff = ent ? ent.dimensions[1] * 0.52 : 0.32;
        return camPose.position.distanceTo(
          new THREE.Vector3(liveProp.position.x, liveProp.position.y + hOff, liveProp.position.z),
        );
      }
      if (ent) {
        return camPose.position.distanceTo(
          new THREE.Vector3(
            ent.position[0],
            ent.position[1] + ent.dimensions[1] * 0.52,
            ent.position[2],
          ),
        );
      }
      return null;
    };

    const defaultFocusDist = camPose.position.distanceTo(camPose.target);
    const focusDistA = resolveFocusDistanceForTarget(camPose.focusTargetIdA);
    const focusDistB = resolveFocusDistanceForTarget(camPose.focusTargetIdB);
    const focusAlpha = camPose.focusBlendAlpha ?? 0;
    const focusDistanceM =
      focusDistA !== null && focusDistB !== null
        ? focusDistA + (focusDistB - focusDistA) * focusAlpha
        : focusDistA !== null
          ? focusDistA + (defaultFocusDist - focusDistA) * focusAlpha
          : focusDistB !== null
            ? defaultFocusDist + (focusDistB - defaultFocusDist) * focusAlpha
            : defaultFocusDist;

    const isWhipPanTransition =
      activeStage.act.index >= 1 &&
      activeStage.act.transition === "whip_pan" &&
      transitionProgress01 < 0.99;
    const cutWhip = "cutTransition" in camPose && camPose.cutTransition?.kind === "whip" ? camPose.cutTransition.progress01 : null;
    const whipBlur01 = isWhipPanTransition
      ? Math.sin(Math.max(0, Math.min(1, transitionProgress01)) * Math.PI) * 0.85
      : cutWhip !== null
        ? Math.sin(Math.max(0, Math.min(1, cutWhip)) * Math.PI) * 0.9
        : 0;

    // Depth of field comes from a thin-lens model in the post chain (aperture x focal length x
    // |1/focus - 1/depth|): wide shots focused far away get deep focus, close-ups a soft background.
    this.postProcessor.render({
      renderer: this.renderer,
      scene: this.scene3d,
      camera: this.camera,
      postConfig,
      timeSec: this.currentTimeSec,
      focusDistanceM,
      dofStrength01: 1,
      ...(this.finalSubframe ? { subframe: this.finalSubframe } : {}),
      whipBlur01,
      look: this.lookAt(scene, this.currentTimeSec),
      hudDirty: hudUpdate.didRedraw,
    });
  }

  /**
   * The film's look at this moment: its grade, plus sepia while an archival photo is on screen
   * (fading in and out over a quarter second).
   */
  private lookAt(scene: SceneDocumentV1, t: number): NonNullable<PostRenderOptions["look"]> {
    const l = scene.look;
    let sepia01 = 0;
    for (const w of this.activeInfographicWidgets) {
      if (w.widget.kind !== "archival_photo" || t < w.startSec || t > w.endSec) continue;
      sepia01 = Math.max(sepia01, Math.min(1, (t - w.startSec) / 0.25, (w.endSec - t) / 0.25));
    }
    return {
      saturation: l?.saturation ?? 1,
      contrast: l?.contrast ?? 1,
      warmth: l?.warmth ?? 0,
      tiltShift01: l?.tiltShift01 ?? 0,
      haze01: l?.haze01 ?? 0,
      ...(l?.vignette01 !== undefined ? { vignette01: l.vignette01 } : {}),
      sepia01: sepia01 * 0.92,
    };
  }

  /**
   * Faces on objects (lip-sync while their character speaks, the character's latest expression)
   * and emote bubbles over heads (the latest beat action with an emote, for about two seconds).
   */
  private evaluateFacesAndEmotes(
    stage: MountedActStage,
    speaker: string | undefined,
    rms01: number,
    floorSec: number,
  ): void {
    if (!this.activeLoad || !this.activeLayout) return;
    const { scene, wordMap } = this.activeLoad;
    const t = this.currentTimeSec;
    const latest = new Map<string, { sec: number; expression?: FaceExpression; emote?: EmoteKind; emoteSec?: number }>();
    for (const beat of scene.beats) {
      for (const a of beat.actions) {
        if (!a.expression && !a.emote) continue;
        const sec = resolveTimeAnchor(a.at, wordMap).sec;
        if (sec < floorSec || sec > t + 1e-6) continue;
        const cur = latest.get(a.actorId) ?? { sec: -1 };
        if (a.expression && sec >= cur.sec) {
          cur.expression = a.expression;
          cur.sec = sec;
        }
        if (a.emote && sec >= (cur.emoteSec ?? -1)) {
          cur.emote = a.emote;
          cur.emoteSec = sec;
        }
        latest.set(a.actorId, cur);
      }
    }
    const faceExpression = (e: FaceExpression | undefined, fallback: ObjectFaceExpression): ObjectFaceExpression => {
      switch (e) {
        case "happy":
        case "laugh":
        case "smug":
        case "idea":
          return "happy";
        case "shock":
        case "panic_sweat":
          return "surprised";
        case "angry":
        case "focused":
          return "worried";
        case "tired":
          return "sleepy";
        case "neutral":
          return "neutral";
        default:
          return fallback;
      }
    };
    for (const f of stage.faces) {
      const speaking = Boolean(f.speakerId) && speaker === `actor:${f.speakerId}`;
      f.face.evaluate({
        timeSec: t,
        speaking,
        rms01: speaking ? rms01 : 0,
        expression: faceExpression(f.speakerId ? latest.get(f.speakerId)?.expression : undefined, f.expression),
      });
    }

    stage.emotes.beginFrame();
    const head = new THREE.Vector3();
    for (const actor of scene.cast) {
      const item = latest.get(actor.id);
      if (!item?.emote || item.emoteSec === undefined) continue;
      const local = t - item.emoteSec;
      if (local > 2.2) continue;
      const anchorId = actor.embodiedPropId ?? actor.id;
      const solved = this.activeLayout.entities.get(anchorId);
      if (!solved || solved.visible === false) continue;
      const rig = this.actors.get(actor.id);
      const obj = rig?.root ?? stage.catalogProps.get(anchorId)?.root ?? stage.customProps.find((cp) => cp.id === anchorId)?.root;
      if (!obj || !obj.visible) continue;
      const height = solved.dimensions[1] * solved.scale;
      head.set(obj.position.x, obj.position.y + height + 0.08, obj.position.z);
      stage.emotes.show(actor.id, item.emote, local, head, Math.max(0.6, Math.min(2.2, height)));
    }
  }

  private configureCinemaSkyDome(sky: Sky, mood: LightMood, timeOfDay01: number): void {
    const skyMat = sky.material as THREE.ShaderMaterial;
    const uniforms = skyMat.uniforms;
    if (!uniforms.uMsSkyExposure) {
      uniforms.uMsSkyExposure = { value: 1.0 };
      skyMat.fragmentShader = skyMat.fragmentShader
        .replace(
          "uniform float showSunDisc;",
          "uniform float showSunDisc;\n\t\tuniform float uMsSkyExposure;",
        )
        .replace(
          "gl_FragColor = vec4( texColor, 1.0 );",
          "gl_FragColor = vec4( texColor * uMsSkyExposure, 1.0 );",
        );
      skyMat.needsUpdate = true;
    }
    uniforms.showSunDisc!.value = 0;

    let elevationDeg = 24;
    let turbidity = 3.2;
    let rayleigh = 1.45;
    let mieCoefficient = 0.005;
    let mieDirectionalG = 0.82;
    let skyExposure = 0.96;
    let cloudCoverage = 0.16;
    let cloudDensity = 0.28;
    let cloudElevation = 0.46;

    if (mood === "golden_hour") {
      elevationDeg = 2.4;
      turbidity = 6.8;
      rayleigh = 2.85;
      mieCoefficient = 0.0095;
      mieDirectionalG = 0.86;
      skyExposure = 0.96;
      cloudCoverage = 0.16;
      cloudDensity = 0.26;
    } else if (mood === "dusk" || mood === "ember") {
      elevationDeg = 0.8;
      turbidity = 8.0;
      rayleigh = 3.35;
      mieCoefficient = 0.012;
      mieDirectionalG = 0.89;
      skyExposure = 0.96;
      cloudCoverage = 0.14;
      cloudDensity = 0.24;
    } else if (mood === "practical_night" || mood === "tense_lab" || mood === "foggy_blue") {
      elevationDeg = -4.0;
      turbidity = 2.0;
      rayleigh = 0.65;
      mieCoefficient = 0.003;
      skyExposure = 0.85;
      cloudCoverage = 0.0;
    } else if (mood === "overcast_storm") {
      elevationDeg = 16.0;
      turbidity = 9.5;
      rayleigh = 0.85;
      mieCoefficient = 0.02;
      skyExposure = 0.36;
      cloudCoverage = 0.58;
      cloudDensity = 0.44;
    } else {
      elevationDeg = 18 + Math.sin(Math.max(0.05, Math.min(0.95, timeOfDay01)) * Math.PI) * 12;
      turbidity = 2.0;
      rayleigh = 3.15;
      mieCoefficient = 0.0012;
      mieDirectionalG = 0.76;
      skyExposure = 0.21;
      cloudCoverage = 0.25;
      cloudDensity = 0.34;
    }

    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    // Keep low golden/dusk sun in front (-Z hemisphere: 152°..208°) for lake sunset backlight,
    // while placing bright daylight sun off-axis (66°..106°) so it never blows out the -Z sky behind subjects!
    const isHorizonBacklight =
      mood === "golden_hour" || mood === "dusk" || mood === "ember";
    const theta = isHorizonBacklight
      ? THREE.MathUtils.degToRad(152 + Math.max(0, Math.min(1, timeOfDay01)) * 56)
      : THREE.MathUtils.degToRad(66 + Math.max(0, Math.min(1, timeOfDay01)) * 40);
    const sunPos = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    (uniforms.sunPosition!.value as THREE.Vector3).copy(sunPos);
    uniforms.turbidity!.value = turbidity;
    uniforms.rayleigh!.value = rayleigh;
    uniforms.mieCoefficient!.value = mieCoefficient;
    uniforms.mieDirectionalG!.value = mieDirectionalG;
    uniforms.uMsSkyExposure!.value = skyExposure;
    if (uniforms.cloudCoverage) {
      uniforms.cloudCoverage.value = cloudCoverage;
      if (uniforms.cloudDensity) uniforms.cloudDensity.value = cloudDensity;
      if (uniforms.cloudElevation) uniforms.cloudElevation.value = cloudElevation;
      if (uniforms.cloudScale) uniforms.cloudScale.value = 0.00018;
    }
  }

  private getOrBakeCinemaSkyEnvTexture(mood: LightMood, timeOfDay01: number): THREE.Texture {
    const quantTime = Math.round(Math.max(0, Math.min(1, timeOfDay01)) * 20);
    const cacheKey = `${mood}:${quantTime}`;
    const cached = this.skyEnvCache.get(cacheKey);
    if (cached) return cached.texture;

    const skyScene = new THREE.Scene();
    const sky = new Sky();
    // Scale 60 sits safely inside PMREMGenerator.fromScene default CubeCamera far=100
    sky.scale.setScalar(60);
    this.configureCinemaSkyDome(sky, mood, timeOfDay01);
    skyScene.add(sky);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileCubemapShader();
    const target = pmrem.fromScene(skyScene, 0.03, 0.1, 100);
    this.renderer.autoClear = false;

    sky.geometry.dispose();
    (sky.material as THREE.Material).dispose();
    pmrem.dispose();

    this.skyEnvCache.set(cacheKey, target);
    return target.texture;
  }

  getMemoryStats(): StageMemoryStats {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
    };
  }

  /**
   * Detaches the current scene graph. Its GPU resources are handed back, not disposed: a rebuild
   * disposes them only after the new graph is compiled, so shader programs that both use stay
   * alive (disposing first made every edit recompile every shader).
   */
  private clearSceneGraphResources(): DisposablePool {
    this.takePlayer.clear();
    for (const stage of this.actStages.values()) {
      stage.lightingRig.dispose();
    }
    this.actStages.clear();

    const toRemove: THREE.Object3D[] = [];
    for (const child of this.scene3d.children) {
      if (child !== this.takePlayer.root && child !== this.eyeLight) {
        toRemove.push(child);
      }
    }
    for (const obj of toRemove) {
      this.scene3d.remove(obj);
    }

    this.actors.clear();
    this.disposeSetProbes();
    this.customPropCutaways.clear();
    this.customBeats.length = 0;
    this.activeHudOverlays = [];
    this.activeLayout = null;
    this.activeWallBoxes = [];
    const retired = this.scenePool.handOff();
    this.renderer.renderLists.dispose();
    return retired;
  }

  /** Builds the new graph; the old one's resources come back for the caller to dispose after a frame. */
  private rebuildSceneGraph(): DisposablePool {
    const retired = this.clearSceneGraphResources();
    this.buildSceneGraph();
    return retired;
  }

  private buildSceneGraph(): void {
    if (!this.activeLoad) return;

    const { scene, wordMap, customProps, customBeats, bakedTracks } = this.activeLoad;
    const stylePack = this.registry.get(scene.styleId);

    this.scene3d.environment =
      scene.styleId === "ink-storybook" || scene.styleId === "illustrated-2d"
        ? null
        : this.studioEnvTarget.texture;

    const useContactShadows = scene.styleId !== "whitebox-lab";
    const contactPlaneGeo = useContactShadows
      ? this.scenePool.track(new THREE.PlaneGeometry(1, 1))
      : null;
    const contactPlaneMat = useContactShadows
      ? this.scenePool.track(
          new THREE.MeshBasicMaterial({
            map: this.contactShadowTex,
            transparent: true,
            opacity: scene.styleId === "cinema-3d" ? 0.62 : 0.44,
            depthWrite: false,
            polygonOffset: true,
            polygonOffsetFactor: -1,
            polygonOffsetUnits: -1,
          }),
        )
      : null;

    // 1. Build Persistent Cast Rigs (shared across all StorySceneActs in the film!)
    for (const actorSpec of scene.cast) {
      // A character that is an object has no body: its prop's face speaks for it.
      if (actorSpec.embodiedPropId) continue;
      const requestedGlbId =
        actorSpec.rigStyle === "custom_glb"
          ? actorSpec.assetId
          : actorSpec.rigStyle === "alamehan"
            ? (actorSpec.assetId ??
              (hasRegisteredGlbAsset("bank-alamehan-character")
                ? "bank-alamehan-character"
                : "alamehan-character"))
            : actorSpec.rigStyle === "alamehan_npc" || actorSpec.rigStyle === "mannequin"
              ? (actorSpec.assetId ??
                (hasRegisteredGlbAsset("bank-alamehan-npc")
                  ? "bank-alamehan-npc"
                  : "alamehan-npc"))
              : undefined;
      const useCustomGlb = Boolean(requestedGlbId && hasRegisteredGlbAsset(requestedGlbId));
      const rig: StageCastActor = useCustomGlb
        ? new CustomGlbActorRig({
            actorId: actorSpec.id,
            assetId: requestedGlbId!,
            seed: scene.seed,
            stylePack,
            styleParams: scene.styleParams,
            accentColor: actorSpec.accentColor,
            accessory: actorSpec.accessory,
            preferProxy: false,
            quality: this.quality,
            pool: this.scenePool,
          })
        : new MehanRig({
            actorId: actorSpec.id,
            rigStyle:
              actorSpec.rigStyle === "custom_glb" || actorSpec.rigStyle === "alamehan_npc"
                ? "alamehan"
                : actorSpec.rigStyle,
            accentColor:
              actorSpec.accentColor ?? (actorSpec.rigStyle === "alamehan" ? "#2563eb" : undefined),
            accessory: actorSpec.accessory,
            costumeId: actorSpec.costumeId,
            bodyBuild: actorSpec.bodyBuild,
            seed: scene.seed,
            stylePack,
            styleParams: scene.styleParams,
            pool: this.scenePool,
          });
      if (contactPlaneGeo && contactPlaneMat) {
        const actorContact = new THREE.Mesh(contactPlaneGeo, contactPlaneMat);
        actorContact.rotation.x = -Math.PI * 0.5;
        actorContact.position.set(0, 0.005, 0);
        actorContact.scale.set(0.62, 0.48, 1);
        actorContact.renderOrder = -1;
        rig.root.add(actorContact);
      }
      this.actors.set(actorSpec.id, rig);
      this.scene3d.add(rig.root);
    }

    // 2. Pre-mount all StorySceneActs (`scenes[]` or unified Act 0) for O(1) deterministic scene switching
    const effectiveActs = resolveEffectiveSceneActs(scene, wordMap);
    for (const act of effectiveActs) {
      const actGroup = new THREE.Group();
      actGroup.name = `scene-act-${act.id}`;
      actGroup.visible = act.index === 0;

      const lightingRig = stylePack.buildLighting(
        act.environment.lightMood,
        act.environment.timeOfDay01,
        this.quality,
        scene.styleParams,
      );
      actGroup.add(lightingRig.root);
      const lightPlan = act.environment.lightPlan;
      if (lightPlan) applyLightPlanToRig(lightingRig.root, lightPlan);
      const shadowCasters: THREE.Light[] = [];
      lightingRig.root.traverse((obj) => {
        if ((obj as THREE.Light).isLight && obj.castShadow) shadowCasters.push(obj as THREE.Light);
      });

      let shadowLight: THREE.DirectionalLight | undefined;
      let baseShadowOffset: THREE.Vector3 | undefined;
      const desiredKeyFill =
        act.environment.keyFillRatio ??
        act.environment.worldKit?.keyFillRatio ??
        (scene.styleId === "cinema-3d" ? 4.2 : undefined);
      lightingRig.root.traverse((obj) => {
        if (!shadowLight && (obj as THREE.DirectionalLight).isDirectionalLight && obj.castShadow) {
          shadowLight = obj as THREE.DirectionalLight;
          baseShadowOffset = shadowLight.position.clone();
        }
        // Sculpt dramatic reference-short low-angle key-vs-fill lighting contrast (`~4.2:1` warm key vs cool shadow!)
        if (!lightPlan && desiredKeyFill && desiredKeyFill >= 2.5 && scene.styleId !== "whitebox-lab") {
          const boost = Math.min(1.45, 0.95 + (desiredKeyFill - 2.0) * 0.14);
          if ((obj as THREE.DirectionalLight).isDirectionalLight && obj.castShadow) {
            (obj as THREE.DirectionalLight).intensity *= boost;
          } else if (
            (obj as THREE.HemisphereLight).isHemisphereLight ||
            (obj as THREE.AmbientLight).isAmbientLight
          ) {
            (obj as THREE.Light).intensity *= Math.max(0.58, 1 / Math.sqrt(boost));
          }
        }
      });
      if (shadowLight) {
        actGroup.add(shadowLight.target);
      }

      const env = buildEnvironmentWorld({
        environment: act.environment,
        stylePack,
        styleParams: scene.styleParams,
        quality: this.quality,
        pool: this.scenePool,
      });
      actGroup.add(env.root);
      if (lightPlan?.groundTintHex) applyGroundTint(env.root, lightPlan.groundTintHex);
      // Large untextured surfaces get world-scale detail (a flat fill reads as unfinished).
      applySurfaceDetail(env.root, this.scenePool);
      // Rain leaves the ground wet: it darkens and mirrors the set (through the light probe).
      if (act.environment.weather === "drizzle_rain" || act.environment.weather === "storm") applyWetGround(env.root);
      // The set never moves: one mesh per material instead of one per piece.
      batchRigidMeshes(env.root, { pool: this.scenePool });

      const customSocketsMap = new Map<string, Record<string, NamedSocketSpec>>();
      if (customProps) {
        for (const propSpec of act.props) {
          if (propSpec.source.type !== "parametric") continue;
          const def =
            customProps.get(propSpec.source.modulePath) ?? customProps.get(propSpec.id);
          if (def?.sockets) {
            customSocketsMap.set(propSpec.id, def.sockets);
          }
        }
      }

      const baseLayoutAtZero = solveActPlacements(scene, act, 0, new Map(), customSocketsMap);
      if (lightPlan?.practicalEntityIds?.length) {
        addMotivatedPracticals(actGroup, lightingRig.root, lightPlan, baseLayoutAtZero);
      }
      let hasWalkTo = act.props.some((p) => Boolean(p.pathTravel));
      for (const block of act.castBlocks.values()) {
        if (block.walkTo) {
          hasWalkTo = true;
          break;
        }
      }

      const catalogProps = new Map<string, BuiltCatalogProp>();
      const mountedCustomProps: MountedCustomProp[] = [];

      for (const propSpec of act.props) {
        if (propSpec.source.type === "catalog") {
          const built = buildCatalogPropObject({
            propId: propSpec.id,
            assetId: propSpec.source.assetId,
            seed: scene.seed,
            stylePack,
            styleParams: scene.styleParams,
            preferProxy: false,
            quality: this.quality,
            pool: this.scenePool,
          });
          catalogProps.set(propSpec.id, built);
          for (const decal of propSpec.decals ?? []) {
            built.root.add(buildSurfaceDecal3D(decal, this.scenePool));
          }
          if (contactPlaneGeo && contactPlaneMat && propSpec.placement.mode === "ground") {
            const solvedP = baseLayoutAtZero.entities.get(propSpec.id);
            if ((solvedP?.expectedSupportY ?? 0) >= -0.05) {
              const pw = solvedP ? solvedP.dimensions[0] : 0.7;
              const pd = solvedP ? solvedP.dimensions[2] : 0.7;
              const disc = new THREE.Mesh(contactPlaneGeo, contactPlaneMat);
              disc.rotation.x = -Math.PI * 0.5;
              disc.position.set(0, 0.005, 0);
              disc.scale.set(Math.max(0.28, pw * 1.24), Math.max(0.28, pd * 1.24), 1);
              disc.renderOrder = -1;
              built.root.add(disc);
            }
          }
          actGroup.add(built.root);
        } else if (propSpec.source.type === "sand3d" || propSpec.source.type === "sculta") {
          const ext = externalPropAsset(propSpec.source)!;
          const runtimeId = ext.runtimeId;
          const effectiveAssetId = hasRegisteredGlbAsset(runtimeId)
            ? runtimeId
            : (ext.fallbackAssetId ?? matchUniversalCatalogArchetype(ext.hint).id);
          const built = buildCatalogPropObject({
            propId: propSpec.id,
            assetId: effectiveAssetId,
            seed: scene.seed,
            stylePack,
            styleParams: scene.styleParams,
            preferProxy: false,
            quality: this.quality,
            pool: this.scenePool,
          });
          catalogProps.set(propSpec.id, built);
          for (const decal of propSpec.decals ?? []) {
            built.root.add(buildSurfaceDecal3D(decal, this.scenePool));
          }
          if (contactPlaneGeo && contactPlaneMat && propSpec.placement.mode === "ground") {
            const solvedP = baseLayoutAtZero.entities.get(propSpec.id);
            if ((solvedP?.expectedSupportY ?? 0) >= -0.05) {
              const pw = solvedP ? solvedP.dimensions[0] : 0.7;
              const pd = solvedP ? solvedP.dimensions[2] : 0.7;
              const disc = new THREE.Mesh(contactPlaneGeo, contactPlaneMat);
              disc.rotation.x = -Math.PI * 0.5;
              disc.position.set(0, 0.005, 0);
              disc.scale.set(Math.max(0.28, pw * 1.24), Math.max(0.28, pd * 1.24), 1);
              disc.renderOrder = -1;
              built.root.add(disc);
            }
          }
          actGroup.add(built.root);
        } else {
          const def =
            customProps?.get(propSpec.source.modulePath) ?? customProps?.get(propSpec.id);
          if (def) {
            const ctx = createSandboxContext({
              episodeSeed: scene.seed,
              moduleId: `prop:${act.id}:${propSpec.id}`,
              stylePack,
              styleParams: scene.styleParams,
              pool: this.scenePool,
            });
            const root = this.scenePool.trackObject3D(def.build(ctx));
            mountedCustomProps.push({ id: propSpec.id, definition: def, ctx, root });
            actGroup.add(root);
          }
        }
      }

      const atmosphereFx = new StageAtmosphereFx({
        scene,
        layout: baseLayoutAtZero,
        pool: this.scenePool,
        actEnvironment: act.environment,
        actProps: act.props,
        enableClayDropBursts: act.index === 0 && scene.introTransition === "clay_drop",
        seedSalt: act.index,
      });
      actGroup.add(atmosphereFx.root);
      const microVfx = new PropMicroVfxSystem(this.scenePool);
      actGroup.add(microVfx.root);
      const crowds = new CrowdSystem({
        crowds: scene.crowds.filter((c) => c.sceneId === undefined || c.sceneId === act.id),
        pool: this.scenePool,
      });
      actGroup.add(crowds.root);
      const emotes = new EmoteBubbles(this.scenePool);
      actGroup.add(emotes.root);
      // Faces on objects: eyes and a mouth on the prop's front, speaking for its character.
      const faces: MountedActStage["faces"] = [];
      for (const propSpec of act.props) {
        if (!propSpec.face) continue;
        const root = catalogProps.get(propSpec.id)?.root ?? mountedCustomProps.find((cp) => cp.id === propSpec.id)?.root;
        const solvedP = baseLayoutAtZero.entities.get(propSpec.id);
        if (!root || !solvedP) continue;
        const [w, h, d] = solvedP.dimensions;
        const face = new ObjectFace({
          pool: this.scenePool,
          width: w,
          height: h,
          depthZ: d / 2,
          centreY: h * propSpec.face.heightFrac,
          seed: (scene.seed + faces.length * 17) >>> 0,
        });
        root.add(face.root);
        faces.push({
          propId: propSpec.id,
          face,
          ...(propSpec.face.speakerId ? { speakerId: propSpec.face.speakerId } : {}),
          expression: propSpec.face.expression,
        });
      }

      let horizonDome: InfiniteHorizonDome | undefined;
      if (
        scene.styleId === "cinema-3d" &&
        act.environment.builder !== "editorial_cyclorama" &&
        act.environment.builder !== "whitebox_arena" &&
        !lightPlan?.indoor
      ) {
        horizonDome = new InfiniteHorizonDome({
          builder: act.environment.builder,
          lightMood: act.environment.lightMood,
          timeOfDay01: act.environment.timeOfDay01,
          seed: scene.seed ^ (act.index * 7919),
          pool: this.scenePool,
          ...(lightPlan ? { plan: lightPlan } : {}),
        });
        actGroup.add(horizonDome.root);
      }

      this.scene3d.add(actGroup);
      this.actStages.set(act.id, {
        act,
        group: actGroup,
        lightingRig,
        shadowCasters,
        ...(lightPlan?.fogDensity !== undefined
          ? { planFog: new THREE.FogExp2(new THREE.Color(lightPlan.fogColorHex ?? "#b8c4d0").getHex(), lightPlan.fogDensity) }
          : {}),
        ...(shadowLight ? { shadowLight, baseShadowOffset } : {}),
        wallBoxes: env.wallBoxes,
        ...(env.updateAt ? { updateEnvironmentAt: env.updateAt } : {}),
        catalogProps,
        customProps: mountedCustomProps,
        customSocketsMap,
        baseLayoutAtZero,
        hasWalkTo,
        atmosphereFx,
        microVfx,
        crowds,
        faces,
        emotes,
        ...(horizonDome ? { horizonDome } : {}),
      });
    }

    const firstStage = this.actStages.values().next().value;
    if (firstStage) {
      this.scene3d.background =
        firstStage.lightingRig.backgroundTexture ?? firstStage.lightingRig.backgroundColor;
      this.scene3d.fog = firstStage.lightingRig.fog;
      this.activeWallBoxes = firstStage.wallBoxes;
      this.activeLayout = firstStage.baseLayoutAtZero;
    }

    // 6. Build Custom Beats
    for (const beat of scene.beats) {
      if (!beat.customBeatModule) continue;
      const def = customBeats?.get(beat.customBeatModule) ?? customBeats?.get(beat.id);
      if (!def) continue;
      const timing = wordMap.beats.find((b) => b.beatId === beat.id);
      const ctx = createSandboxContext({
        episodeSeed: scene.seed,
        moduleId: `beat:${beat.id}`,
        stylePack,
        styleParams: scene.styleParams,
        pool: this.scenePool,
      });
      const root = this.scenePool.trackObject3D(def.build(ctx));
      this.customBeats.push({
        beatId: beat.id,
        startSec: timing?.startSec ?? 0,
        endSec: timing?.endSec ?? wordMap.totalDurationSec,
        definition: def,
        ctx,
        root,
      });
      this.scene3d.add(root);
    }

    // 7. Build MSTK Simulation Tracks
    if (scene.bakedTracks.length > 0 && bakedTracks) {
      this.takePlayer.buildTracks({
        trackRefs: scene.bakedTracks,
        decodedBuffers: bakedTracks,
        wordMap,
        stylePack,
        styleParams: scene.styleParams,
        pool: this.scenePool,
      });
    }

    // 8. Precompute language-aware caption chunks & resolved `hudOverlays` using real 2D canvas font metrics
    this.layoutCaptions();

    this.activeHudOverlays = [];
    for (const beat of scene.beats) {
      for (let hIdx = 0; hIdx < beat.hudOverlays.length; hIdx += 1) {
        const ov = beat.hudOverlays[hIdx]!;
        const startSec = resolveTimeAnchor(ov.at, wordMap).sec;
        this.activeHudOverlays.push({
          id: `${beat.id}-hud-${hIdx}`,
          startSec,
          endSec: startSec + ov.durationSec,
          kind: ov.kind,
          content: ov.content,
          ...(ov.targetId ? { targetId: ov.targetId } : {}),
        });
      }
    }

    this.activeInfographicWidgets = (scene.hudTrack ?? []).map((widget) => {
      const startSec = resolveTimeAnchor(widget.at, wordMap).sec;
      return {
        widget,
        startSec,
        endSec: startSec + widget.durationSec,
      };
    });
    // Pre-warm every act once (shader programs and textures), so the first frame of each act
    // never stalls; frustum culling stays on (it only skips what the camera cannot see).
    this.prewarmActs();
  }

  /**
   * Shows one act and puts the scene into its look (visibility, shadow casters, background, fog,
   * exposure, image-based light). Rendering and shader pre-warming both go through here, so
   * pre-warmed programs are exactly the ones a frame uses.
   */
  /** Brand Kit caption preset and watermark for the preview and every export frame. */
  setBrandOverlay(brand: BrandOverlaySpec | undefined): void {
    this.brandOverlay = brand;
    this.lastHudStateKey = "";
    if (this.activeLoad) this.layoutCaptions();
    this.renderAt(this.currentTimeSec);
  }

  /** Splits the narration into caption chunks with the drawn font's real metrics. */
  private layoutCaptions(): void {
    if (!this.activeLoad) return;
    const { scene, wordMap } = this.activeLoad;
    const stylePack = this.registry.get(scene.styleId);
    const preset = this.brandOverlay?.caption;
    this.lastHudStateKey = "";
    if (preset) {
      const spec = getCanvasSafeZoneSpec(scene.canvasFormat);
      this.hudCtx2d.font = presetFontCss(preset, scene.canvasFormat);
      this.activeCaptionChunks = computeCaptionChunks(wordMap, {
        canvasFormat: scene.canvasFormat,
        fontFamily: preset.fontFamily,
        fontSizePx: presetFontPx(preset, scene.canvasFormat),
        maxWordsPerPill: Math.min(4, Math.max(1, Math.round(preset.maxWords))),
        anchorY: presetAnchorY(preset, spec),
        transformText: (t) => presetDisplayText(preset, t),
        measureTextPx: (str) => this.hudCtx2d.measureText(str).width,
      });
      return;
    }
    const effectiveCaptionMode =
      scene.captionStyle === "none"
        ? "none"
        : scene.captionStyle === "cinema_clean" ||
            (scene.captionStyle !== "karaoke_pill" &&
              scene.canvasFormat === "16:9" &&
              scene.styleId === "cinema-3d")
          ? "cinema_clean"
          : "karaoke_pill";
    const fontSizePx =
      effectiveCaptionMode === "cinema_clean"
        ? scene.canvasFormat === "16:9"
          ? 52
          : 58
        : scene.canvasFormat === "16:9"
          ? 46
          : 52;
    this.hudCtx2d.font = `${effectiveCaptionMode === "cinema_clean" ? 900 : 700} ${fontSizePx}px "${stylePack.captionTheme.fontFamily}", sans-serif`;
    this.lastHudStateKey = "";
    this.activeCaptionChunks = computeCaptionChunks(wordMap, {
      canvasFormat: scene.canvasFormat,
      fontFamily: stylePack.captionTheme.fontFamily,
      fontSizePx,
      maxWordsPerPill: effectiveCaptionMode === "cinema_clean" ? 3 : 4,
      measureTextPx: (str) => this.hudCtx2d.measureText(str).width,
    });

  }

  private applyActLook(active: MountedActStage, styleId: string): void {
    for (const [actId, stage] of this.actStages) {
      const isActActive = actId === active.act.id;
      stage.group.visible = isActActive;
      // Only the lights the pack made shadow casters cast, and only on the visible act: every
      // light has a `.shadow`, and a fill, rim or point light casting would add whole shadow
      // passes (six for a point light) and stray double shadows.
      for (const light of stage.shadowCasters) light.castShadow = isActActive;
    }
    this.scene3d.background =
      active.act.environment.lightPlan?.indoor && active.planFog
        ? active.planFog.color
        : (active.lightingRig.backgroundTexture ?? active.lightingRig.backgroundColor);
    this.scene3d.fog =
      active.planFog ??
      (active.horizonDome && active.act.environment.builder !== "interior_room"
        ? active.horizonDome.matchingFog
        : active.lightingRig.fog);
    this.postProcessor.setExposure(active.act.environment.lightPlan?.exposure ?? 1);
    this.eyeLight.intensity = active.act.environment.lightPlan?.cameraFill ?? 0;
    {
      // Unlit puff sprites (steam, dust) take the set's overall light level.
      const plan = active.act.environment.lightPlan;
      active.microVfx.setLightLevel(plan ? (plan.key * 0.35 + plan.hemi * 0.65) / 1.4 : 1);
    }
    if (styleId === "ink-storybook" || styleId === "illustrated-2d") {
      this.scene3d.environment = null;
      this.scene3d.environmentIntensity = 1.0;
    } else if (
      styleId === "cinema-3d" &&
      active.act.environment.builder !== "interior_room" &&
      active.act.environment.builder !== "editorial_cyclorama" &&
      active.act.environment.builder !== "whitebox_arena"
    ) {
      this.scene3d.environment = this.getOrBakeCinemaSkyEnvTexture(
        active.act.environment.lightMood,
        active.act.environment.timeOfDay01,
      );
      this.scene3d.environmentIntensity =
        active.act.environment.lightMood === "daylight" ||
        active.act.environment.lightMood === "studio_bright"
          ? 0.34
          : 0.62;
    } else {
      this.scene3d.environment = this.studioEnvTarget.texture;
      this.scene3d.environmentIntensity = 0.75;
    }
    // Light probe: the set's own surroundings (its walls, ground and sky) light and reflect in
    // its things, so a red room tints its props red and a wet street mirrors its buildings.
    if (this.scene3d.environment && styleId !== "ink-storybook" && styleId !== "illustrated-2d") {
      const probe = this.bakeSetProbe(active);
      if (probe) this.scene3d.environment = probe;
    }
    // Image-based light is sky bounce too: a planned night or a dim room gets less of it.
    const activePlan = active.act.environment.lightPlan;
    if (activePlan && this.scene3d.environment) {
      this.scene3d.environmentIntensity = Math.min(1, Math.max(0.04, activePlan.hemi * 0.42));
    }
  }

  private bakeSetProbe(active: MountedActStage): THREE.Texture | null {
    const key = active.act.id;
    const cached = this.setProbes.get(key);
    if (cached) return cached.texture;
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const autoClear = this.renderer.autoClear;
      const at = active.group.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 1.6, 0));
      const target = pmrem.fromScene(this.scene3d, 0.04, 0.1, 160, { size: 128, position: at });
      this.renderer.autoClear = autoClear;
      pmrem.dispose();
      this.setProbes.set(key, target);
      return target.texture;
    } catch {
      return null;
    }
  }

  private disposeSetProbes(): void {
    for (const t of this.setProbes.values()) t.dispose();
    this.setProbes.clear();
  }

  private prewarmActs(): void {
    const styleId = this.activeLoad?.scene.styleId ?? "";
    for (const stage of this.actStages.values()) {
      this.applyActLook(stage, styleId);
      this.renderer.compile(this.scene3d, this.camera);
    }
    const seen = new Set<THREE.Texture>();
    this.scene3d.traverse((obj) => {
      const mat = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      for (const m of Array.isArray(mat) ? mat : [mat]) {
        for (const value of Object.values(m)) {
          const tex = value as THREE.Texture;
          if (tex?.isTexture && !seen.has(tex) && tex.image) {
            seen.add(tex);
            this.renderer.initTexture(tex);
          }
        }
      }
    });
  }

  dispose(): void {
    this.clearSceneGraphResources().disposeAll();
    this.scene3d.environment = null;
    for (const target of this.skyEnvCache.values()) {
      target.dispose();
    }
    this.skyEnvCache.clear();
    this.studioEnvTarget.dispose();
    this.contactShadowTex.dispose();
    this.postProcessor.dispose();
    this.renderer.dispose();
  }
}
