import type { FoundryRigContract } from "@mehan-studio/schema";
import * as THREE from "three";
import { evaluateVisemeShape } from "../math/AnimationDirectorKinematics.js";
import type { ArticulatedGlbInstance, ArticulatedJointSpec } from "../world/ArticulatedGlb.js";
import { evaluateMehanRigPoseStatic, type RigJointPose } from "./MehanRig.js";

const CANONICAL_HUMANOID_AXES: Readonly<Record<string, readonly [number, number, number]>> = {
  hips_height: [0, 1, 0],
  spine_pitch: [1, 0, 0],
  spine_twist: [0, 1, 0],
  neck_yaw: [0, 1, 0],
  head_pitch: [1, 0, 0],
  jaw_open: [1, 0, 0],
  shoulder_l_pitch: [-1, 0, 0],
  shoulder_r_pitch: [-1, 0, 0],
  shoulder_l_abduct: [0, 0, 1],
  shoulder_r_abduct: [0, 0, -1],
  elbow_l_bend: [-1, 0, 0],
  elbow_r_bend: [-1, 0, 0],
  wrist_l_bend: [-1, 0, 0],
  wrist_r_bend: [-1, 0, 0],
  hip_l_pitch: [-1, 0, 0],
  hip_r_pitch: [-1, 0, 0],
  hip_l_abduct: [0, 0, 1],
  hip_r_abduct: [0, 0, -1],
  knee_l_bend: [1, 0, 0],
  knee_r_bend: [1, 0, 0],
  ankle_l_pitch: [-1, 0, 0],
  ankle_r_pitch: [-1, 0, 0],
};

const LEGACY_HUMANOID_JOINT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  hips_height: ["hips_y", "pelvis_height", "body_height"],
  spine_pitch: ["spine_pitch_joint", "chest_pitch", "torso_pitch", "waist_pitch_joint"],
  spine_twist: ["spine_twist_joint", "waist_turn_joint", "torso_yaw", "chest_yaw"],
  neck_yaw: ["neck_yaw_joint", "head_turn_joint", "head_yaw_joint", "neck_turn"],
  head_pitch: ["head_pitch_joint", "head_nod_joint", "neck_pitch_joint"],
  jaw_open: ["jaw_open_joint", "mouth_open_joint", "jaw_joint"],
  shoulder_l_pitch: ["shoulder_l_joint", "shoulder_left_swing", "arm_l_pitch", "left_shoulder_pitch"],
  shoulder_r_pitch: ["shoulder_r_joint", "shoulder_right_swing", "arm_r_pitch", "right_shoulder_pitch"],
  shoulder_l_abduct: ["shoulder_l_abduct_joint", "shoulder_left_abduct", "arm_l_roll"],
  shoulder_r_abduct: ["shoulder_r_abduct_joint", "shoulder_right_abduct", "arm_r_roll"],
  elbow_l_bend: ["elbow_l_joint", "elbow_left_bend", "forearm_l_bend", "left_elbow"],
  elbow_r_bend: ["elbow_r_joint", "elbow_right_bend", "forearm_r_bend", "right_elbow"],
  wrist_l_bend: ["wrist_l_joint", "wrist_left_bend", "hand_l_pitch"],
  wrist_r_bend: ["wrist_r_joint", "wrist_right_bend", "hand_r_pitch"],
  hip_l_pitch: ["hip_l_joint", "hip_left_swing", "leg_l_pitch", "thigh_l_pitch"],
  hip_r_pitch: ["hip_r_joint", "hip_right_swing", "leg_r_pitch", "thigh_r_pitch"],
  hip_l_abduct: ["hip_l_abduct_joint", "hip_left_abduct"],
  hip_r_abduct: ["hip_r_abduct_joint", "hip_right_abduct"],
  knee_l_bend: ["knee_l_joint", "knee_left_bend", "shin_l_bend", "calf_l_bend"],
  knee_r_bend: ["knee_r_joint", "knee_right_bend", "shin_r_bend", "calf_r_bend"],
  ankle_l_pitch: ["ankle_l_joint", "ankle_left_pitch", "foot_l_pitch"],
  ankle_r_pitch: ["ankle_r_joint", "ankle_right_pitch", "foot_r_pitch"],
};

