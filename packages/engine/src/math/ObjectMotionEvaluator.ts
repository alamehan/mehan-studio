import type { ObjectActionMotion, ObjectIdleMotion } from "@mehan-studio/schema";
import { evaluateVehicleChugBounce } from "./SpringBounceKinematics.js";

export interface ScheduledObjectActionMotion {
  motion: ObjectActionMotion;
  startSec: number;
  durationSec: number;
}

export interface ObjectMotionTransformDelta {
  posOffset: [number, number, number];
  rotRadOffset: [number, number, number];
  scaleMul: [number, number, number];
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(u: number): number {
  const c = clamp01(u);
  return c * c * (3 - 2 * c);
}

function easeOutCubic(u: number): number {
  const c = clamp01(u);
  const inv = 1 - c;
  return 1 - inv * inv * inv;
}

/**
 * Pure, stateless, closed-form evaluator for all 16 Universal Object Motion Formulas:
 * - 6 ambient loops (`ObjectIdleMotion`)
 * - 10 beat-triggered physical object actions (`ObjectActionMotion`)
 *
 * `renderAt(tA) -> renderAt(tB) -> renderAt(tA)` is 100% bit-for-bit deterministic
 * and works on EVERY 3D prop (built-in `.glb`, static `Sand3D` mesh, Local Asset Bank `.glb`, or custom prop).
 */
export function evaluateObjectMotionsAt(options: {
  timeSec: number;
  propOrderIdx: number;
  seed: number;
  idleMotion?: ObjectIdleMotion;
  actionMotions?: readonly ScheduledObjectActionMotion[];
  /**
   * Optional active scene/act start timestamp (`sec`). When provided, staggered opening entrance
   * motions (`pop_in`, `drop_bounce`, `slide_in`) scheduled within `[sceneStartSec, sceneStartSec + 1.25]`
   * hold their pre-entrance hidden/elevated pose during `[sceneStartSec, act.startSec)` so props never
   * appear stationary on the floor and then teleport upward when their staggered cue fires.
   */
  sceneStartSec?: number;
}): ObjectMotionTransformDelta {
  const {
    timeSec,
    propOrderIdx,
    seed,
    idleMotion = "none",
    actionMotions = [],
    sceneStartSec,
  } = options;
  const phase = (((seed ^ Math.imul(propOrderIdx + 1, 0x9e3779b1)) >>> 0) % 1000) * 0.00628318;

  let dx = 0;
  let dy = 0;
  let dz = 0;
  let rx = 0;
  let ry = 0;
  let rz = 0;
  let sx = 1;
  let sy = 1;
  let sz = 1;

  // 1. Ambient Idle Loop (`idleMotion`)
  switch (idleMotion) {
    case "float_hover": {
      const w = timeSec * 2.1 + phase;
      dy += 0.055 + Math.sin(w) * 0.038;
      rx += Math.sin(w * 0.7 + 0.6) * 0.045;
      rz += Math.cos(w * 0.85) * 0.045;
      break;
    }
    case "gentle_bob": {
      const w = timeSec * 1.85 + phase;
      dy += Math.max(0, Math.sin(w) * 0.022 + 0.012);
      rx += Math.cos(w * 0.9) * 0.048;
      rz += Math.sin(w * 1.1) * 0.062;
      break;
    }
    case "spin_turntable": {
      ry += timeSec * 0.95;
      break;
    }
    case "pendulum_sway": {
      const w = timeSec * 2.25 + phase;
      rz += Math.sin(w) * 0.082;
      rx += Math.cos(w * 0.65) * 0.028;
      break;
    }
    case "breathe_pulse": {
      const pulse = Math.sin(timeSec * 2.8 + phase);
      const s = 1 + pulse * 0.042;
      sx *= s;
      sy *= 1 + pulse * 0.054;
      sz *= s;
      break;
    }
    case "engine_chug": {
      const chug = evaluateVehicleChugBounce(timeSec, 1.0, seed + propOrderIdx * 23);
      dy += chug.yOffsetM;
      rx += chug.pitchRad;
      rz += chug.rollRad;
      sx *= chug.scaleX;
      sy *= chug.scaleY;
      sz *= chug.scaleZ;
      break;
    }
    case "none":
    default:
      break;
  }

  // 2. Beat-Triggered Physical Action Formulas (`propActions[].motion`)
  for (const act of actionMotions) {
    const isStaggeredSceneEntrance =
      sceneStartSec !== undefined &&
      (act.motion === "pop_in" || act.motion === "drop_bounce" || act.motion === "slide_in") &&
      act.startSec > sceneStartSec + 1e-4 &&
      act.startSec <= sceneStartSec + 1.25;

    if (timeSec < act.startSec) {
      if (isStaggeredSceneEntrance && timeSec >= sceneStartSec - 1e-4) {
        if (act.motion === "drop_bounce") {
          dy += 0.48;
        } else if (act.motion === "slide_in") {
          dx += -0.46;
        }
        sx *= 0.001;
        sy *= 0.001;
        sz *= 0.001;
      }
      continue;
    }
    const dur = Math.max(0.08, act.durationSec || 0.6);
    const rawU = (timeSec - act.startSec) / dur;
    const entranceFade = isStaggeredSceneEntrance ? smoothstep01(rawU / 0.18) : 1;

    switch (act.motion) {
      case "pop_in": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        // Spring overshoot curve: 0.22 (or 0.001 when staggered) -> 1.14 -> 0.97 -> 1.0
        const startFloor = isStaggeredSceneEntrance ? 0.001 : 0.15;
        const env = 1 - Math.exp(-6.2 * u) * Math.cos(u * Math.PI * 2.6) * (isStaggeredSceneEntrance ? 0.999 : 0.78);
        const squash = Math.sin(u * Math.PI) * Math.exp(-3.4 * u) * 0.08;
        sx *= Math.max(startFloor, env - squash * 0.5);
        sy *= Math.max(startFloor, env + squash);
        sz *= Math.max(startFloor, env - squash * 0.5);
        dy += Math.sin(u * Math.PI) * (1 - u) * 0.09;
        break;
      }
      case "drop_bounce": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        if (u < 0.45) {
          const f = u / 0.45;
          dy += (1 - f * f) * 0.48;
          sy *= (1 + f * 0.07) * entranceFade;
          sx *= (1 - f * 0.035) * entranceFade;
          sz *= (1 - f * 0.035) * entranceFade;
        } else if (u < 0.76) {
          const b = (u - 0.45) / 0.31;
          const arc = 4 * b * (1 - b);
          dy += arc * 0.14;
          const impactSquash = Math.exp(-b * 9) * 0.14;
          sy *= 1 - impactSquash;
          sx *= 1 + impactSquash * 0.6;
          sz *= 1 + impactSquash * 0.6;
        } else {
          const b2 = (u - 0.76) / 0.24;
          const arc2 = 4 * b2 * (1 - b2);
          dy += arc2 * 0.045;
          const impactSquash2 = Math.exp(-b2 * 8) * 0.06;
          sy *= 1 - impactSquash2;
          sx *= 1 + impactSquash2 * 0.5;
          sz *= 1 + impactSquash2 * 0.5;
        }
        break;
      }
      case "slide_in": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        const eased = easeOutCubic(u);
        dx += -(1 - eased) * 0.46;
        // Momentum bank tilt that settles smoothly to 0
        rz += Math.sin(u * Math.PI) * (1 - u) * 0.16;
        sx *= entranceFade;
        sy *= entranceFade;
        sz *= entranceFade;
        break;
      }
      case "wobble_alert": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        const damp = Math.exp(-3.8 * u) * (1 - u);
        const osc = Math.sin(u * Math.PI * 6.0);
        rz += osc * damp * 0.24;
        rx += Math.cos(u * Math.PI * 5.0) * damp * 0.09;
        sy *= 1 + osc * damp * 0.08;
        sx *= 1 - osc * damp * 0.045;
        sz *= 1 - osc * damp * 0.045;
        break;
      }
      case "shake_impact": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        const damp = (1 - u) * Math.exp(-2.8 * u);
        dx += Math.sin(u * Math.PI * 11.0) * damp * 0.055;
        dz += Math.cos(u * Math.PI * 9.0) * damp * 0.042;
        dy += Math.sin(u * Math.PI) * damp * 0.04;
        rz += Math.sin(u * Math.PI * 10.0) * damp * 0.11;
        break;
      }
      case "tilt_reveal": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        // Smooth bell envelope: rise & tilt toward viewer, hold briefly, settle back cleanly
        const bell = Math.sin(smoothstep01(u) * Math.PI);
        dy += bell * 0.095;
        rx += bell * 0.24;
        ry += bell * 0.28;
        break;
      }
      case "hop_attention": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        const hopPhase = u < 0.52 ? u / 0.52 : (u - 0.52) / 0.48;
        const hopAmp = u < 0.52 ? 0.16 : 0.095;
        const arc = 4 * hopPhase * (1 - hopPhase);
        dy += arc * hopAmp;
        const squash = (1 - arc) * (1 - u) * 0.06;
        sy *= 1 + arc * 0.06 - squash;
        sx *= 1 - arc * 0.03 + squash * 0.5;
        sz *= 1 - arc * 0.03 + squash * 0.5;
        break;
      }
      case "spin_once": {
        if (rawU >= 1) break;
        const u = clamp01(rawU);
        const eased = smoothstep01(u);
        ry += eased * Math.PI * 2;
        dy += Math.sin(eased * Math.PI) * 0.075;
        break;
      }
      case "tip_over": {
        const u = clamp01(rawU);
        let tip01: number;
        if (u < 0.68) {
          const f = u / 0.68;
          tip01 = f * f;
        } else {
          const b = (u - 0.68) / 0.32;
          tip01 = 1 - 4 * b * (1 - b) * 0.11;
        }
        rz += tip01 * 1.48;
        dx += tip01 * 0.08;
        break;
      }
      case "rise_up": {
        const u = clamp01(rawU);
        const lift = smoothstep01(u);
        const postHover = rawU > 1 ? Math.sin((rawU - 1) * 2.4) * 0.025 : 0;
        dy += lift * 0.42 + postHover;
        ry += lift * 0.32;
        break;
      }
      default:
        break;
    }
  }

  return {
    posOffset: [dx, dy, dz],
    rotRadOffset: [rx, ry, rz],
    scaleMul: [sx, sy, sz],
  };
}
