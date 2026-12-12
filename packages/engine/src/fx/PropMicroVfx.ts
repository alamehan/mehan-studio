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

/**
 * Soft, lumpy puff texture (radial falloff broken up by a few deterministic lobes), built from
 * data so it needs no canvas: steam and dust read as soft volumes instead of lit spheres.
 */
function createPuffTexture(): THREE.DataTexture {
  const n = 64;
  const data = new Uint8Array(n * n * 4);
  const lobes = [
    [0.38, 0.42, 0.22],
    [0.62, 0.4, 0.24],
    [0.5, 0.62, 0.26],
    [0.45, 0.52, 0.3],
    [0.58, 0.56, 0.2],
  ] as const;
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      let a = 0;
      for (const [cx, cy, r] of lobes) {
        const d = Math.hypot(u - cx, v - cy) / r;
        a = Math.max(a, Math.max(0, 1 - d * d));
      }
      const edge = Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) / 0.5);
      a = Math.min(1, a * Math.sqrt(edge) * 1.15);
      const i = (y * n + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(a * a * (3 - 2 * a) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** Sprite size per unit of the old sphere scale (sphere diameter, widened for the soft falloff). */
const DUST_SPRITE_M = 0.18 * 2 * 1.5;
const STEAM_SPRITE_M = 0.32 * 2 * 1.5;

function hash01(i: number, seed: number): number {
  let h = (Math.imul(i + 1, 374761393) ^ Math.imul(seed + 17, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Stateless, seek-deterministic reference-grade physical micro-VFX pool:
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

  private readonly dustMeshes: THREE.Sprite[] = [];
  private readonly steamMeshes: THREE.Sprite[] = [];
  private readonly dustBaseColor = new THREE.Color(0xd6c7b2);
  private readonly steamBaseColor = new THREE.Color(0xf4f5f0);
  private lightLevel = 1;
  private readonly sandMeshes: THREE.Mesh[] = [];
  private readonly speedLinePositions: Float32Array;
  private readonly speedLineGeo: THREE.BufferGeometry;
  private readonly speedLines: THREE.LineSegments;
  private readonly shards: THREE.InstancedMesh;
  private readonly shardCount = 48;
  /** Flame, fireball and glint sprites (`fire_flames`, `explosion_burst`, `sparkle_glints`). */
  private readonly flameMeshes: THREE.Sprite[] = [];
  private readonly flameHot = new THREE.Color(0xffe08a);
  private readonly flameCool = new THREE.Color(0xff4a12);
  private readonly smokeDark = new THREE.Color(0x3a3633);
  private readonly glint = new THREE.Color(0xfff6d8);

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

    // 2-3. Impact dust cloudlets (16) and steam / smoke-ribbon puffs (40): soft camera-facing
    // puff sprites, each turned differently so overlapping puffs never repeat one shape.
    const puffTex = pool.track(createPuffTexture());
    const makePuff = (color: THREE.Color, i: number, salt: number): THREE.Sprite => {
      const mat = pool.track(
        new THREE.SpriteMaterial({
          map: puffTex,
          color: color.clone(),
          transparent: true,
          opacity: 0.8,
          depthWrite: false,
          rotation: hash01(i, salt) * Math.PI * 2,
        }),
      );
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.root.add(sprite);
      return sprite;
    };
    for (let i = 0; i < 16; i += 1) this.dustMeshes.push(makePuff(this.dustBaseColor, i, 41));
    for (let i = 0; i < 40; i += 1) this.steamMeshes.push(makePuff(this.steamBaseColor, i, 73));
    for (let i = 0; i < 36; i += 1) this.flameMeshes.push(makePuff(this.flameHot, i, 97));

    // 3b. Horizontal Speed-Blur Smear Lines (`speed_lines` for high-speed reference-short chase shots!)
    const speedLineCount = 44;
    this.speedLinePositions = new Float32Array(speedLineCount * 6);
    this.speedLineGeo = pool.track(new THREE.BufferGeometry());
    this.speedLineGeo.setAttribute("position", new THREE.BufferAttribute(this.speedLinePositions, 3));
    const speedMat = pool.track(
      new THREE.LineBasicMaterial({
        color: 0xf8fafc,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    this.speedLines = new THREE.LineSegments(this.speedLineGeo, speedMat);
    this.speedLines.frustumCulled = false;
    this.speedLines.visible = false;
    this.root.add(this.speedLines);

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

    // 5. Shards of an object that bursts (`shatter_burst`): thrown out, tumbling, bouncing to rest.
    const shardGeo = pool.track(new THREE.TetrahedronGeometry(0.07, 0));
    const shardMat = pool.track(new THREE.MeshStandardMaterial({ color: 0xe8edf2, roughness: 0.3, metalness: 0.05 }));
    this.shards = new THREE.InstancedMesh(shardGeo, shardMat, this.shardCount);
    this.shards.frustumCulled = false;
    this.shards.castShadow = true;
    this.shards.visible = false;
    this.root.add(this.shards);
  }

  private evaluateShards(cue: ActivePropVfxCue): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    // Shards lie on the ground for a while, then shrink away.
    const fade = cue.localSec > cue.durationSec - 0.5 ? Math.max(0, (cue.durationSec - cue.localSec) / 0.5) : 1;
    for (let i = 0; i < this.shardCount; i += 1) {
      const st = shardStateAt(i, cue.localSec, cue.seed, cue.dims);
      p.set(cue.origin.x + st.position[0], cue.origin.y + st.position[1], cue.origin.z + st.position[2]);
      q.setFromEuler(e.set(st.spin[0], st.spin[1], st.spin[2]));
      sc.setScalar(st.scale * fade);
      this.shards.setMatrixAt(i, m.compose(p, q, sc));
    }
    this.shards.instanceMatrix.needsUpdate = true;
    this.shards.visible = fade > 0;
  }

  /**
   * Overall light on the set (0..1.5, 1 = daylight). Puff sprites are unlit, so their colour
   * follows the set's light: night steam is grey-blue, not glowing white.
   */
  setLightLevel(level: number): void {
    this.lightLevel = Math.max(0.12, Math.min(1.5, level));
  }

  evaluateCues(cues: readonly ActivePropVfxCue[]): void {
    let anySparks = false;
    let anySpeedLines = false;
    let dustIdx = 0;
    let steamIdx = 0;
    let sandIdx = 0;

    for (const m of this.dustMeshes) m.visible = false;
    for (const m of this.steamMeshes) m.visible = false;
    for (const m of this.sandMeshes) m.visible = false;
    this.speedLines.visible = false;
    this.shards.visible = false;
    for (const m of this.flameMeshes) m.visible = false;
    let flameIdx = 0;
    const nextFlame = (): THREE.Sprite | undefined => this.flameMeshes[flameIdx++];

    const shatterCue = cues.find((c) => c.kind === "shatter_burst");
    if (shatterCue) this.evaluateShards(shatterCue);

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
      if (cue.kind === "fire_flames") {
        // Tongues of flame rising from the top of the source, hot yellow to red, flickering.
        const k = Math.max(0.18, Math.min(1.4, Math.max(cue.dims[0], cue.dims[2]) / 1.6));
        for (let i = 0; i < 14; i += 1) {
          const m = nextFlame();
          if (!m) break;
          const period = 0.62 + hash01(i, cue.seed) * 0.3;
          const phase = ((cue.localSec + hash01(i + 5, cue.seed) * period) % period) / period;
          const ang = hash01(i + 9, cue.seed) * Math.PI * 2;
          const r = (0.12 + hash01(i + 13, cue.seed) * 0.3) * k * (1 - phase * 0.6);
          m.visible = true;
          m.position.set(
            cue.origin.x + Math.cos(ang) * r + Math.sin(cue.localSec * 9 + i) * 0.04 * k,
            cue.origin.y + cue.dims[1] * 0.86 + phase * 0.95 * k,
            cue.origin.z + Math.sin(ang) * r,
          );
          const sc = (0.5 * (1 - phase) + 0.12) * k * (0.85 + 0.3 * Math.sin(cue.localSec * 23 + i * 2.1));
          m.scale.set(sc * 0.8, sc * 1.25, 1);
          m.material.color.copy(this.flameHot).lerp(this.flameCool, phase);
          m.material.opacity = Math.min(1, phase * 6) * (1 - phase) * 0.95;
        }
      } else if (cue.kind === "explosion_burst") {
        // A fireball that swells fast, then rolls up into dark smoke.
        const u = Math.max(0, Math.min(1, cue.localSec / Math.max(0.6, cue.durationSec)));
        const k = Math.max(0.6, Math.min(3, Math.max(cue.dims[0], cue.dims[1], cue.dims[2]) * 0.9));
        const grow = 1 - (1 - Math.min(1, u * 2.4)) ** 3;
        for (let i = 0; i < 16; i += 1) {
          const m = nextFlame();
          if (!m) break;
          const ang = (i / 16) * Math.PI * 2 + hash01(i, cue.seed);
          const up = hash01(i + 3, cue.seed);
          const r = grow * k * (0.5 + hash01(i + 7, cue.seed) * 0.7);
          m.visible = u < 0.99;
          m.position.set(
            cue.origin.x + Math.cos(ang) * r * 0.8,
            cue.origin.y + cue.dims[1] * 0.5 + up * r * 0.9 + u * u * 1.6 * k,
            cue.origin.z + Math.sin(ang) * r * 0.8,
          );
          const sc = (0.5 + grow * 1.3 + u * 0.8) * k;
          m.scale.set(sc, sc, 1);
          const smoke = Math.max(0, Math.min(1, (u - 0.18) / 0.4));
          m.material.color.copy(this.flameHot).lerp(this.flameCool, Math.min(1, u * 4)).lerp(this.smokeDark, smoke);
          m.material.opacity = (1 - u) ** 0.8 * 0.92;
        }
      } else if (cue.kind === "sparkle_glints") {
        // Small glints that twinkle on and off around the object.
        for (let i = 0; i < 10; i += 1) {
          const m = nextFlame();
          if (!m) break;
          const period = 0.9 + hash01(i, cue.seed) * 0.7;
          const phase = ((cue.localSec + hash01(i + 2, cue.seed) * period) % period) / period;
          const tw = Math.sin(phase * Math.PI) ** 3;
          m.visible = tw > 0.02;
          m.position.set(
            cue.origin.x + (hash01(i + 4, cue.seed) - 0.5) * cue.dims[0] * 1.1,
            cue.origin.y + hash01(i + 6, cue.seed) * cue.dims[1] * 1.05 + 0.04,
            cue.origin.z + (hash01(i + 8, cue.seed) - 0.5) * cue.dims[2] * 1.1,
          );
          const sc = (0.05 + 0.14 * tw) * Math.max(0.5, Math.min(2, Math.max(...cue.dims)));
          m.scale.set(sc, sc, 1);
          m.material.color.copy(this.glint);
          m.material.opacity = tw;
        }
      } else if (cue.kind === "impact_dust") {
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
          const sc = (0.55 + easeOut * 1.45) * DUST_SPRITE_M;
          m.scale.set(sc, sc, 1);
          m.material.color.copy(this.dustBaseColor).multiplyScalar(this.lightLevel);
          m.material.opacity = (1 - u) * 0.72;
        }
      } else if (cue.kind === "chimney_steam" || cue.kind === "smoke_ribbon") {
        const fwdX = cue.tangent?.[0] ?? 0;
        const fwdY = cue.tangent?.[1] ?? 0;
        const fwdZ = cue.tangent?.[2] ?? -1;
        const backX = -fwdX;
        const backY = -fwdY;
        const backZ = -fwdZ;
        const isRibbon = cue.kind === "smoke_ribbon";
        const count = isRibbon ? 28 : 14;
        const stackFwd = cue.dims[2] > 3.5 ? cue.dims[2] * 0.25 : 0;
        // Sized to the source: a locomotive's stack throws metres of steam, a mug or a candle a wisp.
        const k = Math.max(0.16, Math.min(1, Math.max(cue.dims[0], cue.dims[1], cue.dims[2]) / 2.4));
        for (let i = 0; i < count && steamIdx < this.steamMeshes.length; i += 1, steamIdx += 1) {
          const m = this.steamMeshes[steamIdx]!;
          const period = isRibbon ? 2.25 : 1.5;
          const phase = ((cue.localSec + (i / count) * period) % period) / period;
          const lift = (isRibbon ? Math.pow(phase, 0.72) * 3.85 : phase * 3.1) * k;
          const driftBack = (isRibbon ? phase * 11.5 : phase * 4.2) * k * (cue.tangent ? 1 : 0.15);
          const curl = Math.sin(phase * 10 + i * 0.8) * (0.14 + phase * 0.42) * k;
          m.visible = true;
          m.position.set(
            cue.origin.x + fwdX * stackFwd + backX * driftBack + curl,
            cue.origin.y + cue.dims[1] * 0.9 + fwdY * stackFwd + backY * driftBack * 0.25 + lift,
            cue.origin.z + fwdZ * stackFwd + backZ * driftBack + Math.cos(phase * 8 + i) * 0.22 * k,
          );
          const sc = (isRibbon ? 0.56 + Math.pow(phase, 0.65) * 2.55 : 0.48 + phase * 2.25) * k;
          m.scale.set(sc * 1.24 * STEAM_SPRITE_M, sc * 0.95 * STEAM_SPRITE_M, 1);
          const fade = Math.min(1, phase * 7) * Math.pow(Math.max(0, 1 - phase), 0.75);
          m.material.color.copy(this.steamBaseColor).multiplyScalar(this.lightLevel);
          m.material.opacity = fade * (isRibbon ? 0.78 : 0.72);
        }
      } else if (cue.kind === "speed_lines") {
        anySpeedLines = true;
        const fwdX = cue.tangent?.[0] ?? 0;
        const fwdZ = cue.tangent?.[2] ?? -1;
        const rightX = -fwdZ;
        const rightZ = fwdX;
        const total = this.speedLinePositions.length / 6;
        for (let k = 0; k < total; k += 1) {
          const life = 0.28 + hash01(k * 5, cue.seed) * 0.22;
          const phase = ((cue.localSec + hash01(k * 11, cue.seed) * life) % life) / life;
          const lat = (hash01(k * 13, cue.seed) - 0.5) * 7.5;
          const hOff = 0.25 + hash01(k * 17, cue.seed) * 3.2;
          const along = 5.5 - phase * 15.0;
          const len = 1.6 + hash01(k * 19, cue.seed) * 2.2;
          const px = cue.origin.x + fwdX * along + rightX * lat;
          const py = cue.origin.y + hOff;
          const pz = cue.origin.z + fwdZ * along + rightZ * lat;
          const o = k * 6;
          this.speedLinePositions[o] = px;
          this.speedLinePositions[o + 1] = py;
          this.speedLinePositions[o + 2] = pz;
          this.speedLinePositions[o + 3] = px - fwdX * len;
          this.speedLinePositions[o + 4] = py;
          this.speedLinePositions[o + 5] = pz - fwdZ * len;
        }
        (this.speedLineGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      } else if (cue.kind === "drizzle_spray") {
        const fwdX = cue.tangent?.[0] ?? 0;
        const fwdZ = cue.tangent?.[2] ?? -1;
        const rightX = -fwdZ;
        const rightZ = fwdX;
        for (let i = 0; i < 8 && dustIdx < this.dustMeshes.length; i += 1, dustIdx += 1) {
          const m = this.dustMeshes[dustIdx]!;
          const side = i % 2 === 0 ? -1 : 1;
          const phase = ((cue.localSec + i * 0.11) % 0.55) / 0.55;
          m.visible = true;
          m.position.set(
            cue.origin.x - fwdX * (1.2 + phase * 3.5) + rightX * side * (0.85 + phase * 0.9),
            cue.origin.y + 0.14 + phase * 0.65,
            cue.origin.z - fwdZ * (1.2 + phase * 3.5) + rightZ * side * (0.85 + phase * 0.9),
          );
          const sc = (0.55 + phase * 1.1) * DUST_SPRITE_M;
          m.scale.set(sc, sc, 1);
          m.material.color.setHex(0xcbd5e1).multiplyScalar(this.lightLevel);
          m.material.opacity = (1 - phase) * 0.42;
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
    this.speedLines.visible = anySpeedLines;
  }
}

export interface ShardState {
  position: [number, number, number];
  spin: [number, number, number];
  scale: number;
}

/**
 * One shard of a burst object, `localSec` after the burst: thrown outward and up from the object's
 * middle, falling under gravity, losing most of its speed at each ground bounce, then lying still.
 */
export function shardStateAt(i: number, localSec: number, seed: number, dims: readonly [number, number, number]): ShardState {
  const g = 9.81;
  const ang = hash01(i * 3, seed) * Math.PI * 2;
  const out = 1.2 + hash01(i * 5 + 1, seed) * 2.6;
  const up = 1.4 + hash01(i * 7 + 2, seed) * 3.2;
  const y0 = Math.max(0.12, dims[1] * (0.3 + hash01(i * 11 + 3, seed) * 0.5));
  const vx = Math.cos(ang) * out;
  const vz = Math.sin(ang) * out;
  // Vertical: piecewise parabolas with restitution 0.3; horizontal speed halves at each bounce.
  let t = localSec;
  let y = y0;
  let vy = up;
  let px = Math.cos(ang) * dims[0] * 0.3;
  let pz = Math.sin(ang) * dims[2] * 0.3;
  let hspeed = 1;
  let resting = false;
  for (let k = 0; k < 5; k += 1) {
    const tHit = (vy + Math.sqrt(vy * vy + 2 * g * y)) / g;
    if (t < tHit) {
      px += vx * hspeed * t;
      pz += vz * hspeed * t;
      y = y + vy * t - 0.5 * g * t * t;
      t = 0;
      break;
    }
    px += vx * hspeed * tHit;
    pz += vz * hspeed * tHit;
    t -= tHit;
    vy = (g * tHit - vy) * 0.3;
    y = 0;
    hspeed *= 0.35;
    if (vy < 0.3) {
      resting = true;
      break;
    }
  }
  if (t > 0 && !resting) resting = true;
  const spinT = Math.min(localSec, 1.6);
  const spinK = 4 + hash01(i * 13, seed) * 9;
  return {
    position: [px, Math.max(0.03, y + 0.03), pz],
    spin: [spinT * spinK, spinT * spinK * 0.7 + i, spinT * spinK * 0.4],
    scale: (0.55 + hash01(i * 17, seed) * 0.9) * Math.max(0.6, Math.min(2.4, dims[0] * 1.6)),
  };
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