export function resolveActualHumanoidJointId(
  canonicalSlot: string,
  joints: ReadonlyMap<string, ArticulatedJointSpec>,
  rigRoles?: Record<string, string>,
): string | null {
  const mapped =
    rigRoles?.[canonicalSlot] ??
    rigRoles?.[`humanoid.${canonicalSlot}`] ??
    rigRoles?.[canonicalSlot.replace(/_(pitch|abduct|bend|yaw|twist|height|open)$/, ".$1")];
  if (mapped && joints.has(mapped)) {
    return mapped;
  }
  if (joints.has(canonicalSlot)) {
    return canonicalSlot;
  }
  const aliases = LEGACY_HUMANOID_JOINT_ALIASES[canonicalSlot] ?? [];
  for (const alias of aliases) {
    if (joints.has(alias)) return alias;
  }
  return null;
}

export function computeAxisAlignmentSign(
  canonicalSlot: string,
  actualSpec: ArticulatedJointSpec | undefined,
): number {
  const expected = CANONICAL_HUMANOID_AXES[canonicalSlot];
  if (!expected || !actualSpec) return 1;
  const dot =
    expected[0] * actualSpec.axis[0] +
    expected[1] * actualSpec.axis[1] +
    expected[2] * actualSpec.axis[2];
  return dot < -0.25 ? -1 : 1;
}

/**
 * Maps a `MehanRig` 39-channel procedural pose onto canonical `mehan-rig/v1` humanoid joint values.
 *
 * Critical coordinate calibration:
 * - `MehanRig` places `shoulderL`/`hipL` at `x < 0` (viewer's left = character's RIGHT `_r`)
 *   and `shoulderR`/`hipR` at `x > 0` (viewer's right = character's LEFT `_l`).
 * - `mehan-rig/v1` follows VRM 1.0 (`_l` on `+X`, `_r` on `-X`), so limbs are mapped by physical side:
 *   `MehanRig.L (-X)` -> `mehan-rig/v1._r (-X)` and `MehanRig.R (+X)` -> `mehan-rig/v1._l (+X)`.
 */
export function retargetMehanRigPoseToHumanoidJoints(options: {
  pose: RigJointPose;
  restHeightM: number;
  baseHipsY?: number;
  isSeated?: boolean;
  isSpeaking?: boolean;
  speechRms01?: number;
  timeSec?: number;
  activeWordText?: string;
  /**
   * Optional A-pose rest shoulder angle compensation in radians (e.g. `0.24` for Alamehan/NPC)
   * so splayed A-pose arms hang naturally at the sides and can cross or touch the chin cleanly.
   */
  aPoseShoulderCompRad?: number;
}): Record<string, number> {
  const {
    pose,
    restHeightM,
    baseHipsY = 0.88,
    isSeated = false,
    isSpeaking = false,
    speechRms01 = 0,
    timeSec = 0,
    activeWordText,
  } = options;

  const heightScale = Math.max(0.25, restHeightM) / 1.58;
  // When seated on a chair `seat` socket, `CustomGlbActorRig` offsets the root onto the cushion,
  // so `hips_height` only carries breathing/bounce around MehanRig's seated baseline (`0.10`).
  const seatedBaseline = isSeated ? 0.10 : baseHipsY;
  const rawPelvisDelta = (pose.hipsPosY - seatedBaseline) * heightScale;

  // Detect whether the target rig supports negative shoulder adduction (v2 calibrated Alamehan/NPC)
  // and compensate its A-pose rest sleeve angle smoothly (fading cleanly to 0 when arms raise overhead so celebrate/wave never clip ears!)
  const aPoseComp = options.aPoseShoulderCompRad ?? 0;
  const rawAbdL = pose.shoulderRRotZ;
  const rawAbdR = -pose.shoulderLRotZ;
  const compL = aPoseComp * Math.max(0, 1 - Math.max(0, rawAbdL) / 0.65);
  const compR = aPoseComp * Math.max(0, 1 - Math.max(0, rawAbdR) / 0.65);

  // Map by physical side: MehanRig R (+X) -> character LEFT (_l); MehanRig L (-X) -> character RIGHT (_r)
  const shoulderLPitch = -pose.shoulderRRotX * 1.12;
  const shoulderRPitch = -pose.shoulderLRotX * 1.12;
  const shoulderLAbduct = Math.max(-0.72, rawAbdL - compL);
  const shoulderRAbduct = Math.max(-0.72, rawAbdR - compR);
  const elbowLBend = Math.max(0, -pose.elbowRRotX * 1.1);
  const elbowRBend = Math.max(0, -pose.elbowLRotX * 1.1);

  const hipLPitch = -pose.hipRRotX;
  const hipRPitch = -pose.hipLRotX;
  const hipLAbduct = Math.max(-0.32, pose.hipRRotZ);
  const hipRAbduct = Math.max(-0.32, -pose.hipLRotZ);
  const kneeLBend = Math.max(0, pose.kneeRRotX);
  const kneeRBend = Math.max(0, pose.kneeLRotX);

  // Keep standing soles parallel to ground during crouches/walks (`shinWorldPitch = kneeBend - hipPitch`)
  const ankleLPitch = isSeated ? 0 : Math.max(-0.7, Math.min(0.5, (kneeLBend - hipLPitch) * 0.85));
  const ankleRPitch = isSeated ? 0 : Math.max(-0.7, Math.min(0.5, (kneeRBend - hipRPitch) * 0.85));

  // Expressive wrist follow-through derived from forearm bend & roll
  const wristLBend = Math.max(-0.95, Math.min(0.95, pose.elbowRRotZ * 0.55));
  const wristRBend = Math.max(-0.95, Math.min(0.95, -pose.elbowLRotZ * 0.55));

  let jawOpen = 0;
  if (isSpeaking && speechRms01 > 0.02) {
    jawOpen = evaluateVisemeShape(speechRms01, timeSec, activeWordText).jawRad;
  } else if (pose.forceOpenMouth01 > 0.04) {
    jawOpen = 0.24 * Math.min(1, pose.forceOpenMouth01);
  }

  return {
    hips_height: rawPelvisDelta,
    spine_pitch: (pose.hipsRotX + pose.chestRotX) * 1.32,
    spine_twist: (pose.hipsRotY + pose.chestRotY) * 1.32,
    neck_yaw: (pose.neckRotY + pose.headRotY) * 1.25,
    head_pitch: (pose.neckRotX + pose.headRotX) * 1.28,
    jaw_open: jawOpen,
    shoulder_l_pitch: shoulderLPitch,
    shoulder_r_pitch: shoulderRPitch,
    shoulder_l_abduct: shoulderLAbduct,
    shoulder_r_abduct: shoulderRAbduct,
    elbow_l_bend: elbowLBend,
    elbow_r_bend: elbowRBend,
    wrist_l_bend: wristLBend,
    wrist_r_bend: wristRBend,
    hip_l_pitch: hipLPitch,
    hip_r_pitch: hipRPitch,
    hip_l_abduct: hipLAbduct,
    hip_r_abduct: hipRAbduct,
    knee_l_bend: kneeLBend,
    knee_r_bend: kneeRBend,
    ankle_l_pitch: ankleLPitch,
    ankle_r_pitch: ankleRPitch,
  };
}

