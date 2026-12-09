import {
  extractMechanismRoleSuffix,
  type FoundryRigContract,
  HUMANOID_RESERVED_JOINT_SET,
  type MechanismRoleSuffix,
  type MotionClipSpec,
  type MotionEase,
  type MotionTrackSpec,
} from "@mehan-studio/schema";
import {
  computeAxisAlignmentSign,
  resolveActualHumanoidJointId,
} from "../rig/HumanoidRigRetargeter.js";
import type { ArticulatedJointSpec, PartTransformOverride } from "../world/ArticulatedGlb.js";

export interface ScheduledMotionClipAction {
  clip: MotionClipSpec;
  startSec: number;
  speed?: number;
}

export interface EvaluatedMotionClipState {
  posOffset: [number, number, number];
  rotRadOffset: [number, number, number];
  scaleMul: [number, number, number];
  jointValues: Map<string, number>;
  partOverrides: Map<string, PartTransformOverride>;
  clampWarnings: string[];
}

const DEG_TO_RAD = Math.PI / 180;

export function evaluateMotionEase(ease: MotionEase, rawU: number): number {
  const u = rawU < 0 ? 0 : rawU > 1 ? 1 : rawU;
  switch (ease) {
    case "linear":
      return u;
    case "easeIn":
      return u * u * u;
    case "easeOut": {
      const inv = 1 - u;
      return 1 - inv * inv * inv;
    }
    case "easeInOut":
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    case "easeOutBack": {
      const x = u - 1;
      return 1 + 2.70158 * x * x * x + 1.70158 * x * x;
    }
    case "spring":
      return 1 - Math.exp(-6 * u) * Math.cos(4.5 * Math.PI * u);
    case "bounce": {
      const n1 = 7.5625;
      const d1 = 2.75;
      if (u < 1 / d1) return n1 * u * u;
      if (u < 2 / d1) {
        const x = u - 1.5 / d1;
        return n1 * x * x + 0.75;
      }
      if (u < 2.5 / d1) {
        const x = u - 2.25 / d1;
        return n1 * x * x + 0.9375;
      }
      const x = u - 2.625 / d1;
      return n1 * x * x + 0.984375;
    }
    case "step":
      return u >= 1 ? 1 : 0;
  }
}

export function mapNormalizedRoleValue(
  role: MechanismRoleSuffix,
  joint: Pick<ArticulatedJointSpec, "min" | "max">,
  norm: number,
): number {
  if (role === "hinge" || role === "slide" || role === "press") {
    return joint.min + norm * (joint.max - joint.min);
  }
  if (role === "spin") {
    return norm * Math.PI * 2;
  }
  return norm >= 0 ? norm * joint.max : -norm * joint.min;
}

export function sampleMotionTrackAt(
  track: MotionTrackSpec,
  localTimeSec: number,
  clipDurationSec: number,
  loop: boolean,
): number | [number, number, number] {
  const keys = track.keys;
  let tt = localTimeSec;
  if (loop && clipDurationSec > 1e-6) {
    tt = ((localTimeSec % clipDurationSec) + clipDurationSec) % clipDurationSec;
  }
  const first = keys[0]!;
  if (tt <= first[0]) {
    return Array.isArray(first[1]) ? [...first[1]] : first[1];
  }
  const last = keys[keys.length - 1]!;
  if (tt >= last[0]) {
    return Array.isArray(last[1]) ? [...last[1]] : last[1];
  }
  for (let i = 0; i < keys.length - 1; i += 1) {
    const [t0, v0, ease] = keys[i]!;
    const [t1, v1] = keys[i + 1]!;
    if (tt >= t0 && tt < t1) {
      const span = Math.max(1e-9, t1 - t0);
      const e = evaluateMotionEase(ease, (tt - t0) / span);
      if (Array.isArray(v0) && Array.isArray(v1)) {
        return [
          v0[0] + (v1[0] - v0[0]) * e,
          v0[1] + (v1[1] - v0[1]) * e,
          v0[2] + (v1[2] - v0[2]) * e,
        ];
      }
      if (typeof v0 === "number" && typeof v1 === "number") {
        return v0 + (v1 - v0) * e;
      }
    }
  }
  return Array.isArray(last[1]) ? [...last[1]] : last[1];
}

