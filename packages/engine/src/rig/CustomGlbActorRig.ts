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
import {
  applyRetargetedCharacterPresetToGlb,
  applySpeechAndLookAtToGlb,
} from "./HumanoidRigRetargeter.js";
import type { PoseEvalInput } from "./MehanRig.js";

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

/**
 * First-class film actor wrapper around any custom `mehan-rig/v1` `.glb` humanoid character
 * (e.g. `bank-alamehan-character`), granting 100% feature parity with `MehanRig`:
 * - 64 `AnimationDirector` acting presets with `0.22s` crossfading
 * - Custom `mehan.motion-library/v1` clips (`gangnam-horse-ride-loop`, `gangnam-style-combo`, etc.)
 * - Real-audio waveform `jaw_open` viseme lip-sync (`speaker: "actor:<id>"`)
 * - Smooth `lookAtId` head/neck eye-line tracking
 * - Live `socket_hand_l` / `socket_hand_r` hand-held prop attachment (`mode: "hold"`)
 * - Flush seated cushion contact on chair `seat` sockets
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

    this.innerMount.add(this.built.root);
    this.root.add(this.innerMount);
  }

  evaluateAt(input: PoseEvalInput): void {
    const isSeated = Boolean(input.isSeated);
    // Align pelvis bottom cleanly with the chair `seat` socket when seated (~28.5% of stylized character height)
    const seatedRootYOffset = isSeated ? -this.restHeightM * 0.285 : 0;
    this.innerMount.position.set(0, seatedRootYOffset, 0);
    this.innerMount.rotation.set(0, 0, 0);
    this.innerMount.scale.set(1, 1, 1);

    this.built.resetJoints?.();
    this.built.resetParts?.();

    const cleanClipId = input.activeClip.replace(/^humanoid:/i, "").trim();
    const libraryClip = findMotionClipById(cleanClipId);

    if (libraryClip) {
      const evaluated = evaluateMotionClipsAt({
        timeSec: Math.max(0, input.clipLocalSec),
        restHeightM: this.restHeightM,
        joints: this.joints,
        rig: this.rig,
        idleClip: libraryClip,
        sceneStartSec: 0,
      });

      this.innerMount.position.set(
        evaluated.posOffset[0],
        seatedRootYOffset + evaluated.posOffset[1],
        evaluated.posOffset[2],
      );
      this.innerMount.rotation.set(
        evaluated.rotRadOffset[0],
        evaluated.rotRadOffset[1],
        evaluated.rotRadOffset[2],
      );
      this.innerMount.scale.set(
        evaluated.scaleMul[0],
        evaluated.scaleMul[1],
        evaluated.scaleMul[2],
      );

      if (this.built.setJointValue) {
        for (const [jointId, val] of evaluated.jointValues) {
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
          baseJointValues: evaluated.jointValues,
        });
      }

      if (this.built.setPartOverride && evaluated.partOverrides.size > 0) {
        for (const [partId, ov] of evaluated.partOverrides) {
          this.built.setPartOverride(partId, ov);
        }
      }
    } else if (this.built.setJointValue) {
      applyRetargetedCharacterPresetToGlb({
        instance: { setJointValue: (id, v) => this.built.setJointValue?.(id, v) },
        joints: this.joints,
        rig: this.rig,
        restHeightM: this.restHeightM,
        activeClip: cleanClipId,
        clipLocalSec: input.clipLocalSec,
        timeSec: input.timeSec,
        prevClip: input.prevClip,
        prevClipLocalSec: input.prevClipLocalSec,
        blendWeight01: input.blendWeight01,
        isSeated,
        isSpeaking: input.isSpeakingThisActor,
        speechRms01: input.speechRms01,
        activeWordText: input.activeWordText,
        lookAtWorldPos: input.lookAtWorldPos,
        rootObject: this.root,
        actorId: this.actorId,
        seed: this.seed,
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
        // Follow the exact live 3D hand socket position while keeping held props (mugs, lanterns)
        // cleanly upright in character-facing orientation so drinks never spill or tilt sideways.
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
