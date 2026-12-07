import { matchUniversalCatalogArchetype } from "@mehan-studio/assets-core";
import {
  type DecodedTakeBuffer,
  type EpisodeWordMap,
  resolveTimeAnchor,
  type SceneDocumentV1,
  SceneDocumentV1Schema,
} from "@mehan-studio/schema";
import type { BeatModuleDefinition, PropModuleDefinition } from "@mehan-studio/sdk-sandbox";
import {
  defaultStyleRegistry,
  type LightingRigResult,
  type StylePackRegistry,
  type StyleQualityTier,
} from "@mehan-studio/styles";
import * as THREE from "three";
import { evaluateCameraAt } from "../camera/CameraSolver.js";
import { StageAtmosphereFx } from "../fx/StageAtmosphereFx.js";
import {
  type CaptionPillChunk,
  computeCaptionChunks,
  getCanvasSafeZoneSpec,
  type ResolvedHudOverlayItem,
  renderHudCanvasAt,
} from "../hud/CaptionHudLayer.js";
import { DisposablePool } from "../math/DeterministicRng.js";
import { type SolvedSceneLayout, solveScenePlacements } from "../placement/SocketSolver.js";
import { StylePostProcessor } from "../post/StylePostProcessor.js";
import { MehanRig } from "../rig/MehanRig.js";
import {
  createSandboxContext,
  type MountedCustomBeat,
  type MountedCustomProp,
} from "../sandbox/CustomHost.js";
import { TakePlayer } from "../takes/TakePlayer.js";
import { evaluateClayDropAt } from "../transitions/ClayDrop.js";
import {
  applyObjectCutawayPlane,
  hasRegisteredGlbAsset,
  resolveSand3dRuntimeAssetId,
} from "../world/ArticulatedGlb.js";
import {
  type BuiltCatalogProp,
  buildCatalogPropObject,
  buildEnvironmentWorld,
} from "../world/KitbashCore.js";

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

export class StageRuntime {
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene3d = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly registry: StylePackRegistry;

  private readonly hudCanvas: HTMLCanvasElement;
  private readonly hudCtx2d: CanvasRenderingContext2D;
  private readonly postProcessor: StylePostProcessor;
  private readonly studioEnvTarget: THREE.WebGLRenderTarget;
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
  private atmosphereFx: StageAtmosphereFx | null = null;
  private lightingRig: LightingRigResult | null = null;

  private readonly actors = new Map<string, MehanRig>();
  private readonly catalogProps = new Map<string, BuiltCatalogProp>();
  private readonly customProps: MountedCustomProp[] = [];
  private readonly customPropCutaways = new Map<
    string,
    { plane: THREE.Plane; sides: Map<THREE.Material, THREE.Side> }
  >();
  private readonly customBeats: MountedCustomBeat[] = [];
  private currentTimeSec = 0;
  private lastHudStateKey = "";

