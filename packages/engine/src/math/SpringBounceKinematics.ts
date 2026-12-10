/**
 * Deterministic SegmentZero-grade Spring Squash-and-Stretch & Vehicle Chug-Bounce Kinematics.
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
 * Evaluates rhythmic locomotive/vehicle engine chug squash-and-stretch (`~4.8 Hz` piston rhythm),
 * giving moving or idling vehicles unmistakable SegmentZero tactile life instead of sliding like blocks on ice.
 */
export function evaluateVehicleChugBounce(
  timeSec: number,
  speed01: number,
  seed: number,
): SpringScaleOffset {
  const intensity = 0.35 + Math.max(0, Math.min(1, speed01)) * 0.65;
  const freq = 14.5 + speed01 * 16.0; // ~2.3 Hz idle -> ~4.8 Hz full steam chug
  const phase = timeSec * freq + seed * 1.13;
  const chug = Math.sin(phase);
  const pulse = Math.pow(Math.max(0, chug), 2);
  const secondary = Math.sin(phase * 0.5 + 0.7);

  const scaleY = 1 + (pulse * 0.026 - 0.008) * intensity;
  const invSqrt = 1 / Math.sqrt(scaleY);

  return {
    scaleX: invSqrt,
    scaleY,
    scaleZ: 1 + (1 - invSqrt) * 0.55,
    yOffsetM: pulse * 0.024 * intensity,
    pitchRad: chug * 0.012 * intensity,
    rollRad: secondary * 0.014 * intensity,
  };
}

/**
 * Elastic spring pop-in scale curve (`0 -> 1.15 -> 0.96 -> 1.0`) for bold SegmentZero pop-captions & HUD callouts.
 */
export function evaluateHudSpringPop(localSec: number, popDurationSec = 0.22): number {
  const t = Math.max(0, localSec);
  if (t >= popDurationSec) return 1;
  const u = t / Math.max(0.04, popDurationSec);
  // Under-damped spring overshoot
  const settle = 1 - Math.exp(-u * 6.2) * Math.cos(u * Math.PI * 1.65);
  return Math.max(0.15, Math.min(1.22, settle));
}
