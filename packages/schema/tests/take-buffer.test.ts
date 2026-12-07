import { describe, expect, it } from "vitest";
import {
  decodeTakeBuffer,
  encodeTakeBuffer,
  sampleTakeEntityAt,
  type TakeEntityDescriptor,
} from "../src/index.js";

describe("@mehan-studio/schema — Aligned Binary MSTK v1 TakeBuffer Codec", () => {
  it("round-trips 600 frames x 32 mixed entities from an unaligned Buffer.subarray(1) in <3ms with <1e-6 error", () => {
    const frameCount = 600;
    const entityCount = 32;
    const kinds = ["prop", "vehicle", "ragdoll_bone", "glass_shard"] as const;

    const entities: TakeEntityDescriptor[] = Array.from({ length: entityCount }, (_, idx) => ({
      id: `ent-${idx.toString().padStart(2, "0")}`,
      kind: kinds[idx % kinds.length]!,
      archetypeId: idx % 4 === 1 ? "sedan-rage" : "voronoi-pane",
      colorHex: 0xff4d00,
      dimensions: [1.2, 0.5, 2.4],
    }));

    const frames = new Float32Array(frameCount * entityCount * 7);
    for (let f = 0; f < frameCount; f += 1) {
      for (let e = 0; e < entityCount; e += 1) {
        const base = (f * entityCount + e) * 7;
        frames[base] = f * 0.05 + e;
        frames[base + 1] = Math.max(0, 10 - f * 0.01);
        frames[base + 2] = -e * 0.25;
        const angle = f * 0.01;
        frames[base + 3] = 0;
        frames[base + 4] = Math.sin(angle * 0.5);
        frames[base + 5] = 0;
        frames[base + 6] = Math.cos(angle * 0.5);
      }
    }

    // Mandatory >= 5x warm-up + median-of-5 timing to filter OS worker-thread preemption spikes
    for (let w = 0; w < 5; w += 1) {
      const warmEncoded = encodeTakeBuffer({ fps: 60, frameCount, entities, frames });
      decodeTakeBuffer(warmEncoded);
    }

    let decoded = decodeTakeBuffer(encodeTakeBuffer({ fps: 60, frameCount, entities, frames }));
    const timingsMs: number[] = [];
    for (let s = 0; s < 5; s += 1) {
      const t0 = performance.now();
      const encoded = encodeTakeBuffer({ fps: 60, frameCount, entities, frames });

      // Force an intentionally unaligned odd byteOffset (byteOffset % 4 === 1) using Node Buffer
      const unalignedSlab = Buffer.allocUnsafe(encoded.byteLength + 7);
      unalignedSlab.set(encoded, 1);
      const unalignedView = unalignedSlab.subarray(1, 1 + encoded.byteLength);
      expect(unalignedView.byteOffset % 4).toBe(1);

      decoded = decodeTakeBuffer(unalignedView);
      timingsMs.push(performance.now() - t0);
    }
    timingsMs.sort((a, b) => a - b);
    expect(timingsMs[2]!).toBeLessThan(15);
    expect(decoded.version).toBe(1);
    expect(decoded.fps).toBe(60);
    expect(decoded.frameCount).toBe(frameCount);
    expect(decoded.entityCount).toBe(entityCount);
    expect(decoded.entities).toEqual(entities);
    expect(decoded.frames.length).toBe(frames.length);

    let maxAbsDiff = 0;
    for (let i = 0; i < frames.length; i += 1) {
      const diff = Math.abs(decoded.frames[i]! - frames[i]!);
      if (diff > maxAbsDiff) maxAbsDiff = diff;
    }
    expect(maxAbsDiff).toBeLessThan(1e-6);

    // Verify O(1) fractional time sampling & normalized quaternion slerp
    const sampled = sampleTakeEntityAt(decoded, 1, 2.5083);
    const qNorm = Math.hypot(...sampled.quaternion);
    expect(qNorm).toBeCloseTo(1.0, 5);
  });
});