  constructor(options: StageInitOptions) {
    this.canvas = options.canvas;
    this.quality = options.quality ?? "ultra";
    this.registry = options.styleRegistry ?? defaultStyleRegistry;

    const width = this.canvas.width || 1080;
    const height = this.canvas.height || 1920;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.localClippingEnabled = true;
    this.renderer.autoClear = false;

    this.studioEnvTarget = createProceduralStudioEnvTarget(this.renderer);
    this.camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 140);
    this.scene3d.add(this.takePlayer.root);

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
      this.quality === "ultra" ? 4 : 0,
    );
  }

  loadEpisode(options: LoadEpisodeOptions): void {
    const validatedScene = SceneDocumentV1Schema.parse(options.scene);
    this.activeLoad = { ...options, scene: validatedScene };
    this.resizeToFormat(validatedScene.canvasFormat);
    this.rebuildSceneGraph();
    this.renderAt(0);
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
    this.rebuildSceneGraph();
    this.renderAt(this.currentTimeSec);
  }

  setQuality(quality: StyleQualityTier): void {
    if (this.quality === quality) return;
    this.quality = quality;
    this.postProcessor.setMultisampleCount(quality === "ultra" ? 4 : 0);
    if (this.activeLoad) {
      this.rebuildSceneGraph();
      this.renderAt(this.currentTimeSec);
    }
  }

  /**
   * Rebuilds the scene graph and re-renders at `currentTimeSec` after external `sand3d` `.glb`
   * assets finish asynchronous hydration into `ArticulatedGlb`.
   */
  refreshHydratedAssets(): void {
    if (!this.activeLoad) return;
    this.rebuildSceneGraph();
    this.renderAt(this.currentTimeSec);
  }

  seek(timeSec: number): void {
    this.renderAt(timeSec);
  }

  /**
   * Pure deterministic frame renderer: `renderAt(4.5) -> renderAt(16.8) -> renderAt(4.5)`
   * produces 100% byte-identical canvas pixels across all StylePacks and custom beats.
   */
  renderAt(timeSec: number): void {
    if (!this.activeLoad || !this.activeLayout) return;
    this.currentTimeSec = Math.max(0, timeSec);
    const { scene, wordMap, speechRmsAt } = this.activeLoad;
    const stylePack = this.registry.get(scene.styleId);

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

    const evaluateSinglePropAt = (propSpec: SceneDocumentV1["props"][number], propOrderIdx: number): void => {
      const solved = this.activeLayout?.entities.get(propSpec.id);
      if (!solved) return;

      const clay = evaluateClayDropAt(
        this.currentTimeSec,
        propOrderIdx,
        scene.introTransition === "clay_drop",
      );

      const builtCat = this.catalogProps.get(propSpec.id);
      const customMounted = this.customProps.find((cp) => cp.id === propSpec.id);
      const targetGroup = builtCat?.root ?? customMounted?.root;
      if (!targetGroup) return;

      if (propSpec.placement.mode === "hold") {
        const holderRig = this.actors.get(propSpec.placement.actorId);
        if (holderRig) {
          const handWorld = holderRig.getHandWorldTransform(propSpec.placement.hand);
          targetGroup.position.copy(handWorld.position);
          targetGroup.quaternion.copy(handWorld.quaternion);
          targetGroup.scale.set(
            solved.scale * clay.scaleXZ,
            solved.scale * clay.scaleY,
            solved.scale * clay.scaleXZ,
          );
        }
      } else {
        targetGroup.position.set(
          solved.position[0],
          solved.position[1] + clay.yOffset,
          solved.position[2],
        );
        targetGroup.rotation.set(
          (solved.rotationDeg[0] * Math.PI) / 180,
          (solved.rotationDeg[1] * Math.PI) / 180,
          (solved.rotationDeg[2] * Math.PI) / 180,
        );
        targetGroup.scale.set(
          solved.scale * clay.scaleXZ,
          solved.scale * clay.scaleY,
          solved.scale * clay.scaleXZ,
        );
      }

      // Stateless deterministic articulated joint (`s3d_joint`) actuation via `beat.propActions`
      if (builtCat?.resetJoints) {
        builtCat.resetJoints();
        if (builtCat.setJointValue) {
          const actionsForProp: Array<{
            joint: string;
            startSec: number;
            durationSec: number;
            target: number;
          }> = [];
          for (const beat of scene.beats) {
            for (const pa of beat.propActions) {
              if (pa.propId !== propSpec.id) continue;
              actionsForProp.push({
                joint: pa.joint,
                startSec: resolveTimeAnchor(pa.at, wordMap).sec,
                durationSec: Math.max(1e-4, pa.durationSec ?? 0.6),
                target: pa.target,
              });
            }
          }
          if (actionsForProp.length > 0) {
            actionsForProp.sort((a, b) => a.startSec - b.startSec);
            const jointValues = new Map<string, number>();
            for (const act of actionsForProp) {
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
        }
      }

      builtCat?.setExplode01?.(propSpec.explode01 ?? 0);
      builtCat?.updateAt?.(this.currentTimeSec);
      customMounted?.definition.update?.(this.currentTimeSec, customMounted.ctx, customMounted.root);

      const centerHeightY = solved.dimensions[1] * 0.5;
      if (builtCat?.setCutaway) {
        builtCat.setCutaway(propSpec.cutaway, centerHeightY);
      } else if (customMounted) {
        let holder = this.customPropCutaways.get(propSpec.id);
        if (!holder) {
          holder = { plane: new THREE.Plane(), sides: new Map() };
          this.customPropCutaways.set(propSpec.id, holder);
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
    for (let pIdx = 0; pIdx < scene.props.length; pIdx += 1) {
      const propSpec = scene.props[pIdx]!;
      if (propSpec.placement.mode !== "hold") {
        evaluateSinglePropAt(propSpec, scene.cast.length + pIdx);
      }
    }

    // 3b. Position all cast roots first (preserving 100% stateless cross-actor `lookAtId` determinism)
    for (let cIdx = 0; cIdx < scene.cast.length; cIdx += 1) {
      const actorSpec = scene.cast[cIdx]!;
      const rig = this.actors.get(actorSpec.id);
      const solved = this.activeLayout.entities.get(actorSpec.id);
      if (!rig || !solved) continue;

      const clay = evaluateClayDropAt(
        this.currentTimeSec,
        cIdx,
        scene.introTransition === "clay_drop",
      );
      rig.root.position.set(
        solved.position[0],
        solved.position[1] + clay.yOffset,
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

    // 3c. Evaluate cast rigs (deterministic pose + speaker-gated Life-Rig jaw & visemes)
    for (const actorSpec of scene.cast) {
      const rig = this.actors.get(actorSpec.id);
      const solved = this.activeLayout.entities.get(actorSpec.id);
      if (!rig || !solved) continue;

      let activeClip = "idle";
      let clipLocalSec = this.currentTimeSec;
      let lookAtWorldPos: THREE.Vector3 | undefined;

      for (const beat of scene.beats) {
        for (const act of beat.actions) {
          if (act.actorId !== actorSpec.id) continue;
          const actSec = resolveTimeAnchor(act.at, wordMap).sec;
          if (actSec <= this.currentTimeSec + 1e-6) {
            activeClip = act.clip;
            clipLocalSec = Math.max(0, this.currentTimeSec - actSec);
            if (act.lookAtId) {
              const dynPos = dynamicPositions.get(act.lookAtId);
              const liveActor = this.actors.get(act.lookAtId);
              const liveCatProp = this.catalogProps.get(act.lookAtId)?.root;
              const liveCustomProp = this.customProps.find((cp) => cp.id === act.lookAtId)?.root;
              const lookTarget = this.activeLayout.entities.get(act.lookAtId);
              if (dynPos) {
                lookAtWorldPos = dynPos.clone();
              } else if (liveActor) {
                const actorH = lookTarget ? lookTarget.dimensions[1] * 0.88 : 1.52;
                lookAtWorldPos = new THREE.Vector3(
                  liveActor.root.position.x,
                  liveActor.root.position.y + actorH,
                  liveActor.root.position.z,
                );
              } else if (liveCatProp || liveCustomProp) {
                const grp = (liveCatProp ?? liveCustomProp)!;
                const hOff = lookTarget ? lookTarget.dimensions[1] * 0.6 : 0.35;
                lookAtWorldPos = new THREE.Vector3(grp.position.x, grp.position.y + hOff, grp.position.z);
              } else if (lookTarget) {
                lookAtWorldPos = new THREE.Vector3(
                  lookTarget.position[0],
                  lookTarget.position[1] + lookTarget.dimensions[1] * 0.7,
                  lookTarget.position[2],
                );
              }
            }
          }
        }
      }

      const isSpeakingThisActor = activeBeat?.speaker === `actor:${actorSpec.id}`;
      rig.evaluateAt({
        timeSec: this.currentTimeSec,
        activeClip,
        clipLocalSec,
        isSpeakingThisActor,
        speechRms01: isSpeakingThisActor ? rms01 : 0,
        activeWordText: isSpeakingThisActor ? activeWord?.display : undefined,
        lookAtWorldPos,
      });
    }

    // 3d. Evaluate hand-held props AFTER cast rigs so hand sockets reflect current-frame arm poses
    for (let pIdx = 0; pIdx < scene.props.length; pIdx += 1) {
      const propSpec = scene.props[pIdx]!;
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

    // 5. Evaluate stateless atmosphere VFX (`cueEffects`)
    this.atmosphereFx?.evaluateAt(this.currentTimeSec);

    // 6. Solve deterministic camera pose & frustum
    const camPose = evaluateCameraAt({
      scene,
      wordMap,
      layout: this.activeLayout,
      timeSec: this.currentTimeSec,
      wallBoxes: this.activeWallBoxes,
      dynamicEntityPositions: dynamicPositions,
    });
    this.camera.position.copy(camPose.position);
    this.camera.fov = camPose.fovDeg;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(camPose.target);
    this.camera.updateMatrixWorld(true);

    // 7. Project any targeted `hudOverlays` into normalized 2D screen coordinates & draw HUD canvas
    const projVec = new THREE.Vector3();
    const resolvedOverlays: ResolvedHudOverlayItem[] = this.activeHudOverlays.map((ov) => {
      if (!ov.targetId || !this.activeLayout) return ov;
      const dynPos = dynamicPositions.get(ov.targetId);
      const targetEnt = this.activeLayout.entities.get(ov.targetId);
      const liveActor = this.actors.get(ov.targetId);
      const liveProp =
        this.catalogProps.get(ov.targetId)?.root ??
        this.customProps.find((cp) => cp.id === ov.targetId)?.root;
      if (dynPos) {
        projVec.copy(dynPos);
      } else if (liveActor) {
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
      theme: stylePack.captionTheme,
      canvasFormat: scene.canvasFormat,
      timeSec: this.currentTimeSec,
      previousStateKey: this.lastHudStateKey,
    });
    this.lastHudStateKey = hudUpdate.stateKey;

    const postConfig = stylePack.resolvePostConfig(this.quality, scene.styleParams);
    this.postProcessor.render({
      renderer: this.renderer,
      scene: this.scene3d,
      camera: this.camera,
      postConfig,
      timeSec: this.currentTimeSec,
      hudDirty: hudUpdate.didRedraw,
    });
  }

  getMemoryStats(): StageMemoryStats {
    return {
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures,
      programs: this.renderer.info.programs?.length ?? 0,
    };
  }

  private clearSceneGraphResources(): void {
    this.takePlayer.clear();
    if (this.lightingRig) {
      this.scene3d.remove(this.lightingRig.root);
      this.lightingRig.dispose();
      this.lightingRig = null;
    }

    const toRemove: THREE.Object3D[] = [];
    for (const child of this.scene3d.children) {
      if (child !== this.takePlayer.root) {
        toRemove.push(child);
      }
    }
    for (const obj of toRemove) {
      this.scene3d.remove(obj);
    }

    this.actors.clear();
    this.catalogProps.clear();
    this.customProps.length = 0;
    this.customPropCutaways.clear();
    this.customBeats.length = 0;
    this.activeHudOverlays = [];
    this.atmosphereFx = null;
    this.scenePool.disposeAll();
    this.renderer.renderLists.dispose();
  }

  private rebuildSceneGraph(): void {
    this.clearSceneGraphResources();
    if (!this.activeLoad) return;

    const { scene, wordMap, customProps, customBeats, bakedTracks } = this.activeLoad;
    const stylePack = this.registry.get(scene.styleId);

    // 1. Lighting & Atmosphere (`backgroundTexture` 4-stop sky gradient when provided!)
    this.lightingRig = stylePack.buildLighting(
      scene.environment.lightMood,
      scene.environment.timeOfDay01,
      this.quality,
      scene.styleParams,
    );
    this.scene3d.background =
      this.lightingRig.backgroundTexture ?? this.lightingRig.backgroundColor;
    this.scene3d.fog = this.lightingRig.fog;
    this.scene3d.environment =
      scene.styleId === "ink-storybook" || scene.styleId === "illustrated-2d"
        ? null
        : this.studioEnvTarget.texture;
    this.scene3d.add(this.lightingRig.root);

    // 2. Environment World
    const env = buildEnvironmentWorld({
      environment: scene.environment,
      stylePack,
      styleParams: scene.styleParams,
      pool: this.scenePool,
    });
    this.activeWallBoxes = env.wallBoxes;
    this.scene3d.add(env.root);

    // 3. Solve semantic placements (including custom parametric prop sockets)
    const customSocketsMap = new Map<
      string,
      Record<string, { position: [number, number, number]; rotationDeg?: [number, number, number] }>
    >();
    if (customProps) {
      for (const propSpec of scene.props) {
        if (propSpec.source.type !== "parametric") continue;
        const def =
          customProps.get(propSpec.source.modulePath) ?? customProps.get(propSpec.id);
        if (def?.sockets) {
          customSocketsMap.set(propSpec.id, def.sockets);
        }
      }
    }
    this.activeLayout = solveScenePlacements(scene, new Map(), customSocketsMap);

    // 4. Build Cast Rigs
    for (const actorSpec of scene.cast) {
      const rig = new MehanRig({
        actorId: actorSpec.id,
        costumeId: actorSpec.costumeId,
        bodyBuild: actorSpec.bodyBuild,
        seed: scene.seed,
        stylePack,
        styleParams: scene.styleParams,
        pool: this.scenePool,
      });
      this.actors.set(actorSpec.id, rig);
      this.scene3d.add(rig.root);
    }

    // 5. Build Catalog, Sand3D 100K, & Custom Parametric Props
    for (const propSpec of scene.props) {
      if (propSpec.source.type === "catalog") {
        const built = buildCatalogPropObject({
          propId: propSpec.id,
          assetId: propSpec.source.assetId,
          seed: scene.seed,
          stylePack,
          styleParams: scene.styleParams,
          pool: this.scenePool,
        });
        this.catalogProps.set(propSpec.id, built);
        this.scene3d.add(built.root);
      } else if (propSpec.source.type === "sand3d") {
        const runtimeId = resolveSand3dRuntimeAssetId(propSpec.source);
        const effectiveAssetId = hasRegisteredGlbAsset(runtimeId)
          ? runtimeId
          : (propSpec.source.fallbackAssetId ??
            matchUniversalCatalogArchetype(propSpec.source.query).id);
        const built = buildCatalogPropObject({
          propId: propSpec.id,
          assetId: effectiveAssetId,
          seed: scene.seed,
          stylePack,
          styleParams: scene.styleParams,
          pool: this.scenePool,
        });
        this.catalogProps.set(propSpec.id, built);
        this.scene3d.add(built.root);
      } else {
        const def =
          customProps?.get(propSpec.source.modulePath) ?? customProps?.get(propSpec.id);
        if (def) {
          const ctx = createSandboxContext({
            episodeSeed: scene.seed,
            moduleId: `prop:${propSpec.id}`,
            stylePack,
            styleParams: scene.styleParams,
            pool: this.scenePool,
          });
          const root = this.scenePool.trackObject3D(def.build(ctx));
          this.customProps.push({ id: propSpec.id, definition: def, ctx, root });
          this.scene3d.add(root);
        }
      }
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

    // 7. Build MSTK Simulation Tracks & Stateless Atmosphere VFX (`140` living motes + landing dust)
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

    this.atmosphereFx = new StageAtmosphereFx({
      scene,
      layout: this.activeLayout,
      pool: this.scenePool,
    });
    this.scene3d.add(this.atmosphereFx.root);

    // 8. Precompute language-aware caption chunks & resolved `hudOverlays` using real 2D canvas font metrics
    const fontSizePx = scene.canvasFormat === "16:9" ? 46 : 52;
    this.hudCtx2d.font = `700 ${fontSizePx}px "${stylePack.captionTheme.fontFamily}", sans-serif`;
    this.lastHudStateKey = "";
    this.activeCaptionChunks = computeCaptionChunks(wordMap, {
      canvasFormat: scene.canvasFormat,
      fontFamily: stylePack.captionTheme.fontFamily,
      fontSizePx,
      measureTextPx: (str) => this.hudCtx2d.measureText(str).width,
    });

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
  }

  dispose(): void {
    this.clearSceneGraphResources();
    this.scene3d.environment = null;
    this.studioEnvTarget.dispose();
    this.postProcessor.dispose();
    this.renderer.dispose();
  }
}
