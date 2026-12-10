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
 * - `sand_stream`: glowing golden falling sand-jet granules pouring onto wheel-rail contact patches
 * - `impact_dust`: soft cream-tan expanding ground dust cloudlets at heavy landing/ram impacts
 * - `chimney_steam`: billowing white steam puffs rising cleanly above chimneys/boilers
 * - `mechanical_vibrate`: deterministic micro-rattle offset returned for vibrating props
 *
 * Pre-allocates fixed GPU buffers tracked in `DisposablePool` so rendering allocates 0 geometries/frame.
 */
export class PropMicroVfxSystem {
  readonly root = new THREE.Group();

  private readonly sparkCount = 72;
  private readonly sparkPositions: Float32Array;
  private readonly sparkGeo: THREE.BufferGeometry;
  private readonly sparkLines: THREE.LineSegments;

  private readonly dustMeshes: THREE.Mesh[] = [];
  private readonly steamMeshes: THREE.Mesh[] = [];
  private readonly sandMeshes: THREE.Mesh[] = [];

  constructor(pool: DisposablePool) {
    this.root.name = "prop-micro-vfx-system";

    // 1. Wheel / Impact Sparks (`LineSegments` — vivid elongated golden streaks)
    this.sparkPositions = new Float32Array(this.sparkCount * 6);
    this.sparkGeo = pool.track(new THREE.BufferGeometry());
    this.sparkGeo.setAttribute("position", new THREE.BufferAttribute(this.sparkPositions, 3));
    const sparkMat = pool.track(
      new THREE.LineBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.98,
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

    // 3. Chimney / Exhaust Steam Puffs (`24` voluminous soft white puffs)
    const steamGeo = pool.track(new THREE.IcosahedronGeometry(0.28, 1));
    for (let i = 0; i < 24; i += 1) {
      const mat = pool.track(
        new THREE.MeshStandardMaterial({
          color: 0xf8fafc,
          emissive: 0xe2e8f0,
          emissiveIntensity: 0.32,
          roughness: 0.88,
          metalness: 0,
          transparent: true,
          opacity: 0.82,
          depthWrite: false,
        }),
      );
      const m = new THREE.Mesh(steamGeo, mat);
      m.visible = false;
      this.root.add(m);
      this.steamMeshes.push(m);
    }

    // 4. Golden Sand-Stream Jet Granules (`28` warm glowing sand beads + rail bounce spray)
    const sandGeo = pool.track(new THREE.DodecahedronGeometry(0.052, 0));
    for (let i = 0; i < 28; i += 1) {
      const mat = pool.track(
        new THREE.MeshStandardMaterial({
          color: 0xfbbf24,
          emissive: 0xf59e0b,
          emissiveIntensity: 0.55,
          roughness: 0.65,
          metalness: 0.08,
          transparent: true,
          opacity: 0.94,
        }),
      );
      const m = new THREE.Mesh(sandGeo, mat);
      m.visible = false;
      this.root.add(m);
      this.sandMeshes.push(m);
    }
  }

  evaluateCues(cues: readonly ActivePropVfxCue[]): void {
    let anySparks = false;
    let dustIdx = 0;
    let steamIdx = 0;
    let sandIdx = 0;

    for (const m of this.dustMeshes) m.visible = false;
    for (const m of this.steamMeshes) m.visible = false;
    for (const m of this.sandMeshes) m.visible = false;

    const sparkCues = cues.filter((c) => c.kind === "wheel_sparks");
    if (sparkCues.length > 0) {
      anySparks = true;
      const perCue = Math.max(1, Math.floor(this.sparkCount / sparkCues.length));
      let cursor = 0;
      for (const cue of sparkCues) {
        const fwdX = cue.tangent?.[0] ?? 0;
        const fwdZ = cue.tangent?.[2] ?? -1;
        const backX = -fwdX;
        const backZ = -fwdZ;
        const rightX = -fwdZ;
        const rightZ = fwdX;
        for (let k = 0; k < perCue && cursor < this.sparkCount; k += 1, cursor += 1) {
          const life = 0.26 + hash01(k * 3, cue.seed) * 0.24;
          const phase = ((cue.localSec + hash01(k * 7 + 1, cue.seed) * life) % life) / life;
          const side = k % 2 === 0 ? -1 : 1;
          const axleFwd = ((k % 3) - 1) * 1.15;
          const lateral = side * Math.max(0.55, cue.dims[0] * 0.34);
          const sprayOut = side * (0.25 + hash01(k * 11, cue.seed) * 0.95);
          const speedBack = 2.2 + hash01(k * 13, cue.seed) * 3.1;
          const upVel = 1.65 + hash01(k * 17, cue.seed) * 2.35;
          const t = phase * life;
          const baseX = cue.origin.x + fwdX * axleFwd + rightX * lateral;
          const baseZ = cue.origin.z + fwdZ * axleFwd + rightZ * lateral;
          const px = baseX + rightX * sprayOut * t + backX * speedBack * t;
          const py = Math.max(0.04, cue.origin.y + 0.14 + upVel * t - 5.2 * t * t);
          const pz = baseZ + rightZ * sprayOut * t + backZ * speedBack * t;
          const tailDt = 0.062;
          const tx = px - (backX * speedBack + rightX * sprayOut) * tailDt;
          const ty = Math.max(0.03, py - (upVel - 10.4 * t) * tailDt);
          const tz = pz - (backZ * speedBack + rightZ * sprayOut) * tailDt;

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
        const fwdX = cue.tangent?.[0] ?? 0;
        const fwdZ = cue.tangent?.[2] ?? -1;
        const backX = -fwdX;
        const backZ = -fwdZ;
        // Anchor puffs cleanly over the front smokestack (~30% forward along long vehicles)
        const stackFwd = cue.dims[2] > 3.5 ? cue.dims[2] * 0.28 : 0;
        for (let i = 0; i < 12 && steamIdx < this.steamMeshes.length; i += 1, steamIdx += 1) {
          const m = this.steamMeshes[steamIdx]!;
          const period = 1.45;
          const phase = ((cue.localSec + (i / 12) * period) % period) / period;
          const lift = phase * 3.1;
          const driftBack = phase * 3.6;
          m.visible = true;
          m.position.set(
            cue.origin.x + fwdX * stackFwd + backX * driftBack + Math.sin(phase * 7 + i) * 0.22,
            cue.origin.y + cue.dims[1] * 0.88 + lift,
            cue.origin.z + fwdZ * stackFwd + backZ * driftBack + Math.cos(phase * 6 + i) * 0.22,
          );
          const sc = 0.48 + phase * 2.25;
          m.scale.set(sc * 1.15, sc * 0.92, sc * 1.15);
          (m.material as THREE.MeshStandardMaterial).opacity = Math.sin(phase * Math.PI) * 0.84;
        }
      } else if (cue.kind === "sand_stream") {
        const fwdX = cue.tangent?.[0] ?? 0;
        const fwdZ = cue.tangent?.[2] ?? -1;
        const rightX = -fwdZ;
        const rightZ = fwdX;
        // Golden falling sand jet pouring from twin side sand nozzles straight onto rail contact patch!
        for (let i = 0; i < 24 && sandIdx < this.sandMeshes.length; i += 1, sandIdx += 1) {
          const m = this.sandMeshes[sandIdx]!;
          const side = i % 2 === 0 ? -1 : 1;
          const nozzleFwd = i % 4 < 2 ? 1.85 : 0.72;
          const period = 0.46;
          const phase = ((cue.localSec + (i / 24) * period) % period) / period;
          const lateral = side * Math.max(0.62, cue.dims[0] * 0.35);
          const startY = cue.origin.y + 0.56;
          const fallY = startY - phase * 0.46;
          // Once grains strike the rail (`phase > 0.75`), puff outward as a golden traction spray!
          const bouncePhase = Math.max(0, (phase - 0.72) / 0.28);
          const sprayOut = side * bouncePhase * (0.18 + hash01(i * 13, cue.seed) * 0.34);
          const sprayUp = bouncePhase * (1 - bouncePhase) * 0.42;
          const driftBack = -bouncePhase * 0.55;

          m.visible = true;
          m.position.set(
            cue.origin.x + fwdX * (nozzleFwd + driftBack) + rightX * (lateral + sprayOut),
            Math.max(0.08, fallY + sprayUp),
            cue.origin.z + fwdZ * (nozzleFwd + driftBack) + rightZ * (lateral + sprayOut),
          );
          const sc = 0.65 + (1 - bouncePhase * 0.35) * (0.55 + hash01(i * 5, cue.seed) * 0.55);
          m.scale.setScalar(sc);
          m.rotation.set(cue.localSec * 6 + i, i * 1.1, cue.localSec * 4);
          (m.material as THREE.MeshStandardMaterial).opacity =
            phase > 0.85 ? (1 - phase) / 0.15 : 0.94;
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
  const amp = 0.022 * env;
  return [
    Math.sin(localSec * 52 + seed) * amp,
    Math.abs(Math.cos(localSec * 64 + seed * 1.7)) * amp * 1.4,
    Math.cos(localSec * 47 + seed * 0.9) * amp,
  ];
}
