import { findCatalogProp, findMotionClipById } from "@mehan-studio/assets-core";
import type { CastAccessory, FoundryRigContract } from "@mehan-studio/schema";
import type { StylePackDefinition, StyleQualityTier } from "@mehan-studio/styles";
import * as THREE from "three";
import { buildAccessoryGroup, KIT_ONLY_ACCESSORIES, measureHeadFit } from "./AccessoryKit.js";
import { batchRigidMeshes } from "../core/StaticBatcher.js";
import type { DisposablePool } from "../math/DeterministicRng.js";
import { evaluateMotionClipsAt } from "../math/MotionClipEvaluator.js";
import { evaluateActorSpringImpulse } from "../math/SpringBounceKinematics.js";
import {
  type ArticulatedJointSpec,
  getOrParseCatalogGlbTemplate,
} from "../world/ArticulatedGlb.js";
import { type BuiltCatalogProp, buildCatalogPropObject } from "../world/KitbashCore.js";
import { ExpressiveFaceOverlay, inferExpressionFromClip } from "./ExpressiveFaceOverlay.js";
import {
  applyRetargetedCharacterPresetToGlb,
  applySpeechAndLookAtToGlb,
  computeAxisAlignmentSign,
  resolveActualHumanoidJointId,
  retargetMehanRigPoseToHumanoidJoints,
} from "./HumanoidRigRetargeter.js";
import { evaluateMehanRigPoseStatic, type PoseEvalInput } from "./MehanRig.js";

/**
 * Shared runtime contract satisfied by both built-in procedural rigs (`MehanRig`)
 * and custom `mehan-rig/v1` `.glb` actors (`CustomGlbActorRig`).
 */
export interface StageCastActor {
  readonly actorId: string;
  readonly root: THREE.Group;
  evaluateAt(input: PoseEvalInput): void;
  getHandWorldTransform(hand: "left" | "right"): {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  };
  getChestWorldPosition(out?: THREE.Vector3): THREE.Vector3;
}

export interface BuildCustomGlbActorOptions {
  actorId: string;
  assetId: string;
  seed: number;
  stylePack: StylePackDefinition;
  styleParams?: Record<string, string | number | boolean>;
  accentColor?: string;
  accessory?: CastAccessory;
  preferProxy?: boolean;
  quality?: StyleQualityTier;
  pool: DisposablePool;
}

interface EvaluatedPoseBundle {
  posOffset: [number, number, number];
  rotRadOffset: [number, number, number];
  scaleMul: [number, number, number];
  jointValues: Map<string, number>;
}

// Hide ALL static baked 3D face parts (including the legacy 3D `nose` sphere that pierced the 2.5D mouth!)
const STATIC_FACE_PART_REGEX =
  /^(eye|eyebrow|brow|pupil|iris|mouth|smile|lip|nose)([_-].*)?$/i;

// Modular wardrobe nodes eligible for runtime `accentColor` tinting on Neutral NPC & custom variants
const RECOLORABLE_OUTFIT_REGEX =
  /^(npc_jacket|npc_vest|npc_shirt|npc_sleeve|npc_upper_sleeve|npc_forearm|npc_shoulder|jacket_back|jacket_front|jacket_shoulder|upper_sleeve|forearm|shoulder_[lr]_ball|elbow_[lr]_ball)/i;
const RECOLORABLE_TRIM_REGEX =
  /^(npc_collar|npc_hem|npc_pocket|npc_cuff|jacket_hem|jacket_pocket|collar_back|collar_shoulder|sleeve_cuff)/i;

/**
 * First-class film actor wrapper around any custom `mehan-rig/v1` `.glb` humanoid character
 * (e.g. `bank-alamehan-character`), granting full reference-grade acting continuity:
 * - Curved 2.5D Expressive Face Overlay mounted on `head_pitch_pivot` (10 vivid emotion states + real audio viseme mouth)
 * - Universal `0.25s` joint-space crossfading across ALL clips (`64 presets <-> motion-bank clips <-> walkTo`)
 * - Automatic `0.28s` return to alive `idle` / `sit` after non-looping clips finish (`0%` frozen statue!)
 * - Distance-locked zero-foot-slide walking (`walkDistanceM`)
 * - Smooth `lookAtId` eye-line glance & live `socket_hand_l` / `socket_hand_r` transforms
 */