function computeLocalLookAtAngles(
  lookAtWorldPos: THREE.Vector3 | undefined,
  rootObject: THREE.Object3D | undefined,
  restHeightM: number,
  isSeated: boolean,
): { yaw: number; pitch: number } {
  if (!lookAtWorldPos || !rootObject) return { yaw: 0, pitch: 0 };
  rootObject.updateMatrixWorld(true);
  const localTarget = rootObject.worldToLocal(lookAtWorldPos.clone());
  const headY = isSeated ? restHeightM * 0.56 : restHeightM * 0.84;
  const dx = localTarget.x;
  const dy = localTarget.y - headY;
  const dz = localTarget.z;
  const horizDist = Math.max(0.12, Math.hypot(dx, dz));
  // Subtle natural head glance (`+/- 38 deg` yaw, `+/- 22 deg` pitch)
  const rawYaw = Math.atan2(dx, Math.max(0.15, dz));
  const rawPitch = -Math.atan2(dy, horizDist);
  return {
    yaw: Math.max(-0.66, Math.min(0.66, rawYaw * 0.72)),
    pitch: Math.max(-0.38, Math.min(0.38, rawPitch * 0.62)),
  };
}

/**
 * Layers deterministic speech lip-sync (`jaw_open`) and smooth head glance (`neck_yaw`, `head_pitch`)
 * onto a custom `mehan-rig/v1` `.glb` actor — works cleanly on top of custom `mehan.motion-library/v1` clips!
 */