function applySingleClipSample(options: {
  clip: MotionClipSpec;
  localSec: number;
  restHeightM: number;
  joints: ReadonlyMap<string, ArticulatedJointSpec>;
  rig?: FoundryRigContract;
  applyRoot: boolean;
  accumPos: [number, number, number];
  accumRotRad: [number, number, number];
  accumScale: [number, number, number];
  jointValues: Map<string, number>;
  partOverrides: Map<string, PartTransformOverride>;
  warnSet: Set<string>;
}): void {
  const {
    clip,
    localSec,
    restHeightM,
    joints,
    rig,
    applyRoot,
    accumPos,
    accumRotRad,
    accumScale,
    jointValues,
    partOverrides,
    warnSet,
  } = options;
  const H = Math.max(0.05, restHeightM);

  for (const tr of clip.tracks) {
    const sampled = sampleMotionTrackAt(tr, localSec, clip.durationSec, clip.loop);

    if (tr.target === "root") {
      if (!applyRoot || !Array.isArray(sampled)) continue;
      if (tr.channel === "translate") {
        const mul = tr.unit === "h" ? H : 1;
        accumPos[0] += sampled[0] * mul;
        accumPos[1] += sampled[1] * mul;
        accumPos[2] += sampled[2] * mul;
      } else if (tr.channel === "rotateDeg") {
        accumRotRad[0] += sampled[0] * DEG_TO_RAD;
        accumRotRad[1] += sampled[1] * DEG_TO_RAD;
        accumRotRad[2] += sampled[2] * DEG_TO_RAD;
      } else if (tr.channel === "scale") {
        accumScale[0] *= Math.max(0.0005, sampled[0]);
        accumScale[1] *= Math.max(0.0005, sampled[1]);
        accumScale[2] *= Math.max(0.0005, sampled[2]);
      }
      continue;
    }

    if (tr.target.startsWith("part:")) {
      if (!Array.isArray(sampled)) continue;
      const partName = tr.target.slice(5);
      const prev = partOverrides.get(partName) ?? {};
      if (tr.channel === "translate") {
        const mul = tr.unit === "h" ? H : 1;
        partOverrides.set(partName, {
          ...prev,
          translate: [sampled[0] * mul, sampled[1] * mul, sampled[2] * mul],
        });
      } else if (tr.channel === "rotateDeg") {
        partOverrides.set(partName, {
          ...prev,
          rotateDeg: [sampled[0], sampled[1], sampled[2]],
        });
      } else if (tr.channel === "scale") {
        partOverrides.set(partName, {
          ...prev,
          scale: [sampled[0], sampled[1], sampled[2]],
        });
      }
      continue;
    }

    if (typeof sampled !== "number") continue;

    if (tr.target.startsWith("role:")) {
      const role = tr.target.slice(5) as MechanismRoleSuffix;
      for (const [jId, jSpec] of joints) {
        if (HUMANOID_RESERVED_JOINT_SET.has(jId)) continue;
        if (extractMechanismRoleSuffix(jId) !== role) continue;
        const rawVal =
          tr.channel === "norm"
            ? mapNormalizedRoleValue(role, jSpec, sampled)
            : tr.unit === "h"
              ? sampled * H
              : sampled;
        const clamped = Math.max(jSpec.min, Math.min(jSpec.max, rawVal));
        if (Math.abs(clamped - rawVal) > 1e-4) {
          warnSet.add(`${clip.id}:${jId} clamped (${rawVal.toFixed(4)} -> ${clamped.toFixed(4)})`);
        }
        jointValues.set(jId, clamped);
      }
      continue;
    }

    if (tr.target.startsWith("joint:")) {
      const reqId = tr.target.slice(6);
      const isHumanoidSlot = HUMANOID_RESERVED_JOINT_SET.has(reqId);
      const actualId = isHumanoidSlot
        ? (resolveActualHumanoidJointId(reqId, joints, rig?.roles) ?? reqId)
        : reqId;
      const jSpec = joints.get(actualId);
      const axisSign = isHumanoidSlot ? computeAxisAlignmentSign(reqId, jSpec) : 1;
      let rawVal = (tr.unit === "h" ? sampled * H : sampled) * axisSign;
      if (tr.channel === "norm") {
        const role = extractMechanismRoleSuffix(reqId);
        if (role && jSpec) {
          rawVal = mapNormalizedRoleValue(role, jSpec, sampled);
        }
      }
      if (jSpec) {
        const clamped = Math.max(jSpec.min, Math.min(jSpec.max, rawVal));
        if (Math.abs(clamped - rawVal) > 1e-4) {
          warnSet.add(
            `${clip.id}:${actualId} clamped (${rawVal.toFixed(4)} -> ${clamped.toFixed(4)})`,
          );
        }
        jointValues.set(actualId, clamped);
      } else {
        jointValues.set(actualId, rawVal);
      }
    }
  }
}

