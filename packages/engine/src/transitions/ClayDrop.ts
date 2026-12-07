/**
 * Computes deterministic vertical drop-in offset (`y >= 0`) and scale bounce (`0..1`)
 * for the `clay_drop` opening hook (`0..1.25s`), staggered cleanly by entity index.
 */
export function evaluateClayDropAt(
  timeSec: number,
  entityIndex: number,
  enabled: boolean,
): { yOffset: number; scaleMultiplier: number } {
  if (!enabled || timeSec >= 1.4) {
    return { yOffset: 0, scaleMultiplier: 1 };
  }
  const stagger = Math.min(0.45, entityIndex * 0.075);
  const local = (timeSec - stagger) / 0.55;
  if (local <= 0) {
    return { yOffset: 2.8, scaleMultiplier: 0.001 };
  }
  if (local >= 1) {
    return { yOffset: 0, scaleMultiplier: 1 };
  }

  // Crisp critically-damped elastic settle
  const inv = 1 - local;
  const bounce = Math.abs(Math.sin(local * Math.PI * 1.5)) * inv * inv * 0.28;
  const drop = inv * inv * 2.8;
  const yOffset = Math.max(0, drop - bounce * 0.3);
  const scaleMultiplier = Math.min(1.06, 0.25 + 0.75 * (1 - inv * inv));

  return { yOffset, scaleMultiplier };
}
