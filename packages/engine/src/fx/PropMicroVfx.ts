import type { PropVfxKind } from "@mehan-studio/schema";
import * as THREE from "three";
import type { DisposablePool } from "../math/DeterministicRng.js";

export interface ActivePropVfxCue {
  kind: PropVfxKind;
  origin: THREE.Vector3;
  localSec: number;
  durationSec: number;
  seed: number;
  dims: [number, number, number];
  tangent?: [number, number, number];
}

function hash01(i: number, seed: number): number {
  let h = (Math.imul(i + 1, 374761393) ^ Math.imul(seed + 17, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Stateless, seek-deterministic SegmentZero-grade physical micro-VFX pool:
 * - `wheel_sparks`: bright golden-amber directional spark streaks flying off spinning wheels
 * - `impact_dust`: soft cream-tan expanding ground dust cloudlets at heavy landing/ram impacts
 * - `chimney_steam`: billowing white steam puffs rising cleanly above chimneys/boilers
 * - `mechanical_vibrate`: deterministic micro-rattle offset returned for vibrating props
 *
 * Pre-allocates fixed GPU buffers tracked in `DisposablePool` so rendering allocates 0 geometries/frame.
 */
export class PropMicroVfxSystem {
  readonly root = new THREE.Group();

  private readonly sparkCount = 48;
  private readonly sparkPositions: Float32Array;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkLines: THREE.LineSegments;

  private readonly dustMeshes: THREE.Mesh[] = [];
  private readonly steamMeshes: THREE.Mesh[] = [];

  constructor(pool: DisposablePool) {
    this.root.name = "prop-micro-vfx-system";

    // 1. Wheel / Impact Sparks (`LineSegments`)
    this.sparkPositions = new Float32Array(this.sparkCount * 6);
    this.sparkGeo = pool.track(new THREE.BufferGeometry());
    this.sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sparkPositions, 3));
    const sparkMat = pool.track(
      new THREE.LineBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.94,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.sparkLines = new THREE.LineSegments(this.sparkGeo, sparkMat);
    this.sparkLines.frustumCulled = false;
    this.sparkLines.visible = false;
    this.root.add(this.sparkLines);

    // 2. Impact Dust Cloudlets (`16` soft spheres)
    const cloudGeo = pool.track(new THREE.SphereGeometry(0.18, 10, 8));
    for (let i = 0; i < 16; i += 1) {
      const mat = pool.track(
        new THREE.MeshStandardMaterial({
          color: 0xd6c7b2,
          roughness: 0.95,
          metalness: 0,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
        }),
      );
      const m = new THREE.Mesh(cloudGeo, mat);
      m.visible = false;
      this.root.add(m);
      this.dustMeshes.push(m);
    }

    // 3. Chimney / Exhaust Steam Puffs (`18` soft white puffs)
    const steamGeo = pool.track(new THREE.SphereGeometry(0.24, 12, 10));
    for (let i = 0; i < 18; i += 1) {
      const mat = pool.track(
        new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0xe2e8f0,
          emissiveIntensity: 0.25,
          roughness: 0.9,
          metalness: 0,
          transparent: true,
          opacity: 0.76,
          depthWrite: false,
        }),
      );
      const m = new THREE.Mesh(steamGeo, mat);
      m.visible = false;
      this.root.add(m);
      this.steamMeshes.push(m);
    }
  }

  evaluateCues(cues: readonly ActivePropVfxCue[]): void {
    let anySparks = false;
    let dustIdx = 0;
    let steamIdx = 0;

    for (const m of this.dustMeshes) m.visible = false;
    for (const m of this.steamMeshes) m.visible = false;

    const sparkCues = cues.filter((c) => c.kind === "wheel_sparks");
    if (sparkCues.length > 0) {
      anySparks = true;
      const perCue = Math.max(1, Math.floor(this.sparkCount / sparkCues.length));
      let cursor = 0;
      for (const cue of sparkCues) {
        const backX = -(cue.tangent?.[0] ?? 0);
        const backZ = -(cue.tangent?.[2] ?? 1);
        for (let k = 0; k < perCue && cursor < this.sparkCount; k += 1, cursor += 1) {
          const life = 0.28 + hash01(k * 3, cue.seed) * 0.24;
          const phase = ((cue.localSec + hash01(k * 7 + 1, cue.seed) * life) % life) / life;
          const side = k % 2 === 0 ? -1 : 1;
          const spreadX = (hash01(k * 11, cue.seed) - 0.5) * 0.9 + side * cue.dims[0] * 0.36;
          const speedBack = 1.6 + hash01(k * 13, cue.seed) * 2.4;
          const upVel = 1.4 + hash01(k * 17, cue.seed) * 1.9;
          const t = phase * life;
          const px = cue.origin.x + spreadX * (0.45 + phase) + backX * speedBack * t;
          const py = Math.max(0.03, cue.origin.y + 0.09 + upVel * t - 4.8 * t * t);
          const pz = cue.origin.z + backZ * speedBack * t + (hash01(k * 19, cue.seed) - 0.5) * 0.5;
          const tailDt = 0.045;
          const tx = px - backX * speedBack * tailDt;
          const ty = Math.max(0.02, py - (upVel - 9.6 * t) * tailDt);
          const tz = pz - backZ * speedBack * tailDt;

          const o = cursor * 6;
          this.sparkPositions[o] = px;
          this.sparkPositions[o + 1] = py;
          this.sparkPositions[o + 2] = pz;
          this.sparkPositions[o + 3] = tx;
          this.sparkPositions[o + 4] = ty;
          this.sparkPositions[o + 5] = tz;
        }
      }
      for (; cursor < this.sparkCount; cursor += 1) {
        const o = cursor * 6;
        this.sparkPositions.fill(0, o, o + 6);
      }
      const attr = this.sparkGeo.getAttribute("position") as THREE.BufferAttribute;
      attr.needsUpdate = true;
    }
    this.sparkLines.visible = anySparks;

    for (const cue of cues) {
      if (cue.kind === "impact_dust") {
        const u = Math.max(0, Math.min(1, cue.localSec / Math.max(0.25, cue.durationSec)));
        const easeOut = 1 - (1 - u) * (1 - u);
        for (let i = 0; i < 8 && dustIdx < this.dustMeshes.length; i += 1, dustIdx += 1) {
          const m = this.dustMeshes[dustIdx]!;
          const ang = (i / 8) * Math.PI * 2 + hash01(i, cue.seed) * 0.4;
          const r = (0.3 + cue.dims[0] * 0.32) * (0.25 + easeOut * 1.35);
          m.visible = u < 0.98;
          m.position.set(
            cue.origin.x + Math.cos(ang) * r,
            cue.origin.y + 0.08 + easeOut * (0.36 + hash01(i + 19, cue.seed) * 0.25),
            cue.origin.z + Math.sin(ang) * r,
          );
          const sc = 0.55 + easeOut * 1.45;
          m.scale.setScalar(sc);
          (m.material as THREE.MeshStandardMaterial).opacity = (1 - u) * 0.72;
        }
      } else if (cue.kind === "chimney_steam") {
        const backX = -(cue.tangent?.[0] ?? 0);
        const backZ = -(cue.tangent?.[2] ?? 1);
        for (let i = 0; i < 9 && steamIdx < this.steamMeshes.length; i += 1, steamIdx += 1) {
          const m = this.steamMeshes[steamIdx]!;
          const period = 1.65;
          const phase = ((cue.localSec + (i / 9) * period) % period) / period;
          const lift = phase * 2.4;
          const driftBack = phase * 1.9;
          m.visible = true;
          m.position.set(
            cue.origin.x + backX * driftBack + Math.sin(phase * 6 + i) * 0.14,
            cue.origin.y + cue.dims[1] * 0.96 + lift,
            cue.origin.z + backZ * driftBack + Math.cos(phase * 5 + i) * 0.14,
          );
          const sc = 0.45 + phase * 1.85;
          m.scale.setScalar(sc);
          (m.material as THREE.MeshStandardMaterial).opacity = Math.sin(phase * Math.PI) * 0.78;
        }
      }
    }
  }
}

export function evaluateMechanicalVibrationOffset(
  localSec: number,
  durationSec: number,
  seed: number,
): [number, number, number] {
  const u = Math.max(0, Math.min(1, localSec / Math.max(0.1, durationSec)));
  const env = Math.sin(u * Math.PI);
  const amp = 0.018 * env;
  return [
    Math.sin(localSec * 52 + seed) * amp,
    Math.abs(Math.cos(localSec * 64 + seed * 1.7)) * amp * 1.4,
    Math.cos(localSec * 47 + seed * 0.9) * amp,
  ];
}
