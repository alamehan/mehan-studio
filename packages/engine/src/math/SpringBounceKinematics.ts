/**
 * Deterministic reference-grade Spring Squash-and-Stretch & Vehicle Chug-Bounce Kinematics.
 * Pure stateless math evaluated at any `timeSec` / `localSec` (`0` hidden frame history -> 100% seek-deterministic!).
 */

export interface SpringScaleOffset {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  yOffsetM: number;
  pitchRad: number;
  rollRad: number;
}

/**
 * Evaluates a volume-preserving damped spring squash-and-stretch impulse (`anticipation -> overshoot pop -> settle`)
 * on actor clip or facial expression transitions, plus subtle alive idle breathing bounce.
 */
export function evaluateActorSpringImpulse(
  clipLocalSec: number,
  timeSec: number,
  seed: number,
  energy = 1.0,
): SpringScaleOffset {
  const t = Math.max(0, clipLocalSec);
  let dyScale = 0;

  if (t < 0.48) {
    // Crisp 3-stage cartoon spring: brief 0.07s squash dip -> 0.16s elastic stretch overshoot -> damped settle
    if (t < 0.075) {
      const u = t / 0.075;
      dyScale = -0.055 * Math.sin(u * Math.PI) * energy;
    } else {
      const s = t - 0.075;
      dyScale = 0.078 * Math.exp(-s * 8.5) * Math.sin(s * 17.5) * energy;
    }
  }

  // Subtle living rhythmic micro-bounce so characters never look like frozen plastic
  const phase = timeSec * 2.9 + seed * 0.73;
  const breath = Math.sin(phase) * 0.012 * energy;

  const scaleY = Math.max(0.86, Math.min(1.16, 1 + dyScale + breath));
  const invSqrt = 1 / Math.sqrt(scaleY);

  return {
    scaleX: invSqrt,
    scaleY,
    scaleZ: invSqrt,
    yOffsetM: Math.max(0, dyScale) * 0.08,
    pitchRad: -dyScale * 0.18,
    rollRad: Math.sin(phase * 0.5) * 0.012 * energy,
  };
}

/**
 * Subtle rigid-body engine rumble for heavy vehicles: a millimetre-scale vertical hum plus a
 * barely visible pitch, read by the eye as weight rather than wobble.
 *
 * Rigid vehicles never squash, stretch or roll (that reads as jelly on camera, especially under
 * telephoto lenses), and the rhythm stays low (≈1.6–2.6 Hz, rail-joint clatter) so it never
 * aliases with 24–60 fps sampling.
 */
export function evaluateVehicleChugBounce(
  timeSec: number,
  speed01: number,
  seed: number,
): SpringScaleOffset {
  const s = Math.max(0, Math.min(1, speed01));
  const intensity = 0.3 + s * 0.7;
  const hz = 1.6 + s * 1.0;
  const phase = timeSec * hz * Math.PI * 2 + seed * 1.13;
  const hum = Math.sin(phase) * 0.6 + Math.sin(phase * 1.7 + 0.4) * 0.4;

  return {
    scaleX: 1,
    scaleY: 1,
    scaleZ: 1,
    yOffsetM: hum * 0.0025 * intensity,
    pitchRad: Math.sin(phase * 0.5 + 1.1) * 0.0012 * intensity,
    rollRad: 0,
  };
}

/**
 * Elastic spring pop-in scale curve (`0 -> 1.15 -> 0.96 -> 1.0`) for bold reference-short pop-captions & HUD callouts.
 */
export function evaluateHudSpringPop(localSec: number, popDurationSec = 0.22): number {
  const t = Math.max(0, localSec);
  if (t >= popDurationSec) return 1;
  const u = t / Math.max(0.04, popDurationSec);
  // Under-damped spring overshoot
  const settle = 1 - Math.exp(-u * 6.2) * Math.cos(u * Math.PI * 1.65);
  return Math.max(0.15, Math.min(1.22, settle));
}
