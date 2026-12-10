import { findCatalogProp, findMotionClipById } from "@mehan-studio/assets-core";
import type { FoundryRigContract } from "@mehan-studio/schema";
import type { StylePackDefinition, StyleQualityTier } from "@mehan-studio/styles";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";
import { evaluateMotionClipsAt } from "../math/MotionClipEvaluator.js";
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

const STATIC_FACE_PART_REGEX =
  /^(eye|eyebrow|brow|pupil|iris|mouth|smile|lip)[_-]?(in|out|l|r|left|right|smile|line|dot)?$/i;

/**
 * First-class film actor wrapper around any custom `mehan-rig/v1` `.glb` humanoid character
 * (e.g. `bank-alamehan-character`), granting full SegmentZero-grade acting continuity:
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

    // Mount curved 2.5D Expressive Face Overlay directly inside the GLB head hierarchy
    let headPivotObj: THREE.Object3D | null = null;
    this.built.root.traverse((obj) => {
      if (obj.name === "head_pitch_pivot" || obj.name === "head_pitch") {
        headPivotObj = obj;
      }
      if (STATIC_FACE_PART_REGEX.test(obj.name)) {
        this.hiddenStaticFaceNodes.push(obj);
      }
    });

    if (headPivotObj && this.hiddenStaticFaceNodes.length > 0) {
      for (const n of this.hiddenStaticFaceNodes) {
        n.visible = false;
      }
      const scaleK = this.restHeightM / 1.4792;
      this.faceOverlay = new ExpressiveFaceOverlay({
        rx: 0.175 * scaleK,
        ry: 0.194 * scaleK,
        rz: 0.188 * scaleK,
        centerOffset: [0, 0.184 * scaleK, 0.008 * scaleK],
        pool: options.pool,
      });
      (headPivotObj as THREE.Object3D).add(this.faceOverlay.mesh);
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

    this.innerMount.position.set(
      finalBundle.posOffset[0],
      seatedRootYOffset + finalBundle.posOffset[1],
      finalBundle.posOffset[2],
    );
    this.innerMount.rotation.set(
      finalBundle.rotRadOffset[0],
      finalBundle.rotRadOffset[1],
      finalBundle.rotRadOffset[2],
    );
    this.innerMount.scale.set(
      finalBundle.scaleMul[0],
      finalBundle.scaleMul[1],
      finalBundle.scaleMul[2],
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

    // Keep legacy static face meshes hidden and update 2.5D SegmentZero-grade Expressive Face Overlay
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
