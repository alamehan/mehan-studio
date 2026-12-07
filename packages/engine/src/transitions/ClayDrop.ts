import { settleDirector, squashStretchScale } from "../math/AnimationDirectorKinematics.js";

export interface ClayDropSample {
  yOffset: number;
  scaleMultiplier: number;
  scaleY: number;
  scaleXZ: number;
  /**
   * Peaks `[0..1]` right at impact (`local == 0.42..0.78`) so `StageAtmosphereFx` & `CameraSolver`
   * can fire deterministic reaction dust puffs and landing micro-settle!
   */
  landingImpulse01: number;
}

/**
 * Computes deterministic vertical drop-in offset (`y >= 0`) and volume-preserving squash & stretch
 * (`scaleY * scaleXZ^2 == 1` pivoted at feet, `template_3d.html:195` parity) for the `clay_drop`
 * opening hook (`0..1.35s`), staggered cleanly by entity index.
 */
export function evaluateClayDropAt(
  timeSec: number,
  entityIndex: number,
  enabled: boolean,
): ClayDropSample {
  if (!enabled || timeSec >= 1.45) {
    return {
      yOffset: 0,
      scaleMultiplier: 1,
      scaleY: 1,
      scaleXZ: 1,
      landingImpulse01: 0,
    };
  }

  const stagger = Math.min(0.45, entityIndex * 0.075);
  const dt = timeSec - stagger;
  if (dt <= 0) {
    return {
      yOffset: 2.8,
      scaleMultiplier: 0.001,
      scaleY: 0.001,
      scaleXZ: 0.001,
      landingImpulse01: 0,
    };
  }

  const dropDur = 0.26;
  const totalDur = 0.72;
  if (dt >= totalDur) {
    return {
      yOffset: 0,
      scaleMultiplier: 1,
      scaleY: 1,
      scaleXZ: 1,
      landingImpulse01: 0,
    };
  }

  // Phase 1 (0..0.26s): Gravity acceleration fall + vertical air-stretch (`sy = 1.18, sxz = 0.92`)
  if (dt < dropDur) {
    const u = dt / dropDur;
    const fallFrac = 1 - u * u;
    const emerge = Math.min(1, 0.32 + u * 0.85);
    const stretch = squashStretchScale(1 + u * 0.2);
    return {
      yOffset: fallFrac * 2.6,
      scaleMultiplier: emerge,
      scaleY: emerge * stretch.scaleY,
      scaleXZ: emerge * stretch.scaleXZ,
      landingImpulse01: 0,
    };
  }

  // Phase 2 (0.26..0.72s): 3-frame volume-preserving landing squash (`sy = 0.76`) -> damped spring settle!
  const impactDt = dt - dropDur;
  const squashWave =
    impactDt < 0.07
      ? 1 - (impactDt / 0.07) * 0.24 // Fast 3-frame compression down to 0.76
      : 1 + settleDirector(impactDt - 0.07, 17.5, 7.8) * 0.18;

  const ss = squashStretchScale(squashWave);
  const hopY = impactDt > 0.07 && impactDt < 0.22 ? Math.sin(((impactDt - 0.07) / 0.15) * Math.PI) * 0.06 : 0;
  const impulse = Math.max(0, 1 - impactDt / 0.34);

  return {
    yOffset: hopY,
    scaleMultiplier: 1,
    scaleY: ss.scaleY,
    scaleXZ: ss.scaleXZ,
    landingImpulse01: impulse,
  };
}