/**
 * Stateless, closed-form evaluator for `mehan.motion-library/v1` clips:
 * - Evaluates optional looping `idleClip` + ordered beat-triggered `scheduledClips`
 * - Enforces `entrance: true` pre-start `t = 0` pose hold from `sceneStartSec` until `startSec`
 * - Preserves persistent joint end-states across sequential non-looping clips
 */
export function evaluateMotionClipsAt(options: {
  timeSec: number;
  restHeightM: number;
  joints: ReadonlyMap<string, ArticulatedJointSpec>;
  rig?: FoundryRigContract;
  idleClip?: MotionClipSpec;
  scheduledClips?: readonly ScheduledMotionClipAction[];
  sceneStartSec?: number;
}): EvaluatedMotionClipState {
  const {
    timeSec,
    restHeightM,
    joints,
    rig,
    idleClip,
    scheduledClips = [],
    sceneStartSec,
  } = options;

  const accumPos: [number, number, number] = [0, 0, 0];
  const accumRotRad: [number, number, number] = [0, 0, 0];
  const accumScale: [number, number, number] = [1, 1, 1];
  const jointValues = new Map<string, number>();
  const partOverrides = new Map<string, PartTransformOverride>();
  const warnSet = new Set<string>();

  if (idleClip) {
    const localIdleSec = Math.max(0, timeSec - (sceneStartSec ?? 0));
    applySingleClipSample({
      clip: idleClip,
      localSec: localIdleSec,
      restHeightM,
      joints,
      rig,
      applyRoot: true,
      accumPos,
      accumRotRad,
      accumScale,
      jointValues,
      partOverrides,
      warnSet,
    });
  }

  const ordered = [...scheduledClips].sort((a, b) => a.startSec - b.startSec);
  for (const act of ordered) {
    const speed = Math.max(0.1, act.speed ?? 1);
    const clip = act.clip;
    const isEntranceHold =
      Boolean(clip.entrance || clip.intent === "entrance") &&
      sceneStartSec !== undefined &&
      timeSec >= sceneStartSec - 1e-4 &&
      timeSec < act.startSec;

    if (isEntranceHold) {
      applySingleClipSample({
        clip,
        localSec: 0,
        restHeightM,
        joints,
        rig,
        applyRoot: true,
        accumPos,
        accumRotRad,
        accumScale,
        jointValues,
        partOverrides,
        warnSet,
      });
      continue;
    }

    if (timeSec < act.startSec) {
      continue;
    }

    const scaledLocalSec = (timeSec - act.startSec) * speed;
    const isFinishedNonLoop = !clip.loop && scaledLocalSec > clip.durationSec;
    const applyRoot =
      clip.loop || !isFinishedNonLoop || clip.intent === "exit";

    applySingleClipSample({
      clip,
      localSec: isFinishedNonLoop ? clip.durationSec : scaledLocalSec,
      restHeightM,
      joints,
      rig,
      applyRoot,
      accumPos,
      accumRotRad,
      accumScale,
      jointValues,
      partOverrides,
      warnSet,
    });
  }

  return {
    posOffset: accumPos,
    rotRadOffset: accumRotRad,
    scaleMul: accumScale,
    jointValues,
    partOverrides,
    clampWarnings: [...warnSet],
  };
}
