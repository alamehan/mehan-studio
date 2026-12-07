import type { SceneDocumentV1 } from "@mehan-studio/schema";
import * as THREE from "three";
import { easeDirector } from "../math/AnimationDirectorKinematics.js";
import type { DisposablePool } from "../math/DeterministicRng.js";
import type { SolvedSceneLayout } from "../placement/SocketSolver.js";

let sharedSoftDotTex: THREE.DataTexture | null = null;
let sharedPropShadowTex: THREE.DataTexture | null = null;

function getSharedSoftDotTexture(): THREE.DataTexture {
  if (sharedSoftDotTex) return sharedSoftDotTex;
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const dy = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const dx = (x / (size - 1)) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      const alpha = r2 >= 1 ? 0 : Math.pow(1 - r2, 2.0);
      const o = (y * size + x) * 4;
      data[o] = 255;
      data[o + 1] = 250;
      data[o + 2] = 235;
      data[o + 3] = Math.round(alpha * 235);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedSoftDotTex = tex;
  return tex;
}

function getSharedPropContactShadowTexture(): THREE.DataTexture {
  if (sharedPropShadowTex) return sharedPropShadowTex;
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    const dy = (y / (size - 1)) * 2 - 1;
    for (let x = 0; x < size; x += 1) {
      const dx = (x / (size - 1)) * 2 - 1;
      const r2 = dx * dx + dy * dy;
      const alpha = r2 >= 1 ? 0 : Math.pow(1 - r2, 1.9);
      const o = (y * size + x) * 4;
      data[o] = 14;
      data[o + 1] = 19;
      data[o + 2] = 30;
      data[o + 3] = Math.round(alpha * 124);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  sharedPropShadowTex = tex;
  return tex;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface MoteBaseSpec {
  baseX: number;
  baseY: number;
  baseZ: number;
  freqX: number;
  freqY: number;
  phase: number;
  driftY: number;
}

interface LandingBurstBinding {
  group: THREE.Group;
  impactSec: number;
  radius: number;
  puffs: Array<{ mesh: THREE.Mesh; angle: number; lift: number; size: number }>;
}

/**
 * Stateless, 100% out-of-order seek deterministic stage atmosphere & reaction VFX (`cueEffects` + `cueLight`):
 * 1) `140` drifting sunlit air motes / sea spray specks (`THREE.Points` additive soft dots)
 * 2) Grounded soft radial contact shadow discs under all floor props (`0` pasted-looking props!)
 * 3) Radial dust / water-spray landing bursts triggered deterministically when `clay_drop` entities hit floor!
 *
 * Every `BufferGeometry` and `Material` is registered in `pool` so hot StylePack swaps leak `0` resources.
 */
export class StageAtmosphereFx {
  readonly root = new THREE.Group();
  private readonly motePositions: Float32Array;
  private readonly moteGeometry: THREE.BufferGeometry;
  private readonly moteSpecs: MoteBaseSpec[] = [];
  private readonly landingBursts: LandingBurstBinding[] = [];

  constructor(options: {
    scene: SceneDocumentV1;
    layout: SolvedSceneLayout;
    pool: DisposablePool;
    actEnvironment?: SceneDocumentV1["environment"];
    actProps?: readonly SceneDocumentV1["props"][number][];
    enableClayDropBursts?: boolean;
    seedSalt?: number;
  }) {
    const {
      scene,
      layout,
      pool,
      actEnvironment = scene.environment,
      actProps = scene.props,
      enableClayDropBursts = scene.introTransition === "clay_drop",
      seedSalt = 0,
    } = options;
    this.root.name = "stage-atmosphere-fx";
    const rng = createMulberry32(((scene.seed + seedSalt * 7919) ^ 0x4b1d9f37) >>> 0);

    // 1. 140 Living Air Motes catching the key light (`template_3d.html:224-242` parity)
    const moteCount = scene.styleId === "whitebox-lab" ? 60 : 140;
    this.motePositions = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i += 1) {
      const spec: MoteBaseSpec = {
        baseX: (rng() - 0.5) * 7.4,
        baseY: 0.18 + rng() * 3.35,
        baseZ: -3.3 + rng() * 5.6,
        freqX: 0.25 + rng() * 0.45,
        freqY: 0.2 + rng() * 0.35,
        phase: rng() * Math.PI * 2,
        driftY: 0.045 + rng() * 0.075,
      };
      this.moteSpecs.push(spec);
      this.motePositions[i * 3] = spec.baseX;
      this.motePositions[i * 3 + 1] = spec.baseY;
      this.motePositions[i * 3 + 2] = spec.baseZ;
    }

    this.moteGeometry = pool.track(new THREE.BufferGeometry());
    this.moteGeometry.setAttribute("position", new THREE.BufferAttribute(this.motePositions, 3));

    const moteColor =
      actEnvironment.builder === "coastal_water"
        ? 0xe0f2fe
        : actEnvironment.lightMood === "tense_lab"
          ? 0xfef3c7
          : 0xfff7ed;
    const isInkOrIllust =
      scene.styleId === "illustrated-2d" || scene.styleId === "ink-storybook";
    const moteMat = pool.track(
      new THREE.PointsMaterial({
        color: moteColor,
        map: getSharedSoftDotTexture(),
        size: scene.styleId === "pixel-diorama" ? 0.065 : isInkOrIllust ? 0.036 : 0.052,
        transparent: true,
        opacity:
          scene.styleId === "whitebox-lab" ? 0.22 : isInkOrIllust ? 0.22 : 0.54,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    );
    const points = new THREE.Points(this.moteGeometry, moteMat);
    points.frustumCulled = false;
    this.root.add(points);

    // 2. Soft Ground Contact Shadow Discs under all ground-placed props
    const propShadowGeo = pool.track(new THREE.PlaneGeometry(1, 1));
    const propShadowMat = pool.track(
      new THREE.MeshBasicMaterial({
        map: getSharedPropContactShadowTexture(),
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    );

    for (const propSpec of actProps) {
      if (propSpec.placement.mode !== "ground" && propSpec.placement.mode !== "manual") continue;
      const solved = layout.entities.get(propSpec.id);
      if (!solved || solved.position[1] > 0.25) continue;
      const sx = Math.max(0.45, solved.dimensions[0] * solved.scale * 1.18);
      const sz = Math.max(0.45, solved.dimensions[2] * solved.scale * 1.18);
      const disc = new THREE.Mesh(propShadowGeo, propShadowMat);
      disc.rotation.x = -Math.PI * 0.5;
      disc.scale.set(sx, sz, 1);
      disc.position.set(solved.position[0], 0.004, solved.position[2]);
      this.root.add(disc);
    }

    // 3. Stateless Reaction Landing Dust / Sea-Foam Puff Bursts on `clay_drop`
    if (enableClayDropBursts) {
      const puffGeo = pool.track(new THREE.SphereGeometry(0.055, 8, 6));
      const isWater = actEnvironment.builder === "coastal_water";
      const puffMat = pool.track(
        new THREE.MeshBasicMaterial({
          color: isWater ? 0xe0f2fe : 0xe7dfd3,
          transparent: true,
          opacity: 0.62,
          depthWrite: false,
        }),
      );

      let entityOrderIdx = 0;
      const registerLandingTarget = (entityId: string, isGround: boolean) => {
        const order = entityOrderIdx;
        entityOrderIdx += 1;
        if (!isGround) return;
        const solved = layout.entities.get(entityId);
        if (!solved) return;

        const stagger = Math.min(0.45, order * 0.075);
        const impactSec = stagger + 0.26;
        const radius = Math.max(0.28, Math.min(1.1, Math.max(solved.dimensions[0], solved.dimensions[2]) * 0.55));
        const burstGroup = new THREE.Group();
        burstGroup.position.set(solved.position[0], Math.max(0.02, solved.position[1] + 0.02), solved.position[2]);
        burstGroup.visible = false;

        const puffs: LandingBurstBinding["puffs"] = [];
        const puffCount = 8;
        for (let p = 0; p < puffCount; p += 1) {
          const angle = (p / puffCount) * Math.PI * 2 + rng() * 0.35;
          const mesh = new THREE.Mesh(puffGeo, puffMat);
          burstGroup.add(mesh);
          puffs.push({
            mesh,
            angle,
            lift: 0.08 + rng() * 0.1,
            size: 0.75 + rng() * 0.55,
          });
        }
        this.root.add(burstGroup);
        this.landingBursts.push({ group: burstGroup, impactSec, radius, puffs });
      };

      for (const actor of scene.cast) {
        const solved = layout.entities.get(actor.id);
        const onFloor =
          Boolean(solved?.visible !== false) &&
          (solved?.mode === "ground" ||
            (solved?.mode === "manual" && (solved?.position[1] ?? 1) <= 0.25));
        registerLandingTarget(actor.id, onFloor);
      }
      for (const prop of actProps) {
        const solved = layout.entities.get(prop.id);
        const onFloor =
          prop.placement.mode === "ground" ||
          (prop.placement.mode === "manual" && (solved?.position[1] ?? 1) <= 0.25);
        registerLandingTarget(prop.id, onFloor);
      }
    }
  }

  /**
   * Pure closed-form evaluation at `timeSec` (`0` mutable state -> 100% deterministic backward seeks!).
   */
  evaluateAt(timeSec: number): void {
    const t = Math.max(0, timeSec);

    // Update drifting air motes
    const spanY = 3.4;
    for (let i = 0; i < this.moteSpecs.length; i += 1) {
      const s = this.moteSpecs[i]!;
      const wx = s.baseX + Math.sin(t * s.freqX + s.phase) * 0.24;
      const rawY = s.baseY - 0.18 + t * s.driftY + Math.cos(t * s.freqY + s.phase) * 0.1;
      const wy = 0.18 + (((rawY % spanY) + spanY) % spanY);
      const wz = s.baseZ + Math.cos(t * s.freqX * 0.85 + s.phase) * 0.18;

      this.motePositions[i * 3] = wx;
      this.motePositions[i * 3 + 1] = wy;
      this.motePositions[i * 3 + 2] = wz;
    }
    const posAttr = this.moteGeometry.getAttribute("position") as THREE.BufferAttribute;
    posAttr.needsUpdate = true;

    // Update reaction landing dust puffs (`0..0.46s` window after each `clay_drop` impact)
    for (const burst of this.landingBursts) {
      const dt = t - burst.impactSec;
      if (dt <= 0 || dt >= 0.46) {
        burst.group.visible = false;
        continue;
      }
      burst.group.visible = true;
      const u = dt / 0.46;
      const spread = easeDirector(u, "out");
      const shrink = 1 - easeDirector(u, "in");

      for (const p of burst.puffs) {
        const dist = burst.radius * (0.35 + spread * 0.95);
        p.mesh.position.set(
          Math.cos(p.angle) * dist,
          Math.sin(u * Math.PI) * p.lift,
          Math.sin(p.angle) * dist,
        );
        const s = Math.max(0.001, p.size * (0.55 + spread * 0.75) * shrink);
        p.mesh.scale.set(s * 1.25, s * 0.72, s * 1.25);
      }
    }
  }
}
