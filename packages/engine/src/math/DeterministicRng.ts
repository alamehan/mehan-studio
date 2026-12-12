import type * as THREE from "three";

/**
 * Stateless FNV-1a + SplitMix32 hash returning a deterministic float in `[0, 1)`.
 * Safe for out-of-order `renderAt(t)` timeline scrubbing (zero mutable RNG state).
 */
export function statelessRand01(seed: number, salt: string, index: number): number {
  let h = 2166136261 ^ (seed | 0);
  for (let i = 0; i < salt.length; i += 1) {
    h ^= salt.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= Math.imul(index | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  const u32 = (h ^ (h >>> 16)) >>> 0;
  return u32 / 4294967296;
}

/**
 * Deterministic smooth value harmonic for camera breathing and foliage wind at timestamp `t`.
 */
export function deterministicWave(timeSec: number, seed: number, freqHz: number, phaseIndex = 0): number {
  const phase = statelessRand01(seed, "wave", phaseIndex) * Math.PI * 2;
  const primary = Math.sin(timeSec * freqHz * Math.PI * 2 + phase);
  const secondary = Math.sin(timeSec * freqHz * 1.618 * Math.PI * 2 + phase * 1.7) * 0.35;
  return (primary + secondary) / 1.35;
}

export interface GpuDisposable {
  dispose(): void;
}

/**
 * Tracks Three.js BufferGeometry, Material, Texture, and RenderTarget allocations
 * so style swaps and `StageRuntime.dispose()` leave 0 leaked WebGL resources.
 */
export class DisposablePool {
  private readonly items = new Set<GpuDisposable>();

  track<T extends GpuDisposable>(resource: T): T {
    this.items.add(resource);
    return resource;
  }

  trackObject3D<T extends THREE.Object3D>(root: T): T {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) {
        this.items.add(mesh.geometry);
      }
      if (mesh.material) {
        if (Array.isArray(mesh.material)) {
          for (const m of mesh.material) this.items.add(m);
        } else {
          this.items.add(mesh.material);
        }
      }
    });
    return root;
  }

  disposeAll(): void {
    for (const item of this.items) {
      item.dispose();
    }
    this.items.clear();
  }

  /** Moves every tracked resource into a new pool (to dispose later) and empties this one. */
  handOff(): DisposablePool {
    const next = new DisposablePool();
    for (const item of this.items) next.items.add(item);
    this.items.clear();
    return next;
  }

  get size(): number {
    return this.items.size;
  }
}