export class CustomGlbActorRig implements StageCastActor {
  readonly actorId: string;
  readonly assetId: string;
  readonly root = new THREE.Group();

  private readonly innerMount = new THREE.Group();
  private readonly built: BuiltCatalogProp;
  private readonly joints: ReadonlyMap<string, ArticulatedJointSpec>;
  private readonly rig?: FoundryRigContract;
  private readonly restHeightM: number;
  private readonly seed: number;
  private readonly faceOverlay: ExpressiveFaceOverlay | null = null;
  private readonly hiddenStaticFaceNodes: THREE.Object3D[] = [];
  private readonly aPoseShoulderCompRad: number;

  constructor(options: BuildCustomGlbActorOptions) {
    this.actorId = options.actorId;
    this.assetId = options.assetId;
    this.seed = options.seed;
    this.root.name = `actor-glb-${options.actorId}`;
    this.innerMount.name = `actor-glb-inner-${options.actorId}`;

    this.built = buildCatalogPropObject({
      propId: `actor-${options.actorId}`,
      assetId: options.assetId,
      seed: options.seed,
      stylePack: options.stylePack,
      styleParams: options.styleParams,
      preferProxy: options.preferProxy ?? false,
      quality: options.quality ?? "ultra",
      pool: options.pool,
    });

    const template = getOrParseCatalogGlbTemplate(options.assetId, options.preferProxy ?? false);
    const catalogEntry = findCatalogProp(options.assetId);
    this.joints = template?.joints ?? new Map();
    this.rig = catalogEntry?.rig;
    const templateH = template ? Math.max(0.25, template.boundsMax[1] - template.boundsMin[1]) : 0;
    this.restHeightM = catalogEntry?.dimensions[1] ?? (templateH > 0.25 ? templateH : 1.48);

    // Calibrated A-pose rest shoulder compensation (`0.26 rad`) fades smoothly to 0 when arms raise overhead!
    const shAbd = this.joints.get("shoulder_l_abduct");
    this.aPoseShoulderCompRad = shAbd && shAbd.min <= -0.35 ? 0.26 : 0;

    // Optional runtime wardrobe recoloring for modular Neutral NPC / custom color variants
    const wantsRecolor =
      Boolean(options.accentColor) &&
      (options.assetId.includes("npc") ||
        (options.accentColor?.toLowerCase() !== "#2563eb" &&
          options.accentColor?.toLowerCase() !== "#3d6fcb"));
    if (wantsRecolor && options.accentColor) {
      const tintColor = new THREE.Color(options.accentColor);
      const trimColor = tintColor.clone().multiplyScalar(0.68);
      if (this.built.recolorMatchingParts) {
        this.built.recolorMatchingParts((nodeName: string) => {
          if (RECOLORABLE_OUTFIT_REGEX.test(nodeName)) return tintColor;
          if (RECOLORABLE_TRIM_REGEX.test(nodeName)) return trimColor;
          return null;
        });
      }
    }

    // Apply reference-short 2.5D Luminous Gouache Toon Shading + Crisp Inverted-Hull Ink Silhouette
    if (options.stylePack.manifest.id !== "whitebox-lab" && this.built.applyCharacterGouacheToonAndInk) {
      this.built.applyCharacterGouacheToonAndInk({
        inkColorHex: 0x161b26,
        outlineThicknessM: 0.0085,
        excludeNodeRegex: STATIC_FACE_PART_REGEX,
      });
    }

    // Mount curved 512px 2.5D Expressive Face Overlay mathematically 1:1 on `head_cranium`
    let headPivotObj: THREE.Object3D | null = null;
    let headCraniumObj: THREE.Object3D | null = null;
    let torsoPivotObj: THREE.Object3D | null = null;
    this.built.root.traverse((obj) => {
      if (obj.name === "head_pitch_pivot" || obj.name === "head_pitch") {
        headPivotObj = obj;
      }
      if (obj.name === "head_cranium") {
        headCraniumObj = obj;
      }
      if (obj.name === "spine_twist_pivot" || obj.name === "spine_twist") {
        torsoPivotObj = obj;
      }
      if (STATIC_FACE_PART_REGEX.test(obj.name)) {
        this.hiddenStaticFaceNodes.push(obj);
      }
    });

    // Measure `head_cranium` directly in `head_pitch_pivot` local space (immune to hair height!)
    let craniumRx = 0.1715;
    let craniumRy = 0.19425;
    let craniumRz = 0.18025;
    let craniumCenter: [number, number, number] = [0, 0.187, 0.012];
    if (headPivotObj && headCraniumObj) {
      this.built.root.updateMatrixWorld(true);
      const invHead = new THREE.Matrix4().copy((headPivotObj as THREE.Object3D).matrixWorld).invert();
      const box = new THREE.Box3();
      (headCraniumObj as THREE.Object3D).traverse((child) => {
        if (child instanceof THREE.Mesh && child.geometry) {
          child.geometry.computeBoundingBox();
          if (child.geometry.boundingBox) {
            const b = child.geometry.boundingBox.clone();
            const rel = new THREE.Matrix4().multiplyMatrices(invHead, child.matrixWorld);
            b.applyMatrix4(rel);
            box.union(b);
          }
        }
      });
      if (!box.isEmpty()) {
        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        box.getSize(size);
        box.getCenter(center);
        if (size.x > 0.05 && size.y > 0.05 && size.z > 0.05) {
          craniumRx = size.x * 0.5;
          craniumRy = size.y * 0.5;
          craniumRz = size.z * 0.5;
          craniumCenter = [center.x, center.y, center.z];
        }
      }
    }

    const scaleK = craniumRy / 0.19425;
    if (headPivotObj && this.hiddenStaticFaceNodes.length > 0) {
      for (const n of this.hiddenStaticFaceNodes) {
        n.visible = false;
      }
      // Exact 1:1 conformal match to measured `head_cranium` + 2.4mm outward clearance (zero clipping!)
      this.faceOverlay = new ExpressiveFaceOverlay({
        rx: craniumRx + 0.0026 * scaleK,
        ry: craniumRy + 0.0026 * scaleK,
        rz: craniumRz + 0.0028 * scaleK,
        centerOffset: craniumCenter,
        skinTintCss: "#f8c6af",
        halfPhiRad: 0.84,
        halfThetaRad: 0.60,
        pool: options.pool,
      });
      (headPivotObj as THREE.Object3D).add(this.faceOverlay.mesh);
    }

    // Optional modular 3D accessories (`cap`, `hardhat`, `glasses`, `headband`, `tie`) for NPC & Hero variety
    const acc = options.accessory ?? "none";
    if (acc !== "none" && headPivotObj) {
      const accentHex = options.accentColor ? new THREE.Color(options.accentColor).getHex() : 0x1e293b;
      const darkMat = options.pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: 0x1e293b }, options.styleParams),
      );
      const accMat = options.pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: accentHex }, options.styleParams),
      );
      const goldMat = options.pool.track(
        options.stylePack.createMaterial("metal", { tintHex: 0xf59e0b }, options.styleParams),
      );
      const safetyYellowMat = options.pool.track(
        options.stylePack.createMaterial("fabric", { tintHex: 0xf59e0b }, options.styleParams),
      );
      if ("roughness" in safetyYellowMat) {
        (safetyYellowMat as THREE.MeshStandardMaterial).roughness = 0.34;
      }
      const accGrp = new THREE.Group();
      accGrp.name = `actor_accessory_${acc}`;
      if (acc === "cap") {
        // Stylized reference-short engineer/conductor peaked cap
        const crown = new THREE.Mesh(
          options.pool.track(new THREE.CylinderGeometry(0.188 * scaleK, 0.176 * scaleK, 0.105 * scaleK, 22)),
          accMat,
        );
        crown.position.set(0, 0.365 * scaleK, 0.008 * scaleK);
        const band = new THREE.Mesh(
          options.pool.track(new THREE.CylinderGeometry(0.18 * scaleK, 0.18 * scaleK, 0.032 * scaleK, 22)),
          darkMat,
        );
        band.position.set(0, 0.32 * scaleK, 0.008 * scaleK);
        const brim = new THREE.Mesh(
          options.pool.track(new THREE.BoxGeometry(0.24 * scaleK, 0.022 * scaleK, 0.16 * scaleK)),
          darkMat,
        );
        brim.position.set(0, 0.312 * scaleK, 0.175 * scaleK);
        brim.rotation.x = 0.12;
        const badge = new THREE.Mesh(
          options.pool.track(new THREE.CylinderGeometry(0.028 * scaleK, 0.028 * scaleK, 0.014 * scaleK, 14)),
          goldMat,
        );
        badge.rotation.x = Math.PI * 0.5;
        badge.position.set(0, 0.358 * scaleK, 0.186 * scaleK);
        accGrp.add(crown, band, brim, badge);
        (headPivotObj as THREE.Object3D).add(accGrp);
      } else if (acc === "hardhat") {
        const dome = new THREE.Mesh(
          options.pool.track(new THREE.SphereGeometry(0.204 * scaleK, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.56)),
          safetyYellowMat,
        );
        dome.position.set(0, 0.294 * scaleK, -0.002 * scaleK);
        const crest = new THREE.Mesh(
          options.pool.track(new THREE.BoxGeometry(0.056 * scaleK, 0.045 * scaleK, 0.34 * scaleK)),
          safetyYellowMat,
        );
        crest.position.set(0, 0.482 * scaleK, -0.002 * scaleK);
        const rim = new THREE.Mesh(
          options.pool.track(new THREE.CylinderGeometry(0.218 * scaleK, 0.224 * scaleK, 0.024 * scaleK, 22)),
          safetyYellowMat,
        );
        rim.position.set(0, 0.302 * scaleK, 0.018 * scaleK);
        accGrp.add(dome, crest, rim);
        (headPivotObj as THREE.Object3D).add(accGrp);
      } else if (acc === "glasses") {
        const rimGeo = options.pool.track(new THREE.TorusGeometry(0.055 * scaleK, 0.0085 * scaleK, 10, 24));
        const gL = new THREE.Mesh(rimGeo, darkMat);
        gL.position.set(-0.064 * scaleK, 0.208 * scaleK, 0.194 * scaleK);
        const gR = new THREE.Mesh(rimGeo, darkMat);
        gR.position.set(0.064 * scaleK, 0.208 * scaleK, 0.194 * scaleK);
        const bridge = new THREE.Mesh(
          options.pool.track(new THREE.BoxGeometry(0.036 * scaleK, 0.009 * scaleK, 0.009 * scaleK)),
          darkMat,
        );
        bridge.position.set(0, 0.212 * scaleK, 0.196 * scaleK);
        accGrp.add(gL, gR, bridge);
        (headPivotObj as THREE.Object3D).add(accGrp);
      } else if (acc === "headband") {
        const band = new THREE.Mesh(
          options.pool.track(new THREE.TorusGeometry(0.186 * scaleK, 0.02 * scaleK, 10, 26)),
          accMat,
        );
        band.rotation.x = Math.PI * 0.5;
        band.position.set(0, 0.304 * scaleK, 0.006 * scaleK);
        accGrp.add(band);
        (headPivotObj as THREE.Object3D).add(accGrp);
      } else if (acc === "tie" && torsoPivotObj) {
        const tieMat = options.pool.track(
          options.stylePack.createMaterial("fabric", { tintHex: 0xb91c1c }, options.styleParams),
        );
        const knot = new THREE.Mesh(
          options.pool.track(new THREE.BoxGeometry(0.054 * scaleK, 0.042 * scaleK, 0.028 * scaleK)),
          tieMat,
        );
        knot.position.set(0, 0.265 * scaleK, 0.132 * scaleK);
        const blade = new THREE.Mesh(
          options.pool.track(new THREE.BoxGeometry(0.046 * scaleK, 0.22 * scaleK, 0.02 * scaleK)),
          tieMat,
        );
        blade.position.set(0, 0.145 * scaleK, 0.138 * scaleK);
        const clip = new THREE.Mesh(
          options.pool.track(new THREE.BoxGeometry(0.052 * scaleK, 0.012 * scaleK, 0.026 * scaleK)),
          goldMat,
        );
        clip.position.set(0, 0.165 * scaleK, 0.142 * scaleK);
        accGrp.add(knot, blade, clip);
        (torsoPivotObj as THREE.Object3D).add(accGrp);
      } else if (KIT_ONLY_ACCESSORIES.includes(acc)) {
        // Character Kit pieces (hats, crown, helmets, moustache, beard, scarf), in head units.
        // Hats sit on the hair's top (measured), face pieces on the skull.
        const fit = measureHeadFit(
          headPivotObj as THREE.Object3D,
          { centre: craniumCenter, radius: (craniumRx + craniumRy) * 0.5 },
          new Set(this.faceOverlay ? [this.faceOverlay.mesh] : []),
        );
        const kit = buildAccessoryGroup(acc, {
          pool: options.pool,
          stylePack: options.stylePack,
          ...(options.styleParams ? { styleParams: options.styleParams } : {}),
          accentHex,
          fit,
        });
        if (kit) (headPivotObj as THREE.Object3D).add(kit);
      }
    }

    // Rigid parts between joints become one mesh per material (hundreds of draw calls fewer).
    if (this.built.isMovableNode) {
      const movable = this.built.isMovableNode;
      batchRigidMeshes(this.built.root, {
        pool: options.pool,
        isAnchor: (node) => movable(node) || node === headPivotObj || node === torsoPivotObj,
      });
    }

    this.innerMount.add(this.built.root);
    this.root.add(this.innerMount);
  }

  private evaluateSingleClipBundle(
    rawClipId: string,
    clipLocalSec: number,
    input: PoseEvalInput,
  ): EvaluatedPoseBundle {
    const isSeated = Boolean(input.isSeated);
    const cleanClipId = rawClipId.replace(/^humanoid:/i, "").trim();
    const libraryClip = findMotionClipById(cleanClipId);

    const buildPresetBundle = (presetName: string, pLocalSec: number): EvaluatedPoseBundle => {
      const pose = evaluateMehanRigPoseStatic({
        actorId: this.actorId,
        seed: this.seed,
        timeSec: input.timeSec,
        activeClip: presetName,
        clipLocalSec: pLocalSec,
        isSeated,
        walkDistanceM: input.walkDistanceM,
      });
      const canonical = retargetMehanRigPoseToHumanoidJoints({
        pose,
        restHeightM: this.restHeightM,
        isSeated,
        isSpeaking: false,
        timeSec: input.timeSec,
        aPoseShoulderCompRad: this.aPoseShoulderCompRad,
      });
      const map = new Map<string, number>();
      for (const [slot, val] of Object.entries(canonical)) {
        const actualId = resolveActualHumanoidJointId(slot, this.joints, this.rig?.roles);
        if (!actualId) continue;
        const spec = this.joints.get(actualId);
        const sign = computeAxisAlignmentSign(slot, spec);
        const signed = val * sign;
        map.set(actualId, spec ? Math.max(spec.min, Math.min(spec.max, signed)) : signed);
      }
      return {
        posOffset: [0, 0, 0],
        rotRadOffset: [0, 0, 0],
        scaleMul: [1, 1, 1],
        jointValues: map,
      };
    };

    if (libraryClip) {
      const evaluated = evaluateMotionClipsAt({
        timeSec: Math.max(0, clipLocalSec),
        restHeightM: this.restHeightM,
        joints: this.joints,
        rig: this.rig,
        idleClip: libraryClip,
        sceneStartSec: 0,
      });
      const baseBundle: EvaluatedPoseBundle = {
        posOffset: evaluated.posOffset,
        rotRadOffset: evaluated.rotRadOffset,
        scaleMul: evaluated.scaleMul,
        jointValues: new Map(evaluated.jointValues),
      };

      // Anti-Statue-Freeze Guardrail: when a non-looping library clip finishes,
      // smoothly crossfade over 0.28s into an alive breathing idle/seated stance!
      if (!libraryClip.loop && clipLocalSec > libraryClip.durationSec) {
        const overSec = clipLocalSec - libraryClip.durationSec;
        const rawU = Math.min(1, overSec / 0.28);
        const easeU = rawU * rawU * (3 - 2 * rawU);
        const aliveIdle = buildPresetBundle(isSeated ? "sit" : "idle", overSec);
        return this.blendPoseBundles(baseBundle, aliveIdle, easeU);
      }

      return baseBundle;
    }

    return buildPresetBundle(cleanClipId, clipLocalSec);
  }

  private blendPoseBundles(
    a: EvaluatedPoseBundle,
    b: EvaluatedPoseBundle,
    w: number,
  ): EvaluatedPoseBundle {
    const u = Math.max(0, Math.min(1, w));
    const lerp3 = (
      x: [number, number, number],
      y: [number, number, number],
    ): [number, number, number] => [
      x[0] + (y[0] - x[0]) * u,
      x[1] + (y[1] - x[1]) * u,
      x[2] + (y[2] - x[2]) * u,
    ];
    const jointValues = new Map<string, number>();
    const allKeys = new Set<string>([...a.jointValues.keys(), ...b.jointValues.keys()]);
    for (const k of allKeys) {
      const va = a.jointValues.get(k) ?? this.built.getJointInitialValue?.(k) ?? 0;
      const vb = b.jointValues.get(k) ?? this.built.getJointInitialValue?.(k) ?? 0;
      jointValues.set(k, va + (vb - va) * u);
    }
    return {
      posOffset: lerp3(a.posOffset, b.posOffset),
      rotRadOffset: lerp3(a.rotRadOffset, b.rotRadOffset),
      scaleMul: lerp3(a.scaleMul, b.scaleMul),
      jointValues,
    };
  }

  evaluateAt(input: PoseEvalInput): void {
    const isSeated = Boolean(input.isSeated);
    const seatedRootYOffset = isSeated ? -this.restHeightM * 0.285 : 0;
    this.innerMount.position.set(0, seatedRootYOffset, 0);
    this.innerMount.rotation.set(0, 0, 0);
    this.innerMount.scale.set(1, 1, 1);

    this.built.resetJoints?.();
    this.built.resetParts?.();

    const activeBundle = this.evaluateSingleClipBundle(
      input.activeClip,
      input.clipLocalSec,
      input,
    );
    const rawBlend = input.blendWeight01 ?? 1;
    const blendW = Math.max(0, Math.min(1, rawBlend));
    const finalBundle =
      input.prevClip && input.prevClip !== input.activeClip && blendW < 0.9999
        ? this.blendPoseBundles(
            this.evaluateSingleClipBundle(
              input.prevClip,
              input.prevClipLocalSec ?? 0,
              input,
            ),
            activeBundle,
            blendW,
          )
        : activeBundle;

    // Layer volume-preserving reference-short Spring Squash-&-Stretch Bounce on every gesture transition!
    const springEnergy = input.activeClip === "idle" || input.activeClip === "sit" ? 0.45 : 1.0;
    const spring = evaluateActorSpringImpulse(
      input.clipLocalSec,
      input.timeSec,
      this.seed,
      springEnergy,
    );

    this.innerMount.position.set(
      finalBundle.posOffset[0],
      seatedRootYOffset + finalBundle.posOffset[1] + spring.yOffsetM,
      finalBundle.posOffset[2],
    );
    this.innerMount.rotation.set(
      finalBundle.rotRadOffset[0] + spring.pitchRad,
      finalBundle.rotRadOffset[1],
      finalBundle.rotRadOffset[2] + spring.rollRad,
    );
    this.innerMount.scale.set(
      finalBundle.scaleMul[0] * spring.scaleX,
      finalBundle.scaleMul[1] * spring.scaleY,
      finalBundle.scaleMul[2] * spring.scaleZ,
    );

    if (this.built.setJointValue) {
      for (const [jointId, val] of finalBundle.jointValues) {
        this.built.setJointValue(jointId, val);
      }
      applySpeechAndLookAtToGlb({
        instance: { setJointValue: (id, v) => this.built.setJointValue?.(id, v) },
        joints: this.joints,
        rig: this.rig,
        restHeightM: this.restHeightM,
        timeSec: input.timeSec,
        isSeated,
        isSpeaking: input.isSpeakingThisActor,
        speechRms01: input.speechRms01,
        activeWordText: input.activeWordText,
        lookAtWorldPos: input.lookAtWorldPos,
        rootObject: this.root,
        baseJointValues: finalBundle.jointValues,
      });
    } else {
      // Fallback when custom GLB exposes no joints
      applyRetargetedCharacterPresetToGlb({
        instance: { setJointValue: () => {} },
        joints: this.joints,
        rig: this.rig,
        restHeightM: this.restHeightM,
        activeClip: input.activeClip,
        clipLocalSec: input.clipLocalSec,
        timeSec: input.timeSec,
        isSeated,
        walkDistanceM: input.walkDistanceM,
      });
    }

    // Keep legacy static face meshes hidden and update 2.5D reference-grade Expressive Face Overlay
    if (this.faceOverlay) {
      for (const n of this.hiddenStaticFaceNodes) {
        n.visible = false;
      }
      this.faceOverlay.update({
        expression: input.expression ?? inferExpressionFromClip(input.activeClip),
        timeSec: input.timeSec,
        seed: this.seed,
        isSpeaking: input.isSpeakingThisActor,
        speechRms01: input.speechRms01,
        activeWordText: input.activeWordText,
      });
    }

    this.built.updateAt?.(input.timeSec);
    this.root.updateMatrixWorld(true);
  }

  getHandWorldTransform(hand: "left" | "right"): {
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
  } {
    const candidates =
      hand === "left"
        ? ["socket_hand_l", "hand_l", "wrist_l_bend_pivot", "elbow_l_bend_pivot"]
        : ["socket_hand_r", "hand_r", "wrist_r_bend_pivot", "elbow_r_bend_pivot"];

    for (const nodeName of candidates) {
      const hit = this.built.getNodeWorldTransform?.(nodeName);
      if (hit) {
        const uprightQuat = new THREE.Quaternion();
        this.root.getWorldQuaternion(uprightQuat);
        return { position: hit.position, quaternion: uprightQuat };
      }
    }

    this.root.updateMatrixWorld(true);
    const sideSign = hand === "left" ? 1 : -1;
    const localFallback = new THREE.Vector3(
      sideSign * 0.24,
      this.restHeightM * 0.42,
      0.16,
    );
    const position = localFallback.applyMatrix4(this.root.matrixWorld);
    const quaternion = new THREE.Quaternion();
    this.root.getWorldQuaternion(quaternion);
    return { position, quaternion };
  }

  getBuiltProp(): BuiltCatalogProp {
    return this.built;
  }

  getChestWorldPosition(out = new THREE.Vector3()): THREE.Vector3 {
    const chestNode =
      this.built.getNodeWorldTransform?.("spine_twist_pivot") ??
      this.built.getNodeWorldTransform?.("spine_pitch_pivot");
    if (chestNode) {
      return out.copy(chestNode.position);
    }
    this.root.updateMatrixWorld(true);
    return out.set(0, this.restHeightM * 0.58, 0).applyMatrix4(this.root.matrixWorld);
  }
}