export function applySpeechAndLookAtToGlb(options: {
  instance: Pick<ArticulatedGlbInstance, "setJointValue">;
  joints: ReadonlyMap<string, ArticulatedJointSpec>;
  rig?: FoundryRigContract;
  restHeightM: number;
  timeSec: number;
  isSeated?: boolean;
  isSpeaking?: boolean;
  speechRms01?: number;
  activeWordText?: string;
  lookAtWorldPos?: THREE.Vector3;
  rootObject?: THREE.Object3D;
  baseJointValues?: ReadonlyMap<string, number>;
}): void {
  const applySlot = (slot: string, value: number) => {
    const actualId = resolveActualHumanoidJointId(slot, options.joints, options.rig?.roles);
    if (!actualId) return;
    const spec = options.joints.get(actualId);
    const sign = computeAxisAlignmentSign(slot, spec);
    const signedVal = value * sign;
    const clamped = spec ? Math.max(spec.min, Math.min(spec.max, signedVal)) : signedVal;
    options.instance.setJointValue(actualId, clamped);
  };

  if (options.isSpeaking && (options.speechRms01 ?? 0) > 0.02) {
    const jawRad = evaluateVisemeShape(
      options.speechRms01 ?? 0,
      options.timeSec,
      options.activeWordText,
    ).jawRad;
    applySlot("jaw_open", jawRad);
  }

  if (options.lookAtWorldPos && options.rootObject) {
    const { yaw, pitch } = computeLocalLookAtAngles(
      options.lookAtWorldPos,
      options.rootObject,
      options.restHeightM,
      Boolean(options.isSeated),
    );
    const yawId = resolveActualHumanoidJointId("neck_yaw", options.joints, options.rig?.roles);
    const pitchId = resolveActualHumanoidJointId("head_pitch", options.joints, options.rig?.roles);
    const baseYaw = yawId ? (options.baseJointValues?.get(yawId) ?? 0) : 0;
    const basePitch = pitchId ? (options.baseJointValues?.get(pitchId) ?? 0) : 0;
    applySlot("neck_yaw", baseYaw + yaw);
    applySlot("head_pitch", basePitch + pitch);
  }
}

/**
 * Evaluates any of the 64 `MehanRig` character presets (e.g. `"wave"`, `"walk"`, `"explain"`, `"sit_work"`,
 * or `"humanoid:wave"`) and applies the retargeted joint pose directly onto an `ArticulatedGlbInstance`.
 */
export function applyRetargetedCharacterPresetToGlb(options: {
  instance: Pick<ArticulatedGlbInstance, "setJointValue">;
  joints: ReadonlyMap<string, ArticulatedJointSpec>;
  rig?: FoundryRigContract;
  restHeightM: number;
  activeClip: string;
  clipLocalSec: number;
  timeSec: number;
  prevClip?: string;
  prevClipLocalSec?: number;
  blendWeight01?: number;
  isSeated?: boolean;
  isSpeaking?: boolean;
  speechRms01?: number;
  activeWordText?: string;
  lookAtWorldPos?: THREE.Vector3;
  rootObject?: THREE.Object3D;
  actorId?: string;
  seed?: number;
  walkDistanceM?: number;
}): Record<string, number> {
  const cleanClip = options.activeClip.replace(/^humanoid:/i, "");
  const cleanPrev = options.prevClip?.replace(/^humanoid:/i, "");

  const pose = evaluateMehanRigPoseStatic({
    actorId: options.actorId,
    seed: options.seed,
    timeSec: options.timeSec,
    activeClip: cleanClip,
    clipLocalSec: options.clipLocalSec,
    prevClip: cleanPrev,
    prevClipLocalSec: options.prevClipLocalSec,
    blendWeight01: options.blendWeight01,
    isSeated: options.isSeated,
    walkDistanceM: options.walkDistanceM,
  });

  const canonicalValues = retargetMehanRigPoseToHumanoidJoints({
    pose,
    restHeightM: options.restHeightM,
    isSeated: options.isSeated,
    isSpeaking: options.isSpeaking,
    speechRms01: options.speechRms01,
    timeSec: options.timeSec,
    activeWordText: options.activeWordText,
  });

  if (options.lookAtWorldPos && options.rootObject) {
    const { yaw, pitch } = computeLocalLookAtAngles(
      options.lookAtWorldPos,
      options.rootObject,
      options.restHeightM,
      Boolean(options.isSeated),
    );
    canonicalValues.neck_yaw = (canonicalValues.neck_yaw ?? 0) + yaw;
    canonicalValues.head_pitch = (canonicalValues.head_pitch ?? 0) + pitch;
  }

  const applied: Record<string, number> = {};
  for (const [slot, val] of Object.entries(canonicalValues)) {
    const actualId = resolveActualHumanoidJointId(slot, options.joints, options.rig?.roles);
    if (!actualId) continue;
    const spec = options.joints.get(actualId);
    const sign = computeAxisAlignmentSign(slot, spec);
    const signedVal = val * sign;
    const clamped = spec ? Math.max(spec.min, Math.min(spec.max, signedVal)) : signedVal;
    options.instance.setJointValue(actualId, clamped);
    applied[actualId] = clamped;
  }
  return applied;
}
